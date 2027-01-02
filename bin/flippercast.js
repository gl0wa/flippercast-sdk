#!/usr/bin/env node
import { constants as flags } from 'node:fs';
import { link, lstat, mkdir, open, rmdir, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { compatibility, limits, makeRelease, parse, verifyPackage } from '../dist/sdk.js';

const help = `flippercast validate <package|manifest|release|catalog|capabilities> <file>
flippercast pack <name.fcp.json> <new-directory>
flippercast catalog <new-directory> --namespace <catalog-id> --name <name>
  --publisher <publisher> --source <https-repo> [--previous <catalog.json>]... <name.fcp.json>...
flippercast import <catalog.json> <new-directory> [--previous <catalog.json>]...
flippercast verify <catalog.json> [capabilities.json] [--previous <catalog.json>]...
flippercast init <dice|signal|player|controller|workshop> <new-file>`;

// Limit reads even if a file grows after stat. Reject symlinks, pipes and devices.
async function read(path, kind) {
  if (!Object.hasOwn(limits, kind)) throw new Error('Unknown kind ' + kind);
  const handle = await open(path, flags.O_RDONLY | flags.O_NOFOLLOW | flags.O_NONBLOCK);
  try {
    if (!(await handle.stat()).isFile()) throw new Error('Expected regular file');
    const buf = Buffer.alloc(limits[kind] + 1);
    let used = 0;
    while (used < buf.length) {
      const { bytesRead } = await handle.read(buf, used, buf.length - used);
      if (!bytesRead) break;
      used += bytesRead;
    }
    if (used > limits[kind]) throw new Error(kind + ' exceeds ' + limits[kind] + ' bytes');
    return buf.subarray(0, used);
  } finally {
    await handle.close();
  }
}

// Check ancestors before opening a file. O_NOFOLLOW only covers the final name.
// As with publication, the caller must keep the selected tree stable during use.
async function checkPath(path) {
  if (path.split(/[\\/]/).includes('..')) throw new Error('Parent traversal is not allowed');
  const parents = [];
  for (let dir = dirname(resolve(path)); dir !== dirname(dir); dir = dirname(dir)) {
    // macOS exposes its system temporary directories through these root aliases.
    if (process.platform === 'darwin' && (dir === '/tmp' || dir === '/var')) break;
    parents.push(dir);
  }
  for (const dir of parents.reverse()) {
    if ((await lstat(dir)).isSymbolicLink()) throw new Error('Symlink directory: ' + dir);
  }
}

async function readCatalog(path) {
  await checkPath(path);
  const index = await read(path, 'catalog');
  return { index, catalog: parse('catalog', index) };
}

// Only the caller can associate trusted, retained indexes with this origin.
// Metadata equality cannot establish that two snapshots share an author.
async function checkHistory(catalog, previous = []) {
  const releases = new Map(catalog.releases.map(r => [r.manifest.id, r]));
  for (const path of previous) {
    const { catalog: prior } = await readCatalog(path);
    for (const key of ['id', 'publisher', 'source']) {
      if (prior[key] !== catalog[key]) throw new Error(path + ': catalog ' + key + ' changed');
    }
    for (const old of prior.releases) {
      const { id, version } = old.manifest;
      const current = releases.get(id);
      if (!current) continue;
      if (current.manifest.version === version) {
        if (!isDeepStrictEqual(current, old)) {
          throw new Error(path + ': immutable release changed for ' + id + ' ' + version);
        }
      } else {
        const before = version.split('.').map(Number);
        const after = current.manifest.version.split('.').map(Number);
        const i = before.findIndex((value, i) => value !== after[i]);
        if (after[i] < before[i]) throw new Error(path + ': downgrade for ' + id + ' from ' + version);
      }
    }
  }
}

async function verifiedPackages(directory, catalog, host) {
  const packages = [];
  for (const release of catalog.releases) {
    try {
      const bytes = await read(join(directory, release.path), 'package');
      const { manifest } = await verifyPackage(bytes, release);
      const reasons = host ? compatibility(manifest, host) : [];
      if (reasons.length) throw new Error(reasons.join(', '));
      packages.push({ release, bytes });
    } catch (error) {
      throw new Error(release.path + ': ' + error.message);
    }
  }
  return packages;
}

// Reserve the directory exclusively. Publish the verified index last, without
// replacing an existing entry, even if another writer races us.
async function publish(directory, packages, index, catalog) {
  await checkPath(directory);
  const pending = join(directory, '.catalog.tmp');
  const created = [];
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  const controller = new AbortController();
  const interrupt = () => controller.abort(new Error('Catalog creation interrupted'));
  async function write(path, bytes) {
    controller.signal.throwIfAborted();
    const file = await open(path, 'wx');
    created.push(path);
    try {
      await file.writeFile(bytes);
    } finally {
      await file.close();
    }
  }

  let reserved = false;
  for (const signal of signals) process.on(signal, interrupt);
  try {
    await mkdir(directory, { mode: 0o700 });
    reserved = true;
    for (const { release, bytes } of packages) await write(join(directory, release.path), bytes);
    await write(pending, index);
    await verifiedPackages(directory, catalog);
    if (!(await read(pending, 'catalog')).equals(index)) throw new Error('Catalog readback mismatch');
    controller.signal.throwIfAborted();
    await link(pending, join(directory, 'catalog.json'));
    // The link commits a complete snapshot. A cleanup error cannot undo it.
    await unlink(pending).catch(err => console.error('Published with temporary file:', err.message));
  } catch (error) {
    // Only remove files we created. Never recursively delete a raced-in entry.
    await Promise.allSettled(created.map(path => unlink(path)));
    if (reserved) await rmdir(directory).catch(err => console.error(err.message));
    throw error;
  } finally {
    for (const signal of signals) process.off(signal, interrupt);
  }
}

const catalogFields = ['namespace', 'name', 'publisher', 'source'];

async function generate([directory, ...files], values) {
  if (!directory || !files.length || catalogFields.some(key => values[key]?.length !== 1)) {
    throw new Error(help);
  }
  if (files.length > 64) throw new Error('Expected at most 64 packages');
  const packages = [];
  for (const path of files) {
    try {
      await checkPath(path);
      const bytes = await read(path, 'package');
      packages.push({ bytes, release: await makeRelease(bytes, basename(path)) });
    } catch (error) {
      throw new Error(path + ': ' + error.message);
    }
  }
  const index = Buffer.from(JSON.stringify({
    schemaVersion: '1.0.0', id: values.namespace[0], name: values.name[0],
    publisher: values.publisher[0], source: values.source[0],
    releases: packages.map(pkg => pkg.release),
  }, null, 2) + '\n');
  const catalog = parse('catalog', index);
  await checkHistory(catalog, values.previous);
  await publish(directory, packages, index, catalog);
  console.log('Created', join(directory, 'catalog.json'), '– verified packages:', packages.length);
}

async function catalogCommand(cmd, args) {
  const options = { previous: { type: 'string', multiple: true } };
  if (cmd === 'catalog') {
    for (const key of catalogFields) options[key] = { type: 'string', multiple: true };
  }
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options });
  if (cmd === 'catalog') return generate(positionals, values);

  const [path, target, ...extra] = positionals;
  if (!path || extra.length || (cmd === 'import' && !target)) throw new Error(help);
  const { index, catalog } = await readCatalog(path);
  await checkHistory(catalog, values.previous);
  const host = cmd === 'verify' && target
    ? parse('capabilities', await read(target, 'capabilities')) : undefined;
  const packages = await verifiedPackages(dirname(path), catalog, host);
  if (cmd === 'import') {
    await publish(target, packages, index, catalog);
    return console.log('Imported', join(target, 'catalog.json'), '– verified packages:', packages.length);
  }
  for (const { manifest } of catalog.releases) console.log('Verified', manifest.id, manifest.version);
  console.log('Verified', packages.length, 'releases');
}

async function run([cmd, ...args]) {
  if (['catalog', 'verify', 'import'].includes(cmd)) return catalogCommand(cmd, args);
  const [arg, target, ...extra] = args;
  if (extra.length) throw new Error(help);
  if (!cmd || cmd === '--help') return console.log(help);
  if (cmd === 'init' && target && ['dice', 'signal', 'player', 'controller', 'workshop'].includes(arg)) {
    const bytes = await read(new URL('../templates/' + arg + '.fcp.json', import.meta.url), 'package');
    parse('package', bytes);
    await writeFile(target, bytes, { flag: 'wx' });
    return console.log('Created', target);
  }
  if (cmd === 'validate' && target) {
    parse(arg, await read(target, arg));
    return console.log('Valid', arg);
  }
  if (cmd === 'pack' && target) {
    const bytes = await read(arg, 'package');
    const release = await makeRelease(bytes, basename(arg));
    await mkdir(target);
    await writeFile(join(target, release.path), bytes, { flag: 'wx' });
    await writeFile(join(target, 'release.json'), JSON.stringify(release, null, 2) + '\n', { flag: 'wx' });
    return console.log(release.sha256, release.path);
  }
  throw new Error(help);
}

run(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

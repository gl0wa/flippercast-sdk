#!/usr/bin/env node
import { constants as flags } from 'node:fs';
import { link, mkdir, open, rmdir, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { compatibility, limits, makeRelease, parse, verifyPackage } from '../dist/sdk.js';

const help = `flippercast validate <package|manifest|release|catalog|capabilities> <file>
flippercast pack <name.fcp.json> <new-directory>
flippercast catalog <new-directory> --namespace <catalog-id> --name <name>
  --publisher <publisher> --source <https-repo> <name.fcp.json>...
flippercast verify <catalog.json> [capabilities.json]
flippercast init <dice|signal|player|controller> <new-file>`;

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

async function verify(index, target, verbose) {
  const catalog = parse('catalog', await read(index, 'catalog'));
  const host = target && parse('capabilities', await read(target, 'capabilities'));
  for (const release of catalog.releases) {
    try {
      const bytes = await read(join(dirname(index), release.path), 'package');
      const { manifest } = await verifyPackage(bytes, release);
      const reasons = host ? compatibility(manifest, host) : [];
      if (reasons.length) throw new Error(reasons.join(', '));
      if (verbose) console.log('Verified', manifest.id, manifest.version);
    } catch (error) {
      throw new Error(release.path + ': ' + error.message);
    }
  }
  return catalog.releases.length;
}

// Reserve the directory exclusively. Publish the verified index last, without
// replacing an existing entry, even if another writer races us.
async function publish(directory, packages, index) {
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
    await mkdir(directory);
    reserved = true;
    for (const { release, bytes } of packages) await write(join(directory, release.path), bytes);
    await write(pending, index);
    await verify(pending);
    controller.signal.throwIfAborted();
    await link(pending, join(directory, 'catalog.json'));
  } catch (error) {
    // Only remove files we created. Never recursively delete a raced-in entry.
    await Promise.allSettled(created.map(path => unlink(path)));
    if (reserved) await rmdir(directory).catch(err => console.error(err.message));
    throw error;
  } finally {
    for (const signal of signals) process.off(signal, interrupt);
  }
  await unlink(pending);
}

async function catalog(args) {
  const fields = ['namespace', 'name', 'publisher', 'source'];
  const { values, positionals: [directory, ...files] } = parseArgs({
    args, allowPositionals: true,
    options: Object.fromEntries(fields.map(key => [key, { type: 'string', multiple: true }])),
  });
  if (!directory || !files.length || fields.some(key => values[key]?.length !== 1)) {
    throw new Error(help);
  }
  if (files.length > 64) throw new Error('Expected at most 64 packages');
  if ([directory, ...files].some(path => path.split(/[\\/]/).includes('..'))) {
    throw new Error('Parent traversal is not allowed');
  }
  const packages = [];
  for (const path of files) {
    try {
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
  parse('catalog', index);
  await publish(directory, packages, index);
  console.log('Created', join(directory, 'catalog.json'), '– verified packages:', packages.length);
}

async function run([cmd, ...args]) {
  if (cmd === 'catalog') return catalog(args);
  const [arg, target, ...extra] = args;
  if (extra.length) throw new Error(help);
  if (!cmd || cmd === '--help') return console.log(help);
  if (cmd === 'init' && target && ['dice', 'signal', 'player', 'controller'].includes(arg)) {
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
  if (cmd === 'verify' && arg) {
    const count = await verify(arg, target, true);
    return console.log('Verified', count, 'releases');
  }
  throw new Error(help);
}

run(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

#!/usr/bin/env node
import { constants as flags } from 'node:fs';
import { mkdir, open, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { compatibility, limits, makeRelease, parse, verifyPackage } from '../dist/sdk.js';

const help = `flippercast validate <package|manifest|release|catalog|capabilities> <file>
flippercast pack <name.fcp.json> <new-directory>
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

async function run([cmd, arg, target, ...extra]) {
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
    const catalog = parse('catalog', await read(arg, 'catalog'));
    const host = target && parse('capabilities', await read(target, 'capabilities'));
    for (const release of catalog.releases) {
      try {
        const bytes = await read(join(dirname(arg), release.path), 'package');
        const { manifest } = await verifyPackage(bytes, release);
        const reasons = host ? compatibility(manifest, host) : [];
        if (reasons.length) throw new Error(reasons.join(', '));
        console.log('Verified', manifest.id, manifest.version);
      } catch (error) {
        throw new Error(release.path + ': ' + error.message);
      }
    }
    return console.log('Verified', catalog.releases.length, 'releases');
  }
  throw new Error(help);
}

run(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

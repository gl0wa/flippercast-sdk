import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync,
  unlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'flippercast-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  function cli(expected, ...args) {
    const run = spawnSync(process.execPath, [resolve('bin/flippercast.js'), ...args],
      { cwd: dir, encoding: 'utf8' });
    assert.equal(run.status, expected, run.stderr || run.stdout);
    return run;
  }
  return { dir, cli };
}

test('init, validate, pack and verify without overwrites or following package symlinks', t => {
  const { dir, cli } = workspace(t);
  const file = 'dice.fcp.json';
  cli(0, 'init', 'dice', file);
  cli(1, 'init', 'player', file);
  cli(0, 'validate', 'package', file);
  cli(0, 'pack', file, 'out');
  cli(1, 'pack', file, 'out');
  assert.deepEqual(readFileSync(join(dir, 'out/release.json')), readFileSync('examples/release.json'));
  writeFileSync(join(dir, 'out/catalog.json'), readFileSync('examples/catalog.json'));
  cli(0, 'verify', 'out/catalog.json', resolve('examples/capabilities.json'));
  const packed = join(dir, 'out', file);
  writeFileSync(packed, 'truncated');
  assert.match(cli(1, 'verify', 'out/catalog.json').stderr, /Size mismatch/);
  unlinkSync(packed);
  symlinkSync(join(dir, file), packed);
  cli(1, 'verify', 'out/catalog.json');
  writeFileSync(join(dir, file), Buffer.alloc(16385));
  assert.match(cli(1, 'validate', 'package', file).stderr, /exceeds/);
});

const metadata = [
  '--namespace', 'org.example.library', '--name', 'Local Library',
  '--publisher', 'Local Publisher', '--source', 'https://example.org/library',
];

test('init workshop keeps the 1.0 envelope and requires a 1.1 host', t => {
  const { dir, cli } = workspace(t);
  const file = 'workshop.fcp.json';
  cli(0, 'init', 'workshop', file);
  assert.deepEqual(readFileSync(join(dir, file)), readFileSync('templates/' + file));
  cli(0, 'catalog', 'out', ...metadata, file);
  cli(0, 'verify', 'out/catalog.json');
  assert.match(cli(1, 'verify', 'out/catalog.json', resolve('examples/capabilities.json')).stderr,
    /runtime requires \^1\.1\.0/);
});

test('catalog builds verified single and multiple releases from init, preserving bytes and order', t => {
  const { dir, cli } = workspace(t);
  assert.match(cli(0, '--help').stdout, /catalog .*--namespace/);
  cli(0, 'init', 'dice', 'dice.fcp.json');
  cli(0, 'catalog', 'one', ...metadata, 'dice.fcp.json');
  cli(0, 'verify', 'one/catalog.json');
  const index = JSON.parse(readFileSync(join(dir, 'one/catalog.json')));
  assert.deepEqual(index, {
    schemaVersion: '1.0.0', id: 'org.example.library', name: 'Local Library',
    publisher: 'Local Publisher', source: 'https://example.org/library',
    releases: [JSON.parse(readFileSync('examples/release.json'))],
  });

  mkdirSync(join(dir, 'tools'));
  cli(0, 'init', 'signal', 'tools/signal.fcp.json');
  const signal = join(dir, 'tools/signal.fcp.json');
  const bytes = Buffer.from(' \r\n' + readFileSync(signal, 'utf8') + '\t');
  writeFileSync(signal, bytes);
  cli(0, 'catalog', 'out', ...metadata, 'tools/signal.fcp.json', 'dice.fcp.json');
  assert.deepEqual(readdirSync(join(dir, 'out')).sort(), ['catalog.json', 'dice.fcp.json', 'signal.fcp.json']);
  assert.deepEqual(readFileSync(join(dir, 'out/signal.fcp.json')), bytes);
  assert.deepEqual(readFileSync(join(dir, 'out/dice.fcp.json')), readFileSync(join(dir, 'dice.fcp.json')));
  const result = cli(0, 'verify', 'out/catalog.json', resolve('examples/capabilities.json'));
  assert.match(result.stdout, /org.example.signal.*\nVerified org.example.dice.*\nVerified 2 releases/);
  bytes[0] = 9;
  writeFileSync(join(dir, 'out/signal.fcp.json'), bytes);
  assert.match(cli(1, 'verify', 'out/catalog.json').stderr, /SHA-256 mismatch/);
});

test('catalog rejects invalid arguments, unsafe paths and conflicts before writing', t => {
  const { dir, cli } = workspace(t);
  const file = 'dice.fcp.json';
  mkdirSync(join(dir, 'tools'));
  cli(0, 'init', 'dice', file);
  cli(0, 'init', 'dice', 'other.fcp.json');
  cli(0, 'init', 'signal', 'tools/dice.fcp.json');
  cli(0, 'init', 'signal', 'Unsafe.fcp.json');
  symlinkSync(file, join(dir, 'link.fcp.json'));
  writeFileSync(join(dir, 'bad.fcp.json'), '{}');
  writeFileSync(join(dir, 'large.fcp.json'), Buffer.alloc(16385));
  function reject(...args) {
    const { stderr } = cli(1, 'catalog', 'out', ...args);
    assert.equal(existsSync(join(dir, 'out')), false);
    return stderr;
  }
  reject(...metadata);
  reject(...metadata.slice(2), file);
  reject(...metadata, '--name', 'Conflict', file);
  reject(...metadata, '--unknown', file);
  for (const [i, value] of [[1, '../bad'], [3, ''], [5, ' '], [7, 'http://example.org/repo']]) {
    reject(...metadata.with(i, value), file);
  }
  assert.match(reject(...metadata, ...Array(65).fill(file)), /64/);
  assert.match(reject(...metadata, file, 'other.fcp.json'), /duplicate app ID/);
  assert.match(reject(...metadata, file, 'tools/dice.fcp.json'), /duplicate path/);
  assert.match(reject(...metadata, 'tools/../dice.fcp.json'), /traversal/);
  assert.match(cli(1, 'catalog', 'tools/../out', ...metadata, file).stderr, /traversal/);
  for (const path of ['Unsafe.fcp.json', 'link.fcp.json', 'bad.fcp.json', 'large.fcp.json']) {
    assert.ok(reject(...metadata, file, path).includes(path));
  }
  mkdirSync(join(dir, 'out'));
  cli(1, 'catalog', 'out', ...metadata, file);
  assert.deepEqual(readdirSync(join(dir, 'out')), []);
  symlinkSync('out', join(dir, 'alias'));
  cli(1, 'catalog', 'alias', ...metadata, file);
  assert.deepEqual(readdirSync(join(dir, 'out')), []);
  cli(1, 'catalog', file, ...metadata, file);
  assert.deepEqual(readFileSync(join(dir, file)), readFileSync('templates/dice.fcp.json'));
});

test('catalog rejects an oversized serialized index even with valid packages', t => {
  const { dir, cli } = workspace(t);
  const pkg = JSON.parse(readFileSync('templates/dice.fcp.json'));
  pkg.manifest.extensions = Object.fromEntries(
    Array.from({ length: 8 }, (_, i) => ['org.example.key' + i, '🎲'.repeat(128)]));
  const files = Array.from({ length: 64 }, (_, i) => {
    pkg.manifest.id = 'org.example.dice' + i;
    const file = 'dice' + i + '.fcp.json';
    writeFileSync(join(dir, file), JSON.stringify(pkg));
    return file;
  });
  assert.match(cli(1, 'catalog', 'out', ...metadata, ...files).stderr, /262144/);
  assert.equal(existsSync(join(dir, 'out')), false);
});

test('catalog cleans up on interruption, failed readback or a competing index', t => {
  const { dir, cli } = workspace(t);
  cli(0, 'init', 'dice', 'dice.fcp.json');
  // Inject faults after package creation without timing races or production test hooks.
  for (const [fault, expected, competing = false] of [
    ["process.emit('SIGINT')", /interrupted/],
    ["writeFileSync('out/dice.fcp.json', 'broken')", /Size mismatch/],
    ["writeFileSync('out/catalog.json', 'existing')", /EEXIST/, true],
  ]) {
    writeFileSync(join(dir, 'fault.mjs'), `
      import fs from 'node:fs/promises';
      import { writeFileSync } from 'node:fs';
      import { syncBuiltinESMExports } from 'node:module';
      const open = fs.open;
      fs.open = async (path, flags) => {
        if (path === 'out/.catalog.tmp' && flags === 'wx') { ${fault} }
        return open(path, flags);
      };
      syncBuiltinESMExports();
    `);
    const run = spawnSync(process.execPath, ['--import', './fault.mjs', resolve('bin/flippercast.js'),
      'catalog', 'out', ...metadata, 'dice.fcp.json'], { cwd: dir, encoding: 'utf8' });
    assert.equal(run.status, 1, run.stderr);
    assert.match(run.stderr, expected);
    assert.equal(existsSync(join(dir, 'out')), competing);
    if (competing) {
      assert.deepEqual(readdirSync(join(dir, 'out')), ['catalog.json']);
      assert.equal(readFileSync(join(dir, 'out/catalog.json'), 'utf8'), 'existing');
    }
  }
});

test('import preserves exact multi-package snapshots and separates colliding sources', t => {
  const { dir, cli } = workspace(t);
  const dice = 'dice.fcp.json';
  const signal = 'signal.fcp.json';
  cli(0, 'init', 'dice', dice);
  cli(0, 'init', 'signal', signal);
  cli(0, 'catalog', 'incoming', ...metadata, dice, signal);
  const source = join(dir, 'incoming/catalog.json');
  writeFileSync(source, ' \n' + readFileSync(source, 'utf8') + '\t');
  writeFileSync(join(dir, 'incoming/extra'), 'unreferenced');
  cli(0, 'import', 'incoming/catalog.json', 'retained');
  assert.deepEqual(readdirSync(join(dir, 'retained')).sort(), ['catalog.json', dice, signal]);
  for (const file of ['catalog.json', dice, signal]) {
    assert.deepEqual(readFileSync(join(dir, 'retained', file)), readFileSync(join(dir, 'incoming', file)));
  }
  cli(0, 'verify', 'retained/catalog.json', resolve('examples/capabilities.json'));

  // A second source can even copy all the catalog claims. Its digest is internally
  // consistent, so only the caller's choice of a trusted snapshot can catch this.
  const different = Buffer.from(readFileSync(join(dir, dice), 'utf8').replace('"count": 1', '"count": 2'));
  writeFileSync(join(dir, dice), different);
  cli(0, 'catalog', 'second', ...metadata, dice);
  cli(0, 'import', 'second/catalog.json', 'separate');
  assert.deepEqual(readFileSync(join(dir, 'separate', dice)), different);
  cli(1, 'import', 'second/catalog.json', 'retained');
  assert.deepEqual(readFileSync(join(dir, 'retained', dice)), readFileSync('templates/dice.fcp.json'));
  const previous = ['--previous', 'retained/catalog.json'];
  for (const args of [
    ['verify', 'second/catalog.json'], ['import', 'second/catalog.json', 'out'],
    ['catalog', 'out', ...metadata, dice],
  ]) {
    assert.match(cli(1, ...args, ...previous).stderr, /immutable release changed for org.example.dice 1.0.0/);
    assert.equal(existsSync(join(dir, 'out')), false);
  }
  for (const [i, key, value] of [
    [1, 'id', 'org.other.store'], [5, 'publisher', 'Other'], [7, 'source', 'https://other.example/store'],
  ]) {
    assert.match(cli(1, 'catalog', 'out', ...metadata.with(i, value), signal, ...previous).stderr,
      new RegExp('catalog ' + key + ' changed'));
    assert.equal(existsSync(join(dir, 'out')), false);
  }
});

test('history checks complete releases across removals and compares numeric versions', t => {
  const { dir, cli } = workspace(t);
  const file = 'dice.fcp.json';
  const pkg = JSON.parse(readFileSync('templates/dice.fcp.json'));
  function generate(version, out, ...args) {
    pkg.manifest.version = version;
    writeFileSync(join(dir, file), JSON.stringify(pkg));
    cli(0, 'catalog', out, ...metadata, file, ...args);
  }
  generate('1.9.0', 'old');
  const previous = ['--previous', 'old/catalog.json'];
  generate('1.10.0', 'new', ...previous);
  assert.match(cli(1, 'verify', 'old/catalog.json', '--previous', 'new/catalog.json').stderr, /downgrade/);
  const prior = JSON.parse(readFileSync(join(dir, 'old/catalog.json')));
  const [release] = prior.releases;
  const incoming = join(dir, 'old/incoming.json');
  writeFileSync(join(dir, 'empty.json'), JSON.stringify({ ...prior, releases: [] }));
  const history = ['--previous', 'empty.json', ...previous];
  for (const changed of [
    { ...release, path: 'renamed.fcp.json' },
    { ...release, extensions: { 'org.example.note': 'edited' } },
    { ...release, manifest: { ...release.manifest, name: 'edited' } },
  ]) {
    writeFileSync(incoming, JSON.stringify({ ...prior, releases: [changed] }));
    assert.match(cli(1, 'import', 'old/incoming.json', 'out', ...history).stderr, /immutable release/);
    assert.equal(existsSync(join(dir, 'out')), false);
  }
  prior.releases = [Object.fromEntries(Object.entries(release).reverse())];
  writeFileSync(incoming, JSON.stringify(prior));
  cli(0, 'import', 'old/incoming.json', 'out', ...history);
  cli(0, 'import', 'empty.json', 'empty', ...previous);
  assert.deepEqual(readdirSync(join(dir, 'empty')), ['catalog.json']);
});

test('reject unsafe or ambiguous references before opening any package', t => {
  const { dir, cli } = workspace(t);
  const index = JSON.parse(readFileSync('examples/catalog.json'));
  const [release] = index.releases;
  function reject(input, expected) {
    writeFileSync(join(dir, 'index.json'), input);
    const { stderr } = cli(1, 'import', 'index.json', 'out');
    assert.match(stderr, expected);
    assert.equal(existsSync(join(dir, 'out')), false);
  }
  for (const path of ['../dice.fcp.json', '/dice.fcp.json', 'a/dice.fcp.json', 'a\\dice.fcp.json',
    '%2f.fcp.json', 'https://example.org/dice.fcp.json', 'dice.fcp.json?x', 'dice.fcp.json\0']) {
    reject(JSON.stringify({ ...index, releases: [{ ...release, path }] }), /releases\/0\/path/);
  }
  reject(JSON.stringify({ ...index, releases: [release, { ...release, path: 'other.fcp.json' }] }),
    /duplicate app ID/);
  reject(JSON.stringify({ ...index, releases: [release, {
    ...release, manifest: { ...release.manifest, id: 'org.example.other' },
  }] }), /duplicate path/);
  reject(JSON.stringify(index).replace('"path":', '"p\\u0061th":"other.fcp.json","path":'), /Duplicate JSON key/);
  reject(JSON.stringify({ ...index, releases: Array(65).fill(release) }), /64/);
});

test('import refuses aliases and reports late package failures without partial success', t => {
  const { dir, cli } = workspace(t);
  cli(0, 'init', 'dice', 'dice.fcp.json');
  cli(0, 'init', 'signal', 'signal.fcp.json');
  cli(0, 'catalog', 'src', ...metadata, 'dice.fcp.json', 'signal.fcp.json');
  const index = 'src/catalog.json';
  const second = join(dir, 'src/signal.fcp.json');
  symlinkSync('src', join(dir, 'alias'));
  symlinkSync('.', join(dir, 'ancestor'));
  symlinkSync(index, join(dir, 'link.json'));
  for (const path of ['alias/catalog.json', 'ancestor/src/catalog.json', 'link.json', 'src/../src/catalog.json']) {
    cli(1, 'import', path, 'out');
  }
  cli(1, 'catalog', 'out', ...metadata, 'alias/dice.fcp.json');
  cli(1, 'import', index, 'alias/out');
  cli(1, 'verify', index, '--previous', 'link.json');
  assert.equal(existsSync(join(dir, 'src/out')), false);
  const capabilities = JSON.parse(readFileSync('examples/capabilities.json'));
  writeFileSync(join(dir, 'host.json'), JSON.stringify({ ...capabilities, permissions: [] }));
  const incompatible = cli(1, 'verify', index, 'host.json');
  assert.equal(incompatible.stdout, '');
  assert.match(incompatible.stderr, /signal.fcp.json: Missing capability/);
  unlinkSync(second);
  assert.match(cli(1, 'import', index, 'out').stderr, /signal.fcp.json: ENOENT/);
  symlinkSync('../signal.fcp.json', second);
  cli(1, 'import', index, 'out');
  unlinkSync(second);
  const bytes = readFileSync(join(dir, 'signal.fcp.json'));
  bytes[bytes.length - 1] = 32;
  writeFileSync(second, bytes);
  assert.match(cli(1, 'import', index, 'out').stderr, /SHA-256 mismatch/);
  assert.equal(existsSync(join(dir, 'out')), false);
});

test('import bounds original bytes of packages, incoming indexes and retained history', t => {
  const { dir, cli } = workspace(t);
  const file = 'dice.fcp.json';
  writeFileSync(join(dir, file), readFileSync('templates/dice.fcp.json', 'utf8').padEnd(16384));
  cli(0, 'catalog', 'src', ...metadata, file);
  const index = 'src/catalog.json';
  const exact = readFileSync(join(dir, index), 'utf8').padEnd(262144);
  writeFileSync(join(dir, index), exact);
  cli(0, 'import', index, 'exact');
  assert.equal(readFileSync(join(dir, 'exact/catalog.json'), 'utf8'), exact);
  writeFileSync(join(dir, index), exact + ' ');
  assert.match(cli(1, 'import', index, 'out').stderr, /catalog exceeds 262144/);
  assert.match(cli(1, 'import', 'exact/catalog.json', 'out', '--previous', index).stderr, /catalog exceeds 262144/);
  writeFileSync(join(dir, index), exact);
  writeFileSync(join(dir, 'src', file), Buffer.alloc(16385));
  assert.match(cli(1, 'import', index, 'out').stderr, /package exceeds 16384/);
  assert.equal(existsSync(join(dir, 'out')), false);
});

test('interrupted imports and valid but substituted indexes never publish', t => {
  const { dir, cli } = workspace(t);
  cli(0, 'init', 'dice', 'dice.fcp.json');
  cli(0, 'init', 'signal', 'signal.fcp.json');
  cli(0, 'catalog', 'src', ...metadata, 'dice.fcp.json', 'signal.fcp.json');
  cli(0, 'import', 'src/catalog.json', 'retained');
  const args = ['import', 'src/catalog.json', 'out', '--previous', 'retained/catalog.json'];
  for (const [file, fault, message] of [
    ['signal.fcp.json', "await file.write(bytes.subarray(0, 3)); throw new Error('disk full')", /disk full/],
    ['.catalog.tmp', "await write(bytes); process.emit('SIGTERM')", /interrupted/],
    ['.catalog.tmp', "await write(JSON.stringify({ ...JSON.parse(bytes), releases: [] }))", /readback mismatch/],
  ]) {
    writeFileSync(join(dir, 'fault.mjs'), `
      import fs from 'node:fs/promises';
      import { syncBuiltinESMExports } from 'node:module';
      const open = fs.open;
      fs.open = async (path, flags) => {
        const file = await open(path, flags);
        if (path === 'out/${file}' && flags === 'wx') {
          const write = file.writeFile.bind(file);
          file.writeFile = async bytes => { ${fault} };
        }
        return file;
      };
      syncBuiltinESMExports();
    `);
    const run = spawnSync(process.execPath, ['--import', './fault.mjs', resolve('bin/flippercast.js'), ...args],
      { cwd: dir, encoding: 'utf8' });
    assert.equal(run.status, 1, run.stderr);
    assert.match(run.stderr, message);
    assert.equal(existsSync(join(dir, 'out')), false);
    cli(0, 'verify', 'retained/catalog.json');
  }
  // Failure to remove the temporary link after commit must not roll back a
  // published index or report that retrying into the same directory is safe.
  writeFileSync(join(dir, 'fault.mjs'), `
    import fs from 'node:fs/promises';
    import { syncBuiltinESMExports } from 'node:module';
    fs.unlink = async () => { throw new Error('cleanup failed') };
    syncBuiltinESMExports();
  `);
  const run = spawnSync(process.execPath, ['--import', './fault.mjs', resolve('bin/flippercast.js'), ...args],
    { cwd: dir, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stderr, /Published with temporary file: cleanup failed/);
  cli(0, 'verify', 'out/catalog.json');
});

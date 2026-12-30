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

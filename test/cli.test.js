import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

test('init, validate, pack and verify without overwrites or following package symlinks', t => {
  const dir = mkdtempSync(join(tmpdir(), 'flippercast-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  function cli(expected, ...args) {
    const run = spawnSync(process.execPath, [resolve('bin/flippercast.js'), ...args],
      { cwd: dir, encoding: 'utf8' });
    assert.equal(run.status, expected, run.stderr || run.stdout);
    return run;
  }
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

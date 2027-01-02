import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Workshop } from '../simulator/workshop.js';
import { compatibility, limits, makeRelease, parse, validate, verifyPackage } from '../dist/sdk.js';

const fixture = kind => readFileSync('examples/' + (kind === 'package' ? 'dice.fcp' : kind) + '.json');
const sample = kind => parse(kind, fixture(kind));
const json = value => Buffer.from(JSON.stringify(value));

for (const kind of Object.keys(limits)) {
  test(kind + ' positive, negative, version and extension cases', () => {
    const value = sample(kind);
    assert.deepEqual(validate(kind, value), { valid: true, errors: [] });
    assert.throws(() => parse(kind, readFileSync('test/invalid/' + kind + '.json')));
    for (const bad of [null, [], 12, { ...value, code: 'run' }, { ...value, extensions: { flat: 'x' } }]) {
      assert.equal(validate(kind, bad).valid, false);
      assert.throws(() => parse(kind, json(bad)));
    }
    value.extensions = { 'com.example.note': 'Optional' };
    assert.deepEqual(parse(kind, json(value)), value);
    value.schemaVersion = '2.0.0';
    assert.throws(() => parse(kind, json(value)), /unsupported schema version/);
    assert.throws(() => parse(kind, Buffer.alloc(limits[kind] + 1)), /bytes/);
  });
}

test('invalid encoding, precision loss, duplicates, nesting and prototype keys', () => {
  const data = fixture('package').toString();
  for (const input of [
    Buffer.from([255]), Buffer.from([0xef, 0xbb, 0xbf, ...fixture('package')]),
    Buffer.from('['.repeat(13) + ']'.repeat(13)),
    Buffer.from(data.replace('Pocket Dice', '\\ud800')),
    Buffer.from(data.replace('"count": 1', '"count": 1, "co\\u0075nt": 1')),
    Buffer.from(data.replace('"count": 1', '"count": 1.00000000000000001')),
    Buffer.from(data.replace('"count": 1', '"count": 1e0')),
    Buffer.from(data.replace('{', '{"__proto__":{},')),
  ]) assert.throws(() => parse('package', input));
  assert.throws(() => parse('constructor', fixture('package')));
  const pkg = sample('package');
  pkg.manifest.description = 'Quotes " : { } [ ] and 🛰️';
  assert.deepEqual(parse('package', json(pkg)), pkg);
  const padded = Buffer.alloc(limits.package, 32);
  fixture('package').copy(padded);
  assert.deepEqual(parse('package', padded), sample('package'));
});

test('release binds original bytes and complete manifest', async () => {
  const data = fixture('package');
  const release = sample('release');
  assert.equal(release.sha256, createHash('sha256').update(data).digest('hex'));
  assert.deepEqual(await makeRelease(data, release.path), release);
  assert.deepEqual(await verifyPackage(data, release), sample('package'));
  await assert.rejects(verifyPackage(data.subarray(1), release), /Size/);
  await assert.rejects(verifyPackage(Buffer.from(data.toString().replace('Pocket', 'Rocket')), release), /SHA-256/);
  release.manifest.name = 'Replacement';
  await assert.rejects(verifyPackage(data, release), /Manifest/);
  for (const path of ['.fcp.json', 'x..y.fcp.json', 'a/b.fcp.json', '..\\x.fcp.json', 'https://x.fcp.json',
    '%2e.fcp.json', 'a.fcp.json?x', 'a.fcp.json#x', '/x.fcp.json', 'a.fcp.json\n']) {
    await assert.rejects(makeRelease(data, path));
  }
});

test('unknown capabilities, paths, script and privilege escalation fail closed', () => {
  const pkg = sample('package');
  for (const main of [
    { ...pkg.main, script: 'eval' }, { type: 'url' }, { type: 'player', path: '/sd' },
    { type: 'controller', players: 5 }, { type: 'signal', bands: ['wifi', 'wifi'] },
    ...[{ sides: 1 }, { sides: 101 }, { count: 9 }, { count: 0 }, { count: 1.1 }].map(patch =>
      ({ ...pkg.main, action: { ...pkg.main.action, ...patch } })),
  ]) assert.throws(() => parse('package', json({ ...pkg, main })));
  const m = pkg.manifest;
  for (const patch of [
    { id: 'plain' }, { id: 'com..app' }, { source: 'https://username@host.example/app' },
    { source: 'http://example.org/repo' }, { boards: ['any', 'esp32'] }, { modes: ['local', 'local'] },
    { permissions: ['network'] }, { sdk: '*' }, { version: '01.0.0' }, { name: 'Hi\u202e' },
  ]) assert.throws(() => parse('manifest', json({ ...m, ...patch })));
  pkg.main = { type: 'signal', bands: ['subghz', 'wifi'] };
  m.permissions = ['signal.wifi'];
  assert.throws(() => parse('package', json(pkg)), /permissions/);
  m.permissions.push('signal.subghz');
  assert.deepEqual(parse('package', json(pkg)), pkg);
});

test('Workshop accepts exactly the built-in activities and requires the 1.1 host profile', async () => {
  const pkg = parse('package', readFileSync('templates/workshop.fcp.json'));
  const schema = JSON.parse(readFileSync('schemas/1.1.0/package.json'));
  assert.equal(schema.$id, 'https://raw.githubusercontent.com/gl0wa/flippercast-sdk/main/schemas/1.1.0/package.json');
  const activities = schema.then.properties.main.properties.activity.enum;
  assert.equal(activities.length, 16);
  assert.deepEqual(activities.toSorted(), Workshop.ids().sort());
  for (const activity of activities) {
    const main = { type: 'workshop', activity };
    const bytes = json({ ...pkg, main });
    const release = await makeRelease(bytes, activity + '.fcp.json');
    assert.deepEqual((await verifyPackage(bytes, release)).main, main);
  }
  for (const main of [
    { type: 'workshop' }, { ...pkg.main, activity: 'toString' }, { ...pkg.main, activity: 1 },
    { ...pkg.main, script: 'run' }, { ...pkg.main, url: 'https://example.org' },
  ]) assert.throws(() => parse('package', json({ ...pkg, main })), /main/);
  for (const change of [
    { permissions: ['player.sd'] }, { boards: ['esp32-s2'] }, { modes: ['local'] },
    { modes: ['hybrid', 'local'] }, { sdk: '^1.0.0' }, { runtime: '^1.0.0' }, { runtime: '^1.2.0' },
  ]) {
    const manifest = { ...pkg.manifest, ...change };
    assert.throws(() => parse('package', json({ ...pkg, manifest })), /manifest/);
  }
  assert.throws(() => parse('package', json({ ...pkg, schemaVersion: '1.1.0' })), /unsupported schema/);
  assert.deepEqual(compatibility(pkg.manifest, sample('capabilities')),
    ['runtime requires ^1.1.0', 'sdk requires ^1.1.0']);
});

test('templates work with the simulator versions, incompatible constraints are explained', () => {
  const host = sample('capabilities');
  for (const name of readdirSync('templates')) {
    const { manifest } = parse('package', readFileSync('templates/' + name));
    assert.deepEqual(compatibility(manifest, { ...host, sdk: '1.1.0', runtime: '1.1.0' }), []);
    if (name !== 'workshop.fcp.json') assert.deepEqual(compatibility(manifest, host), []);
  }
  const m = sample('manifest');
  Object.assign(m, { sdk: '^1.2.3', runtime: '^2.0.0', modes: ['hybrid'], boards: ['esp32-c3'],
    permissions: ['signal.subghz'] });
  assert.equal(compatibility(m, host).length, 5);
  Object.assign(host, { runtime: '2.1.0', sdk: '1.2.2', mode: 'hybrid', board: 'esp32-c3' });
  host.permissions.push('signal.subghz');
  assert.deepEqual(compatibility(m, host), ['sdk requires ^1.2.3']);
  for (const sdk of ['1.2.3', '1.10.0']) assert.deepEqual(compatibility(m, { ...host, sdk }), []);
});

test('catalog rejects duplicate IDs and filenames independently and is bounded', () => {
  const catalog = sample('catalog');
  const [first] = catalog.releases;
  const second = structuredClone(first);
  catalog.releases.push(second);
  second.path = 'other.fcp.json';
  assert.throws(() => parse('catalog', json(catalog)), /duplicate app ID/);
  second.path = first.path;
  second.manifest.id = 'other.app';
  assert.throws(() => parse('catalog', json(catalog)), /duplicate path/);
  catalog.releases = Array.from({ length: 64 }, (_, i) =>
    ({ ...first, path: i + '.fcp.json', manifest: { ...first.manifest, id: 'app.number' + i } }));
  assert.deepEqual(parse('catalog', json(catalog)), catalog);
  catalog.releases.push(first);
  assert.throws(() => parse('catalog', json(catalog)), /64/);
});

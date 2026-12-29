import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { simulator } from '../scripts/serve.js';
import { readFile } from 'node:fs/promises';
import { parse } from '../dist/sdk.js';

test('loopback-only browser, offline input, import, export, CSP and narrow layout', async t => {
  const server = simulator().listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const violations = [];
  page.on('pageerror', e => violations.push(e.message));
  page.on('console', msg => {
    if (msg.type() === 'error') violations.push(msg.text());
  });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    violations.push(url.hostname);
    return route.abort();
  });
  assert.equal((await page.request.get(origin + '/package.json')).status(), 404);
  await page.goto(origin);
  const text = sel => page.locator('#' + sel).textContent();
  assert.equal(await text('result'), '1d6');
  await page.context().setOffline(true);
  await page.keyboard.press('Enter');
  assert.match(await text('result'), /^[1-6]$/);
  for (const [kind, result] of [['signal', '-63 dBm'], ['player', 'Track 1'], ['controller', 'Player 1']]) {
    await page.selectOption('#template', kind);
    await page.click('[data-key=Enter]');
    assert.equal(await text('result'), result);
  }
  await page.click('[data-key=ArrowRight]');
  assert.equal(await text('result'), 'Player 2');
  await page.setInputFiles('#file', 'examples/dice.fcp.json');
  await page.getByText('Pocket Dice', { exact: true }).waitFor();
  const data = JSON.parse(await page.inputValue('#editor'));
  data.manifest.name = '<img src="https://invalid.example/">';
  data.manifest.modes = ['local'];
  await page.fill('#editor', JSON.stringify(data));
  await page.click('#run');
  assert.equal(await text('name'), data.manifest.name);
  assert.equal(await page.locator('img').count(), 0);
  const download = page.waitForEvent('download');
  await page.click('#save');
  assert.deepEqual(parse('package', await readFile(await (await download).path())), data);
  await page.selectOption('#mode', 'hybrid');
  assert.match(await text('status'), /Unsupported mode/);
  await page.fill('#editor', '{"schemaVersion":"9.0.0"}');
  await page.click('#run');
  assert.match(await text('status'), /required|unsupported/);
  await page.setViewportSize({ width: 360, height: 780 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  assert.deepEqual(violations, []);
});

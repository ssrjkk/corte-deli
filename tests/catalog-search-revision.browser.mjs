/* Offline catalogue search regression using synthetic historical inventory only. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const dir = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://127.0.0.1/';
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css' };
const data = JSON.parse(readFileSync(path.join(dir, 'data.js'), 'utf8').split(' = ')[1].trim().slice(0, -1));
const product = data.products.find(p => p.cat === 'olives' && p.kind === 'pack');
const key = 'corte_orders_v1';
const synthetic = [{
  number: 1001, date: 1001, state: 'done', carrier: 'pickup', payment: 'card', paid: true,
  delivery: 0, total: product.price * 20,
  lines: [{ id: product.id, qty: 20, grams: null, sum: product.price * 20 }]
}];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = path.resolve(dir, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    if (url.origin !== new URL(base).origin || route.request().method() !== 'GET' ||
        !file.startsWith(path.resolve(dir) + path.sep) || !(path.extname(file) in mime)) return route.abort();
    return route.fulfill({ contentType: mime[path.extname(file)], body: readFileSync(file) });
  });
  const viewer = await ctx.newPage(), peer = await ctx.newPage();
  await peer.goto(base);
  await viewer.goto(base + '#/catalog?cat=olives');
  const add = viewer.locator('#group-olives [data-add="' + product.id + '"]');
  const search = viewer.locator('[data-search]');
  await add.waitFor();
  assert.ok(await add.isEnabled());
  // Extend just the existing input debounce so the real cross-tab storage
  // event reliably arrives while the shopper's new query is still pending.
  await viewer.evaluate(() => {
    const schedule = window.setTimeout.bind(window);
    window.setTimeout = (fn, delay, ...args) => schedule(fn, delay === 110 ? 4000 : delay, ...args);
  });
  await search.fill(product.id);
  assert.equal(new URLSearchParams(new URL(viewer.url()).hash.split('?')[1]).get('q'), null);
  await peer.evaluate(([key, history]) => localStorage.setItem(key, JSON.stringify(history)), [key, synthetic]);
  await viewer.waitForFunction(id => document.querySelector('[data-add="' + id + '"]')?.disabled, product.id);
  assert.equal(await search.inputValue(), product.id, 'inventory sync must not erase a query typed before its debounce');
  assert.ok(await search.evaluate(e => e === document.activeElement), 'stock rerender must not steal search focus');
  await viewer.waitForFunction(id => new URLSearchParams(location.hash.split('?')[1]).get('q') === id, product.id);
  const resultLinks = viewer.locator('[data-view="catalog"] .card .card-media');
  assert.deepEqual(await resultLinks.evaluateAll(es => es.map(e => e.getAttribute('href'))), ['#/p/' + product.id]);
  const resultAdd = viewer.locator('[data-view="catalog"] [data-add="' + product.id + '"]');
  assert.ok(await resultAdd.isDisabled(), 'the search result must use the new inventory');
  await peer.evaluate(key => localStorage.removeItem(key), key);
  await viewer.waitForFunction(id => !document.querySelector('[data-view="catalog"] [data-add="' + id + '"]').disabled, product.id);
  assert.equal(await search.inputValue(), product.id);
  assert.deepEqual(await resultLinks.evaluateAll(es => es.map(e => e.getAttribute('href'))), ['#/p/' + product.id]);
  // Clear search explicitly, retaining the chosen category.
  await search.fill('');
  await search.dispatchEvent('search');
  assert.equal(new URLSearchParams(new URL(viewer.url()).hash.split('?')[1]).get('cat'), 'olives');
  assert.equal(new URLSearchParams(new URL(viewer.url()).hash.split('?')[1]).get('q'), null);
  assert.equal(await resultLinks.count(), 6);
  // Background inventory events must not remove a keyboard user's focused item.
  const link = viewer.locator('#group-olives .card .card-media').first();
  const quick = viewer.locator('#group-olives .card button.quick-open').first();
  await link.focus();
  await peer.evaluate(([key, history]) => localStorage.setItem(key, JSON.stringify(history)), [key, synthetic]);
  await viewer.waitForFunction(id => document.querySelector('[data-add="' + id + '"]')?.disabled, product.id);
  assert.ok(await link.evaluate(el => document.activeElement === el), 'stock sync must preserve catalogue link focus');
  // The dialog opener must still exist when an inventory event occurs while it is open.
  await quick.focus();
  await viewer.keyboard.press('Enter');
  await viewer.locator('dialog[open] [data-quick-link]').waitFor();
  await peer.evaluate(key => localStorage.removeItem(key), key);
  await viewer.waitForFunction(id => !document.querySelector('[data-add="' + id + '"]')?.disabled, product.id);
  await viewer.keyboard.press('Escape');
  await viewer.waitForFunction(() => !document.querySelector('dialog[open]'));
  assert.ok(await quick.evaluate(el => document.activeElement === el), 'Escape must restore focus to the original product control');
  console.log('Pending search, current stock, restored inventory and explicit query clear passed');
} finally {
  await browser.close();
}

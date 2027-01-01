/* Offline regression: asynchronous stock feedback and accessible product quantities. */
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
const soldOut = 'Нет в наличии';
const addLabel = 'В корзину';
const qtyLabel = n => `Количество: ${n}`;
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
  const selector = '#group-olives [data-add="' + product.id + '"]';
  const add = viewer.locator(selector);
  await add.waitFor();
  // Hold just the app's existing feedback timer until both tabs have converged.
  await viewer.evaluate(() => {
    const schedule = window.setTimeout.bind(window);
    window.restoreFeedbackTimer = () => { window.setTimeout = schedule; };
    window.setTimeout = (fn, delay, ...args) => {
      if (delay === 1100) {
        window.releaseAddFeedback = () => schedule(fn, 0, ...args);
        return 0;
      }
      return schedule(fn, delay, ...args);
    };
  });
  await add.focus();
  await viewer.keyboard.press('Enter');
  await viewer.waitForFunction(s => document.querySelector(s)?.classList.contains('is-added'), selector);
  await peer.evaluate(([key, history]) => localStorage.setItem(key, JSON.stringify(history)), [key, synthetic]);
  await viewer.waitForFunction(s => document.querySelector(s)?.disabled, selector);
  assert.equal(await add.innerText(), soldOut);
  await viewer.evaluate(() => window.releaseAddFeedback());
  await viewer.waitForFunction(s => !document.querySelector(s)?.classList.contains('is-added'), selector);
  assert.ok(await add.isDisabled());
  assert.equal(await add.innerText(), soldOut, 'feedback timeout must not advertise sold-out inventory as purchasable');
  await peer.evaluate(key => localStorage.removeItem(key), key);
  await viewer.waitForFunction(s => !document.querySelector(s)?.disabled, selector);
  assert.equal(await add.innerText(), addLabel, 'restocking restores the normal add label');
  await add.focus();
  await viewer.keyboard.press('Space');
  await viewer.waitForFunction(s => document.querySelector(s)?.classList.contains('is-added'), selector);
  await viewer.evaluate(() => window.releaseAddFeedback());
  await viewer.waitForFunction(s => !document.querySelector(s)?.classList.contains('is-added'), selector);
  assert.ok(await add.isEnabled());
  assert.equal(await add.innerText(), addLabel, 'ordinary feedback still completes');
  console.log('Catalog stock feedback and restock passed');

  await viewer.evaluate(() => window.restoreFeedbackTimer());
  await viewer.goto(base + '#/p/' + product.id);
  const qty = viewer.locator('[data-product-qty]');
  const productAdd = viewer.locator('[data-product-add]');
  await productAdd.waitFor();
  await viewer.waitForFunction(() => document.activeElement?.id === 'product-title');
  await viewer.locator('[data-product-inc]').focus();
  await viewer.keyboard.press('Enter');
  await viewer.keyboard.press('Enter');
  assert.equal(await qty.innerText(), '3');
  assert.equal(await qty.getAttribute('aria-label'), qtyLabel(3));
  await productAdd.focus();
  await viewer.keyboard.press('Enter');
  assert.equal(await qty.innerText(), '1');
  assert.equal(await qty.getAttribute('aria-label'), qtyLabel(1), 'reset quantity must immediately announce the visible quantity');
  await viewer.waitForFunction(() => !document.querySelector('[data-product-add]').classList.contains('is-added'));
  assert.equal(await qty.getAttribute('aria-label'), qtyLabel(1));
  const count = await viewer.evaluate(id => JSON.parse(localStorage.getItem('corte_cart_v1')).find(line => line.id === id).qty, product.id);
  assert.equal(count, 5, 'two single catalog adds plus three units from product view');
  await viewer.locator('[data-product-inc]').focus();
  await viewer.keyboard.press('Space');
  assert.equal(await qty.innerText(), '2');
  assert.equal(await qty.getAttribute('aria-label'), qtyLabel(2));
  console.log('Accessible product quantity and synthetic cart totals passed');
} finally {
  await browser.close();
}

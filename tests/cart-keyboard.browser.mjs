/* Offline keyboard regression: keep usable focus while rebuilding cart rows. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const dir = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://127.0.0.1/';
const data = JSON.parse(readFileSync(path.join(dir, 'data.js'), 'utf8').split(' = ')[1].trim().slice(0, -1));
const [a, b] = data.products.filter(p => p.kind === 'pack');
const key = p => p.id + '|' + p.label;
const rows = '[data-cart-body]';
const checkout = '[data-checkout-lines]';
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css' };
const original = [{id:a.id, qty:1}, {id:b.id, qty:1}];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const context = await browser.newContext({ viewport:{width:720,height:900}, reducedMotion:'reduce', serviceWorkers:'block' });
  await context.addInitScript(lines => localStorage.setItem('corte_cart_v1', JSON.stringify(lines)), original);
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = path.resolve(dir, '.'+(url.pathname==='/' ? '/index.html':url.pathname));
    if (url.origin !== new URL(base).origin || route.request().method() !== 'GET' || !file.startsWith(path.resolve(dir)+path.sep) || !(path.extname(file) in mime)) return route.abort();
    return route.fulfill({contentType:mime[path.extname(file)], body:readFileSync(file)});
  });
  const page = await context.newPage();
  await page.goto(base);
  const other = await context.newPage();
  await other.goto(base);
  await page.locator('[data-open-cart]').click();
  const row = (zone, p) => page.locator(zone+' .cart-line').filter({has:page.getByText(p.displayTitle ?? p.title,{exact:true})});
  const quantity = (zone,p) => row(zone,p).locator('output').innerText();
  const active = () => page.evaluate(() => {
    const e = document.activeElement;
    return [e.closest('.cart-line')?.dataset.key ?? null, ['inc','dec','remove','lineWeight','close'].find(n => n in e.dataset) ?? null, e.tagName];
  });
  const press = key => page.keyboard.press(key);

  await row(rows,a).locator('[data-inc]').focus();
  await press('Enter');
  assert.equal(await quantity(rows,a),'2');
  assert.deepEqual(await active(),[key(a),'inc','BUTTON'],'cart rerender discarded the keyboard-operated increment control');
  await press('Enter');
  assert.equal(await quantity(rows,a),'3','second Enter should keep increasing the same line');
  await row(rows,a).locator('[data-dec]').focus();
  await press('Enter');
  assert.equal(await quantity(rows,a),'2');
  assert.deepEqual(await active(),[key(a),'dec','BUTTON']);
  await row(rows,a).locator('[data-remove]').focus();
  await press('Enter');
  assert.equal(await row(rows,a).count(),0);
  assert.equal((await active())[0],key(b),'deleting a row should move focus to remaining row');
  await page.locator('[data-go-checkout]').click();
  await page.waitForFunction(()=>document.body.dataset.route==='checkout');
  // Wait for the route's heading focus to settle before deliberately moving focus.
  await page.waitForFunction(()=>document.activeElement?.matches('[data-view="checkout"] h1'));
  await row(checkout,b).locator('[data-inc]').focus();
  await press('Enter');
  assert.equal(await quantity(checkout,b),'2');
  assert.deepEqual(await active(),[key(b),'inc','BUTTON'],'checkout quantity must retain focus too');
  // A storage event rebuilds both lists. Do not steal focus from a payment-
  // independent control outside the list; use a second real offline tab.
  const pickup = page.locator('input[name="method"][value="pickup"]');
  await pickup.focus();
  await other.evaluate(lines => localStorage.setItem('corte_cart_v1', JSON.stringify(lines)),
    [{id:b.id, qty:19}, {id:a.id, qty:1}]);
  await page.waitForFunction(() => [...document.querySelectorAll('[data-checkout-lines] output')].some(el => el.textContent==='19'));
  assert.equal(await pickup.evaluate(el => el === document.activeElement), true, 'storage refresh must not steal outside focus');
  await row(checkout,b).locator('[data-inc]').focus();
  await press('Enter');
  assert.equal(await quantity(checkout,b),'20');
  await press('Enter');
  assert.equal(await quantity(checkout,b),'20','increment at stock cap must stay capped');
  assert.deepEqual(await active(),[key(b),'inc','BUTTON']);
  await row(checkout,a).locator('[data-dec]').focus();
  await press('Enter');
  assert.equal(await row(checkout,a).count(),0,'decrement at one removes only its item');
  assert.deepEqual(await active(),[key(b),'inc','BUTTON'],'decrement at minimum focuses a non-destructive sibling action');
  await row(checkout,b).locator('[data-remove]').focus();
  await press('Enter');
  assert.equal(await row(checkout,b).count(),0);
  assert.ok(await page.evaluate(()=>document.activeElement !== document.body && !!document.activeElement.getClientRects().length),
    'empty checkout must focus a visible recovery action');
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('href')), '#/catalog');
  await other.evaluate(lines => localStorage.setItem('corte_cart_v1', JSON.stringify(lines)), [{id:a.id,qty:1}]);
  await page.waitForFunction(()=>document.querySelector('[data-checkout-lines] output')?.textContent === '1');
  await page.locator('[data-open-cart]').click();
  await row(rows,a).locator('[data-dec]').focus();
  await press('Enter');
  assert.equal(await row(rows,a).count(),0);
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('href')), '#/catalog',
    'empty cart should focus its visible catalog link');
  console.log('Cart/checkout keyboard increments, bounds, deletion, empty recovery and outside-focus regression passed.');
} finally { await browser.close(); }

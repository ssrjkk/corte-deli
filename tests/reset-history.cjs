/* Exercise the reset button with two pages and an isolated local storefront. */
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:18324/';
const fixture = new URL(base);
assert.ok(fixture.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(fixture.hostname));
const origin = fixture.origin;
const key = 'corte_orders_v1';
const row = number => ({ number, date: number, state: 'new', carrier: 'pickup',
  payment: 'card', paid: true, delivery: 0, total: 100,
  lines: [{ id: 'synthetic-product', qty: 1, grams: null, sum: 100 }] });
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const context = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
    await context.route('**/*', route =>
      new URL(route.request().url()).origin === origin && route.request().method() === 'GET'
        ? route.continue() : route.abort());
    const peer = await context.newPage(), viewer = await context.newPage();
    await peer.goto(base);
    const write = raw => peer.evaluate(([key, raw]) => localStorage.setItem(key, raw), [key, raw]);
    const read = () => viewer.evaluate(key => localStorage.getItem(key), key);
    await write(JSON.stringify([row(1001)]));
    await viewer.goto(base + '#/orders');
    const reset = viewer.locator('[data-reset-shop]');
    await viewer.locator('[data-number="1001"]').waitFor();
    viewer.on('dialog', dialog => dialog.accept());
    await peer.evaluate(key => new Promise(acquired => {
      navigator.locks.request(key, () => new Promise(release => {
        window.releaseResetLock = release; acquired();
      }));
    }), key);
    const newer = JSON.stringify([row(1002), row(1001)]);
    try {
      await reset.click();
      await viewer.waitForFunction(async key =>
        (await navigator.locks.query()).pending.some(lock => lock.name === key), key);
      await write(newer);
    } finally { await peer.evaluate(() => window.releaseResetLock()); }
    // Queue after the reset callback, so a broken implementation cannot pass by racing this read.
    await viewer.evaluate(key => navigator.locks.request(key, () => {}), key);
    assert.equal(await read(), newer, 'a queued reset must not erase newer order history');
    await viewer.locator('[data-number="1002"]').waitFor();
    await reset.click();
    await viewer.waitForFunction(key => localStorage.getItem(key) === '[]', key);
    // A damaged revision is unknown, not an empty shop or the last valid stock.
    const inventory = viewer.locator('[data-stock]');
    await write(newer);
    await viewer.locator('[data-number="1002"]').waitFor();
    assert.ok(await inventory.locator('.ticket-row').count() > 0);
    await write('{broken');
    await viewer.locator('[data-orders]').getByText(/повреждена/).waitFor();
    const assertUnknown = async () => {
      assert.deepEqual({tickets: await viewer.locator('[data-orders] [data-number]').count(), stockRows: await inventory.locator('.ticket-row').count()},
        {tickets: 0, stockRows: 0}, 'do not show stale tickets or unverified stock counts');
      assert.match(await inventory.textContent(), /недоступны/i);
      assert.equal(await read(), '{broken', 'rendering must leave damaged storage intact');
    };
    await assertUnknown();
    await viewer.reload();
    await viewer.locator('[data-orders]').getByText(/повреждена/).waitFor();
    await assertUnknown();
    await write(newer);
    await viewer.locator('[data-number="1002"]').waitFor();
    assert.ok(await inventory.locator('.ticket-row').count() > 0, 'valid history restores stock');
    await write('{broken');
    await viewer.locator('[data-orders]').getByText(/повреждена/).waitFor();
    await reset.click();
    await viewer.waitForFunction(key => localStorage.getItem(key) === '[]', key);
    console.log('Stale history reset refused; fresh and damaged-history resets succeeded');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

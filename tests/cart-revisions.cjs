/* Local synthetic cart revision race. No external requests or live payments. */
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:18324/';
const origin = new URL(base).origin;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const context = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
    await context.route('**/*', r => new URL(r.request().url()).origin === origin && r.request().method() === 'GET' ? r.continue() : r.abort());
    const first = await context.newPage(), stale = await context.newPage();
    // Simulate the second tab's storage event being delayed behind its edit.
    await stale.addInitScript(() => {
      window.addEventListener('storage', event => event.stopImmediatePropagation(), true);
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === 'corte_cart_v1' && window.failCartWrite) throw new DOMException('synthetic failure', 'QuotaExceededError');
        return write.call(this, key, value);
      };
    });
    const catalog = base + '#/catalog?cat=leg';
    await Promise.all([first.goto(catalog), stale.goto(catalog)]);
    const ids = await first.locator('[data-groups] [data-add]').evaluateAll(items => [...new Set(items.map(item => item.dataset.add))]);
    assert(ids.length >= 2);
    const add = (page, id) => page.locator(`[data-groups] [data-add="${id}"]`).first().click();
    const read = () => first.evaluate(() => JSON.parse(localStorage.getItem('corte_cart_v1') || '[]'));
    await add(first, ids[0]);
    await add(stale, ids[1]);
    assert((await read()).some(line => line.id === ids[0]), 'delayed cart event must not erase first tab’s item');
    if (!(await read()).some(line => line.id === ids[1])) await add(stale, ids[1]);
    const saved = await read();
    assert.deepEqual(saved.map(line => [line.id, line.qty]).sort(), ids.slice(0, 2).map(id => [id, 1]).sort());
    await stale.evaluate(() => { window.failCartWrite = true; });
    await add(stale, ids[1]);
    assert.equal((await read()).find(line => line.id === ids[1]).qty, 1);
    if (!(await stale.locator('[data-mini]').isVisible())) await stale.locator('[data-open-cart]').click();
    await stale.locator('[data-mini-open]').click();
    await stale.locator('[data-cart-storage-note]').waitFor({ state: 'visible' });
    await stale.locator('[data-close]').click();
    await add(first, ids[0]);
    // Recovery must preserve the other tab's newer durable cart.
    await stale.evaluate(() => { window.failCartWrite = false; });
    await add(stale, ids[1]);
    assert.equal((await read()).find(line => line.id === ids[0]).qty, 2);
    assert.equal((await read()).find(line => line.id === ids[1]).qty, 1);
    await add(stale, ids[1]);
    assert.equal((await read()).find(line => line.id === ids[1]).qty, 2);
    if (!(await stale.locator('[data-mini]').isVisible())) await stale.locator('[data-open-cart]').click();
    await stale.locator('[data-mini-open]').click();
    await stale.locator('[data-cart-storage-note]').waitFor({ state: 'hidden' });
    console.log('CORTE guarded cart edit passed');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

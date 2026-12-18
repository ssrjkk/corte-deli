// Browser regression check. Run against a local server or the published portfolio.
const { chromium, webkit } = require('playwright-core');
const assert = require('node:assert/strict');
const site = process.argv[2] || 'http://127.0.0.1:8080/';

async function check(engine) {
  const browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {});
  try {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const first = await context.newPage();
    const second = await context.newPage();
    const pages = [first, second];
    const errors = [];
    for (const page of pages) page.on('pageerror', (error) => errors.push(error.message));
    await first.goto(site + '#/catalog?cat=piece');
    await first.locator('[data-groups] [data-add]').first().click();
    await Promise.all(
      pages.map(async (page) => {
        await page.goto(site + '#/checkout');
        await page.locator('#order-consent').check({ force: true });
      }),
    );
    await Promise.all(
      pages.map((page) =>
        page.evaluate(() => {
          document.querySelector('[data-order-form]').requestSubmit();
        }),
      ),
    );
    for (const page of pages) {
      await page.locator('[data-checkout-empty]').waitFor({ timeout: 6000 });
      const orders = await page.evaluate(() => JSON.parse(localStorage.getItem('corte_orders_v1')));
      assert.equal(orders.length, 1);
      assert.equal(orders[0].lines[0].qty, 1);
    }
    assert.deepEqual(errors, []);
    console.log(engine.name(), 'one cart, one order');
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const engine of [chromium, webkit]) await check(engine);
})();

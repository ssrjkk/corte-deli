/* Synthetic offline-only navigation regression. No order or outbound traffic. */
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:18324/';
const origin = new URL(base).origin;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    for (const width of [320, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 720 }, javaScriptEnabled: false, reducedMotion: 'reduce', serviceWorkers: 'block' });
      await page.route('**/*', r => new URL(r.request().url()).origin === origin && r.request().method() === 'GET' ? r.continue() : r.abort());
      await page.goto(base);
      const notice = page.locator('.noscript');
      const bounds = await notice.boundingBox();
      assert(bounds && bounds.y >= 0 && bounds.y < 720, 'no-JS storefront limitation should be visible before the catalog');
      assert.equal(await page.locator('[data-menu-btn]').isVisible(), false, 'a no-JS page must not expose a dead menu control');
      assert.equal(await page.locator('[data-open-cart]').isVisible(), false, 'a no-JS page must not expose a dead cart control');
      const delivery = notice.locator('a[href="#delivery"]');
      assert.equal(await delivery.isVisible(), true, 'static delivery section must be navigable without JavaScript');
      await delivery.press('Enter');
      assert.equal(new URL(page.url()).hash, '#delivery');
      await page.close();
    }
    console.log('CORTE no-JavaScript mobile fallback passed');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
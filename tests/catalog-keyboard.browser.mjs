/* Offline keyboard-only progressive catalogue disclosure. No live services. */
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
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css' };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const context = await browser.newContext({ viewport: { width: 720, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = path.resolve(dir, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    if (url.origin !== new URL(base).origin || route.request().method() !== 'GET' ||
        !file.startsWith(path.resolve(dir) + path.sep) || !(path.extname(file) in mime)) return route.abort();
    return route.fulfill({ contentType: mime[path.extname(file)], body: readFileSync(file) });
  });
  const page = await context.newPage();
  // Olives has multiple expansion steps. Piece fits in one final step.
  for (const category of ['olives', 'piece']) {
    await page.goto(base + '#/catalog?cat=' + category);
    const section = page.locator('#group-' + category);
    await section.waitFor();
    const cards = section.locator('.card .card-media');
    const more = section.locator('[data-group-more]');
    const ids = data.products.filter(p => p.cat === category).map(p => '#/p/' + encodeURIComponent(p.id));
    const hrefs = () => cards.evaluateAll(nodes => nodes.map(n => n.getAttribute('href')));
    assert.deepEqual(await hrefs(), ids.slice(0, 6));
    while (await more.count()) {
      const previous = await cards.count();
      await more.focus();
      await page.keyboard.press('Enter');
      const next = Math.min(previous + 12, ids.length);
      assert.deepEqual(await hrefs(), ids.slice(0, next), 'disclosure preserves visible cards and adds only the next slice');
      const active = await page.evaluate(() => ({
        tag: document.activeElement?.tagName,
        href: document.activeElement?.getAttribute('href'),
      }));
      assert.deepEqual(active, { tag: 'A', href: ids[previous] },
        'keyboard disclosure should enter the newly revealed product, not lose focus');
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement?.closest('.card')?.querySelector('.card-media')?.getAttribute('href')), ids[previous],
        'next tab stays in the first newly revealed card');
    }
    assert.deepEqual(await hrefs(), ids, 'final expansion exposes every product exactly once');
  }
  console.log('Catalogue group keyboard disclosure passed for multi-step and final-only expansion');
} finally {
  await browser.close();
}

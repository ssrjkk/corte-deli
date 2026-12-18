const { webkit, chromium, devices } = require('playwright-core'),
  assert = require('node:assert/strict');
(async () => {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch(engine === webkit ? {} : { channel: 'chrome' });
    try {
      const mobile = engine === webkit,
        name = mobile ? 'mobile' : 'desktop';
      const p = await browser.newPage({
        ...(mobile ? devices['iPhone 15 Pro Max'] : { viewport: { width: 1440, height: 900 } }),
        reducedMotion: 'reduce',
      });
      p.setDefaultTimeout(10000);
      const errors = [];
      p.on('pageerror', (e) => {
        console.log(e.stack);
        errors.push(e.message);
      });
      p.on('response', (r) => {
        if (r.status() >= 400) errors.push(r.url());
      });
      p.on('request', (r) => {
        if (r.method() !== 'GET') errors.push(r.url());
      });
      await p.goto(process.argv[2] || 'http://127.0.0.1:8080/', {
        waitUntil: 'networkidle',
        timeout: 30000,
      });
      await p.locator('.hero-portion').click();
      await p.locator('[data-groups] [data-add]').first().click();
      await p.evaluate(() => (location.hash = '/checkout'));
      await p.locator('[data-order-form] [data-line-weight]').first().fill('350');
      await p.locator('label:has([value=delivery])').click();
      await p.locator('label:has([value=sbp])').click();
      await p.locator('#outcome').selectOption('declined');
      await p.locator('#order-consent').check();
      await p.locator('.summary-submit').click();
      await p.locator('#demo-receipt[open] button').click();
      const ticket = p.locator('[data-orders] article').first();
      await ticket.getByText('Платёж отклонён').waitFor();
      await p.reload({ waitUntil: 'networkidle', timeout: 25000 });
      await ticket.getByText('Повторить оплату').click();
      await ticket.getByText('Начать сборку').click();
      await ticket.getByText('Передать в доставку').waitFor();
      assert((await ticket.innerText()).includes('4650'));
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await ticket.getByText('Отменить и вернуть оплату').click();
      await ticket.getByText('Отменён', { exact: true }).waitFor();
      assert((await ticket.innerText()).includes('5000'));
      await p.locator('[data-stock]').evaluate((e) => (e.parentElement.open = true));
      assert.equal(await p.locator('[data-stock] .ticket-row').count(), 210);
      p.once('dialog', (d) => d.accept());
      await p.locator('[data-reset-shop]').click();
      await p.locator('[data-orders] .lede').waitFor();
      await p.evaluate(() => (location.hash = '/catalog?cat=leg'));
      await p.locator('[data-groups] [data-add]').first().click();
      await p.evaluate(() => (location.hash = '/checkout'));
      await p.locator('[data-pay-pickup]').click();
      await p.locator('#order-consent').check();
      await p.locator('.summary-submit').click();
      await p.locator('#demo-receipt[open] button').click();
      for (const label of ['Начать сборку', 'Завершить сборку', 'Оплатить и получить']) {
        await ticket.getByText(label, { exact: true }).click();
      }
      await ticket.getByText('Получен', { exact: true }).waitFor();
      assert.match(await ticket.innerText(), /Оплачено/);
      assert.match(await ticket.innerText(), /19 шт/);
      assert.deepEqual(errors, []);
      console.log(name, 'passed');
    } finally {
      await browser.close();
    }
  }
})();

/* Local synthetic checkout race regression. Serve public/ on loopback. */
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base=process.env.BASE_URL || 'http://127.0.0.1:18324/';
const origin=new URL(base).origin;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
 try{
  const context=await browser.newContext({reducedMotion:'reduce',serviceWorkers:'block'});
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin&&r.request().method()==='GET'?r.continue():r.abort());
  const blocker=await context.newPage(),buyer=await context.newPage();
  await blocker.goto(base);
  await buyer.goto(base+'#/catalog?cat=leg');
  await buyer.locator('[data-groups] [data-add]').first().click();
  await buyer.evaluate(()=>location.hash='/checkout');
  await buyer.locator('input[name=bankMethod][value=card]').check();
  await buyer.locator('#outcome').selectOption('success');
  await buyer.locator('#order-consent').check();
  await blocker.evaluate(()=>new Promise(acquired=>{
    navigator.locks.request('corte_orders_v1',()=>new Promise(release=>{
      window.releaseOrderLock=release;acquired();
    }));
  }));
  try{
   await buyer.locator('.summary-submit').click();
   assert.equal(await buyer.locator('#outcome').isEnabled(),false);
   assert.equal(await buyer.locator('[data-order-form]').getAttribute('aria-busy'),'true');
  }finally{await blocker.evaluate(()=>window.releaseOrderLock());}
  await buyer.locator('#demo-receipt[open]').waitFor();
  assert.equal(await buyer.locator('[data-order-form]').getAttribute('aria-busy'),'false');
  const saved=await buyer.evaluate(()=>JSON.parse(localStorage.getItem('corte_orders_v1')));
  assert.equal(saved.length,1);
  assert.equal(saved[0].state,'new','queued demo order preserves the confirmed simulated outcome');
  assert.equal(saved[0].paid,true);
  console.log('Queued CORTE checkout snapshot passed');

  const failure=await browser.newContext({reducedMotion:'reduce',serviceWorkers:'block'});
  await failure.route('**/*',r=>new URL(r.request().url()).origin===origin&&r.request().method()==='GET'?r.continue():r.abort());
  await failure.addInitScript(()=>Object.defineProperty(navigator,'locks',{
    value:{request:()=>Promise.reject(new Error('synthetic lock refusal'))}
  }));
  const retry=await failure.newPage();
  await retry.goto(base+'#/catalog?cat=leg');
  await retry.locator('[data-groups] [data-add]').first().click();
  await retry.evaluate(()=>location.hash='/checkout');
  await retry.locator('input[name=bankMethod][value=card]').check();
  await retry.locator('#order-consent').check();
  await retry.locator('.summary-submit').click();
  await retry.locator('[data-checkout-status].is-error').waitFor();
  assert.equal(await retry.locator('[data-order-form]').getAttribute('aria-busy'),'false');
  assert(await retry.locator('#outcome').isEnabled());
  assert(await retry.locator('.summary-submit').isEnabled());
  assert.equal(await retry.evaluate(()=>localStorage.getItem('corte_orders_v1')),null);
  console.log('CORTE local lock refusal restores the form without an order');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
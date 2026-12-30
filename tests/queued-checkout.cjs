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
  const partial=await browser.newContext({reducedMotion:'reduce',serviceWorkers:'block'});
  await partial.route('**/*',r=>new URL(r.request().url()).origin===origin&&r.request().method()==='GET'?r.continue():r.abort());
  await partial.addInitScript(()=>{
   const remove=Storage.prototype.removeItem;
   Storage.prototype.removeItem=function(key){
    if(key==='corte_cart_v1'&&window.rejectCartRemoval)throw new DOMException('synthetic cleanup failure','SecurityError');
    return remove.call(this,key);
   };
  });
  const recovering=await partial.newPage();
  await recovering.goto(base+'#/catalog?cat=leg');
  await recovering.locator('[data-groups] [data-add]').first().click();
  const cartBefore=await recovering.evaluate(()=>localStorage.getItem('corte_cart_v1'));
  await recovering.evaluate(()=>{window.rejectCartRemoval=true;location.hash='/checkout';});
  await recovering.locator('input[name=bankMethod][value=card]').check();
  await recovering.locator('#outcome').selectOption('success');
  await recovering.locator('#order-consent').check();
  await recovering.locator('.summary-submit').click();
  await recovering.locator('[data-checkout-status].is-error').waitFor();
  assert.equal(await recovering.evaluate(()=>localStorage.getItem('corte_orders_v1')),null,'failed cleanup must not leave a hidden saved demo order');
  assert.equal(await recovering.evaluate(()=>localStorage.getItem('corte_cart_v1')),cartBefore,'retry retains the reviewed cart');
  await recovering.evaluate(()=>{window.rejectCartRemoval=false;});
  await recovering.locator('.summary-submit').click();
  await recovering.locator('#demo-receipt[open]').waitFor();
  assert.equal(await recovering.evaluate(()=>JSON.parse(localStorage.getItem('corte_orders_v1')).length),1,'retry should create exactly one demo order');
  console.log('Partial synthetic checkout write rolls back and retries safely');
  const uncertain=await browser.newContext({reducedMotion:'reduce',serviceWorkers:'block'});
  await uncertain.route('**/*',r=>new URL(r.request().url()).origin===origin&&r.request().method()==='GET'?r.continue():r.abort());
  await uncertain.addInitScript(()=>{
   const remove=Storage.prototype.removeItem;
   Storage.prototype.removeItem=function(key){
    if(window.rejectCleanup&&(key==='corte_cart_v1'||key==='corte_orders_v1'))throw new DOMException('synthetic rollback refusal','SecurityError');
    return remove.call(this,key);
   };
  });
  const blocked=await uncertain.newPage();
  await blocked.goto(base+'#/catalog?cat=leg');
  await blocked.locator('[data-groups] [data-add]').first().click();
  await blocked.evaluate(()=>{window.rejectCleanup=true;location.hash='/checkout';});
  await blocked.locator('input[name=bankMethod][value=card]').check();
  await blocked.locator('#outcome').selectOption('success');
  await blocked.locator('#order-consent').check();
  await blocked.locator('.summary-submit').click();
  await blocked.locator('[data-checkout-status].is-error').waitFor();
  assert.match(await blocked.locator('[data-checkout-status]').textContent(),/\u0438\u0441\u0442\u043e\u0440\u0438\u044e/,'uncertain outcome directs reviewer to order history');
  const uncertainStored=await blocked.evaluate(()=>localStorage.getItem('corte_orders_v1'));
  assert.equal(JSON.parse(uncertainStored).length,1);
  await blocked.locator('.summary-submit').click();
  assert.equal(await blocked.evaluate(()=>localStorage.getItem('corte_orders_v1')),uncertainStored,'immediate retry after uncertain rollback cannot duplicate the demo order');
  console.log('Uncertain synthetic checkout outcome prevents immediate duplicate retry');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
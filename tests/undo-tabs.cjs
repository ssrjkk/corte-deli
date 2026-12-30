/* Local browser regression; BASE_URL must serve public/ on loopback. */
const assert = require("node:assert/strict");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || "playwright");
const base=process.env.BASE_URL || "http://127.0.0.1:18321/";
const origin=new URL(base).origin;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
 try{
  const context=await browser.newContext({reducedMotion:'reduce',serviceWorkers:'block'});
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin&&r.request().method()==='GET'?r.continue():r.abort());
  const first=await context.newPage(),second=await context.newPage();
  const catalog=base+'#/catalog?cat=leg';
  await first.goto(catalog);
  const add=first.locator('[data-groups] [data-add]').first();
  const id=await add.getAttribute('data-add');
  await add.click();
  await first.evaluate(()=>location.hash='/checkout');
  const line=first.locator('[data-checkout-lines] .cart-line');
  await line.locator('[data-remove]').click();
  const undo=first.locator('.toast-action');
  await undo.waitFor({state:'visible'});
  await undo.click();
  await line.waitFor({state:'visible'});
  await line.locator('[data-remove]').click();
  await undo.waitFor({state:'visible'});
  await second.goto(catalog);
  await second.locator('[data-groups] [data-add="'+id+'"]').click();
  await line.waitFor({state:'visible'});
  // A previous cart revision must not expose an undo action after another tab
  // has changed the cart, and the hidden toast must not keep a keyboard target.
  const staleAction = await undo.count();
  if (staleAction) await undo.click();
  const saved=await first.evaluate(()=>JSON.parse(localStorage.getItem('corte_cart_v1')));
  assert.equal(saved.length,1);
  assert.equal(saved[0].id,id);
  assert.equal(saved[0].qty,1);
  assert.equal(staleAction,0,'external cart edits invalidate stale undo');
  console.log('Cross-tab undo regression passed');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
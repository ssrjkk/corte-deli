import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {purchase, stock, transition, shipping, parseStoredOrders} from '../public/assets/orders.js';

const {products} = JSON.parse(readFileSync('public/data.js','utf8').split(' = ')[1].trim().slice(0,-1));
const catalog = new Map(products.map(p=>[p.id,p]));
const weight = products.find(p=>p.kind==='weight');
const cart = [{id:weight.id,qty:2,weightG:350}];

test('Every product can be purchased individually at a positive demo price',()=>{
  for (const p of products) {
    const order = purchase(catalog,[],[{id:p.id,qty:1,weightG:50}],'pickup','card');
    assert.ok(order.total>0);
    assert.equal(order.paid,true);
  }
});
test('Weight reservation, failed payment, retry, cancellation and refund',()=>{
  let order = purchase(catalog,[],cart,'cdek','sbp',true);
  assert.equal(order.state,'declined');
  assert.equal(order.paid,false);
  assert.equal(stock(weight,[order]),4300);
  assert.throws(()=>transition(order,'packing'));
  order = transition(order,'new');
  assert.ok(order.paid);
  order = transition(order,'cancelled');
  assert.ok(order.refunded);
  assert.equal(stock(weight,[order]),5000);
  assert.throws(()=>transition(order,'cancelled'));
});
test('Payment on pickup only happens on collection',()=>{
  assert.throws(()=>purchase(catalog,[],cart,'yandex','pay_on_pickup'));
  let order = purchase(catalog,[],cart,'pickup','pay_on_pickup');
  for(const state of ['packing','ready','done']) {
    assert.equal(order.paid,false);
    order = transition(order,state);
  }
  assert.ok(order.paid);
  assert.throws(()=>transition(order,'cancelled'));
  assert.equal(stock(weight,[order]),4300);
});
test('Stock, quantity, weight and shipping rules',()=>{
  const item = products.find(p=>p.kind==='pack');
  const batch = [{id:item.id,qty:20}];
  const order = purchase(catalog,[],batch,'drivee','card');
  assert.equal(stock(item,[order]),0);
  assert.throws(()=>purchase(catalog,[order],batch,'pickup','card'));
  assert.throws(()=>purchase(catalog,[],[...cart,...cart],'pickup','card'));
  for (const [qty,weightG] of [[0,50],[3,2000],[1,49],[1,2001],[1,50.1]])
    assert.throws(()=>purchase(catalog,[],[{id:weight.id,qty,weightG}],'pickup','card'));
  assert.deepEqual([shipping('cdek',4999),shipping('cdek',5000),shipping('drivee',5000),shipping('yandex',5000)],[290,0,790,490]);
});

test('Stored orders reject invalid JSON, non-array payloads and damaged rows without discarding history', () => {
  const valid = purchase(catalog, [], cart, 'pickup', 'card');
  assert.deepEqual(parseStoredOrders(null), []);
  assert.deepEqual(parseStoredOrders(JSON.stringify([valid])), [valid]);
  for (const raw of ['{broken', 'null', '{}', '[null]', '[{"lines":null}]',
    JSON.stringify([{ ...valid, lines: [null] }]),
    JSON.stringify([{ ...valid, number: "1" }]),
    JSON.stringify([{ ...valid, lines: [{ ...valid.lines[0], qty: -1 }] }])]) {
    assert.throws(() => parseStoredOrders(raw), /История демозаказов повреждена/);
  }
});

test('Historical orders keep product IDs removed from a new catalogue', () => {
  const order = purchase(catalog, [], cart, 'pickup', 'card');
  order.lines[0].id = 'removed-product';
  assert.deepEqual(parseStoredOrders(JSON.stringify([order])), [order]);
  assert.equal(stock(weight, [order]), 5000);
});

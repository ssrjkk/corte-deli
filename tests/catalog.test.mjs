import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = name => readFileSync('public/' + name, 'utf8');
const {products, kits, categories} = JSON.parse(read('data.js').split('window.SITE_DATA = ')[1].trim().slice(0,-1));
const items = new Map(products.map(p => [p.id, p]));

test('Every product belongs to a category and references local assets', () => {
  assert.equal(items.size, 210);
  for (const p of products) {
    assert.match(p.id, /^ct-\d{4}$/);
    assert.ok(categories.some(c => c.cat === p.cat));
    for (const path of [p.image,p.thumb].filter(Boolean)) {
      assert.ok(path.startsWith('assets/img/') && existsSync('public/' + path), path);
    }
  }
});

test('Kit totals match catalog prices', () => {
  assert.equal(kits.length, 3);
  for (const kit of kits) {
    assert.ok(existsSync('public/' + kit.image));
    assert.equal(kit.total, kit.items.reduce((sum,p) => sum + items.get(p.id).price, 0));
  }
});

test('Demo blocks form submission and outbound API calls', () => {
  const html = read('index.html');
  assert.match(html, /form-action 'none'/);
  assert.match(html, /connect-src 'none'/);
  assert.doesNotMatch(html, /tel:|mailto:|t\.me\/|wa\.me\//i);
  for (const [,id] of html.matchAll(/href="#\/p\/([^"]+)"/g)) assert.ok(items.has(id));
});

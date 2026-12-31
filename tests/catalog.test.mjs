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
    for (const item of kit.items) {
      assert.equal(item.image, items.get(item.id).image);
      assert.equal(item.thumb, items.get(item.id).thumb);
    }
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

test('CORTE product shots have matching thumbnails', () => {
  const branded = products.filter(p => (p.aging && ['sliced', 'leg', 'piece'].includes(p.cat))
    || ['ct-1038', 'ct-1150', 'ct-1183'].includes(p.id));
  assert.equal(branded.length, 29);
  for (const p of branded) {
    assert.ok(p.image.startsWith('assets/img/corte-'), p.id);
    assert.equal(p.thumb, p.image.replace('img/', 'img/thumbs/'));
  }
});


test('Legacy receipt is hidden when closed and styled above the overlay when opened', () => {
  const css = readFileSync('public/styles.css','utf8');
  const app = readFileSync('public/app.js','utf8');
  assert.match(css, /#demo-receipt:not\(\[open\]\),[\s\S]*?display: none/);
  assert.match(css, /html\.legacy-modal #demo-receipt\[open\] \{[^}]*z-index: 60/);
  assert.match(app, /for \(const dlg of \[el.cart, el.quickDialog, document.querySelector\('#demo-receipt'\)\]\)/);
});

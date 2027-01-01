// Grids for every screen shape: which one a screen gets, a view on a shape it was not made for, and what is kept.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGUE, SHAPES, SHAPE_NAMES, MOST, MAX_VIEW, shapeFor, shapeOn, recipe, readyView, startOn, layoutOf, withLayout, without, piecesOf, checkView, usable, sizeOf, turned, sameView } from '../public/board.js';
import { SECTIONS } from '../public/mfd.js';
import { Setup, MAX_IMPORT } from '../src/setup.js';
import { startServer } from '../src/server.js';
import { openPage, picture } from './lib/page.js';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const ids = (pieces) => pieces.map((one) => one.p).sort(); const names = Object.keys(SHAPES);
const small = (n) => [...CATALOGUE.values()].filter((p) => p.type === 'key').slice(0, n).map((p) => p.id);
const grid = (list, cols, s = 'small') => list.map((p, i) => ({ p, s, x: i % cols, y: Math.floor(i / cols) }));

test('each screen gets the grid nearest to its shape, and a phone never gets tiny squares', () => {
  const want = { '1024x600': 'wide', '800x480': 'wide', '1920x1080': 'wide', '1280x800': 'wide', '1024x768': 'classic', '800x600': 'classic', '768x1024': 'classicTall', '1080x1080': 'square', '800x800': 'square', '720x720': 'square', '2560x1080': 'ultra', '3440x1440': 'ultra', '1080x2560': 'ultraTall', '1920x480': 'bar', '1920x515': 'bar', '5120x1440': 'bar', '480x1920': 'barTall', '1080x1920': 'tall', '600x1024': 'tall', '844x390': 'wide', '932x430': 'wide', '956x350': 'wide', '667x331': 'wide', '390x844': 'tall', '430x932': 'tall', '375x667': 'tall', '360x740': 'tall' };
  for (const [size, shape] of Object.entries(want)) assert.equal(shapeFor(...size.split('x').map(Number)), shape, size);
  assert.deepEqual(Object.keys(SHAPE_NAMES), names); for (const bad of [[0, 0], [NaN, 5], []]) assert.equal(shapeFor(...bad), 'wide');
});
test('at the border between two shapes a screen keeps the one it has', () => {
  for (const [from, to, h] of [[1000, 2400, 800], [600, 1100, 800]]) {
    let now = null; let changes = 0; for (let w = from; w < to; w++) for (const by of [0, 8, -8, 0]) { const next = shapeFor(w + by, h, now); if (now && next !== now) changes++; now = next; }
    assert.ok(changes <= 3, `${changes} changes`);
  }
});
test('what the player said a screen is comes first, turned when the screen is, and not on a phone it does not suit', () => {
  assert.equal(shapeOn(1920, 1080, { wished: 'ultra' }), 'ultra'); assert.equal(shapeOn(1080, 1920, { wished: 'ultra' }), 'ultraTall'); assert.equal(shapeOn(1080, 1920, { wished: 'square' }), 'square');
  assert.equal(shapeOn(844, 390, { wished: 'bar' }), 'wide'); for (const wished of [null, undefined, 'hexagon', 'constructor', 4]) assert.equal(shapeOn(1024, 768, { wished }), 'classic');
});
test('every ready-made view fits every shape, shown and as a copy, and keeps its buttons', () => {
  for (const kind of ['ship', 'ground', 'hover']) for (const name of Object.keys(SECTIONS)) for (const shape of names) {
    const pieces = recipe(name, { kind }); const what = `${kind} ${name} ${shape}`; const [cols, rows] = SHAPES[shape];
    const shown = layoutOf({ shape: 'wide', pieces }, shape); assert.deepEqual(shown.left, [], what); assert.deepEqual(ids(shown.pieces), ids(pieces), what); assert.equal(usable({ shape, pieces: shown.pieces }).length, pieces.length, what);
    assert.ok(shown.cols <= cols && shown.rows <= rows && shown.pieces.every((one) => { const [w, h] = sizeOf(one); return one.x + w <= shown.cols && one.y + h <= shown.rows; }), `${what}: all of it is drawn`);
    const copy = startOn(shape, pieces); assert.deepEqual(ids(copy), ids(pieces), what); assert.doesNotThrow(() => checkView({ name: 'x', shape, pieces: copy }), what);
  }
});
test('on a similar shape a view stays as it is, and on another it keeps features beside what belongs to them', () => {
  const pieces = recipe('status'); const by = (list) => [...list].sort((a, b) => a.p.localeCompare(b.p));
  for (const shape of ['ultra', 'bar', 'classic']) { const l = layoutOf({ shape: 'wide', pieces }, shape); assert.deepEqual(by(l.pieces), by(pieces)); assert.deepEqual([l.cols, l.rows], [8, 4]); }
});
test('pieces get smaller before one is left out, and what is left out is told and never lost', () => {
  const large = small(12).map((p, i) => ({ p, s: 'large', x: (i % 4) * 2, y: Math.floor(i / 4) * 2 })); const view = { name: 'Big', shape: 'classic', pieces: large };
  const l = layoutOf(view, 'wide'); assert.equal(l.left.length, 0); assert.equal(l.pieces.length, 12); assert.ok(l.pieces.every((one) => one.s === 'medium'));
  const full = { name: 'Full', shape: 'bar', pieces: grid(small(64), 16) }; assert.equal(full.pieces.length, MOST); checkView(full);
  const tall = layoutOf(full, 'tall'); assert.equal(tall.pieces.length, 32); assert.equal(tall.left.length, 32); assert.equal(turned(full, 'tall'), null);
  assert.deepEqual(tall.pieces.map((one) => one.p), full.pieces.slice(0, 32).map((one) => one.p), 'the first ones, in the same order');
  const saved = checkView(withLayout(full, 'tall', tall.pieces)); assert.deepEqual(ids(piecesOf(saved)), ids(full.pieces)); assert.deepEqual(saved.pieces, full.pieces);
});
test('a layout by hand is used on its own shape, and the others stay as they were', () => {
  const pieces = recipe('power'); const mine = layoutOf({ shape: 'wide', pieces }, 'square').pieces.map((one) => ({ ...one })); [mine[0].y, mine[0].x] = [0, 0]; const only = mine.filter((one) => one.p.startsWith('read.')).map((one, y) => ({ ...one, x: 4, y }));
  const view = withLayout({ name: 'P', shape: 'wide', pieces }, 'square', only); const l = layoutOf(view, 'square'); assert.ok(l.hand); assert.deepEqual([l.cols, l.rows], [6, 6]);
  assert.deepEqual(l.pieces.slice(0, only.length), only); assert.deepEqual(ids(l.pieces), ids(pieces), 'what the layout does not have yet comes in where there is room');
  assert.deepEqual(layoutOf(view, 'wide').pieces, pieces); assert.deepEqual(withLayout(view, 'square', null).layouts, {}); assert.ok(sameView(checkView(withLayout(view, 'square', null)), checkView({ name: 'P', shape: 'wide', pieces })), 'back to automatic leaves nothing behind');
});
test('adding on one shape adds everywhere, removing removes everywhere, and nothing without a place is lost', () => {
  const [a, b, c] = small(3); const one = (p, x) => ({ p, s: 'small', x, y: 0 }); const view = { name: 'V', shape: 'wide', pieces: [one(a, 0), one(b, 1)] };
  const more = withLayout(view, 'tall', [one(b, 0), one(a, 1), one(c, 2)]); assert.deepEqual(ids(layoutOf(more, 'wide').pieces), [a, b, c].sort()); assert.deepEqual(ids(layoutOf(more, 'square').pieces), [a, b, c].sort());
  const auto = withLayout(more, 'tall', null); assert.deepEqual(auto.spare.map((x) => x.p), [c], 'it was only on that shape'); assert.ok(ids(layoutOf(checkView(auto), 'wide').pieces).includes(c));
  const less = without(more, a); for (const shape of names) assert.ok(!ids(layoutOf(less, shape).pieces).includes(a), shape);
  const twice = { name: 'V', shape: 'wide', pieces: [one(a, 0), one(a, 3)], layouts: { tall: [one(a, 1), one(a, 2)] } }; const once = without(twice, a, 1); assert.deepEqual(once.pieces, [one(a, 0)]); assert.deepEqual(once.layouts.tall, [one(a, 1)]); assert.equal(piecesOf(once).length, 1);
});
test('views from before are unchanged, and shapes and pieces from a newer version are kept', () => {
  const old = { name: 'Old', shape: 'tall', pieces: [{ p: 'key.v_lights', s: 'large', x: 2, y: 6 }] }; assert.deepEqual(checkView(old), old); assert.deepEqual(layoutOf(old, 'tall').pieces, old.pieces);
  const later = { p: 'view.hologram', s: 'huge', x: 30, y: 20 }; const next = { name: 'New', shape: 'hexagon', pieces: [later, { p: 'key.v_lights', s: 'small', x: 20, y: 9 }], layouts: { circle: [later], wide: [{ ...later, x: 1, y: 1 }] } };
  assert.deepEqual(checkView(next), next); assert.deepEqual(new Setup({ ...new Setup(null).all(), own: { 'my-aaaa': { ...next, rev: 4 } } }).all().own['my-aaaa'], { ...next, rev: 4 });
  for (const shape of names) assert.deepEqual(ids(layoutOf(next, shape).pieces), ['key.v_lights'], shape);
  const bad = { ...old, layouts: { wide: [{ p: 'key.v_lights', s: 'small', x: 9, y: 0 }], square: [{ p: 'key.v_lights', s: 'small', x: 1, y: 1 }] } }; assert.throws(() => checkView(bad)); assert.deepEqual(Object.keys(checkView(bad, { saved: true }).layouts), ['square'], 'one bad layout does not cost the view');
  assert.throws(() => checkView({ ...old, layouts: JSON.parse('{"__proto__":[]}') })); assert.throws(() => checkView({ ...old, layouts: { wide: [...old.pieces.map((p) => ({ ...p, y: 0 })), ...old.pieces.map((p) => ({ ...p, y: 1 }))] } }), /same place/);
});
test('a setup file carries the layouts, and another arrangement is another view', () => {
  const a = new Setup(null); const v = a.saveView({ view: { name: 'Mine', shape: 'wide', pieces: recipe('power'), layouts: { square: startOn('square', recipe('power')) } } }); const file = JSON.parse(JSON.stringify(a.all()));
  const b = new Setup(null); b.import(file); assert.deepEqual(b.all().own, a.all().own); b.import(file); assert.equal(Object.keys(b.all().own).length, 1);
  b.saveView({ id: v.id, rev: 1, view: withLayout({ ...v }, 'square', null) }); b.import(file); assert.equal(Object.keys(b.all().own).length, 2);
});
test('the fullest view and forty of them can be saved and loaded', async () => {
  const long = small(64).sort((x, y) => y.length - x.length); const layouts = Object.fromEntries(names.filter((n) => n !== 'bar').map((n) => { const [cols, rows] = SHAPES[n]; return [n, grid(long.slice(0, cols * rows), cols)]; }));
  const view = { name: 'Everything', shape: 'bar', pieces: grid(long, 16), layouts }; const text = JSON.stringify({ id: 'my-12345678', rev: 100, view }); assert.ok(text.length > 10000 && text.length < MAX_VIEW * 0.7, `${text.length} characters`);
  const own = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`my-aaaa${String(i).padStart(4, '0')}`, { ...view, name: `View ${i} x`, rev: 1 }]));
  const file = JSON.stringify({ ...new Setup(null).all(), own }, null, 2); assert.ok(file.length < MAX_IMPORT * 0.8, `${file.length} characters`);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-shapes-')); const app = await startServer({ port: 0, dataDir }); const post = (p, body) => fetch(app.url + p, { method: 'POST', headers: { 'x-kneeboard': '1' }, body });
  try {
    const saved = await post('/api/views', JSON.stringify({ view })); assert.equal(saved.status, 200); assert.equal(Object.keys((await saved.json()).layouts).length, 8);
    assert.equal((await post('/api/views', JSON.stringify({ view, more: 'x'.repeat(MAX_VIEW) }))).status, 413); assert.equal((await post('/api/setup/cell', JSON.stringify({ more: 'x'.repeat(10000) }))).status, 413);
    const [id] = Object.keys((await (await fetch(`${app.url}/api/setup`)).json()).own); await post('/api/views/delete', JSON.stringify({ id }));
    const loaded = await post('/api/setup/import', file); assert.equal(loaded.status, 200); assert.equal(Object.keys((await loaded.json()).own).length, 40);
  } finally { await app.close(); }
});
test('a screen draws the grid of its own shape, and says what has no room', async () => {
  openPage(); const { boardView } = await import('../public/board-view.js'); const context = { kit: { wire: () => () => {} }, layout: {}, craft: {} };
  const view = { name: 'Full', shape: 'bar', pieces: grid(small(35), 16) }; const at = (on, more) => { const { node } = boardView({ ...view, on, ...more }, context); return { node, board: node.matches('.board') ? node : node.querySelector('.board'), text: picture(node) }; };
  assert.equal(at('bar').board.dataset.shape, 'bar'); assert.ok(!at('bar').text.includes('No room')); const wide = at('wide'); assert.equal(wide.board.dataset.shape, 'wide'); assert.equal(wide.board.children.length, 32); assert.match(wide.text, /No room on this screen: /);
  assert.ok(!at('wide', { editing: true }).text.includes('No room'));
});
test('every ready-made view has all its pieces on every shape, each in a size it has and none in the way of another', () => {
  for (const kind of ['ship', 'ground', 'hover']) for (const name of Object.keys(SECTIONS)) for (const shape of Object.keys(SHAPES)) {
    const { pieces } = readyView(name, name, shape, { kind, chosen: {} }); const what = `${kind} ${name} ${shape}`; assert.deepEqual(pieces.map(({ p }) => p).sort(), recipe(name, { kind }).map(({ p }) => p).sort(), what);
    for (const one of pieces) assert.ok(sizeOf(one), `${what} ${one.p} ${one.s}`); assert.equal(usable({ shape, pieces }).length, pieces.length, what); checkView({ name: 'x', shape, pieces });
  }
});

test('every piece has its sizes in the three places small, medium and large, or one size of its own', async () => {
  const { sizesOf } = await import('../public/screens-page-piece.js'); const { CATALOGUE: every } = await import('../public/board.js');
  for (const p of every.values()) { const names = Object.keys(p.sizes); const three = sizesOf(names); assert.equal(three.length, 3); assert.deepEqual(three.filter(Boolean).sort(), names.filter((x) => x !== 'fixed').sort(), p.id); }
});

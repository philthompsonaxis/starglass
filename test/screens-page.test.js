// The Screens page: what waits for Save all, one Undo for all of it, and changes made on another device meanwhile.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Setup, setupApi, setupDeviceApi } from '../src/setup.js';
import { createModel, isNew } from '../public/screens-page-model.js';

const json = (v) => JSON.parse(JSON.stringify(v)); const PIECE = (x) => ({ p: 'read.speed', s: 's', x, y: 0 }); const view = (name, ...xs) => ({ name, shape: 'wide', pieces: xs.map(PIECE) });
/** The page and the server it talks to. other() posts as another device; the page hears of it with take(). */
function both() {
  const setup = new Setup(null); const api = { ...setupDeviceApi(setup, () => new Set()), ...setupApi(setup) }; const sent = []; const model = createModel(); let broken = null;
  const other = async (path, body) => json(await api[`POST ${path}`](json(body), null, null)); const all = () => json(setup.all());
  const post = async (path, body) => { sent.push(path); if (broken?.(path, body)) throw new Error('The disk is full.'); return other(path, body); };
  model.take(all()); return { setup, model, other, all, post, sent, cp: setup.all().active, hear: () => model.take(all()), fail: (test_) => { broken = test_; }, cell: (n, s = 'ship') => setup.all().cockpits[setup.all().active].screens[n].views[s] };
}

test('nothing is saved before Save all, and Undo goes back over views, places and the desk in order', async () => {
  const { model, cp, cell, post, sent } = both(); const was = cell(1); const desk = [{ screen: 1, shape: null, x: 0, y: 0 }];
  const key = model.add(view('My Compass', 0), 'Speed added', { cell: { cp, s: 'ship', n: 1 }, from: was }); assert.ok(isNew(key)); assert.equal(model.cell(cp, 'ship', 1), key);
  model.change(key, view('My Compass', 0, 3), 'Another'); model.put(cp, 'ship', { 2: 'scanning' }, 'Scanning is on Screen 2'); model.setDesk(desk, 'The desk'); assert.equal(sent.length, 0); assert.equal(cell(1), was);
  assert.equal(model.undo(), 'The desk'); assert.equal(model.undo(), 'Scanning is on Screen 2'); assert.equal(model.undo(), 'Another'); assert.equal(model.view(key).pieces.length, 1); assert.equal(model.undo(), 'Speed added'); assert.equal(model.dirty, false); assert.equal(model.undo(), null);
  assert.deepEqual(await model.save(post), []); assert.equal(sent.length, 0, 'with nothing changed, nothing is sent');
});
test('Save all saves everything, new views get their id everywhere, and Undo still works after it', async () => {
  const { model, cp, cell, post, all } = both(); const was = cell(1); const key = model.add(view('Mine', 0), 'Made', { cell: { cp, s: 'ship', n: 1 } }); model.put(cp, 'mining', { 3: key }, 'Placed'); model.setDesk([{ screen: 1, shape: null, x: 0, y: 0 }], 'Desk');
  assert.deepEqual(await model.save(post), []); assert.equal(model.dirty, false); const id = cell(1); assert.match(id, /^my-/); assert.equal(cell(3, 'mining'), id); assert.equal(all().own[id].name, 'Mine'); assert.equal(all().desk.length, 1);
  assert.equal(model.undo(), 'Desk'); assert.ok(model.dirty); model.undo(); model.undo(); assert.equal(model.cell(cp, 'ship', 1), was); assert.deepEqual(await model.save(post), []); assert.equal(cell(1), was); assert.ok(all().own[id], 'a saved view is only deleted when the player says so');
});
test('a piece that goes from one screen to another is one step', () => {
  const { model, cp } = both(); const a = model.add(view('A', 0, 3), 'a', { cell: { cp, s: 'ship', n: 1 } }); const b = model.add(view('B'), 'b', { cell: { cp, s: 'ship', n: 2 } });
  model.group('Speed went over', () => { model.change(b, view('B', 0), 'added'); model.change(a, view('A', 3), 'removed'); }); assert.equal(model.lastText, 'Speed went over'); assert.equal(model.undo(), 'Speed went over'); assert.equal(model.view(a).pieces.length, 2); assert.equal(model.view(b).pieces.length, 0);
});
test('a part that is refused stays, is named, and does not hold the others back', async () => {
  const { model, cp, cell, post, fail } = both(); const was = cell(4); model.put(cp, 'ship', { 2: 'scanning', 4: 'weapons' }, 'Two'); model.put(cp, 'mining', { 1: 'power' }, 'One');
  fail((path, body) => path === '/api/cockpits/cells' && body.views[4]); const failed = await model.save(post, (k) => k.split('|')[2]); assert.deepEqual(failed, [{ what: '4', why: 'The disk is full.' }]);
  assert.equal(cell(2), 'scanning'); assert.equal(cell(1, 'mining'), 'power'); assert.equal(cell(4), was); assert.equal(model.count, 1); fail(null); assert.deepEqual(await model.save(post), []); assert.equal(cell(4), 'weapons');
});
test('a screen never gets a view that could not be saved', async () => {
  const { model, cp, cell, post, fail } = both(); const was = cell(1); model.add(view('Mine', 0), 'Made', { cell: { cp, s: 'ship', n: 1 } }); fail((path) => path === '/api/views');
  const failed = await model.save(post); assert.equal(failed[0].what, 'Mine'); assert.equal(cell(1), was); assert.equal(model.count, 2); fail(null); assert.deepEqual(await model.save(post), []); assert.match(cell(1), /^my-/);
});
test('what another device changed meanwhile is a question, never overwritten', async () => {
  const { model, cp, cell, post, other, hear, all } = both(); const { id, rev } = await other('/api/views', { view: view('Shared', 0) }); hear();
  model.change(id, view('Shared', 0, 3), 'Mine'); model.put(cp, 'ship', { 3: 'scanning', 1: id }, 'Placed'); await other('/api/views', { id, rev, view: view('Theirs', 6) }); await other('/api/cockpits/cells', { cockpit: cp, situation: 'ship', views: { 3: 'weapons' }, was: { 3: cell(3) } }); hear();
  const clashes = model.clashes(); assert.deepEqual(clashes.map((c) => c.kind), ['view', 'cell']); assert.equal(clashes[1].theirs, 'weapons');
  const failed = await model.save(post); assert.ok(failed.length); assert.equal(all().own[id].name, 'Theirs'); assert.equal(cell(3), 'weapons'); // without an answer the server refuses
  const to = model.decide(model.clashes().find((c) => c.kind === 'view'), true, { name: 'Shared 2', cells: [`${cp}|ship|1`] }); assert.ok(isNew(to)); model.decide(model.clashes().find((c) => c.kind === 'cell'), false); assert.deepEqual(await model.save(post), []);
  assert.deepEqual(Object.values(all().own).map((v) => [v.name, v.pieces.length]).sort(), [['Shared 2', 2], ['Theirs', 1]]); assert.equal(all().own[cell(1)].name, 'Shared 2'); assert.equal(cell(3), 'weapons');
});
test('a view that was deleted on another device while it was changed here is kept, in its places', async () => {
  const { model, cp, cell, post, other, hear, all } = both(); const { id } = await other('/api/views', { view: view('Shared', 0) }); await other('/api/cockpits/cells', { cockpit: cp, situation: 'ship', views: { 2: id }, was: { 2: cell(2) } }); hear();
  model.change(id, view('Shared', 0, 3), 'Mine'); await other('/api/views/delete', { id }); const told = hear(); assert.match(told.join(), /deleted on another device/); assert.equal(model.cell(cp, 'ship', 2), id);
  assert.deepEqual(await model.save(post), []); assert.equal(Object.keys(all().own).length, 1); assert.equal(all().own[cell(2)].pieces.length, 2); assert.notEqual(cell(2), id);
});
test('what was not saved is there after a reload, also when it refers to something that is gone', async () => {
  const { model, cp, other, hear, all, cell } = both(); const { id } = await other('/api/views', { view: view('Shared', 0) }); hear(); model.add(view('Mine', 0), 'Made', { cell: { cp, s: 'ship', n: 1 } }); model.change(id, view('Shared', 0, 3), 'Mine'); model.put(cp, 'ship', { 2: 'scanning' }, 'x');
  const kept = json(model.dump()); await other('/api/views/delete', { id }); const again = createModel(); assert.ok(again.restore(kept)); again.take(all()); again.settle(); assert.equal(again.view(again.cell(cp, 'ship', 1)).name, 'Mine'); assert.equal(again.cell(cp, 'ship', 2), 'scanning'); assert.equal(Object.values(again.own()).length, 2);
  const third = again.add(view('Third'), 'x'); assert.equal(Object.keys(again.own()).length, 3, `${third} is another key`); assert.ok(cell(1));
  for (const bad of [null, {}, { v: 1, views: { __proto__: 1, 'new-1': { view: 5 } }, cells: { 'cp-zzzz|ship|99': 1 }, slots: 7, desk: 'x' }]) { const m = createModel(); assert.ok(!m.restore(bad)); m.take(all()); m.settle(); assert.equal(m.dirty, false); }
});
test('Undo brings back the screens of before a setup file', () => {
  const { model, cp, setup, hear } = both(); const before = json(model.base.cockpits[cp].screens); setup.setCells({ cockpit: cp, situation: 'ship', views: { 1: 'power' }, was: { 1: before[1].views.ship } }); hear(); model.replaced(cp, before, 'Loaded'); assert.equal(model.dirty, false); assert.equal(model.undo(), 'Loaded'); assert.equal(model.cell(cp, 'ship', 1), before[1].views.ship); assert.equal(model.count, 1);
});

// Views the player makes: the pieces, where they may go, saving them, and how they are drawn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGUE, SIZES, SHAPES, recipe, usable, turned, fits, place, moved, checkView, sizeOf, onFoot } from '../public/board.js';
import { SECTIONS, DECK_CONTROLS } from '../public/mfd.js';
import { PAGES } from '../public/pages.js';
import { isDangerous } from '../public/format.js';
import { demoFrame } from '../src/mock.js';
import { createReader } from '../public/reading.js';
import { openPage, picture } from './lib/page.js';
import { Setup, setupApi, setupDeviceApi } from '../src/setup.js';
import { DEFAULTS, createSwitcher } from '../public/situations.js';

const view = (over = {}) => ({ name: 'Mine', shape: 'wide', pieces: [{ p: 'key.v_lights', s: 'small', x: 0, y: 0 }], ...over });
const boxes = (pieces) => pieces.reduce((n, one) => { const [w, h] = sizeOf(one); return n + w * h; }, 0);

test('every ready-made view has a copy that fits, upright too, with all its buttons', () => {
  for (const kind of ['ship', 'ground', 'hover']) for (const name of Object.keys(SECTIONS)) {
    const pieces = recipe(name, { kind }); assert.ok(pieces.length, name);
    assert.deepEqual(usable({ shape: 'wide', pieces }), pieces, `${kind} ${name}`);
    assert.equal(turned({ shape: 'wide', pieces }, 'tall')?.length, pieces.length, `${kind} ${name} upright`);
    assert.doesNotThrow(() => checkView(view({ pieces })));
  }
  const swapped = recipe('power', { chosen: { a: 'read.speed', d: 'key.doors', c: 'key.nonsense' } }).map((one) => one.p);
  assert.ok(swapped.includes('read.speed') && swapped.includes('key.v_toggle_all_doors'), 'what was swapped with Edit gauges comes along');
});
test('every control is a button in three sizes, and a risky one keeps its second press', () => {
  for (const { action } of [...DECK_CONTROLS, ...Object.values(PAGES).flatMap((p) => p.keys)]) {
    const piece = CATALOGUE.get(`key.${action}`); assert.ok(piece, action); assert.equal(piece.sizes, SIZES); assert.equal(piece.def.action, action);
    assert.equal(Boolean(piece.def.confirm), isDangerous(action), action);
  }
  for (const p of CATALOGUE.values()) if (p.type === 'feature') assert.deepEqual(Object.keys(p.sizes), ['fixed'], p.id);
});
test('a piece stays on the grid and never covers another', () => {
  const a = { p: 'view.ship', s: 'fixed', x: 0, y: 0 }; const b = { p: 'key.v_lights', s: 'large', x: 4, y: 0 };
  assert.ok(fits('wide', [a], b)); assert.ok(!fits('wide', [a], { ...b, x: 3 })); assert.ok(!fits('wide', [], { ...b, x: 7 })); assert.ok(!fits('wide', [], { ...b, s: 'huge' }));
  assert.deepEqual(place('wide', [a], { p: 'view.guns', s: 'fixed' }), { p: 'view.guns', s: 'fixed', x: 4, y: 0 }); assert.equal(place('wide', [a, { ...a, x: 4 }], b), null);
});
test('what is in the way moves over, and nothing is lost', () => {
  for (const name of Object.keys(SECTIONS)) {
    const pieces = recipe(name);
    pieces.forEach((one, i) => { for (let x = 0; x < 8; x++) for (let y = 0; y < 4; y++) for (const s of Object.keys(CATALOGUE.get(one.p).sizes)) {
      const out = moved('wide', pieces, i, { x, y, s }); if (!out) continue;
      assert.equal(out.length, pieces.length); assert.deepEqual(usable({ shape: 'wide', pieces: out }).length, pieces.length); assert.equal(out[i].s, s);
      assert.deepEqual(out.map((o) => o.p), pieces.map((o) => o.p)); assert.ok(boxes(out) <= 32);
    } });
  }
});
test('every piece draws, with a reading, without one, and in a vehicle the game says nothing about', async () => {
  openPage(); const { createDeck } = await import('../public/deck.js'); const { MAKERS } = await import('../public/makers/index.js');
  document.documentElement.toggleAttribute('data-compact', true); globalThis.localStorage ??= { getItem: () => null, setItem() {} };
  const errors = []; const { error } = console; console.error = (...a) => errors.push(a[0]); const read = createReader(); const frame = read(demoFrame(30, { mode: 'flight', gear: false, vtol: false }, 1));
  try {
    for (const kind of ['ship', 'ground', 'hover']) for (const maker of [undefined, ...MAKERS]) for (const p of maker ? ['view.compass', 'view.lights', 'view.ship', 'view.drive'] : [...CATALOGUE.keys()]) {
      const pieces = [{ p, s: Object.keys(CATALOGUE.get(p).sizes)[0], x: 0, y: 0 }]; const host = document.createElement('div');
      const deck = createDeck(host, (b, def, sub) => () => {}, { maker, kind, money() {}, own: () => ({ name: 'Mine', shape: 'wide', pieces }) }); deck.single('my-1234', { step() {}, open() {}, menu() {} });
      deck.update(null, null, ''); deck.update(frame, null, ''); deck.update({ ...frame, vehicle: null, weapons: null }, null, ''); assert.ok(picture(host).length > 20, p);
    }
  } finally { console.error = error; }
  assert.deepEqual(errors, []);
});
test('the server refuses a view that is not one', () => {
  for (const bad of [null, {}, view({ name: ' ' }), view({ name: 'x'.repeat(31) }), view({ shape: 'round!' }), view({ shape: 7 }), view({ shape: '__proto__' }), view({ pieces: {} }), view({ pieces: [{ p: 'key.<b>', s: 'small', x: 0, y: 0 }] }), view({ pieces: [{ p: 'key.v_lights', s: 'small', x: 8, y: 0 }] }), view({ pieces: [{ p: 'key.v_lights', s: 'small', x: 0.5, y: 0 }] }), view({ pieces: [...view().pieces, ...view().pieces] }), view({ pieces: Array(65).fill(view().pieces[0]) })]) assert.throws(() => checkView(bad));
  const later = { p: 'view.hologram', s: 'fixed', x: 0, y: 0 }; assert.deepEqual(checkView(view({ pieces: [later] })).pieces, [later], 'a piece from a newer version is kept'); assert.deepEqual(usable(view({ pieces: [later] })), []);
});
test('views are saved, changed, shown by any screen and deleted', () => {
  let kept = null; const s = new Setup(null, (d) => { kept = d; }); const one = s.saveView({ view: view() });
  assert.throws(() => s.saveView({ view: view({ name: 'mine' }) }), /already a view/); assert.throws(() => s.saveView({ view: view({ name: 'Compass' }) }), /already a view/);
  s.setCell(3, 'ship', one.id); assert.equal(new Setup(JSON.parse(JSON.stringify(kept))).screen(3).views.ship, one.id);
  const two = s.saveView({ id: one.id, rev: one.rev, view: view({ name: 'Mine 2' }) }); assert.equal(two.rev, 2);
  assert.throws(() => s.saveView({ id: one.id, rev: 1, view: view() }), /changed on another screen/); assert.throws(() => s.saveView({ id: 'my-00000000', rev: 1, view: view() }), /deleted/); assert.throws(() => s.saveView({ id: '__proto__', view: view() }));
  s.removeView(one.id); assert.equal(s.screen(3).views.ship, DEFAULTS[3].ship); assert.deepEqual(s.all().own, {});
});
test('a setup file brings its views along and never takes yours away', () => {
  const a = new Setup(null); const mine = a.saveView({ view: view() }); a.setCell(1, 'ship', mine.id);
  const b = new Setup(null); const theirs = b.saveView({ view: view({ name: 'Theirs' }) }); const out = b.import(JSON.parse(JSON.stringify(a.all())));
  assert.deepEqual(Object.keys(out.own).sort(), [mine.id, theirs.id].sort()); assert.equal(b.screen(1).views.ship, mine.id); assert.equal(out.ignored, 0);
  const broken = a.all(); broken.own[mine.id].shape = 'not a shape'; assert.equal(new Setup(null).import(broken).ignored, 2, 'the view and the place that showed it');
});
test('a device needs a screen open to save a view, and cannot delete one', () => {
  const s = new Setup(null); const open = new Set(); const save = setupDeviceApi(s, () => open)['POST /api/views'];
  assert.throws(() => save({ view: view() }, null, { id: 'a' }), /not showing/); assert.throws(() => save({ view: view() }, null, undefined), /gaming PC/); open.add(2);
  assert.ok(save({ view: view() }, null, { id: 'a' }).id); assert.ok(save({ view: view({ name: 'PC' }) }, null, null).id); assert.ok(setupApi(s)['POST /api/views/delete']); assert.ok(!Object.keys(setupDeviceApi(s, () => open)).some((k) => k.includes('delete')));
});
test('a screen whose view was deleted goes on with what its setup says', () => {
  const known = ['overview', 'my-1234']; const sw = createSwitcher({ setup: { ship: 'overview' }, known, first: 'overview' }); sw.choose('my-1234'); sw.pin(true); known.pop();
  assert.equal(sw.setup({ ship: 'overview' }), 'overview'); assert.equal(sw.pinned, false);
});
test('a piece from a newer version never costs the player a view', () => {
  const later = { p: 'view.hologram', s: 'fixed', x: 0, y: 0 }; const light = { p: 'key.v_lights', s: 'small', x: 3, y: 3 };
  assert.deepEqual(moved('wide', [later, light], 1, { x: 5 }), [later, { ...light, x: 5 }], 'the others can still be moved');
  const over = [{ p: 'view.ship', s: 'fixed', x: 0, y: 0 }, light]; const kept = { own: { 'my-aaaa': { ...view({ pieces: over }), rev: 3 } } };
  assert.throws(() => checkView(view({ pieces: over })), /same place/); assert.deepEqual(new Setup({ ...new Setup(null).all(), ...kept }).all().own['my-aaaa'].pieces, over, 'an overlap found later is no reason to drop it');
});
test('an older file never undoes a view that was changed since', () => {
  const s = new Setup(null); const one = s.saveView({ view: view() }); s.setCell(2, 'ship', one.id); const file = JSON.parse(JSON.stringify(s.all()));
  s.import(file); assert.equal(s.all().own[one.id].rev, 1, 'the same view is left alone');
  const better = [{ p: 'key.v_lights', s: 'large', x: 2, y: 0 }]; s.saveView({ id: one.id, rev: 1, view: view({ pieces: better }) }); s.setCell(2, 'ship', 'overview');
  for (let n = 0; n < 2; n++) s.import(file);
  const { own } = s.all(); assert.deepEqual(own[one.id].pieces, better); assert.equal(Object.keys(own).length, 2, 'loading it twice adds it once');
  const added = Object.keys(own).find((k) => k !== one.id); assert.equal(own[added].name, 'Mine 2'); assert.equal(s.screen(2).views.ship, added, 'the screens show the one from the file');
});
test('a view with something for walking about works on foot', () => {
  assert.ok(onFoot(recipe('pilot'))); assert.ok(onFoot([{ p: 'read.heart' }])); assert.ok(!onFoot(recipe('power'))); assert.ok(!onFoot([])); assert.ok(!onFoot([{ p: 'view.hologram' }]));
});

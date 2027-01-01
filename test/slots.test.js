import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from './lib/page.js';
import { demoFrame, SCENARIOS } from '../src/mock.js';
import { createReader } from '../public/reading.js';
import { MAKERS } from '../public/makers/index.js';
import { LAYOUTS } from '../public/layouts.js';
import { SECTIONS, PILOT } from '../public/mfd.js';
import { isDangerous } from '../public/format.js';
import { keyLook, showKey } from '../public/keys.js';
import { Setup } from '../src/setup.js';

const document = openPage(); document.body = document.createElement('body'); document.getElementById = () => null;
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
globalThis.innerHeight = 600;
const { createDeck } = await import('../public/deck.js');
const { createEditor } = await import('../public/edit.js');
const { PIECES, PLACES, swapper, changed } = await import('../public/slots.js');
const cockpits = MAKERS.filter((m) => m.cockpit); const kinds = Object.keys(LAYOUTS);

function view(name, { maker = cockpits[0], kind = 'ship', chosen = {} } = {}) {
  let now = null; const wire = (b, def, sub, opts) => () => showKey(b, sub, keyLook(def, now, { ...opts, offered: true, connected: true }));
  document.documentElement.toggleAttribute('data-compact', true); document.documentElement.dataset.theme = maker.code;
  const host = document.createElement('div'); const deck = createDeck(host, wire, { maker, kind, money() {}, ask() {}, swaps: () => chosen });
  deck.single(name, { step() {}, open() {}, menu() {} });
  return { host, deck, show(f) { now = f; deck.update(f, null, '', null); }, at: (slot) => deck.places().find((p) => p.slot === slot) };
}

test('no piece on offer asks for a second press, and all can be saved', () => {
  for (const [id, p] of Object.entries(PIECES)) {
    if (p.type === 'key') { assert.equal(isDangerous(p.action), false, id); assert.equal(p.confirm, false, id); assert.ok(p.action, id); } else assert.equal(typeof p.read, 'function', id);
    assert.deepEqual(new Setup(null).setScreen(1, { slots: { power: { a: id } } }).slots, { power: { a: id } });
  }
  assert.ok(Object.keys(PIECES).length > 25, 'nothing was left out by mistake');
});

test('a saved piece takes its place, and the others stay', () => {
  const s = swapper('ship', { c: 'key.doors' }); const keys = s.keys(PILOT);
  assert.deepEqual(keys.map((k) => k.label), [...PILOT.slice(0, 6).map((k) => k.label), 'Doors', 'Call ATC']);
  assert.deepEqual(s.places.map((p) => [p.slot, p.label, p.own, p.now]), [['c', 'Doors', 'Cruise', 'key.doors'], ['d', 'Call ATC', 'Call ATC', null]]);
  assert.ok(!s.places[0].offer.includes('key.lights'), 'Lights is in the view already'); assert.ok(s.places[0].offer.includes('key.doors'));
});

test('pieces that are unknown, of the wrong sort or for another vehicle are left alone', () => {
  for (const c of ['key.nothing', 'read.speed', 'toString', '__proto__', '', 5, null]) assert.equal(swapper('ship', { c }).keys(PILOT)[6].label, 'Cruise', String(c));
  assert.equal(swapper('ground', { d: 'key.vtol' }).keys(LAYOUTS.ground.overview.keys).at(-1).label, LAYOUTS.ground.overview.keys.at(-1).label);
  assert.equal(swapper('ship', null).keys(PILOT)[6].label, 'Cruise');
});

test('a view never shows the same piece twice', () => {
  for (const chosen of [{ c: 'key.doors', d: 'key.doors' }, { c: 'key.atc' }, { c: 'key.atc', d: 'key.cruise' }, { c: 'key.atc', d: 'key.lights' }]) {
    const actions = swapper('ship', chosen).keys(PILOT).map((k) => k.action); assert.equal(new Set(actions).size, actions.length, JSON.stringify(chosen));
  }
  assert.deepEqual(swapper('ship', { c: 'key.atc', d: 'key.cruise' }).keys(PILOT).slice(6).map((k) => k.label), ['Call ATC', 'Cruise'], 'two pieces can trade places');
});

test('changing the slots of a screen touches one place or one view', () => {
  const all = { power: { a: 'read.speed', c: 'key.doors' }, mining: { a: 'other' } };
  assert.deepEqual(changed(all, 'power', 'c', 'key.map'), { mining: { a: 'other' }, power: { a: 'read.speed', c: 'key.map' } });
  assert.deepEqual(changed(all, 'power', 'c', null), { mining: { a: 'other' }, power: { a: 'read.speed' } });
  assert.deepEqual(changed(all, 'mining', 'a', null), { power: all.power }, 'an empty view is not kept');
  assert.deepEqual(changed(all, 'power', null), { mining: { a: 'other' } }); assert.deepEqual(changed(undefined, 'power', 'a', 'x'), { power: { a: 'x' } });
});

test('every place of every cockpit can take the pieces it offers, and shows nothing without a reading', () => {
  const read = (kind) => createReader()(kind === 'ship' ? demoFrame(114, {}, 7) : SCENARIOS[kind === 'ground' ? 'ground-data' : kind](demoFrame(114, {}, 7)));
  for (const [start, maker] of cockpits.entries()) for (const kind of kinds) { // each maker tries another part of the list
    const f = read(kind);
    for (const name of ['overview', 'status', 'power', 'weapons', 'quantum', 'scanning', 'mining', 'salvage']) {
      const places = view(name, { maker, kind }).deck.places(); assert.ok(places.length >= 2, `${maker.name} ${kind} ${name}`);
      for (let n = start % 7; n < Math.max(...places.map((p) => p.offer.length)); n += 7) {
        const chosen = Object.fromEntries(places.map((p, i) => [p.slot, p.offer[(n + i) % p.offer.length]])); const v = view(name, { maker, kind, chosen });
        for (const p of v.deck.places()) { assert.equal(p.type, PLACES[p.slot]); assert.equal(p.now, chosen[p.slot]); assert.ok(p.node.textContent.includes(PIECES[p.now].label), `${maker.name} ${kind} ${name} ${p.now}`); }
        v.show(f); v.show(null);
        for (const { node: box, type } of v.deck.places()) { const node = box.querySelector('.tl, .mkey'); assert.ok(!node.classList.contains('on')); assert.ok(node.classList.contains('unsent') || type === 'key'); if (type === 'read') assert.equal(node.querySelector('b').textContent, '–'); }
      }
    }
  }
});

test('whole cockpits and views without a number have no places', () => {
  const host = document.createElement('div'); const deck = createDeck(host, () => () => {}, { maker: cockpits[0], money() {}, ask() {} });
  deck.single('power', { step() {}, open() {}, menu() {} }); assert.deepEqual(deck.places(), []);
  for (const name of Object.keys(SECTIONS)) assert.ok(view(name).deck.places().every((p) => p.node), name);
});

test('while the gauges are edited the page is inert, and one choice saves one place', async () => {
  const under = document.createElement('main'); document.body.append(under); const v = view('power'); const saved = []; let card = null; const states = [];
  const editor = createEditor({ title: () => 'Driving (Compass)', places: v.deck.places, bar: v.deck.bar, ask: (build) => { card = document.createElement('div'); build(card); }, shut() {}, change: async (...a) => { saved.push(a); if (a[1] === 'key.map') throw new Error('Star Glass is closed.'); }, onChange: (on) => states.push(on) });
  editor.start(); assert.equal(under.inert, true); const glass = document.body.children.at(-1); const marks = glass.children.filter((n) => n.classList.contains('edit-place')); assert.equal(marks.length, 4);
  assert.match(glass.textContent, /Driving \(Compass\): tap a marked/); marks[2].onclick(); const pick = (id) => card.querySelectorAll('.edit-choice').find((b) => b.firstChild.textContent === PIECES[id].label); assert.deepEqual(saved, [], 'opening the list saves nothing');
  pick('key.doors').onclick(); await new Promise(setImmediate); assert.deepEqual(saved, [['c', 'key.doors']]);
  marks[2].onclick(); pick('key.map').onclick(); await new Promise(setImmediate); assert.match(glass.textContent, /Not saved. Star Glass is closed./);
  editor.alert('Missile incoming'); assert.match(glass.textContent, /Missile incoming/);
  editor.stop(); assert.equal(under.inert, false); assert.equal(document.body.children.length, 1); assert.deepEqual(states, [true, false]);
});

// Cockpits: the model in src/setup.js and the rules in public/cockpits.js.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { Setup, setupApi, setupRawApi, setupDeviceApi, MAX_IMPORT } from '../src/setup.js';
import { startServer } from '../src/server.js';
import { startMock } from '../src/mock.js';
import { SCREENS, SITUATIONS, DEFAULTS, createSwitcher } from '../public/situations.js';
import { SECTIONS } from '../public/mfd.js';
import { recipe, SHAPES } from '../public/board.js';
import * as ck from '../public/cockpits.js';
import { layoutOf } from '../public/cockpit-preview.js';

const lights = [{ p: 'key.v_lights', s: 'small', x: 0, y: 0 }];
const view = (more = {}) => ({ name: 'Mine', shape: 'wide', pieces: lights, ...more });
const json = (x) => JSON.parse(JSON.stringify(x));
const SHIP = { className: 'DRAK_Cutlass_Black', name: 'Cutlass Black', kind: 'ship' }; const MOLE = { className: 'ARGO_MOLE', name: 'MOLE', kind: 'ship' }; const FURY = { className: 'MRAI_Fury', name: 'Fury', kind: 'ship' };
const flying = (craft, me = {}) => ({ playing: true, me: { on: 'seat', role: 'pilot', mode: 'flight', ...me }, craft });
const FOOT = { playing: true, me: { on: 'foot' }, craft: null }; const RIDING = { playing: true, me: { on: 'seat', role: 'crew' }, craft: null }; const MENU = { playing: false, me: null, craft: null };
/** A setup with a clock. play(reading, ms) gives that reading 20 times a second. */
function make(saved = null) {
  const clock = { t: 1000 }; const kept = []; const s = new Setup(saved, (d, how) => kept.push([d, how]), undefined, () => clock.t);
  const play = (r, ms = 1500) => { for (const end = clock.t + ms; clock.t < end; clock.t += 50) s.follow(r); return s.active; };
  const add = (name, ship) => { const { id } = s.addCockpit({ name, ready: 'mining' }); if (ship) s.setShip(ship, id); return id; };
  return { s, kept, play, add, clock };
}

test('a setup from before becomes one cockpit and nothing changes for the player', () => {
  const old = new Setup(null); const one = old.saveView({ view: view() }); old.setCell(3, 'ship', one.id); old.setScreen(2, { slots: { power: { a: 'read.fuel' } } });
  const { cockpits, base, active, desk, ...before } = old.all(); const s = new Setup(json(before)); const all = s.all();
  assert.deepEqual(all.screens, before.screens); assert.deepEqual(all.own, before.own); assert.deepEqual(all.desk, []);
  assert.deepEqual(Object.values(all.cockpits).map((c) => [c.name, c.ships]), [['My cockpit', []]]); assert.equal(all.base, all.active); assert.deepEqual(all.cockpits[all.active].screens, all.screens);
  assert.deepEqual(new Setup(json(all)).all(), all, 'and it is the same after a restart');
  assert.deepEqual(new Setup({ gamePort: 2942, footScreen: 3, jobScreen: 4 }).all().screens[3].views.foot, 'pilot', 'the settings from before v1 too');
});
test('an older version finds the cockpit in use in the settings', () => {
  const { s, add, play } = make(); const id = add('Mining', 'MOLE'); play(flying(MOLE)); const { screens } = json(s.all());
  assert.deepEqual(screens, s.all().cockpits[id].screens); assert.deepEqual(json(s.file()), { app: 'Star Glass', kind: 'setup', version: 1, screens, own: {} }); // the whole of what it reads
});
test('what is damaged or newer in the settings is left out, and there is always a cockpit', () => {
  const good = new Setup(null).all(); const bad = JSON.parse('{"__proto__":{"name":"x","screens":{}},"cp-good1":{"name":"  A  B ","screens":{"1":{"views":{"ship":"hologram","foot":"comms"}}},"ships":["MOLE",5,"__proto__","mole","<b>",null]},"cp-two22":{"screens":{},"ships":["MOLE","Fury"]},"nope":{"screens":{}},"cp-three":7}');
  const s = new Setup({ ...good, cockpits: bad, base: '__proto__', active: 'cp-three', desk: [{ screen: 1, shape: 'blob', x: 0, y: 0 }, { screen: 1, x: 3, y: 3 }, { screen: 22, x: 0, y: 0 }, { screen: 2, shape: 'tall', x: 20, y: 0 }, 'x'] }); const all = s.all();
  assert.deepEqual(Object.keys(all.cockpits), ['cp-good1', 'cp-two22']); assert.equal(all.base, 'cp-good1'); assert.equal(all.active, 'cp-good1'); assert.equal(({}).name, undefined);
  assert.deepEqual(all.cockpits['cp-good1'].ships, ['MOLE']); assert.deepEqual(all.cockpits['cp-two22'].ships, ['Fury'], 'a ship has one cockpit'); assert.equal(all.cockpits['cp-good1'].name, 'A B');
  assert.deepEqual(all.screens[1].views, { ...DEFAULTS[1], foot: 'comms' }); assert.deepEqual(all.desk, [{ screen: 1, shape: null, x: 0, y: 0 }, { screen: 2, shape: 'tall', x: 20, y: 0 }]);
  for (const cockpits of [5, [], {}, { x: 1 }, null]) assert.deepEqual(new Setup({ ...good, cockpits }).all().screens, good.screens);
});

test('old routes act on the cockpit in use, and on another one when it is named', () => {
  const { s, add } = make(); const mining = add('Mining'); const base = s.base;
  s.setCell(1, 'ship', 'power'); assert.equal(s.screen(1).views.ship, 'power'); assert.equal(s.screen(1, mining).views.ship, 'overview');
  s.setCell(1, 'ship', 'status', { cockpit: mining }); assert.equal(s.screen(1).views.ship, 'power'); s.use(mining); assert.equal(s.all().screens[1].views.ship, 'status'); assert.equal(s.screen(1).cockpit, mining);
  s.reset(1); assert.deepEqual(s.screen(1).views, ck.startOf('mining', 1)); assert.equal(s.screen(1, base).views.ship, 'power');
  for (const id of ['__proto__', 'cp-nothing', 5, null]) assert.throws(() => s.setCell(1, 'ship', 'power', { cockpit: id }), /not there/);
});
test('two devices never undo each other without a word', () => {
  const { s } = make(); s.setCell(2, 'ship', 'comms', { was: 'status' });
  assert.throws(() => s.setCell(2, 'ship', 'quantum', { was: 'status' }), /changed somewhere else/); assert.equal(s.screen(2).views.ship, 'comms');
  assert.throws(() => s.setCells({ situation: 'ship', views: { 1: 'comms', 2: 'overview' }, was: { 1: 'overview', 2: 'status' } }), /somewhere else/); assert.equal(s.screen(1).views.ship, 'overview', 'all or nothing');
  s.setCells({ situation: 'ship', views: { 1: 'comms', 2: 'overview' }, was: { 1: 'overview', 2: 'comms' } }); assert.equal(s.screen(2).views.ship, 'overview');
  const desk = ck.startDesk(2); s.setDesk(desk, []); assert.throws(() => s.setDesk(ck.startDesk(3), []), /somewhere else/); s.setDesk(ck.startDesk(3), json(desk).map(({ y, x, shape, screen }) => ({ y, x, shape, screen }))); assert.equal(s.all().desk.length, 3);
  s.setScreen(1, { slots: { power: { a: 'read.fuel' } }, was: {} }); assert.throws(() => s.setScreen(1, { slots: { power: { b: 'read.g' } }, was: {} }), /somewhere else/);
  for (const views of [{ 10: 'power' }, JSON.parse('{"__proto__":"power"}'), {}, null, { 1: 'constructor' }]) assert.throws(() => s.setCells({ situation: 'ship', views })); assert.throws(() => s.setCells({ situation: '__proto__', views: { 1: 'power' } }));
});

test('cockpits are made, copied, renamed and deleted, within limits', () => {
  const { s } = make(); const base = s.base; s.setCell(1, 'ship', 'comms'); const { id } = s.addCockpit({ name: ' My  copy ', from: base }); assert.equal(s.all().cockpits[id].name, 'My copy'); assert.equal(s.active, base, 'nothing on the screens changes');
  s.setCell(1, 'ship', 'power'); assert.equal(s.screen(1, id).views.ship, 'comms', 'a copy stands on its own'); const empty = s.addCockpit({ name: 'Empty' }); assert.ok(Object.values(empty.cockpits[empty.id].screens).every((o) => Object.values(o.views).every((v) => v === null)));
  for (const name of ['', '  ', 'x'.repeat(31), 'MY COPY', null, 5]) assert.throws(() => s.addCockpit({ name }), /name/); assert.throws(() => s.addCockpit({ name: 'Z', ready: '__proto__' }), /list/); assert.throws(() => s.addCockpit({ name: 'Z', from: 'cp-gone11' }), /not there/);
  assert.throws(() => s.rename(id, 'my cockpit'), /already/); s.rename(id, 'MY COPY'); assert.throws(() => s.removeCockpit(base), /normal/); s.setBase(id); assert.equal(s.active, id, 'the normal one is on the screens'); s.removeCockpit(base); assert.throws(() => s.removeCockpit(id), /normal/);
  while (Object.keys(s.all().cockpits).length < ck.COCKPITS_MOST) s.addCockpit({ name: `N${Object.keys(s.all().cockpits).length}` }); assert.throws(() => s.addCockpit({ name: 'One more' }), /Delete one/); assert.throws(() => s.addFile(s.cockpitFile(id)), /Delete one/);
});
test('a change that cannot be saved leaves everything as it was', () => {
  let full = false; const s = new Setup(null, () => { if (full) throw new Error('Disk full'); }); const { id } = s.addCockpit({ name: 'Two' }); const before = s.all(); full = true;
  for (const go of [() => s.use(id), () => s.setBase(id), () => s.removeCockpit(id), () => s.setShip('MOLE', id), () => s.setDesk(ck.startDesk(2)), () => s.addCockpit({ name: 'x' }), () => s.addFile(s.cockpitFile(id)), () => s.rename(id, 'y')]) { assert.throws(go, /Disk full/); assert.deepEqual(s.all(), before); }
});
test('deleting a view of the player’s own takes it out of every cockpit', () => {
  const { s, add } = make(); const mining = add('Mining'); const one = s.saveView({ view: view() }); s.setCell(1, 'ship', one.id); s.setCell(4, 'mining', one.id, { cockpit: mining }); s.removeView(one.id);
  assert.ok(!JSON.stringify(s.all()).includes(one.id)); assert.equal(s.screen(1).views.ship, 'overview');
});

test('a ship is matched by its class name, its name, or words in either', () => {
  assert.ok(ck.fitOf('drak_cutlass_black', SHIP) > ck.fitOf('Cutlass Black', SHIP)); assert.ok(ck.fitOf('Cutlass Black', SHIP) > ck.fitOf('Cutlass', SHIP)); assert.ok(ck.fitOf('Cutlass', SHIP) > 0);
  assert.equal(ck.fitOf('Cut', SHIP), 0); assert.equal(ck.fitOf('Cutlass Red', SHIP), 0); assert.equal(ck.fitOf('Cutlass', null), 0); assert.equal(ck.fitOf('_', SHIP), 0); assert.equal(ck.fitOf('Khartu-al', { className: 'XNAA_Khartu_Al', name: null }) > 0, true);
  const cockpits = { a: { ships: ['Cutlass'] }, b: { ships: ['DRAK_Cutlass_Black'] }, c: { ships: [] } }; assert.equal(ck.matchFor(cockpits, SHIP).id, 'b'); assert.equal(ck.matchFor(cockpits, { className: 'DRAK_Cutlass_Red', name: 'Cutlass Red' }).id, 'a'); assert.equal(ck.matchFor(cockpits, FURY), null);
  assert.equal(ck.shipName('DRAK_Cutlass_Black'), 'Cutlass Black'); assert.equal(ck.shipName('MOLE'), 'MOLE');
  const { s, add } = make(); const [a, b] = [add('A', 'Cutlass'), add('B')]; s.setShip('CUTLASS', b); assert.deepEqual([s.all().cockpits[a].ships, s.all().cockpits[b].ships], [[], ['CUTLASS']], 'it moves, it is never in two');
  for (const bad of ['', 'x', '<b>x', 5, null, 'x'.repeat(61), '__proto__']) assert.throws(() => s.setShip(bad, a), /name of a ship/); s.setShip('cutlass', null); assert.deepEqual(s.all().cockpits[b].ships, []);
  for (let i = 0; i < ck.SHIPS_MOST; i++) s.setShip(`Ship ${i}`, a); assert.throws(() => s.setShip('One more', a), /Remove one/); s.setShip('Ship 3', a);
});
test('sitting down in a ship brings its cockpit, and another ship the normal one', () => {
  const { s, add, play, kept } = make(); const base = s.base; const id = add('Mining', 'MOLE');
  assert.equal(play(flying(MOLE), 950), base, 'not at once'); assert.equal(play(flying(MOLE), 200), id); assert.deepEqual(kept.at(-1)[1], { auto: true }); assert.deepEqual(kept.at(-1)[0].screens, s.all().cockpits[id].screens);
  const n = kept.length; assert.equal(play(FOOT, 60000), id, 'walking about'); assert.equal(play(MENU, 60000), id); assert.equal(play(RIDING, 60000), id, 'a passenger in someone else’s ship'); assert.equal(play(flying(SHIP, { role: 'gunner', mode: 'turret' }), 60000), id, 'a turret');
  assert.equal(play(flying(MOLE), 9000), id); assert.equal(kept.length, n, 'and nothing was saved for it'); assert.equal(play(flying(SHIP)), base); assert.equal(play(flying(MOLE, { role: 'gunner', mode: 'mining' })), id, 'a mining seat');
});
test('values that are missing for a moment change nothing', () => {
  const { s, add, play } = make(); const base = s.base; const id = add('Mining', 'MOLE'); play(flying(MOLE));
  for (let i = 0; i < 50; i++) { play(flying({ ...MOLE, className: null }), 500); play(flying({ kind: 'ground', className: null, name: null }), 4000); play(flying(SHIP), 700); s.follow(null); play(flying(MOLE), 100); assert.equal(s.active, id); }
  for (const odd of [undefined, null, {}, { playing: true }, { playing: true, me: null, craft: MOLE }]) s.follow(odd); assert.equal(s.active, id);
  assert.equal(play(flying({ kind: 'ground', className: null, name: null }), 6000), base, 'a vehicle that stays unknown is one without a cockpit of its own');
});
test('a cockpit picked by hand stays until another ship', () => {
  const { s, add, play } = make(); const base = s.base; const id = add('Mining', 'MOLE'); const third = add('Third'); play(flying(MOLE)); s.use(third);
  assert.equal(play(flying(MOLE), 9000), third); play(FOOT, 9000); assert.equal(play(flying(MOLE), 9000), third, 'back into the same ship'); s.setShip('Fury', third); assert.equal(s.active, third, 'about another ship');
  assert.equal(play(flying(SHIP)), base); assert.equal(play(flying(MOLE)), id);
});
test('giving the ship you sit in a cockpit shows it at once, and taking it away the normal one', () => {
  const { s, add, play } = make(); const base = s.base; const id = add('Fight'); play(flying(SHIP)); s.setShip('DRAK_Cutlass_Black', id); assert.equal(s.active, id); s.setShip('DRAK_Cutlass_Black', null); assert.equal(s.active, base);
  s.setShip('Cutlass', id); assert.equal(s.active, id); s.setShip('DRAK_Cutlass_Black', base); assert.equal(s.active, base, 'a ship can also be sent to the normal one'); s.setShip('DRAK_Cutlass_Black', null); s.removeCockpit(id); assert.equal(s.active, base);
  const again = new Setup(json(s.all())); assert.deepEqual(again.all(), s.all());
});
test('a restart keeps the cockpit in use until the game says what you are in', () => {
  const { s, add, play } = make(); const id = add('Mining', 'MOLE'); play(flying(MOLE)); const b = make(json(s.all())); assert.equal(b.s.active, id); assert.equal(b.play(FOOT, 5000), id); assert.equal(b.play(flying(SHIP)), s.base);
});

test('a cockpit goes to a friend with the views it uses, and changes nothing there', () => {
  const a = make(); const used = a.s.saveView({ view: view() }); a.s.saveView({ view: view({ name: 'Private' }) }); const id = a.add('Fight', 'Cutlass'); a.s.setDesk(ck.startDesk(4)); a.s.setCell(2, 'ship', used.id, { cockpit: id });
  const file = json(a.s.cockpitFile(id)); assert.deepEqual(Object.keys(file).sort(), ['app', 'kind', 'name', 'own', 'screens', 'version']); assert.deepEqual(Object.keys(file.own), [used.id]); assert.doesNotMatch(JSON.stringify(file), /Cutlass|Private|desk/);
  const b = make(); b.s.addCockpit({ name: 'Fight' }); b.s.setDesk(ck.startDesk(2)); const mine = b.s.saveView({ view: view({ pieces: [] }) }); const before = b.s.all(); const r = b.s.addFile({ ...file, own: { [used.id]: file.own[used.id] } }); const after = b.s.all();
  assert.equal(after.cockpits[r.id].name, 'Fight 2'); assert.equal(r.ignored, 0); assert.equal(after.active, before.active); assert.deepEqual(after.desk, before.desk); assert.deepEqual(after.own[mine.id], before.own[mine.id]); for (const k of Object.keys(before.cockpits)) assert.deepEqual(after.cockpits[k], before.cockpits[k]);
  const shown = after.cockpits[r.id].screens[2].views.ship; assert.equal(after.own[shown].name, 'Mine 2'); assert.deepEqual(after.own[shown].pieces, lights);
  const c = b.s.addFile(file); assert.equal(Object.keys(b.s.all().own).length, 2, 'the same view is not added twice'); assert.equal(b.s.all().cockpits[c.id].name, 'Fight 3');
});
test('a file that differs under the same id gets a new id, and odd files change nothing', () => {
  const a = make(); const v = a.s.saveView({ view: view() }); a.s.setCell(1, 'ship', v.id); const file = json(a.s.cockpitFile()); a.s.saveView({ id: v.id, rev: 1, view: view({ pieces: [] }) });
  const r = a.s.addFile(file); const id = r.cockpits[r.id].screens[1].views.ship; assert.notEqual(id, v.id); assert.deepEqual(r.own[v.id].pieces, []); assert.deepEqual(r.own[id].pieces, lights); assert.equal(r.own[id].name, 'Mine 2');
  const b = new Setup(null, () => assert.fail('saved')); for (const bad of [null, [], 'x', {}, { ...file, app: 'x' }, { ...file, kind: 'logbook' }, { ...file, version: 0 }, { ...file, screens: [] }]) assert.throws(() => b.addFile(bad), /not a Star Glass cockpit/); assert.throws(() => b.addFile({ ...file, screens: { 40: {} } }), /nothing/);
  const odd = JSON.parse(JSON.stringify(file).replace('"screens":{', '"screens":{"__proto__":{"views":{"ship":"power"}},').replace('"own":{', '"own":{"__proto__":{},')); const c = make().s; const out = c.addFile({ ...odd, name: { a: 1 }, version: 7 }); assert.equal(out.cockpits[out.id].name, 'Loaded cockpit'); assert.ok(out.ignored >= 1); assert.equal(({}).views, undefined);
  assert.throws(() => c.import(file), /Screens page/); assert.ok(c.addFile(json(c.file())).id, 'a setup file from a friend works too');
});
test('a file that is too large is refused, and an older copy brings all its cockpits', async () => {
  const s = new Setup(null); const raw = setupRawApi(s)['POST /api/cockpits/import']; await assert.rejects(raw(Readable.from([Buffer.from('x'.repeat(MAX_IMPORT + 1))])), /too large/); await assert.rejects(raw(Readable.from([Buffer.from('{')])), /not a Star Glass cockpit/);
  const a = make(); a.add('Mining', 'MOLE'); a.s.setDesk(ck.startDesk(2)); s.restore(json(a.s.all())); assert.deepEqual(s.all(), a.s.all());
});

test('a paired device reaches only its own screen, in the cockpit in use or the one just before', () => {
  const { s, add, play } = make(); const base = s.base; const id = add('Mining', 'MOLE'); const third = add('Third'); const api = setupDeviceApi(s, () => new Set([2])); const d = { id: 'a' }; const set = (more) => api['POST /api/screen-setup']({ screen: 2, situation: 'ship', view: 'comms', ...more }, null, d);
  assert.ok(!Object.keys(api).some((k) => /cockpits|desk/.test(k)), 'the builder is for the gaming PC'); assert.throws(() => set({ cockpit: id }), /another cockpit/); set(); assert.equal(s.screen(2, base).views.ship, 'comms');
  play(flying(MOLE)); set({ cockpit: base, view: 'status' }); assert.equal(s.screen(2, base).views.ship, 'status', 'what was being edited can be finished'); assert.throws(() => set({ cockpit: third }), /another cockpit/); assert.equal(set({ cockpit: id }).cockpit, id);
  const bare = JSON.stringify(s.forDevices()); assert.doesNotMatch(bare, /MOLE/); assert.deepEqual(json(s.forDevices().screens), json(s.all().screens)); assert.deepEqual(s.forDevices().cockpits[id], { name: 'Mining', from: 'mining' });
});

test('the ready-made cockpits are complete and make sense', () => {
  for (const [key, r] of Object.entries(ck.READY)) {
    const all = ck.screensOf(key); assert.ok(r.name.length <= ck.NAME_MOST && r.about, key); assert.equal(ck.filled(all), r.rows.length, key);
    for (const s of Object.keys(SITUATIONS)) { const views = r.rows.map((o) => o[s]); assert.deepEqual(Object.keys(r.rows[0]), Object.keys(SITUATIONS)); for (const v of views) assert.ok(v === null || Object.hasOwn(SECTIONS, v), `${key} ${v}`); const real = views.filter(Boolean); assert.equal(new Set(real).size, real.length, `${key}, ${s}: a view twice`); assert.ok(views[0], `${key}, ${s}: the main screen`); if (s !== 'foot') assert.equal(real.length, r.rows.length, `${key}, ${s}`); if (['mining', 'salvage', 'scanning'].includes(s)) assert.ok(real.includes(s), `${key} needs its tools for ${s}`); }
  }
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(ck.readyFor), ['one', 'two', 'three', 'four', 'four', 'six', 'six', 'six', 'nine']);
});
test('with fewer screens the rest comes first on the arrows, shared out and never twice', () => {
  const nine = ck.screensOf('nine'); const desk = (n) => ck.startDesk(n); const two = ck.onArrows(nine, desk(2), 'ship');
  assert.deepEqual(two, { 1: ['power', 'comms', 'systems'], 2: ['status', 'quantum', 'scanning', 'config'] }); assert.deepEqual(ck.onArrows(nine, desk(9), 'ship')[1], []); assert.deepEqual(ck.onArrows(nine, [], 'ship'), {}); assert.deepEqual(ck.onArrows(nine, desk(2), 'foot'), { 1: [], 2: [] });
  assert.deepEqual(ck.onArrows(nine, [{ screen: 1 }, { screen: 5 }], 'ship')[5][0], 'weapons', 'any numbers can be on the desk');
  const twice = ck.screensOf('three'); twice[2].views.ship = 'weapons'; twice[3].views.ship = 'weapons'; twice[4].views.ship = 'power'; twice[5].views.ship = 'power'; assert.deepEqual(ck.onArrows(twice, desk(2), 'ship'), { 1: [], 2: ['power'] });
  const all = Object.keys(SECTIONS); const order = ck.arrowOrder('weapons', two[2], all); assert.deepEqual(order.slice(0, 5), ['weapons', ...two[2]]); assert.deepEqual([...order].sort(), [...all].sort(), 'every view can still be reached'); assert.equal(ck.arrowOrder('weapons', [], all), all, 'without a desk the arrows are as they were');
  assert.ok(!ck.arrowOrder('gone', ['also-gone', 'power'], all).includes('gone'));
});
test('the arrows follow the player\'s order and pass over what other open screens show', () => {
  const all = Object.keys(SECTIONS); const four = ck.screensOf('four'); const open = [1, 2, 3, 4]; const { ARROWS, arrowPath, viewOrder, shownElsewhere } = ck;
  assert.deepEqual([1, 2, 3, 4].map((n) => four[n].views.ship), ['overview', 'status', 'quantum', 'power']);
  const from = (n, more = {}, o = open) => arrowPath({ now: four[n].views.ship, home: four[n].views.ship, all, arrows: ARROWS, elsewhere: shownElsewhere(four, o, n, 'ship'), ...more });
  const next = (path, now) => path[(path.indexOf(now) + 1) % path.length];
  assert.equal(next(from(1), 'overview'), 'weapons', 'right of the Compass is something the other screens do not show');
  for (const n of open) { const path = from(n); assert.ok(path.includes(four[n].views.ship)); for (const m of open) if (m !== n) assert.ok(!path.includes(four[m].views.ship), `${n} ${m}`); }
  assert.deepEqual(from(1, {}, [1]).slice(0, 4), ['overview', 'status', 'quantum', 'power'], 'alone it reaches everything'); assert.equal(from(1, {}, [1]).length, all.length);
  assert.equal(from(1, { arrows: { ...ARROWS, skip: false } }).length, all.length);
  assert.deepEqual(shownElsewhere(four, open, '1', 'foot'), [], 'a screen that keeps its view says nothing'); assert.deepEqual(shownElsewhere(undefined, open, 1, 'ship'), []);
  const mine = { skip: false, order: ['comms', 'overview', 'gone'], hidden: ['power', 'overview'] }; const path = from(1, { arrows: mine, extra: ['mining'] });
  assert.deepEqual(path.slice(0, 2), ['comms', 'overview'], 'the own order counts, and what is showing is always there'); assert.ok(!path.includes('power') && !path.includes('gone'));
  assert.ok(from(1, { now: 'power', arrows: mine }).includes('power'), 'a hidden view that is open can be left');
  assert.deepEqual(viewOrder([...all, 'my-1'], ['comms']).slice(0, 2), ['comms', 'overview']); assert.equal(viewOrder([...all, 'my-1']).at(-1), 'my-1');
  assert.ok(from(1, { arrows: { ...ARROWS, hidden: all } }).length > 1, 'the arrows always do something');
  assert.equal(arrowPath({ now: 'power', home: 'power', all, arrows: undefined }).length, all.length);
});
test('the order of the arrows is kept, checked, and never changed unseen', () => {
  const { s, saved } = (() => { let kept; const x = new Setup(null, (d) => { kept = json(d); }); return { s: x, saved: () => kept }; })(); const usual = json(s.all().arrows); assert.deepEqual(usual, ck.ARROWS);
  const mine = { skip: false, order: ['comms', 'my-12ab'], hidden: ['config'] }; assert.deepEqual(s.setArrows(mine, usual).arrows, mine); assert.deepEqual(new Setup(saved()).all().arrows, mine); assert.deepEqual(s.forDevices().arrows, mine);
  assert.throws(() => s.setArrows(usual, usual), /somewhere else/);
  for (const bad of [null, {}, { ...mine, skip: 'yes' }, { ...mine, order: ['a', 'a'] }, { ...mine, hidden: [5] }, { ...mine, order: ['<b>'] }, { ...mine, order: Array.from({ length: 101 }, (_, i) => `v${i}`) }]) { assert.throws(() => s.setArrows(bad), /order of views/); assert.deepEqual(new Setup({ ...saved(), arrows: bad }).all().arrows, usual); }
  assert.deepEqual(s.all().arrows, mine);
});
test('a setup that was saved before keeps its views when the starting ones change', () => {
  const old = json(new Setup(null).all()); old.screens[2].views.ship = 'power'; old.cockpits[old.base].screens[2].views.ship = 'power'; delete old.arrows;
  assert.equal(new Setup(old).screen(2).views.ship, 'power');
});
test('the arrows start from what the screen shows by itself', () => {
  const known = Object.keys(SECTIONS); const sw = createSwitcher({ setup: { ship: 'weapons', foot: null }, known, first: 'overview' }); assert.equal(sw.home, 'overview'); sw.read(flying({ kind: 'ship' })); assert.equal(sw.home, 'weapons'); sw.choose('comms'); assert.equal(sw.home, 'weapons');
  const keeps = createSwitcher({ setup: { ship: null }, known, first: 'power' }); keeps.read(flying({ kind: 'ship' })); keeps.choose('comms'); assert.equal(keeps.home, 'power', 'nothing is set: the view from before the choice');
});
test('the desk: screens never cover each other and stay in place', () => {
  const box = (d) => { const [w, h] = ck.sizeOnDesk(d.shape); return [d.x, d.y, d.x + w, d.y + h]; }; const apart = (desk) => desk.every((a, i) => desk.every((b, j) => { if (i === j) return true; const [p, q] = [box(a), box(b)]; return p[2] <= q[0] || q[2] <= p[0] || p[3] <= q[1] || q[3] <= p[1]; }));
  for (const n of SCREENS) { const desk = ck.startDesk(n); assert.equal(desk.length, n); assert.ok(apart(desk)); assert.deepEqual(ck.checkDesk(json(desk)), desk); }
  let desk = ck.startDesk(9); for (let i = 0; i < 300; i++) { const one = desk[(i * 7) % 9]; desk = ck.settleOn(desk, { ...one, shape: ['wide', 'tall', null][i % 3], x: (i * 37) % 90 - 10, y: (i * 53) % 60 - 10 }); assert.ok(apart(desk), String(i)); assert.equal(Math.min(...desk.map((d) => d.x)), 0); assert.equal(Math.min(...desk.map((d) => d.y)), 0); ck.checkDesk(desk); }
  let grow = []; for (let i = 0; i < 11; i++) grow = ck.addScreen(grow); assert.equal(grow.length, 9); assert.ok(apart(grow)); assert.equal(ck.addScreen(grow.filter((d) => d.screen !== 4)).length, 9); ck.checkDesk(grow);
  for (const bad of [null, {}, [{ screen: 0, x: 0, y: 0 }], [{ screen: 1, x: 0, y: 0 }, { screen: 1, x: 40, y: 0 }], [{ screen: 1, x: -1, y: 0 }], [{ screen: 1, x: 0.5, y: 0 }], [{ screen: 1, x: 0, y: 9999 }], [{ screen: 1, shape: '__proto__', x: 0, y: 0 }], [null]]) { assert.throws(() => ck.checkDesk(bad), /desk/); assert.ok(Array.isArray(ck.checkDesk(bad, false))); }
  for (const s of [null, ...Object.keys(SHAPES), 'ultra', 'barTall']) { assert.ok(ck.shapeName(s)); assert.equal(ck.sizeOnDesk(s).length, 2); }
});
test('the previews show the pieces a view really has', () => {
  assert.equal(layoutOf('power').pieces.length, recipe('power').length); assert.notDeepEqual(layoutOf('overview', { kind: 'ground' }).pieces, layoutOf('overview').pieces, 'a ground vehicle has its own Compass');
  const own = { 'my-aaaa': view({ pieces: [...lights, { p: 'view.hologram', s: 'fixed', x: 4, y: 0 }] }) }; assert.equal(layoutOf('my-aaaa', { own }).pieces.length, 1, 'what this version cannot show is not promised');
  for (const v of Object.keys(SECTIONS)) for (const shape of Object.keys(SHAPES)) { const l = layoutOf(v, { shape }); assert.equal(l.pieces.length, recipe(v).length); assert.ok(l.pieces.every((p) => p.x < l.cols && p.y < l.rows)); }
});

test('on a running server: the ship brings its cockpit, and the builder is only for the gaming PC', { timeout: 30000 }, async () => {
  const mock = await startMock({ start: 30, scenario: 'hover' }); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-cockpits-')); const app = await startServer({ port: 0, lanPort: 0, dataDir });
  try {
    const post = async (p, body, base = app.url) => { const r = await fetch(base + p, { method: 'POST', headers: { 'x-kneeboard': '1' }, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json()) }; }; const get = async () => (await fetch(`${app.url}/api/setup`)).json();
    const { id } = await post('/api/cockpits/new', { name: 'Bike', ready: 'one' }); assert.equal((await post('/api/cockpits/ship', { ship: 'Dragonfly', cockpit: id })).code, 200); assert.notEqual((await get()).active, id);
    await post('/api/connect', { port: mock.port, passphrase: 'demo', remember: false }); for (let i = 0; i < 100 && (await get()).active !== id; i++) await new Promise((r) => setTimeout(r, 100)); assert.equal((await get()).active, id);
    const kept = JSON.parse(fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8')).setup; assert.equal(kept.active, id); assert.deepEqual(kept.screens, kept.cockpits[id].screens);
    const res = await fetch(`${app.url}/api/cockpits/export?id=${id}`); assert.match(res.headers.get('content-disposition'), /star-glass-cockpit-bike\.json/); const back = await post('/api/cockpits/import', await res.json()); assert.equal(back.cockpits[back.id].name, 'Bike 2');
    const net = await post('/api/network', { on: true }); const lan = `http://127.0.0.1:${net.port}`; const join = await fetch(`${lan}/api/join`, { method: 'POST', headers: { 'x-kneeboard': '1' }, body: JSON.stringify({ code: net.adding.code }) }); const cookie = join.headers.get('set-cookie').split(';')[0];
    for (const p of ['/api/cockpits/new', '/api/cockpits/cells', '/api/cockpits/use', '/api/cockpits/ship', '/api/cockpits/import', '/api/cockpits/delete', '/api/desk']) { const r = await fetch(lan + p, { method: 'POST', headers: { 'x-kneeboard': '1', cookie }, body: '{}' }); assert.equal(r.status, 403, p); } for (const p of ['/api/cockpits/export', '/api/setup', '/api/logbook']) assert.equal((await fetch(lan + p, { headers: { cookie } })).status, 403, p);
    const stop = new AbortController(); const stream = await fetch(`${lan}/api/stream`, { headers: { cookie }, signal: stop.signal }); let text = ''; for await (const chunk of stream.body) { text += Buffer.from(chunk).toString(); if (/event: setup\ndata: .*\n/.test(text)) break; } stop.abort(); const sent = JSON.parse(/event: setup\ndata: (.*)\n/.exec(text)[1]); assert.deepEqual(sent.cockpits[id], { name: 'Bike', from: 'one' }); assert.ok(sent.screens[1]);
  } finally { await app.close(); mock.stop(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});

test('a window that is opened shows what is set for it, not what it showed last', () => {
  const known = Object.keys(SECTIONS); const saved = { view: 'pilot', pinned: false, manual: true, situation: 'foot' }; const make = (more = {}) => createSwitcher({ setup: { ship: 'overview', mining: 'mining', foot: null }, known, first: 'status', saved: { ...saved, ...more } });
  assert.equal(make().view, 'pilot', 'a reload goes on where it was');
  const sw = make(); assert.equal(sw.start(), 'overview'); assert.equal(sw.manual, false); assert.equal(make().start('mining'), 'mining'); assert.equal(make().start('nonsense'), 'overview');
  assert.equal(make({ pinned: true }).start('ship'), 'pilot', 'a pin stays');
});

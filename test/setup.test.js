import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { SITUATIONS, SCREENS, DEFAULTS, situationOf, createSwitcher, readSaved } from '../public/situations.js';
import { Setup, setupApi, setupRawApi, setupDeviceApi, MAX_IMPORT } from '../src/setup.js';
import { Download } from '../src/api.js';
import { SECTIONS } from '../public/mfd.js';
import { THEMES } from '../public/themes.js';
import { createReader } from '../public/reading.js';
import { demoFrame, SCENARIOS } from '../src/mock.js';
import { lostByReset } from '../public/setup.js';
import { needsPicker, pickedCraft, remember, groups, VEHICLES } from '../public/picker.js';

const known = Object.keys(SECTIONS);
const seat = (mode = 'flight', kind = 'ship', role = 'pilot') => ({ playing: true, me: { on: 'seat', role, mode }, craft: { kind } });
const SHIP = seat(); const MINING = seat('mining'); const SCANNING = seat('scanning'); const GROUND = seat('inactive', 'ground');
const FOOT = { playing: true, me: { on: 'foot' }, craft: null };
const PASSENGER = { playing: true, me: { on: 'seat', role: 'crew' }, craft: null };
const MENU = { playing: false, state: 'menu', me: null, craft: null };
const VIEWS = { foot: 'pilot', ship: 'power', ground: 'comms', hover: null, mining: 'mining', salvage: 'salvage', scanning: null };

/** A switcher with its own clock. play(reading, ms) sends that reading 20 times a second, as the game does. */
function make(opts = {}) {
  const clock = { t: opts.t ?? 1000 };
  const s = createSwitcher({ setup: VIEWS, known, first: 'overview', now: () => clock.t, ...opts });
  const play = (reading, ms) => { for (const end = clock.t + ms; clock.t < end; clock.t += 50) s.read(reading); return s.view; };
  return { s, play, clock };
}

test('the situation: activity first, then the craft, then on foot', () => {
  assert.equal(situationOf(SHIP), 'ship'); assert.equal(situationOf(MINING), 'mining'); assert.equal(situationOf(seat('salvage')), 'salvage'); assert.equal(situationOf(seat('scanning', 'ground')), 'scanning');
  assert.equal(situationOf(GROUND), 'ground'); assert.equal(situationOf(seat('flight', 'hover')), 'hover'); assert.equal(situationOf(seat('quantum_navigation')), 'ship');
  assert.equal(situationOf(FOOT), 'foot'); assert.equal(situationOf({ ...FOOT, me: { on: 'eva' } }), 'foot'); assert.equal(situationOf({ ...FOOT, me: { on: 'foot', mode: 'mining' } }), 'foot');
  for (const r of [null, {}, MENU, { ...SHIP, playing: false }, PASSENGER, seat('turret'), seat('flight', 'ship', 'gunner'), seat('flight', 'ship', 'crew'), { playing: true, me: null, craft: null }]) assert.equal(situationOf(r), null);
  assert.equal(situationOf(seat('mining', 'ship', 'gunner')), 'mining', 'a mining seat');
});
test('the demo scenarios give the right situations', () => {
  const at = (scenario) => { const sw = { engines: true }; const f = Object.assign(demoFrame(30, sw, 1), { sw }); return situationOf(createReader()(scenario ? SCENARIOS[scenario](f) : f)); };
  assert.deepEqual([null, 'ground', 'unknown-seat', 'ground-data', 'hover', 'passenger'].map(at), ['ship', 'ground', 'ground', 'ground', 'hover', null]);
});
test('the ready-made setup is complete and uses real views', () => {
  for (const n of SCREENS) { assert.deepEqual(Object.keys(DEFAULTS[n]), Object.keys(SITUATIONS)); for (const v of Object.values(DEFAULTS[n])) assert.ok(v === null || known.includes(v), v); }
});

test('a screen opens on the right view at once, and waits when the game says nothing', () => {
  const { s } = make(); assert.equal(s.view, 'overview'); assert.equal(s.read(MENU), 'overview'); assert.equal(s.read(FOOT), 'pilot');
  assert.equal(make().s.read(MINING), 'mining');
  assert.equal(make().s.read(seat('flight', 'hover')), 'overview', 'no change');
});
test('views change after the settling time, not before', () => {
  const { s, play } = make(); play(SHIP, 100); assert.equal(s.view, 'power');
  assert.equal(play(MINING, 500), 'power'); assert.equal(play(MINING, 100), 'mining');
  assert.equal(play(FOOT, 2000), 'mining'); assert.equal(play(FOOT, 100), 'pilot');
  assert.equal(play(SHIP, 2000), 'pilot'); assert.equal(play(SHIP, 100), 'power');
});
test('short changes are ignored, also when they repeat', () => {
  const { s, play } = make(); play(SHIP, 100);
  for (let i = 0; i < 10; i++) { play(FOOT, 1500); assert.equal(s.view, 'power'); play(SHIP, 100); play(MINING, 300); play(SCANNING, 300); assert.equal(play(SHIP, 50), 'power'); }
  play(FOOT, 1500); play(MENU, 50); assert.equal(play(FOOT, 1500), 'power', 'the wait starts again after a gap');
});
test('no change keeps what is showing', () => {
  const { s, play } = make(); play(MINING, 100); assert.equal(play(SCANNING, 1000), 'mining'); assert.equal(s.situation, 'scanning'); assert.equal(play(SHIP, 1000), 'power');
});
test('a view picked by hand lasts until the situation changes', () => {
  const { s, play } = make(); play(SHIP, 100); s.choose('weapons');
  assert.equal(play(SHIP, 60000), 'weapons'); play(MINING, 300); assert.equal(play(SHIP, 1000), 'weapons', 'a short change does not count');
  assert.equal(play(MINING, 1000), 'mining'); assert.equal(play(SHIP, 1000), 'power', 'it does not come back');
  s.choose('weapons'); assert.equal(play(SCANNING, 1000), 'weapons', 'no change'); assert.equal(s.manual, false);
  assert.equal(s.choose('nonsense'), 'weapons');
});
test('seats without a situation and the menu leave a choice alone', () => {
  const { s, play } = make(); play(SHIP, 100); s.choose('weapons');
  assert.equal(play(PASSENGER, 10000), 'weapons'); assert.equal(play(seat('turret', 'ship', 'gunner'), 10000), 'weapons'); assert.equal(play(MENU, 60000), 'weapons');
  assert.equal(play(SHIP, 5000), 'weapons'); assert.equal(s.manual, true);
  play(MENU, 5000); assert.equal(play(FOOT, 2100), 'pilot');
});
test('a choice made before the game says anything is kept for the first situation', () => {
  const { s, play } = make({ saved: { view: 'power', pinned: false, manual: false, situation: 'foot' } });
  play(MENU, 100); s.choose('weapons'); assert.equal(play(SHIP, 100), 'weapons'); assert.equal(play(MINING, 1000), 'mining');
});
test('a pin holds through every change, and releasing it shows the right view', () => {
  const { s, play } = make(); play(SHIP, 100); s.pin(true);
  for (const r of [MINING, FOOT, GROUND, MENU, SHIP, FOOT]) assert.equal(play(r, 3000), 'power');
  assert.equal(s.pin(false), 'pilot');
  play(SHIP, 3000); s.pin(true); s.choose('weapons'); assert.equal(s.pinned, true); assert.equal(play(SHIP, 1000), 'weapons');
  assert.equal(s.pin(false), 'weapons', 'the choice still holds here'); s.pin(true); play(MINING, 1000); assert.equal(s.pin(false), 'mining', 'but not after a change');
});
test('a reload keeps a pin and a choice that still holds', () => {
  const again = (s) => make({ saved: JSON.parse(JSON.stringify(s.save())), t: 9e6 });
  const a = make(); a.play(SHIP, 100); a.s.choose('weapons');
  let b = again(a.s); assert.equal(b.s.view, 'weapons'); assert.equal(b.play(SHIP, 5000), 'weapons'); assert.equal(b.play(MINING, 1000), 'mining');
  b = again(a.s); assert.equal(b.s.read(FOOT), 'pilot', 'the situation changed while closed');
  a.s.pin(true); b = again(a.s); assert.equal(b.play(FOOT, 5000), 'weapons'); assert.equal(b.s.pinned, true); assert.equal(b.s.pin(false), 'pilot');
  const c = make(); c.play(SHIP, 100); b = again(c.s); assert.equal(b.s.read(SHIP), 'power');
});
test('a saved state is checked before use', () => {
  for (const bad of [null, '', 'x', '{', '5', 'null', '[]', {}, { view: 'constructor' }, { view: 7 }, '{"view":"__proto__"}']) assert.equal(readSaved(bad, known), null);
  assert.deepEqual(readSaved({ view: 'power', pinned: 'yes', manual: 1, situation: 'toString' }, known), { view: 'power', pinned: false, manual: false, situation: null });
  assert.equal(readSaved('quantum', known).view, 'quantum', 'as saved before v1'); assert.equal(make({ saved: 'x' }).s.view, 'overview');
});
test('changing the setup shows at once, unless pinned', () => {
  const { s, play } = make(); play(SHIP, 100);
  assert.equal(s.setup({ ...VIEWS, ship: 'status' }), 'status'); s.choose('weapons');
  assert.equal(s.setup({ ...VIEWS, ship: 'status', foot: 'comms' }), 'weapons', 'another situation'); assert.equal(s.setup({ ...VIEWS, ship: 'quantum' }), 'quantum');
  s.pin(true); assert.equal(s.setup(VIEWS), 'quantum'); assert.equal(s.pin(false), 'power');
});
test('nothing that switches views can reach the game', () => {
  for (const f of ['public/situations.js', 'public/setup.js', 'public/picker.js', 'src/setup.js']) assert.doesNotMatch(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), /\bfire\b|api\/trigger/, f);
});

test('a new setup is the ready-made one, and changes are saved', () => {
  let saved = null; const s = new Setup(undefined, (d) => { saved = d; });
  assert.deepEqual(s.screen(2).views, DEFAULTS[2]);
  assert.equal(s.setCell(2, 'ship', 'quantum').views.ship, 'quantum'); s.setCell(2, 'foot', null);
  const again = new Setup(JSON.parse(JSON.stringify(saved))); assert.deepEqual(again.all(), s.all());
  assert.deepEqual(again.reset(2).views, DEFAULTS[2]); assert.equal(DEFAULTS[2].ship, 'power');
  again.all().screens[1].views.ship = 'x'; assert.equal(again.screen(1).views.ship, 'overview', 'what is handed out is a copy');
});
test('only known screens, situations and views are accepted', () => {
  const s = new Setup(null, () => assert.fail('saved')); const before = s.all();
  for (const bad of [[0, 'ship', 'power'], [10, 'ship', 'power'], ['2', 'ship', 'power'], [2, 'toString', 'power'], [2, 'ship', 'constructor'], [2, 'ship', undefined], [2, 'ship', '']]) assert.throws(() => s.setCell(...bad), /list/);
  assert.throws(() => s.setScreen(2, {})); assert.throws(() => s.setScreen(2, { views: { ship: 'power', nope: 'power' } })); assert.throws(() => s.reset('all'));
  assert.deepEqual(s.all(), before);
});
test('a change that cannot be saved is undone', () => { const s = new Setup(null, () => { throw new Error('Disk full'); }); assert.throws(() => s.setCell(1, 'ship', 'power'), /Disk full/); assert.equal(s.screen(1).views.ship, 'overview'); });
test('entries from a newer version are ignored, the rest is kept', () => {
  const s = new Setup({ version: 9, screens: { 1: { views: { ship: 'hologram', foot: 'comms', swimming: 'power', hover: null }, slots: 5, extra: 1 }, 12: {}, 3: 'x' } });
  assert.deepEqual(s.screen(1).views, { ...DEFAULTS[1], foot: 'comms', hover: null }); assert.deepEqual(s.screen(3).views, DEFAULTS[3]);
});
test('the two settings from before v1 carry over', () => {
  const from = (footScreen, jobScreen) => new Setup({ gamePort: 2942, footScreen, jobScreen });
  assert.deepEqual(from(1, 2).screen(3).views, DEFAULTS[3]); assert.deepEqual(from().screen(1).views, DEFAULTS[1]);
  const s = from(3, 4);
  assert.deepEqual(s.screen(3).views, { foot: 'pilot', ship: 'weapons', ground: 'weapons', hover: 'weapons', mining: 'weapons', salvage: 'weapons', scanning: 'weapons' });
  assert.deepEqual(s.screen(4).views, { foot: null, ship: 'quantum', ground: 'quantum', hover: 'quantum', mining: 'mining', salvage: 'salvage', scanning: 'scanning' });
  for (const n of [1, 2, 5]) assert.ok(Object.values(s.screen(n).views).every((v) => v === null), 'screens that never changed still do not');
  assert.deepEqual(from(2, 2).screen(2).views, { foot: 'pilot', ship: 'power', ground: 'power', hover: 'power', mining: 'mining', salvage: 'salvage', scanning: 'scanning' });
  assert.ok(SCREENS.every((n) => Object.values(from(0, 0).screen(n).views).every((v) => v === null)), 'none stays none');
});
test('slots are checked and limited', () => {
  const s = new Setup(null); assert.deepEqual(s.setScreen(1, { slots: { power: { left: 'fuel-gauge' } } }).slots, { power: { left: 'fuel-gauge' } }); assert.deepEqual(s.screen(1).views, DEFAULTS[1]);
  for (const slots of [{ nope: { a: 'b' } }, { power: { a: 5 } }, { power: { a: '<b>' } }, { power: { a: 'x'.repeat(41) } }, { power: JSON.parse('{"__proto__":"x"}') }, { power: Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`s${i}`, 'x'])) }]) assert.throws(() => s.setScreen(1, { slots }), /pieces/);
  assert.deepEqual(new Setup(s.all()).screen(1).slots, { power: { left: 'fuel-gauge' } });
});

const upload = (text) => setupRawApi(new Setup(null))['POST /api/setup/import'](Readable.from([Buffer.from(text)]));
test('an exported setup can be imported, and a wrong file changes nothing', async () => {
  const a = new Setup(null); a.setCell(7, 'foot', 'comms');
  const file = setupApi(a)['GET /api/setup/export'](); assert.ok(file instanceof Download); assert.doesNotMatch(file.body, /passphrase|hash/);
  const back = await upload(file.body); assert.equal(back.ignored, 0); assert.deepEqual(back.screens, a.all().screens);
  const b = new Setup(null, () => assert.fail('saved'));
  for (const bad of [null, [], 'x', {}, { screens: {} }, { ...a.all(), kind: 'logbook' }, { ...a.all(), version: '1' }, { ...a.all(), screens: [] }]) assert.throws(() => b.import(bad), /not a Star Glass setup/);
  assert.throws(() => b.import({ ...a.all(), screens: { 44: {} } }), /nothing/);
  await assert.rejects(upload('{oops'), /not a Star Glass setup/); await assert.rejects(upload('x'.repeat(MAX_IMPORT + 1)), /too large/);
  const newer = a.all(); newer.version = 2; newer.screens[1].views.ship = 'hologram'; newer.screens[1].views.swimming = 'power';
  const c = new Setup(null); assert.equal(c.import(newer).ignored, 2); assert.equal(c.screen(7).views.foot, 'comms');
});
test('a reset says exactly what is lost', () => {
  const names = Object.fromEntries(Object.entries(SECTIONS).map(([k, v]) => [k, v.title])); const s = new Setup(null);
  for (const n of SCREENS) assert.deepEqual(lostByReset(n, s.screen(n), names), []);
  s.setScreen(2, { views: { ship: null, foot: 'comms' }, slots: { power: { a: 'x', b: 'y' } } });
  assert.deepEqual(lostByReset(2, s.screen(2), names), ['On foot: Communications becomes not set', 'Flying a ship: not set becomes Power Management', '2 swapped gauges and keys go back']);
  s.reset(2); assert.deepEqual(lostByReset(2, s.screen(2), names), []);
});
test('what the page sends for Undo brings back exactly what was there', () => {
  const s = new Setup(null); const api = setupApi(s); s.setScreen(2, { views: { ship: null }, slots: { power: { left: 'fuel-gauge' } } }); const before = s.all();
  api['POST /api/setup/cell']({ screen: 2, situation: 'mining', view: 'comms' }); api['POST /api/setup/cell']({ screen: 2, situation: 'mining', view: before.screens[2].views.mining }); assert.deepEqual(s.all(), before);
  api['POST /api/setup/reset']({ screen: 2 }); assert.notDeepEqual(s.all(), before); api['POST /api/setup/screen']({ screen: 2, ...before.screens[2] }); assert.deepEqual(s.all(), before);
  s.import(new Setup(null).all()); s.import(before); assert.deepEqual(s.all(), before);
});
test('a paired device changes only the screen it has open', () => {
  const s = new Setup(null); const has = new Set(); const api = setupDeviceApi(s, (id) => (id === 'a' ? has : new Set())); const d = { id: 'a' };
  assert.ok(Object.keys(api).every((k) => !/import|export/.test(k)));
  const open = (n, device) => api['GET /api/screen-setup']({}, new URL(`http://x/?screen=${n}`), device);
  const set = (screen, device) => api['POST /api/screen-setup']({ screen, situation: 'ship', view: 'comms' }, null, device);
  assert.throws(() => set(2, d), /not showing/); assert.equal(open(2, d).views.ship, 'power'); assert.throws(() => set(2, d), /not showing/, 'reading grants nothing'); has.add(2); assert.equal(set(2, d).views.ship, 'comms');
  assert.throws(() => set(3, d), /not showing/); assert.throws(() => set(2, { id: 'b' }), /not showing/); assert.throws(() => api['POST /api/screen-setup/reset']({ screen: 3 }, null, d), /not showing/);
  assert.throws(() => set(2, undefined), /gaming PC/); assert.throws(() => open('x', d), /list/); assert.equal(set(4, null).views.ship, 'comms');
  assert.deepEqual(s.screen(3).views, DEFAULTS[3]); has.clear(); assert.throws(() => set(2, d), /not showing/, 'a closed screen is no longer its own'); has.add(2); assert.deepEqual(api['POST /api/screen-setup/reset']({ screen: 2 }, null, d).views, DEFAULTS[2]);
});

const store = (v = null) => ({ v, getItem() { return this.v; }, setItem(k, x) { this.v = x; } });
const driving = (craft) => ({ playing: true, me: { on: 'seat', role: 'pilot' }, craft: { kind: 'ground', className: null, name: null, maker: null, seatKey: 'Seat_Driver', from: 'seat', ...craft } });
test('the picker asks only for an unknown vehicle, and remembers the answer for that seat', () => {
  const s = store(); const r = driving();
  assert.equal(needsPicker(r, THEMES, s), true); assert.equal(needsPicker({ ...r, playing: false }, THEMES, s), false); assert.equal(needsPicker(FOOT, THEMES, s), false);
  assert.equal(needsPicker(driving({ className: 'RSI_URSA_ROVER' }), THEMES, s), false); assert.equal(needsPicker(driving({ className: 'ABCD_THING' }), THEMES, s), true); assert.equal(needsPicker(driving({ from: 'game' }), THEMES, s), false);
  assert.equal(pickedCraft(r, THEMES, s), r.craft); remember(r.craft, { maker: 'TMBL', name: 'Cyclone' }, THEMES, s);
  assert.equal(needsPicker(r, THEMES, s), false);
  assert.deepEqual(pickedCraft(r, THEMES, s), { ...r.craft, maker: THEMES.TMBL.title, name: 'Cyclone', picked: 'TMBL' }); assert.equal(r.craft.maker, null, 'the reading is untouched');
  assert.equal(needsPicker(driving({ seatKey: 'Other' }), THEMES, s), true); remember(r.craft, null, THEMES, s); assert.equal(needsPicker(r, THEMES, s), true);
  for (const bad of ['{', '5', '{"seats":{"Seat_Driver":{"maker":"constructor"}},"recent":3}']) assert.equal(needsPicker(r, THEMES, store(bad)), true);
});
test('every maker can be picked, and its name leads to its look', () => {
  const g = groups(); assert.equal(g.length, Object.keys(THEMES).length - 1); assert.deepEqual(g.slice(0, 6).map((x) => x[0]), Object.keys(VEHICLES));
  for (const [code] of g) assert.equal(Object.entries(THEMES).find(([, t]) => t.match?.test(THEMES[code].title))[0], code);
});
test('two windows of one screen take over what the other saved, and then agree', () => {
  const table = { ...VIEWS, ship: 'power', mining: 'mining' }; const make = () => createSwitcher({ setup: table, known, first: 'overview' }); const [a, b] = [make(), make()];
  const ship = { playing: true, me: { on: 'seat' }, craft: { kind: 'ship' } }; a.read(ship); b.read(ship);
  a.choose('status'); a.pin(true); b.adopt(JSON.stringify(a.save()));
  assert.deepEqual(b.save(), a.save()); b.read(ship); assert.deepEqual(b.save(), a.save(), 'the next reading changes nothing');
  b.adopt('{"view":"nothing"}'); assert.equal(b.view, 'status', 'what cannot be read is left alone');
});

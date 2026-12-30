import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage, picture } from './lib/page.js';
import { demoFrame, SCENARIOS } from '../src/mock.js';
import { createReader } from '../public/reading.js';
import { MAKERS } from '../public/makers/index.js';
import { LAYOUTS } from '../public/layouts.js';
import { SECTIONS, VIEWS } from '../public/mfd.js';
import { keyLook, showKey } from '../public/keys.js';

const document = openPage();
const { createDeck } = await import('../public/deck.js');
const { lampClass, lampWords } = await import('../public/systems.js');

const SW = { core: true, coupled: true, gsafe: true, esp: true, gravcomp: true, prox: true, limiter: true, gear: true, vtol: true, engines: true, weapons: true, shields: true, lights: true, doors: true, locks: true, gimbal: true, stagger: true, cruise: true, stability: true, night: true, lines: true, lag: true, fade: true, single: true, zoom: true, mode: 'FLIGHT' };
/** A reading with much to show: in a fight, with a missile coming in. */
function reading(kind = 'ship') {
  let f = Object.assign(demoFrame(114, SW, 7), { sw: SW }); if (kind !== 'ship') f = SCENARIOS[kind === 'ground' ? 'ground-data' : kind](f);
  Object.assign(f.vehicle.state.annunciators, { pwr: 'ANNUNCIATOR_STATE_MAJOR_ON', cool: 'ANNUNCIATOR_STATE_MINOR_ON', radr: 'ANNUNCIATOR_STATE_OFF' });
  f.vehicle.state.quantum_travel = { state: 'QUANTUM_TRAVEL_STATE_ALIGNING', spool_ratio: 0.6, calibration_ratio: 0.4, destination: { display_name: 'Relay Station' }, eta_seconds: 50, remaining_distance_m: 5e9 };
  f.vehicle.state.health = 0.4; f.vehicle.state.flight.instruments.hydrogen_fuel = 0.1; f.vehicle.state.flight.instruments.quantum_fuel = 0.1;
  f.actor.state.tracked_contract.details = { contract_id: 'd', title: 'Escort', giver_name: 'Example', current_objective: { text: 'Defend' }, objectives_completed: 2, objectives_total: 4 };
  return createReader()(f);
}
/** Everything the game sends about the vehicle and its guns, with every value gone. */
const emptied = (o) => (Array.isArray(o) ? [] : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, emptied(v)])) : null);
const gutted = (f) => ({ ...f, vehicle: { ...emptied(f.vehicle), name: f.vehicle.name, className: f.vehicle.className, lamps: null, settings: null, power: null, shields: null, boost: null, jump: null, master: null }, weapons: null });

function cockpit(maker, kind, view) {
  let now = null; const alert = { level: 'critical', text: 'Missile incoming' };
  const wire = (b, def, sub, opts) => () => showKey(b, sub, keyLook(def, now, { ...opts, offered: true, connected: true }));
  document.documentElement.toggleAttribute('data-compact', Boolean(view)); document.documentElement.dataset.theme = maker.code;
  const host = document.createElement('div'); const deck = createDeck(host, wire, { maker, kind, money() {}, ask() {} });
  if (view) deck.single(view, { step() {}, open() {}, menu() {} }); else deck.open('flight');
  return { see: () => picture(host), show(f) { now = f; deck.update(f, f && alert, f ? '' : 'No data from the game', null); } };
}
/** The first line that differs, with the way to it. */
function same(a, b, where) {
  if (a === b) return;
  const [x, y] = [a.split('\n'), b.split('\n')]; const i = x.findIndex((l, n) => l !== y[n]);
  assert.fail(`${where}\n  left behind: ${x[i]?.trim()}\n  should be:   ${y[i]?.trim()}\n  in ${x.slice(Math.max(0, i - 3), i).map((l) => l.trim()).join(' ')}`);
}

for (const [name, after] of [['no reading at all', () => null], ['a reading that lost its values', gutted]]) {
  test(`${name} looks the same whether or not there was one before`, () => {
    const wrong = [];
    for (const maker of MAKERS.filter((m) => m.cockpit)) for (const kind of Object.keys(LAYOUTS)) for (const view of [null, ...Object.keys(SECTIONS)]) {
      const full = reading(kind); const last = after(full);
      const fresh = cockpit(maker, kind, view); fresh.show(last);
      const used = cockpit(maker, kind, view); used.show(full); if (!last) assert.notEqual(used.see(), fresh.see(), 'the reading shows'); used.show(last);
      try { same(used.see(), fresh.see(), `${maker.name}, ${kind}, ${view ?? 'whole cockpit'}`); } catch (e) { wrong.push(e.message); }
    }
    assert.equal(wrong.length, 0, `${wrong.length} views\n${wrong.slice(0, 40).join('\n')}`);
  });
}

test('without a reading no key, switch or lamp shows a state', () => {
  for (const maker of MAKERS.filter((m) => m.cockpit)) for (const kind of Object.keys(LAYOUTS)) for (const view of [null, ...Object.keys(SECTIONS)]) {
    const c = cockpit(maker, kind, view); c.show(reading(kind)); c.show(null);
    for (const l of c.see().split('\n')) {
      const where = `${maker.name}, ${kind}, ${view}: ${l.trim()}`;
      if (!l.includes('Hold for')) assert.doesNotMatch(l, /<\w+\.[^ ]*(?<=\.)on(?=[. ])/, where); // how long to hold a scan is the player's own choice
      if (/<\w+\.[^ ]*(?<=\.)(row|pcol)(?=[. ])/.test(l)) assert.match(l, /\.unsent\b/, where);
      if (/<\w+\.[^ ]*\bw?lamp\b/.test(l)) { assert.match(l, /\.unsent\b/, where); assert.match(l, /no reading/, where); }
      assert.doesNotMatch(l, /"(On|Off|Online|Offline|Not fitted|Retracted|Deployed|Locked|Unlocked|Opened|Closed)"/, where);
    }
  }
});

test('a key says what the game sends, and nothing when it sends nothing', () => {
  const def = { action: 'v_lights', label: 'Lights', state: (f) => (f.vehicle ? [f.vehicle.lights, f.vehicle.lights ? 'On' : 'Off'] : null) };
  const on = { vehicle: { lights: true } }; const off = { vehicle: { lights: false } }; const open = { offered: true, connected: true };
  assert.deepEqual(keyLook(def, on, open), { on: true, unsent: false, disabled: false, text: 'On' });
  assert.deepEqual(keyLook(def, off, open), { on: false, unsent: false, disabled: false, text: 'Off' });
  assert.deepEqual(keyLook(def, null, open), { on: false, unsent: true, disabled: false, text: '' });
  assert.deepEqual(keyLook(def, null, { ...open, needsState: true }), { on: false, unsent: true, disabled: true, text: '' }, 'silence is not a missing part');
  assert.equal(keyLook(def, { vehicle: null }, { ...open, needsState: true }).text, 'Not fitted');
  assert.equal(keyLook(def, on, { ...open, offered: false }).text, 'Not offered');
  assert.equal(keyLook(def, on, { ...open, offered: false, none: true }).text, 'Check game options');
  assert.equal(keyLook(def, on, { ...open, said: 'Press again' }).text, 'Press again');
  assert.equal(keyLook({ action: 'v_starmap', label: 'Star map' }, on, open).unsent, false, 'a key without a state has nothing to miss');
});

test('a lamp without a value has a look and words of its own', () => {
  assert.equal(lampClass(null), 'lamp unsent'); assert.equal(lampClass(undefined, 'wlamp'), 'wlamp unsent');
  assert.deepEqual(['nominal', 'off', 'minor_on', 'major_flashing'].map((s) => lampClass(s)), ['lamp', 'lamp off', 'lamp minor', 'lamp major flash']);
  assert.deepEqual([null, 'nominal', 'off', 'minor_on', 'major_flashing'].map(lampWords), ['no reading', 'normal', 'off', 'minor warning', 'major warning']);
  assert.ok(VIEWS.power);
});

test('the standard pages give no heading, power state or law that the game did not send', async () => {
  const { INSTRUMENTS } = await import('../public/instruments.js'); const { THEMES } = await import('../public/themes.js');
  const full = reading(); const gone = { ...gutted(full), me: null, vitals: null, outside: null };
  for (const t of Object.values(THEMES)) for (const [name, make] of Object.entries(INSTRUMENTS)) { const i = make(t); i.update(gone); assert.doesNotMatch(i.node.textContent, /000°|Off|None/, `${t.name}, ${name}`); }
  const deck = cockpit(MAKERS[0], 'ground', 'scanning'); deck.show({ ...full, vehicle: null, craft: { kind: 'ground' } }); assert.doesNotMatch(deck.see(), /in space/i, 'a rover without vehicle data');
});

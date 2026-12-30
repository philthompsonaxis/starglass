import test from 'node:test';
import assert from 'node:assert/strict';
import { createReader, gunName, objectiveText, fromSeat, withoutWallet } from '../public/reading.js';
import { inSpace, num } from '../public/format.js';
import { demoFrame, startMock, SCENARIOS } from '../src/mock.js';
import { TelemetryClient } from '../src/telemetry.js';
const SW = { shields: true, weapons: true, engines: true, coupled: true };
const read = (scenario, t = 30) => { const f = Object.assign(demoFrame(t, SW, 1), { sw: SW }); return createReader()(scenario ? SCENARIOS[scenario](f) : f); };

test('a normal flight reads in plain names and units', () => {
  const r = read();
  assert.equal(r.playing, true); assert.equal(r.craft.kind, 'ship'); assert.equal(r.craft.from, 'game');
  assert.equal(r.vehicle.settings.coupled, true); assert.equal(r.vehicle.settings.wind, null, 'a system the ship lacks');
  assert.equal(r.vehicle.lamps.pwr, 'nominal'); assert.equal(r.weapons.group, 1); assert.ok(r.me.balance > 0); assert.ok(r.vitals.health > 0.9);
});
test('an empty or missing frame gives nulls, never an error', () => {
  for (const f of [{}, null, { vehicle: { state: {} }, weapons: {}, actor: { state: {} } }]) { const r = createReader()(f); assert.equal(r.playing, false); assert.equal(r.contract, null); }
});
test('ground vehicles are told by the seat, and an unknown seat still counts', () => {
  const g = read('ground'); assert.equal(g.vehicle, null); assert.equal(g.craft.kind, 'ground'); assert.equal(g.craft.className, 'RSI_URSA_ROVER'); assert.equal(g.craft.name, 'Ursa Rover'); assert.ok(g.weapons.guns.length);
  const u = read('unknown-seat'); assert.equal(u.craft.kind, 'ground'); assert.equal(u.craft.className, null); assert.equal(u.craft.seatKey, 'Seat_Driver');
  assert.equal(read('passenger').craft, null); assert.equal(read('hover').craft.kind, 'hover');
  const d = read('ground-data'); assert.equal(d.craft.kind, 'ground'); assert.equal(d.craft.from, 'game'); assert.ok(d.vehicle.speed != null);
  assert.deepEqual(fromSeat(''), { key: null, className: null, name: null });
});
test('known faults in the game data are put right', () => {
  const r = read('faults');
  assert.equal(r.weapons.decoys, 21); assert.equal(r.weapons.noise, 25); assert.equal(r.weapons.guns[0].name, 'Laser Repeater S2');
  assert.equal(r.vehicle.hydrogen, null); assert.equal(r.vehicle.power.weapons, false); assert.equal(r.vehicle.groundHeight, null);
  assert.equal(gunName('CF-227 Badger Laser Repeater'), 'CF-227 Badger Laser Repeater');
  assert.equal(objectiveText('Waves Defeated: %ls'), 'Waves Defeated'); assert.equal(objectiveText('Deliver 3/5 boxes to Area18'), 'Deliver 3/5 boxes to Area18'); assert.equal(objectiveText('%ls'), null);
});
test('contract details are kept until the contract changes', () => {
  const r = createReader(); const f = (tracked_contract) => ({ actor: { state: { tracked_contract } } });
  assert.equal(r(f({ revision: 1, details: { title: 'A' } })).contract.title, 'A'); assert.equal(r(f({ revision: 1 })).contract.title, 'A'); assert.equal(r(f(null)).contract, null);
});
test('the wallet can be left out', () => { const r = withoutWallet(read()); assert.equal(r.me.balance, null); assert.equal(r.me.name, null); assert.ok(r.me.place); });
test('every scenario survives the real connection', async (t) => {
  const mock = await startMock({ start: 30 }); const c = new TelemetryClient(); const read = createReader(); t.after(() => { c.disconnect(); mock.stop(); });
  c.connect(mock.port, 'demo');
  for (const name of Object.keys(SCENARIOS)) {
    mock.scenario = name; await new Promise((r) => setTimeout(r, 400));
    const r = await new Promise((done) => c.once('frame', (f) => done(read(f))));
    assert.equal(r.craft?.kind ?? null, { ground: 'ground', 'unknown-seat': 'ground', 'ground-data': 'ground', hover: 'hover', passenger: null, faults: 'ship', living: 'ship' }[name], name);
  }
});
test('a value outside its range is nothing, not a reading', () => {
  const f = (i, state = {}) => createReader()({ vehicle: { state: { flight: { instruments: i }, ...state } } }).vehicle;
  assert.equal(f({ heading: -90 }).heading, 270); assert.equal(f({ heading: 360 }).heading, 0); assert.equal(f({ heading: 1e9 }).heading, null);
  assert.equal(f({ speed: 3.4e38 }).speed, null); assert.equal(f({ speed: 'fast' }).speed, null);
  assert.equal(f({}, { health: -0.03 }).hull, 0); assert.equal(f({}, { health: 1.02 }).hull, 1); assert.equal(f({}, { health: -1000 }).hull, null); assert.equal(f({}, { health: NaN }).hull, null);
  assert.deepEqual(f({}, { shields: { level: 1.01, faces: [0.5, -1000] } }).shields, { level: 1, faces: [0.5, null] });
});
test('a number that rounds to zero has no minus sign', () => assert.deepEqual([num(-0.03), num(-0.04, 1), num(-0.5, 1), num(-10)], ['0', '0.0', '-0.5', '-10']));
test('space is said only with flight readings and no height', () => {
  assert.equal(inSpace(null), false); assert.equal(inSpace({ speed: null, heading: null, altitude: null }), false);
  assert.equal(inSpace({ speed: 5, altitude: null }), true); assert.equal(inSpace({ speed: 5, altitude: 20 }), false);
});

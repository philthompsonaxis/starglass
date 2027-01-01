// The living cockpit: from readings to effects, with a clock, and the settings the server keeps.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRules, allowed, cleanLiving, DEFAULTS, KINDS, SHOWS, HIT_GAP_MS, QUIET } from '../public/living-rules.js';
import { createReader } from '../public/reading.js';
import { demoFrame, livingFrame, startMock } from '../src/mock.js';
import { startServer } from '../src/server.js';

const POWER = { plant: true, engines: true, weapons: true, shields: true, emitters: true };
/** A quiet ship. Everything in `more` replaces a part of it. */
const ship = (more = {}) => ({ playing: true, events: more.events ?? [], me: { on: 'seat', mode: more.mode ?? 'flight' }, vehicle: more.vehicle === null ? null : {
  className: 'AEGS_Gladius', name: 'Gladius', hull: 1, landed: false, climb: 0, speed: 100, g: 1, airDensity: 0, lamps: { misl: 'nominal', hit: 'nominal', cool: 'nominal' }, power: POWER,
  shields: { level: 1, faces: [1, 1, 1, 1] }, boost: { engaged: false }, jump: { state: 'idle', spool: 0, calibration: 0 }, ...more.vehicle } });
/** Reads the same thing every 50 ms from one moment to another. Returns the last look and every event. */
function flight() {
  const rules = createRules(); let t = 1000;
  const play = (ms, f) => { const events = []; let look; for (const end = t + ms; t < end; t += 50) { const r = rules.read(typeof f === 'function' ? f(t) : f, t); look = r.look; events.push(...r.events.map((e) => ({ ...e, at: t }))); } return { look, events, kinds: events.map((e) => e.kind) }; };
  return { play, skip: (ms) => { t += ms; }, rules };
}
const dead = { power: { plant: false, engines: false, weapons: false, shields: false, emitters: false }, shields: { level: 0, faces: [0, 0, 0, 0] } };

test('power on and off is shown once, and only when it was seen to change', () => {
  const { play, skip } = flight();
  assert.deepEqual(play(1000, ship()), { look: { ...QUIET }, events: [], kinds: [] }, 'joining a ship that is on');
  const off = play(1000, ship({ vehicle: dead })); assert.deepEqual(off.kinds, ['stop']); assert.equal(off.look.standby, true);
  const on = play(1000, ship()); assert.deepEqual(on.kinds, ['start']); assert.equal(on.look.standby, false);
  play(500, ship({ vehicle: dead })); skip(4000);
  assert.deepEqual(play(1000, ship()).kinds, [], 'power came back while nothing was heard');
});
test('joining a ship that is off dims the screens without a show', () => {
  const r = flight().play(500, ship({ vehicle: dead })); assert.deepEqual(r.kinds, []); assert.equal(r.look.standby, true);
});
test('a flicker of a reading, or one that is left out for a moment, is no change of power', () => {
  const { play } = flight(); play(1000, ship());
  const none = { power: null }; const got = [...play(200, ship({ vehicle: dead })).kinds, ...play(400, ship()).kinds, ...play(1000, ship({ vehicle: none })).kinds, ...play(400, ship()).kinds];
  assert.deepEqual(got, []);
  assert.equal(play(3000, ship({ vehicle: { ...none, shields: null } })).look.standby, false);
});
test('another ship, a gap, a menu or leaving the seat starts afresh and ends everything', () => {
  const { play, rules, skip } = flight(); const busy = { hull: 0.2, lamps: { misl: 'major_flashing' }, boost: { engaged: true }, jump: { state: 'traveling' }, g: 9 };
  const at = play(1000, ship({ vehicle: busy })); assert.deepEqual(at.look, { standby: false, charge: 0, travel: true, missile: true, worn: 2, boost: true, pull: 1, heat: 0 }); assert.deepEqual(at.kinds, []);
  assert.deepEqual(rules.read(null, 2100).look, QUIET);
  play(500, ship({ vehicle: busy })); assert.deepEqual(play(50, ship({ vehicle: null })).look, QUIET, 'out of the seat');
  assert.deepEqual(play(50, ship()), { look: { ...QUIET }, events: [], kinds: [] }, 'a ship with full hull is not a repair or an arrival');
  assert.deepEqual(play(500, ship({ vehicle: { className: 'RSI_Aurora', name: 'Aurora', hull: 0.6 } })).kinds, [], 'another ship');
  skip(5000); assert.deepEqual(play(500, ship({ vehicle: { className: 'RSI_Aurora', name: 'Aurora', hull: 0.55 } })).kinds, [], 'hull lost while not looking');
  assert.deepEqual(play(50, { ...ship({ vehicle: busy }), playing: false }).look, QUIET);
});

test('a jump: spooling builds up, one start, one arrival', () => {
  const { play } = flight(); play(500, ship()); let from = 0;
  const spool = play(3000, (t) => { from ||= t; return ship({ vehicle: { jump: { state: 'aligning', spool: (t - from) / 3000, calibration: 0 } } }); });
  assert.ok(spool.look.charge > 0.5 && spool.look.charge <= 0.6); assert.deepEqual(spool.kinds, []);
  const go = play(4000, ship({ vehicle: { jump: { state: 'traveling' } } })); assert.deepEqual(go.kinds, ['jump']); assert.equal(go.look.travel, true); assert.equal(go.look.charge, 0);
  const end = play(1000, ship({ vehicle: { jump: { state: 'cooldown' } } })); assert.deepEqual(end.kinds, ['arrive']); assert.equal(end.look.travel, false);
});
test('a drive that waits, ready, stops building up', () => {
  const { play } = flight(); const held = ship({ vehicle: { jump: { state: 'aligning', spool: 1, calibration: 0.5 } } });
  assert.ok(play(3000, held).look.charge > 0.5); assert.equal(play(3000, held).look.charge, 0);
  assert.equal(play(500, ship({ vehicle: { jump: { state: 'idle', spool: 1 } } })).look.charge, 0);
});
test('joining halfway a jump shows the jump, not its start', () => {
  const r = flight().play(500, ship({ vehicle: { jump: { state: 'traveling' } } })); assert.equal(r.look.travel, true); assert.deepEqual(r.kinds, []);
});

test('hits: as strong as the damage, from the side of the shield', () => {
  const hull = (x) => { const { play } = flight(); play(500, ship()); return play(500, ship({ vehicle: { hull: 1 - x } })).events; };
  const small = hull(0.02); const big = hull(0.12); assert.equal(small.length, 1); assert.equal(small[0].hull, true); assert.ok(big[0].power > small[0].power && big[0].power <= 1);
  for (const [n, side] of ['front', 'back', 'left', 'right'].entries()) {
    const { play } = flight(); play(500, ship()); const faces = [1, 1, 1, 1]; faces[n] = 0.6;
    const [hit, ...more] = play(500, ship({ vehicle: { shields: { level: 0.9, faces } } })).events; assert.equal(hit.side, side); assert.equal(hit.hull, false); assert.equal(more.length, 0);
  }
  const { play } = flight(); const one = (level) => ship({ vehicle: { shields: { level, faces: [] } } }); play(500, one(1)); assert.equal(play(500, one(0.7)).events[0].side, null, 'no faces, no side');
});
test('a slow drain, a repair, and shields switched off or on are no hits', () => {
  const { play } = flight(); play(500, ship()); let level = 1;
  const drain = play(3000, () => { level -= 0.0015; return ship({ vehicle: { hull: 0.5 + level / 2, shields: { level, faces: [level, level, level, level] } } }); }); assert.deepEqual(drain.kinds, []);
  assert.deepEqual(play(500, ship()).kinds, []);
  assert.deepEqual(play(500, ship({ vehicle: { power: { ...POWER, shields: false }, shields: { level: 0, faces: [0, 0, 0, 0] } } })).kinds, []);
  assert.deepEqual(play(1500, ship()).kinds, []);
});
test('heavy fire never flashes more than the limit, and the last hit is not lost', () => {
  const { play } = flight(); play(500, ship()); let hull = 1;
  const { events } = play(6000, () => { hull -= 0.009; return ship({ vehicle: { hull: Math.max(0.1, hull) } }); });
  assert.ok(events.length >= 5); events.forEach((e, i) => { if (i) assert.ok(e.at - events[i - 1].at >= HIT_GAP_MS); }); assert.ok(1000 / HIT_GAP_MS < 3);
});
test('the hit lamp alone gives a light hit, once, and none when the numbers said it', () => {
  const lamp = { lamps: { hit: 'minor_flashing' } }; const { play } = flight(); play(500, ship());
  const r = play(2000, ship({ vehicle: lamp })); assert.equal(r.events.length, 1); assert.ok(r.events[0].power <= 0.3);
  const two = flight(); two.play(500, ship()); two.play(50, ship({ vehicle: lamp })); assert.equal(two.play(2000, ship({ vehicle: { ...lamp, hull: 0.9 } })).events.length, 1);
  assert.deepEqual(flight().play(1000, ship({ vehicle: lamp })).kinds, [], 'lit when we came');
});

test('a missile lamp that goes out for a moment does not end the alarm', () => {
  const { play } = flight(); play(200, ship()); const m = (misl) => ship({ vehicle: { lamps: { misl } } });
  assert.equal(play(50, m('major_flashing')).look.missile, true); assert.equal(play(500, m('nominal')).look.missile, true); assert.equal(play(500, m('nominal')).look.missile, false);
  play(100, m('major_on')); assert.equal(play(3000, ship({ vehicle: { lamps: null } })).look.missile, false, 'a lamp no longer sent leaves no alarm');
});
test('the quieter ones', () => {
  const { play } = flight(); play(500, ship());
  assert.equal(play(300, ship({ vehicle: { boost: { engaged: true } } })).look.boost, true); assert.equal(play(600, ship()).look.boost, false);
  assert.equal(play(100, ship({ vehicle: { g: -9 } })).look.pull, 1); assert.equal(play(100, ship({ vehicle: { g: 3 } })).look.pull, 0);
  assert.equal(play(1000, ship({ vehicle: { lamps: { cool: 'minor_on' } } })).look.heat, 0.6); play(2000, ship());
  const air = { airDensity: 0.2, speed: 600, climb: -90 }; assert.equal(play(1000, ship({ vehicle: air })).look.heat, 1); assert.equal(play(2000, ship({ vehicle: { ...air, airDensity: 1 } })).look.heat, 0);
  play(500, ship({ vehicle: { climb: -6 } })); const down = play(1000, ship({ vehicle: { landed: true } })); assert.deepEqual(down.kinds, ['land']); assert.ok(down.events[0].power > 0.4);
  play(1000, ship()); assert.deepEqual(play(1000, ship({ mode: 'scanning' })).kinds, ['scan']);
  assert.deepEqual(play(50, ship({ vehicle: null, events: ['downed'] })).kinds, ['down']); assert.deepEqual(play(50, ship({ vehicle: null, events: ['dead'] })).kinds, [], 'told once'); assert.deepEqual(play(50, ship({ vehicle: null, events: ['respawn'] })).kinds, ['up']);
});
test('a reading with nothing in it does nothing', () => {
  const empty = createReader()({ game: { state: 'GAME_STATE_IN_GAME' }, vehicle: { state: {} } });
  for (const f of [null, undefined, {}, empty, { playing: true, vehicle: {} }]) { const r = flight().play(3000, f); assert.deepEqual(r.look, { ...QUIET }); assert.deepEqual(r.events, []); }
});
test('the scenario plays every large effect', () => {
  const read = createReader(); const rules = createRules(); const seen = new Set(); let missile = 0;
  for (let p = 1; p < 60; p += 0.05) { const r = rules.read(read(livingFrame(demoFrame(30, {}, 1), p)), p * 1000); for (const e of r.events) seen.add(e.kind); missile += r.look.missile; }
  for (const k of ['start', 'jump', 'arrive', 'hit', 'stop']) assert.ok(seen.has(k), k); assert.ok(missile > 100);
});

test('off leaves nothing, and each kind has its own switch', () => {
  const all = { look: { standby: true, charge: 1, travel: true, missile: true, worn: 2, boost: true, pull: 1, heat: 1 }, events: ['start', 'stop', 'jump', 'arrive', 'hit', 'land', 'scan', 'down', 'up'].map((kind) => ({ kind })) };
  for (const s of [null, { ...DEFAULTS, strength: 'off' }]) assert.deepEqual(allowed(all, s), { look: QUIET, events: [] });
  assert.deepEqual(allowed(all, DEFAULTS), all);
  assert.deepEqual(allowed(all, { strength: 'full', effects: Object.fromEntries(Object.keys(KINDS).map((k) => [k, false])) }), { look: { ...QUIET }, events: [] });
  const some = allowed(all, { strength: 'calm', effects: { ...DEFAULTS.effects, missile: false } }); assert.equal(some.look.missile, false); assert.equal(some.look.travel, true);
});
test('settings can be made out of anything', () => {
  for (const x of [undefined, null, 5, 'x', [], { strength: 'huge', effects: 3 }, { strength: {} , effects: { hit: 'no' } }]) assert.deepEqual(cleanLiving(x), DEFAULTS);
  assert.deepEqual(cleanLiving({ strength: 'calm', effects: { hit: false, other: true } }), { strength: 'calm', effects: { ...DEFAULTS.effects, hit: false } });
  for (const k of Object.keys(KINDS)) { const s = SHOWS[k]; assert.equal(s.at(-1).length, 1); s.forEach(([at], i) => assert.ok(!i || at > s[i - 1][0])); }
});

test('the server keeps the settings, sends them to every page, and plays only on this PC', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'starglass-')); const mock = await startMock(); let app = await startServer({ port: 0, dataDir }); t.after(async () => { await app.close(); mock.stop(); });
  const post = async (p, body) => { const r = await fetch(app.url + p, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify(body) }); return [r.status, await r.json()]; };
  const heard = []; const stop = new AbortController(); const stream = await fetch(`${app.url}/api/stream`, { signal: stop.signal });
  const listen = (async () => { let rest = ''; try { for await (const c of stream.body) { rest += Buffer.from(c).toString(); const parts = rest.split('\n\n'); rest = parts.pop(); for (const p of parts) if (p.startsWith('event: living')) heard.push(JSON.parse(p.split('data: ')[1])); } } catch { /* closed */ } })();
  assert.deepEqual((await post('/api/living', { strength: 'calm', effects: { scan: false } }))[1], { strength: 'calm', effects: { ...DEFAULTS.effects, scan: false } });
  assert.equal((await post('/api/living', { strength: 'loud' }))[0], 400); assert.equal((await post('/api/living', { effects: { hit: 1 } }))[0], 400); assert.equal((await post('/api/living/play', { kind: 'x' }))[0], 400);
  assert.equal((await post('/api/living/play', { kind: 'jump' }))[0], 200); await new Promise((r) => setTimeout(r, 200)); stop.abort(); await listen;
  assert.deepEqual(heard[0], DEFAULTS); assert.equal(heard[1].strength, 'calm'); assert.equal(heard[2].play.kind, 'jump');
  await post('/api/living', { strength: 'off' }); assert.equal((await post('/api/living/play', { kind: 'jump' }))[0], 400);
  await app.close(); app = await startServer({ port: 0, dataDir }); const again = await (await fetch(`${app.url}/api/living`)).json(); assert.equal(again.strength, 'off'); assert.equal(again.effects.scan, false); assert.equal(again.play, undefined);
  const { create } = await import('../src/living.js'); assert.equal(create({ dataDir: null, broadcast() {} }).remote, undefined, 'a paired device changes nothing');
});

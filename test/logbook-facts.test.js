import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Logbook, logbookApi } from '../src/logbook.js';
import { Stats, addStats, isStats, noStats } from '../src/logbook-stats.js';
import { fold } from '../src/logbook-session.js';
import { ALL_FACTS, FACTS, KINDS, PARTS, choose, cleanView, kindIdOf, listFacts, shows, usualEvent } from '../public/logbook-fields.js';
import { drawTimeline, kindOf } from '../public/logbook-timeline.js';
import { createReader, withoutWallet } from '../public/reading.js';
import { demoFrame } from '../src/mock.js';
import { openPage } from './lib/page.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'starglass-facts-'));
const T0 = 1_800_000_000_000; const U0 = 31_000_000_000_000; let seq = 0;
const SW = { shields: true, weapons: true, engines: true, mode: 'FLIGHT' };
/** A reading. me, vehicle and the rest are added to the usual ones. */
const at = ({ me = {}, vehicle = {}, craft = { kind: 'ship', className: 'A_Ship', name: 'Ship' }, ...rest } = {}) => ({
  seq: ++seq, state: 'playing', playing: true, craft, contract: null, events: [],
  me: { balance: null, mode: 'flight', place: 'Area18', on: 'seat', role: 'pilot', armistice: false, law: null, crime: 0, ...me },
  vehicle: vehicle && { landed: false, speed: 100, power: { plant: true, shields: true }, shields: { level: 1 }, lamps: { misl: 'nominal', hit: 'nominal' }, jump: { state: 'idle' }, ...vehicle }, ...rest,
});
/** Plays [seconds, reading] pairs, one reading a second. Returns the time after the last. */
const play = (log, t, ...all) => { for (const [s, r] of all) for (let i = 0; i < s; i++) { log.absorb({ ...at(r), seq: ++seq }, t); t += 1000; } return t; };
const lines = (log, what) => log.current.events.filter((e) => e.what === what).map((e) => e.text);
const say = (s, id) => ALL_FACTS.find((f) => f.id === id).say(s);
const ask = (log, route, params = '') => logbookApi(log)[`GET ${route}`]({}, new URL(`http://x${route}?${params}`));
const debug = (more) => ({ debug: { fps: 60, serverFps: 20, ping: 40, loss: 0, shard: 'pub-one', ...more } });

test('the shard, the clocks and the performance are kept, also in the file', () => {
  const dir = tmp(); let log = new Logbook(dir);
  play(log, T0, [5, { ...debug({ universe: U0 }), time: T0 }], [1, debug({ shard: 'flash' })], [5, { ...debug({ shard: null, shardId: 'id-77', fps: 30, universe: U0 + 60000 }), time: T0 + 60000 }]);
  assert.deepEqual(log.current.shards, ['pub-one', 'id-77'], 'one that flickers is not one'); assert.equal(log.current.events.find((e) => e.what === 'shard').u, U0, 'the universe clock is kept with a line');
  log.finish(); log = new Logbook(dir); const s = log.session(log.sessions[0].id);
  assert.deepEqual(s.shards, ['pub-one', 'id-77']); assert.equal(s.stats.first.universe, U0); assert.equal(s.stats.last.universe, U0 + 60000);
  assert.match(say(s, 'fps'), /^4\d$/); assert.equal(say(s, 'fps-low'), '30'); assert.equal(say(s, 'ping'), '40 ms');
  assert.equal(ask(log, '/api/logbook', 'q=pub-ONE').total, 1); assert.equal(ask(log, '/api/logbook', 'shard=id-77').total, 1); assert.equal(ask(log, '/api/logbook', 'shard=other').total, 0); assert.deepEqual(ask(log, '/api/logbook').choices.shards, ['id-77', 'pub-one']);
  // Going on within ten minutes does not tell the same shard again.
  play(log, s.endedAt + 60000, [5, debug({ shard: null, shardId: 'id-77' })]); assert.equal(lines(log, 'shard').length, 2);
});

test('a quantum travel is told once, with what the game said about it', () => {
  const log = new Logbook(); const go = (left, more) => ({ vehicle: { speed: 1e8, jump: { state: 'traveling', destination: 'Relay', distance: left, ...more } } });
  let t = play(log, T0, [3, {}], [1, go(4e9)], [1, go(2e9)], [1, { vehicle: null }], [1, go(0)], [10, { vehicle: { speed: 300 } }]);
  assert.deepEqual(lines(log, 'jump'), ['Quantum travel from Area18 to Relay: 4.00 Gm in 3 s']); assert.equal(say(log.current, 'jump-distance'), '4.00 Gm'); assert.equal(say(log.current, 'speed'), '1,080 km/h', 'the speed of a jump is kept apart');
  t = play(log, t, [1, go(4e9)], [1, go(3e9)], [10, {}]); assert.match(lines(log, 'jump')[1], /1\.00 Gm in 1 s\. It ended 3\.00 Gm before the destination$/);
  play(log, t, [2, { vehicle: { jump: { state: 'traveling', destination: null, distance: null } } }], [10, { vehicle: null }], [3, {}]);
  assert.equal(lines(log, 'jump')[2], 'Quantum travel from Area18', 'without an end that was seen there are no figures'); assert.equal(say(log.current, 'jumps'), '3');
});

test('landings, warnings and losses are changes that last, never what was there at the start', () => {
  const log = new Logbook(); const v = (vehicle) => ({ vehicle });
  let t = play(log, T0, [5, v({ landed: true, hull: 0.4 })], [1, v({ hull: 0.4 })], [5, v({ landed: true, hull: 0.4 })]); assert.deepEqual(lines(log, 'takeoff'), []); assert.deepEqual(lines(log, 'hull'), [], 'the ship was damaged before');
  t = play(log, t, [5, v({ hull: 0.4 })], [1, v({ hull: 0.2, lamps: { misl: 'major_flashing', hit: 'major_on' } })], [1, v({ hull: 0.2 })], [1, v({ hull: 0.26, lamps: { misl: 'major_flashing' } })], [1, v({ hull: 0.2 })]);
  assert.deepEqual(['takeoff', 'hull', 'missile', 'hit'].map((w) => lines(log, w)), [['Took off'], ['Hull fell below 25%'], ['Missile warning'], ['The ship is being hit']]);
  t = play(log, t, [5, v({ power: { plant: true, shields: false }, shields: { level: 0 } })], [3, v({ shields: { level: 0 } })], [3, v({ shields: { level: 0.5 } })]); assert.deepEqual(lines(log, 'shields'), [], 'switched off is not down'); assert.equal(say(log.current, 'shields'), '50%');
  t = play(log, t, [3, v({ shields: { level: 0 } })], [5, v({ shields: { level: 1 }, landed: true })]); assert.deepEqual(lines(log, 'shields'), ['Shields down']); assert.deepEqual(lines(log, 'landed'), ['Landed']); assert.equal(say(log.current, 'shields'), '0%');
  play(log, t, [3, { craft: null, vehicle: null, me: { on: 'foot', role: null } }], [5, {}]); assert.equal(lines(log, 'takeoff').length, 1, 'nobody saw it take off');
});

test('the law, seats, modes, objectives and vitals', () => {
  const log = new Logbook(); const job = (done, objective) => ({ contract: { id: 'x', title: 'Haul', giver: 'Covalex', objective, done, total: 2 } }); const vitals = (health, intoxication = 0) => ({ vitals: { health, intoxication, heartRate: 0 } });
  let t = play(log, T0, [5, { me: { law: 'UEE', armistice: true }, ...job(0, 'Pick up'), ...vitals(0) }], [5, { me: { law: 'UEE', crime: 2, role: 'gunner', mode: 'turret' }, ...job(1, 'Drop off'), ...vitals(1, 1) }]);
  t = play(log, t, [1, { me: { law: 'UEE', crime: 0 }, ...job(1, 'Drop off'), ...vitals(1, 1) }], [5, { me: { crime: 1, on: 'eva', role: null, mode: null }, ...job(2, 'Drop off'), ...vitals(0.2) }], [5, { me: { crime: 0 } }]);
  assert.deepEqual(lines(log, 'law'), ['In the jurisdiction of UEE', 'Left the jurisdiction of UEE']); assert.deepEqual(lines(log, 'zone'), ['In an armistice zone', 'Left the armistice zone']);
  assert.deepEqual(lines(log, 'crime'), ['CrimeStat rose to 2 in UEE', 'CrimeStat fell to 1', 'No CrimeStat here']); assert.deepEqual(lines(log, 'seat'), ['Took a gunner seat', 'Floating in zero-G', 'No longer floating in zero-G']); assert.deepEqual(lines(log, 'work'), ['Switched to turret mode', 'Switched to flight mode']);
  assert.deepEqual(lines(log, 'progress'), ['1 of 2 objectives done: Haul', 'All 2 objectives done: Haul']); assert.deepEqual(lines(log, 'task'), ['Objective: Pick up', 'Objective: Drop off']); assert.deepEqual(lines(log, 'closed'), ['No longer tracked: Haul']);
  assert.deepEqual(lines(log, 'body'), ['Mildly intoxicated', 'Your health fell below 25%', 'Sober again']); assert.equal(say(log.current, 'health'), '20%', 'a gauge that was never filled in is not 0'); assert.equal(say(log.current, 'heart'), null);
  assert.equal(say(log.current, 'givers'), 'Covalex'); assert.equal(say(log.current, 'objectives'), 'Haul (2 of 2)'); assert.equal(say(log.current, 'crime'), '2'); assert.match(say(log.current, 'seats'), /Pilot .*Gunner .*In zero-G/);
  assert.equal(ask(log, '/api/logbook', 'q=covalex+uee').total, 1);
});

test('what is used up is counted, and what is filled up is not taken off', () => {
  const log = new Logbook(); const f = (hydrogen, decoys = 10) => ({ vehicle: { hydrogen }, weapons: { decoys, noise: null } });
  play(log, T0, [2, f(0.9)], [2, f(0.8, 8)], [2, f(0.801, 8)], [2, f(1, 20)], [2, f(0.9, 19)], [2, f(0, 19)], [2, f(0.9, 19)]);
  assert.equal(say(log.current, 'hydrogen'), '20% of a tank'); assert.equal(say(log.current, 'decoys'), '3'); assert.equal(say(log.current, 'noise'), null);
});

test('a field the game leaves out shows nothing, and an older session has none of this', () => {
  const dir = tmp(); fs.mkdirSync(path.join(dir, 'logbook', 'sessions'), { recursive: true }); const id = '20260601-120000-abcdef';
  const old = [{ k: 'start', id, t: T0 }, { k: 'event', t: T0, text: 'Took control of Aurora', what: 'craft', name: 'Aurora' }, { k: 'event', t: T0, text: 'Died', what: 'dead' }, { k: 'time', t: T0 + 5, ms: 60000, craft: 'Aurora', contract: null, activity: 'flight' }, { k: 'of tomorrow', x: 1 }, { k: 'event', t: T0, text: 'Something new', what: 'tomorrow' }];
  fs.writeFileSync(path.join(dir, 'logbook', 'sessions', `${id}.jsonl`), old.map((r) => `${JSON.stringify(r)}\n`).join('')); const log = new Logbook(dir); const s = log.session(id);
  const known = ALL_FACTS.filter((f) => f.say({ ...s, sums: null }) != null).map((f) => f.id); assert.deepEqual(known, ['played', 'deaths', 'ended', 'ships', 'activities']);
  const bare = new Logbook(); for (let i = 0; i < 5; i++) bare.absorb({ seq: ++seq, state: 'playing', playing: true, me: {}, craft: null, vehicle: null, weapons: null, vitals: null, outside: null, contract: null, events: [], debug: null }, T0 + i * 1000);
  assert.deepEqual(bare.current.events, []); assert.deepEqual(bare.current.stats, noStats());
  assert.equal(usualEvent(s.events.at(-1)), true, 'a line of a newer version is never hidden');
});

test('numbers add up the same whichever way they are read, and odd ones are damage', () => {
  const all = noStats(); const stats = new Stats(all); stats.put('max', 'speed', 5); stats.put('max', 'speed', 3); stats.put('avg', 'fps', [1000, 60000]); stats.put('min', 'hull', 0.5); stats.put('first', 'universe', 7);
  const one = stats.take(); assert.equal(stats.take(), null); stats.put('avg', 'fps', [1000, 30000]); stats.put('max', 'speed', 4); stats.put('first', 'universe', 9); const two = stats.take(); assert.deepEqual(two, { avg: { fps: [1000, 30000] } }, 'only what is new');
  const back = noStats(); addStats(back, one); addStats(back, two); assert.deepEqual(back, all);
  for (const bad of [null, [], { max: { a: 'x' } }, { avg: { a: 5 } }, { sum: [] }]) assert.equal(isStats(bad), false); assert.throws(() => fold(fold(null, { k: 'start', id: 'x', t: T0 }), { k: 'stats', t: T0, v: { max: { a: null } } }));
});

test('a long session stays a small file', () => {
  const dir = tmp(); const log = new Logbook(dir); const read = createReader(); const t0 = T0; let last = 0;
  for (let s = 0; s < 4 * 3600; s++) { log.absorb(read(demoFrame(s % 180, SW, ++seq)), t0 + s * 1000); if (s - last >= 30) { log.save(); last = s; } }
  const { id } = log.current; log.finish(); const size = fs.statSync(path.join(dir, 'logbook', 'sessions', `${id}.jsonl`)).size;
  assert.ok(size < 500_000, `${size} bytes for four busy hours`); assert.equal(new Logbook(dir).damaged, 0);
});

test('the choice of what to see is kept, with odd parts left out', () => {
  const dir = tmp(); let log = new Logbook(dir); const save = logbookApi(log)['POST /api/logbook/view'];
  assert.equal(shows(log.view, 'session', 'shard'), true); assert.equal(shows(log.view, 'session', 'ping'), false);
  save({ list: { shard: true, 'bad id!': true, net: 'yes', __proto__: { x: true } }, session: [1], other: 5 }); log = new Logbook(dir); assert.deepEqual(ask(log, '/api/logbook').view, { list: { shard: true }, session: {}, timeline: {} });
  assert.deepEqual(cleanView(undefined), { list: {}, session: {}, timeline: {} }); assert.equal(shows({ list: {} }, 'list', 'constructor'), false);
  for (const part of Object.keys(PARTS)) {
    const ids = PARTS[part].groups.flatMap((g) => g.items.map((i) => i.id)); assert.equal(new Set(ids).size, ids.length, part); assert.ok(PARTS[part].usual.every((id) => ids.includes(id)), part);
    const all = choose(null, part, true); assert.ok(ids.every((id) => shows(all, part, id))); assert.deepEqual(choose(all, part, null), cleanView(null)); assert.equal(shows(choose(null, part, false, [ids[0]]), part, ids[0]), false);
  }
  log.clear(); assert.deepEqual(new Logbook(dir).view.list, { shard: true }, 'deleting the history leaves the choice');
});

test('everything that is saved can be chosen, and has a mark of its own', () => {
  const said = [...fs.readFileSync(new URL('../src/logbook-watch.js', import.meta.url), 'utf8').matchAll(/this\.#log\([^;]*?, '([a-z]+)'(?:, [^']*?)?\)/g)].map((m) => m[1]); assert.ok(said.length > 12);
  for (const what of [...said, 'landed', 'takeoff', 'closed']) { assert.ok(kindIdOf({ text: '', what }), what); assert.notEqual(kindOf('', null, what), 'other', what); }
  const headers = ALL_FACTS.map((f) => f.header); assert.equal(new Set(headers).size, headers.length); assert.ok(FACTS.every((g) => g.facts.length) && KINDS.length);
});

test('the timeline follows the choice, and says how much it leaves out', () => {
  openPage(); const node = document.createElement('div'); const s = { startedAt: T0, money: [], timeline: [{ t: T0, text: 'Arrived: Lorville', what: 'place', u: U0 }, { t: T0, text: 'Took off', what: 'takeoff', u: U0 }, { t: T0, text: 'Died' }] }; const more = (n) => { const p = document.createElement('p'); p.textContent = `${n} hidden`; return p; };
  drawTimeline(node, s, null, more); assert.deepEqual(node.querySelectorAll('.log-event').map((l) => l.dataset.kind), ['place', 'dead']); assert.match(node.textContent, /1 hidden$/); assert.doesNotMatch(node.textContent, /Universe/);
  drawTimeline(node, s, choose(null, 'timeline', true), more); assert.equal(node.querySelectorAll('.log-event').length, 3); assert.doesNotMatch(node.textContent, /hidden/); assert.match(node.textContent, /Universe clock \d/);
  drawTimeline(node, s, choose(null, 'timeline', false), more); assert.match(node.textContent, /Every line of this session is hidden\.3 hidden/);
});

test('the export has the new facts, and the Live page stays as calm as it was', () => {
  const log = new Logbook(); play(log, T0, [5, { ...debug({ shard: '=cmd', universe: U0 }), vehicle: { landed: true } }], [5, { vehicle: { speed: 250 } }]);
  assert.ok(log.current.events.some((e) => e.what === 'takeoff')); assert.ok(!log.live().events.some((e) => ['takeoff', 'shard', 'zone'].includes(e.what)));
  log.finish(); const [s] = JSON.parse(ask(log, '/api/logbook/export.json').body).sessions; assert.deepEqual(s.shards, ['=cmd']); assert.equal(s.facts['Top speed, km/h'], 900); assert.ok(s.timeline.some((e) => e.kind === 'takeoff')); assert.ok(s.timeline.some((e) => e.universeClock)); assert.ok(!('Average ping, ms' in s.facts) || s.facts['Average ping, ms'] === 40);
  const [head, row] = ask(log, '/api/logbook/sessions.csv').body.split('\r\n'); assert.match(head, /,Note,Income,/); assert.match(head, /,Shard,/); assert.ok(row.includes(",'=cmd,"));
  assert.equal(listFacts(log.sessions[0], choose(null, 'list', true)).some((f) => f.startsWith('Shard: ')), true);
});

test('the universe clock and the id of the shard never leave the server', () => {
  const f = demoFrame(30, SW, 1); Object.assign(f.game.debug, { universe_time_unix_ms: U0, shard_id: 'id-77' }); const r = createReader()(f);
  assert.equal(r.debug.universe, U0); assert.equal(r.debug.shardId, 'id-77'); for (const x of [r, withoutWallet(r)]) assert.ok(!/id-77|universe|shardId/.test(JSON.stringify(x)));
  delete f.game.debug.shard_id; f.game.debug.universe_time_unix_ms = 0; const none = createReader()(f).debug; assert.equal(none.universe, null); assert.equal(none.shardId, null);
});

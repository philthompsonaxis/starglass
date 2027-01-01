import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Logbook, logbookApi } from '../src/logbook.js';
import { cell } from '../src/logbook-api.js';
import { isId, TRASH_MS } from '../src/logbook-store.js';
import { createReader } from '../public/reading.js';
import { demoFrame, SCENARIOS } from '../src/mock.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'starglass-log-'));
const SW = { shields: true, weapons: true, engines: true };
const T0 = 1_800_000_000_000;
const HOUR = 3.6e6;
let seq = 0;
/** A reading with just what the logbook uses. */
const at = ({ balance = null, contract = null, craft = 'Cutlass Black', mode = 'flight', place = 'Area18', events = [], ...rest } = {}) => ({
  seq: ++seq, state: 'playing', playing: true, me: { balance, mode, place }, craft: craft && { kind: 'ship', className: null, name: craft }, contract, events, ...rest,
});
const job = (title, done = 0, total = 2, id = title) => ({ id, title, done, total });
/** Plays readings one second apart, and returns the time after the last. */
const play = (log, t, ...all) => { for (const r of all) { log.absorb(at(r), t); t += 1000; } return t; };
const file = (dir, id, sub = 'sessions') => path.join(dir, 'logbook', sub, `${id}.jsonl`);
/** Runs with console.error kept quiet, and returns what it said. */
const quietly = (run) => { const real = console.error; const said = []; console.error = (m) => said.push(String(m)); try { run(); } finally { console.error = real; } return said; };
const ask = (log, route, params = '') => logbookApi(log)[`GET ${route}`]({}, new URL(`http://x${route}?${params}`));
const tell = (log, route, body) => logbookApi(log)[`POST ${route}`](body);

/* ---- what the first logbook did ---- */

test('credits, vehicles and deaths are tracked, and survive a reload', () => {
  const dir = tmp(); const log = new Logbook(dir); const read = createReader();
  const frame = (p, n, uec, events) => { const f = demoFrame(p, SW, n, events); f.actor.state.uec_balance = uec; return read(f); };
  log.absorb(frame(5, 1, 0), T0);
  log.absorb(frame(30, 2, 1000), T0 + 1000);
  const dead = frame(31, 3, 1500, ['GAME_EVENT_TYPE_ACTOR_DEAD']);
  log.absorb(dead, T0 + 2000);
  log.absorb(dead, T0 + 2050); // same sequence: must not count twice
  log.absorb(frame(32, 4, 0), T0 + 60000); // gap is not play time; 0 is not a balance
  assert.deepEqual(log.totals(), { uecStart: 1000, uecEnd: 1500, playedMs: 2050, deaths: 1 });
  assert.equal(log.current.ships['Demo Courier'], 2050);
  log.finish(); assert.equal(log.totals(), null);

  const again = new Logbook(dir);
  assert.equal(again.sessions.length, 1);
  again.absorb(frame(33, 5, 1600), T0 + 120000);
  assert.equal(again.sessions.length, 0, 'a quick return resumes the session');
  assert.equal(again.totals().uecEnd - again.totals().uecStart, 600);
  again.finish();
  again.absorb(frame(34, 6, 1600), T0 + HOUR);
  assert.equal(again.sessions.length, 1, 'a later return starts a new one');
});

test('ground vehicles count, also when the game does not name them', () => {
  const log = new Logbook(); const read = (s) => createReader()(SCENARIOS[s](Object.assign(demoFrame(30, SW, ++seq), { sw: SW })));
  log.absorb(read('ground'), T0); log.absorb(read('ground'), T0 + 1000); log.absorb(read('unknown-seat'), T0 + 2000); log.absorb(read('passenger'), T0 + 3000);
  assert.deepEqual({ ...log.current.ships }, { 'Ursa Rover': 1000, 'Ground vehicle': 1000 });
  assert.equal(log.current.events.filter((e) => /controls?/.test(e.text)).at(-1).text, 'Left the controls of Ground vehicle');
});

test('the menu ends the session; loading and gaps are not play time', () => {
  const log = new Logbook();
  play(log, T0, {}, {});
  assert.deepEqual(log.absorb({ state: 'loading', playing: false, me: null }, T0 + 2000), []);
  log.absorb(at(), T0 + 9000); assert.equal(log.totals().playedMs, 1000);
  log.absorb(at(), T0 + 8000); assert.equal(log.totals().playedMs, 1000, 'a clock set back does not take time away');
  log.absorb({ state: 'menu' }, T0 + 9500);
  assert.equal(log.current, null); assert.equal(log.sessions.length, 1);
  assert.deepEqual(new Logbook().absorb(null), []);
});

test('nothing is dropped, and the place is noted again after everything is deleted', () => {
  const log = new Logbook();
  for (let i = 0; i < 600; i++) log.absorb(at({ events: ['dead'] }), T0 + i);
  assert.equal(log.totals().deaths, 600); assert.ok(log.current.events.length >= 600);
  log.finish();
  for (let i = 1; i <= 600; i++) { log.absorb(at(), T0 + i * HOUR); log.finish(); }
  assert.equal(log.sessions.length, 601);
  log.absorb(at(), T0 + 700 * HOUR); log.clear(); assert.equal(log.sessions.length, 0);
  log.absorb(at(), T0 + 700 * HOUR + 50);
  assert.deepEqual(log.current.places, ['Area18']);
});

test('a contract is noted once', () => {
  const log = new Logbook();
  play(log, T0, { contract: job('A') }, { contract: job('A', 1) }, {}, { contract: job('B') });
  assert.deepEqual(log.current.events.map((e) => e.text).filter((x) => x.startsWith('Tracking')), ['Tracking contract: A', 'Tracking contract: B']);
});

test('names from the game cannot break the totals', () => {
  const log = new Logbook();
  play(log, T0, { craft: 'constructor', place: '__proto__' }, { craft: 'constructor' }, { craft: '__proto__', balance: 5 }, { craft: '__proto__', balance: 9 });
  log.finish();
  assert.equal(log.sessions[0].ships.constructor, 1000); assert.ok(ask(log, '/api/logbook').totals.playedMs === 3000);
});

/* ---- files ---- */

test('a crash loses nothing that was written, and a torn last line is ignored', () => {
  const dir = tmp(); const log = new Logbook(dir);
  play(log, T0, { balance: 100 }, { place: 'Lorville', events: ['dead'] }); log.save();
  play(log, T0 + 2000, { place: 'Orison' }); // then the app is killed: no finish, no save
  const { id } = log.current;
  fs.appendFileSync(file(dir, id), '{"k":"event","t":18000');
  const again = new Logbook(dir); const s = again.session(id);
  assert.equal(again.damaged, 0); assert.equal(s.deaths, 1); assert.equal(s.playedMs, 1000); assert.equal(s.uecStart, 100);
  assert.equal(s.events.at(-1).text, 'Arrived: Orison');
  // Going on in the same file must not join the torn line.
  play(again, T0 + 5000, { place: 'New Babbage' }); again.finish();
  const third = new Logbook(dir);
  assert.equal(third.damaged, 0); assert.equal(third.sessions.length, 1); assert.deepEqual(third.sessions[0].places, ['Area18', 'Lorville', 'Orison', 'New Babbage']);
});

test('a damaged file is kept as it was, and the other sessions still open', () => {
  const dir = tmp(); const log = new Logbook(dir);
  for (const i of [0, 1, 2]) { play(log, T0 + i * HOUR, {}); log.finish(); }
  const bad = log.sessions[1].id; const text = fs.readFileSync(file(dir, bad), 'utf8').replace('"k":"event"', '"k":"ev');
  fs.writeFileSync(file(dir, bad), text);
  let again; const said = quietly(() => { again = new Logbook(dir); });
  assert.equal(said.length, 1); assert.equal(again.sessions.length, 2); assert.equal(again.damaged, 1);
  const kept = fs.readdirSync(path.join(dir, 'logbook', 'damaged'));
  assert.equal(kept.length, 1); assert.equal(fs.readFileSync(path.join(dir, 'logbook', 'damaged', kept[0]), 'utf8'), text);
  // Damage found only when a session is opened.
  const next = again.sessions[0].id; fs.writeFileSync(file(dir, next), 'x\ny\n');
  quietly(() => assert.throws(() => again.session(next), /could not be read/)); assert.equal(again.sessions.length, 1); assert.equal(again.damaged, 2);
});

test('the index is only a copy: missing, broken or out of date, nothing is lost', () => {
  const dir = tmp(); const log = new Logbook(dir); const index = path.join(dir, 'logbook', 'index.json');
  play(log, T0, {}); log.finish(); const { id } = log.sessions[0]; const right = JSON.stringify(log.sessions);
  fs.writeFileSync(index, '{bro'); assert.equal(JSON.stringify(new Logbook(dir).sessions), right);
  fs.unlinkSync(index); assert.equal(JSON.stringify(new Logbook(dir).sessions), right);
  fs.appendFileSync(file(dir, id), `${JSON.stringify({ k: 'note', t: T0, text: 'written after the index' })}\n`);
  assert.equal(new Logbook(dir).sessions[0].note, 'written after the index');
});

test('files only grow, and play time is written only when saving', () => {
  const dir = tmp(); const log = new Logbook(dir);
  let t = play(log, T0, {}); const { id } = log.current; const before = fs.readFileSync(file(dir, id), 'utf8');
  t = play(log, t, ...Array(100).fill({})); assert.equal(fs.readFileSync(file(dir, id), 'utf8'), before);
  log.save(); const after = fs.readFileSync(file(dir, id), 'utf8');
  assert.ok(after.startsWith(before)); assert.equal(after.split('\n').length, before.split('\n').length + 1, 'one line for all of it');
});

test('a logbook that cannot be saved does not stop the app, and is saved later', () => {
  const dir = tmp(); const log = new Logbook(dir); const block = path.join(dir, 'logbook');
  fs.writeFileSync(block, 'a file where the folder should be');
  const said = quietly(() => {
    assert.doesNotThrow(() => { play(log, T0, { balance: 5 }, { place: 'Orison' }); log.save(); log.finish(); });
    assert.throws(() => log.setNote(log.sessions[0].id, 'x'), /could not be saved/);
  });
  assert.ok(said.length >= 1 && said.length <= 3, 'it does not repeat itself for every line');
  assert.equal(log.sessions.length, 1); assert.equal(log.session(log.sessions[0].id).events.length, 3, 'it is still in memory');
  fs.unlinkSync(block); log.save();
  const again = new Logbook(dir); assert.equal(again.sessions.length, 1); assert.equal(again.sessions[0].playedMs, 1000); assert.equal(again.sessions[0].note, '');
});

/* ---- the first logbook ---- */

const OLD = [
  { startedAt: T0, endedAt: T0 + HOUR, playedMs: HOUR, uecStart: 100, uecEnd: 900, deaths: 2, ships: { Aurora: HOUR }, places: ['Lorville'], events: [{ t: T0, text: 'Spawned' }, { t: T0 + 5, text: 'Arrived: Lorville' }] },
  { startedAt: T0 + 2 * HOUR, endedAt: T0 + 3 * HOUR, playedMs: 5, uecStart: null, uecEnd: null, deaths: 0, ships: {}, places: [], events: [] },
  { startedAt: 1, endedAt: 1, events: [] }, { startedAt: 1, endedAt: 1, events: [] }, // the same twice is still two
];
test('the first logbook is brought over once, and its file is kept', () => {
  const dir = tmp(); const old = path.join(dir, 'logbook.json'); const text = JSON.stringify(OLD);
  fs.writeFileSync(old, text);
  let log = new Logbook(dir);
  assert.equal(log.sessions.length, 4); const s = log.sessions.find((x) => x.startedAt === T0);
  assert.equal(s.deaths, 2); assert.equal(s.uecEnd, 900); assert.equal(s.ships.Aurora, HOUR); assert.equal(log.session(s.id).events[1].text, 'Arrived: Lorville');
  assert.ok(!fs.existsSync(old)); const backup = fs.readdirSync(dir).find((n) => n.startsWith('logbook.json.imported')); assert.equal(fs.readFileSync(path.join(dir, backup), 'utf8'), text);
  assert.equal(new Logbook(dir).sessions.length, 4);
  // As if the app was stopped before the file was renamed, and after only some were copied. Notes and deletions stay.
  log.setNote(s.id, 'kept'); log.remove(log.sessions.at(-1).id); fs.unlinkSync(file(dir, log.sessions[0].id)); fs.writeFileSync(old, text);
  log = new Logbook(dir);
  assert.equal(log.sessions.length, 3); assert.equal(log.trashed().length, 1); assert.equal(log.session(s.id).note, 'kept'); assert.ok(!fs.existsSync(old));
  const { totals } = ask(log, '/api/logbook'); assert.equal(totals.imported, 3); assert.equal(totals.net, 800); assert.equal(totals.income, 0, 'the old file did not say what was earned');
});

test('a first logbook that cannot be read is kept, not overwritten', () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, 'logbook.json'), '{broken');
  quietly(() => assert.deepEqual(new Logbook(dir).sessions, []));
  const kept = fs.readdirSync(dir).find((f) => f.includes('unreadable')); assert.equal(fs.readFileSync(path.join(dir, kept), 'utf8'), '{broken');
});

/* ---- earnings ---- */

const money = (log) => log.current.money.map((m) => [m.amount, m.guess, m.contract]);

test('a rise near the end of a contract is likely a payout, a fall a purchase, anything else unknown', () => {
  const log = new Logbook();
  let t = play(log, T0, { balance: 1000 }, { balance: 900 }); // the first balance is not a change
  t = play(log, t + 5000, { balance: 950 }); // out of nowhere
  t = play(log, t + 5000, { balance: 950, contract: job('Haul', 1) }, { balance: 950, contract: job('Haul', 2) }, { balance: 5950, contract: job('Haul', 2) }); // finished, then paid
  t = play(log, t + 60000, { balance: 5950, contract: job('Hunt') }, { balance: 7950, contract: job('Hunt') }, {}, {}, {}, {}); // paid, then closed
  t = play(log, t, { contract: job('Scan') }, {}, { balance: 8950 }); // closed, then paid
  play(log, t + 60000, { balance: 9000 }); log.absorb({ ...at({ balance: 9000 }) }, t + 70000);
  assert.deepEqual(money(log), [[-100, 'purchase', null], [50, 'unknown', null], [5000, 'payout', 'Haul'], [2000, 'payout', 'Hunt'], [1000, 'payout', 'Scan'], [50, 'unknown', null]]);
});

test('steps of one change are joined, and it is told once', () => {
  const log = new Logbook(); const told = [];
  const go = (balance, ms) => told.push(...log.absorb(at({ balance, mode: 'salvage' }), T0 + ms).filter((e) => e.text.includes('aUEC')));
  go(1000, 0); go(1200, 1000); go(1700, 2000); go(2500, 2800); assert.equal(log.totals().uecEnd, 2500, 'the balance itself is never late');
  go(2500, 3100); go(2400, 3200); go(2600, 3300); go(2600, 9000);
  assert.deepEqual(log.current.money.map((m) => [m.id, m.t - T0, m.amount, m.balance]), [[1, 1000, 1500, 2500], [2, 3200, -100, 2400], [3, 3300, 200, 2600]]);
  assert.equal(told[0].text, 'Balance change: +1,500 aUEC'); assert.equal(told[1].text, 'Likely purchase: −100 aUEC');
  const { craft, activity, place } = log.current.money[0]; assert.deepEqual({ craft, activity, place }, { craft: 'Cutlass Black', activity: 'salvage', place: 'Area18' });
  go(2700, 10000); log.finish(); assert.equal(log.sessions[0].entries, 4, 'one still waiting is written at the end');
});

test('an unknown balance is not a change; one that moved while away is', () => {
  const dir = tmp(); let log = new Logbook(dir);
  const t = play(log, T0, {}, { balance: 500 }, {}, { balance: 500 }); log.finish(); assert.equal(log.sessions[0].entries, 0);
  log = new Logbook(dir); play(log, t + 60000, { balance: 800 }); log.finish(); assert.equal(log.sessions[0].entries, 1);
  play(log, t + HOUR, { balance: 9999 }); log.finish(); assert.equal(log.sessions[1].entries, 0, 'a new session starts from its own first balance');
});

test('a correction is kept apart from the guess, and can be taken back', () => {
  const dir = tmp(); let log = new Logbook(dir);
  const t = play(log, T0, { balance: 1000, contract: job('Haul') }, { balance: 3000, contract: job('Haul') }); const { id } = log.current;
  play(log, t + 3000, { balance: 3000, contract: job('Haul') });
  tell(log, '/api/logbook/correct', { id, entry: 1, label: 'sale', note: 'Sold boxes' });
  play(log, t + 4000, {}); // the contract closes, so the guess changes; the correction must not
  const check = (l) => { const m = l.session(id).money[0]; assert.deepEqual([m.guess, m.label, m.note], ['payout', 'sale', 'Sold boxes']); };
  check(log); log.finish(); check(log); log = new Logbook(dir); check(log);
  assert.equal(log.sessions[0].sums.unconfirmed.income, 0);
  tell(log, '/api/logbook/correct', { id, entry: 1, label: null }); assert.equal(new Logbook(dir).session(id).money[0].label, null);
  assert.equal(log.sessions[0].sums.unconfirmed.income, 1);
  assert.throws(() => tell(log, '/api/logbook/correct', { id, entry: 9, label: 'sale' }), /not in this session/);
  assert.throws(() => tell(log, '/api/logbook/correct', { id, entry: 1, label: 'gift' }), /Choose/);
});

test('totals keep income and spending apart, with rates per hour and what is not confirmed', () => {
  const log = new Logbook(); const c = { contract: job('Haul') };
  let t = play(log, T0, { balance: 10000, ...c });
  for (let i = 0; i < 900; i++) { log.absorb(at({ balance: 10000, ...c }), t); t += 2000; } // half an hour
  t = play(log, t, { balance: 15000 }); t = play(log, t + 3000, { balance: 14000, craft: null, mode: null }); t = play(log, t + 3000, { balance: 34000, craft: null, mode: null }); log.finish();
  const { id } = log.sessions[0]; log.correct(id, 3, { label: 'transfer' });
  const { totals } = ask(log, '/api/logbook');
  assert.deepEqual([totals.income, totals.spending, totals.transfers, totals.net], [5000, 1000, 20000, 24000]);
  assert.deepEqual(totals.unconfirmed, { income: 1, spending: 1 });
  const haul = totals.by.contract[0]; assert.equal(haul.name, 'Haul'); assert.equal(haul.income, 5000); assert.ok(Math.abs(haul.perHour - 10000) < 20); assert.equal(haul.unconfirmed.income, 1);
  assert.equal(totals.by.craft[0].name, 'Cutlass Black'); assert.equal(totals.by.activity[0].name, 'flight');
  assert.equal(totals.by.craft.find((r) => r.name === '').perHour, null, 'seconds are too short for a rate');
});

/* ---- routes ---- */

/** Three sessions on different days, in different vehicles. */
function filled(dir = null) {
  const log = new Logbook(dir); const start = new Date(2026, 5, 1, 12).getTime();
  play(log, start, { craft: 'Prospector', place: 'Lyria', balance: 100 }, { craft: 'Prospector', place: 'Lyria', balance: 300 }); log.finish();
  play(log, start + 24 * HOUR, { craft: 'Cutlass Black', place: 'Area18', contract: job('Bounty: Kel') }); log.finish();
  play(log, start + 48 * HOUR, { craft: 'Prospector', place: 'Area18' }); log.finish();
  return log;
}

test('sessions can be searched, filtered and paged', () => {
  const log = filled(); const n = (q) => ask(log, '/api/logbook', q).total;
  assert.equal(n(''), 3); assert.equal(n('ship=Prospector'), 2); assert.equal(n('ship=Prospector&place=Area18'), 1); assert.equal(n('contract=Bounty%3A+Kel'), 1);
  assert.equal(n('q=kel+cutlass'), 1); assert.equal(n('q=kel+prospector'), 0);
  assert.equal(n('from=2026-06-02'), 2); assert.equal(n('to=2026-06-02'), 2); assert.equal(n('from=2026-06-02&to=2026-06-02'), 1);
  assert.throws(() => n('from=yesterday'), /year-month-day/);
  tell(log, '/api/logbook/note', { id: log.sessions[2].id, note: ' Rich rocks ' }); assert.equal(n('q=ROCKS'), 1);
  const r = ask(log, '/api/logbook'); assert.deepEqual(r.choices.ships, ['Cutlass Black', 'Prospector']); assert.ok(r.sessions[0].startedAt > r.sessions[1].startedAt);
  for (let i = 0; i < 60; i++) { play(log, T0 + i * HOUR, {}); log.finish(); }
  const last = ask(log, '/api/logbook', 'page=2'); assert.equal(last.pages, 2); assert.equal(last.sessions.length, 13); assert.equal(last.totals.sessions, 63);
  assert.equal(ask(log, '/api/logbook', 'page=99').page, 2); assert.equal(ask(log, '/api/logbook', 'page=x').page, 1);
});

test('a session is deleted to the trash, can come back, and is gone after 30 days', () => {
  const dir = tmp(); const log = filled(dir); const { id } = log.sessions[1];
  tell(log, '/api/logbook/note', { id, note: 'mine' }); tell(log, '/api/logbook/delete', { id });
  assert.equal(new Logbook(dir).sessions.length, 2); assert.equal(ask(log, '/api/logbook/trash')[0].id, id); assert.throws(() => ask(log, '/api/logbook/session', `id=${id}`), /not in the logbook/);
  tell(log, '/api/logbook/restore', { id }); assert.equal(log.sessions[1].id, id); assert.equal(new Logbook(dir).session(id).note, 'mine');
  assert.throws(() => tell(log, '/api/logbook/restore', { id }), /no longer in the trash/);
  log.remove(id, T0); for (let week = 1; week <= 4; week++) assert.equal(new Logbook(dir, T0 + week * 168 * HOUR).trashed().length, 1);
  assert.equal(new Logbook(dir, T0 + TRASH_MS - 1).trashed().length, 1); assert.equal(new Logbook(dir, T0 + TRASH_MS + 1).trashed().length, 0);
});

test('the running session can be deleted, and play goes on in a new one', () => {
  const dir = tmp(); const log = new Logbook(dir); const t = play(log, T0, {}, {}); const { id } = log.current;
  tell(log, '/api/logbook/delete', { id }); assert.equal(log.current, null);
  play(log, t, {}); assert.notEqual(log.current.id, id); assert.deepEqual(log.current.places, ['Area18']);
  log.finish(); tell(log, '/api/logbook/restore', { id }); assert.equal(new Logbook(dir).sessions.length, 2);
});

test('deleting everything leaves no history behind, and touches nothing else', () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, 'logbook.json'), JSON.stringify(OLD)); fs.writeFileSync(path.join(dir, 'config.json'), '{}');
  const log = filled(dir); log.remove(log.sessions[0].id); play(log, T0 + 9 * HOUR, {});
  tell(log, '/api/logbook/clear', {});
  assert.deepEqual(fs.readdirSync(dir), ['config.json']); assert.equal(log.all().length, 0);
  play(log, T0 + 9 * HOUR + 50, {}); log.finish(); assert.equal(new Logbook(dir).sessions.length, 1);
});

test('no id can lead out of the folder', () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, 'config.json'), '{}'); const log = filled(dir);
  for (const id of ['../config', '..\\..\\config', '../../config.json', '', null, undefined, 5, {}, ['a'], '20260601-120000-abcdef/..', '20260601-120000-abcdef\n', '20260601-120000-ABCDEF', '__proto__']) {
    assert.ok(!isId(id));
    for (const r of ['note', 'correct', 'delete', 'restore']) assert.throws(() => tell(log, `/api/logbook/${r}`, { id, note: 'x', entry: 1, label: 'sale' }), /not a session/, `${r} ${id}`);
  }
  assert.throws(() => ask(log, '/api/logbook/session', 'id=..%2F..%2Fconfig'), /not a session/);
  assert.throws(() => ask(log, '/api/logbook/session', 'id=20260601-120000-abcdef'), /not in the logbook/);
  assert.ok(fs.existsSync(path.join(dir, 'config.json')));
  assert.throws(() => tell(log, '/api/logbook/note', { id: log.sessions[0].id, note: 'x'.repeat(5000) }), /4000/); assert.throws(() => tell(log, '/api/logbook/note', { id: log.sessions[0].id }), /4000/);
});

test('the export holds everything, and spreadsheets run none of it', () => {
  const log = filled(); const { id } = log.sessions[0]; tell(log, '/api/logbook/note', { id, note: '=HYPERLINK("http://x","hi")\nline two' }); log.correct(id, 1, { label: 'sale', note: '@SUM(1)' });
  const json = ask(log, '/api/logbook/export.json'); assert.match(json.name, /^star-glass-logbook-[\d-]+\.json$/);
  const data = JSON.parse(json.body); assert.equal(data.sessions.length, 3); assert.equal(data.sessions[0].money[0].correction, 'sale'); assert.equal(data.sessions[0].money[0].guess, 'unknown'); assert.equal(data.sessions[0].timeline.length, 2);
  const sessions = ask(log, '/api/logbook/sessions.csv').body; assert.ok(sessions.startsWith('\ufeffSession,')); assert.ok(sessions.includes(`"'=HYPERLINK(""http://x"",""hi"")\nline two"`));
  const rows = ask(log, '/api/logbook/money.csv').body; assert.match(rows, /,200,300,Sale,unknown,sale,/); assert.ok(rows.includes(",'@SUM(1)"));
  for (const bad of ['=1+1', '+1', '-1', '@A1', '\t=1', '\r=1', ' =1', '＝1', '\n=1']) assert.match(cell(bad), /^"?'/, JSON.stringify(bad));
  assert.equal(cell(-5), '-5'); assert.equal(cell(null), ''); assert.equal(cell('a,b'), '"a,b"'); assert.equal(cell('Area18'), 'Area18');
});

test('the Live page gets the end of the timeline, with money in it', () => {
  const log = new Logbook(); assert.equal(log.live(), null);
  play(log, T0, { balance: 100 }, { balance: 50 }, {}, {}, { place: 'Orison' });
  const live = log.live(2); assert.deepEqual(live.events.map((e) => e.text), ['Likely purchase: −50 aUEC', 'Arrived: Orison']); assert.equal(live.uecEnd, 50); assert.equal(live.money, undefined);
});

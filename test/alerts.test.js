// The alerts, their settings, the voice Windows makes, and which page speaks. No sound is played and PowerShell is not needed.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { setTimeout as wait } from 'node:timers/promises';
import { ALERTS, Alerts, GROUPS, LEVELS, cleanSettings, exampleValue, fill, isHeard, isOn, lineFor, linesAhead, unknownFills, worst } from '../public/alerts.js';
import { LIMITS, MOVABLE, level, useLimits, usualLimit } from '../public/limits.js';
import { whenText, doesText } from '../public/alerts-setup.js';
import { createReader } from '../public/reading.js';
import { demoFrame } from '../src/mock.js';
import { chooseSpeaker, create } from '../src/alerts.js';
import { createSpeech, pickVoice } from '../src/speech.js';
import { loudness, readWav, robot, writeWav } from '../src/robot.js';
import { startServer } from '../src/server.js';

const SW = { core: true, coupled: true, gsafe: true, esp: true, gravcomp: true, prox: true, engines: true, weapons: true, shields: true, lights: true, locks: true, mode: 'FLIGHT' };
const read = (t = 30, change = () => {}) => { const r = createReader()(demoFrame(t, SW, 1)); r.contract = { id: 'c', title: 'Escort', done: 2, total: 4, endsAt: r.time + 42 * 60000 }; change(r); return r; };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sg-alerts-'));
const ALL = cleanSettings({ on: true, amount: 'everything' });
/** Alerts that have followed a calm flight for a while, and a clock that goes on. */
function flight(settings = ALL) {
  const a = new Alerts(settings); let now = 1e6; const calm = (r) => { Object.assign(r.vehicle, { landed: false, speed: 100, climb: 0, groundHeight: 5000, g: 1 }); r.me.armistice = false; };
  const step = (change = () => {}, ms = 100) => { now += ms; const started = a.update(read(30, (r) => { calm(r); change(r); }), now); return { started: started.map((x) => x.id), said: a.lines.map((x) => x.text), ids: a.lines.map((x) => x.id) }; };
  /** The same reading for a while. Returns everything that was said. */
  const last = (change, ms = 5000) => { const said = []; for (let at = 0; at < ms; at += 100) said.push(...step(change).said); return said; };
  last(() => {}, 5000);
  return { a, step, last };
}

test('every alert is complete, and ids that players have recordings for stay', () => {
  assert.equal(new Set(ALERTS.map((a) => a.id)).size, ALERTS.length);
  for (const a of ALERTS) {
    assert.ok(a.label && a.say && a.when && GROUPS.includes(a.group) && LEVELS.includes(a.level) && [0, 1, 2].includes(a.from), a.id);
    assert.deepEqual(unknownFills(a.id, a.say), [], a.id); assert.ok(a.only || typeof a.test === 'function', a.id);
  }
  for (const id of Object.keys(MOVABLE)) assert.ok(ALERTS.some((a) => a.id === id), id);
});

test('a reading that says nothing never starts an alert', () => {
  const empty = (o) => (Array.isArray(o) ? [] : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, empty(v)])) : null);
  const f = flight(); for (const r of [createReader()({}), { ...empty(read()), playing: true }, { ...empty(read()), playing: true, vehicle: null, me: null, vitals: null, outside: null, contract: null, weapons: null }]) {
    const a = new Alerts(ALL); for (let i = 0; i < 80; i++) assert.deepEqual(a.update(r, 1e6 + i * 100), []);
    assert.deepEqual(f.a.update(r, 2e6), []);
  }
});

test('joining halfway is quiet, except for what is critical', () => {
  const bad = (r) => { Object.assign(r.vehicle, { landed: true, hydrogen: 0.1, quantumFuel: 0.1, hull: 0.3 }); r.me.armistice = true; r.me.crime = 2; r.contract.done = r.contract.total; r.weapons.decoys = 1; };
  const a = new Alerts(ALL); const heard = [];
  for (let i = 0; i < 100; i++) { a.update(read(30, bad), 1e6 + i * 100); heard.push(...a.lines.map((x) => x.id)); }
  assert.deepEqual(heard, ['hull']);
  assert.ok(a.active.has('hydrogen') && a.active.has('crime'), 'the screens do show them'); assert.ok(!a.active.has('landed') && !a.active.has('decoys'), 'what was already so did not just happen');
});

test('each new alert starts at the right moment and only once', () => {
  const said = (change, ms) => flight().last(change, ms);
  assert.deepEqual(said((r) => { r.vehicle.shields.level = 0; }), ['Shields down.'], 'and not also that they are low');
  assert.deepEqual(said((r) => { r.vehicle.lamps.pwr = 'major_flashing'; }), ['Power failing.']);
  assert.deepEqual(said((r) => { r.vehicle.lamps.pwr = 'major_flashing'; r.vehicle.power.plant = false; }), [], 'switched off is not failing');
  assert.deepEqual(said((r) => { r.vehicle.gear = 'deployed'; r.vehicle.speed = 200; }), ['Landing gear is still down.']);
  assert.deepEqual(said((r) => { r.vehicle.gear = 'deployed'; r.vehicle.speed = 200; }, 2000), [], 'a moment is allowed');
  assert.deepEqual(said((r) => { r.vehicle.climb = -100; r.vehicle.groundHeight = 400; }), ['Falling fast. Pull up.']);
  assert.deepEqual(said((r) => { r.vehicle.climb = -100; r.vehicle.groundHeight = 4000; }), []);
  assert.deepEqual(said((r) => { r.vehicle.landed = true; }), ['Landed.']);
  assert.deepEqual(said((r) => { r.weapons.decoys = 4; }), ['Decoys low, 4 left.']);
  assert.deepEqual(said((r) => { r.me.armistice = true; }), ['Entering an armistice zone.']);
  assert.deepEqual(said((r) => { r.contract.done = r.contract.total; }), ['Contract objectives complete.']);
  assert.deepEqual(said((r) => { r.contract.endsAt = r.time + 4.2 * 60000; }), ['Contract, 5 minutes left.']);
  assert.deepEqual(said((r) => { r.vehicle.jump = { state: 'aligning', spool: 1, calibration: 1 }; }), ['Quantum drive ready.']);
});

test('a jump is announced when ready, before the end and at the end, and not when it was cut short', () => {
  const f = flight(); const jump = (j) => (r) => { r.vehicle.jump = { state: 'idle', spool: 0, calibration: 0, eta: null, ...j }; };
  f.last(jump({})); assert.deepEqual(f.last(jump({ state: 'aligning', spool: 1, calibration: 1 })), ['Quantum drive ready.']);
  assert.deepEqual(f.last(jump({ state: 'traveling', spool: 1, calibration: 1, eta: 40 })), []);
  assert.deepEqual(f.last(jump({ state: 'traveling', spool: 1, calibration: 1, eta: 9.4 })), ['Arriving in 10 seconds.']);
  f.step(jump({ state: 'traveling', spool: 1, eta: 1 })); assert.deepEqual(f.last(jump({ state: 'cooldown' })), ['Quantum travel complete.']);
  f.last(jump({ state: 'traveling', spool: 1, eta: 200 })); assert.deepEqual(f.last(jump({})), []);
});

test('shields that come and go do not nag, and shields that start up are not low', () => {
  const f = flight(); const at = (v) => (r) => { r.vehicle.shields.level = v; };
  assert.deepEqual(f.step(at(0.2)).said, ['Warning, shields at 20 percent.']);
  for (let i = 0; i < 5; i++) { f.step(at(0.6)); const again = f.step(at(0.2)); assert.deepEqual(again.started, ['shields'], 'the screens follow at once'); assert.deepEqual(again.said, []); }
  f.step(at(0.6), 30_000); assert.equal(f.step(at(0.2)).said.length, 1, 'later it is news again');
  const g = flight(); g.last((r) => { r.vehicle.power.shields = false; r.vehicle.shields.level = 0; });
  assert.deepEqual(g.last(at(0.02)), []);
});

test('several at once: the most urgent two are said, and the missile first', () => {
  const f = flight(); const r = f.step((x) => { x.vehicle.lamps.misl = 'major_flashing'; x.vehicle.shields.level = 0.1; x.vehicle.hull = 0.2; x.vehicle.hydrogen = 0.05; });
  assert.deepEqual(r.ids, ['missile', 'hull']); assert.equal(worst(f.a.active).id, 'missile');
  assert.deepEqual(f.step((x) => { x.vehicle.lamps.misl = 'nominal'; x.vehicle.hull = 0.2; }).started, []); assert.ok(f.a.active.has('missile'), 'a flashing lamp goes out for a moment');
});

test('something that happened leaves the screens by itself, and another ship starts afresh', () => {
  const f = flight(); f.last((r) => { r.vehicle.landed = true; }, 3000); assert.ok(f.a.active.has('landed'));
  f.last((r) => { r.vehicle.landed = true; }, 6000); assert.ok(!f.a.active.has('landed'));
  f.last(() => {}); assert.deepEqual(f.last((r) => { r.vehicle.name = 'Another'; r.vehicle.landed = true; }), [], 'it stood there already');
});

test('the player chooses the amount, the screens, the sound, the text and the repeat', () => {
  assert.ok(ALERTS.filter((a) => isOn(cleanSettings({ amount: 'essential' }), a)).length < ALERTS.filter((a) => isOn(cleanSettings(), a)).length);
  const each = { hull: { text: '{ship}: hull {value}', repeat: 15, show: [2] }, landed: { on: false }, hydrogen: { sound: 'off' }, shields: { sound: 'say' } };
  const s = cleanSettings({ on: true, amount: 'everything', each }); const f = flight(s); const hurt = (r) => { r.vehicle.hull = 0.4; r.vehicle.hydrogen = 0.1; };
  assert.deepEqual(f.last(hurt, 31_000), Array(3).fill('Demo Courier: hull 40 percent'));
  const two = new Alerts(s, 2); const three = new Alerts(s, 3); two.update(read(30, hurt), 1); three.update(read(30, hurt), 1); assert.deepEqual([two.active.has('hull'), three.active.has('hull')], [true, false]);
  assert.equal(lineFor(s, 'shields', 0.2).clip, null, 'the voice, though there may be a recording'); assert.equal(lineFor(s, 'missile').clip, 'missile'); assert.ok(lineFor(s, 'missile').urgent);
  assert.deepEqual(f.last((r) => { r.vehicle.landed = true; }), []);
});

test('leaving out what the ship says keeps it on the screens, and an own choice wins', () => {
  const s = cleanSettings({ on: true, leaveOut: true }); const missile = ALERTS.find((a) => a.id === 'missile'); assert.equal(isHeard(s, missile), false);
  const f = flight(s); assert.deepEqual(f.step((r) => { r.vehicle.lamps.misl = 'major_on'; }).said, []); assert.ok(f.a.active.has('missile'));
  assert.equal(isHeard(cleanSettings({ leaveOut: true, each: { missile: { sound: 'clip' } } }), missile), true);
});

test('settings can be made from anything', () => {
  for (const raw of [undefined, null, 5, 'x', [], { each: 5, voice: 'x', speaker: 12, volume: 1e9, amount: 'constructor' }, { each: { missile: 7, constructor: {}, __proto__: { on: true } } }, { each: { hull: { show: ['x', 99], limit: 'NaN', repeat: 3, text: {} } } }]) {
    const s = cleanSettings(raw); assert.deepEqual([s.on, s.amount, s.volume, s.speaker, s.each], [null, 'normal', 80, 'pc', {}]); assert.deepEqual(cleanSettings(s), s);
  }
  const s = cleanSettings({ each: { hull: { limit: 1000, text: ` a\u0000\n b ${'x'.repeat(500)}` }, shields: { limit: usualLimit('shields'), text: 'Warning, shields at {value}.' } } });
  assert.equal(s.each.hull.limit, 90); assert.match(s.each.hull.text, /^a b x+$/); assert.equal(s.each.hull.text.length, 160); assert.ok(!s.each.shields, 'the same as usual is not a change');
});

test('a limit the player moves also moves the red on the gauges', (t) => {
  t.after(() => useLimits());
  const a = new Alerts(cleanSettings()); assert.equal(level('shields', 0.4), 'warn');
  const s = cleanSettings({ each: { shields: { limit: 60 }, 'high-g': { limit: 8 } } });
  assert.equal(a.use(s), true); assert.equal(a.use(s), false, 'nothing new to draw');
  assert.equal(level('shields', 0.4), 'crit'); assert.equal(level('shields', 0.65), 'warn'); assert.equal(level('hull', 0.55), 'warn'); assert.equal(MOVABLE['high-g'].get(), 8);
  assert.equal(a.update(read(30, (r) => { r.vehicle.shields.level = 0.5; }))[0].id, 'shields');
  a.use(cleanSettings()); assert.deepEqual(LIMITS.shields, { warn: 0.5, crit: 0.25 }); assert.equal(MOVABLE['high-g'].get(), 5);
});

test('fill-ins, and the lines that are made ahead of time', () => {
  assert.equal(fill('Hull at {value} .  {what}', { value: '5 percent' }), 'Hull at 5 percent.'); assert.equal(fill('{ship}, landed', {}), 'landed'); assert.equal(fill('{value} minutes left', { value: '1' }), '1 minute left'); assert.deepEqual(unknownFills('missile', '{value} {ship} {x}'), ['value', 'x']);
  const lines = linesAhead(cleanSettings({ on: true })); assert.equal(lines[0], 'Missile incoming.'); assert.ok(lines.length < 100);
  for (const a of ALERTS.filter((x) => isOn(cleanSettings(), x))) assert.ok(lines.includes(lineFor(cleanSettings(), a.id, exampleValue(a.id)).text), a.id);
  for (let v = 0; v < 0.25; v += 0.01) assert.ok(lines.includes(lineFor(cleanSettings(), 'shields', v).text), `shields at ${v}`);
  assert.ok(!linesAhead(cleanSettings({ each: { missile: { sound: 'off' } } })).includes('Missile incoming.'));
});

test('the page says in words when an alert starts and what it does', () => {
  const by = (id) => ALERTS.find((a) => a.id === id); const s = cleanSettings({ each: { hull: { show: [1, 3], sound: 'off' }, shields: { show: 'none' } } });
  assert.equal(whenText(by('shields'), { limit: 40 }), 'Shields drop below 40%'); assert.equal(whenText(by('decoys')), 'You have 5 decoys left or fewer'); assert.equal(whenText(by('missile')), 'A missile is coming at your ship');
  assert.equal(doesText(s, by('hull')), 'On screen 1, 3 only'); assert.equal(doesText(s, by('shields')), 'Voice only'); assert.equal(doesText(s, by('missile'), true), 'On screen and recording'); assert.equal(doesText(s, by('landed')), 'Off');
});

// ---- the voice
const tone = (seconds = 1, loud = 0.5) => writeWav({ rate: 22050, samples: Float32Array.from({ length: 22050 * (seconds + 0.6) }, (_, i) => (i < 6000 || i > 6000 + seconds * 22050 ? 0 : loud * Math.sin(i / 15) * (0.6 + 0.4 * Math.sin(i / 900)))) });
test('the robot sound keeps the length, the loudness and every peak whole', () => {
  for (const effect of ['off', 'light', 'strong']) for (const loud of [0.02, 0.5, 1]) {
    const { rate, samples } = readWav(robot(tone(1, loud), effect)); const top = samples.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
    assert.equal(rate, 22050); assert.ok(samples.length / rate > 0.9 && samples.length / rate < 1.2, `${effect}: ${samples.length / rate} s`); assert.ok(top < 0.9 && top > 0.15, `${effect}: ${top}`);
    const l = loudness(samples, rate); assert.ok(l > 0.08 && l < 0.16, `${effect}: ${l}`);
  }
  assert.ok(robot(writeWav({ rate: 22050, samples: new Float32Array(5000) }), 'light').length < 5000, 'silence stays silent');
  for (const b of [Buffer.alloc(0), Buffer.from('RIFF0000WAVEfmt '), Buffer.alloc(100)]) assert.throws(() => robot(b));
});

/** A helper that answers as the PowerShell one does. */
function helper({ voices = [{ name: 'David', gender: 'Male', lang: 'en-US' }, { name: 'Zira', gender: 'Female', lang: 'en-US' }], silent = false, dead = false } = {}) {
  const all = { started: 0, asked: [], killed: 0 };
  all.start = () => {
    all.started++; const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), kill() { all.killed++; } });
    const answer = (o) => child.stdout.write(`${Buffer.from(JSON.stringify(o)).toString('base64')}\r\n`);
    if (dead) setTimeout(() => child.emit('exit', 1), 5); else if (!silent) setTimeout(() => answer({ voices }), 5);
    child.stdin.on('data', (d) => { assert.match(String(d), /^[\x20-\x7e]+\n$/); const q = JSON.parse(d); all.asked.push(q); setTimeout(() => answer({ id: q.id, sound: tone(0.3).subarray(44).toString('base64') }), 5); });
    return child;
  };
  return all;
}
const LINE = { text: 'Hull \u2013 \u00e9\u0142 "; exit', voice: null, effect: 'light', rate: 'normal' };

test('a line is made once, in a female voice, and an urgent one goes first', async (t) => {
  const dir = path.join(tmp(), 'speech'); const h = helper(); const s = createSpeech(dir, { start: h.start }); t.after(() => s.close());
  const made = await Promise.all([s.say(LINE), s.say({ ...LINE, text: 'b' }), s.say({ ...LINE, text: 'c' }, true), s.say(LINE)]);
  assert.equal(h.started, 1); assert.deepEqual(h.asked.map((q) => q.text), [LINE.text, 'c', 'b']); assert.ok(h.asked.every((q) => q.voice === 'Zira')); assert.equal(made[0], made[3]);
  assert.match(made[0], /^[0-9a-f]{32}\.wav$/); assert.ok(readWav(fs.readFileSync(s.file(made[0])))); for (const n of ['../alerts.json', 'x.wav', `${made[0]}.tmp`, '']) assert.equal(s.file(n), null);
  const again = createSpeech(dir, { start: h.start }); assert.equal(await again.say(LINE), made[0]); assert.equal(h.started, 1, 'it was kept'); again.close();
  assert.equal(pickVoice([{ name: 'a', lang: 'nl-NL', gender: 'Female' }, { name: 'b', lang: 'en-GB', gender: 'Male' }], 'gone').name, 'b'); assert.equal(pickVoice([]), null);
});

test('without a working voice every line ends in nothing, quickly and once', async (t) => {
  for (const start of [() => { throw new Error('blocked'); }, helper({ dead: true }).start, helper({ voices: [] }).start]) {
    let tries = 0; const s = createSpeech(path.join(tmp(), 'x'), { start: () => { tries++; return start(); } }); t.after(() => s.close());
    assert.deepEqual(await Promise.all([s.say(LINE), s.say({ ...LINE, text: 'b' }), s.voices()]), [null, null, []]); assert.ok(s.problem); assert.ok(tries <= 3, `${tries} tries`);
  }
});

test('the folder with made lines stays small', async (t) => {
  const dir = tmp(); const h = helper(); const s = createSpeech(dir, { start: h.start, most: 60_000 }); t.after(() => s.close());
  for (let i = 0; i < 12; i++) await s.say({ ...LINE, text: String(i) }); await wait(20);
  const size = fs.readdirSync(dir).reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0); assert.ok(size > 0 && size <= 60_000, `${size}`);
});

// ---- the server
test('one page speaks: on this PC, or on the screen that was chosen while it can', () => {
  const p = (id, more) => ({ id, here: true, main: false, screen: null, sound: true, ...more }); const main = p('main', { main: true }); const two = p('two', { screen: 2 }); const tablet = p('tab', { here: false, screen: 3 });
  assert.equal(chooseSpeaker([], 'pc'), null); assert.equal(chooseSpeaker([tablet], 'pc'), null); assert.equal(chooseSpeaker([two, main, tablet], 'pc').id, 'main');
  assert.equal(chooseSpeaker([two, main], 'pc', 'two').id, 'two', 'no change without a reason'); assert.equal(chooseSpeaker([{ ...main, sound: false }, two], 'pc', 'main').id, 'two');
  assert.equal(chooseSpeaker([main, two, tablet], 3, 'main').id, 'tab'); assert.equal(chooseSpeaker([main, two, { ...tablet, sound: false }], 3, 'main').id, 'main'); assert.equal(chooseSpeaker([{ ...main, sound: false }], 'pc').id, 'main');
});

test('nothing is made while alerts are not spoken; after that the missile comes first', async (t) => {
  const h = helper(); const dir = tmp(); const speech = createSpeech(path.join(dir, 'speech'), { start: h.start }); const sent = []; const f = create({ dataDir: dir, broadcast: (n, d) => sent.push([n, structuredClone(d)]), latest: () => read() }, { speech }); t.after(() => f.close());
  f.api['POST /api/alerts']({ amount: 'essential' }); await wait(50); assert.equal(h.started, 0); assert.deepEqual(await f.api['POST /api/alerts/line']({ id: 'missile' }), { url: null });
  assert.equal(f.api['POST /api/alerts']({ on: true }).turnedOn, true); await wait(900);
  assert.equal(h.asked[0].text, 'Missile incoming.'); const { said } = sent.filter(([n]) => n === 'alerts').at(-1)[1]; const file = f.file(said['Missile incoming.']); assert.equal(file.type, 'audio/wav'); assert.ok(fs.existsSync(file.file));
  f.api['POST /api/alerts']({ each: { hull: { text: '{ship} hull {value}' } } }); f.api['POST /api/alerts']({ amount: 'normal' });
  assert.equal(f.events().alerts.settings.each.hull.text, '{ship} hull {value}', 'another amount keeps what the player changed');
  await f.api['POST /api/alerts/line']({ id: 'hull', value: 0.41, text: 'anything' }); assert.ok(h.asked.some((q) => q.text === 'Demo Courier hull 40 percent')); assert.ok(!h.asked.some((q) => q.text === 'anything'));
  assert.deepEqual(f.api['POST /api/alerts']({ reset: true }).settings.each, {}); assert.throws(() => f.api['POST /api/speaker']({ page: '../x' }));
});

test('settings survive a restart, travel in a file, and a device reaches only what it needs', async (t) => {
  const dataDir = tmp(); let app = await startServer({ port: 0, dataDir }); t.after(() => app.close());
  const post = async (p, b, raw = false) => { const r = await fetch(app.url + p, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: raw ? b : JSON.stringify(b) }); return { code: r.status, ...await r.json() }; };
  await post('/api/alerts', { amount: 'everything', each: { hull: { limit: 40 } } });
  const file = await (await fetch(`${app.url}/api/alerts/export`)).text(); await app.close(); app = await startServer({ port: 0, dataDir });
  const text = async () => { const c = new AbortController(); const r = await fetch(`${app.url}/api/stream`, { signal: c.signal }); let s = ''; for await (const b of r.body) { s += Buffer.from(b); if (s.includes('event: speaker')) break; } c.abort(); return s; };
  assert.match(await text(), /event: alerts\ndata: \{"settings":\{.*"hull":\{"limit":40\}/); await post('/api/alerts', { reset: true, amount: 'normal' });
  assert.equal((await post('/api/alerts/import', file, true)).settings.each.hull.limit, 40); assert.match((await post('/api/alerts/import', '{}', true)).error, /not a file/); assert.match((await post('/api/alerts/import', 'x', true)).error, /could not be read/);
  assert.equal((await fetch(`${app.url}/speech/..%2falerts.json`)).status, 404);
  const net = await post('/api/network', { on: true }); const far = (p, body, cookie) => new Promise((ok, no) => { const q = http.request({ host: '127.0.0.1', port: net.port, path: p, method: body ? 'POST' : 'GET', agent: false, headers: { 'X-Kneeboard': '1', ...(cookie && { cookie }) } }, (r) => { let s = ''; r.on('data', (c) => { s += c; }); r.on('end', () => ok({ code: r.statusCode, text: s, cookie: r.headers['set-cookie']?.[0].split(';')[0] })); }); q.on('error', no); q.end(body && JSON.stringify(body)); });
  const { cookie } = await far('/api/join', { code: net.adding.code }); assert.ok(cookie);
  assert.equal((await far('/api/alerts/line', { id: 'missile' }, cookie)).code, 200); assert.equal((await far('/api/alerts', { on: true }, cookie)).code, 403); assert.equal((await far('/api/alerts/preview', { id: 'missile', text: 'x' }, cookie)).code, 403); assert.equal((await far('/api/alerts/export', null, cookie)).code, 403);
  const me = { page: 'tabletpage1', screen: 3, sound: true, main: true }; assert.equal(JSON.parse((await far('/api/speaker', me, cookie)).text).page, null, 'not chosen');
  assert.equal((await post('/api/speaker', { page: 'mainpage01', main: true, sound: true })).page, 'mainpage01'); await post('/api/alerts', { speaker: 3 });
  const now = await post('/api/speaker', { page: 'mainpage01', main: true, sound: true }); assert.deepEqual([now.page, now.main, now.here], ['tabletpage1', false, false]);
  await post('/api/speaker', { page: 'tabletpage1', bye: true }); assert.equal((await post('/api/speaker', { page: 'mainpage01', sound: true })).page, 'tabletpage1', 'only its own device can sign it off');
  await far('/api/speaker', { page: 'tabletpage1', bye: true }, cookie); assert.equal((await post('/api/speaker', { page: 'mainpage01', sound: true })).page, 'mainpage01');
});

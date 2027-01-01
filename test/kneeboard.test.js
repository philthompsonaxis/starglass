import './lib/tidy.js';
import { stampOf } from './stamp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { TelemetryClient, checkPassphrase } from '../src/telemetry.js';
import { createReader } from '../public/reading.js';
import { startMock, demoFrame } from '../src/mock.js';
import { startServer } from '../src/server.js';
import { steadiness } from '../public/jobs.js';
import { isHome, addresses, cleanDevices, deviceName, readNetworks } from '../src/network.js';
import { dataFolder, moveData } from '../src/storage.js';
import { qr } from '../public/qr.js';
import { Alerts } from '../public/alerts.js';
import { THEMES, themeFor } from '../public/themes.js';
import { SCENES } from '../public/scenes.js';
import { PAGES } from '../public/pages.js';
import { VIEWS, SECTIONS, PRESETS, PILOT, DECK_CONTROLS, SCAN, SCREEN_KEYS, SALVAGE_GROUPS } from '../public/mfd.js';
import { WARNINGS } from '../public/compass.js';
import { SHIPS, outline, shipFor } from '../public/ships.js';
import { left } from '../public/status.js';
import { POWER, WEAPONS, QUANTUM, tripTracker } from '../public/panels.js';
import { LIMITS } from '../public/limits.js';
import { distance, clock, speed, altitude, isDangerous } from '../public/format.js';

const until = async (emitter, event, ok) => { for (;;) { const [v] = await once(emitter, event); if (ok(v)) return v; } };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'kneeboard-'));
const SW = { shields: true, weapons: true, engines: true };
const T0 = 1_800_000_000_000;
/** The reading for second t of the demo flight, with some parts replaced. */
const read = (t, { sw = SW, seq = 1, events, ...parts } = {}) => { const r = createReader()(demoFrame(t, sw, seq, events)); for (const [k, v] of Object.entries(parts)) r[k] = v && { ...r[k], ...v }; return r; };

test('streams frames, lists and triggers actions', async (t) => {
  const mock = await startMock({ start: 70 });
  const c = new TelemetryClient();
  t.after(() => { c.disconnect(); mock.stop(); });
  c.connect(mock.port, 'demo');
  const actions = until(c, 'actions', (a) => a.length);
  const f = await until(c, 'frame', () => true);
  assert.equal(f.vehicle.state.quantum_travel.state, 'QUANTUM_TRAVEL_STATE_TRAVELING');
  assert.equal(typeof f.actor.state.uec_balance, 'number');
  assert.equal(f.actor.state.tracked_contract.details.objectives_total, 4);
  assert.ok(!('altitude' in f.vehicle.state.flight.instruments), 'unset optional stays unset');
  await actions;
  assert.equal((await c.trigger('v_lights')).status, 'TRIGGER_GAME_ACTION_STATUS_OK');
  assert.equal((await c.trigger('v_lights')).status, 'TRIGGER_GAME_ACTION_STATUS_RATE_LIMITED');
  await until(c, 'frame', (x) => x.vehicle.state.lights_enabled === false);
  await assert.rejects(c.trigger('not_listed'));
  assert.deepEqual(mock.triggered, [{ name: 'v_lights', hold_ms: 0 }]);
});

test('a wrong passphrase stops without retrying', async (t) => {
  const mock = await startMock();
  const c = new TelemetryClient();
  t.after(() => { c.disconnect(); mock.stop(); });
  const states = [];
  c.on('status', (s) => states.push(s.state));
  c.connect(mock.port, 'wrong');
  await until(c, 'status', (s) => s.state === 'refused');
  await new Promise((r) => setTimeout(r, 1500));
  assert.deepEqual(states, ['connecting', 'refused']);
});

test('reconnects when the game restarts', async (t) => {
  let mock = await startMock();
  const c = new TelemetryClient();
  t.after(() => { c.disconnect(); mock.stop(); });
  c.connect(mock.port, 'demo');
  await until(c, 'status', (s) => s.state === 'connected');
  mock.stop();
  await until(c, 'status', (s) => s.state === 'retrying');
  mock = await startMock({ port: mock.port });
  await until(c, 'status', (s) => s.state === 'connected');
});

test('passphrase checks', () => {
  assert.equal(checkPassphrase('  abc '), 'abc');
  for (const bad of ['', 'é', 'a\nb', 'x'.repeat(129)]) assert.throws(() => checkPassphrase(bad));
});

test('contract details are kept between revisions', () => {
  const reader = createReader();
  const f = demoFrame(5, SW, 1);
  f.actor.state.tracked_contract = { revision: 1, details: { title: 'A' } };
  assert.equal(reader(f).contract.title, 'A');
  f.actor.state.tracked_contract = { revision: 1 };
  assert.equal(reader(f).contract.title, 'A');
  f.actor.state.tracked_contract = null;
  assert.equal(reader(f).contract, null);
});

test('alerts fire once and need a real recovery to re-arm', () => {
  const a = new Alerts();
  const f = (level) => { const r = read(30); r.vehicle.shields.level = level; return r; };
  assert.equal(a.update(f(0.9)).length, 0);
  assert.equal(a.update(f(0.2))[0].id, 'shields');
  assert.equal(a.update(f(0.27)).length, 0);
  assert.equal(a.update(f(0.2)).length, 0);
  a.update(f(0.6));
  assert.equal(a.update(f(0.2)).length, 1);
  assert.deepEqual(a.update(read(114)).map((x) => x.id).includes('missile'), true);
  assert.deepEqual(new Alerts().update(createReader()({})), []);
});

test('formatting', () => {
  assert.equal(distance(12.345e9), '12.35 Gm');
  assert.equal(clock(3725), '1:02:05');
  assert.equal(speed(100), '360');
  assert.deepEqual(altitude(3.4e38), ['–', '']);
  assert.equal(speed(null), '–');
  assert.ok(isDangerous('v_self_destruct') && !isDangerous('v_lights'));
});

test('every alert names its voice clip', () => {
  const start = (f) => new Alerts().update(f).map((x) => x.clip);
  const vitals = (bodyTemperature) => read(5, { vitals: { bodyTemperature } });
  assert.deepEqual(start(vitals(34)), ['temperature-low']);
  assert.deepEqual(start(vitals(40)), ['temperature-high']);
  assert.ok(start(read(114)).includes('missile'));
});

test('web server refuses foreign hosts and unmarked posts, and hides its files', async (t) => {
  const app = await startServer({ port: 0, dataDir: tmp() });
  t.after(() => app.close());
  const port = Number(new URL(app.url).port);
  const status = (opts) => new Promise((res, rej) => http.request({ host: '127.0.0.1', port, ...opts }, (r) => { r.resume(); res(r.statusCode); }).on('error', rej).end());
  assert.equal(await status({ path: '/' }), 200);
  assert.equal(await status({ path: '/screen/mining' }), 200);
  assert.equal(await status({ path: '/', headers: { host: 'evil.example' } }), 403);
  assert.equal(await status({ path: '/api/trigger', method: 'POST' }), 403);
  assert.equal(await status({ path: '/../data/config.json' }), 404);
  assert.equal(await status({ path: '/..%2fpackage.json' }), 404);
});

test('passphrase is saved only when asked', async (t) => {
  const mock = await startMock();
  const dataDir = tmp();
  const app = await startServer({ port: 0, dataDir });
  t.after(async () => { await app.close(); mock.stop(); });
  const connect = (remember) => fetch(`${app.url}/api/connect`, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify({ passphrase: 'demo', port: mock.port, remember }) }).then((r) => r.json());
  assert.equal((await connect(false)).remembered, false);
  assert.ok(!fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8').includes('demo'));
  assert.equal((await connect(true)).remembered, true);
});

test('what a screen shows is checked, told to open windows and survives a restart', async (t) => {
  const dataDir = tmp();
  const pick = async (app, screen, view) => (await fetch(`${app.url}/api/setup/cell`, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify({ screen, situation: 'foot', view }) })).json();
  let app = await startServer({ port: 0, dataDir });
  try {
    assert.equal((await pick(app, 3, 'pilot')).views.foot, 'pilot');
    assert.ok((await pick(app, '3; x', 'pilot')).error); assert.ok((await pick(app, 3, 'nothing')).error);
  } finally { await app.close(); }
  app = await startServer({ port: 0, dataDir });
  t.after(() => app.close());
  assert.equal((await (await fetch(`${app.url}/api/setup`)).json()).screens[3].views.foot, 'pilot');
  const reader = (await fetch(`${app.url}/api/stream`)).body.getReader(); let text = '';
  while (!text.includes('event: setup')) text += new TextDecoder().decode((await reader.read()).value);
  await reader.cancel();
});

test('the screens picked before v1 are carried over', async (t) => {
  const dataDir = tmp();
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ gamePort: 2942, passphrase: null, footScreen: 4, jobScreen: 3 }));
  const app = await startServer({ port: 0, dataDir }); t.after(() => app.close());
  const { screens } = await (await fetch(`${app.url}/api/setup`)).json();
  assert.equal(screens[4].views.foot, 'pilot'); assert.equal(screens[3].views.mining, 'mining'); assert.equal(screens[1].views.foot, null);
});

test('compass warnings open real views, and a mode change shows until it is done', () => {
  for (const [, , view] of WARNINGS) if (view) assert.ok(SECTIONS[view], view);
  const scm = PILOT.find((k) => k.label === 'SCM').state;
  const at = (mode, ready) => read(30, { vehicle: { master: { mode, ready } } });
  assert.deepEqual(scm(at('scm', false)), [true, 'Switching']);
  assert.deepEqual(scm(at('scm', true)), [true, '']);
  assert.deepEqual(scm(at('navigation', false)), [false, '']);
  assert.deepEqual(scm(read(51)), [false, ''], 'the demo is changing to NAV here');
  assert.equal(read(51).vehicle.master.ready, false);
});

test('ship outlines are picked by name and fit their space', () => {
  const pick = (className, name) => shipFor({ className, name })?.name;
  assert.equal(pick('RSI_Aurora_MR'), 'Aurora Mk I');
  assert.equal(pick('', 'RSI Aurora Mk II'), undefined, 'a different ship');
  for (const [c, n] of [['MRAI_Fury_LX', 'Fury'], ['KRIG_P52_Merlin', 'Merlin'], ['XNAA_Khartu_Al', 'Khartu-al'], ['ORIG_325a', '300 series'], ['ARGO_MOLE', 'MOLE']]) assert.equal(pick(c), n);
  assert.equal(pick('AEGS_Gladius'), undefined);
  assert.equal(shipFor(null), null);
  for (const [n, s] of Object.entries(SHIPS)) {
    const o = outline(s, 100, 100); assert.ok(o.solid.length && !/NaN|undefined/.test(o.solid.join('') + o.detail), n);
    for (const v of o.solid.join(' ').match(/-?[\d.]+/g)) assert.ok(Math.abs(v) <= 50.1, `${n} ${v}`);
  }
});

test('countermeasures left', () => {
  const f = read(30, { weapons: { decoys: 5, noise: null } });
  assert.deepEqual(left('decoys')(f), ['5', 'left', true]);
  assert.equal(left('noise')(f)[0], '–');
  assert.deepEqual(left('decoys')(read(30)), ['24', 'left', false]);
  const pods = demoFrame(30, SW, 1); pods.weapons.countermeasures.push({ type: 'COUNTERMEASURE_TYPE_DECOY', amount: 6 });
  assert.equal(left('decoys')(createReader()(pods))[0], '30', 'every pod counts');
});

test('a trip shows how far along it is only when its start was seen', () => {
  const at = (state, distance = null) => read(30, { vehicle: { jump: { state: state.toLowerCase(), distance } } });
  const a = tripTracker(); a(at('ALIGNING')); assert.equal(a(at('TRAVELING')), null); assert.equal(a(at('TRAVELING', 100)), 0); assert.equal(a(at('TRAVELING', 25)), 0.75);
  assert.equal(a(at('COOLDOWN')), null); assert.equal(a(at('TRAVELING', 40)), 0, 'the next trip starts again');
  const b = tripTracker(); assert.equal(b(at('TRAVELING', 50)), null); assert.equal(b(at('TRAVELING', 10)), null); assert.equal(b(null), null);
});

test('power, weapon and quantum readings cope with missing parts', () => {
  const value = (set, label, f) => set.find(([l]) => l === label)[1](f);
  for (const set of [POWER, WEAPONS, QUANTUM]) for (const [label, r] of set) assert.equal(r(createReader()({}))[0], '–', label);
  assert.deepEqual(value(POWER, 'Running', read(30, { sw: { ...SW, weapons: false } })), ['7 of 8', 'systems']);
  assert.deepEqual(value(POWER, 'Cooling', read(30, { vehicle: { lamps: { cool: 'major_flashing' } } })), ['Major', 'warning', true]);
  assert.deepEqual(value(WEAPONS, 'Ready', read(30, { weapons: { guns: [{ powered: true, ready: true }, { powered: false, ready: false }] } })), ['1 of 2', 'guns']);
});

test('ship makers pick their theme', () => {
  assert.equal(themeFor({ className: 'ORIG_325a' }), 'ORIG');
  assert.equal(themeFor({ className: 'odd', maker: 'Origin Jumpworks' }), 'ORIG');
  assert.equal(themeFor({ className: 'NEWCO_Ship', maker: 'Newco' }), 'DEFAULT');
  assert.equal(themeFor({ className: 'x', maker: 'Cargo Works' }), 'DEFAULT', 'Argo is not part of Cargo');
  const seen = new Set();
  for (const [code, t] of Object.entries(THEMES)) for (const m of t.makers) { assert.ok(!seen.has(m), m); seen.add(m); assert.equal(themeFor({ className: `${m}_Ship` }), code); }
  for (const [code, t] of Object.entries(THEMES)) if (t.match) assert.equal(themeFor({ className: '', maker: t.title }), code);
  assert.equal(themeFor(null), 'DEFAULT');
});

test('every theme is readable', () => {
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const [code, t] of Object.entries(THEMES)) {
    assert.ok(SCENES[t.scene], `${code} scene`);
    for (const [a, b, min] of [[t.ink, t.glass, 7], [t.dim, t.glass, 4.5], [t.onAccent, t.accent, 4.5], [t.accent, t.glass, 3], [t.line, t.glass, 3]]) assert.ok(ratio(a, b) >= min, `${code} ${a} on ${b}: ${ratio(a, b).toFixed(2)}`);
  }
});

test('risky keys ask first, and pages use known instruments', () => {
  for (const [name, p] of Object.entries(PAGES)) {
    for (const k of p.keys) if (isDangerous(k.action)) assert.ok(k.confirm, `${name}: ${k.action}`);
    const src = fs.readFileSync(new URL('../public/instruments.js', import.meta.url), 'utf8');
    for (const i of p.show) assert.match(src, new RegExp(`\\b${i}\\b`));
  }
});

test('cockpit displays are complete, and their risky keys ask first', () => {
  assert.deepEqual(Object.keys(PRESETS), Object.keys(PAGES));
  for (const v of Object.values(PRESETS).flat()) { const [name, tab] = v.split(':'); assert.ok(VIEWS[name], v); if (tab) assert.ok(VIEWS[name].tabs[tab], v); }
  for (const c of DECK_CONTROLS) if (isDangerous(c.action)) assert.ok(c.confirm, c.action);
  const f = read(100, { sw: { ...SW, coupled: true, cruise: false, gimbal: true } });
  const row = (tab, label) => VIEWS.config.tabs[tab].find((r) => r.label === label).state;
  assert.equal(row('Flight', 'Coupled mode')(f)[0], true);
  assert.equal(row('Flight', 'Cruise mode')(f)[0], false);
  assert.equal(row('Gunnery', 'Gimbals locked')(f)[0], true);
  assert.equal(row('Flight', 'Wind compensation')(f), null, 'a system the ship lacks');
  for (const rows of Object.values(VIEWS.config.tabs)) for (const r of rows) assert.doesNotThrow(() => r.state(createReader()({})), r.label);
});

test('home network: off at first, needs the code, and keeps private things on this PC', async (t) => {
  const dataDir = tmp();
  let app = await startServer({ port: 0, dataDir });
  t.after(() => app.close());
  const local = async (p, body) => (await fetch(app.url + p, body && { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify(body) })).json();
  assert.equal((await local('/api/network')).on, false);
  let n = await local('/api/network', { on: true });
  assert.ok(n.on && n.port && n.port !== Number(new URL(app.url).port));
  const far = (p, { cookie = '', method = 'GET', body, headers = {}, port = n.port } = {}) => new Promise((ok, no) => {
    const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: { cookie, ...(method === 'POST' ? { 'X-Kneeboard': '1' } : {}), ...headers } }, (res) => {
      let text = ''; const done = () => ok({ code: res.statusCode, text, cookie: res.headers['set-cookie']?.[0].split(';')[0], raw: res.headers['set-cookie']?.[0] });
      res.on('data', (c) => { text += c; if (p === '/api/stream') { r.destroy(); done(); } }); res.on('end', done); res.on('error', () => {});
    });
    r.on('error', no); r.end(body && JSON.stringify(body));
  });
  for (const p of ['/api/stream', '/api/network', '/api/logbook', '/api/voice', '/index.html', '/app.js', '/screen.js', '/api//network']) assert.equal((await far(p)).code, 401, p);
  assert.equal((await far('/api/trigger', { method: 'POST', body: { action: 'x' } })).code, 401);
  assert.match((await far('/')).text, /Connect this device/);
  assert.equal((await far('/join/WRONGONE')).code, 401);
  let { code } = n.adding;
  const joined = await far(`/join/${code}`, { headers: { 'user-agent': 'Mozilla/5.0 (iPhone)' } });
  assert.equal(joined.code, 303); assert.match(joined.raw, /HttpOnly; SameSite=Lax/);
  assert.equal((await far('/api/join', { method: 'POST', body: { code: `${code.slice(0, 4)}-${code.slice(4).toLowerCase()}` } })).code, 200);
  const { cookie } = joined;
  assert.match((await far('/', { cookie })).text, /Pick a screen/);
  const first = (await far('/api/stream', { cookie })).text;
  assert.match(first, /"remote":true/); assert.ok(!first.includes(code));
  for (const p of ['/api/network', '/api/logbook', '/api/logbook/export.json', '/api/setup', '/api/uploads']) assert.equal((await far(p, { cookie })).code, 403, p);
  for (const p of ['/api/connect', '/api/disconnect', '/api/forget', '/api/network', '/api/network/add', '/api/network/remove', '/api/setup/cell', '/api/setup/reset', '/api/setup/import', '/api/uploads/remove', '/api/uploads/picture', '/api/logbook/clear', '/api/logbook/delete']) assert.equal((await far(p, { cookie, method: 'POST', body: {} })).code, 403, p);
  assert.equal((await far('/api/trigger', { cookie, method: 'POST', body: { action: 'x' }, headers: { 'X-Kneeboard': '' } })).code, 403);
  assert.equal((await far('/', { cookie, headers: { host: `evil.example:${n.port}` } })).code, 403);
  // A device can send only the commands that are on the screens.
  assert.equal((await far('/api/trigger', { cookie, method: 'POST', body: { action: 'v_not_on_a_screen' } })).code, 403);
  assert.equal((await far('/api/trigger', { cookie, method: 'POST', body: { action: 'v_lights' } })).code, 400); // let through; no game here to press it in
  // Every device has its own key, saved only as a hash, and can be removed alone.
  n = await local('/api/network');
  assert.equal(n.devices.length, 2); assert.equal(n.devices[0].name, 'iPhone'); assert.ok(!JSON.stringify(n).includes(cookie.split('=')[1]));
  assert.ok(!fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8').includes(cookie.split('=')[1]));
  const again = (await far(`/join/${code}`)).cookie;
  assert.notEqual(again, cookie);
  await local('/api/network/remove', { id: n.devices[0].id });
  assert.equal((await far('/api/voice', { cookie })).code, 401);
  assert.equal((await far('/api/voice', { cookie: again })).code, 200);
  // The code stops when adding is done; joined devices carry on, also after a restart.
  assert.equal((await local('/api/network/add', { stop: true })).adding, null);
  assert.equal((await far(`/join/${code}`)).code, 401);
  await app.close();
  app = await startServer({ port: 0, dataDir });
  n = await local('/api/network');
  assert.ok(n.on); assert.equal(n.adding, null);
  assert.equal((await far('/api/voice', { cookie: again })).code, 200);
  code = (await local('/api/network/add', {})).adding.code;
  for (let i = 0; i < 10; i++) await far('/join/WRONGONE');
  assert.equal((await far(`/join/${code}`)).code, 429);
  assert.equal((await far('/api/voice', { cookie: again })).code, 200);
  await local('/api/network/remove', { id: 'all' });
  assert.equal((await far('/api/voice', { cookie: again })).code, 401);
  const { port } = n;
  assert.equal((await local('/api/network', { on: false })).on, false);
  await assert.rejects(far('/', { port }));
});

test('home addresses: internet callers are refused and virtual adapters come last', () => {
  for (const a of ['192.168.1.5', '10.0.0.2', '172.16.0.1', '::ffff:192.168.1.5', '127.0.0.1']) assert.ok(isHome(a), a);
  for (const a of ['8.8.8.8', '172.32.0.1', '192.169.1.1', '2001:db8::1', '', undefined]) assert.ok(!isHome(a), String(a));
  const i = (address, internal = false) => [{ family: 'IPv4', address, internal }];
  assert.deepEqual(addresses({ 'vEthernet (WSL)': i('172.20.0.1'), 'VirtualBox Host-Only Network': i('192.168.56.1'), Ethernet: i('192.168.1.33'), Lo: i('127.0.0.1', true), Odd: i('9.9.9.9') }).map((a) => a.address), ['192.168.1.33', '192.168.56.1', '172.20.0.1']);
});

test('QR codes have the right frame and refuse long links', () => {
  const g = qr('http://192.168.1.33:4271/join/ABCD2345');
  assert.equal(g.length, 29); assert.ok(g.every((r) => r.length === 29 && r.every((v) => typeof v === 'boolean')));
  assert.throws(() => qr('x'.repeat(54)));
});

test('holding still, drifting and moving', () => {
  assert.equal(steadiness(0.2)[0], 'Holding still'); assert.equal(steadiness(2)[0], 'Drifting'); assert.equal(steadiness(50)[0], 'Moving');
  assert.equal(steadiness(0, true)[0], 'Landed'); assert.equal(steadiness(undefined)[2], 0);
  for (const v of [0, 1, 5, 1e6]) { const [, , full] = steadiness(v); assert.ok(full >= 0 && full <= 1); }
});

test('scanning asks for a timed hold, and every salvage command is still offered', async (t) => {
  const mock = await startMock(); const app = await startServer({ port: 0, dataDir: tmp() });
  t.after(async () => { await app.close(); mock.stop(); });
  const send = async (p, body) => (await fetch(app.url + p, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify(body) })).json();
  await send('/api/connect', { passphrase: 'demo', port: mock.port });
  for (let i = 0; i < 40 && (await send('/api/trigger', { action: 'v_lights', stamp: await stampOf(app) })).status !== 'OK'; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal((await send('/api/trigger', { action: SCAN.action, holdMs: SCAN.hold, stamp: await stampOf(app) })).status, 'OK');
  assert.deepEqual(mock.triggered.at(-1), { name: 'v_scanning_trigger_scan', hold_ms: 4000 });
  const own = new Set([...SCREEN_KEYS.salvage, ...SALVAGE_GROUPS.flatMap(([, k]) => k)].map((k) => k.action));
  for (const k of VIEWS.salvage.keys) assert.ok(own.has(k.action), k.action);
});

test('devices from the earlier shared key stay joined', async (t) => {
  const dataDir = tmp(); const token = 'ab'.repeat(32);
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ gamePort: 2942, passphrase: null, network: { on: true, code: 'ABCDEFGH', token } }));
  const app = await startServer({ port: 0, dataDir }); t.after(() => app.close());
  const n = await (await fetch(`${app.url}/api/network`)).json();
  assert.equal(n.devices[0].name, 'Devices added earlier');
  assert.equal((await fetch(`http://127.0.0.1:${n.port}/api/voice`, { headers: { cookie: `starglass=${token}` } })).status, 200);
});

test('settings move once to the user folder and never replace newer ones', () => {
  const from = tmp(); const to = path.join(tmp(), 'Star Glass');
  fs.writeFileSync(path.join(from, 'config.json'), '{"a":1}'); fs.writeFileSync(path.join(from, 'logbook.json'), '[]');
  assert.equal(moveData(from, to), 2); assert.equal(fs.readFileSync(path.join(to, 'config.json'), 'utf8'), '{"a":1}'); assert.deepEqual(fs.readdirSync(from), []);
  fs.writeFileSync(path.join(from, 'config.json'), '{"old":1}');
  assert.equal(moveData(from, to), 0); assert.equal(fs.readFileSync(path.join(to, 'config.json'), 'utf8'), '{"a":1}'); assert.ok(fs.existsSync(path.join(from, 'config.json')));
  assert.match(dataFolder('/x', 'win32', { LOCALAPPDATA: 'C:/L' }), /Star Glass$/); assert.equal(dataFolder('/x', 'linux', {}), path.join('/x', 'data'));
});

test('device names, old devices and Windows network types', () => {
  assert.equal(deviceName('Linux; Android 14; Pixel Mobile'), 'Android phone'); assert.equal(deviceName(''), 'Device');
  const day = 86400000; const d = (seen) => ({ id: 'a'.repeat(12), hash: 'b'.repeat(64), name: 'x', added: 1, seen });
  assert.equal(cleanDevices([d(Date.now()), d(Date.now() - 91 * day), { id: 'bad' }, null]).length, 1); assert.deepEqual(cleanDevices('x'), []);
  assert.deepEqual(readNetworks('Wi-Fi=Public\r\nEthernet 2=Private\r\n\r\n'), { 'Wi-Fi': true, 'Ethernet 2': false });
});

test('a window whose shared feed falls silent finds another one', async (t) => {
  const { subscribe } = await import('../public/shared.js');
  const made = []; const got = []; const kept = {};
  const fake = {
    location: { pathname: '/screen/flight', search: '?screen=1' }, addEventListener() {}, removeEventListener() {},
    SharedWorker: class { constructor(_, { name }) { this.said = []; this.port = { postMessage: (m) => this.said.push(m) }; this.name = name; made.push(this); } },
  };
  for (const k of Object.keys(fake)) { kept[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: fake[k], configurable: true, writable: true }); }
  t.after(() => { for (const k of Object.keys(fake)) if (kept[k]) Object.defineProperty(globalThis, k, kept[k]); else delete globalThis[k]; });
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  const wallet = subscribe({ status: (s) => got.push(s) }); wallet(true);
  for (let i = 0; i < 10; i++) { t.mock.timers.tick(2000); made[0].port.onmessage({ data: ['alive'] }); }
  assert.equal(made.length, 1); // a quiet game is no reason to move
  t.mock.timers.tick(9000);
  assert.deepEqual(made.map((w) => w.name), ['kneeboard-feed', 'kneeboard-feed-2']);
  assert.equal(made[0].port.onmessage, null); assert.equal(made[0].said.at(-1), 'closing');
  assert.deepEqual(made[1].said, [{ screen: '1' }, { wallet: true }]); // it is told what the first one knew
  made[1].port.onmessage({ data: ['status', 'connected'] });
  assert.deepEqual(got, ['connected']);
});

for (const first of ['off', 'fail']) test(`buttons start working when the game's list was first "${first}"`, async (t) => {
  const mock = await startMock(); mock.actions = first;
  const c = new TelemetryClient({ actionsRetryMs: 50 }); t.after(() => { c.disconnect(); mock.stop(); });
  const lists = []; c.on('actions', (a) => lists.push(a.length));
  c.connect(mock.port, 'demo');
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(c.status.state, 'connected'); assert.equal(c.actions.length, 0);
  assert.ok(lists.length <= 1, 'an empty list is not announced again and again');
  await assert.rejects(c.trigger('v_lights'), /Game Telemetry Actions/);
  mock.actions = 'on';
  await new Promise((r) => setTimeout(r, 400));
  assert.ok(c.actions.length > 0, 'the list arrives without reconnecting');
  assert.match((await c.trigger('v_lights')).status, /_OK$/);
  mock.actions = 'fail'; c.refreshActions(); await new Promise((r) => setTimeout(r, 200));
  assert.ok(c.actions.length > 0, 'one failed look keeps the list that works');
});

import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../src/server.js';
import { createReader } from '../public/reading.js';
import { demoFrame, SCENARIOS } from '../src/mock.js';
import { ROUTES, pageOf } from '../public/routes.js';
import { pressOf, ARMED_MS, CALM_MS } from '../public/press.js';
import { gameState } from '../public/game-state.js';
import { ignoreHeldKeys } from '../public/shared.js';
import { unit, speedOf, titleOf, gapOf, factsOf, levelsOf, judge, moneyOf, emptyOf } from '../public/live-view.js';
import { stepsOf, devicesLine, firewallHelp } from '../public/connection-steps.js';
import { post, fire } from '../public/shared.js';
import { groupsOf } from '../public/page-controls.js';
import { namesIn } from '../public/setup.js';
import { showsNow, addressesOf } from '../public/page-devices.js';
import { screensOf, lockName, whereOpen } from '../public/open-screens.js';

const file = (name) => fs.readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8');
const SW = { shields: true, weapons: true, engines: true };
const reading = (t, scenario) => { const f = demoFrame(t, SW, 1); return createReader()(scenario ? SCENARIOS[scenario](Object.assign(f, { sw: SW })) : f); };
const nothing = createReader()({ game: { state: 'GAME_STATE_IN_GAME' }, actor: { state: {} }, vehicle: { state: {} }, weapons: {} });
const at = (state, more = {}) => ({ status: { state, message: '' }, quiet: false, reading: null, actions: [], ...more });

test('every page has an address, a link and a place, and an unknown address opens the first page', () => {
  const html = file('index.html');
  for (const name of Object.keys(ROUTES)) { assert.equal(pageOf(`#${name}`), name); assert.match(html, new RegExp(`href="#${name}"`)); assert.match(html, new RegExp(`data-page="${name}"`)); }
  for (const bad of ['', '#', '#nope', '#constructor', '#__proto__', undefined]) assert.equal(pageOf(bad), 'home');
});

test('a risky command needs a second press within three seconds, and one press sends once', async () => {
  const waiting = []; const wait = (fn, ms) => waiting.push({ fn, ms }); const stop = (id) => { waiting[id - 1].fn = () => {}; };
  const sent = []; const seen = []; let clock = 0;
  const press = pressOf('v_eject', async () => { sent.push(1); return 'Sent'; }, (step) => seen.push(step), { wait, stop, now: () => clock });
  await press(); assert.equal(sent.length, 0); assert.equal(waiting[0].ms, ARMED_MS);
  waiting[0].fn(); await press(); assert.equal(sent.length, 0, 'too late counts as a first press');
  clock += CALM_MS - 1; await press(); assert.equal(sent.length, 0, 'the second half of a double tap is not a second press');
  clock += 1; await Promise.all([press(), press()]); assert.equal(sent.length, 1, 'a third press while sending does nothing');
  waiting.at(-1).fn(); await press(); assert.equal(sent.length, 1);
  assert.deepEqual(seen, ['armed', 'ready', 'armed', 'busy', 'done', 'ready', 'armed']);
  const plain = pressOf('v_lights', async () => { sent.push(2); return 'Sent'; }, () => {}, { wait, stop }); await plain(); assert.equal(sent.at(-1), 2);
});

test('missing readings give a dash or nothing, never a number', () => {
  assert.equal(unit(null, ' m/s'), '–'); assert.equal(unit(0, ' m/s'), '0 m/s');
  assert.deepEqual(levelsOf(nothing), []); assert.deepEqual(factsOf(nothing), [], 'no claim about CrimeStat either');
  assert.deepEqual(moneyOf(null, null), { net: null, perHour: null, playedMs: null, balance: null });
  assert.equal(moneyOf({ uecStart: 5, uecEnd: null, playedMs: 1 }, null).net, null);
  assert.equal(moneyOf({ uecStart: 0, uecEnd: 100, playedMs: 60000 }, 1).perHour, null, 'too short for a rate');
  assert.equal(moneyOf({ uecStart: 0, uecEnd: 100, playedMs: 3.6e6 }, 1).perHour, 100);
  assert.deepEqual(judge('hull', 1), ['', '']); assert.deepEqual(judge('hull', 0.1), ['bad', 'Low']);
});

test('Live says what the game leaves out', () => {
  assert.equal(gapOf(reading(30)), ''); assert.equal(gapOf(reading(5)), ''); assert.equal(titleOf(reading(5)), 'On foot');
  assert.equal(titleOf(reading(30, 'ground')), 'Ursa Rover'); assert.match(gapOf(reading(30, 'ground')), /no speed, fuel, shields or hull for this ground vehicle/);
  assert.match(gapOf(reading(30, 'unknown-seat')), /this vehicle/); assert.match(gapOf(reading(30, 'passenger')), /this seat/); assert.equal(gapOf(reading(30, 'hover')), '');
  assert.deepEqual(levelsOf(reading(30, 'ground')).map(([n]) => n), ['Health', 'Oxygen', 'Food', 'Water']);
});

test('no numbers without a live game', () => {
  const r = reading(30);
  assert.equal(emptyOf(at('connected', { reading: r })), null);
  for (const s of ['idle', 'connecting', 'retrying', 'refused', 'stopped']) assert.ok(emptyOf(at(s, { reading: r })).title, s);
  assert.match(emptyOf(at('connected', { reading: r, quiet: true })).title, /quiet/);
  assert.match(emptyOf(at('connected', { reading: { state: 'loading', playing: false } })).title, /Loading/);
  assert.match(emptyOf(at('connected')).title, /^Connected to the game$/, 'no claim about menus before the game has said so'); assert.match(emptyOf(at('connected', { reading: { state: 'menu', playing: false } })).title, /menus/);
  assert.deepEqual(gameState(at('connected', { reading: r })), ['good', 'Live']); assert.equal(gameState(at('connected', { reading: r, quiet: true }))[0], 'warn'); assert.equal(gameState(at('stopped'))[0], 'bad');
});

test('the connection checklist opens only the next step', () => {
  const see = (s) => { const { next, done, steps } = stepsOf(s); assert.ok(steps.filter((x) => x.state === 'next').length <= 1); return [next, done]; };
  assert.deepEqual(see(at('idle')), ['key', 0]); assert.deepEqual(see(at('refused')), ['key', 0]); assert.ok(stepsOf(at('refused')).steps[0].bad);
  assert.deepEqual(see(at('retrying')), ['game', 1]); assert.deepEqual(see(at('stopped')), ['game', 1]);
  assert.deepEqual(see(at('connected')), ['buttons', 2]); assert.deepEqual(see(at('connected', { actions: [{}] })), ['play', 3]);
  assert.deepEqual(see(at('connected', { actions: [{}], reading: reading(30) })), [null, 4]);
  assert.deepEqual(see(at('connected', { actions: [{}], quiet: true })), ['game', 2]);
  const net = { on: true, addresses: [{ name: 'Wi-Fi', public: true }], devices: [{ live: true }] };
  assert.equal(devicesLine(net)[0], 'warn'); assert.match(devicesLine({ ...net, addresses: [] })[1], /1 of 1 connected/); assert.deepEqual(devicesLine({ ...net, on: false }), ['', 'Off']);
});

test('commands are grouped, searched by every word, and risky ones are never held', () => {
  const list = [['v_lights', 'v_ship'], ['v_self_destruct', 'v_ship'], ['v_invoke_ping', '']].map(([action_name, category]) => ({ action_name, category, holdable: true }));
  assert.deepEqual(groupsOf(list).map((g) => [g.label, g.items.length]), [['Lights and doors', 1], ['Scanning', 1], ['Emergency', 1]]);
  assert.deepEqual(groupsOf(list, 'SHIP destruct').flatMap((g) => g.items), [{ name: 'v_self_destruct', label: 'Self destruct', holdable: false, coded: true }]);
  assert.deepEqual(groupsOf(list, 'zzz'), []);
});

test('a screen is called open only when that is known', () => {
  const devices = [{ name: 'iPad', live: true, screens: [2, 4] }, { name: 'iPhone', live: false, screens: [1] }, { name: 'Old', live: true }];
  assert.equal(whereOpen(1, new Set(), devices), ''); assert.equal(whereOpen(2, new Set([2]), devices), 'Open on this PC and iPad'); assert.equal(whereOpen(4, new Set(), devices), 'Open on iPad'); assert.equal(whereOpen(3, new Set()), '');
  assert.deepEqual(screensOf([{ name: lockName(3) }, { name: 'other' }]), [3]); assert.deepEqual(screensOf(undefined), []);
  const setup = { screens: { 1: { views: { ship: 'overview', foot: null } } } }; const viewNames = { overview: 'Compass' };
  assert.equal(showsNow(1, { setup, situation: null, viewNames }), 'Flying a ship: Compass'); assert.equal(showsNow(1, { setup, situation: 'foot', viewNames }), 'On foot: keeps the view it has'); assert.equal(showsNow(1, { setup: null, viewNames }), '');
});

test('the code page loads only what a device may have before it has joined', async (t) => {
  const app = await startServer({ port: 0, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sg-pages-')) }); t.after(() => app.close());
  const net = await (await fetch(`${app.url}/api/network`, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: '{"on":true}' })).json();
  const get = (p) => new Promise((ok, no) => http.get({ host: '127.0.0.1', port: net.port, path: p, agent: false }, (res) => { let text = ''; res.on('data', (c) => { text += c; }); res.on('end', () => ok({ code: res.statusCode, text })); }).on('error', no));
  const page = await get('/'); assert.match(page.text, /Connect this device/);
  const files = [...page.text.matchAll(/(?:href|src)="([^"#]+)"/g)].map((m) => m[1]); assert.ok(files.length >= 5);
  for (const f of files) assert.equal((await get(f)).code, 200, f);
  assert.doesNotMatch(file('join.js'), /^import /m); assert.doesNotMatch(file('style.css'), /@import|url\(/);
});

test('style.css leaves shared parts alone', () => {
  const css = file('style.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [...css.matchAll(/(?:^|[}{])\s*([^{}@]+)\{/g)].flatMap((m) => m[1].split(',')).map((s) => s.trim()).filter((s) => s.startsWith('.') || /^(header|nav|form|dt|label|input)\b/.test(s));
  for (const s of selectors) assert.match(s, /^\.device\b/, s);
});

test('a spoken line always has a voice picked, so that none is read by an online one', () => {
  for (const name of fs.readdirSync(new URL('../public/', import.meta.url)).filter((n) => n.endsWith('.js'))) {
    const code = file(name); if (!code.includes('new SpeechSynthesisUtterance')) continue;
    assert.match(code, /localVoice\(speechSynthesis\.getVoices\(\)\)/, name); assert.match(code, /\.voice = voice/, name);
  }
});

test('a window opened while the game is quiet is not given the old reading', async () => {
  const windows = []; const feeds = []; const real = { now: Date.now, EventSource: globalThis.EventSource, self: globalThis.self }; let now = 1e6;
  Date.now = () => now; globalThis.self = {}; globalThis.EventSource = class { constructor() { this.on = {}; feeds.push(this); } addEventListener(n, fn) { this.on[n] = fn; } close() {} };
  const timer = globalThis.setInterval; globalThis.setInterval = () => 0;
  try {
    await import('../public/feed-worker.js');
    const connect = () => { const got = []; globalThis.self.onconnect({ ports: [{ postMessage: ([n]) => got.push(n) }] }); windows.push(got); return got; };
    connect(); feeds[0].on.status({ data: '{"state":"connected"}' }); feeds[0].on.frame({ data: '{}' });
    assert.deepEqual(connect(), ['status', 'frame']); now += 3500; assert.deepEqual(connect(), ['status']);
  } finally { Date.now = real.now; globalThis.EventSource = real.EventSource; globalThis.self = real.self; globalThis.setInterval = timer; }
});

test('no answer from Star Glass is said in plain words, and shorter on a button', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(post('/api/x'), /Star Glass did not answer/); assert.equal(await fire('v_lights'), 'No answer');
});

test('Compass has the title the screens give it in each kind of vehicle', () => {
  const viewNames = { overview: 'Compass', power: 'Power Management' };
  for (const s of ['foot', 'ship', 'mining', 'salvage', 'scanning']) assert.deepEqual(namesIn(s, viewNames), viewNames);
  assert.deepEqual(namesIn('ground', viewNames), { overview: 'Driving (Compass)', power: 'Power Management' }); assert.equal(namesIn('hover', viewNames).overview, 'Hover (Compass)');
  const setup = { screens: { 1: { views: { ground: 'overview' } } } };
  assert.equal(showsNow(1, { setup, situation: 'ground', viewNames }), 'Ground vehicle: Driving (Compass)');
});

test('the way through Windows Firewall fits how Star Glass was started', () => {
  assert.match(firewallHelp({ app: true, port: 4271 }), /icon beside the Windows clock.*Add a device.*Allow devices/);
  assert.match(firewallHelp({ app: false, port: 4271 }), /allow-devices\.bat and/); assert.match(firewallHelp({ app: false, port: 5001 }), /allow-devices\.bat 5001 and/, 'the port devices really use');
  assert.equal(firewallHelp({ port: 4271, windows: false }), '');
});

test('the demo never says Live', () => {
  const demo = { info: { demo: true }, reading: reading(30) };
  assert.match(gameState(at('connected', demo))[1], /Demo/); assert.match(gameState(at('connected', { ...demo, quiet: true }))[1], /No data/); assert.equal(gameState(at('connected', { ...demo, info: { demo: false } }))[1], 'Live');
  for (const page of ['index.html', 'devices.html']) assert.match(file(page), /class="[^"]*demo[^"]*"[^>]*>(<b>)?Demo\./, page);
});

test('speed has the same unit as on the touch screens', () => {
  assert.deepEqual(speedOf(245, 'ship'), ['245', 'm/s']);
  assert.deepEqual(speedOf(100, 'ground'), ['360', 'km/h']);
  assert.deepEqual(speedOf(100, 'hover'), ['360', 'km/h']);
  assert.deepEqual(speedOf(2e8, 'ship'), ['200.00', 'Mm/s']);
  assert.deepEqual(speedOf(null, 'ship'), ['–', '']);
});

test('holding Enter on a button is one press, never the second one', () => {
  let heard; ignoreHeldKeys({ addEventListener: (_, fn) => { heard = fn; } });
  const key = (o, onButton = true) => { let stopped = false; heard({ key: 'Enter', repeat: false, target: { closest: () => (onButton ? {} : null) }, preventDefault: () => { stopped = true; }, ...o }); return stopped; };
  assert.equal(key({ repeat: true }), true);
  assert.equal(key({}), false, 'the first press counts');
  assert.equal(key({ repeat: true }, false), false, 'typing is left alone');
});

test('the web address for devices is shown only while they are let in', () => {
  const net = { on: true, port: 4271, pcName: 'GAMEPC', addresses: [{ address: '192.168.1.20', name: 'Ethernet' }, { address: '10.0.0.4', name: 'Wi-Fi' }] };
  assert.deepEqual(addressesOf(net), ['http://192.168.1.20:4271', 'http://GAMEPC:4271']);
  assert.deepEqual(addressesOf({ ...net, pcName: null }), ['http://192.168.1.20:4271']);
  for (const none of [null, { ...net, on: false }, { ...net, addresses: [] }, { ...net, error: 'In use' }]) assert.deepEqual(addressesOf(none), []);
});

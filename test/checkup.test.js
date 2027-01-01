// "Something's wrong": what it says in each case, and that the report holds nothing private.
import './lib/tidy.js';
import { stampOf } from './stamp.js';
import { createLog } from '../src/logs.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../src/server.js';
import { startMock, DEMO_PASSPHRASE } from '../src/mock.js';
import { create, within } from '../src/checkup.js';
import { judge } from '../src/checkup-judge.js';
import { browserName, clean, fieldsOf } from '../src/checkup-report.js';
import { summary } from '../public/checkup-panel.js';
import { pageOf } from '../public/routes.js';

/** The owner may be playing: these servers must not ask the real game or a copy that is in use. */
const alone = { starGlassOn: () => false, portAnswers: () => false, programs: () => new Set() };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'starglass-'));
const net = (over = {}) => ({ on: false, error: '', port: 4271, addresses: [{ name: 'Wi-Fi', address: '192.168.1.5' }], devices: [], here: [], pcName: 'pc.local', adding: null, ...over });
const flying = { state: 'playing', playing: true, menuOpen: false, me: { on: 'seat' }, craft: { from: 'game' }, vehicle: { speed: 1 } };
const fine = { demo: false, app: true, state: 'connected', connected: true, problem: null, remembered: true, gamePort: 2942, portOpen: true, gameRuns: true, otherCopy: false, reading: flying,
  commands: 120, commandsFailed: false, missing: [], presses: [], network: net(), networks: null, firewall: null, waiting: 0, folder: { path: 'C:\\x', free: 1e12, writable: true, saveFailed: false } };
const off = { ...fine, state: 'retrying', connected: false, problem: 'UNAVAILABLE', portOpen: false, reading: null, commands: 0 };
/** The first thing it says is wrong or may be, as 'state id', and all of its words. */
const first = (facts) => { const c = judge(facts)[0]; return [`${c.state} ${c.id}`, `${c.title} ${c.text} ${c.steps.join(' ')}`]; };
const is = (facts, id, words) => { const [got, said] = first(facts); assert.equal(got, id, said); assert.match(said, words); };

test('all is well: nothing is called wrong', () => {
  const checks = judge(fine);
  assert.ok(checks.every((c) => c.state === 'good'), JSON.stringify(checks.filter((c) => c.state !== 'good')));
  assert.match(summary(checks), /Nothing wrong/); assert.equal(summary([{ state: 'bad' }]), '1 thing is wrong.');
});

test('readings work and every button is dead: the option for buttons comes first', () => {
  is({ ...fine, commands: 0, presses: [{ at: 1, action: 'v_lights', result: 'NO_COMMANDS' }] }, 'bad commands', /no commands at all.*Game Telemetry Actions to Yes.*Game Telemetry alone is not enough/s);
  assert.equal(judge({ ...fine, commands: 0, presses: [{ at: 1, action: 'v_lights', result: 'NO_COMMANDS' }] }).filter((c) => ['bad', 'warn'].includes(c.state)).length, 1, 'the presses say nothing more');
  is({ ...fine, commands: 0, reading: { ...flying, state: 'loading', playing: false } }, 'warn commands', /while it is loading/);
});

test('one command that is not offered is another matter than none at all', () => {
  is({ ...fine, missing: ['v_lights', 'v_eject'] }, 'note missing', /2 buttons.*Lights, Eject/);
  is({ ...fine, missing: ['v_lights'], presses: [{ at: 1, action: 'v_lights', result: 'NOT_OFFERED' }] }, 'warn presses', /Lights: the game does not offer that command/);
});

test('not connected: the likeliest cause comes first', () => {
  is({ ...off, gameRuns: false }, 'bad game', /not running/);
  is(off, 'bad telemetry', /Game Telemetry to Yes.*2942/s);
  is({ ...off, gameRuns: null }, 'bad telemetry', /does not answer/);
  is({ ...off, state: 'idle', remembered: false }, 'bad passphrase', /no passphrase yet/);
  is({ ...off, state: 'idle', portOpen: true }, 'bad paused', /press Connect/);
  is({ ...off, state: 'refused', portOpen: true, problem: 'UNAUTHENTICATED' }, 'bad passphrase', /refused.*not your RSI password/s);
  is({ ...off, portOpen: true, problem: 'RESOURCE_EXHAUSTED' }, 'bad blocked', /Wait a minute/);
  is({ ...off, portOpen: true, problem: 'UNIMPLEMENTED' }, 'bad version', /newest version/);
  is({ ...off, state: 'connecting', portOpen: true, problem: null }, 'warn silent', /no readings yet/);
  is({ ...fine, reading: null }, 'bad readings', /sends no readings/);
});

test('where the player is explains empty readings', () => {
  const at = (r) => ({ ...fine, reading: { ...flying, ...r } });
  is(at({ playing: false, state: 'menu' }), 'note place', /main menu/);
  is(at({ vehicle: null, craft: { from: 'seat' } }), 'note place', /nothing about this vehicle/);
  is(at({ vehicle: null, craft: null }), 'note place', /passenger/);
  is(at({ vehicle: null, craft: null, me: { on: 'foot' } }), 'note place', /not in a seat/);
  is(at({ menuOpen: true }), 'note place', /menu of the game is open/);
});

test('each refused press says why, and old trouble that is over is not called wrong', () => {
  const p = (...results) => ({ ...fine, presses: results.map((result, at) => ({ at, action: 'v_lights', result })) });
  is(p('OK', 'MAP_INACTIVE'), 'warn presses', /refused 1 of your last 2.*Lights: it cannot be used at that moment/s);
  is(p('MAP_INACTIVE', 'OK'), 'note presses', /refused 1/);
  is(p('SOMETHING_NEW'), 'warn presses', /does not know/);
  assert.ok(judge(p('NO_COMMANDS', 'NO_COMMANDS')).every((c) => c.state === 'good'));
});

test('devices, the folder and another copy', () => {
  const d = { name: 'iPad', live: false }; const n = (over, rest = {}) => ({ ...fine, network: net({ on: true, devices: [d], ...over }), firewall: { port: 4271, blocked: [] }, networks: {}, ...rest });
  is(n({ on: false }), 'note devices', /is off/);
  is(n({ on: false, error: 'Port 4271 is already in use by another program.' }), 'bad devices', /port is taken/);
  is(n({ addresses: [] }), 'bad devices', /not on a home network/);
  is(n({}, { networks: { 'Wi-Fi': true } }), 'bad devices', /public.*Private network/s);
  is(n({}, { firewall: { port: 4271, blocked: ['x'] } }), 'bad devices', /Firewall blocks.*Add a device/s);
  is(n({}, { firewall: { port: 0, blocked: [] } }), 'warn devices', /no rule/);
  is(n({}), 'note devices', /same home network/);
  assert.equal(judge(n({ devices: [{ ...d, live: true }] }))[0].state, 'good');
  const f = (over) => ({ ...fine, folder: { ...fine.folder, ...over } });
  is(f({ writable: false }), 'bad folder', /may not write/); is(f({ free: 1000 }), 'bad space', /almost full/); is(f({ saveFailed: true }), 'warn folder', /earlier/);
  is({ ...fine, otherCopy: true }, 'warn copy', /Another copy/); is({ ...fine, waiting: 2 }, 'note monitor', /2 screens did not open/);
});

test('nothing it says offers a test press', () => {
  const source = ['checkup.js', 'checkup-judge.js'].map((f) => fs.readFileSync(fileURLToPath(new URL(`../src/${f}`, import.meta.url)), 'utf8')).join('') + fs.readFileSync(fileURLToPath(new URL('../public/checkup-panel.js', import.meta.url)), 'utf8');
  assert.doesNotMatch(source, /client\.trigger|api\/trigger|\bfire\(/);
});

test('small parts', async () => {
  assert.equal(pageOf('#checkup'), 'connection'); assert.equal(pageOf('#nothing'), 'home');
  assert.equal(browserName('Mozilla/5.0 Chrome/140.0.0.0 Safari/537.36 Edg/141.0.0.0'), 'Edge 141'); assert.equal(browserName('<script>'), 'not known');
  assert.deepEqual(fieldsOf({ a: 1, b: null, c: { d: false, e: null, f: [{ name: 'x' }], g: [] } }), { there: ['a', 'c.d', 'c.f'], not: ['b', 'c.e', 'c.g'] });
  const awake = setInterval(() => {}, 1000);
  assert.equal(await within(20, () => new Promise(() => {}), 'late'), 'late'); assert.equal(await within(1000, () => { throw new Error('x'); }), null);
  clearInterval(awake);
});

// ---- private data ---------------------------------------------------------------------------------------
// Values that are nowhere else in the app, so that finding one proves a leak. Two are made of words that errors use too.
const PLANTED = {
  pass: 'zebra-QX7!kumquat', passOfWords: 'could not open', player: 'Quillfeather_77', contract: 'Haul for Wobblethorpe', giver: 'Snizzlecorp', objective: 'Meet Grubnash', contractId: 'kzid-998877',
  place: 'Port Fizzwick', placeId: 'loc_fizzwick', law: 'Yurtzone', shard: 'pub_euw1b_1234567_890', jump: 'Blorptown', balance: '87654321', device: "Marmaduke's iPad", deviceId: 'abcdef123456', code: 'WXYZ2345', address: '192.168.77.13', network: 'Glorpnet', pc: 'XYLOPHONE-PC',
  view: 'My Kerfuffle', user: 'jbumblebee', path: 'C:\\Users\\jbumblebee\\AppData\\Local\\Star Glass', key: 'f'.repeat(64), mail: 'marmaduke@example.org', ship: 'Snorkelwack',
};
const leaks = (text) => Object.entries(PLANTED).filter(([, v]) => text.toLowerCase().includes(v.toLowerCase())).map(([k]) => k)
  .concat(['zebra', 'kumquat', 'quillfeather', 'wobble', 'snizzle', 'grubnash', 'fizzwick', 'marmaduke', 'glorp', 'xylophone', 'kerfuffle', 'bumblebee', 'blorp', 'yurt', '192.168', 'snorkel', '\\Users'].filter((w) => text.toLowerCase().includes(w.toLowerCase())));

test('the report holds nothing private, wherever it was planted', async () => {
  const P = PLANTED; const said = []; const real = console.error; console.error = (...a) => said.push(a.join(' '));
  const client = Object.assign(new EventEmitter(), { status: { state: 'connected', message: `Connection lost: ${P.pass} ${P.address}` }, actions: [{ action_name: 'v_lights' }, { action_name: 'v_custom' }], actionsFailed: false, problem: null });
  const reading = { seq: 1, state: 'playing', playing: true, menuOpen: false, gameMode: P.shard, me: { name: P.player, balance: Number(P.balance), on: 'seat', seat: `${P.ship}_SEAT`, place: P.place, places: [{ id: P.placeId, name: P.place }], law: P.law },
    craft: { from: 'seat', name: P.ship, className: P.ship }, vehicle: { name: P.ship, speed: 3, jump: { destination: P.jump } }, weapons: { groupName: P.player, guns: [{ name: P.ship }] }, contract: { id: P.contractId, title: P.contract, giver: P.giver, objective: P.objective }, debug: { shard: P.shard } };
  const log = createLog(null);
  const part = create({ log,
    dataDir: P.path, demo: false, version: '1.2.3', windowsApp: true, client, latest: () => reading, config: () => ({ gamePort: 2942, remembered: true }), secrets: () => [P.pass, P.passOfWords, P.code],
    setup: { all: () => ({ own: { 'my-1': { name: P.view } }, cockpits: { a: { name: P.view } } }) },
    network: () => net({ on: true, error: '', addresses: [{ name: P.network, address: P.address }], pcName: `${P.pc}.local`, adding: { code: P.code }, here: [1, 2], devices: [{ id: P.deviceId, name: P.device, live: false, screens: [] }] }),
    screenWindows: { list: () => ({ mine: [1], waiting: [3] }), monitors: () => [{ width: 2560, height: 1440, scale: 1.25, main: true, label: P.user }] },
    checkupProbes: { programs: () => new Set(['starcitizen.exe', `${P.user}.exe`]), portAnswers: () => true, starGlassOn: () => false, networks: () => ({ [P.network]: true }), firewallState: () => ({ port: 4271, blocked: [P.user] }), folderState: () => ({ free: 5, writable: false }) } });
  try {
    part.status({ state: 'retrying', message: `${P.pass} ${P.path}` }); part.status({ state: 'connected', message: P.pass });
    part.reading(reading);
    client.emit('press', { action: 'v_lights', result: 'OK' }); client.emit('press', { action: P.pass, result: P.player }); client.emit('press', { action: 'v_custom', result: 'FAILED' });
    // Errors as Windows, Node and the game write them.
    for (const e of [
      `Settings could not be saved: EPERM: operation not permitted, open '${P.path}\\config.json.tmp'`,
      `Unexpected token 'z', "{"passphrase":"${P.pass}","x"... is not valid JSON`,
      `The server ${P.passOfWords} for ${P.player} at ${P.place}`,
      `connect ECONNREFUSED ${P.address}:4271 ${P.code} ${P.key} ${P.deviceId}`,
      `getaddrinfo ENOTFOUND ${P.pc} for ${P.mail}`,
      `Contract ${P.contract} by ${P.giver}: ${P.objective}, paid ${P.balance}, ${P.shard}, ${P.law}, ${P.jump}, ${P.device}, ${P.view}, ${P.network}`,
      `Kept as ${P.path.replaceAll('\\', '/')}/logbook/x.json and file:///${P.path.replaceAll('\\', '/')}`,
      `\\\\${P.pc}\\share\\${P.user} and /home/${P.user}/notes`,
    ]) console.error(e);
    console.error(`${P.user}:`, new TypeError(`${P.player} is not a function`));
    const req = { socket: { localPort: 4270 }, headers: { 'user-agent': `${P.player} Chrome/140.0 ${P.pass}` } };
    const { text } = await part.api['POST /api/checkup/report']({ display: { width: P.pass, height: 1, scale: 1 }, oldBrowser: P.pass, note: P.pass }, null, null, req);
    assert.deepEqual(leaks(text), [], text);
    for (const kept of ['Star Glass 1.2.3', 'Chrome 140', 'v_lights: OK', 'other command: OTHER', 'v_custom: FAILED', '2560 x 1440, scale 1.25', 'On this PC: 1, 2', 'me.places', 'vehicle.jump.destination', 'Settings could not be saved: EPERM: operation not permitted', 'v_eject', 'TypeError']) assert.ok(text.includes(kept), `${kept}\n${text}`);
    assert.doesNotMatch(text, /could not open/, 'a passphrase of ordinary words goes too');
    assert.deepEqual(part.remote, ['POST /api/log'], 'the rest only for the gaming PC'); assert.equal(said.length, 9, 'the errors still reach the console');
  } finally { part.close(); log.close(); console.error = real; }
});

test('an error message keeps only words that cannot be private', () => {
  assert.equal(clean("ENOENT: no such file or directory, open 'C:\\Users\\Read Me\\file error\\a.json'"), "ENOENT: no such file or directory, open '[…]'");
  assert.equal(clean('could not open Paris', ['open']), 'could not […]');
  assert.ok(clean('word '.repeat(5000)).length <= 300);
});

// ---- the real server ---------------------------------------------------------------------------------------
const until = async (ok) => { for (let i = 0; i < 100; i++) { const v = await ok(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); } assert.fail('it took too long'); };
test('the case of the beta tester, from start to report', async (t) => {
  const mock = await startMock({ start: 30 }); t.after(() => mock.stop()); mock.actions = 'off';
  const dir = tmp(); const app = await startServer({ port: 0, dataDir: dir, version: '0.1.0', checkupProbes: alone }); t.after(() => app.close());
  const post = async (where, body = {}) => { const r = await fetch(app.url + where, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify(body) }); return { status: r.status, data: await r.json() }; };
  const look = async () => { const r = await fetch(`${app.url}/api/checkup`); assert.equal(r.status, 200); return (await r.json()).checks; };
  assert.equal((await look()).find((c) => c.state === 'bad').id, 'passphrase');
  await post('/api/connect', { port: mock.port, passphrase: DEMO_PASSPHRASE, remember: false });
  await until(async () => (await look()).some((c) => c.id === 'readings' && c.state === 'good'));
  assert.equal((await post('/api/trigger', { action: 'v_lights', stamp: await stampOf(app) })).status, 400);
  const checks = await look(); assert.equal(checks.find((c) => ['bad', 'warn'].includes(c.state) && c.id !== 'copy').id, 'commands', JSON.stringify(checks));
  assert.equal(mock.triggered.length, 0, 'a check never presses anything');
  const before = fs.readdirSync(dir).map((f) => [f, fs.statSync(path.join(dir, f)).mtimeMs]);
  const { text } = (await post('/api/checkup/report', {})).data;
  assert.deepEqual(fs.readdirSync(dir).map((f) => [f, fs.statSync(path.join(dir, f)).mtimeMs]), before, 'nothing in the folder changes');
  assert.match(text, /WRONG The game offers no commands at all[\s\S]*v_lights: NO_COMMANDS/); assert.match(text, /connected/); assert.doesNotMatch(text, /DemoPilot|1284500|Example Logistics|North Spaceport/);
  assert.ok(!text.toLowerCase().includes(os.hostname().toLowerCase()) && !text.includes(dir) && !text.toLowerCase().includes(os.userInfo().username.toLowerCase()));
});

test('a paired device cannot ask for the check-up or the report', async (t) => {
  const app = await startServer({ port: 0, dataDir: tmp(), checkupProbes: alone }); t.after(() => app.close());
  const n = await (await fetch(`${app.url}/api/network`, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: '{"on":true}' })).json();
  const lan = `http://127.0.0.1:${n.port}`; const join = await fetch(`${lan}/api/join`, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify({ code: n.adding.code }) });
  const headers = { cookie: join.headers.get('set-cookie').split(';')[0], 'X-Kneeboard': '1' };
  assert.equal((await fetch(`${lan}/api/checkup`, { headers })).status, 403);
  assert.equal((await fetch(`${lan}/api/checkup/report`, { method: 'POST', headers, body: '{}' })).status, 403);
});

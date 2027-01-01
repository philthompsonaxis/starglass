// The second round of the review of the server: each test failed before its change.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { startServer } from '../src/server.js';
import { Logbook } from '../src/logbook.js';
import { createReader } from '../public/reading.js';
import { Alerts } from '../public/alerts.js';
import { demoFrame } from '../src/mock.js';

const T0 = 1_800_000_000_000;
const DAY = 86_400_000;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'starglass-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (ok, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(20)) if (await ok()) return true; return false; };
const post = async (app, p, body = {}) => { const r = await fetch(app.url + p, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify(body) }); return { code: r.status, body: await r.json() }; };
const network = async (app) => (await fetch(`${app.url}/api/network`)).json();
async function paired(t, options = {}) {
  const app = await startServer({ port: 0, dataDir: tmp(), ...options }); t.after(() => app.close());
  const { body: n } = await post(app, '/api/network', { on: true });
  const joined = await fetch(`http://127.0.0.1:${n.port}/join/${n.adding.code}`, { redirect: 'manual' });
  return { app, port: n.port, code: n.adding.code, cookie: joined.headers.get('set-cookie').split(';')[0], id: (await network(app)).devices[0].id };
}
const open = (port, p, cookie = '', localAddress = '127.0.0.1') => { const s = net.connect({ port, host: '127.0.0.1', localAddress }, () => s.write(`GET ${p} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nCookie: ${cookie}\r\n\r\n`)); s.on('error', () => {}); s.resume(); return s; };
const quiet = (t) => t.mock.method(console, 'error', () => {});

test('a device changes the setup only of screens it has open now, and all of those are told', async (t) => {
  const { app, port, cookie } = await paired(t);
  const far = async (p, body) => { const r = await fetch(`http://127.0.0.1:${port}${p}`, { method: body ? 'POST' : 'GET', headers: { cookie, 'X-Kneeboard': '1' }, body: body && JSON.stringify(body) }); return { code: r.status, body: await r.json() }; };
  const change = async (screen) => (await far('/api/screen-setup', { screen, situation: 'ship', view: 'crew' })).code;
  const screens = async () => (await network(app)).devices[0].screens;
  for (let n = 1; n <= 9; n++) assert.equal((await far(`/api/screen-setup?screen=${n}`)).code, 200);
  assert.equal(await change(7), 400, 'reading the list grants nothing');
  const a = open(port, '/api/stream?screens=1,3', cookie); const b = open(port, '/api/stream?screens=x,55,7,7', cookie); t.after(() => { a.destroy(); b.destroy(); });
  assert.ok(await until(async () => (await screens()).length === 3)); assert.deepEqual(await screens(), [1, 3, 7]);
  for (const [n, code] of [[1, 200], [3, 200], [7, 200], [2, 400]]) assert.equal(await change(n), code, `screen ${n}`);
  b.destroy(); assert.ok(await until(async () => (await screens()).length === 2)); assert.equal(await change(7), 400, 'closed again');
});

test('the shared feed names every open screen, once all windows have said theirs', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const asked = []; let start; const before = globalThis.location;
  globalThis.location = { pathname: '/feed-worker.js', search: '' };
  globalThis.self = { set onconnect(run) { start = run; } };
  globalThis.EventSource = class { constructor(url) { asked.push(url); } addEventListener() {} close() {} };
  t.after(() => { delete globalThis.self; delete globalThis.EventSource; globalThis.location = before; });
  await import('../public/feed-worker.js');
  const win = () => { const p = { postMessage() {} }; start({ ports: [p] }); return (data) => p.onmessage({ data }); };
  const one = win(); one({ screen: '3' }); assert.equal(asked.at(-1), '/api/stream?screens=3');
  const two = win(); two({ wallet: true }); assert.equal(asked.at(-1), '/api/stream?wallet=1', 'one window has not said'); two({ screen: '1' }); const none = win(); none({ screen: null }); none('closing'); one('closing');
  assert.equal(asked.at(-1), '/api/stream?wallet=1&screens=1');
  const { openFeed } = await import('../public/feed.js');
  for (const [pathname, search, url] of [['/screen/flight', '?screen=4', '/api/stream?screens=4'], ['/screen/flight', '?only=power', '/api/stream?screens='], ['/', '', '/api/stream?screens=']]) { globalThis.location = { pathname, search }; openFeed(() => {}); assert.equal(asked.at(-1), url); }
});

test('one data folder has one running copy, and a crash leaves no lock behind', async (t) => {
  const dataDir = tmp(); let app = await startServer({ port: 0, dataDir });
  await assert.rejects(startServer({ port: 0, dataDir: path.join(dataDir, '.') }), (err) => err.code === 'EFOLDERINUSE' && /Another copy of Star Glass is running with the same data/.test(err.message));
  await assert.rejects(startServer({ port: Number(new URL(app.url).port), dataDir }), { code: 'EADDRINUSE' }, 'the same port: that copy can be opened');
  const demo = await startServer({ port: 0, demo: true, dataDir }); await demo.close();
  await app.close();
  // Another process has it, and is ended without a chance to clean up.
  const code = `import(${JSON.stringify(new URL('../src/server.js', import.meta.url).href)}).then((m) => m.startServer({ port: 0, dataDir: process.argv[1] })).then(() => console.log('ready'))`;
  const other = spawn(process.execPath, ['-e', code, dataDir], { stdio: ['ignore', 'pipe', 'inherit'] }); t.after(() => other.kill());
  await once(other.stdout, 'data');
  await assert.rejects(startServer({ port: 0, dataDir }), { code: 'EFOLDERINUSE' });
  other.kill('SIGKILL'); await once(other, 'exit');
  app = await startServer({ port: 0, dataDir }); await app.close();
});

test('settings, sessions and uploads are on the disk before they take their name', async (t) => {
  const dataDir = tmp(); const app = await startServer({ port: 0, dataDir }); t.after(() => app.close());
  const did = []; const real = fs.renameSync;
  t.mock.method(fs, 'fsyncSync', () => { did.push('disk'); }); t.mock.method(fs, 'renameSync', (a, b) => { did.push(path.basename(b)); real(a, b); });
  await post(app, '/api/setup/reset', { screen: 1 }); assert.deepEqual(did, ['disk', 'config.json', 'disk', 'setup.json']);
  did.length = 0; new Logbook(tmp()).absorb({ playing: true, state: 'playing', me: { place: 'A' }, craft: null }, T0); for (const [i, d] of did.entries()) if (d !== 'disk') assert.equal(did[i - 1], 'disk', d);
  did.length = 0; await fetch(`${app.url}/api/uploads/voice?clip=hull`, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: Buffer.from('RIFF0000WAVEfmt ') });
  assert.equal(did.length, 4); assert.equal(did[0], 'disk'); assert.deepEqual(did.slice(2), ['disk', 'uploads.json']);
});

test('Forget also takes the passphrase out of settings that were kept', async (t) => {
  quiet(t);
  for (const forget of ['/api/forget', '/api/connect']) {
    const dataDir = tmp(); const put = (n, text) => fs.writeFileSync(path.join(dataDir, `config.json${n}`), text, 'latin1');
    put('.unreadable-1', '{"gamePort":1,"passphrase":"se\\"cret-1","network":{"devices":["é"]}}');
    put('.unreadable-2', '{"gamePort":2942,"passphrase" : "secret-2');
    put('.unreadable-3', '{"passphr\0":"secret-3","x":[');
    put('.unreadable-4', '{"gamePort":2942,"passphrase":null}');
    put('', '{"gamePort":2942,"passphrase":"secret-5","setup":{');
    const app = await startServer({ port: 0, dataDir }); await post(app, forget, { passphrase: 'other-secret', port: 65000, remember: false }); await app.close();
    const all = fs.readdirSync(dataDir).filter((n) => n.startsWith('config')).map((n) => [n, fs.readFileSync(path.join(dataDir, n), 'latin1')]);
    for (const [n, text] of all) assert.doesNotMatch(text, /cret/, n);
    assert.equal(all.length, 5, 'the damaged one that hid it is gone; the rest is still there');
    assert.deepEqual(JSON.parse(all.find(([n]) => n.endsWith('-1'))[1]).network.devices, ['é'], 'nothing else is lost');
  }
});

test('a clock that jumps far ahead empties no trash and forgets no device', async (t) => {
  const dir = tmp(); const log = new Logbook(dir, T0); log.absorb({ playing: true, state: 'playing', me: { place: 'A' }, craft: null }, T0); log.finish();
  log.remove(log.sessions[0].id, T0);
  const left = (now) => new Logbook(dir, now).trashed().length;
  for (let d = 1; d <= 25; d++) assert.equal(left(T0 + d * DAY), 1);
  assert.equal(left(T0 + 4000 * DAY), 1, 'the jump'); assert.equal(left(T0 + 4000 * DAY + DAY), 1);
  for (let d = 26; d <= 30; d++) assert.equal(left(T0 + d * DAY), 1, 'set right again');
  for (let d = 31; d <= 33; d++) left(T0 + d * DAY);
  assert.equal(left(T0 + 34 * DAY), 0, 'after 30 days, and a week of a clock that runs on');

  const dataDir = tmp(); const file = path.join(dataDir, 'config.json'); const now = Date.now(); const device = { id: 'a'.repeat(12), hash: 'b'.repeat(64), name: 'iPad', added: 1, seen: now - 200 * DAY };
  const devices = async (clock) => { fs.writeFileSync(file, JSON.stringify({ gamePort: 2942, network: { on: false, clock, devices: [device] } })); const app = await startServer({ port: 0, dataDir }); const n = (await network(app)).devices.length; await app.close(); return n; };
  assert.equal(await devices({ since: now - 230 * DAY, last: now - 200 * DAY }), 1, 'it may be the clock');
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).network.devices.length, 1); assert.ok(JSON.parse(fs.readFileSync(file, 'utf8')).network.clock.last >= now);
  assert.equal(await devices(undefined), 1);
  assert.equal(await devices({ since: now - 30 * DAY, last: now - DAY }), 0, 'it really was not used');
  assert.equal(await devices({ since: now + 300 * DAY, last: now + 300 * DAY }), 1, 'the clock was ahead');
});

test('hydrogen that reads 0 is unknown unless the engines are known to run', () => {
  const alerts = (change) => { const f = demoFrame(30, { shields: true, weapons: true, engines: true }, 1); f.vehicle.state.flight.instruments.hydrogen_fuel = 0; change(f.vehicle.state); const r = createReader()(f); return [r.vehicle.hydrogen, new Alerts().update(r).map((a) => a.id)]; };
  assert.deepEqual(alerts((v) => { v.power = null; }), [null, []]);
  assert.deepEqual(alerts((v) => { v.power.engines = false; }), [null, []]);
  assert.deepEqual(alerts(() => {}), [0, ['hydrogen']]);
  // What the game leaves out starts no other alert either.
  for (const part of ['shields', 'annunciators', 'health', 'power', 'flight', 'quantum_travel']) assert.deepEqual(alerts((v) => { v.power = null; delete v[part]; })[1], [], part);
  assert.deepEqual(alerts((v) => { v.power = null; delete v.flight.instruments.quantum_fuel; })[1], []);
  assert.deepEqual(new Alerts().update(createReader()({ actor: { vitals: {}, state: {}, environment: null }, vehicle: { state: {} } })), []);
});

test('a stranger cannot use up the connections of paired devices', async (t) => {
  const { port, cookie } = await paired(t);
  const held = Array.from({ length: 310 }, () => { const s = net.connect({ port, host: '127.0.0.1', localAddress: '127.0.0.2' }); s.on('error', () => {}); return s; });
  t.after(() => held.forEach((s) => s.destroy()));
  const left = () => held.filter((s) => !s.closed && !s.destroyed).length;
  for (let n = 0; n < 50 && left() > 12; n++) await wait(200); // a busy PC takes its time
  assert.ok(left() <= 12, `${left()} left`);
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/voice`, { headers: { cookie } })).status, 200, 'the rest is for others');
  const mine = Array.from({ length: 30 }, () => open(port, '/api/voice', cookie)); t.after(() => mine.forEach((s) => s.destroy()));
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/voice`, { headers: { cookie } })).status, 200);
  await wait(200); assert.ok(mine.every((s) => !s.closed && !s.destroyed), 'a device may have more');
  held.forEach((s) => s.destroy()); await wait(200);
  const again = open(port, '/join.js', '', '127.0.0.2'); t.after(() => again.destroy());
  assert.match(String((await once(again, 'data'))[0]), /200 OK/, 'closed ones are not counted');
});

test('the page is told outright whether this is the Windows app', async (t) => {
  const infoOf = async (options) => { const app = await startServer({ port: 0, dataDir: tmp(), ...options }); t.after(() => app.close()); const r = await fetch(`${app.url}/api/stream`); const text = new TextDecoder().decode((await r.body.getReader().read()).value); return JSON.parse(/event: info\ndata: (.*)/.exec(text)[1]); };
  const updater = { check: async () => ({}), state: () => ({}) };
  assert.deepEqual([await infoOf({ updater }), await infoOf({ windowsApp: true })].map((i) => [i.app, i.updates]), [[false, true], [true, false]]);
  const { helpFor } = await import('../public/page-devices.js');
  assert.match(helpFor({ app: true, updates: false }, 4271, 'Windows NT'), /icon beside the Windows clock/);
  for (const info of [{ app: false, updates: true }, undefined]) assert.match(helpFor(info, 4271, 'Windows NT'), /allow-devices\.bat/);
  assert.equal(helpFor({ app: true }, 4271, 'Mac OS X'), '');
});

const everyFile = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort().map((f) => [f, fs.readFileSync(f, 'latin1'), fs.statSync(f).mtimeMs]);
test('an older copy is brought over without replacing or changing anything', async (t) => {
  const { toldAs } = await import('../src/older-copy.js');
  const old = tmp(); const put = (name, body) => { const f = path.join(old, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
  const wav = (x) => Buffer.from(`RIFF0000WAVEfmt ${x}`);
  const picture = fs.readFileSync(new URL('../public/frames/aegis.webp', import.meta.url));
  put('data/logbook.json', JSON.stringify([{ startedAt: T0, endedAt: T0 + 1000, playedMs: 1000, events: [{ t: T0, text: 'Spawned' }] }, { startedAt: T0 + DAY, playedMs: 5 }, { nothing: 1 }]));
  put('data/config.json', JSON.stringify({ gamePort: 65001, passphrase: 'old-secret', footScreen: 3, jobScreen: 4, network: { on: true, token: 'a'.repeat(64) } }));
  put('public/voice/hull.wav', wav('old')); put('public/voice/missile.wav', wav('old')); put('public/voice/mine.wav', wav('old')); put('public/voice/README.txt', 'x'); put('public/voice/oxygen.mp3', 'not a sound'); put('public/art/origin.webp', picture);
  const before = everyFile(old);

  // A new installation: also the settings.
  const dataDir = tmp(); const app = await startServer({ port: 0, dataDir }); t.after(() => app.close());
  const send = (x) => fetch(`${app.url}/api/uploads/voice?clip=hull`, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: wav(x) });
  assert.equal((await send('mine')).status, 200);
  const first = app.bringOver(old);
  assert.deepEqual(first.copied, ['2 logbook sessions', '2 pictures and voice clips: art/origin.webp, voice/missile.wav', 'Settings: the game connection and what each screen shows']);
  assert.deepEqual(first.left, ['1 logbook entry without a date', '1 picture or voice clip for which you have one here: voice/hull.wav', '1 file with a name Star Glass does not use: voice/mine.wav', 'Home network access and its devices: turn it on and add them again']);
  assert.equal(first.problems.length, 1); assert.match(first.problems[0], /voice\/oxygen\.mp3/);
  assert.match(toldAs(first).detail, /^Copied:\n- 2 logbook sessions\n[^]*\n\nLeft alone:\n[^]*\n\nDid not work:\n[^]*Nothing in the older folder was changed\.$/);
  const get = async (p) => (await fetch(app.url + p)).json();
  assert.equal((await get('/api/logbook')).sessions.length, 2, 'there at once, without a restart');
  assert.match(await (await fetch(`${app.url}/voice/hull.wav`)).text(), /mine$/);
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8'));
  assert.deepEqual([saved.gamePort, saved.passphrase, saved.network.on, saved.network.devices, saved.setup.screens[3].views.foot], [65001, 'old-secret', false, [], 'pilot']);

  // Again: nothing twice, and the settings here stay.
  const again = app.bringOver(path.join(old, 'data')); assert.deepEqual(again.copied, []); assert.equal(toldAs(again).title, 'Nothing was brought over.');
  assert.deepEqual(again.left, ['2 logbook sessions already here or in the trash', '1 logbook entry without a date', 'Settings: you have your own here']);
  assert.deepEqual(everyFile(old), before, 'the older copy is as it was');

  // Damaged files and wrong folders.
  assert.throws(() => app.bringOver(dataDir), /uses now/); assert.throws(() => app.bringOver(tmp()), /no older copy/);
  put('data/logbook.json', '[{"startedAt":'); put('data/config.json', '{"passphrase":"old-secret'); const bad = app.bringOver(old);
  assert.equal(bad.problems.length, 3); assert.doesNotMatch(bad.problems.join(), /old-secret/); assert.equal(fs.readdirSync(path.join(old, 'data')).length, 2);
  const demo = await startServer({ port: 0, demo: true, dataDir: tmp() }); t.after(() => demo.close()); assert.throws(() => demo.bringOver(old), /demo/);
});

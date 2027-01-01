// Faults found in the review of the server: each test failed before its fix.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../src/server.js';
import { checkForUpdates } from '../desktop/updates.js';
import { Uploads } from '../src/uploads.js';
import { moveData } from '../src/storage.js';
import { fromSeat } from '../public/reading.js';
import { startMock } from '../src/mock.js';
import { Logbook } from '../src/logbook.js';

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
/** Opens a page of the device port on a bare connection. */
const open = (port, p, cookie) => { const s = net.connect(port, '127.0.0.1', () => s.write(`GET ${p} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nCookie: ${cookie}\r\n\r\n`)); s.on('error', () => {}); return s; };
/** Makes one function of fs fail for some files, as a full or locked disk does. Returns the way back. */
function failing(name, match, code = 'ENOSPC') {
  const real = fs[name];
  fs[name] = (file, ...rest) => { if (String(file).includes(match)) throw Object.assign(new Error(`${code}: made to fail`), { code }); return real(file, ...rest); };
  return () => { fs[name] = real; };
}
const quiet = (t) => t.mock.method(console, 'error', () => {});

test('removing a device that sleeps does not stop the server', async (t) => {
  const { app, port, cookie, id } = await paired(t);
  t.mock.method(fs, 'fsyncSync', () => {}); // 6000 saves that each wait for the disk take over a minute
  const asleep = open(port, '/api/stream', cookie); asleep.pause(); t.after(() => asleep.destroy());
  assert.ok(await until(async () => (await network(app)).devices[0].live));
  for (let i = 0; i < 100; i++) await Promise.all(Array.from({ length: 60 }, (_, n) => post(app, '/api/setup/cell', { screen: 9, situation: 'ship', view: n % 2 ? 'power' : 'crew' }))); // more than the connection holds
  assert.equal((await post(app, '/api/network/remove', { id })).code, 200);
  await wait(2200); // the session goes to every open screen each second
  assert.equal((await fetch(app.url)).status, 200);
});

test('a removed device is cut off, also when that cannot be saved', async (t) => {
  const { app, port, cookie, id } = await paired(t);
  const s = open(port, '/api/stream', cookie); s.resume(); let closed = false; s.on('close', () => { closed = true; });
  assert.ok(await until(async () => (await network(app)).devices[0].live));
  const restore = failing('writeFileSync', 'config.json');
  try { assert.equal((await post(app, '/api/network/remove', { id })).code, 400); assert.ok(await until(() => closed, 2000)); } finally { restore(); }
});

test('downloads that are broken off do not leave files open', async (t) => {
  const dataDir = tmp(); const file = `${'a'.repeat(32)}.png`;
  fs.mkdirSync(path.join(dataDir, 'art')); fs.writeFileSync(path.join(dataDir, 'art', file), Buffer.alloc(9e6));
  fs.writeFileSync(path.join(dataDir, 'uploads.json'), JSON.stringify({ pictures: [{ file, kind: 'background', maker: 'all' }], voice: [], copied: [] }));
  const { port, cookie } = await paired(t, { dataDir });
  const lowest = () => { const h = fs.openSync(path.join(dataDir, 'uploads.json')); fs.closeSync(h); return h; };
  const before = lowest();
  for (let i = 0; i < 60; i++) await new Promise((done) => { const s = open(port, `/art/${file}`, cookie); s.once('data', () => s.resetAndDestroy()); s.on('close', done); });
  assert.ok(await until(() => lowest() < before + 10), `${lowest() - before} files are still open`);
});

test('settings that cannot be read are kept beside the new ones', async (t) => {
  quiet(t);
  const kept = (dir) => fs.readdirSync(dir).filter((n) => n.startsWith('config.json.unreadable-')).map((n) => fs.readFileSync(path.join(dir, n), 'utf8'));
  for (const [text, locked] of [['{"gamePort":2942,"passphrase":"abc', false], ['{"gamePort":1,"passphrase":"abc"}', false], ['{"gamePort":2942,"passphrase":"abc"}', true]]) {
    const dataDir = tmp(); const file = path.join(dataDir, 'config.json'); fs.writeFileSync(file, text);
    const restore = locked ? failing('readFileSync', file, 'EBUSY') : () => {};
    let app; try { app = await startServer({ port: 0, dataDir }); } finally { restore(); }
    assert.equal(fs.readFileSync(file, 'utf8'), text, 'nothing is changed before there is something to save');
    await post(app, '/api/setup/reset', { screen: 1 }); await post(app, '/api/setup/reset', { screen: 2 }); await app.close();
    assert.deepEqual(kept(dataDir), [text]); assert.ok(JSON.parse(fs.readFileSync(file, 'utf8')).setup);
  }
});

test('a second copy that finds the port taken never saves its empty settings', async (t) => {
  const dataDir = tmp(); const app = await startServer({ port: 0, dataDir }); t.after(() => app.close());
  const real = globalThis.setInterval; let timers = 0;
  globalThis.setInterval = (...a) => { timers++; return real(...a); };
  try { await assert.rejects(startServer({ port: Number(new URL(app.url).port), dataDir }), { code: 'EADDRINUSE' }); } finally { globalThis.setInterval = real; }
  assert.equal(timers, 0, 'it left timers running, and one of them saves the settings every hour');
});

test('a full disk does not shut devices out, and leaves no device without a key', async (t) => {
  quiet(t);
  const { app, port, cookie, code } = await paired(t);
  const restore = failing('writeFileSync', 'config.json'); t.after(restore);
  const c = new AbortController();
  const stream = await fetch(`http://127.0.0.1:${port}/api/stream`, { headers: { cookie }, signal: c.signal }); assert.equal(stream.status, 200); c.abort();
  for (let i = 0; i < 3; i++) assert.equal((await fetch(`http://127.0.0.1:${port}/join/${code}`, { redirect: 'manual' })).status, 400);
  assert.equal((await network(app)).devices.length, 1);
  restore();
  assert.equal((await fetch(`http://127.0.0.1:${port}/join/${code}`, { redirect: 'manual' })).status, 303);
});

const T0 = 1_800_000_000_000;
let seq = 0;
/** A reading with just what the logbook uses. */
const reading = (balance = null) => ({ seq: ++seq, state: 'playing', playing: true, me: { balance, mode: 'flight', place: 'Area18' }, craft: null, contract: null, events: [] });

test('a session that could not be saved when it ended is saved when the app closes', async (t) => {
  quiet(t);
  const dataDir = tmp(); const mock = await startMock({ start: 30 }); t.after(() => mock.stop());
  const app = await startServer({ port: 0, dataDir });
  const restore = failing('mkdirSync', path.join(dataDir, 'logbook')); t.after(restore);
  await post(app, '/api/connect', { passphrase: 'demo', port: mock.port });
  assert.ok(await until(async () => (await (await fetch(`${app.url}/api/logbook`)).json()).sessions[0]?.places.length));
  await post(app, '/api/disconnect');
  restore();
  await app.close();
  assert.equal(new Logbook(dataDir).sessions.length, 1);
});

test('a letter split over two packets arrives whole', async (t) => {
  const dataDir = tmp(); const log = new Logbook(dataDir); log.absorb(reading(), T0); log.finish(); const { id } = log.sessions[0];
  const app = await startServer({ port: 0, dataDir }); t.after(() => app.close()); const { port } = new URL(app.url);
  const body = Buffer.from(JSON.stringify({ id, note: 'Café' })); const cut = body.indexOf(0xc3) + 1;
  const s = net.connect(Number(port), '127.0.0.1'); s.setNoDelay(); s.resume();
  s.write(`POST /api/logbook/note HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nX-Kneeboard: 1\r\nConnection: close\r\nContent-Length: ${body.length}\r\n\r\n`);
  s.write(body.subarray(0, cut)); await wait(100); s.write(body.subarray(cut));
  await new Promise((r) => s.on('close', r));
  assert.equal(new Logbook(dataDir).sessions[0].note, 'Café');
});

test('a clock that is set back does not hold up balance changes, nor split later sessions', () => {
  const log = new Logbook();
  log.absorb(reading(100), T0); log.absorb(reading(200), T0 + 1000);
  for (let i = 0; i < 10; i++) log.absorb(reading(i < 5 ? 200 : 250), T0 - 3.6e6 + i * 1000);
  assert.deepEqual(log.current.money.map((m) => m.amount), [100, 50]);
  const other = new Logbook(); const play = (t) => { other.absorb(reading(), t); other.finish(); };
  play(T0 + 1e10); play(T0); play(T0 + 60000);
  assert.equal(other.sessions.length, 2, 'the two that are a minute apart are one session');
});

test('no seat name can stop the app', () => {
  for (const seat of ['RSI__URSA_SEAT_PILOT_1', 'RSI___SEAT_PILOT', 'ABC_____SCITEM_SEAT', '_', '___SEAT_', 'SEAT_PILOT', '\u0000', 'x'.repeat(5000)]) assert.doesNotThrow(() => fromSeat(seat), seat.slice(0, 40));
  assert.equal(fromSeat('RSI__URSA_SEAT_PILOT_1').name, 'Ursa');
});

test('a screen opened while the game is silent gets no old reading', async (t) => {
  const mock = await startMock({ start: 30 }); t.after(() => mock.stop());
  const app = await startServer({ port: 0, dataDir: tmp() }); t.after(() => app.close());
  await post(app, '/api/connect', { passphrase: 'demo', port: mock.port });
  const first = async () => {
    const c = new AbortController(); setTimeout(() => c.abort(), 700); let text = '';
    try { for await (const chunk of (await fetch(`${app.url}/api/stream`, { signal: c.signal })).body) text += Buffer.from(chunk); } catch { /* cut on purpose */ }
    return text;
  };
  assert.ok(await until(async () => (await first()).includes('event: frame')));
  mock.quiet = true; await wait(3300);
  const text = await first(); assert.match(text, /event: status\ndata: \{"state":"connected"/); assert.doesNotMatch(text, /event: frame/);
});

test('nor does a second window on the same PC', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: T0 });
  const heard = {}; let start;
  globalThis.self = { set onconnect(run) { start = run; } };
  globalThis.EventSource = class { addEventListener(name, run) { heard[name] = (data) => run({ data: JSON.stringify(data) }); } close() {} };
  t.after(() => { delete globalThis.self; delete globalThis.EventSource; });
  await import('../public/feed-worker.js');
  const names = () => { const got = []; start({ ports: [{ postMessage: ([name]) => got.push(name) }] }); return got; };
  heard.status({ state: 'connected' }); heard.frame({ seq: 1 });
  assert.deepEqual(names(), ['status', 'frame']);
  t.mock.timers.tick(3500);
  assert.deepEqual(names(), ['status']);
});

test('a move of the old data folder that was cut short is done again', () => {
  const from = tmp(); const to = tmp(); fs.writeFileSync(path.join(from, 'logbook.json'), '[1,2,3]');
  const real = fs.copyFileSync; fs.copyFileSync = (a, b) => { fs.writeFileSync(b, '[1,'); throw new Error('stopped halfway'); };
  try { assert.throws(() => moveData(from, to)); } finally { fs.copyFileSync = real; }
  assert.equal(moveData(from, to), 1);
  assert.equal(fs.readFileSync(path.join(to, 'logbook.json'), 'utf8'), '[1,2,3]'); assert.deepEqual(fs.readdirSync(from), []); assert.deepEqual(fs.readdirSync(to), ['logbook.json']);
});

test('an old upload that cannot be deleted does not make the new one look refused', (t) => {
  quiet(t);
  const uploads = new Uploads(tmp()); const sound = Buffer.from('RIFF0000WAVEfmt '); let told = 0;
  uploads.addVoice(sound, { clip: 'missile' }); uploads.onChange = () => { told++; };
  const restore = failing('rmSync', '', 'EBUSY');
  try { const { id } = uploads.addVoice(sound, { clip: 'missile' }); assert.equal(told, 1); uploads.remove(id); assert.equal(told, 2); } finally { restore(); }
  assert.deepEqual(uploads.voiceList(), []);
});

test('the demo never changes the player\'s own files', async (t) => {
  const dataDir = tmp(); const sound = Buffer.from('RIFF0000WAVEfmt '); new Uploads(dataDir).addVoice(sound, { clip: 'missile' });
  const all = () => fs.readdirSync(dataDir, { recursive: true }).sort().map((n) => { const f = path.join(dataDir, n); return [n, fs.statSync(f).isFile() && fs.readFileSync(f, 'utf8')]; });
  const before = all(); const made = () => fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('starglass-demo-')); const others = made();
  const app = await startServer({ port: 0, demo: true, dataDir }); let closed = false; t.after(() => closed || app.close());
  for (const clip of ['missile', 'hull']) assert.equal((await fetch(`${app.url}/api/uploads/voice?clip=${clip}`, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: sound })).status, 200);
  const { voice } = await (await fetch(`${app.url}/api/uploads`)).json(); assert.equal(voice.length, 2);
  assert.equal((await post(app, '/api/uploads/remove', { id: voice[0].id })).code, 200);
  await app.close(); closed = true;
  assert.deepEqual(all(), before); assert.deepEqual(made().filter((n) => !others.includes(n)), [], 'and its own files are gone');
});

test('the releases page is offered only when there is a release', async () => {
  const page = async (status, release) => (await checkForUpdates('a/b', '1.0.0', { ask: async () => ({ status, json: async () => release }) })).page;
  for (const tag of ['v2.0.0', 'v1.0.0', 'nightly']) assert.equal(await page(200, { tag_name: tag }), 'https://github.com/a/b/releases', tag);
  for (const status of [404, 403, 429, 500]) assert.equal(await page(status), null, String(status));
  assert.equal(await page(200, null), null);
  assert.equal((await checkForUpdates('a/b', '1.0.0', { ask: async () => { throw new Error('offline'); } })).page, null);
});

test('only this PC can ask for the update check', async (t) => {
  let asked = 0; const { app, port, cookie } = await paired(t, { updater: { check: async () => { asked++; return {}; }, state: () => ({ step: null }) } });
  const ask = (url, headers) => fetch(`${url}/api/updates`, { method: 'POST', headers }).then((r) => r.status);
  assert.equal(await ask(`http://127.0.0.1:${port}`, { cookie, 'X-Kneeboard': '1' }), 403);
  assert.equal(await ask(app.url, {}), 403, 'another website cannot send the header');
  for (const what of ['/api/updates/install', '/api/updates/cancel']) assert.equal((await fetch(`http://127.0.0.1:${port}${what}`, { method: 'POST', headers: { cookie, 'X-Kneeboard': '1' }, body: '{}' })).status, 403);
  assert.equal((await fetch(`${app.url}/api/updates`)).status, 200); assert.equal(asked, 0);
  assert.equal(await ask(app.url, { 'X-Kneeboard': '1' }), 200); assert.equal(asked, 1);
});

test('the PC is told only of a screen the device really opened last', async (t) => {
  const { app, port, cookie } = await paired(t); const shown = async (p) => { await fetch(`http://127.0.0.1:${port}${p}`, { headers: { cookie } }); return (await network(app)).devices[0].screen; };
  assert.equal(await shown('/screen/flight?screen=2'), 2);
  assert.equal(await shown('/screen/no/page?screen=3'), 2, 'there is no such page');
  assert.equal(await shown('/screen/flight?screen=77'), null);
  await shown('/screen/flight?screen=2'); assert.equal(await shown('/screen/flight?only=power'), null);
  await shown('/screen/flight?screen=2'); assert.equal(await shown('/'), null, 'it went back to the list');
});

// Regression tests for the first round of fixes.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createReader } from '../public/reading.js';
import { startMock, demoFrame } from '../src/mock.js';
import { startServer } from '../src/server.js';
import { refreshDevices } from '../src/network.js';
import { PAGES } from '../public/pages.js';
import { DECK_CONTROLS } from '../public/mfd.js';
import { SYSTEMS } from '../public/systems.js';
import { isDangerous } from '../public/format.js';
import { stalled, holdFor } from '../public/shared.js';
import { lineQueue, localVoice } from '../public/voice.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'starglass-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SW = { shields: true, weapons: true, engines: true };
const T0 = 1_800_000_000_000;
const read = (...a) => createReader()(demoFrame(...a));
const post = async (app, p, body = {}) => (await fetch(app.url + p, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify(body) })).json();
/** Sends raw text, as a broken or hostile client would. Resolves with whatever came back. */
const raw = (port, text, hangUp = false) => new Promise((done) => {
  let got = '';
  const s = net.connect(port, '127.0.0.1', () => { s.write(text); if (hangUp) setTimeout(() => s.destroy(), 100); });
  s.on('data', (d) => { got += d; }); s.on('error', () => {}); s.on('close', () => done(got));
});
/** A request to the device port, which reads headers fetch hides. The event stream is cut after its first events. */
const far = (port, p, { cookie = '', method = 'GET', body } = {}) => new Promise((ok, no) => {
  const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: { cookie, 'X-Kneeboard': '1' } }, (res) => {
    let text = ''; const done = () => ok({ code: res.statusCode, text, set: res.headers['set-cookie']?.[0] });
    res.on('data', (c) => { text += c; if (p.startsWith('/api/stream') && /event: session\n.*\n\n/.test(text)) { r.destroy(); done(); } }); res.on('end', done); res.on('error', () => {});
  });
  r.on('error', no); r.end(body && JSON.stringify(body));
});
async function paired(t, options = {}) {
  const app = await startServer({ port: 0, dataDir: tmp(), ...options }); t.after(() => app.close());
  const n = await post(app, '/api/network', { on: true });
  const cookie = (await far(n.port, `/join/${n.adding.code}`)).set.split(';')[0];
  return { app, port: n.port, cookie };
}

test('a broken address or a dropped connection does not stop the server', async (t) => {
  const { app, port } = await paired(t);
  const own = Number(new URL(app.url).port);
  for (const p of [own, port]) assert.match(await raw(p, `GET // HTTP/1.1\r\nHost: 127.0.0.1:${p}\r\nConnection: close\r\n\r\n`), /^HTTP\/1\.1 400/);
  await raw(port, `POST /api/join HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nX-Kneeboard: 1\r\nContent-Length: 500\r\n\r\n{"co`, true);
  await wait(100);
  assert.equal((await fetch(app.url)).status, 200);
});

test('data counts as stalled after three seconds of silence, only while connected', () => {
  assert.equal(stalled('connected', T0, T0 + 2900), false);
  assert.equal(stalled('connected', T0, T0 + 3100), true);
  assert.equal(stalled('retrying', T0, T0 + 9000), false, 'that has its own message');
});

test('an urgent line cuts in, and the lines after it are still said', async () => {
  const said = []; let finish = null; let stops = 0;
  const q = lineQueue((l) => { said.push(l); return new Promise((r) => { finish = r; }); }, () => { stops++; });
  q.add('hull'); q.add('oxygen'); await wait(0);
  assert.deepEqual(said, ['hull']);
  const old = finish;
  q.add('missile', true); await wait(0);
  assert.deepEqual(said, ['hull', 'missile']); assert.equal(stops, 1);
  old(); await wait(0);
  assert.deepEqual(said, ['hull', 'missile'], 'the line that was cut off does not start the next one');
  finish(); await wait(0);
  assert.deepEqual(said, ['hull', 'missile', 'oxygen']);
  q.add('later'); q.clear(); finish(); await wait(0);
  assert.equal(said.length, 3, 'clearing drops what was waiting');
});

test('every surface asks twice for the same risky commands', () => {
  for (const a of ['v_eject', 'v_self_destruct', 'v_jettison_volatile_cargo', 'v_emergency_exit', 'v_power_set_off', 'v_power_toggle', 'v_ifcs_core_toggle']) assert.ok(isDangerous(a), a);
  for (const a of ['v_lights', 'v_power_set_on', 'v_power_toggle_shields', 'v_flightready']) assert.ok(!isDangerous(a), a);
  for (const k of [...Object.values(PAGES).flatMap((p) => p.keys), ...DECK_CONTROLS]) assert.equal(Boolean(k.confirm), isDangerous(k.action), `${k.label}: ${k.action}`);
  assert.ok(SYSTEMS.some(([, , a]) => a === 'v_ifcs_core_toggle'), 'Live offers it too, so it needs the rule there');
});

test('a hold is counted only when the game allows it', () => {
  const list = [{ action_name: 'scan', holdable: true }, { action_name: 'tap', holdable: false }];
  assert.equal(holdFor(list, 'scan', 4000), 4000); assert.equal(holdFor(list, 'tap', 4000), 0);
  assert.equal(holdFor(null, 'scan', 4000), 0); assert.equal(holdFor(list, 'scan', undefined), 0);
});

test('a device gets session totals but not the timeline or places, and no dashboard', async (t) => {
  const { app, port, cookie } = await paired(t);
  const mock = await startMock(); t.after(() => mock.stop());
  await post(app, '/api/connect', { passphrase: 'demo', port: mock.port });
  let mine = [];
  for (let i = 0; i < 50 && !mine.length; i++) { await wait(100); mine = (await (await fetch(`${app.url}/api/logbook`)).json()).sessions.filter((x) => x.places.length); }
  const full = await (await fetch(`${app.url}/api/logbook/session?id=${mine[0].id}`)).json();
  assert.ok(full.events.length, 'the PC keeps both');
  const { text, set } = await far(port, '/api/stream', { cookie });
  const session = JSON.parse(/event: session\ndata: (.*)\n/.exec(text)[1]);
  assert.deepEqual(Object.keys(session.current).sort(), ['deaths', 'playedMs']);
  const money = await far(port, '/api/stream?wallet=1', { cookie });
  assert.deepEqual(Object.keys(JSON.parse(/event: session\ndata: (.*)\n/.exec(money.text)[1]).current).sort(), ['deaths', 'playedMs', 'uecEnd', 'uecStart']);
  assert.match(set ?? '', new RegExp(`^${cookie};.*Max-Age=31536000; HttpOnly; SameSite=Lax`), 'the key is renewed');
  for (const p of ['/index.html', '/INDEX.html', '/.//index.html']) assert.equal((await far(port, p, { cookie })).code, 403, p);
  assert.equal((await far(port, '/screen/flight', { cookie })).code, 200);
});

test('devices in use stay, and unused ones are forgotten while running', () => {
  const day = 86400000; const d = (id, days) => ({ id: id.repeat(12), hash: 'b'.repeat(64), name: id, added: 1, seen: T0 - days * day });
  const after = refreshDevices([d('a', 95), d('b', 95), d('c', 5)], new Set(['a'.repeat(12)]), T0);
  assert.deepEqual(after.map((x) => [x.name, x.seen]), [['a', T0], ['c', T0 - 5 * day]]);
});

test('alerts are only read by a voice that is on this device', () => {
  const v = (name, lang, localService, isDefault = false) => ({ name, lang, localService, default: isDefault });
  assert.equal(localVoice([v('online', 'en-US', false, true), v('own', 'en-GB', true)]).name, 'own');
  assert.equal(localVoice([v('own', 'nl-NL', true, true), v('english', 'en-US', true)]).name, 'english');
  assert.equal(localVoice([v('online', 'en-US', false, true)]), null);
  assert.equal(localVoice([]), null);
});

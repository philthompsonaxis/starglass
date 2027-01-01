import './lib/tidy.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { clean } from '../src/checkup-report.js';
import { createLog, logFailedStart, placesIn, processGone } from '../src/logs.js';
import { DEMO_PASSPHRASE, startMock } from '../src/mock.js';
import { startServer } from '../src/server.js';
import { stampOf } from './stamp.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sg-log-'));
const quiet = async (run) => { const real = console.error; console.error = () => {}; try { return await run(); } finally { console.error = real; } };
const read = (dir) => fs.readdirSync(path.join(dir, 'logs')).map((n) => fs.readFileSync(path.join(dir, 'logs', n), 'utf8')).join('');
const poster = (app) => async (where, body = {}) => { const r = await fetch(app.url + where, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify(body) }); return { code: r.status, data: await r.json() }; };
const until = async (ok) => { for (let i = 0; i < 100; i++) { const v = await ok(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); } assert.fail('it took too long'); };
const alone = { starGlassOn: () => false, portAnswers: () => false };

test('an error is written with its place and without private words', () => quiet(() => {
  const dir = tmp(); const log = createLog(dir); log.keepOut(() => ['could']);
  console.error('Settings could not be saved:', Object.assign(new Error("EPERM: operation not permitted, open 'C:\\Users\\Quill\\x.json'"), { stack: 'x\n at f (file:///C:/Quill/src/server.js:12:3)' })); log.close();
  const text = read(dir);
  assert.match(text, /ERROR {2}Settings .*EPERM: operation not permitted/); assert.match(text, /\(server\.js:12\)/); assert.doesNotMatch(text, /Quill|could|Users/);
  assert.equal(log.errors.length, 1);
}));

test('the same line again is counted; a day has a limit; old files go and other files stay', () => quiet(() => {
  let at = new Date(2026, 0, 1, 12).getTime(); const dir = tmp(); const log = createLog(dir, { now: () => at });
  for (let i = 0; i < 500; i++) log.line('GAME', 'retrying');
  log.line('GAME', 'connected'); assert.equal(read(dir).split('\r\n').length, 4); assert.match(read(dir), /499 times more/);
  for (let i = 0; i < 12000; i++) log.line('GAME', `${i} ${'x'.repeat(100)}`);
  assert.ok(read(dir).length < 1024 * 1024 + 200); assert.match(read(dir), /Too many GAME lines for one day/);
  fs.writeFileSync(path.join(dir, 'logs', 'mine.txt'), 'mine');
  for (let d = 0; d < 20; d++) { at += 24 * 3600 * 1000; log.line('GAME', `day ${d}`); }
  log.close();
  const left = fs.readdirSync(path.join(dir, 'logs')); assert.equal(left.length, 15); assert.ok(left.includes('mine.txt'));
}));

test('a log that cannot be written stops nothing, and the demo writes none', () => quiet(() => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, 'logs'), 'a file'); const log = createLog(dir); log.start('x'); console.error('command failed'); assert.equal(log.text(), ''); log.close();
  const demo = createLog(null); console.error('command failed'); assert.equal(demo.errors.length, 1); assert.equal(demo.text(), ''); demo.close();
}));

test('the next start says that the last one was cut off', () => quiet(() => {
  const dir = tmp(); const a = createLog(dir); a.start('one'); a.close(); const b = createLog(dir); b.start('two'); assert.doesNotMatch(read(dir), /GAP/);
  const c = createLog(dir); c.start('three'); assert.match(read(dir), /GAP/); b.close(); c.close();
  const other = tmp(); logFailedStart(other, new Error('EACCES')); assert.match(read(other), /CRASH {2}Error: EACCES/);
}));

test('a flood leaves room for a crash, and a closing is known after it', () => quiet(() => {
  let at = new Date(2026, 0, 1, 12).getTime(); const dir = tmp(); const log = createLog(dir, { now: () => at }); log.start('x');
  for (let i = 0; i < 20000; i++) { at += 2; log.line('PRESS', `${i % 2} ${'x'.repeat(60)}`); } assert.equal(read(dir).split('PRESS').length - 1, 60);
  for (let i = 0; i < 20000; i++) log.line('GAME', `${i} ${'x'.repeat(100)}`);
  for (let i = 0; i < 20000; i++) log.error([`failed ${'name '.repeat(20)}${'a'.repeat(i % 90)} ${i}`]);
  processGone('GPU', { reason: 'oom', exitCode: -1073741819 }); processGone('Bob\n', { reason: 'Bob', exitCode: 'x' }); processGone('Utility', { reason: 'clean-exit', exitCode: 0 });
  assert.match(read(dir), /CRASH {2}GPU stopped: oom, code -1073741819/); assert.doesNotMatch(read(dir), /Bob|Utility/); assert.ok(read(dir).length < 1024 * 1024);
  log.stop(); console.error('failed late'); log.close(); at += 24 * 3600 * 1000; const b = createLog(dir, { now: () => at }); b.start('y'); b.close(); assert.doesNotMatch(read(dir), /GAP/);
}));

test('an error on every reading is written once a minute', () => quiet(() => {
  let at = new Date(2026, 0, 1, 12).getTime(); const dir = tmp(); const log = createLog(dir, { now: () => at }); let cleaned = 0; log.keepOut(() => { cleaned++; return []; });
  for (let i = 0; i < 2000; i++) { console.error('living: failed'); console.error('alerts: failed'); at += 50; } log.close();
  assert.equal(cleaned, 4); assert.match(read(dir), /and 1199 times before/);
}));

test('a damaged file does not put its contents in the log', () => {
  for (const bad of ['{"passphrase":@open star","x":1}', 'open star', '{"passphrase":"open star" x}', '"open star', 'undefined']) { let said = ''; try { JSON.parse(bad); } catch (err) { said = err.message; } assert.ok(said); assert.doesNotMatch(clean(said), /open|star/i, said); }
});

test('places in a stack are our own files only', () => {
  assert.equal(placesIn('Error: x\n    at f (file:///C:/Users/Quill/app/src/server.js:12:5)\n    at node:internal/x:1:1\n    at http://192.168.1.4:4271/screen.js?v=2:7:9'), 'server.js:12, screen.js:7');
  assert.equal(placesIn('x\n at http://1.2.3.4/DemoPilot.is.at.192.168.1.44.js:1:2\n at http://1.2.3.4/Quill.js:1:2'), '');
});

test('a late press is refused, and one without fresh readings', (t) => quiet(async () => {
  const mock = await startMock({ start: 30 }); const dir = tmp(); const app = await startServer({ port: 0, lanPort: 0, dataDir: dir, checkupProbes: alone }); const post = poster(app);
  t.after(async () => { await app.close(); mock.stop(); });
  await post('/api/connect', { port: mock.port, passphrase: DEMO_PASSPHRASE, remember: false });
  const press = (stamp) => post('/api/trigger', { action: 'v_lights', stamp });
  await until(async () => (await press(await stampOf(app))).data.status === 'OK'); const n = mock.triggered.length;
  const old = await stampOf(app); await until(async () => mock.triggered.length > n || (await press(await stampOf(app)), false));
  const sent = mock.triggered.length;
  await new Promise((r) => setTimeout(r, 3300));
  assert.deepEqual(await press(old), { code: 400, data: { error: 'Too late, press again' } });
  for (const bad of [`${old.split('.')[0]}.1e99`, undefined, null, 5, '', 'x', `${old.split('.')[0]}.`, `${old.split('.')[0]}.abc`, `other.${old.split('.')[1]}`]) assert.equal((await press(bad)).code, 400, String(bad));
  assert.equal(mock.triggered.length, sent);
  mock.quiet = true; await new Promise((r) => setTimeout(r, 3300));
  assert.deepEqual((await press(await stampOf(app))).data, { error: 'No game data' }); assert.equal(mock.triggered.length, sent);
  const clock = Date.now; Date.now = () => clock() - 60_000; try { assert.equal((await press(await stampOf(app))).code, 400); } finally { Date.now = clock; }
  mock.quiet = false; await until(async () => (await press(await stampOf(app))).data.status === 'OK');
  const { text } = (await post('/api/checkup/report')).data; assert.match(text, /v_lights: LATE/);
  assert.match(read(dir), /PRESS {2}v_lights: OK/); assert.match(read(dir), /PRESS {2}v_lights: LATE/);
}));

test('a page and a paired device can report an error, but not read the log', (t) => quiet(async () => {
  const dir = tmp(); const app = await startServer({ port: 0, lanPort: 0, dataDir: dir, version: '9.9.9', checkupProbes: alone }); const post = poster(app); t.after(() => app.close());
  await post('/api/log', { text: 'Quillfeather is not a function', stack: 'x\n at f (http://192.168.1.9/deck.js:3:4)', screen: 2 });
  assert.match(read(dir), /START {2}Star Glass 9\.9\.9/); assert.match(read(dir), /PAGE {3}Screen 2: \[…\] is not a function {2}\(deck\.js:3\)/);
  for (let i = 0; i < 60; i++) await post('/api/log', { text: `failed ${'name '.repeat(i)}` });
  assert.ok(read(dir).split('PAGE').length <= 22); assert.equal((await post('/api/log', { text: 7, stack: {} })).code, 200);
  const n = await (await fetch(`${app.url}/api/network`, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: '{"on":true}' })).json(); const lan = `http://127.0.0.1:${n.port}`;
  const join = await fetch(`${lan}/api/join`, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify({ code: n.adding.code }) });
  const headers = { cookie: join.headers.get('set-cookie').split(';')[0], 'X-Kneeboard': '1' };
  assert.equal((await fetch(`${lan}/api/log`, { headers })).status, 403); assert.equal((await fetch(`${lan}/api/log`, { method: 'POST', headers, body: '{"text":"failed"}' })).status, 200); assert.match(read(dir), /A page on a device: failed/);
  const r = await fetch(`${app.url}/api/log`); assert.equal(r.status, 200); assert.match(await r.text(), /==== \d{4}-\d\d-\d\d ====/);
}));

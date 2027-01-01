// Faults an independent review found in the version with cockpits, checklists and voices.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { Setup, whole } from '../src/setup.js';
import { Checklists } from '../src/checklists.js';
import { create } from '../src/alerts.js';
import { createSpeech } from '../src/speech.js';
import { startServer } from '../src/server.js';
import { Alerts } from '../public/alerts.js';
import { CONDITIONS } from '../public/checklist-rules.js';

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sg-next-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (is, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(20)) if (await is()) return true; return false; };
const pieces = [{ p: 'read.hull', s: 'medium', x: 0, y: 0 }];

test('an older version that saves the setup does not lose cockpits, the desk or views', async () => {
  const dataDir = temp(); const file = path.join(dataDir, 'config.json'); const post = async (app, p, body) => { const r = await fetch(app.url + p, { method: 'POST', headers: { 'x-kneeboard': '1' }, body: JSON.stringify(body) }); assert.equal(r.status, 200, p); return r.json(); };
  let app = await startServer({ port: 0, lanPort: 0, dataDir }); const view = await post(app, '/api/views', { view: { name: 'Square one', shape: 'square', pieces } });
  const { id } = await post(app, '/api/cockpits/new', { name: 'Miner', ready: 'one' }); await post(app, '/api/cockpits/ship', { ship: 'Prospector', cockpit: id }); await post(app, '/api/desk', { desk: [{ screen: 1, shape: 'square', x: 0, y: 0 }] }); await app.close();
  const config = JSON.parse(fs.readFileSync(file, 'utf8')); const { app: a, kind, version, screens } = config.setup; const added = { 'my-0000aaaa': { name: 'Made in between', shape: 'wide', pieces, rev: 1 } };
  fs.writeFileSync(file, JSON.stringify({ ...config, setup: { app: a, kind, version, screens, own: added } }));
  app = await startServer({ port: 0, lanPort: 0, dataDir }); const now = await (await fetch(`${app.url}/api/setup`)).json(); await app.close();
  assert.deepEqual(now.cockpits[id].ships, ['Prospector']); assert.equal(now.desk.length, 1); assert.deepEqual(Object.keys(now.own).sort(), ['my-0000aaaa', view.id].sort());
  assert.equal(whole({ setup: config.setup }, { cockpits: {}, own: {} }), config.setup, 'the settings themselves go first'); assert.deepEqual(whole(null, null), {});
});
test('after the cockpit picked by hand is deleted, the normal one is shown again', () => {
  const s = new Setup({}); const b = s.addCockpit({ name: 'B' }).id; const c = s.addCockpit({ name: 'C' }).id;
  s.use(b); s.removeCockpit(b); s.setBase(c); assert.equal(s.active, c);
});
test('a checklist this version cannot read is kept beside the file', () => {
  const dir = temp(); const items = Array.from({ length: 200 }, (_, i) => ({ id: `i${i}`, text: 'x' })); fs.writeFileSync(path.join(dir, 'checklists.json'), JSON.stringify({ version: 1, own: { 'cl-aaaaaaaa': { name: 'From later', items } } }));
  const lists = new Checklists({ dir }); lists.file.set(lists.file.value); lists.file.set(lists.file.value);
  const kept = fs.readdirSync(dir).filter((n) => n.includes('.before-')); assert.equal(kept.length, 1); assert.match(fs.readFileSync(path.join(dir, kept[0]), 'utf8'), /From later/);
});
test('shield alerts also start when the game does not say whether the shields have power', () => {
  const at = (power) => { const a = new Alerts(); const got = []; for (let t = 0; t < 60000; t += 1000) got.push(...a.update({ vehicle: { power, shields: { level: t < 2000 ? 1 : 0.1 } } }, t + 1)); return JSON.stringify(got).includes('"shields"'); };
  assert.ok(at({ shields: true, plant: true })); assert.ok(at({ shields: null, plant: true })); assert.ok(!at({ shields: false, plant: true }));
});

/** A speech maker that needs no Windows. */
function fakeSpeech({ ms = 0 } = {}) {
  const made = new Map(); const waiting = new Map(); const asked = []; const nameOf = (l) => `${Buffer.from(l.text).toString('hex')}`;
  return { asked, nameOf, ready: (l) => made.get(nameOf(l)) ?? null, say(l) { asked.push(l.text); return wait(ms).then(() => { made.set(nameOf(l), nameOf(l)); return nameOf(l); }); }, drop() { waiting.clear(); }, voices: async () => [], problem: '', close() {}, file: () => null };
}
test('one device cannot keep the lines or the voice from the gaming PC, and cannot ask for endless numbers', async () => {
  const speech = fakeSpeech({ ms: 100 }); const a = create({ dataDir: null, broadcast() {}, latest: () => null }, { speech });
  try {
    a.api['POST /api/alerts']({ on: true }); speech.asked.length = 0; const line = a.api['POST /api/alerts/line']; const phone = { id: 'phone' };
    const got = await Promise.all([...Array.from({ length: 30 }, (_, i) => line({ id: 'decoys', value: 5000 + i }, null, phone)), line({ id: 'decoys', value: 3 }, null, undefined)]);
    assert.equal(got.slice(0, 30).filter((g) => g.url).length, 3); assert.ok(got[30].url); assert.equal(new Set(speech.asked).size, 2, 'all impossible numbers are one line');
    for (let i = 0; i < 70; i++) a.api['POST /api/speaker']({ page: `phonepage${String(i).padStart(3, '0')}`, sound: true }, null, phone);
    assert.equal(a.api['POST /api/speaker']({ page: 'mainwindow', main: true, sound: true }, null, undefined).page, 'mainwindow');
    a.api['POST /api/alerts']({ each: { 'temperature-low': { limit: 36 } } }); const warm = CONDITIONS.heat.read({ vitals: { bodyTemperature: 35.5 } }); assert.equal(warm, false, 'the server uses the limits of the player too');
  } finally { a.api['POST /api/alerts']({ reset: true }); a.close(); }
});
test('lines that were dropped can be asked for again at once', async () => {
  const { spawn } = await import('node:child_process'); const dir = temp();
  const helper = `const s=(o)=>console.log(Buffer.from(JSON.stringify(o)).toString('base64'));s({voices:[{name:'A',gender:'Female',lang:'en-US'}]});require('readline').createInterface({input:process.stdin}).on('line',(l)=>setTimeout(()=>s({id:JSON.parse(l).id,sound:Buffer.alloc(4000,'a7Zk').toString('base64')}),20))`;
  const speech = createSpeech(dir, { start: () => spawn(process.execPath, ['-e', helper], { stdio: ['pipe', 'pipe', 'ignore'] }), most: 30000 }); const line = (i) => ({ text: `line ${i}`, voice: null, effect: 'off', rate: 'normal' });
  try {
    for (let i = 0; i < 5; i++) speech.say(line(i)); speech.drop(); const again = await Promise.all([0, 1, 2, 3, 4].map((i) => speech.say(line(i)))); assert.ok(again.every(Boolean));
    const many = Array.from({ length: 40 }, (_, i) => speech.say(line(100 + i), true)); let most = 0; const look = setInterval(() => { most = Math.max(most, fs.readdirSync(dir).length); }, 5); await Promise.all(many); clearInterval(look); assert.ok(most < 25, `room is made while there is more to make: ${most}`);
  } finally { speech.close(); }
});
test('a page that does not read what it gets is cut off', { timeout: 60000 }, async () => {
  const app = await startServer({ port: 0, lanPort: 0, dataDir: temp() }); const post = (p, body) => fetch(app.url + p, { method: 'POST', headers: { 'x-kneeboard': '1' }, body: JSON.stringify(body) }).then((r) => r.json());
  try {
    const full = Array.from({ length: 32 }, (_, i) => ({ p: 'read.hull', s: 'small', x: i % 8, y: i >> 3 })); const layouts = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`shape${String.fromCharCode(97 + i)}`, full]));
    for (let i = 0; i < 40; i++) assert.ok((await post('/api/views', { view: { name: `V${i}`, shape: 'wide', pieces: full, layouts } })).id);
    let ended = false; let paused; const req = http.get(`${app.url}/api/stream`, (res) => { paused = res; res.on('error', () => {}); res.on('close', () => { ended = true; }); res.pause(); }); req.on('error', () => { ended = true; }); req.on('close', () => { ended = true; }); await wait(300);
    for (let i = 0; i < 40; i++) await post('/api/setup/cell', { screen: 1, situation: 'ship', view: i % 2 ? 'power' : 'status' });
    assert.ok(!ended); paused.resume(); assert.ok(await until(() => ended, 3000), 'the server closed it: what it had already sent is all there is'); req.destroy();
  } finally { await app.close(); }
});
test('a cockpit and a setup take the player\'s checklists along, and a file that cannot be loaded leaves none behind', async () => {
  const send = async (app, p, body) => { const r = await fetch(app.url + p, { method: 'POST', headers: { 'x-kneeboard': '1' }, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json()) }; };
  const [a, b] = [await startServer({ port: 0, lanPort: 0, dataDir: temp() }), await startServer({ port: 0, lanPort: 0, dataDir: temp() })];
  try {
    const list = await send(a, '/api/checklists', { list: { name: 'My run', fresh: 'landing', items: [{ id: 'a1', text: 'Check the bay' }] } }); assert.ok(list.id, list.error); const mine = { p: `view.list.${list.id}`, s: 'compact', x: 0, y: 0 };
    const view = await send(a, '/api/views', { view: { name: 'With list', shape: 'wide', pieces: [mine], layouts: { tall: [mine] } } }); await send(a, '/api/setup/cell', { screen: 1, situation: 'ship', view: view.id });
    const cockpit = await (await fetch(`${a.url}/api/cockpits/export`)).json(); const setup = await (await fetch(`${a.url}/api/setup/export`)).json(); assert.equal(cockpit.lists[list.id].name, 'My run'); assert.deepEqual(setup.lists, cockpit.lists);
    await send(b, '/api/checklists', { list: { name: 'My run', fresh: 'landing', items: [{ id: 'a1', text: 'Something else' }] } });
    const lists = async () => { const r = await fetch(`${b.url}/api/checklists/export`); return (await r.json()).lists.map((l) => l.name); };
    assert.equal((await send(b, '/api/cockpits/import', { ...cockpit, screens: {} })).code, 400); assert.deepEqual(await lists(), ['My run']);
    const got = await send(b, '/api/cockpits/import', cockpit); assert.equal(got.code, 200, got.error); assert.deepEqual(await lists(), ['My run', 'My run 2']); const [v] = Object.values(got.own); assert.equal(v.pieces[0].p, v.layouts.tall[0].p);
    const again = await send(b, '/api/setup/import', setup); assert.equal(again.code, 200, again.error); assert.deepEqual(await lists(), ['My run', 'My run 2'], 'what is here already is used'); assert.equal(Object.keys(again.own).length, 1);
  } finally { await a.close(); await b.close(); }
});
test('a reset goes back to the ready-made cockpit it began as', () => {
  const s = new Setup({}); const { id } = s.addCockpit({ name: 'Nine', ready: 'nine' }); const first = s.screen(7, id).views; assert.ok(Object.values(first).some(Boolean));
  s.setCell(7, 'ship', 'comms', { cockpit: id }); s.reset(7, id); assert.deepEqual(s.screen(7, id).views, first); assert.equal(new Setup(s.all()).cockpits[id].from, 'nine');
});

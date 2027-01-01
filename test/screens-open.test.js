// Views that hold only readings, and the word about which numbered screens are open.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openPage } from './lib/page.js';
import { startServer } from '../src/server.js';
import { boardView } from '../public/board-view.js';
import { NEEDS } from '../public/panels.js';
import { SCREEN_KEYS } from '../public/mfd.js';
import { button } from '../public/pieces.js';
import { createReader } from '../public/reading.js';
import { demoFrame } from '../src/mock.js';
import { recipe, readyView, CATALOGUE } from '../public/board.js';
import { ALERTS } from '../public/alerts.js';

openPage();
const reading = (change = () => {}) => { const f = createReader()(demoFrame(100, { core: true, gear: true, lights: true }, 7)); change(f); return f; };

/** A ready-made view as the screens draw it. */
const drawn = (name) => boardView(readyView(name, name, 'wide', {}), { kit: { wire: () => () => {} }, layout: {}, craft: { body: [['M0 0h1'], 'M0 0h1'] }, open() {} });
test('Self Status has nothing to press', () => {
  const v = drawn('status'); v.update(reading());
  assert.equal(v.node.querySelectorAll('button').length, 0); assert.equal(v.node.querySelectorAll('.tl').length, 12);
  assert.match(v.node.textContent, /Gear.*Doors.*Locks.*Lights/); v.update(null); assert.equal(v.node.querySelectorAll('.tl.unsent').length, 12, 'without a reading every value is gone');
  assert.ok(recipe('status').every(({ p }) => CATALOGUE.get(p).type !== 'key'), 'a copy of it has only readings too');
});
test('Quantum Travel has two buttons and says what a jump still needs', () => {
  assert.deepEqual(SCREEN_KEYS.quantum.map((k) => k.action), ['v_toggle_qdrive_engagement', 'v_starmap']);
  const v = drawn('quantum'); assert.equal(v.node.querySelectorAll('button').length, 2);
  const says = (change) => { const f = reading(change); return NEEDS.map(([, read]) => read(f)); };
  const ready = (f) => { f.vehicle.master = { mode: 'navigation', ready: true }; f.me.mode = 'quantum_navigation'; f.vehicle.jump = { state: 'idle' }; f.vehicle.lamps.qdrv = 'nominal'; };
  assert.deepEqual(says(ready), [[true, 'On'], [true, 'On'], [true, 'OK']]);
  assert.deepEqual(says((f) => { ready(f); f.vehicle.master.ready = false; f.vehicle.lamps.qdrv = 'major_on'; f.me.mode = 'flight'; }), [[false, 'Switching'], [false, 'Off'], [false, 'Warning']]);
  assert.deepEqual(says((f) => { f.vehicle = null; f.me = null; }), [null, null, null]);
  v.update(reading(ready)); assert.equal(v.node.querySelectorAll('.need.done').length, 3); v.update(null); assert.equal(v.node.querySelectorAll('.need.done').length, 0);
});
test('every page hears which numbered screens are open, as they open and close', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-')); const app = await startServer({ demo: true, port: 0, dataDir: dir, open: false });
  const listen = async (query, heard) => { const stop = new AbortController(); const r = await fetch(`${app.url}/api/stream${query}`, { signal: stop.signal }); (async () => { let rest = ''; try { for await (const c of r.body) { rest += Buffer.from(c).toString(); const parts = rest.split('\n\n'); rest = parts.pop(); for (const m of parts) { const x = /^event: open\ndata: (.*)$/.exec(m); if (x) heard.push(x[1]); } } } catch { /* closed */ } })(); return () => stop.abort(); };
  const until = async (heard, want) => { for (let i = 0; i < 100 && heard.at(-1) !== want; i++) await new Promise((r) => setTimeout(r, 20)); assert.equal(heard.at(-1), want); };
  try {
    const heard = []; const done = await listen('?screens=1', heard); await until(heard, '[1]');
    const two = await listen('?screens=3,2', []); await until(heard, '[1,2,3]'); const page = await listen('', []); two(); await until(heard, '[1]'); page(); done();
  } finally { await app.stop?.(); await app.close?.(); fs.rmSync(dir, { recursive: true, force: true }); }
});
test('no alert trips over a reading without a vehicle, as in ground vehicles', () => {
  for (const lose of [(f) => { f.vehicle = null; }, (f) => { f.vehicle = null; f.weapons = null; f.vitals = null; f.me = null; f.contract = null; }, (f) => { f.vehicle.shields = null; f.vehicle.power = null; f.vehicle.lamps = null; }]) {
    const f = reading(lose); for (const a of ALERTS) if (!a.only) assert.doesNotThrow(() => a.test(f, {}), a.id);
  }
});

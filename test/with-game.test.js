// The screens that open with the game, on a clock that the test moves.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CLOSED_MS, SAME_GAME_MS, withGame } from '../desktop/with-game.js';
import { Places } from '../desktop/places.js';

function play({ mine = [1, 2], auto = {}, absent = [] } = {}) {
  let time = 1000; let timers = []; const did = [];
  const windows = { mine, auto: { open: true, close: false, ...auto }, absent: new Set(absent), broken: new Set(),
    place(n) { if (this.broken.has(n)) throw new Error('broken'); if (this.absent.has(n)) return false; did.push(n); return true; }, closeOlder(at) { did.push(`close ${at}`); } };
  const game = withGame(windows, { now: () => time, later: (run, ms) => { const t = { run, at: time + ms }; timers.push(t); return t; }, stop: (t) => { timers = timers.filter((x) => x !== t); } });
  const pass = (ms) => { time += ms; const due = timers.filter((t) => t.at <= time); timers = timers.filter((t) => t.at > time); due.forEach((t) => t.run()); };
  return { game, windows, pass, is: (state) => game.status({ state }), took: () => did.splice(0) };
}

test('the screens open once when the game connects, and again only for the next game', () => {
  const p = play(); p.game.ready();
  p.is('connecting'); p.is('retrying'); assert.deepEqual(p.took(), []);
  p.is('connected'); assert.deepEqual(p.took(), [1, 2]);
  p.is('connected'); p.is('retrying'); p.pass(SAME_GAME_MS - 1); p.is('connecting'); p.is('connected');
  assert.deepEqual(p.took(), [], 'a short drop is the same game: what was closed stays closed');
  p.is('retrying'); p.pass(SAME_GAME_MS); p.is('connected'); assert.deepEqual(p.took(), [1, 2]);
});

test('Star Glass started after the game, and a game that connects before the pages can open', () => {
  const p = play(); p.is('connected'); assert.deepEqual(p.took(), []); p.game.ready(); assert.deepEqual(p.took(), [1, 2]);
  const gone = play(); gone.is('connected'); gone.is('retrying'); gone.game.ready(); assert.deepEqual(gone.took(), []);
});

test('a screen without its monitor waits for it, and not once the player chose otherwise', () => {
  const p = play({ mine: [1, 2, 3], absent: [2, 3] }); p.game.ready(); p.is('connected');
  assert.deepEqual(p.took(), [1]); assert.deepEqual(p.game.waiting(), [2, 3]);
  p.game.monitors(); assert.deepEqual(p.took(), []);
  p.game.chosen(3); p.windows.absent.clear(); p.game.monitors(); p.game.monitors();
  assert.deepEqual(p.took(), [2], 'only what still waits, and once');
  const away = play({ absent: [1, 2] }); away.game.ready(); away.is('connected'); away.is('retrying'); away.windows.absent.clear(); away.game.monitors();
  assert.deepEqual(away.took(), [], 'not without the game'); away.is('connected'); assert.deepEqual(away.took(), [1, 2]);
});

test('switched off, nothing opens; one that fails does not stop the others', (t) => {
  const off = play({ auto: { open: false } }); off.game.ready(); off.is('connected'); assert.deepEqual(off.took(), []);
  t.mock.method(console, 'error', () => {});
  const p = play(); p.windows.broken.add(1); p.game.ready(); p.is('connected'); assert.deepEqual(p.took(), [2]); assert.deepEqual(p.game.waiting(), []);
});

test('closing after the game: off by default, late, and only when the game is really gone', () => {
  const p = play(); p.game.ready(); p.is('connected'); p.is('retrying'); p.pass(CLOSED_MS); assert.deepEqual(p.took(), [1, 2]);
  const on = () => { const q = play({ auto: { close: true } }); q.game.ready(); q.is('connected'); q.took(); return q; };
  const a = on(); a.pass(500); a.is('retrying'); a.pass(CLOSED_MS - 1); assert.deepEqual(a.took(), []); a.pass(1); assert.deepEqual(a.took(), ['close 1500']);
  const b = on(); b.is('retrying'); b.pass(CLOSED_MS / 5); b.is('connected'); b.pass(CLOSED_MS * 2); assert.deepEqual(b.took(), [], 'it came back');
  for (const state of ['idle', 'refused']) { const c = on(); c.is(state); c.pass(CLOSED_MS * 2); assert.deepEqual(c.took(), [], `${state} says nothing about the game`); }
  const never = play({ auto: { close: true } }); never.game.ready(); never.is('retrying'); never.pass(CLOSED_MS * 2); assert.deepEqual(never.took(), []);
});

test('the two switches are kept, on and off by default, and one that cannot be saved is not taken', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'starglass-')); const p = new Places(dir);
  assert.deepEqual(p.auto, { open: true, close: false });
  p.setAuto({ close: true, open: 'yes' }); p.setAuto({ open: false }); assert.deepEqual(new Places(dir).auto, { open: false, close: true });
  fs.writeFileSync(path.join(dir, 'screens.json'), '{"mine":[1],"at":{},"auto":7}'); assert.deepEqual(new Places(dir).auto, { open: true, close: false });
  const file = path.join(dir, 'a-file'); fs.writeFileSync(file, ''); const stuck = new Places(path.join(file, 'in'));
  assert.throws(() => stuck.setAuto({ open: false })); assert.equal(stuck.auto.open, true);
});

import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Setup, setupDeviceApi } from '../src/setup.js';
import { choices } from '../public/screens-page-piece.js';
import { FRAMES } from '../public/screens-page-frame.js';
import { found } from '../public/jump.js';
import { SHAPES, CATALOGUE } from '../public/board.js';
import { TABS } from '../public/builder.js';
import { themeOf } from '../public/live-look.js';
import { THEMES } from '../public/themes.js';

const json = (v) => JSON.parse(JSON.stringify(v));
const names = (groups) => groups.flatMap(([, all]) => all.map((p) => p.id));

test('the sidebar has every piece under one tab, and a search looks in all of them', () => {
  const all = Object.keys(TABS).flatMap((tab) => names(choices(tab, ''))); assert.deepEqual([...all].sort(), [...CATALOGUE.keys()].sort());
  assert.deepEqual(names(choices('show', 'star map')), ['key.v_starmap']); assert.deepEqual(names(choices('control', 'MAP star')), ['key.v_starmap']); assert.deepEqual(choices('show', 'no such piece'), []);
});
test('every shape has a frame with its own proportions', () => {
  assert.deepEqual(Object.keys(FRAMES).sort(), Object.keys(SHAPES).sort());
  for (const [shape, [w, h]] of Object.entries(FRAMES)) { const [cols, rows] = SHAPES[shape]; assert.equal(Math.sign(w - h), Math.sign(cols - rows), shape); }
});
test('one look for every screen is kept, checked, and in a backup', () => {
  let kept; const s = new Setup(null, (d) => { kept = json(d); }); assert.equal(s.all().look, null);
  assert.equal(s.setLook('DRAK').look, 'DRAK'); assert.equal(new Setup(kept).all().look, 'DRAK'); assert.equal(s.forDevices().look, 'DRAK');
  for (const bad of [undefined, null, '', 'drak', '<b>', 5, {}]) assert.throws(() => s.setLook(bad)); assert.equal(s.all().look, 'DRAK');
  const other = new Setup(null); other.restore(kept); assert.equal(other.all().look, 'DRAK'); assert.equal(s.setLook('auto').look, 'auto');
  assert.equal(new Setup({ ...kept, look: '<b>' }).all().look, null);
});
test('a device changes the look only with a screen open, and gets nothing else back', () => {
  const open = new Set(); const s = new Setup(null); const set = setupDeviceApi(s, () => open)['POST /api/look'];
  assert.throws(() => set({ look: 'DRAK' }, null, { id: 'a' })); assert.throws(() => set({ look: 'DRAK' }, null, undefined)); assert.equal(s.all().look, null);
  open.add(1); assert.deepEqual(set({ look: 'DRAK' }, null, { id: 'a' }), { look: 'DRAK' }); assert.deepEqual(set({ look: 'RSI' }, null, null), { look: 'RSI' });
});
test('the Live page has the colour of the look, and still names who made the ship', () => {
  const craft = { className: 'ORIG_300i', name: 'Origin 300i' }; const own = themeOf({ craft }); assert.equal(own.colour, THEMES.ORIG.line);
  assert.deepEqual(themeOf({ craft }, 'DRAK'), { colour: THEMES.DRAK.line, name: own.name }); assert.deepEqual(themeOf({ craft }, 'auto'), own);
});
test('the search finds by every word, best name first, and has no game commands in it', () => {
  const items = [{ name: 'Backup', sub: 'Page' }, { name: 'Save or put back a backup', sub: 'Backup' }, { name: 'Live', sub: 'Page', more: 'speed' }];
  assert.deepEqual(found(items, 'backup').map((i) => i.name), ['Backup', 'Save or put back a backup']); assert.equal(found(items, 'speed')[0].name, 'Live'); assert.equal(found(items, 'save zzz').length, 0); assert.equal(found(items, ' ').length, 3);
  assert.doesNotMatch(fs.readFileSync(new URL('../public/jump.js', import.meta.url), 'utf8'), /\bfire\(|api\/trigger/);
});
test('only this app itself can hold its pages in a frame', () => {
  assert.match(fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8'), /frame-ancestors 'self'/);
});

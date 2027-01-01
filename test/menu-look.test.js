// The look of the pages: which maker it follows, and that words stay readable in each one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEMES } from '../public/themes.js';
import { lookFor, themeOfPages, varsOf } from '../public/menu-look.js';
import { Setup } from '../src/setup.js';
import { ROUTES, PARTS, partOf, pageOf } from '../public/routes.js';

const drake = { className: 'DRAK_Cutlass_Black' };
test('the pages follow the picked look, then the ship, then the last ship', () => {
  assert.equal(lookFor('AEGS', drake), 'AEGS'); assert.equal(lookFor('DEFAULT', drake), null, 'Standard is a pick too');
  assert.equal(lookFor(null, drake), 'DRAK'); assert.equal(lookFor('auto', drake, 'ORIG'), 'DRAK');
  assert.equal(lookFor(null, null, 'ORIG'), 'ORIG'); assert.equal(lookFor(null, { className: 'made up' }, 'ORIG'), null, 'an unknown maker gets no one else\'s look');
  for (const bad of [null, undefined, '', 'constructor', 'DEFAULT', 7]) assert.equal(lookFor(null, null, bad), null);
});

test('the app and the screens each keep a look of their own', () => {
  const s = new Setup(null); s.setLook('DRAK'); s.setUiLook('AEGS'); assert.deepEqual([s.all().look, s.all().uiLook], ['DRAK', 'AEGS']);
  for (const bad of [undefined, null, '', 'drak', 5]) assert.throws(() => s.setUiLook(bad));
  const other = new Setup(null); other.restore(s.all()); assert.deepEqual([other.all().look, other.all().uiLook], ['DRAK', 'AEGS']);
  assert.equal(new Setup({ ...s.all(), uiLook: '<b>' }).all().uiLook, null);
});

const light = (hex) => { const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1, 7); const [r, g, b] = [0, 2, 4].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
test('words are readable in every look', () => {
  for (const code of [null, ...Object.keys(THEMES)]) {
    const v = varsOf(themeOfPages(code)); const say = `${code}`;
    assert.ok(contrast(v['--ui-ink'], v['--ui-bg']) >= 7, `${say} words`); assert.ok(contrast(v['--ui-dim'], v['--ui-bg']) >= 4.5, `${say} quiet words`);
    assert.ok(contrast(v['--ui-on-pick'], v['--ui-pick']) >= 4.5, `${say} main button`); assert.ok(contrast(v['--ui-pick'], v['--ui-bg']) >= 3, `${say} marks`);
    for (const [k, x] of Object.entries(v)) assert.ok(x && !/undefined|null|NaN/.test(x), `${say} ${k}`);
  }
});

test('every page is in one part of the menu, and old addresses lead to the Screens page', () => {
  assert.deepEqual(Object.values(PARTS).flat().sort(), Object.keys(ROUTES).sort());
  for (const page of Object.keys(ROUTES)) assert.ok(PARTS[partOf(page)].includes(page));
  for (const old of ['#cockpit', '#views', '#situations']) assert.equal(pageOf(old), 'screens');
  assert.equal(pageOf('#checkup'), 'connection');
});

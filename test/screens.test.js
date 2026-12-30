import test from 'node:test';
import assert from 'node:assert/strict';
import { VEIL, artFor, customFrame, builtInFrame } from '../public/art.js';
import { THEMES } from '../public/themes.js';

/** Brightness of a colour as the eye sees it, 0 to 1, and how far two of them are apart (WCAG). */
const light = (rgb) => rgb.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

test('every maker\'s text stays readable on a white background picture', () => {
  const back = [4, 6, 10].map((v) => v * VEIL + 255 * (1 - VEIL));
  for (const [code, t] of Object.entries(THEMES)) for (const part of ['ink', 'dim', 'accent']) assert.ok(contrast(rgb(t[part]), back) >= 4.5, `${code} ${part}: ${contrast(rgb(t[part]), back).toFixed(2)}`);
});

test('the built-in frame and an own frame set the same values, so one leaves nothing of the other', () => {
  for (const [code, t] of Object.entries(THEMES)) if (t.surround) assert.deepEqual(Object.keys(builtInFrame(t.surround)), Object.keys(customFrame('/art/x.png')), code);
  assert.deepEqual(artFor([], 'ORIG', true), { background: null, frame: null });
});

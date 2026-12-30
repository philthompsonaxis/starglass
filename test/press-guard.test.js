import test from 'node:test';
import assert from 'node:assert/strict';
import { pressGuard, CALM_MS } from '../public/press.js';

/** A finger on a key, then the click the browser makes of it, to any key and after any change in between. */
function hand() {
  let clock = 10_000; const guard = pressGuard(() => clock); const key = () => { const k = { born: guard.now() }; k.closest = () => k; return k; };
  return { guard, key, wait: (ms) => { clock += ms; }, down: (k, isPrimary = true) => guard.down({ isPrimary, target: k, timeStamp: clock }), click: (k, detail = 1) => guard.meant({ detail }, k, k.born) };
}

test('a press counts when it began and ended on a key that was there', () => {
  const h = hand(); const k = h.key(); h.wait(CALM_MS); h.down(k); h.wait(5000); assert.equal(h.click(k), true, 'also a long one');
  h.down(k); assert.equal(h.click(h.key(), 0), true, 'Enter and Space need no finger');
});

test('a key that came under the finger is not pressed', () => {
  const h = hand(); const old = h.key(); h.wait(CALM_MS); h.down(old); const next = h.key(); assert.equal(h.click(next), false, 'built while the finger was down');
  const other = h.key(); h.wait(CALM_MS); h.down(old); assert.equal(h.click(other), false, 'an older key that slid there');
  h.wait(CALM_MS); h.down(old); h.wait(50); h.guard.moved(); assert.equal(h.click(old), false, 'the same key, now of another craft');
});

test('the second tap of a double tap does not reach the key behind what the first one closed', () => {
  const h = hand(); const k = h.key(); h.wait(9000); h.guard.moved(); h.wait(CALM_MS - 1); h.down(k); assert.equal(h.click(k), false);
  h.wait(1); h.down(k); assert.equal(h.click(k), true);
});

test('a second finger changes nothing about the first', () => {
  const h = hand(); const [a, b] = [h.key(), h.key()]; h.wait(CALM_MS); h.down(a); h.down(b, false); assert.equal(h.click(a), true); assert.equal(h.click(b), false);
});

test('a change of craft or activity ends the wait for a second press', () => {
  const h = hand(); let armed = 2; const add = () => { const f = () => { armed--; h.guard.waiting.delete(f); }; h.guard.waiting.add(f); }; add(); h.guard.calm(); assert.equal(armed, 1); add(); h.guard.moved(); assert.equal(armed, 0); assert.equal(h.guard.waiting.size, 0);
});

// What a piece is: only shown, a switch, a mode or an action. The screens and the list in "Make a view" must agree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from './lib/page.js';
import { CATALOGUE } from '../public/board.js';
import { kindOf, kindOfPiece, wordsOf, KIND_NAMES, PAIRS, joinModes } from '../public/kinds.js';
import { button } from '../public/pieces.js';
import { sampleOf } from '../public/builder.js';
import { controlFor } from '../public/mfd.js';
import { createReader } from '../public/reading.js';
import { demoFrame } from '../src/mock.js';

const document = openPage(); // after every import: some look for a real page when they load
const all = [...CATALOGUE.values()]; const kind = (id) => kindOfPiece(CATALOGUE.get(id));

test('each piece has one kind, a name for it and words that say what it does', () => {
  for (const p of all) { assert.ok(KIND_NAMES[kindOfPiece(p)], p.id); assert.ok(wordsOf(p), `${p.id} has no words in kinds.js`); }
  assert.equal(kind('read.speed'), 'read'); assert.equal(kind('key.v_lights'), 'switch'); assert.equal(kind('key.v_master_mode_set_scm'), 'mode'); assert.equal(kind('key.v_set_mining_mode'), 'mode');
  assert.equal(kind('key.v_eject'), 'action'); assert.equal(kind('key.v_power_set_on'), 'action', 'not a mode, though its name starts alike'); assert.equal(kind('view.guns'), 'feature'); assert.equal(kind('view.list.now'), 'list');
  assert.equal(kindOf({ label: 'x', state: () => [true, 'On'] }), 'read', 'display only');
});
test('a light is only on a key whose state the game sends', () => {
  for (const p of all.filter((x) => x.type === 'key')) {
    const { node } = button(p.def, () => () => {}); const k = kindOfPiece(p); assert.equal(node.dataset.kind, k, p.id);
    assert.equal(node.querySelectorAll('.km').length, k === 'action' ? 0 : 1, p.id); if (k !== 'action') assert.ok(p.def.state, `${p.id} has a light and no state`);
  }
  assert.equal(button(controlFor('v_lights'), () => () => {}, 'toggle').node.querySelectorAll('.km').length, 0, 'a maker\'s own lever is its light');
});
test('every piece can be drawn in the list, with and without a game, and money stays hidden there', () => {
  const f = createReader()(demoFrame(100, { core: true }, 7));
  for (const p of all) for (const reading of [null, f]) assert.ok(sampleOf(p, reading).textContent.includes(p.label), p.id);
  assert.ok(sampleOf(CATALOGUE.get('read.speed'), f).textContent.match(/\d/)); assert.ok(!sampleOf(CATALOGUE.get('read.earned'), f).textContent.match(/\d/));
  assert.ok(!sampleOf(CATALOGUE.get('key.v_lights'), null).classList.contains('on'), 'nothing looks on without a game');
});
test('pairs are two known pieces that share a size', () => {
  for (const ids of PAIRS) { assert.equal(ids.length, 2); const [a, b] = ids.map((id) => CATALOGUE.get(id)); assert.ok(a && b, ids.join()); assert.ok(Object.keys(a.sizes).some((s) => b.sizes[s]), ids.join()); }
});
test('modes join only when they stand side by side', () => {
  const host = document.createElement('div'); const put = (k, left, top, width = 100) => { const n = document.createElement('button'); n.classList.add('mkey'); n.dataset.kind = k; n.getBoundingClientRect = () => ({ left, top, width, height: 50, right: left + width }); host.append(n); return n; };
  const a = put('mode', 0, 0); const b = put('mode', 108, 0); const c = put('mode', 216, 0); const below = put('mode', 0, 58); const sw = put('switch', 108, 58); const far = put('mode', 500, 0); const hidden = put('mode', 324, 0, 0);
  joinModes(host); assert.deepEqual([a, b, c, below, sw, far, hidden].map((n) => n.dataset.join), ['right', 'both', 'left', undefined, undefined, undefined, undefined]); assert.equal(a.style['--join'], '4.0px');
  joinModes(host); assert.equal(b.dataset.join, 'both', 'the same when measured again');
});

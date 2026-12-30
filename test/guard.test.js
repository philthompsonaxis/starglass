import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage, picture } from './lib/page.js';
import { demoFrame } from '../src/mock.js';
import { createReader } from '../public/reading.js';
import { keyLook, showKey } from '../public/keys.js';

const document = openPage();
const said = []; console.error = (line) => said.push(line); // here things break on purpose
const { createDeck } = await import('../public/deck.js');
const { MAKERS } = await import('../public/makers/index.js');
const SW = { shields: true, weapons: true, engines: true, coupled: true };
const read = (t = 30) => createReader()(Object.assign(demoFrame(t, SW, 1), { sw: SW }));
const good = MAKERS.find((m) => m.cockpit?.ship);

function cockpit(pieces, ship = {}) {
  let now = null; const wire = (b, def, sub, opts) => () => showKey(b, sub, keyLook(def, now, { ...opts, offered: true, connected: true }));
  document.documentElement.dataset.theme = good.code; const host = document.createElement('div');
  const deck = createDeck(host, wire, { maker: { ...good, cockpit: { ...good.cockpit, ship: { ...good.cockpit.ship, ...ship }, pieces } }, kind: 'ship', money() {}, ask() {} }); deck.open('flight');
  return { host, show(f) { now = f; deck.update(f, null, '', null); } };
}

test('a piece that cannot be built gives way to the shared one', () => {
  const c = cockpit({ dial() { throw new Error('build'); } }, { middle: 'dial' }); c.show(read());
  assert.match(picture(c.host), /class.*centre|\.centre/); assert.ok(c.host.querySelectorAll('.mfd').length === 2); assert.ok(said.some((l) => /dial: build/.test(l)));
});
test('a piece that fails with a reading is hidden, the rest goes on, and it comes back', () => {
  let bad = true; const own = (kit) => { const node = kit.el('b', 'own'); return { node, update(f) { if (bad && f) throw new Error('update'); kit.set(node, f ? 'fine' : ''); } }; };
  const c = cockpit({ mine: own }, { middle: 'mine' }); const before = said.length;
  for (let i = 0; i < 20; i++) c.show(read(30 + i));
  const node = c.host.querySelector('.own'); assert.equal(node.style.opacity, '0'); assert.ok(node.hasAttribute('inert')); assert.equal(said.length, before + 1, 'said once');
  assert.match(c.host.querySelector('.hud').textContent, /m\/s/, 'the strip is still live');
  bad = false; c.show(read()); assert.equal(node.style.opacity, ''); assert.equal(node.hasAttribute('inert'), false); assert.equal(node.textContent, 'fine');
});
test('one alert rule that fails leaves the others', async () => {
  const { Alerts } = await import('../public/alerts.js'); const f = read(); Object.defineProperty(f.vehicle, 'shields', { get() { throw new Error('rule'); } }); f.vehicle.hull = 0.05;
  assert.deepEqual(new Alerts().update(f).map((a) => a.id).includes('hull'), true);
});

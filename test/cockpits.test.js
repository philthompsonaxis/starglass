import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MAKERS } from '../public/makers/index.js';
import { THEMES } from '../public/themes.js';
import { PIECES } from '../public/pieces.js';
import { LAYOUTS, layoutFor } from '../public/layouts.js';
import { SECTIONS, VIEWS, PRESETS, controlFor } from '../public/mfd.js';
import { FACTS, dialTop } from '../public/drive.js';
import { lacks, sheetOf, selectors, VALUES } from '../tools/cockpit-check.js';
import { readArgs, pickMakers } from '../tools/screens.js';

const maker = (code) => MAKERS.find((m) => m.code === code);
const doc = fs.readFileSync(new URL('../docs/COCKPITS.md', import.meta.url), 'utf8');

test('every finished cockpit is complete', () => {
  const wrong = MAKERS.filter((m) => m.finished).flatMap((m) => lacks(m, sheetOf(m)).map((l) => `${m.name}: ${l}`));
  assert.deepEqual(wrong, [], `\n${wrong.join('\n')}`);
  for (const code of ['ORIG', 'DRAK', 'MISC', 'CNOU', 'XNAA', 'MRAI', 'KRIG']) assert.ok(maker(code).finished, code);
});

test('the Compass view on a screen of its own has the maker\'s middle, and its lights and keys when it says so', () => {
  const by = (code) => layoutFor('ship', MAKERS.find((m) => m.code === code), {}).compass;
  assert.deepEqual(by('RSI').middle, ['panel']); assert.equal(by('ORIG').middle, null, 'the shared dial'); assert.deepEqual(by('MRAI').pad, ['rack']); assert.deepEqual(by('ANVL').top, ['caution']);
  assert.equal(layoutFor('ship', { cockpit: { ship: { middle: 'own', compass: { middle: null } } } }, {}).compass.middle, null, 'a maker can say no');
  for (const m of MAKERS.filter((x) => x.cockpit)) for (const p of Object.values(by(m.code)).filter(Boolean)) assert.ok(PIECES[p[0]] ?? m.cockpit.pieces?.[p[0]], `${m.name} ${p[0]}`);
});

test('the check names what is missing', () => {
  const full = maker('DRAK'); const css = sheetOf(full); const cockpit = (part) => ({ ...full, cockpit: { ...full.cockpit, ...part } });
  const says = (m, sheet, text) => assert.ok(lacks(m, sheet).some((l) => l.includes(text)), `${text}\n${lacks(m, sheet).join('\n')}`);
  says({ ...full, cockpit: null }, css, 'no cockpit yet');
  says(full, null, 'no style sheet in public/makers/drake.css');
  says({ ...full, arrow: undefined }, css, 'no arrow');
  says({ ...full, font: '"Comic Sans"' }, css, 'not in fonts.css');
  says(cockpit({ hover: undefined }), css, 'no hover');
  says(cockpit({ signature: { name: 'x', css: '.nowhere' } }), css, 'signature .nowhere is not drawn');
  says(cockpit({ ship: { ...full.cockpit.ship, extras: [] } }), css, 'no warning lights');
  says(cockpit({ ship: { ...full.cockpit.ship, extras: ['lampRow', 'teapot'] } }), css, 'no piece called teapot');
  says(cockpit({ ship: { ...full.cockpit.ship, compass: { top: 'teapot' } } }), css, 'ship.compass: there is no piece called teapot');
  says(cockpit({ craft: { ...full.cockpit.craft, plates: [] } }), css, 'four shield plates');
  says(full, css.replaceAll('--plate:', '--other:'), '--plate is not set');
  says(full, `${css}\n[data-deck=drake] .a,.mkey{color:red}`, '".mkey" would change other makers');
  says(full, css.replaceAll('orientation:portrait', 'orientation:landscape'), 'upright');
});

test('every style sheet touches only its own maker, finished or not', () => {
  assert.equal(MAKERS.length, 19);
  const files = fs.readdirSync(new URL('../public/makers/', import.meta.url));
  for (const f of files) assert.ok(f === 'index.js' || MAKERS.some((m) => [`${m.file}.js`, `${m.file}.css`].includes(f)), `${f} belongs to no maker in index.js`);
  for (const m of MAKERS) {
    if (m.cockpit) assert.ok(sheetOf(m), `${m.name} has a cockpit and no style sheet`);
    for (const s of selectors(sheetOf(m) ?? '')) assert.ok(s.includes(`[data-deck=${m.file}]`), `${m.file}.css: ${s}`);
    assert.doesNotMatch(fs.readFileSync(new URL(`../public/makers/${m.file}.js`, import.meta.url), 'utf8'), /^import|\bfire\(|\bpost\(|fetch\(|innerHTML/m, m.file);
  }
  assert.ok(VALUES.length > 30);
});

test('the example in docs/COCKPITS.md is complete, and every piece is described there', async () => {
  const [, js] = /```js\r?\n([\s\S]*?)```/.exec(doc); const [, css] = /```css\r?\n([\s\S]*?)```/.exec(doc);
  const example = (await import(`data:text/javascript,${encodeURIComponent(js)}`)).default;
  assert.deepEqual(lacks(example, css), []);
  for (const name of Object.keys(PIECES)) assert.ok(doc.includes(`| \`${name}\` |`), `${name} is not in the list of pieces`);
  for (const v of VALUES) assert.ok(doc.includes(v), `${v} is not described`);
});

test('every layout can be built for every maker', () => {
  assert.deepEqual(Object.keys(LAYOUTS), ['ship', 'ground', 'hover']);
  const spare = maker('ORIG').cockpit.craft;
  for (const [kind, l] of Object.entries(LAYOUTS)) {
    assert.deepEqual(Object.keys(l.presets), Object.keys(PRESETS), kind); assert.equal(l.keys.length, 4, kind);
    for (const v of Object.values(l.presets).flat()) assert.ok(VIEWS[v.split(':')[0]], v);
    for (const v of Object.values(l.small)) assert.ok(SECTIONS[v], v);
    assert.ok(l.slots.left && l.slots.right, kind);
    for (const m of [null, ...MAKERS]) {
      const x = layoutFor(kind, m, spare);
      for (const name of [l.strip, x.middle[0], ...x.extras]) assert.ok(PIECES[name] ?? m?.cockpit?.pieces?.[name], `${m?.name} ${kind} ${name}`);
      assert.equal(x.craft.plates.length, 4);
      if (kind !== 'ship') assert.notDeepEqual(x.craft.body, m?.cockpit?.craft.body ?? spare.body, 'a rover is not drawn as a ship');
    }
  }
  assert.throws(() => controlFor('v_self_destruct_now'), /not a control/);
});

test('a ground vehicle without readings shows only what the game sent', () => {
  const nothing = { me: null, craft: { kind: 'ground' }, vehicle: null, weapons: null, vitals: null, outside: null, contract: null };
  for (const [name, [, read]] of Object.entries(FACTS)) {
    assert.equal(read(nothing), null, name);
    assert.equal(read({ ...nothing, me: {}, weapons: { guns: [] }, outside: {}, contract: {} }), null, `${name}, blank`);
  }
  const f = { ...nothing, time: 1000, me: { place: 'Relay Station', armistice: true }, contract: { done: 0, total: 4, endsAt: 61000 }, weapons: { guns: [{ powered: true, ready: true }, { powered: false, ready: true }] }, outside: { temperature: -5, breathable: false } };
  assert.deepEqual(['place', 'armistice', 'progress', 'time', 'guns', 'outside'].map((k) => FACTS[k][1](f)), ['Relay Station', 'Yes, weapons are off', '0 of 4', '1:00', '1 of 2', '-5 °C, helmet on']);
  assert.deepEqual([0, 100, 101, 1500, 2000, 30000].map(dialTop), [100, 100, 200, 1600, 10000, 100000]);
});

test('npm run screens understands its options, and says what is wrong with them', () => {
  const o = readArgs(['drake,rsi', '--kind=ground', '--size=1024x600', '--view=only:power']);
  assert.deepEqual([o.makers, o.kinds, o.sizes, o.views], [['drake', 'rsi'], ['ground'], ['1024x600'], ['only:power']]);
  assert.throws(() => readArgs(['--kind=boat']), /Unknown kind boat/); assert.throws(() => readArgs(['--size=big']), /not a size/); assert.throws(() => readArgs(['--fast']), /Unknown option/);
  assert.deepEqual(pickMakers(['drak', 'Origin', 'greys-market'], THEMES), ['DRAK', 'ORIG', 'GREY']);
  assert.equal(pickMakers(null, THEMES).length, 20);
  assert.throws(() => pickMakers(['acme'], THEMES), /no maker called acme/);
});

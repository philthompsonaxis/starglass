// The Scanning, Mining and Salvage views on their own screens. Same layout as the views in panels.js.
// The game sends no scan results, rock readings or tool choices, so these are controls and flying aids.
import { el, set, svg } from './shared.js';
import { DASH, num, altitude, distance, word, inSpace } from './format.js';
import { HULL, SHIELDS, HYDROGEN } from './compass.js';
import { view } from './panels.js';
import { SCAN, SALVAGE_GROUPS } from './mfd.js';


export const MODE = (name) => ['Mode', (f) => { const m = f.me?.mode; return [m === 'quantum_navigation' ? 'Quantum' : word(m), m === name ? 'on' : '']; }];
const slow = (v) => num(v, v < 9.95 ? 1 : 0);
const SPEED = ['Speed', (f) => { const v = f?.vehicle?.speed; if (v == null) return [DASH, '']; if (v < 1e4) return [slow(v), 'm/s']; const [n, u] = distance(v).split(' '); return [n, `${u}/s`]; }];
const GROUND = ['Ground', (f) => (inSpace(f.vehicle) ? [DASH, 'in space'] : altitude(f.vehicle?.groundHeight))];

/* ---- scanning ---- */
export const HOLDS = [2, 4, 8]; // seconds
const savedHold = () => { const n = Number(localStorage.getItem('scan-hold')); return HOLDS.includes(n) ? n : 4; };
/** One tap asks the game to hold its scan button. The ring counts the time asked for; the game does not report a scan. */
export function scanner(wire) {
  const node = el('div', 'scanner'); let seconds = savedHold(); let began = 0; let length = 0;
  const fill = svg('circle', { r: 96, class: 'ra', pathLength: 100, transform: 'rotate(-90)' }); const sub = svg('text', { y: 34, class: 'qs sa' });
  const b = el('button', 'bigscan'); b.setAttribute('aria-label', 'Scan');
  b.append(svg('svg', { viewBox: '-108 -108 216 216', class: 'trip' }, svg('circle', { r: 96, class: 'rt' }), fill, svg('circle', { r: 80, class: 'face' }), svg('path', { d: 'M-20 -40V-52H-8M8 -52H20V-40M20 -26V-14H8M-8 -14H-20V-26M-27 -33H27', class: 'mk' }), svg('text', { y: 16, class: 'qv big' }, 'Scan'), sub));
  const left = () => Math.max(0, length - (Date.now() - began));
  const press = wire(b, { ...SCAN, hold: () => seconds * 1000, busy: () => left() > 0, sent(ms) { began = Date.now(); length = ms; },
    note: (f) => (left() ? `Holding, ${num(left() / 1000, 1)} s left` : !f?.me?.mode ? '' : f.me.mode !== 'scanning' ? 'Turn on Scan mode' : 'Tap once') }, sub);
  const chips = el('div', 'chips'); chips.append(el('span', '', 'Hold for'));
  const all = HOLDS.map((n) => { const c = el('button', '', `${n} s`); c.setAttribute('aria-label', `Hold for ${n} seconds`); c.onclick = () => { seconds = n; localStorage.setItem('scan-hold', n); mark(); }; chips.append(c); return [n, c]; });
  const mark = () => all.forEach(([n, c]) => { c.classList.toggle('on', n === seconds); c.setAttribute('aria-pressed', n === seconds); });
  mark(); node.append(b, chips);
  return { node, update(f) {
    if (length && f?.me?.mode !== 'scanning') length = 0; // the game drops the hold when the mode ends
    const done = left() ? 1 - left() / length : 0;
    fill.style.strokeDasharray = `${done * 100} 200`; fill.style.visibility = done > 0 ? '' : 'hidden'; b.classList.toggle('on', left() > 0);
    press();
  } };
}
export const SENSORS = ['Sensors', (f) => { const v = f.vehicle?.power?.sensors; return v == null ? [DASH, ''] : [v ? 'On' : 'Off', 'power', !v]; }];
export const scanScreen = (keys, wire, reads) => view('vscan', [MODE('scanning'), SENSORS, SPEED, GROUND], scanner(wire), keys, reads);

/* ---- mining ---- */
/** How still the ship is, from its speed in m/s: what to say, a class, and how full the ring is. */
export function steadiness(v, landed) {
  if (v == null) return [DASH, 'none', 0];
  if (landed) return ['Landed', '', 1];
  v = Math.abs(v);
  return [v < 0.5 ? 'Holding still' : v < 3 ? 'Drifting' : 'Moving', v < 0.5 ? '' : v < 3 ? 'drift' : 'moving', Math.max(0, Math.min(1, 1 - (v - 0.5) / 9.5))];
}
const CLIMB = 3; // m/s at each end of the climb scale
export function hover() {
  const fill = svg('circle', { r: 92, class: 'ra', pathLength: 100, transform: 'rotate(-90)' }); const t = (y, cls, text = '') => svg('text', { y, class: cls }, text);
  const over = t(-50, 'qs'); const big = t(-10, 'hb'); const unit = t(6, 'qs'); const tag = t(33.5, 'ht'); const under = t(58, 'qs');
  const needle = svg('path', { d: 'M88 0L78 -6V6Z', class: 'needle' }); const climb = svg('text', { x: 104, y: 94, class: 'hc' });
  const ticks = Array.from({ length: 13 }, (_, i) => svg('path', { d: `M${i % 3 ? 100 : 94} ${-72 + i * 12}H108`, class: i === 6 ? 'tk mid' : 'tk' }));
  const node = svg('svg', { viewBox: '-126 -108 252 216', class: 'compass trip hover', role: 'img', 'aria-label': 'Height above ground, speed and climb' },
    svg('g', { transform: 'translate(-20 0)' }, svg('circle', { r: 92, class: 'rt' }), fill, over, big, unit, svg('rect', { x: -52, y: 18, width: 104, height: 22, rx: 2, class: 'hp' }), tag, under),
    ...ticks, needle, svg('text', { x: 104, y: -84, class: 'qs' }, 'Climb'), climb);
  return { node, update(f) {
    const v = f?.vehicle; const space = inSpace(v); const pace = SPEED[1](f);
    const [n, u] = space ? pace : altitude(v?.groundHeight);
    set(over, !v ? '' : space ? 'Speed' : 'Above ground'); set(big, n); big.style.fontSize = `${n.length > 5 ? 30 : n.length > 4 ? 36 : 44}px`; set(unit, u);
    const [say, cls, full] = steadiness(v?.speed, v?.landed); set(tag, say); node.setAttribute('class', `compass trip hover ${cls}`);
    set(under, !v ? '' : space ? 'in space' : pace.join(' ')); fill.style.strokeDasharray = `${full * 100} 200`; fill.style.visibility = full > 0 ? '' : 'hidden';
    const c = v?.climb; const y = Math.max(-CLIMB, Math.min(CLIMB, c ?? 0)) / CLIMB * -72; needle.setAttribute('transform', `translate(0 ${y.toFixed(1)})`); needle.style.display = c == null ? 'none' : '';
    set(climb, c == null ? DASH : `${c > 0.05 ? '+' : c < -0.05 ? '−' : ''}${slow(Math.abs(c))}`);
  } };
}
export const miningScreen = (keys, wire, reads) => view('vmine', [MODE('mining'), SHIELDS, HULL, HYDROGEN], hover(), keys, reads);

/* ---- salvage ---- */
export function tools(wire) {
  const node = el('div', 'tools'); const ups = [];
  for (const [label, keys] of SALVAGE_GROUPS) {
    const row = el('div', 'tool'); const set2 = el('p');
    for (const def of keys) { const b = el('button', 'mkey'); const sub = el('small'); const name = el('span', /^[−+]$/.test(def.label) ? 'sign' : '', def.label); b.setAttribute('aria-label', `${label}: ${{ '−': 'less', '+': 'more' }[def.label] ?? def.label}`); b.append(name, sub); set2.append(b); ups.push(wire(b, def, sub)); }
    row.append(el('span', '', label), set2); node.append(row);
  }
  return { node, update: () => ups.forEach((u) => u()) };
}
export const salvageScreen = (keys, wire, reads) => view('vsalv', [MODE('salvage'), SPEED, SHIELDS, HULL], tools(wire), keys, reads);

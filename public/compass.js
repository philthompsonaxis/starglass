// The Compass view on its own screen: warning lights, compass with four gauges, readings and buttons.
import { el, set, show, svg, clamp } from './shared.js';
import { DASH, num, pct, altitude, distance, inSpace } from './format.js';
import { icon } from './icons.js';
import { lamp } from './lamp.js';
import { HARD_G, low } from './limits.js';

/** Game light, label, and the view a tap opens. The last three are not about a system, so they only light up. */
export const WARNINGS = [
  ['pwr', 'Power', 'power'], ['wpn', 'Weapons', 'weapons'], ['thr', 'Thrust', 'power'], ['shld', 'Shields', 'status'], ['cool', 'Cooling', 'power'],
  ['qdrv', 'Quantum', 'quantum'], ['radr', 'Radar', 'scanning'], ['prox', 'Proximity'], ['hit', 'Hit'], ['misl', 'Missile'],
];
export function warnings(open) {
  const node = el('div', 'wlamps');
  const ups = WARNINGS.map(([key, label, view]) => {
    const l = lamp(key, { label, base: 'wlamp', tag: view ? 'button' : 'div' }); const word = el('small');
    l.node.append(word); if (view) l.node.onclick = () => open(view);
    node.append(l.node);
    return (f) => { const lamps = f?.vehicle?.lamps; l.update(lamps); const state = lamps?.[key]; set(word, state === 'off' ? 'Off' : ''); show(word, state === 'off'); };
  });
  return { node, update: (f) => ups.forEach((u) => u(f)) };
}

const polar = (r, a) => { const t = (a - 90) * Math.PI / 180; return `${(r * Math.cos(t)).toFixed(2)} ${(r * Math.sin(t)).toFixed(2)}`; };
const arc = (from, to) => `M${polar(109, from)}A109 109 0 0 ${to > from ? 1 : 0} ${polar(109, to)}`;
/** Label, start and end angle (they fill upwards), side, top or bottom, name in limits.js, reading. */
const GAUGES = [
  ['Shields', 273, 318, -95, true, 'shields', (v) => v.shields?.level], ['Boost', 222, 267, -95, false, 'boost', (v) => v.boost?.reserves],
  ['Hydrogen', 87, 42, 95, true, 'hydrogen', (v) => v.hydrogen], ['Quantum', 138, 93, 95, false, 'quantumFuel', (v) => v.quantumFuel],
];
function gauge([label, from, to, x, top, limit, read]) {
  const value = svg('path', { d: arc(from, to), class: `gv ${x < 0 ? 'l' : 'r'}`, pathLength: 100 }); const text = svg('text', { x, y: top ? -92 : 116, class: 'gn' });
  return { parts: [svg('path', { d: arc(from, to), class: 'gt' }), value, svg('text', { x, y: top ? -106 : 103, class: 'gl' }, label), text], update(f) {
    const v = f?.vehicle ? read(f.vehicle) ?? null : null;
    value.style.strokeDasharray = `${clamp(v) * 100} 200`;
    value.classList.toggle('low', low(limit, v)); set(text, v == null ? DASH : `${pct(v)}%`);
  } };
}
export function dial() {
  const card = svg('g', { class: 'card' });
  for (let d = 0; d < 360; d += 5) card.append(svg('line', { x1: 0, x2: 0, y1: -92, y2: d % 30 ? -88 : -83, transform: `rotate(${d})`, class: d % 30 ? 'tick' : 'tick big' }));
  for (let d = 0; d < 360; d += 30) card.append(svg('text', { x: 0, y: -71, transform: `rotate(${d})`, class: d % 90 ? 'deg' : 'deg main' }, { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d] ?? String(d / 10)));
  const line = (y, cls) => svg('text', { y, class: cls }); const hdg = line(-32, 'hdg'); const spd = line(8, 'spd'); const unit = line(22, 'unit'); const alt = line(44, 'alt');
  const gauges = GAUGES.map(gauge);
  const node = svg('svg', { viewBox: '-124 -118 248 238', class: 'compass', role: 'img', 'aria-label': 'Heading, speed, altitude, shields, boost and fuel' },
    svg('circle', { r: 96, class: 'ring' }), svg('circle', { r: 61, class: 'ring in' }), card, svg('path', { d: 'M0 -93 L5 -103 L-5 -103 Z', class: 'mark' }), ...gauges.flatMap((g) => g.parts), hdg, spd, unit, alt);
  return { node, update(f) {
    const v = f?.vehicle; const h = v?.heading ?? null; card.classList.toggle('unsent', h == null);
    card.setAttribute('transform', `rotate(${-(h ?? 0).toFixed(1)})`); set(hdg, h == null ? DASH : `${String(Math.round(h) % 360).padStart(3, '0')}°`);
    const [n, u] = v?.speed == null ? [DASH, ''] : v.speed < 1e4 ? [num(v.speed), 'm/s'] : distance(v.speed).split(' '); set(spd, n); set(unit, v?.speed >= 1e4 ? `${u}/s` : u);
    set(alt, !v ? '' : inSpace(v) ? 'SPACE' : v.altitude == null ? '' : `ALT ${altitude(v.altitude).join(' ')}`);
    gauges.forEach((g) => g.update(f));
  } };
}

// Readings: a label, then read(reading) => [value, note, needs attention]. Several views share these.
export const HULL = ['Hull', (f) => {
  const h = f.vehicle?.hull;
  return h == null ? [DASH, ''] : [`${pct(h)}%`, low('hull', h) ? 'Damaged' : h < 0.995 ? 'Worn' : 'Intact', low('hull', h)];
}];
export const SHIELDS = ['Shields', (f) => {
  const s = f.vehicle?.shields;
  return s?.level != null ? [`${pct(s.level)}%`, 'all sides', low('shields', s.level)] : [DASH, ''];
}];
export const HYDROGEN = ['Hydrogen', (f) => {
  const v = f.vehicle?.hydrogen;
  return v == null ? [DASH, ''] : [`${pct(v)}%`, 'fuel', low('hydrogen', v)];
}];
export const G_FORCE = ['G-force', (f) => { const v = f.vehicle; return [num(v?.g, 1), `max ${num(v?.gPeak, 1)}`, Math.abs(v?.g ?? 0) > HARD_G]; }];
export const CLIMB = ['Climb', (f) => { const v = f.vehicle?.climb; return v == null ? [DASH, ''] : [`${v > 0.5 ? '▲' : v < -0.5 ? '▼' : ''}${num(Math.abs(v))}`, 'm/s']; }];
export const GROUND = ['Ground', (f) => (inSpace(f.vehicle) ? [DASH, 'In space'] : altitude(f.vehicle?.groundHeight))];
export const BOOST = ['Boost', (f) => { const v = f.vehicle?.boost?.reserves; return v == null ? [DASH, ''] : [`${pct(v)}%`, 'left', low('boost', v)]; }];
export const QUANTUM_FUEL = ['Quantum', (f) => { const v = f.vehicle?.quantumFuel; return v == null ? [DASH, ''] : [`${pct(v)}%`, 'fuel', low('quantumFuel', v)]; }];
const READINGS = [G_FORCE, CLIMB, GROUND, HULL];
/** Beside a maker's own middle, which may show other things than the round compass does. */
const EIGHT = [HULL, SHIELDS, BOOST, HYDROGEN, QUANTUM_FUEL, G_FORCE, CLIMB, GROUND];
/** A reading may have a third part: the name of its place, when the player can change it (slots.js). */
export function tiles(defs) {
  const node = el('div', 'tls');
  const ups = defs.map(([label, read, slot]) => {
    const n = el('div', 'tl'); if (slot) n.dataset.slot = slot; const v = el('b'); const note = el('small'); n.append(el('span', '', label), v, note); node.append(n);
    return (f, session) => { const [a, b, hot] = f ? read(f, session) : [DASH, '']; set(v, a); set(note, b); n.classList.toggle('hot', Boolean(hot)); n.classList.toggle('unsent', a === DASH); };
  });
  return { node, update: (f, session) => ups.forEach((u) => u(f, session)) };
}

/** A maker's own warning lights: a tap on one opens the same view as in the shared row. */
function tappable(lights, open) {
  for (const [key, label, view] of WARNINGS) for (const n of view ? lights.node.querySelectorAll('.lamp') : []) {
    if (n.dataset.lamp !== key) continue;
    n.setAttribute('role', 'button'); n.tabIndex = 0; n.title = label; n.onclick = () => open(view); n.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) open(view); } };
  }
  return lights;
}

/**
 * keys: ready-made buttons, each { node, update, action }. open(view) shows another view on this screen.
 * own: the maker's pieces in the places of the shared ones: middle for the compass, top for the warning lights, pad for the buttons.
 * reads(list) puts the player's own readings in.
 */
export function compassView(keys, open, { middle = null, top = null, pad = null } = {}, reads = (r) => r) {
  const node = el('div', `fly${middle ? ' mine' : ''}${top ? ' topped' : ''}`);
  if (!pad) { pad = { node: el('div', 'pad'), update: (f) => keys.forEach((k) => k.update(f)) }; for (const k of keys) { k.node.prepend(icon(k.action)); pad.node.append(k.node); } }
  const parts = [top ? tappable(top, open) : warnings(open), tiles(reads(middle ? EIGHT : READINGS)), middle ?? dial(), pad];
  if (top) top.node.classList.add('flytop'); node.append(...parts.map((p) => p.node));
  return { node, update(f, alert) { parts.forEach((p) => p.update(f, p.node.classList.contains('tls') ? null : alert)); } };
}

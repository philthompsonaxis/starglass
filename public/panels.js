// The pictures of the views Power Management, Weapon Status and Quantum Travel, and their readings.
import { el, set, list, svg, clamp } from './shared.js';
import { DASH, pct, distance, clock, word } from './format.js';
import { HYDROGEN } from './compass.js';
import { DECOYS, NOISE } from './status.js';
import { low } from './limits.js';



/* ---- power ---- */
/** Label, name in the reading, box centre x and y, in the order drawn. The top three have a button. */
export const FED = [
  ['Engines', 'engines', -92, -78], ['Weapons', 'weapons', 0, -78], ['Shields', 'shields', 92, -78],
  ['Coolers', 'coolers', -92, 78], ['Life support', 'lifeSupport', -31, 78], ['Gravity', 'gravity', 31, 78], ['Sensors', 'sensors', 92, 78],
];
/** A warning light as a reading: the game sends how serious it is, not the cause. */
const light = (key) => (f) => {
  const s = f.vehicle?.lamps?.[key] ?? '';
  if (s.startsWith('major')) return ['Major', 'warning', true];
  if (s.startsWith('minor')) return ['Minor', 'warning', true];
  return s === 'off' ? ['Off', ''] : s === 'nominal' ? ['OK', 'no warning'] : [DASH, ''];
};
export function circuit() {
  const box = (label, x, y, w, small) => { const state = svg('text', { x, y: y + 10, class: 'ps' }); return { state, parts: [svg('rect', { x: x - w / 2, y: y - 15, width: w, height: 30, rx: 2 }), svg('text', { x, y: y - 1, class: small ? 'pn pn2' : 'pn' }, label), state] }; };
  const parts = FED.map(([label, field, x, y]) => {
    const b = box(label, x, y, y < 0 ? 74 : 59, y > 0); const from = Math.sign(x) * Math.min(18, Math.abs(x) / 4);
    const g = svg('g', {}, svg('path', { d: `M${from} ${Math.sign(y) * 18}V${Math.sign(y) * 40}H${x}V${y - Math.sign(y) * 15}` }), ...b.parts);
    return { g, update(p) { const v = p?.[field]; g.setAttribute('class', `fed${v == null ? ' unsent' : v ? '' : ' off'}`); set(b.state, v == null ? DASH : v ? 'On' : 'Off'); } };
  });
  const state = svg('text', { y: 15, class: 'ps' }); const plant = svg('g', {}, svg('circle', { r: 28 }), svg('text', { y: -4, class: 'pn pn2' }, 'Power'), svg('text', { y: 6, class: 'pn pn2' }, 'plant'), state);
  return { node: svg('svg', { viewBox: '-134 -108 268 216', class: 'compass circuit', role: 'img', 'aria-label': 'What the power plant is feeding' }, ...parts.map((p) => p.g), plant), update(f) {
    const p = f?.vehicle?.power; parts.forEach((x) => x.update(p)); plant.setAttribute('class', `plant${p?.plant == null ? ' unsent' : p.plant ? '' : ' off'}`); set(state, p?.plant == null ? DASH : p.plant ? 'On' : 'Off');
  } };
}
export const POWER = [
  ['Power', light('pwr')], ['Cooling', light('cool')],
  ['Running', (f) => { const p = f.vehicle?.power; if (!p) return [DASH, '']; const all = [p.plant, ...FED.map(([, k]) => p[k])].filter((x) => x != null); if (!all.length) return [DASH, '']; return [`${all.filter(Boolean).length} of ${all.length}`, 'systems']; }],
  HYDROGEN,
];

/* ---- weapons ---- */
export function guns() {
  const node = el('div', 'gunl'); const head = el('h3'); const rows = el('div', 'gunrows'); node.append(head, rows);
  return { node, update(f) {
    const w = f?.weapons; const all = w?.guns ?? [];
    set(head, !f ? '' : !w ? 'No weapon controls' : !all.length ? 'No guns fitted' : w.groupName ?? `Group ${w.group}`);
    rows.classList.toggle('many', all.length > 5); rows.classList.toggle('crowd', all.length > 8);
    list(rows, JSON.stringify(all), () => all.map((g) => {
      const r = el('div', `gun${!g.powered ? ' dead' : g.ready ? '' : ' wait'}`); const name = el('span', '', g.name);
      r.append(name, el('em', '', !g.powered ? 'No power' : g.ready ? 'Ready' : 'Wait')); if (!g.inGroup) r.append(el('small', '', 'Not in group')); return r;
    }));
  } };
}
export const WEAPONS = [
  ['Ready', (f) => { const all = f.weapons?.guns; return all?.length ? [`${all.filter((g) => g.ready).length} of ${all.length}`, 'guns'] : [DASH, '']; }],
  ['Mode', (f) => { const m = f.vehicle?.master; const n = { scm: 'SCM', navigation: 'NAV' }[m?.mode] ?? word(m?.mode); return [n, n === DASH ? '' : m.ready ? 'ship mode' : 'switching']; }],
  DECOYS, NOISE,
];

/* ---- quantum ---- */
/**
 * How far along a trip is. The game sends only the distance left, so the start is remembered here,
 * and only when it was seen: a page opened in the middle of a trip has no share to show.
 */
export function tripTracker() {
  let seen = false; let start = null; // seen: the ship was not yet travelling, so the start of this trip is known
  return (f) => {
    const q = f?.vehicle?.jump; const d = q?.distance;
    if (!q) { seen = false; start = null; return null; }
    if (q.state !== 'traveling') { seen = true; start = null; return null; }
    if (d == null) return null;
    if (seen) start = Math.max(start ?? 0, d);
    return start ? clamp(1 - d / start) : null;
  };
}
const trip = tripTracker(); let share = null;
/** Called for every frame, whichever view is open. */
export const followTrip = (f) => { share = trip(f); };

const DRIVE = { off: 'Drive off', idle: 'No trip set', aligning: 'Aligning', traveling: 'Traveling', cooldown: 'Cooling down' };
export function trajectory() {
  const ring = (r, cls) => svg('circle', { r, class: cls, pathLength: 100, transform: 'rotate(-90)' });
  const outer = ring(96, 'ra'); const inner = ring(80, 'rb'); const innerTrack = ring(80, 'rt'); const dot = svg('circle', { r: 6, class: 'rd' });
  const t = (x, y, cls) => svg('text', { x, y, class: cls }); const over = t(0, -40, 'qs'); const name = svg('text', { class: 'qn' }); const big = t(0, 22, 'qb'); const under = t(0, 42, 'qs');
  const sv = t(-28, 18, 'qv'); const cv = t(28, 18, 'qv'); const ready = svg('g', {}, sv, cv, svg('text', { x: -28, y: 30, class: 'qs sa' }, 'Spool'), svg('text', { x: 28, y: 30, class: 'qs sb' }, 'Calibration'));
  const fill = (c, v) => { c.style.strokeDasharray = `${clamp(v) * 100} 200`; c.style.visibility = v > 0 ? '' : 'hidden'; };
  // A long place name goes on two lines, split near its middle, and shrinks to stay inside the rings.
  let placed; const place = (text) => {
    if (text === placed) return; placed = text; let lines = [text];
    if (text.length > 16 && text.includes(' ')) { const cuts = [...text.matchAll(/ /g)].map((m) => m.index); const at = cuts.reduce((a, b) => (Math.abs(b - text.length / 2) < Math.abs(a - text.length / 2) ? b : a)); lines = [text.slice(0, at), text.slice(at + 1)]; }
    const size = Math.min(lines.length > 1 ? 12 : 16, 210 / Math.max(...lines.map((l) => l.length)));
    name.style.fontSize = `${size.toFixed(1)}px`; name.replaceChildren(...lines.map((l, i) => svg('tspan', { x: 0, y: lines.length > 1 ? -24 + i * 14 : -14 }, l)));
  };
  const node = svg('svg', { viewBox: '-126 -108 252 216', class: 'compass trip', role: 'img', 'aria-label': 'Quantum drive and trip' }, ring(96, 'rt'), innerTrack, outer, inner, dot, over, name, big, under, ready);
  return { node, update(f) {
    const q = f?.vehicle?.jump; const s = q?.state; const going = s === 'traveling'; const aligning = s === 'aligning';
    const label = q?.destination ?? '';
    set(over, label ? 'Going to' : ''); place(label || (q ? DRIVE[s] ?? DASH : f?.vehicle ? 'No quantum drive' : ''));
    node.classList.toggle('unsent', !q); ready.style.display = aligning ? '' : 'none'; innerTrack.style.display = inner.style.display = going ? 'none' : '';
    set(sv, `${pct(clamp(q?.spool))}%`); set(cv, `${pct(clamp(q?.calibration))}%`);
    set(big, going ? clock(q.eta) : ''); set(under, going ? (share == null ? 'to arrival' : `${pct(share)}% of the way`) : s === 'idle' ? 'Use the star map' : '');
    fill(outer, going ? share : aligning ? q.spool : 0); fill(inner, aligning ? q.calibration : 0);
    dot.style.display = going && share != null ? '' : 'none'; if (share != null) { const a = (share * 360 - 90) * Math.PI / 180; dot.setAttribute('cx', (96 * Math.cos(a)).toFixed(1)); dot.setAttribute('cy', (96 * Math.sin(a)).toFixed(1)); }
  } };
}
const later = 'shown in travel';
export const QUANTUM = [
  ['Drive', (f) => { const q = f.vehicle?.jump; if (!q) return [DASH, 'none']; return [q.state === 'cooldown' ? 'Cooling' : word(q.state), q.state === 'aligning' ? 'getting ready' : '']; }],
  ['Fuel', (f) => { const v = f.vehicle?.quantumFuel; return v == null ? [DASH, ''] : [`${pct(v)}%`, 'quantum', low('quantumFuel', v)]; }],
  ['Distance', (f) => { const d = f.vehicle?.jump?.distance; if (d == null) return [DASH, later]; const [v, u] = distance(d).split(' '); return [v, `${u} to go`]; }],
  ['Arrival', (f) => { const s = f.vehicle?.jump?.eta; return s == null ? [DASH, later] : [clock(s), s >= 3600 ? 'hr:min:sec' : 'min:sec']; }],
];
/** What a jump needs, as far as the game says: label, then [ready, words] or null when it says nothing. */
export const NEEDS = [
  ['NAV mode', (f) => { const m = f.vehicle?.master; return m?.mode ? [m.mode === 'navigation' && m.ready, m.mode !== 'navigation' ? 'Off' : m.ready ? 'On' : 'Switching'] : null; }],
  ['Quantum mode', (f) => { const m = f.me?.mode; return m ? [m === 'quantum_navigation', m === 'quantum_navigation' ? 'On' : 'Off'] : null; }],
  ['Drive', (f) => {
    const s = f.vehicle?.jump?.state; if (!s) return null; const l = f.vehicle.lamps?.qdrv ?? '';
    return /^(minor|major)/.test(l) ? [false, 'Warning'] : s === 'off' ? [false, 'Off'] : s === 'cooldown' ? [false, 'Cooling'] : [true, 'OK'];
  }],
];
export function needs() {
  const node = el('div', 'needs'); const from = el('b'); const place = el('div', 'need from'); place.append(el('span', '', 'You are at'), from);
  const ups = NEEDS.map(([label, read]) => {
    const n = el('div', 'need'); const mark = el('i'); const v = el('b'); mark.setAttribute('aria-hidden', 'true'); n.append(mark, el('span', '', label), v); node.append(n);
    return (f) => { const r = f ? read(f) : null; set(v, r ? r[1] : DASH); set(mark, r?.[0] ? '✓' : ''); n.classList.toggle('done', Boolean(r?.[0])); n.classList.toggle('unsent', !r); };
  });
  node.append(place); return { node, update(f) { ups.forEach((u) => u(f)); set(from, f?.me?.place ?? DASH); } };
}

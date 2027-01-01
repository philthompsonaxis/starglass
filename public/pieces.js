// The pieces a cockpit is built from. Each one is a self-contained gauge, readout or group of keys: it takes a reading
// (docs/READING.md) and gets its look from the style sheets, so it knows nothing about makers. A layout places them
// (layouts.js) and a maker picks some and may add its own (docs/COCKPITS.md).
//
// A piece is made with make(kit, options) and returns { node, update(reading, alert, session) }. The reading is null while
// there is nothing to show. min is the smallest room it needs, in rem: [width, height].
import * as dom from './shared.js';
import * as format from './format.js';
import { level, low, HARD_G } from './limits.js';
import { lampClass, shieldFaces } from './systems.js';
import { lamp } from './lamp.js';
import { shipShape, left } from './status.js';
import { DRIVE_PIECES } from './drive.js';
import { controlFor } from './mfd.js';
import { attempt, guarded } from './guard.js';
import { kindOf } from './kinds.js';

const { el, set, svg, clamp, list } = dom;
const { DASH, num, pct, altitude, distance, inSpace } = format;

export const velocity = (v) => (v == null ? DASH : v < 1e4 ? `${num(v)} m/s` : `${distance(v)}/s`);
/** Top of the speed bar in m/s. The game does not send a ship's top speed, so this is a round number above it. */
const barTop = (v) => [100, 250, 500, 1000, 2000].find((n) => v <= n) ?? 10 ** Math.ceil(Math.log10(v));

// ---- small parts ----------------------------------------------------------------------------
/** Several pieces in one box. */
export function group(cls, parts) { const node = el('div', cls); node.append(...parts.map((p) => p.node)); return { node, update: (f) => parts.forEach((p) => p.update(f)) }; }
export const line = ([label, read]) => { const node = el('div', 'line'); const v = el('b'); node.append(el('span', '', label), v); return { node, update: (f) => set(v, f ? read(f) : DASH) }; };

/** A key for one control of mfd.js. wire comes from screen.js: the only place that can send anything to the game. */
export function button(def, wire, cls = 'mkey') {
  const b = el('button', `${cls}${def.confirm ? ' risk' : ''}`); const sub = el('small');
  if (def.slot) b.dataset.slot = def.slot; // a place the player can change (slots.js)
  b.append(el('span', '', def.label), sub); b.dataset.kind = kindOf(def);
  if (/\b(mkey|rocker)\b/.test(cls) && b.dataset.kind !== 'action') b.append(el('i', 'km')); // the light of a switch or a mode (kinds.css); a maker's own toggles have one already
  return { node: b, update: wire(b, def, sub) };
}

/** Everything a maker's own piece may use, so that a maker's file needs no imports. */
export function createKit({ wire, maker, layout, craft, ask = () => {} }) {
  const kit = {
    maker, layout, craft, wire, ask, el, svg, set, show: dom.show, list, clamp, format, level, low, HARD_G, group, line, lamp, lampClass, shieldFaces,
    /** One of the app's own controls by the name of its command, with another label if need be. There are no others. */
    control: controlFor,
    /** A key that presses a control, in the shape of a class: { node, update }. */
    key: (def, cls) => button(def, wire, cls),
    /** A shared piece, or one of the maker's own, by name. */
    piece(name, options = {}) {
      const own = maker?.cockpit?.pieces?.[name]; const where = `${maker?.file ?? 'plain'}, ${name}`;
      const made = own && attempt(where, () => own(kit, options)); if (made) return guarded(where, made);
      if (!Object.hasOwn(PIECES, name)) throw new Error(`There is no piece called ${name}.`);
      return guarded(where, PIECES[name].make(kit, options));
    },
  };
  return kit;
}

// ---- displays ------------------------------------------------------------------------------
function guns() {
  const node = el('div', 'guns'); const head = el('h3'); const rows = el('ul'); const cm = el('div', 'cms');
  node.append(head, rows, cm);
  return { node, update(f) {
    const w = f?.weapons;
    set(head, w ? `${w.group}. ${w.groupName ?? 'Group'}` : f ? 'No weapon controls' : '');
    const all = w?.guns ?? [];
    list(rows, JSON.stringify(all), () => all.map((g) => {
      const li = el('li', !g.powered ? 'off' : g.ready ? 'ready' : 'wait');
      const box = el('i', g.inGroup ? 'in' : ''); box.title = g.inGroup ? 'In the active group' : 'Not in the active group';
      li.append(el('span', '', g.name), el('b', '', !g.powered ? 'No power' : g.ready ? 'Ready' : 'Wait'), box);
      return li;
    }));
    set(cm, w ? `Decoy ${num(w.decoys)}   Noise ${num(w.noise)}` : '');
  } };
}

/** Four shield plates around your ship, or around the maker's general shape when there is no drawing of it. */
function silhouette({ craft: { plates: PLATES, at: AT, body } }) {
  const plates = PLATES.map((d) => svg('path', { d, class: 'plate' }));
  const texts = AT.map(([x, y]) => svg('text', { x, y, class: 'ptext' }));
  const hull = shipShape(94, body);
  const pic = svg('svg', { viewBox: '-112 -100 224 204', role: 'img', 'aria-label': 'Shield sides and hull' }, ...plates, hull.node, ...texts);
  const node = el('div', 'self'); const side = el('div', 'hullbox'); const val = el('b'); const facts = el('div', 'facts');
  const lines = [['Decoys', (f) => left('decoys')(f)[0]], ['Noise', (f) => left('noise')(f)[0]], ['Shields', (f) => (f.vehicle?.shields?.level != null ? `${pct(f.vehicle.shields.level)}%` : DASH)]].map(line);
  side.append(el('span', '', 'Hull'), val, el('small', '', 'of 100'));
  facts.append(...lines.map((l) => l.node)); node.append(side, pic, facts);
  return { node, update(f) {
    hull.update(f); const h = f?.vehicle?.hull; set(val, pct(h)); node.dataset.hull = level('hull', h);
    shieldFaces(f?.vehicle?.shields).forEach((v, i) => { plates[i].style.setProperty('--v', clamp(v)); plates[i].setAttribute('class', `plate ${v == null ? 'none' : level('shields', v)}`); texts[i].textContent = v == null ? '' : pct(v); });
    lines.forEach((l) => l.update(f));
  } };
}

// ---- warnings, dials and the strip ------------------------------------------------------------
const COLUMNS = [['pwr', 'wpn', 'thr', 'shld', 'cool'], ['qdrv', 'radr', 'prox', 'hit', 'misl']];
const column = (cls, keys, lamps) => { const c = el('div', cls); for (const k of keys) { const l = lamp(k); c.append(l.node); lamps.push(l.update); } return c; };
/** The heading as text, and a compass card turned to it. Without one the card fades: it points nowhere. */
const degrees = (h) => (h == null ? DASH : `${String(Math.round(h) % 360).padStart(3, '0')}°`);
const turn = (card, h) => { card.classList.toggle('unsent', h == null); card.setAttribute('transform', `rotate(${-(h ?? 0).toFixed(1)})`); };
/** A flat scanner ring with the readings below it. With sides, the warnings stand in a column on each side. */
function ring(kit, { flat = 0.8, sides = false, keys = [] }) {
  const node = el('div', 'centre flat'); const msg = el('p', 'message'); msg.setAttribute('role', 'status');
  const lamps = []; const cols = sides ? COLUMNS.map((defs) => column('panel', defs, lamps)) : [];
  const card = svg('g', { class: 'card' });
  for (let d = 0; d < 360; d += 6) card.append(svg('line', { x1: 0, x2: 0, y1: -100, y2: d % 30 ? -97 : -91, transform: `rotate(${d})`, class: d % 30 ? 'tick' : 'tick big' }));
  for (const [t, d] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) card.append(svg('text', { x: 0, y: -74, transform: `rotate(${d})`, class: 'deg main' }, t));
  const dial = svg('svg', { viewBox: `-104 ${-104 * flat} 208 ${208 * flat}`, class: 'compass', role: 'img', 'aria-label': 'Heading' }, svg('g', { transform: `scale(1 ${flat})` }, svg('circle', { r: 100, class: 'ring' }), svg('circle', { r: 60, class: 'ring in' }), card), svg('path', { d: 'M0 -7 L5 5 L-5 5 Z', class: 'mark' }));
  const read = el('div', 'reads'); const spd = el('strong'); const hdg = el('span'); const alt = el('span'); read.append(spd, hdg, alt);
  const pads = keys.map((d) => kit.key(d)); const row = el('div', 'mkeys ckeys'); row.append(...pads.map((k) => k.node));
  node.append(msg, ...cols, dial, read, row);
  return { node, update(f, alert) {
    const v = f?.vehicle;
    set(msg, alert?.text ?? v?.name ?? ''); node.dataset.level = alert?.level ?? '';
    lamps.forEach((l) => l(v?.lamps));
    const a = altitude(v?.altitude);
    turn(card, v?.heading); set(spd, velocity(v?.speed)); set(hdg, degrees(v?.heading)); set(alt, inSpace(v) ? 'Space' : a[0] === DASH ? DASH : a.join(' '));
    pads.forEach((k) => k.update(f));
  } };
}
function lampRow() {
  const lamps = []; const node = el('div', 'lamprow'); node.append(...COLUMNS.map((defs) => column('panel', defs, lamps)));
  return { node, update: (f) => lamps.forEach((l) => l(f?.vehicle?.lamps)) };
}
/** The readings strip of a ship. */
function hud() {
  const node = el('div', 'hud'); const ups = [];
  const flags = (defs) => { const g = el('div', 'flags'); for (const [label, read] of defs) { const x = el('span', '', label); g.append(x); ups.push((f) => { const v = (f && read(f)) ?? null; x.className = v == null ? 'unsent' : v ? 'on' : ''; }); } return g; };
  const pair = (cls, ...reads) => { const g = el('div', `pair ${cls}`); for (const [r, limit, amount] of reads) { const x = el('span'); g.append(x); ups.push((f) => { set(x, f ? r(f) : DASH); if (limit) x.dataset.level = level(limit, f && amount(f)); }); } return g; };
  const gauge = (cls, read, label, limit) => { const g = el('div', `hbar ${cls}`); const i = el('i'); const t = el('small'); g.append(i, t); ups.push((f) => { const v = (f && read(f)) ?? null; i.style.setProperty('--v', clamp(v)); g.classList.toggle('unsent', v == null); if (limit) g.dataset.level = level(limit, v); set(t, v == null ? '' : label(f)); }); return g; };
  const settings = (f) => f.vehicle?.settings; const pace = (f) => (f.vehicle?.speed == null ? null : Math.abs(f.vehicle.speed)); const boost = (f) => f.vehicle?.boost?.reserves; const hydrogen = (f) => f.vehicle?.hydrogen; const down = (v) => (v == null ? null : v === 'deployed');
  node.append(
    flags([['CPLD', (f) => settings(f)?.coupled], ['ESP', (f) => settings(f)?.esp], ['GMBL', (f) => f.weapons?.aim.gimbalsLocked]]),
    pair('modes', [(f) => ({ scm: 'SCM', navigation: 'NAV', stealth: 'STL' })[f.vehicle?.master?.mode] ?? DASH], [(f) => ({ flight: 'FLT', combat: 'GUN', missile: 'MSL', scanning: 'SCAN', mining: 'MINE', salvage: 'SALV', refuel: 'FUEL', quantum_navigation: 'QTM' })[f.me?.mode] ?? DASH]),
    gauge('speed', (f) => (pace(f) == null ? null : pace(f) / barTop(pace(f))), (f) => velocity(barTop(pace(f)))),
    pair('big', [(f) => velocity(f.vehicle?.speed)], [(f) => `${num(f.vehicle?.g, 1)} G`]),
    pair('big right', [(f) => `AB ${pct(boost(f))}%`, 'boost', boost], [(f) => `H ${pct(hydrogen(f))}%`, 'hydrogen', hydrogen]),
    gauge('boost', boost, () => 'Boost', 'boost'),
    pair('cm', [(f) => `Decoy ${num(f.weapons?.decoys)}`], [(f) => `Noise ${num(f.weapons?.noise)}`]),
    flags([['VTOL', (f) => down(f.vehicle?.vtol)], ['GEAR', (f) => down(f.vehicle?.gear)], ['GSAF', (f) => settings(f)?.gSafe]]),
  );
  return { node, update: (f) => ups.forEach((u) => u(f)) };
}
const PANEL = ['pwr', 'wpn', 'thr', 'shld', 'prox', 'qdrv', 'radr', 'misl', 'cool', 'hit'];
/** Warnings above a round compass with the speed and height in its middle. */
function dial(kit, { keys = [] }) {
  const node = el('div', 'centre'); const msg = el('p', 'message'); msg.setAttribute('role', 'status'); const lamps = []; const panel = column('panel', PANEL, lamps);
  const card = svg('g', { class: 'card' });
  for (let d = 0; d < 360; d += 5) card.append(svg('line', { x1: 0, x2: 0, y1: -97, y2: d % 30 ? -93 : -88, transform: `rotate(${d})`, class: d % 30 ? 'tick' : 'tick big' }));
  for (let d = 0; d < 360; d += 30) card.append(svg('text', { x: 0, y: -76, transform: `rotate(${d})`, class: d % 90 ? 'deg' : 'deg main' }, { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d] ?? String(d / 10)));
  const hdg = svg('text', { y: -34, class: 'hdg' }); const spd = svg('text', { y: 6, class: 'spd' }); const unit = svg('text', { y: 21, class: 'unit' }); const alt = svg('text', { y: 43, class: 'alt' });
  const face = svg('svg', { viewBox: '-108 -108 216 216', class: 'compass', role: 'img', 'aria-label': 'Heading, speed and altitude' }, svg('circle', { r: 101, class: 'ring' }), svg('circle', { r: 66, class: 'ring in' }), card, svg('path', { d: 'M0 -100 L5 -108 L-5 -108 Z', class: 'mark' }), hdg, spd, unit, alt);
  const pads = keys.map((d) => kit.key(d)); const row = el('div', 'mkeys ckeys'); row.append(...pads.map((k) => k.node));
  node.append(el('i', 'amber'), msg, panel, face, row);
  return { node, update(f, alert) {
    const v = f?.vehicle;
    set(msg, alert?.text ?? v?.name ?? ''); node.dataset.level = alert?.level ?? '';
    lamps.forEach((l) => l(v?.lamps));
    turn(card, v?.heading); set(hdg, degrees(v?.heading));
    const [n, u] = velocity(v?.speed).split(' '); set(spd, n); set(unit, u ?? '');
    const a = altitude(v?.altitude); set(alt, a[0] === DASH ? '' : `ALT ${a.join(' ')}`); pads.forEach((k) => k.update(f));
  } };
}


/** Every shared piece. title is for people; make builds it. */
export const PIECES = {
  strip: { title: 'Flight readings strip', min: [60, 4], make: hud },
  dial: { title: 'Round compass with warnings', min: [18, 26], make: dial },
  ring: { title: 'Flat scanner ring', min: [18, 22], make: ring },
  lampRow: { title: 'Warning lights in a row', min: [40, 2.4], make: lampRow },
  guns: { title: 'Guns and countermeasures', min: [22, 14], make: guns },
  self: { title: 'Shield sides and hull', min: [22, 20], make: (kit, options) => silhouette(options) },
  ...DRIVE_PIECES,
};

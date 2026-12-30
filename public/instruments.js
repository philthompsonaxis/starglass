// The read-only displays on the touch pages. Each builder returns { node, update(reading) }.
import { el, set, list, svg, clamp } from './shared.js';
import { DASH, num, pct, altitude, distance, speed, clock, word } from './format.js';
import { shieldFaces } from './systems.js';
import { hologram } from './hologram.js';
import { level } from './limits.js';

const polar = (r, deg) => { const a = ((deg - 90) * Math.PI) / 180; return `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`; };
/** An arc from a to b degrees. With sides, it follows a polygon instead of a circle. */
function arc(r, a, b, sides = 0) {
  if (!sides) return `M${polar(r, a)} A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${polar(r, b)}`;
  const step = 360 / sides; const off = step / 2;
  if (sides === 4) r *= 1.34; // a square's flat sides sit closer in, so draw it larger
  const at = (d) => { const u = ((((d - off) % step) + step) % step) - step / 2; return polar((r * Math.cos(Math.PI / sides)) / Math.cos((u * Math.PI) / 180), d); };
  const stops = [a, b];
  for (let d = Math.ceil((a - off) / step) * step + off; d < b; d += step) if (d > a) stops.push(d);
  return `M${stops.sort((x, y) => x - y).map(at).join(' L')}`;
}
const loopPath = (r, sides) => (sides ? `${arc(r, 0, 360, sides)} Z` : `M0 ${-r} A${r} ${r} 0 1 1 0 ${r} A${r} ${r} 0 1 1 0 ${-r}`);
/** Top of the speed scale in km/h: the next round number above the current speed. */
export const speedTop = (kmh) => [500, 1000, 2500, 5000].find((n) => kmh <= n) ?? 10 ** Math.ceil(Math.log10(kmh));

/** Label and value rows. defs: [label, reading => text] */
function readouts(defs, cls = '') {
  const node = el('dl', `readouts ${cls}`);
  const rows = defs.map(([label, read]) => {
    const d = el('div');
    const v = el('dd');
    d.append(el('dt', '', label), v);
    node.append(d);
    return (f) => set(v, read(f));
  });
  return { node, update: (f) => rows.forEach((r) => r(f)) };
}

/** Segmented bars. defs: [label, reading => 0..1 or null, name in limits.js] */
function bars(defs) {
  const node = el('div', 'bars');
  const rows = defs.map(([label, read, limit]) => {
    const row = el('div', 'bar');
    const track = el('i');
    const val = el('b');
    row.append(el('span', '', label), track, val);
    node.append(row);
    return (f) => {
      const v = read(f);
      row.className = `bar ${v == null ? 'none' : limit ? level(limit, v) : ''}`;
      track.style.setProperty('--v', `${clamp(v) * 100}%`);
      set(val, v == null ? DASH : `${pct(v)}%`);
    };
  });
  return { node, update: (f) => rows.forEach((r) => r(f)) };
}

const heading = (f) => f.vehicle?.heading ?? 0;
/** Without a heading the card fades, as in the cockpits: it points nowhere. */
const fade = (f, ...parts) => { for (const p of parts) p.style.opacity = f.vehicle?.heading == null ? '.25' : ''; };
const hdgText = (f) => (f.vehicle?.heading == null ? DASH : `${String(Math.round(heading(f)) % 360).padStart(3, '0')}°`);
const dialNode = (label, ...kids) => { const node = el('div', 'dial'); node.append(svg('svg', { viewBox: '-104 -104 208 208', role: 'img', 'aria-label': label }, ...kids)); return node; };
const kmh = (f) => Math.abs(f.vehicle?.speed ?? 0) * 3.6;
const CARDINALS = [['N', 0], ['E', 90], ['S', 180], ['W', 270]];

/** Heading and speed, in one of four styles picked by the theme. */
const HEADING = {
  // A turning compass card inside counter-turning rings.
  ring({ sides }) {
    const card = svg('g');
    for (let d = 0; d < 360; d += 10) card.append(svg('path', { d: `M${polar(84, d)} L${polar(d % 30 ? 79 : 73, d)}`, class: d % 30 ? 'tick' : 'tick major' }));
    for (const [t, d] of CARDINALS) card.append(svg('text', { transform: `rotate(${d}) translate(0 -59)`, class: 'point' }, t));
    const outer = svg('path', { d: loopPath(sides ? 98 : 91, sides), class: 'ring cuts' }); const dots = svg('circle', { r: 51, class: 'ring dots' });
    const spd = svg('text', { y: 8, class: 'huge' }); const hdg = svg('text', { y: -25, class: 'tiny' });
    const node = dialNode('Compass and speed', svg('path', { d: loopPath(98, sides), class: 'ring lit' }), svg('path', { d: loopPath(98, sides), class: 'ring' }), outer, svg('circle', { r: 48, class: 'well' }), dots, card, svg('path', { d: 'M0 -90 L-7 -103 L7 -103 Z', class: 'solid' }), hdg, spd, svg('text', { y: 27, class: 'tiny' }, 'km/h'));
    return { node, update(f) {
      const h = heading(f); fade(f, card);
      card.setAttribute('transform', `rotate(${-h.toFixed(1)})`); dots.setAttribute('transform', `rotate(${(h * 2).toFixed(1)})`); if (!sides) outer.setAttribute('transform', `rotate(${(h * 0.7).toFixed(1)})`);
      set(spd, speed(f.vehicle?.speed)); set(hdg, hdgText(f));
    } };
  },
  // A speed gauge that rescales itself.
  gauge({ sides }) {
    const fill = svg('path', { class: 'arc fill' }); const lit = svg('path', { class: 'lit-arc' }); const needle = svg('path', { d: 'M0 -50 L-4 -56 L0 -74 L4 -56 Z', class: 'solid' });
    const ticks = svg('g'); for (let i = 0; i <= 20; i++) ticks.append(svg('path', { d: `M${polar(77, -135 + i * 13.5)} L${polar(i % 5 ? 73 : 67, -135 + i * 13.5)}`, class: i % 5 ? 'tick' : 'tick major' }));
    const spd = svg('text', { y: 10, class: 'huge' }); const hdg = svg('text', { y: 62, class: 'mid' }); const top = svg('text', { x: 66, y: 94, class: 'tiny' });
    const node = dialNode('Speed gauge and heading', lit, svg('path', { d: arc(88, -135, 135, sides), class: 'arc' }), fill, ticks, needle, spd, svg('text', { y: 28, class: 'tiny' }, 'km/h'), hdg, svg('text', { y: 80, class: 'tiny' }, 'Heading'), svg('text', { x: -66, y: 94, class: 'tiny' }, '0'), top);
    return { node, update(f) {
      const v = kmh(f); const max = speedTop(v); const a = Math.min(1, v / max) * 270 - 135; const d = a < -133 ? '' : arc(88, -135, a, sides);
      fill.setAttribute('d', d); lit.setAttribute('d', d); needle.setAttribute('transform', `rotate(${a.toFixed(1)})`);
      set(top, max >= 1e4 ? `10^${Math.round(Math.log10(max))}` : num(max)); set(spd, speed(f.vehicle?.speed)); set(hdg, hdgText(f));
    } };
  },
  // A sliding heading tape over a big speed number.
  tape() {
    const tape = svg('g'); const X = 1.5;
    for (let d = -90; d < 450; d += 5) tape.append(svg('path', { d: `M${d * X} -88 v${d % 30 ? (d % 10 ? 6 : 11) : 17}`, class: d % 30 ? 'tick' : 'tick major' }));
    for (let d = -90; d < 450; d += 30) { const q = (d + 360) % 360; tape.append(svg('text', { x: d * X, y: -54, class: 'point' }, CARDINALS.find(([, c]) => c === q)?.[0] ?? String(q / 10).padStart(2, '0'))); }
    const spd = svg('text', { y: 33, class: 'giant' }); const hdg = svg('text', { y: -14, class: 'mid' }); const top = svg('text', { x: 96, y: 92, class: 'tiny', style: 'text-anchor:end' });
    const fill = svg('path', { class: 'arc fill', style: 'stroke-width:14' }); const lit = svg('path', { class: 'lit-arc' });
    const view = svg('svg', { x: -100, y: -98, width: 200, height: 52, viewBox: '-100 -98 200 52' }, tape);
    const node = dialNode('Heading tape and speed', svg('rect', { x: -100, y: -98, width: 200, height: 52, class: 'well' }), svg('path', { d: 'M-100 -46 H100 M-100 -98 H100', class: 'ring lit' }), svg('path', { d: 'M-100 -46 H100 M-100 -98 H100', class: 'ring' }), view, svg('path', { d: 'M0 -46 L-7 -36 L7 -36 Z', class: 'solid' }), hdg, spd, svg('text', { y: 50, class: 'tiny' }, 'km/h'), lit, svg('path', { d: 'M-98 68 H98', class: 'arc', style: 'stroke-width:14' }), fill, svg('text', { x: -96, y: 92, class: 'tiny', style: 'text-anchor:start' }, '0'), top);
    return { node, update(f) {
      fade(f, tape); const v = kmh(f); const max = speedTop(v); const x = -98 + 196 * Math.min(1, v / max); const d = x > -96 ? `M-98 68 H${x.toFixed(1)}` : '';
      tape.setAttribute('transform', `translate(${(-(heading(f) % 360) * X).toFixed(1)})`); fill.setAttribute('d', d); lit.setAttribute('d', d);
      set(hdg, hdgText(f)); set(spd, speed(f.vehicle?.speed)); set(top, max >= 1e4 ? `10^${Math.round(Math.log10(max))}` : num(max));
    } };
  },
  // A wire globe that turns with the heading.
  orb({ sides }) {
    const lines = [0, 30, 60, 90, 120, 150].map(() => svg('ellipse', { ry: 84, class: 'wire' }));
    const lat = [-56, -28, 0, 28, 56].map((y) => { const r = Math.sqrt(84 * 84 - y * y); return svg('ellipse', { cy: y, rx: r, ry: r * 0.12, class: 'wire' }); });
    const points = CARDINALS.map(([t, d]) => [svg('text', { y: -34, class: 'mid' }, t), d]);
    const spd = svg('text', { y: 12, class: 'huge' }); const hdg = svg('text', { y: 52, class: 'point' });
    const node = dialNode('Heading globe and speed', svg('path', { d: loopPath(97, sides), class: 'ring lit' }), svg('path', { d: loopPath(97, sides), class: 'ring cuts' }), svg('circle', { r: 84, class: 'ring' }), ...lat, ...lines, svg('ellipse', { cy: 12, rx: 62, ry: 30, class: 'well' }), ...points.map((p) => p[0]), spd, svg('text', { y: 28, class: 'tiny' }, 'km/h'), hdg, svg('path', { d: 'M0 -80 L-7 -93 L7 -93 Z', class: 'solid' }));
    return { node, update(f) {
      const h = heading(f); fade(f, ...points.map((p) => p[0]));
      lines.forEach((l, i) => l.setAttribute('rx', Math.abs(84 * Math.sin(((i * 30 - h) * Math.PI) / 180)).toFixed(1)));
      for (const [t, d] of points) { const a = ((d - h) * Math.PI) / 180; t.setAttribute('x', (72 * Math.sin(a)).toFixed(1)); t.setAttribute('opacity', Math.max(0, Math.cos(a)).toFixed(2)); }
      set(spd, speed(f.vehicle?.speed)); set(hdg, hdgText(f));
    } };
  },
};

function holo(theme) {
  const node = el('div', 'holo'); const canvas = el('canvas');
  canvas.setAttribute('aria-hidden', 'true'); node.append(canvas);
  return { node, canvas, draw: hologram(theme.hull), update() {} };
}

function ringPair(defs, { sides }) {
  // Two facing arcs, filled from the bottom.
  const parts = defs.map(([label, read, limit], n) => {
    const [a, b] = n ? [15, 165] : [195, 345];
    const fill = svg('path', { class: 'arc fill' });
    const lit = svg('path', { class: 'lit-arc' });
    const val = svg('text', { x: n ? 34 : -34, y: 2, class: 'big' });
    return { a, b, n, fill, lit, val, read, limit, nodes: [lit, svg('path', { d: arc(90, a, b, sides), class: 'arc' }), fill, val, svg('text', { x: n ? 34 : -34, y: 24, class: 'tiny' }, label)] };
  });
  const node = el('div', 'dial');
  node.append(svg('svg', { viewBox: '-104 -104 208 208', role: 'img', 'aria-label': defs.map((d) => d[0]).join(' and ') }, ...parts.flatMap((p) => p.nodes)));
  return { node, update(f) {
    for (const p of parts) {
      const v = p.read(f);
      const c = clamp(v);
      const span = (p.b - p.a) * c;
      const d = c < 0.01 ? '' : p.n ? arc(90, p.b - span, p.b, sides) : arc(90, p.a, p.a + span, sides);
      p.fill.setAttribute('d', d); p.lit.setAttribute('d', d); p.lit.setAttribute('class', `lit-arc ${level(p.limit, v)}`);
      p.fill.setAttribute('class', `arc fill ${level(p.limit, v)}`);
      set(p.val, v == null ? DASH : `${pct(v)}%`);
    }
  } };
}

function shields({ sides }) {
  const spans = [[-38, 38], [142, 218], [232, 308], [52, 128]];
  const shape = spans.map(([a, b]) => arc(88, a, b, sides));
  const faces = shape.map((d) => svg('path', { d, class: 'arc' }));
  const lit = shape.map((d) => svg('path', { d, class: 'lit-arc' }));
  const labels = [[0, -58], [0, 70], [-58, 6], [58, 6]].map(([x, y]) => svg('text', { x, y, class: 'mid' }));
  const hull = svg('text', { y: 8, class: 'big' });
  const node = el('div', 'dial');
  node.append(svg('svg', { viewBox: '-104 -104 208 208', role: 'img', 'aria-label': 'Shield faces and hull' }, svg('path', { d: loopPath(40, sides), class: 'ring dots' }), ...lit, ...faces, ...labels, hull, svg('text', { y: 26, class: 'tiny' }, 'Hull')));
  return { node, update(f) {
    const s = f.vehicle;
    shieldFaces(s?.shields).forEach((v, n) => {
      faces[n].setAttribute('class', `arc ${v == null ? 'gone' : v < 0.02 ? '' : `fill ${level('shields', v)}`}`);
      lit[n].setAttribute('opacity', v == null ? 0 : (v * 0.4).toFixed(2)); lit[n].setAttribute('class', `lit-arc ${level('shields', v)}`);
      set(labels[n], v == null ? '' : pct(v));
    });
    set(hull, s?.hull == null ? DASH : `${pct(s.hull)}%`);
  } };
}

/** Which power groups are live, drawn as a bus with a drop to each group. */
function bus() {
  const GROUPS = [['Engines', 'engines'], ['Weapons', 'weapons'], ['Shields', 'shields'], ['Emitters', 'emitters'], ['Coolers', 'coolers'], ['Sensors', 'sensors'], ['Gravity', 'gravity'], ['Life support', 'lifeSupport']];
  const node = el('div', 'bus');
  const plant = el('div', 'cell plant');
  const plantText = el('b');
  plant.append(el('span', '', 'Powerplants'), plantText);
  const grid = el('div', 'drops');
  const cells = GROUPS.map(([label, key]) => {
    const c = el('div', 'cell');
    const t = el('b');
    c.append(el('span', '', label), t);
    grid.append(c);
    return (p) => { c.classList.toggle('live', Boolean(p?.[key])); set(t, p?.[key] == null ? DASH : p[key] ? 'On' : 'Off'); };
  });
  node.append(plant, grid);
  return { node, update(f) {
    const p = f.vehicle?.power;
    plant.classList.toggle('live', Boolean(p?.plant)); node.classList.toggle('live', Boolean(p?.plant));
    set(plantText, p?.plant == null ? DASH : p.plant ? 'Online' : 'Offline');
    cells.forEach((c) => c(p));
  } };
}

function guns() {
  const node = el('div', 'guns');
  const head = el('h2'); const rows = el('ul'); const cms = el('dl', 'readouts');
  node.append(head, rows, cms);
  return { node, update(f) {
    const w = f.weapons;
    set(head, w?.groupName ?? 'Weapons');
    list(rows, JSON.stringify(w?.guns ?? []), () => (w?.guns ?? []).map((x) => {
      const li = el('li', x.ready ? 'live' : '');
      li.append(el('span', '', x.name), el('b', '', !x.powered ? 'No power' : x.ready ? 'Ready' : 'Wait'));
      return li;
    }));
    list(cms, w ? `${w.decoys}/${w.noise}` : '', () => (w ? [['Decoys', w.decoys], ['Noise', w.noise]] : []).map(([l, n]) => { const d = el('div'); d.append(el('dt', '', l), el('dd', '', num(n))); return d; }));
  } };
}

function quantum() {
  const node = el('div', 'quantum');
  const st = el('p', 'state'); const dest = el('p', 'dest');
  const r = readouts([['Arrival', (f) => clock(f.vehicle?.jump?.eta)], ['Distance', (f) => distance(f.vehicle?.jump?.distance)], ['Speed', (f) => `${speed(f.vehicle?.speed)} km/h`]]);
  const b = bars([['Spool', (f) => f.vehicle?.jump?.spool], ['Calibration', (f) => f.vehicle?.jump?.calibration]]);
  node.append(st, dest, r.node, b.node);
  return { node, update(f) {
    const q = f.vehicle?.jump;
    set(st, q ? word(q.state) : 'No quantum drive');
    set(dest, q?.destination ?? (q ? 'No destination' : ''));
    r.update(f); b.update(f);
  } };
}

function opMode() {
  const node = el('div', 'quantum');
  const m = el('p', 'dest');
  node.append(el('p', 'state', 'Operator mode'), m);
  return { node, update: (f) => set(m, word(f.me?.mode)) };
}

export const INSTRUMENTS = {
  compass: (t) => HEADING[t.dial](t), holo, shields, bus, guns, quantum, mode: opMode,
  fuel: (t) => ringPair([['Hydrogen', (f) => f.vehicle?.hydrogen, 'hydrogen'], ['Quantum', (f) => f.vehicle?.quantumFuel, 'quantumFuel']], t),
  flight: () => readouts([
    ['Altitude', (f) => altitude(f.vehicle?.altitude).join(' ')], ['Ground', (f) => altitude(f.vehicle?.groundHeight).join(' ')],
    ['Climb', (f) => `${num(f.vehicle?.climb)} m/s`], ['G', (f) => num(f.vehicle?.g, 1)],
    ['Peak G', (f) => num(f.vehicle?.gPeak, 1)], ['Boost', (f) => `${pct(f.vehicle?.boost?.reserves)}%`],
  ]),
  hover: () => readouts([
    ['Speed', (f) => `${speed(f.vehicle?.speed)} km/h`], ['Ground', (f) => altitude(f.vehicle?.groundHeight).join(' ')],
    ['Climb', (f) => `${num(f.vehicle?.climb)} m/s`], ['Air density', (f) => num(f.vehicle?.airDensity, 2)],
  ]),
  condition: () => bars([
    ['Shields', (f) => f.vehicle?.shields?.level, 'shields'], ['Hull', (f) => f.vehicle?.hull, 'hull'],
    ['Hydrogen', (f) => f.vehicle?.hydrogen, 'hydrogen'], ['Quantum', (f) => f.vehicle?.quantumFuel, 'quantumFuel'],
  ]),
  access: () => readouts([
    ['Doors', (f) => word(f.vehicle?.doors)], ['Locks', (f) => word(f.vehicle?.locks)],
    ['Gear', (f) => word(f.vehicle?.gear)], ['Landed', (f) => { const v = f.vehicle?.landed; return v == null ? DASH : v ? 'Yes' : 'No'; }],
  ], 'large'),
  vitals: () => bars([
    ['Health', (f) => f.vitals?.health, 'health'], ['Oxygen', (f) => f.vitals?.oxygen, 'oxygen'],
    ['Hunger', (f) => f.vitals?.hunger, 'hunger'], ['Thirst', (f) => f.vitals?.thirst, 'thirst'],
  ]),
  surroundings: () => readouts([
    ['Place', (f) => f.me?.place ?? DASH], ['Law', (f) => f.me?.law ?? (f.me?.place ? 'None' : DASH)],
    ['Heart rate', (f) => `${num(f.vitals?.heartRate)} bpm`], ['Body', (f) => `${num(f.vitals?.bodyTemperature, 1)} °C`],
    ['Outside', (f) => `${num(f.outside?.temperature)} °C`], ['Air', (f) => { const safe = f.outside?.breathable; return safe == null ? DASH : safe ? 'Breathable' : 'Unsafe'; }],
  ]),
};

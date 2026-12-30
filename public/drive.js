// The pieces of the ground and hover layouts. Each has two faces: with the vehicle's readings, and without them, which is
// what the game sends for a ground vehicle today. The change happens by itself when readings start to arrive.
// A reading the game did not send is left out: no dash, no zero, no guess.
import { el, set, show, svg, clamp } from './shared.js';
import { DASH, num, pct, altitude, speed, clock, word } from './format.js';
import { icon } from './icons.js';
import { lamp } from './lamp.js';
import { level } from './limits.js';

const percent = (v) => (v == null ? null : `${pct(v)}%`);
/** A round number above the fastest this vehicle has gone, in km/h. The game does not send a top speed. */
export const dialTop = (kmh) => [100, 200, 400, 800, 1600].find((n) => kmh <= n) ?? 10 ** Math.ceil(Math.log10(kmh));
const heading = (v) => (v.heading == null ? null : `${String(Math.round(v.heading) % 360).padStart(3, '0')}°`);
const height = (m) => { const a = altitude(m); return a[0] === DASH ? null : a.join(' '); };
/** True when the game sends readings of the vehicle itself. */
const driven = (f) => Boolean(f?.vehicle);

/** What the vehicle says: label, read(vehicle, reading), and the name in limits.js when it can be low. */
const GAUGES = [['Hull', (v) => v.hull, 'hull'], ['Shields', (v) => v.shields?.level, 'shields'], ['Hydrogen', (v) => v.hydrogen, 'hydrogen']];
const BOOST = ['Boost', (v) => v.boost?.reserves, 'boost'];
const HEIGHT = [['Height', (v) => height(v.groundHeight)], ['Climb', (v) => (v.climb == null ? null : `${v.climb > 0.5 ? '▲ ' : v.climb < -0.5 ? '▼ ' : ''}${num(Math.abs(v.climb))} m/s`)]];
const LIGHTS = ['Lights', (v) => (v.lights == null ? null : v.lights ? 'On' : 'Off')];
const DOORS = ['Doors', (v) => (v.doors == null ? null : [word(v.doors), v.locks].filter(Boolean).join(', '))];

/** What the game sends whether or not it knows the vehicle: label and read(reading). */
export const FACTS = {
  place: ['Place', (f) => f.me?.place ?? null],
  law: ['Law', (f) => f.me?.law ?? null],
  armistice: ['Armistice zone', (f) => (f.me?.armistice == null ? null : f.me.armistice ? 'Yes, weapons are off' : 'No')],
  player: ['Player', (f) => f.me?.name ?? null],
  contract: ['Contract', (f) => f.contract?.title ?? null],
  objective: ['Objective', (f) => f.contract?.objective ?? null],
  progress: ['Steps done', (f) => (f.contract?.total ? `${f.contract.done} of ${f.contract.total}` : null)],
  time: ['Time left', (f) => (f.contract?.endsAt == null ? null : clock(Math.max(0, f.contract.endsAt - (f.time ?? Date.now())) / 1000))],
  outside: ['Outside', (f) => (f.outside?.temperature == null ? null : [`${num(f.outside.temperature)} °C`, f.outside.breathable == null ? null : f.outside.breathable ? 'air is safe' : 'helmet on'].filter(Boolean).join(', '))],
  guns: ['Guns ready', (f) => { const g = f.weapons?.guns; return g?.length ? `${g.filter((x) => x.powered && x.ready).length} of ${g.length}` : null; }],
};
/** The strip of a whole cockpit shows these. */
const IN_STRIP = ['place', 'law', 'armistice', 'outside', 'guns'];
const VITALS = [['Health', 'health'], ['Oxygen', 'oxygen'], ['Food', 'hunger'], ['Water', 'thirst']];

/** Label and text, hidden while there is nothing to say. */
function fact(cls, [label, read]) {
  const node = el('div', cls); const v = el('b'); node.append(el('span', '', label), v);
  return { node, update(f) { const x = f ? read(f) : null; show(node, x != null); if (x != null) set(v, x); return x != null; } };
}
/** Label, bar and percentage, hidden while the game sends no value. */
function meter([label, read, limit]) {
  const node = el('div', 'dmeter'); const bar = el('i'); const v = el('b'); node.append(el('span', '', label), v, bar);
  return { node, update(f) { const x = f ? read(f) ?? null : null; show(node, x != null); if (x == null) return false; bar.style.setProperty('--v', clamp(x)); set(v, percent(x)); node.dataset.level = level(limit, x); return true; } };
}
const vehicleOnly = (read) => (f) => (f.vehicle ? read(f.vehicle, f) : null);

/** Who made it and what it is. The player's own answer is marked as theirs. */
function nameplate(kit) {
  const node = el('div', 'dname'); const name = el('strong'); const note = el('small'); const ask = el('button', 'mkey dask', 'What are you driving?');
  ask.type = 'button'; ask.onclick = () => kit.ask(); node.append(name, note, ask);
  return { node, update(f) {
    const c = f?.craft; const known = c?.name ?? null;
    set(name, !f ? '' : known ?? (c?.picked ? `${kit.maker?.name ?? ''} vehicle`.trim() : kit.layout === 'hover' ? 'Hover vehicle' : 'Ground vehicle'));
    set(note, !f || driven(f) ? '' : c?.picked ? 'Your answer. The game sends no readings for it.' : 'The game sends no readings for this vehicle.');
    show(ask, Boolean(f && c && !driven(f) && c.from === 'seat' && !c.picked && !c.className));
  } };
}

/** The speed in km/h on a half ring, with the heading, and for a hover vehicle the height. */
function speedDial(kit, { height: high = false } = {}) {
  const at = (r, a) => { const t = (a - 90) * Math.PI / 180; return `${(r * Math.cos(t)).toFixed(2)} ${(r * Math.sin(t)).toFixed(2)}`; };
  const ARC = `M${at(92, -120)}A92 92 0 1 1 ${at(92, 120)}`;
  const value = svg('path', { d: ARC, class: 'sv', pathLength: 100 }); const marks = svg('g');
  const labels = [0, 1, 2, 3, 4].map((i) => { const [x, y] = at(67, -120 + i * 60).split(' '); return svg('text', { x, y: Number(y) + 3, class: 'deg' }); });
  for (let i = 0; i <= 20; i++) marks.append(svg('line', { x1: 0, x2: 0, y1: -84, y2: i % 5 ? -80 : -75, transform: `rotate(${-120 + i * 12})`, class: i % 5 ? 'tick' : 'tick big' }));
  const text = (y, cls) => svg('text', { y, class: cls }); const hdg = text(-24, 'hdg'); const spd = text(14, 'spd'); const unit = text(29, 'unit'); const foot = text(52, 'alt'); const cap = text(63, 'unit');
  const node = svg('svg', { viewBox: '-104 -100 208 170', class: 'compass sdial', role: 'img', 'aria-label': high ? 'Speed, heading and height' : 'Speed and heading' },
    svg('path', { d: ARC, class: 'st' }), value, marks, ...labels, hdg, spd, unit, foot, cap);
  let top = 0; let who = null;
  return { node, update(f) {
    const v = f?.vehicle ?? null; if (!v) { top = 0; who = null; }
    if (v && who !== v.className) { who = v.className; top = 0; }
    const kmh = v?.speed == null ? null : Math.abs(v.speed) * 3.6;
    if (kmh != null) top = Math.max(top, dialTop(kmh)); // it grows while driving and never jumps back
    value.style.strokeDasharray = `${top ? clamp(kmh / top) * 100 : 0} 200`;
    labels.forEach((l, i) => set(l, kmh == null ? '' : num(top * i / 4)));
    set(spd, kmh == null ? '' : speed(Math.abs(v.speed))); set(unit, kmh == null ? '' : 'km/h'); set(hdg, (v && heading(v)) ?? '');
    const h = high ? height(v?.groundHeight) : null; set(foot, h ?? ''); set(cap, h ? 'above ground' : '');
  } };
}

/** The kind of vehicle from above. It says nothing about its state. */
const picture = (kit) => svg('svg', { viewBox: '-60 -54 120 104', class: 'dpic', 'aria-hidden': 'true' }, svg('g', { class: 'craft' }, ...kit.craft.body.map((d) => svg('path', { d }))));

/** The strip along the top. */
function driveStrip(kit) {
  const node = el('div', 'dstrip'); const hover = kit.layout === 'hover';
  const seen = [...(hover ? HEIGHT : []), ...GAUGES.map(([l, r]) => [l, (v) => percent(r(v) ?? null)]), ...(hover ? [['Boost', (v) => percent(BOOST[1](v) ?? null)]] : []), LIGHTS, DOORS].map(([l, r]) => fact('dfact', [l, vehicleOnly(r)]));
  const always = IN_STRIP.map((k) => { const [l, r] = FACTS[k]; return fact('dfact', [l, (f) => (driven(f) && k !== 'place' ? null : r(f))]); });
  const parts = [always[0], ...seen, ...always.slice(1)];
  node.append(...parts.map((p) => p.node));
  return { node, update: (f) => parts.forEach((p) => p.update(f)) };
}

const pads = (kit, keys, cls) => { const node = el('div', `mkeys ${cls}`); const parts = keys.map((d) => { const k = kit.key(d); k.node.prepend(icon(d.action)); return k; }); node.append(...parts.map((p) => p.node)); return { node, update: (f) => parts.forEach((p) => p.update(f)) }; };
const alertLine = () => { const node = el('p', 'message'); node.setAttribute('role', 'status'); return { node, update(f, alert) { set(node, alert?.text ?? ''); show(node, Boolean(alert)); } }; };

/** Between the two displays: the speed dial, or the name of the vehicle when that is all there is. */
function driveMiddle(kit, { keys = [], height: high = false }) {
  const node = el('div', 'centre dmid'); const msg = alertLine(); const plate = nameplate(kit); const dial = speedDial(kit, { height: high });
  const pic = picture(kit);
  const pad = pads(kit, keys, 'ckeys'); node.append(msg.node, plate.node, dial.node, pic, pad.node);
  return { node, update(f, alert) {
    const on = driven(f); node.dataset.level = alert?.level ?? ''; dial.node.toggleAttribute('hidden', !on); pic.toggleAttribute('hidden', on || !f);
    [msg, plate, dial, pad].forEach((p) => p.update(f, alert));
  } };
}

/** What the game does send while it sends nothing about the vehicle. A card of its own, so it never looks like a broken gauge. */
function known(kit, { keys = [] } = {}) {
  const node = el('div', 'known'); const plate = nameplate(kit);
  const facts = Object.entries(FACTS).map(([k, d]) => fact(IN_STRIP.includes(k) ? 'line twice' : 'line', d)); const lines = el('div', 'lines dfacts'); lines.append(...facts.map((x) => x.node));
  const vitals = VITALS.map(([label, name]) => meter([label, (f) => f.vitals?.[name], name])); const bars = el('div', 'dmeters'); bars.append(...vitals.map((x) => x.node));
  const pad = pads(kit, keys, 'dkeys'); node.append(plate.node, picture(kit), lines, bars, ...(keys.length ? [pad.node] : []));
  return { node, update(f) { plate.update(f); facts.forEach((x) => x.update(f)); const any = vitals.map((x) => x.update(f)); show(bars, any.some(Boolean)); pad.update(f); } };
}

const LAMPS = [['pwr', 'Power'], ['wpn', 'Weapons'], ['thr', 'Thrust'], ['shld', 'Shields'], ['cool', 'Cooling'], ['hit', 'Hit'], ['misl', 'Missile']];
/** The whole view on a screen of its own: the driving dash, or the card above when there are no readings. */
function drive(kit, { keys = [], height: high = false }) {
  const node = el('div', 'drive'); const full = el('div', 'dfull'); const card = known(kit); const dial = speedDial(kit, { height: high }); const pad = pads(kit, keys, 'dkeys');
  const lamps = el('div', 'dlamps'); const lit = LAMPS.map(([key, label]) => { const l = lamp(key, { label }); lamps.append(l.node); return (f) => { const all = f?.vehicle?.lamps; show(l.node, all?.[key] != null); l.update(all); }; });
  const meters = [...GAUGES, ...(high ? [BOOST] : [])].map(([l, r, limit]) => meter([l, vehicleOnly(r), limit])); const bars = el('div', 'dmeters'); bars.append(...meters.map((m) => m.node));
  const facts = (high ? HEIGHT : []).map(([l, r]) => fact('line', [l, vehicleOnly(r)])).concat(fact('line', FACTS.place), fact('line', FACTS.guns)); const lines = el('div', 'lines dfacts'); lines.append(...facts.map((x) => x.node));
  full.append(lamps, dial.node, bars, lines); node.append(full, card.node, pad.node);
  return { node, update(f) {
    const on = driven(f); show(full, on); show(card.node, !on); node.classList.toggle('blind', !on);
    if (on) { dial.update(f); meters.forEach((m) => m.update(f)); facts.forEach((x) => x.update(f)); lit.forEach((l) => l(f)); } else card.update(f);
    pad.update(f);
  } };
}

export const DRIVE_PIECES = {
  driveStrip: { title: 'Readings strip of a ground or hover vehicle', min: [40, 3.4], make: driveStrip },
  driveMiddle: { title: 'Speed dial with keys', min: [18, 22], make: driveMiddle },
  speedDial: { title: 'Speed dial', min: [14, 11], make: speedDial },
  known: { title: 'What the game sends without vehicle readings', min: [22, 16], make: known },
  drive: { title: 'The driving view on a screen of its own', min: [30, 22], make: drive },
};

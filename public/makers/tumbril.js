// Tumbril: the dash of an old army truck. A raised sand plate of needle gauges between two displays set in riveted olive steel.
// What each part means: docs/COCKPITS.md
const place = (r, a) => { const t = (a - 90) * Math.PI / 180; return [r * Math.cos(t), r * Math.sin(t)]; };
const arc = (r, from, to) => `M${place(r, from).map((n) => n.toFixed(2)).join(' ')}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${place(r, to).map((n) => n.toFixed(2)).join(' ')}`;
/** A figure on the dial, short enough for quantum speeds. */
const short = (n) => { const [by, mark] = n >= 1e9 ? [1e9, 'B'] : n >= 1e6 ? [1e6, 'M'] : n >= 1e4 ? [1e3, 'k'] : [1, '']; return `${Number((n / by).toFixed(1))}${mark}`; };
const above = (tops, v) => tops.find((n) => v <= n) ?? 10 ** Math.ceil(Math.log10(v));

/** A needle on its pin. Without a value it lies on the stop below the first mark. */
function needle(kit, long, tail, from, to) {
  const wide = long > 80 ? 3.4 : 2.2;
  const node = kit.svg('path', { d: `M0 ${-long} L${wide} ${-long * .55} L${wide * .8} ${tail} H${-wide * .8} L${-wide} ${-long * .55} Z` });
  let was = null;
  return { node, point(v) {
    const turn = (v == null ? from - 9 : from + kit.clamp(v) * (to - from)).toFixed(1);
    if (turn === was) return;
    was = turn; node.setAttribute('transform', `rotate(${turn})`); node.setAttribute('class', v == null ? 'hand rest' : 'hand');
  } };
}

/** A small gauge. read gives [level for the needle, text, warning]. name is the limit in limits.js: it paints the red and yellow bands. */
function small(kit, transform, label, read, name) {
  const { svg, set } = kit; const at = { transform: 'translate(0 3)' };
  const marks = svg('g', at); const hand = needle(kit, 43, 8, -78, 78);
  if (name) {
    const steps = Array.from({ length: 101 }, (_, i) => kit.level(name, i / 100)); const end = (is) => steps.findLastIndex((s) => s === is) + 1;
    const turn = (n) => -78 + n * 1.56; const [crit, warn] = [end('crit'), end('warn')];
    marks.append(svg('path', { d: arc(46, turn(0), turn(crit)), class: 'band crit' }), svg('path', { d: arc(46, turn(crit), turn(warn)), class: 'band warn' }));
  }
  for (let i = 0; i <= 8; i++) marks.append(svg('line', { y1: -50, y2: i % 4 ? -45 : -39, transform: `rotate(${-78 + i * 19.5})`, class: i % 4 ? 'tk' : 'tk big' }));
  const value = svg('text', { y: 31, class: 'gv' });
  const node = svg('g', { transform, class: 'gauge' }, svg('circle', { r: 63, class: 'rim' }), svg('circle', { r: 57, class: 'face' }), marks, svg('text', { y: 48, class: 'gl' }, label), svg('g', at, hand.node, svg('circle', { r: 5.5, class: 'hub' })), value);
  return { node, update(f) { const [v = null, text = '', level = ''] = (f && read(f)) || []; hand.point(v); set(value, text); if (node.dataset.level !== level) node.dataset.level = level; } };
}
const tank = (kit, name, read) => (f) => { const v = f.vehicle ? read(f.vehicle) ?? null : null; return v == null ? null : [v, `${kit.format.pct(v)}%`, kit.level(name, v)]; };

/** The plate: one large speed gauge with a compass drum, and four small gauges in its corners. On a wide, low panel they stand in one row. */
function plate(kit, wide = false) {
  const { svg, set, format } = kit; const ship = kit.layout === 'ship'; const parts = ship ? 5 : 4;
  let climb = 0; // the height gauge takes a longer scale while climbing and keeps it
  const height = (f) => { const m = f.vehicle?.groundHeight; if (m == null) return null; const text = format.altitude(m); if (text[0] === format.DASH) return null; climb = Math.max(climb, above([10, 50, 100, 500, 1000, 5000, 10000], m)); return [m / climb, text.join(' ')]; };
  const heat = (f) => { const t = f.outside?.temperature; return t == null ? null : [(t + 100) / 200, `${format.num(t)} °C`]; };
  const spots = wide ? [[78, 116], [645, 116], [235, 116], [802, 116]] : [[67, 67], [433, 67], [67, 321], [433, 321]]; const size = wide ? ' scale(1.2)' : '';
  const add = (i, label, read, name) => small(kit, `translate(${spots[i].join(' ')})${size}`, label, read, name);
  const corners = [
    add(0, 'Hull', tank(kit, 'hull', (v) => v.hull), 'hull'),
    add(1, 'Shields', tank(kit, 'shields', (v) => v.shields?.level), 'shields'),
    add(2, 'Fuel', tank(kit, 'hydrogen', (v) => v.hydrogen), 'hydrogen'),
    ship ? add(3, 'Boost', tank(kit, 'boost', (v) => v.boost?.reserves), 'boost') : kit.layout === 'hover' ? add(3, 'Height', height) : add(3, 'Outside', heat),
  ];
  const marks = svg('g'); const hand = needle(kit, 128, 26, -126, 126);
  for (let i = 0; i <= parts * 5; i++) marks.append(svg('line', { y1: -139, y2: i % 5 ? -130 : -121, transform: `rotate(${-126 + i * 252 / (parts * 5)})`, class: i % 5 ? 'tk' : 'tk big' }));
  const figures = Array.from({ length: parts + 1 }, (_, i) => { const [x, y] = place(103, -126 + i * 252 / parts); const t = svg('text', { x, y: y + 6, class: 'gf' }); marks.append(t); return t; });
  // the drum: a strip of headings that slides behind a window, 1.5 units to a degree
  const drum = svg('g'); const heading = svg('text', { y: -45, class: 'gh' });
  for (let d = -45; d <= 405; d += 5) drum.append(svg('line', { x1: d * 1.5, x2: d * 1.5, y1: -37, y2: d % 15 ? -33 : -29, class: 'tk' }));
  const words = []; // only those in the window are drawn
  for (let d = -45; d <= 405; d += 45) words.push([d * 1.5, svg('text', { x: d * 1.5, y: -15, class: d % 90 ? 'gd' : 'gd main' }, { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[(d + 360) % 360])]);
  drum.append(...words.map(([, t]) => t));
  const strip = svg('svg', { x: -50, y: -38, width: 100, height: 28, viewBox: '-50 -38 100 28' }, drum);
  const speed = svg('text', { y: 73, class: 'gs' }); const unit = svg('text', { y: 96, class: 'gu' }); const alt = svg('text', { y: 120, class: 'gu' });
  const big = svg('g', { transform: wide ? 'translate(440 116) scale(.74)' : 'translate(250 194)', class: 'gauge' }, svg('circle', { r: 152, class: 'rim' }), svg('circle', { r: 144, class: 'face' }), marks, hand.node, svg('circle', { r: 11, class: 'hub' }),
    svg('rect', { x: -53, y: -63, width: 106, height: 57, rx: 4, class: 'window' }), strip, svg('path', { d: 'M0 -30 L4 -40 H-4 Z', class: 'lubber' }), heading, svg('rect', { x: -56, y: 40, width: 112, height: 42, rx: 4, class: 'window' }), speed, unit, alt);
  const node = svg('svg', { viewBox: wide ? '0 0 880 232' : '0 0 500 388', class: `gauges${wide ? ' wide' : ''}`, role: 'img', 'aria-label': 'Speed, heading and levels' }, big, ...corners.map((c) => c.node));
  let top = 0; let who = null; let turned;
  return { node, update(f) {
    const v = f?.vehicle ?? null; corners.forEach((c) => c.update(f));
    if (v && who !== v.className) { who = v.className; top = 0; climb = 0; }
    const pace = v?.speed == null ? null : Math.abs(v.speed); const far = pace != null && pace >= 1e4; // quantum travel
    const shown = pace == null ? null : ship ? (far ? pace / 1000 : pace) : pace * 3.6;
    if (shown != null) { const fits = above(ship ? [100, 250, 500, 1000, 2000] : [100, 200, 400, 800, 1600], shown); top = far ? fits : Math.max(top > 1e4 ? 0 : top, fits); }
    hand.point(shown == null ? null : shown / top);
    figures.forEach((t, i) => { const n = top * i / parts; set(t, shown == null ? '' : short(n)); });
    set(speed, shown == null ? '' : ship ? format.num(shown) : format.speed(pace)); set(unit, shown == null ? '' : ship ? (far ? 'km/s' : 'm/s') : 'km/h');
    const h = v?.heading ?? null; const x = h == null ? null : (-((h % 360 + 360) % 360) * 1.5).toFixed(1);
    if (x !== turned) { turned = x; drum.setAttribute('transform', `translate(${x ?? 0})`); drum.style.display = x == null ? 'none' : ''; for (const [at, t] of words) t.style.display = Math.abs(at + Number(x)) < 52 ? '' : 'none'; }
    set(heading, h == null ? '' : `${String(Math.round(h) % 360).padStart(3, '0')}°`);
    const a = ship ? format.altitude(v?.altitude) : null; set(alt, a && a[0] !== format.DASH ? `Alt ${a.join(' ')}` : '');
  } };
}

/** The middle of a ship: the message or the name, the plate and four keys. */
function shipMiddle(kit, { keys = [] }) {
  const node = kit.el('div', 'centre cluster'); const msg = kit.el('p', 'message'); msg.setAttribute('role', 'status'); const face = plate(kit);
  const pad = kit.group('mkeys ckeys', keys.map((k) => kit.key(k))); node.append(msg, face.node, pad.node);
  return { node, update(f, alert) { kit.set(msg, alert?.text ?? f?.vehicle?.name ?? ''); node.dataset.level = alert?.level ?? ''; face.update(f); pad.update(f); } };
}
/** The middle of a ground or hover vehicle: the shared one, with its message, name, question and keys, around this plate. */
function driveCluster(kit, options) {
  const base = kit.piece('driveMiddle', options); const face = plate(kit); base.node.classList.add('cluster');
  const dial = base.node.querySelector('.sdial'); dial.before(face.node); dial.remove(); base.node.querySelector('.dpic').remove();
  return { node: base.node, update(f, alert) { base.update(f, alert); face.update(f); } };
}
/** The driving view on a small panel: the plate, upright or in a row, then lamps and facts. Without readings the shared card takes their place. */
function drive(kit, { keys = [] }) {
  const { el, set, show, format } = kit; const node = el('div', 'drive cab'); const full = el('div', 'cabin'); const side = el('div', 'cabside'); const faces = [plate(kit), plate(kit, true)]; const lamps = kit.piece('lampRow');
  const card = kit.piece('known', { keys }); const pad = card.node.querySelector('.dkeys'); // its keys stay when the card goes
  const facts = [['Place', (f) => f.me?.place], ['Guns ready', (f) => { const g = f.weapons?.guns; return g?.length ? `${g.filter((x) => x.powered && x.ready).length} of ${g.length}` : null; }], ['Doors', (f) => (f.vehicle?.doors == null ? null : [format.word(f.vehicle.doors), f.vehicle.locks].filter(Boolean).join(', '))], ['Lights', (f) => (f.vehicle?.lights == null ? null : f.vehicle.lights ? 'On' : 'Off')]]
    .map(([label, read]) => { const line = el('div', 'line'); const b = el('b'); line.append(el('span', '', label), b); return { node: line, update(f) { const x = (f && read(f)) ?? null; show(line, x != null); if (x != null) set(b, x); } }; });
  const lines = el('div', 'lines'); lines.append(...facts.map((x) => x.node)); side.append(lamps.node, lines); full.append(...faces.map((x) => x.node), side); node.append(full, card.node, pad);
  return { node, update(f) { const on = Boolean(f?.vehicle); show(full, on); show(card.node, !on); node.classList.toggle('blind', !on); card.update(f); if (on || !f) { faces.forEach((x) => x.update(f)); lamps.update(f); facts.forEach((x) => x.update(f)); } } };
}

export default {
  code: 'TMBL', file: 'tumbril', finished: true,
  name: 'Tumbril', surround: ['tumbril', 456, 536, 84, 74, 134], title: 'Tumbril Land Systems', makers: ['TMBL'], match: /tumbril/i, shape: 'plate', frame: 'chamfer', rail: 'bottom', tex: 'hazard', sides: 8, dial: 'gauge', dash: '6 3', scene: 'terrain', boot: 'shutter', tone: 262,
  font: '"Barlow Condensed"', display: '"Barlow Condensed"', style: 'normal', caps: true, scale: 1, bg: '#15150f', glass: '#11120b', line: '#b7a878', ink: '#fbf5e0', dim: '#cbc3a0', accent: '#f5c63c', onAccent: '#201800', glow: '#a88a2a', glow2: '#ff6a24',
  hull: { n: 4, body: [[-.7, .3, .08], [-.3, .34, .2], [.3, .34, .24], [.7, .3, .14]], wings: [], pods: [[.45, -.15, -.6, .15, .3], [.45, -.15, .0, .15, .3], [.45, -.15, .6, .15, .3]] },
  arrow: [['M7 1L13 4.7V19.3L7 23ZM16 6.6L25 12L16 17.4Z']],
  cockpit: {
    craft: {
      plates: ['M-58 -94 H58 L68 -84 V-72 H-68 V-84 Z', 'M-68 72 H68 V84 L58 94 H-58 L-68 84 Z', 'M-102 -50 L-92 -60 H-80 V60 H-92 L-102 50 Z', 'M102 -50 L92 -60 H80 V60 H92 L102 50 Z'],
      at: [[0, -79], [0, 87], [-91, 4], [91, 4]],
      body: ['M-13 -48 H13 L18 -40 V-14 H30 L44 -4 V26 L38 32 H18 V40 L12 46 H-12 L-18 40 V32 H-38 L-44 26 V-4 L-30 -14 H-18 V-40 Z', 'M-9 -42 H9 L12 -30 H-12 Z M-18 -14 V32 M18 -14 V32 M-12 -20 H12 V22 H-12 Z M-37 2 H-25 V22 H-37 Z M37 2 H25 V22 H37 Z'],
    },
    ship: { middle: 'gauges', extras: ['lampRow'], dash: '' },
    ground: { middle: 'driveGauges' },
    hover: { middle: ['driveGauges', { height: true }] },
    signature: { name: 'A raised plate of needle gauges, which rest on their stops when the game sends nothing', css: '.gauges' },
    pieces: { gauges: shipMiddle, driveGauges: driveCluster, drive },
  },
};

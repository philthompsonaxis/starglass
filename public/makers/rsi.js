// RSI: an aluminium flight panel with two round instruments between dark displays, white lit keys, orange needles, and the quantum jump as a launch sequence below.
// What each part means: docs/COCKPITS.md
const polar = (r, a) => { const t = (a - 90) * Math.PI / 180; return [+(r * Math.cos(t)).toFixed(2), +(r * Math.sin(t)).toFixed(2)]; };
const LAMPS = ['pwr', 'wpn', 'thr', 'shld', 'cool', 'qdrv', 'radr', 'prox', 'hit', 'misl'];
const UNITS = [[1e9, 'Gm/s'], [1e6, 'Mm/s'], [1e4, 'km/s', 1e3], [0, 'm/s', 1]];
/** A round end for the speed scale. The game sends no top speed. */
const roundTop = (x) => { const p = 10 ** Math.floor(Math.log10(x || 1)); return [1, 2.5, 5, 10].map((n) => n * p).find((n) => x <= n); };

/** The black face and metal rim that both instruments share. */
function face(kit, label, ...inside) {
  const { svg } = kit;
  return svg('svg', { viewBox: '-112 -112 224 224', class: 'inst', role: 'img', 'aria-label': label },
    svg('circle', { r: 110, class: 'rim' }), svg('circle', { r: 104, class: 'lip' }), svg('circle', { r: 100, class: 'face' }), ...inside);
}
/** Speed on a needle, with the number in a window and the g-force above it. */
function speedInstrument(kit) {
  const { svg, set, format } = kit; const marks = svg('g');
  for (let i = 0; i <= 50; i++) marks.append(svg('line', { y1: -95, y2: i % 10 ? i % 5 ? -89 : -85 : -80, transform: `rotate(${-135 + i * 5.4})`, class: i % 10 ? 'tick' : 'tick big' }));
  const labels = [0, 1, 2, 3, 4, 5].map((i) => { const [x, y] = polar(64, -135 + i * 54); return svg('text', { x, y: y + 5, class: 'scale' }); });
  const needle = svg('g', { class: 'needle' }, svg('path', { d: 'M-2.6 18 L-1.2 -88 L1.2 -88 L2.6 18 Z' }), svg('circle', { r: 9 }));
  const num = svg('text', { y: 77, class: 'big' }); const unit = svg('text', { y: 95, class: 'unit' }); const g = svg('text', { y: -26, class: 'sub pull' });
  let top = 0; let was = '';
  return { node: face(kit, 'Speed and g-force', marks, ...labels, needle, g, svg('rect', { x: -35, y: 53, width: 70, height: 29, rx: 3, class: 'window' }), num, unit), update(f) {
    const v = f?.vehicle?.speed; const pull = f?.vehicle?.g; set(g, pull == null ? '' : `${format.num(pull, 1)} G`);
    needle.toggleAttribute('hidden', v == null);
    if (v == null) { set(num, format.DASH); set(unit, ''); labels.forEach((l) => set(l, '')); top = 0; was = ''; return; }
    const [from, name, div = from] = UNITS.find(([n]) => Math.abs(v) >= n); const x = Math.abs(v) / div;
    if (was !== name) { was = name; top = 0; }
    if (x > top || x < top * 0.3) top = Math.max(roundTop(x), div === 1 ? 100 : 1); // the scale does not flicker between two sizes
    labels.forEach((l, i) => set(l, String(+(top * i / 5).toFixed(2)))); needle.setAttribute('transform', `rotate(${(-135 + kit.clamp(x / top) * 270).toFixed(1)})`);
    set(num, format.num(v / div, div === 1 || x >= 100 ? 0 : 1)); set(unit, name);
  } };
}
/** A turning compass card under a fixed craft, with the heading in a window and the height below. */
function headingInstrument(kit) {
  const { svg, set, format } = kit; const card = svg('g', { class: 'card' });
  for (let d = 0; d < 360; d += 5) card.append(svg('line', { y1: -95, y2: d % 10 ? -90 : -85, transform: `rotate(${d})`, class: d % 30 ? 'tick' : 'tick big' }));
  for (let d = 0; d < 360; d += 30) card.append(svg('text', { y: -67, transform: `rotate(${d})`, class: d % 90 ? 'scale' : 'scale main' }, { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d] ?? String(d / 10)));
  const num = svg('text', { y: 23, class: 'big' }); const alt = svg('text', { y: 45, class: 'sub' });
  return { node: face(kit, 'Heading and height', card, svg('path', { d: 'M0 -80 L8 -99 L-8 -99 Z', class: 'index' }), svg('path', { d: kit.craft.body[0], transform: 'translate(0 -29) scale(.42)', class: 'plane' }), svg('rect', { x: -33, y: -1, width: 66, height: 31, rx: 3, class: 'window' }), num, alt), update(f) {
    const v = f?.vehicle; const h = v?.heading; card.classList.toggle('unsent', h == null); card.setAttribute('transform', `rotate(${-(h ?? 0).toFixed(1)})`); set(num, h == null ? format.DASH : `${String(Math.round(h) % 360).padStart(3, '0')}°`);
    const a = format.altitude(v?.altitude); set(alt, format.inSpace(v) ? 'Space' : a[0] === format.DASH ? '' : a.join(' '));
  } };
}

export default {
  code: 'RSI', file: 'rsi', finished: true,
  name: 'RSI', surround: ['rsi', 632, 360, 84, 56, 126], title: 'Roberts Space Industries', makers: ['RSI'], match: /roberts space|\brsi\b/i, shape: 'ringed', frame: 'round', rail: 'left', tex: 'brushed', sides: 0, dial: 'orb', dash: '6 2', scene: 'orbit', boot: 'iris', tone: 740,
  font: '"Saira Condensed"', display: '"Michroma"', ds: 0.66, style: 'normal', caps: true, scale: 1, bg: '#101317', glass: '#0b0e12', line: '#94a1af', ink: '#ffffff', dim: '#b4bec9', accent: '#f3eddc', onAccent: '#14181d', glow: '#5b7596', glow2: '#ff8a1f',
  hull: { n: 8, body: [[-1.1, .06, .05], [-.7, .15, .13], [-.2, .13, .12], [.5, .2, .17], [.9, .16, .14]], wings: [[[.15, 0, .25], [.62, .08, .45], [.62, .08, .8], [.15, 0, .8]]], pods: [[.62, .22, .6, .11, .7], [.62, -.14, .6, .11, .7]] },
  arrow: [['M12 2H17L26 12L17 22H12L21 12Z'], ['M5 8.5H9L12 12L9 15.5H5Z']],
  cockpit: {
    craft: { // four quarters of a round shield, about a capsule-nosed craft with four engines
      plates: ['M-55 -72 A92 92 0 0 1 55 -72 L43 -56 A72 72 0 0 0 -43 -56 Z', 'M-55 76 A92 92 0 0 0 55 76 L43 60 A72 72 0 0 1 -43 60 Z', 'M-70 -57 A92 92 0 0 0 -70 61 L-55 48 A72 72 0 0 1 -55 -44 Z', 'M70 -57 A92 92 0 0 1 70 61 L55 48 A72 72 0 0 0 55 -44 Z'],
      at: [[0, -73], [0, 86], [-80, 6], [80, 6]],
      body: ['M-6 -46 H6 L11 -28 V-10 L15 -6 V8 L36 16 V6 H45 V36 H36 V28 L15 30 L12 38 H-12 L-15 30 L-36 28 V36 H-45 V6 H-36 V16 L-15 8 V-6 L-11 -10 V-28 Z', 'M-7 -30 H7 V-22 H-7 Z M-11 -10 H11 M-15 8 H15 M-15 30 H15 M0 8 V30 M-36 16 V28 M36 16 V28'],
    },
    ship: { middle: 'panel', extras: ['sequence'], dash: '' },
    ground: {},
    hover: {},
    signature: { name: 'The quantum jump as a launch sequence', css: '.sequence' },
    pieces: {
      /** The flight panel: a message, two round instruments, ten warning lights and four keys. */
      panel(kit, { keys = [] }) {
        const { el, set } = kit; const node = el('div', 'centre fpanel'); const msg = el('p', 'message'); msg.setAttribute('role', 'status');
        const dials = [speedInstrument(kit), headingInstrument(kit)]; const board = el('div', 'panel');
        const lamps = LAMPS.map((key) => { const l = kit.lamp(key); board.append(l.node); return l.update; });
        const row = kit.group('mkeys ckeys', keys.map((k) => kit.key(k))); node.append(msg, dials[0].node, dials[1].node, board, row.node);
        return { node, update(f, alert) { set(msg, alert?.text ?? f?.vehicle?.name ?? ''); node.dataset.level = alert?.level ?? ''; dials.forEach((d) => d.update(f)); lamps.forEach((l) => l(f?.vehicle?.lamps)); row.update(f); } };
      },
      /** The quantum drive from ready to cooled down. A ring round a step fills with what the game sends for it. */
      sequence(kit) {
        const { el, set, format } = kit; const node = el('div', 'sequence'); const track = el('ol');
        const steps = ['Ready', 'Spool', 'Align', 'Travel', 'Cool down'].map((label) => { const n = el('li'); const v = el('b'); n.append(el('i'), el('span', '', label), v); track.append(n); return [n, v]; });
        const keys = [kit.key(kit.control('v_set_quantum_mode', 'Quantum')), kit.key(kit.control('v_toggle_qdrive_engagement', 'Engage'))]; keys[1].node.classList.add('go');
        const where = el('p', 'course'); const goal = el('b'); const far = el('span'); where.append(goal, far); node.append(keys[0].node, track, where, keys[1].node);
        return { node, update(f) {
          const j = f?.vehicle?.jump; const at = !j ? -1 : { idle: j.spool > 0 ? 1 : 0, aligning: 2, traveling: 3, cooldown: 4 }[j.state] ?? -1;
          const part = [null, j?.spool, j?.calibration, null, null]; const on = at > 0 && at < 4;
          const words = ['', on && part[1] != null ? `${format.pct(part[1])}%` : '', on && at > 1 && part[2] != null ? `${format.pct(part[2])}%` : '', at === 3 && j.eta != null ? format.clock(j.eta) : '', ''];
          steps.forEach(([n, v], i) => { const c = i === at ? 'now' : i < at ? 'done' : ''; if (n.className !== c) n.className = c; n.toggleAttribute('aria-current', i === at); set(v, words[i]); n.style.setProperty('--v', i > at || at < 0 ? 0 : i === at || (i === 1 && at === 2) ? kit.clamp(part[i] ?? 1) : 1); });
          const fuel = f?.vehicle?.quantumFuel; const bound = Boolean(j?.destination);
          set(goal, !f?.vehicle ? '' : bound ? j.destination : !j ? 'No drive readings' : j.state === 'off' ? 'Drive off' : 'Quantum fuel');
          set(far, bound ? (j.distance == null ? '' : format.distance(j.distance)) : j && fuel != null ? `${format.pct(fuel)}%` : ''); where.dataset.level = bound ? '' : kit.level('quantumFuel', fuel);
          keys.forEach((k) => k.update(f));
        } };
      },
    },
  },
};

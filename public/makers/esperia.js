// Esperia: a restored instrument from an old alien ship. A brass ring with an engraved scale, held by dark blades, with a small modern window set in it.
// What each part means: docs/COCKPITS.md

const polar = (r, a) => { const t = (a - 90) * Math.PI / 180; return [r * Math.cos(t), r * Math.sin(t)]; };
const at = (r, a) => polar(r, a).map((n) => n.toFixed(2)).join(' ');
/** A curved blade along a circle: a point at both ends, widest near its foot, and its tip bends away. ridge: only the line along its middle. */
function blade(r, from, to, wide, ridge = false) {
  const N = 28; const side = (f) => Array.from({ length: N + 1 }, (_, i) => { const t = i / N; return at(r + 13 * t ** 5 + f * wide * Math.sin(Math.PI * t ** 0.7), from + (to - from) * t); });
  return ridge ? `M${side(0.55).slice(3).join('L')}` : `M${side(1).join('L')}L${side(0).reverse().join('L')}Z`;
}
/** The speed scale is engraved, so it never changes: wide where a landing happens and narrow at the top. In m/s. */
const SPEEDS = [0, 25, 50, 100, 200, 400, 800, 1600];
const END = SPEEDS.at(-1);
const angle = (v) => -130 + 260 * Math.log1p(v / 25) / Math.log1p(END / 25);

export default {
  code: 'ESPR', file: 'esperia', finished: true,
  name: 'Esperia', surround: ['esperia', 274, 718, 86, 54, 124], title: 'Esperia', makers: ['ESPR'], match: /esperia/i, shape: 'leaf', frame: 'blade', rail: 'left', tex: 'brushed', sides: 0, dial: 'ring', dash: '9 2', scene: 'shards', boot: 'shutter', tone: 554,
  font: '"Barlow Condensed"', display: '"Jost"', ds: 0.8, style: 'normal', scale: 1.02, bg: '#0c0915', glass: '#130e20', line: '#b8935a', ink: '#f8f4ff', dim: '#c9bfdc', accent: '#cfc2ff', onAccent: '#160c34', glow: '#6b4fd6', glow2: '#c79a50',
  hull: { n: 5, body: [[-.8, .08, .1], [-.3, .22, .18], [.4, .2, .2], [.8, .08, .1]], wings: [[[.2, .1, 0], [.7, .4, .3], [.9, .1, .9], [.18, .05, .6]]], pods: [[.45, .1, .5, .09, .5]] },
  arrow: [['M7 2Q13 9 29 12Q13 15 7 22Q12 12 7 2Z', 0]],
  cockpit: {
    // A long keel with two swept blades on each side, the front pair reaching past the nose.
    craft: {
      plates: ['M-72 -74 Q0 -122 72 -74 Q40 -84 0 -84 Q-40 -84 -72 -74 Z', 'M-72 78 Q0 126 72 78 Q40 88 0 88 Q-40 88 -72 78 Z', 'M-80 -66 Q-134 4 -80 72 Q-87 40 -87 4 Q-87 -34 -80 -66 Z', 'M80 -66 Q134 4 80 72 Q87 40 87 4 Q87 -34 80 -66 Z'],
      at: [[0, -87], [0, 99], [-97, 8], [97, 8]],
      body: ['M0 -44 Q7 -22 6 -6 Q24 -14 30 -52 Q46 -14 22 10 L10 14 Q30 20 38 46 Q18 40 7 26 Q6 42 0 54 Q-6 42 -7 26 Q-18 40 -38 46 Q-30 20 -10 14 L-22 10 Q-46 -14 -30 -52 Q-24 -14 -6 -6 Q-7 -22 0 -44 Z', 'M0 -30 Q4 -18 0 -8 Q-4 -18 0 -30 Z M31 -38 Q34 -14 12 4 M-31 -38 Q-34 -14 -12 4 M30 38 Q20 24 8 18 M-30 38 Q-20 24 -8 18 M0 2 V44'],
    },
    ship: { middle: 'relic', extras: ['lampRow'], dash: '<i class="case"></i>' },
    ground: {},
    hover: {},
    signature: { name: 'A restored brass dial with an engraved speed scale', css: '.limb' },
    pieces: {
      /** The brass ring turns with the heading. The blade inside it points at the speed on a scale that never changes. */
      relic(kit, { keys = [] }) {
        const { svg, set } = kit; const { DASH, num, distance, altitude } = kit.format;
        const node = kit.el('div', 'centre relic'); const msg = kit.el('p', 'message plaque'); msg.setAttribute('role', 'status');
        const text = (x, y, cls, t = '') => svg('text', { x, y, class: cls }, t); const line = (a, r1, r2, cls) => svg('line', { x1: 0, x2: 0, y1: -r1, y2: -r2, transform: `rotate(${a})`, class: cls });
        const card = svg('g', { class: 'card' });
        for (let d = 0; d < 360; d += 5) card.append(line(d, 97, d % 30 ? (d % 10 ? 94.5 : 92.5) : 90.5, d % 30 ? 'cut' : 'cut deep'));
        for (let d = 0; d < 360; d += 30) card.append(svg('text', { x: 0, y: -81.5, transform: `rotate(${d})`, class: d % 90 ? 'num' : 'num main' }, { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d] ?? String(d)));
        const scale = svg('g', { class: 'scale' }, svg('path', { d: `M${at(72, -130)}A72 72 0 1 1 ${at(72, 130)}` }));
        SPEEDS.forEach((v, i) => {
          const next = SPEEDS[i + 1]; scale.append(line(angle(v), 72, 65, 'big')); if (next) for (let k = 1; k < 5; k++) scale.append(line(angle(v + (next - v) * k / 5), 72, 69));
          const [x, y] = polar(57.5, angle(v)); scale.append(text(x.toFixed(1), (y + 2.6).toFixed(1), 'fig', num(v)));
        });
        const hand = svg('path', { d: 'M0 -71 Q3.6 -56 5.4 -40 Q0 -43.5 -5.4 -40 Q-3.6 -56 0 -71 Z', class: 'hand' });
        const mark = svg('path', { d: 'M0 -76 Q2.2 -92 6 -109 Q0 -105 -6 -109 Q-2.2 -92 0 -76 Z', class: 'mark' });
        const hdg = text(0, -20, 'hdg'); const spd = text(0, 7, 'spd'); const unit = text(0, 18.5, 'unit'); const cap = text(0, 55, 'unit'); const alt = text(0, 67, 'alt');
        const horns = [-1, 1].flatMap((k) => [svg('path', { d: blade(100, k * 172, k * 17, 16), class: 'horn' }), svg('path', { d: blade(100, k * 172, k * 17, 16, true), class: 'ridge' })]);
        const metal = svg('linearGradient', { id: 'esperia-brass', x1: 0, y1: 0, x2: 1, y2: 1 }, ...[[0, '#a98147'], [.28, '#e6cb97'], [.5, '#b98f54'], [.74, '#dcb97e'], [1, '#94703c']].map(([offset, color]) => svg('stop', { offset, 'stop-color': color })));
        const face = svg('svg', { viewBox: '-118 -115 236 218', class: 'compass', role: 'img', 'aria-label': 'Heading, speed and height' },
          svg('defs', {}, metal), ...horns, svg('path', { d: `M${at(99, -128)}L${at(104, -123)}L${at(106, -125)}L${at(110, -119)}L${at(117, -116)}M${at(106, -125)}L${at(111, -127)}`, class: 'seam' }),
          svg('circle', { r: 98, class: 'limb', fill: 'url(#esperia-brass)' }), svg('circle', { r: 88.6, class: 'rim' }), svg('circle', { r: 77.6, class: 'rim' }), svg('circle', { r: 75.5, class: 'face' }), card, scale, svg('circle', { r: 37.5, class: 'pane' }), hand, mark, hdg, spd, unit, cap, alt);
        const pads = keys.map((d) => kit.key(d)); const row = kit.el('div', 'mkeys ckeys'); row.append(...pads.map((k) => k.node)); node.append(face, msg, row);
        return { node, update(f, alert) {
          const v = f?.vehicle; set(msg, alert?.text ?? v?.name ?? ''); node.dataset.level = alert?.level ?? '';
          const h = v?.heading ?? null; const s = v?.speed == null ? null : Math.abs(v.speed); const ground = v?.groundHeight ?? null; const up = altitude(ground ?? v?.altitude);
          card.setAttribute('transform', `rotate(${-(h ?? 0).toFixed(1)})`); set(hdg, h == null ? DASH : `${String(Math.round(h) % 360).padStart(3, '0')}°`);
          mark.style.display = h == null ? 'none' : ''; // without a heading the ring points nowhere
          hand.style.display = s == null ? 'none' : ''; if (s != null) hand.setAttribute('transform', `rotate(${angle(Math.min(s, END)).toFixed(1)})`); hand.classList.toggle('past', s > END);
          const [n, u] = s == null ? [DASH, ''] : s < 1e4 ? [num(s), 'm/s'] : distance(s).split(' '); set(spd, n); set(unit, s >= 1e4 ? `${u}/s` : u);
          const none = up[0] === DASH; set(cap, !v || none ? '' : ground == null ? 'Altitude' : 'Above ground'); set(alt, !v ? '' : kit.format.inSpace(v) ? 'Space' : none ? '' : up.join(' ')); pads.forEach((k) => k.update(f));
        } };
      },
    },
  },
};

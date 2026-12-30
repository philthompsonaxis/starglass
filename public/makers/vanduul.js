// Vanduul: a maw of four bone blades that close on the hull as the shields fall, a spine of warning thorns down one side, dark blood and bone.
// What each part means: docs/COCKPITS.md
/** One blade, pointing down at the middle from the top. The weaker the shield, the further it reaches. */
const n = (x) => x.toFixed(1);
const reach = (v) => 24 + 46 * v;
const outer = (t) => `C34 -${n(t + 22)} 27 -${n(t + 7)} 9 -${n(t)}`;
const blade = (t) => `M-54 -72 Q-8 -101 38 -81 ${outer(t)} C10 -${n(t + 13)} -4 -${n(Math.min(74, t + 26))} -54 -72 Z`;
const edge = (t) => `M38 -81 ${outer(t)} C22 -${n(t + 12)} 26 -${n(t + 24)} 22 -87 Z`; // its far side, in shadow
const TURN = ['', 'rotate(180)', 'rotate(270) scale(-1 1)', 'rotate(90) scale(-1 1)']; // front, back, left, right

export default {
  code: 'VNCL', file: 'vanduul', finished: true,
  name: 'Vanduul', surround: ['vanduul', 411, 581, 66, 34, 92], title: 'Vanduul', makers: ['VNCL'], match: /vanduul/i, shape: 'blade', frame: 'blade', rail: 'split', tex: 'veins', sides: 4, dial: 'ring', dash: '7 1.5', scene: 'embers', boot: 'glitch', tone: 147,
  font: '"Chakra Petch"', display: '"Metal Mania"', ds: 1.3, style: 'italic', caps: true, scale: .9, bg: '#0a0504', glass: '#120504', line: '#9c4030', ink: '#f8ecd8', dim: '#cfae98', accent: '#e6d5b4', onAccent: '#1c0703', glow: '#8c1a0c', glow2: '#ff5a1f',
  hull: { n: 5, body: [[-.5, .05, .05], [-.2, .15, .13], [.4, .14, .1], [.8, .04, .04]], wings: [[[.1, 0, .1], [.8, .1, -.3], [1.3, .05, -1], [1, .1, .1], [.15, 0, .5]], [[.1, -.05, .2], [.5, -.35, .1], [.7, -.5, -.4], [.12, -.05, .45]]], pods: [[.22, 0, .5, .06, .4]] },
  arrow: [['M4 0L29 12L4 24L13 14.5L7 12L13 9.5Z']],
  cockpit: {
    craft: { // hooked shield plates about a craft with one long and one short blade
      plates: ['M-78 -62 C-50 -100 40 -108 80 -70 C40 -74 -30 -78 -78 -62 Z', 'M78 66 C50 104 -40 112 -80 74 C-40 78 30 82 78 66 Z', 'M-66 62 C-108 40 -118 -34 -84 -66 C-80 -30 -84 26 -66 62 Z', 'M66 -56 C108 -34 118 40 84 72 C80 36 84 -20 66 -56 Z'],
      at: [[4, -81], [-4, 94], [-92, 4], [92, 10]],
      body: ['M2 -30 L9 -12 L20 -8 C38 -14 46 -32 44 -56 C58 -26 52 8 22 20 L12 24 L6 46 L0 28 L-8 38 L-10 22 L-22 18 C-46 10 -54 -8 -46 -32 C-42 -16 -34 -10 -20 -8 L-7 -12 Z', 'M1 -18 L6 -4 L1 10 L-5 -4 Z M20 -8 C16 4 16 10 22 20 M-20 -8 C-16 4 -16 10 -22 18 M8 16 L-8 16'],
    },
    ship: { middle: 'maw', extras: ['lampRow'], dash: '' },
    ground: {},
    hover: {},
    signature: { name: 'Four blades that close on the hull as the shields fall', css: '.fang' },
    pieces: {
      /** The hull in the middle, a blade for each shield side, and the heading on a ring of thorns round them. */
      maw(kit, { keys = [] }) {
        const { el, svg, set, format } = kit; const node = el('div', 'centre maw'); const msg = el('p', 'message'); msg.setAttribute('role', 'status');
        const card = svg('g', { class: 'card' });
        for (let d = 0; d < 360; d += 10) card.append(svg('path', { d: d % 30 ? 'M-1.3 -104 L1.5 -104 L.6 -98 Z' : 'M-3.4 -107 L2.6 -105 L1.2 -93 Z', transform: `rotate(${d})`, class: d % 30 ? 'thorn' : 'thorn big' }));
        for (const [t, d] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) card.append(svg('text', { y: -109, transform: `rotate(${d})`, class: 'pole' }, t));
        const fangs = TURN.map((turn) => svg('g', { transform: turn, class: 'fang none' }, svg('path', { d: blade(70) }), svg('path', { d: edge(70), class: 'edge' })));
        const says = [[7, -70], [-7, 80], [-74, 12], [74, -2]].map(([x, y]) => svg('text', { x, y, class: 'fval' }));
        const core = svg('path', { d: 'M1 -23 L13 -13 L22 2 L12 15 L-2 23 L-14 13 L-22 -3 L-12 -14 Z', class: 'core' }); const hull = svg('text', { y: 4, class: 'hval' }); const cap = svg('text', { y: 14, class: 'hcap' }, 'Hull');
        const veins = svg('path', { d: 'M18 -18 C34 -28 38 -46 62 -58 M34 -30 C48 -30 54 -36 70 -34 M-16 -18 C-30 -34 -48 -34 -56 -62 M-34 -33 C-46 -28 -60 -34 -74 -28 M-18 18 C-28 36 -48 34 -60 60 M-37 35 C-50 32 -58 38 -72 32 M18 18 C38 28 34 46 58 62 M34 34 C46 30 58 36 72 28', class: 'veins' });
        const face = svg('svg', { viewBox: '-127 -124 254 248', class: 'jaws', role: 'img', 'aria-label': 'Shield sides, hull and heading' }, svg('circle', { r: 91, class: 'throat' }), veins, ...fangs, core, hull, cap, ...says, card, svg('path', { d: 'M0 -101 L5.5 -88 L0 -91 L-5.5 -88 Z', class: 'bow' }));
        const read = el('div', 'reads'); const spd = el('strong'); const hdg = el('span'); const alt = el('span'); read.append(spd, hdg, alt);
        const row = kit.group('mkeys ckeys', keys.map((k) => kit.key(k))); node.append(msg, face, read, row.node); const was = [];
        return { node, update(f, alert) {
          const v = f?.vehicle; set(msg, alert?.text ?? v?.name ?? ''); node.dataset.level = alert?.level ?? '';
          const sides = kit.shieldFaces(v?.shields);
          fangs.forEach((p, i) => {
            const x = sides[i] ?? null; if (was[i] === x) return; was[i] = x;
            p.setAttribute('class', `fang ${x == null ? 'none' : kit.level('shields', x)}`); if (x != null) { const t = reach(kit.clamp(x)); p.firstChild.setAttribute('d', blade(t)); p.lastChild.setAttribute('d', edge(t)); } set(says[i], x == null ? '' : format.pct(x)); says[i].setAttribute('class', `fval ${kit.level('shields', x)}`);
          });
          const h = v?.hull ?? null; set(hull, format.pct(h)); node.dataset.hull = kit.level('hull', h);
          const to = v?.heading ?? null; card.classList.toggle('unsent', to == null); card.setAttribute('transform', `rotate(${-(to ?? 0).toFixed(1)})`); set(hdg, to == null ? format.DASH : `${String(Math.round(to) % 360).padStart(3, '0')}°`);
          const s = v?.speed; set(spd, s == null ? format.DASH : s < 1e4 ? `${format.num(s)} m/s` : `${format.distance(s)}/s`);
          const a = format.altitude(v?.altitude); set(alt, format.inSpace(v) ? 'Space' : a[0] === format.DASH ? format.DASH : a.join(' ')); row.update(f);
        } };
      },
    },
  },
};

// Banu: a merchant's stall. Lanterns on a string are the warning lights, the displays hang under arched canopies, and the fuel glows in a glass orb.
// What each part means: docs/COCKPITS.md

export default {
  code: 'BANU', file: 'banu', finished: true,
  name: 'Banu', surround: ['banu', 406, 586, 58, 34, 90], title: 'Banu', makers: ['BANU'], match: /\bbanu\b/i, shape: 'lens', frame: 'leaf', rail: 'split', tex: 'scales', sides: 0, dial: 'orb', dash: '1 1.6', scene: 'mandala', boot: 'iris', tone: 494,
  font: '"Sofia Sans Condensed"', display: '"Metamorphous"', ds: 0.84, style: 'normal', scale: 1, bg: '#140607', glass: '#1a0709', line: '#e0785c', ink: '#fff1e6', dim: '#dba793', accent: '#ffb35c', onAccent: '#2b0b00', glow: '#ff2f4e', glow2: '#ffbe3d', crit: '#ff5cf0',
  hull: { n: 12, body: [[-1, .04, .04], [-.6, .16, .2], [0, .26, .16], [.5, .2, .22], [1, .05, .06]], wings: [[[.2, .05, -.2], [.6, .3, .1], [.75, .1, .6], [.2, 0, .5]]], pods: [[.4, -.05, .5, .1, .5]] },
  arrow: [['M17 2L28 12L17 22L21 12Z'], ['M11 6L17 12L11 18L5 12Z']],
  cockpit: {
    craft: {
      plates: ['M-64 -68 Q0 -116 64 -68 Q0 -70 -64 -68 Z', 'M-64 74 Q0 122 64 74 Q0 76 -64 74 Z', 'M-68 -56 Q-120 3 -68 62 Q-71 3 -68 -56 Z', 'M68 -56 Q120 3 68 62 Q71 3 68 -56 Z'],
      at: [[0, -76], [0, 90], [-82, 7], [82, 7]],
      body: ['M0 -46 C10 -40 13 -28 12 -18 C20 -14 25 -6 25 4 C36 0 46 4 52 -10 C56 12 46 28 24 26 C18 36 10 42 0 46 C-10 42 -18 36 -24 26 C-46 28 -56 12 -52 -10 C-46 4 -36 0 -25 4 C-25 -6 -20 -14 -12 -18 C-13 -28 -10 -40 0 -46 Z', 'M0 -36 C5 -31 6 -25 5 -20 Q0 -17 -5 -20 C-6 -25 -5 -31 0 -36 Z M0 -10 C10 -6 14 4 0 20 C-14 4 -10 -6 0 -10 Z M-18 24 Q0 34 18 24 M28 12 Q40 14 48 4 M-28 12 Q-40 14 -48 4'],
    },
    ship: { middle: 'orb', extras: ['lampRow'], compass: { top: 'lampRow' }, dash: '' },
    ground: { middle: 'stall' },
    hover: { middle: ['stall', { height: true }] },
    signature: { name: 'A string of lanterns: the warning lights, and one for each step of a contract', css: '.lamprow .lamp' },
    pieces: {
      /** The compass is a string of beads. Inside it two crescents hold quantum fuel and boost, and the orb is filled with the hydrogen left. */
      orb(kit, { keys = [] }) {
        const { el, svg, set, clamp } = kit; const node = el('div', 'centre orb'); const msg = el('p', 'message'); msg.setAttribute('role', 'status');
        const text = (x, y, cls) => svg('text', { x, y, class: cls }); const card = svg('g', { class: 'card' });
        for (let d = 0; d < 360; d += 10) if (d % 90) card.append(svg('circle', { cy: -99, r: d % 30 ? 1.5 : 3.1, transform: `rotate(${d})`, class: d % 30 ? 'bead' : 'bead big' }));
        for (const [t, d] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) card.append(svg('g', { transform: `rotate(${d})` }, svg('circle', { cy: -98, r: 8.5, class: `charm${d ? '' : ' north'}` }), svg('text', { y: -94, class: 'deg main' }, t)));
        /** Crescents: the whole shape in the dark, and the same shape in light up to its level. */
        const crescent = (side, name, label, read) => {
          const [out, back] = side > 0 ? [1, 0] : [0, 1]; const d = `M${side * 38} -77 A86 86 0 0 ${out} ${side * 38} 77 A104 104 0 0 ${back} ${side * 38} -77 Z`;
          const cut = svg('rect', { x: side > 0 ? 30 : -90, y: 77, width: 60, height: 154 }); const id = `banu-${name}`;
          const lit = svg('path', { d, class: 'clit', 'clip-path': `url(#${id})` }); const word = text(side * 111, -99, 'cword'); const val = text(side * 111, -86, 'cval'); const g = svg('g', { class: side > 0 ? 'cres right' : 'cres' }, svg('clipPath', { id }, cut), svg('path', { d, class: 'cdark' }), lit, word, val);
          return { node: g, update(f) { const v = f ? read(f) ?? null : null; cut.setAttribute('y', (77 - clamp(v) * 154).toFixed(1)); set(word, v == null ? '' : label); set(val, v == null ? '' : `${kit.format.pct(v)}%`); g.dataset.level = kit.level(name, v); } };
        };
        const sides = [crescent(-1, 'quantumFuel', 'Quantum', (f) => f.vehicle?.quantumFuel), crescent(1, 'boost', 'Boost', (f) => f.vehicle?.boost?.reserves)];
        const fuel = svg('g', { class: 'fuel' }, svg('path', { d: 'M-140 0 Q-122 -5 -105 0 T-70 0 T-35 0 T0 0 T35 0 T70 0 T105 0 V150 H-140 Z' }), svg('path', { d: 'M-140 0 Q-122 -5 -105 0 T-70 0 T-35 0 T0 0 T35 0 T70 0 T105 0', class: 'surface' }));
        const glass = svg('g', { class: 'glass-orb' }, svg('circle', { r: 66, class: 'back' }), svg('g', { 'clip-path': 'url(#banu-orb)' }, fuel), svg('path', { d: 'M-53 -27 A59.5 59.5 0 0 1 -20 -56 Q-43 -46 -53 -27 Z', class: 'shine' }), svg('circle', { r: 66, class: 'rim' }));
        const hdg = text(0, -31, 'hdg'); const spd = text(0, 5, 'spd'); const unit = text(0, 17, 'unit'); const alt = text(0, 30, 'alt'); const left = text(0, 46, 'left');
        const dial = svg('svg', { viewBox: '-112 -110 224 220', class: 'compass', role: 'img', 'aria-label': 'Heading, speed, hydrogen, quantum fuel and boost' }, svg('clipPath', { id: 'banu-orb' }, svg('circle', { r: 64 })), svg('circle', { r: 99, class: 'thread' }), card, svg('path', { d: 'M0 -86 L5 -78 L0 -70 L-5 -78 Z', class: 'mark' }), ...sides.map((s) => s.node), glass, hdg, spd, unit, alt, left);
        const pads = keys.map((d) => kit.key(d, 'mkey coin')); const row = el('div', 'mkeys ckeys'); row.append(...pads.map((k) => k.node)); node.append(msg, dial, row);
        return { node, update(f, alert) {
          const v = f?.vehicle; const { DASH, num, pct, distance, altitude } = kit.format;
          set(msg, alert?.text ?? v?.name ?? ''); node.dataset.level = alert?.level ?? '';
          card.classList.toggle('unsent', v?.heading == null); card.setAttribute('transform', `rotate(${(-(v?.heading ?? 0)).toFixed(1)})`); set(hdg, v?.heading == null ? '' : `${String(Math.round(v.heading) % 360).padStart(3, '0')}°`);
          const s = v?.speed; const [n, u] = s == null ? [DASH, ''] : s >= 1e4 ? distance(s).split(' ') : [num(s), 'm']; set(spd, n); set(unit, u ? `${u}/s` : '');
          const a = altitude(v?.altitude); set(alt, a[0] === DASH ? '' : a.join(' '));
          const h = v?.hydrogen ?? null; const l = kit.level('hydrogen', h); glass.dataset.level = l; glass.style.setProperty('--v', clamp(h)); fuel.setAttribute('transform', `translate(0 ${(66 - clamp(h) * 132).toFixed(1)})`); fuel.style.display = h == null ? 'none' : ''; set(left, h == null ? '' : l === 'crit' ? `Low fuel ${pct(h)}%` : `Hydrogen ${pct(h)}%`); left.dataset.level = l;
          sides.forEach((x) => x.update(f)); pads.forEach((k) => k.update(f));
        } };
      },
      /** What a ground or hover vehicle has in the middle, with a lantern for each step of the contract. A step that is done is lit. */
      stall(kit, options) {
        const mid = kit.piece('driveMiddle', options); const string = kit.el('div', 'steps'); const lights = kit.el('div', 'string'); const word = kit.el('small'); string.append(lights, word); mid.node.querySelector('.dname').append(string);
        return { node: mid.node, update(f, alert) {
          mid.update(f, alert); const { total = 0, done = 0 } = f?.contract ?? {}; const some = total > 0 && total <= 10; kit.show(string, some); if (!some) return;
          kit.list(lights, `${done}/${total}`, () => Array.from({ length: total }, (_, i) => { const l = kit.el('i', i < done ? 'lit' : ''); l.style.setProperty('--y', Math.sqrt(1 - ((2 * i + 1) / total - 1) ** 2).toFixed(2)); return l; })); kit.set(word, `Contract: ${done} of ${total} steps done`);
        } };
      },
    },
  },
};

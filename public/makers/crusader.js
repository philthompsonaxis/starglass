// Crusader: a calm airliner flight deck. One wide arch carries the heading and both fuels, over arched slate-blue displays and white keys.
// What each part means: docs/COCKPITS.md

/** The big circle the arch is a piece of: 1000 wide, 60 high. A place on it by its angle from the top, in degrees. */
const [CX, R, TOP] = [500, 2113, 12];
const on = (deg, r = R) => { const a = (deg * Math.PI) / 180; return `${(CX + r * Math.sin(a)).toFixed(1)} ${(TOP + R - r * Math.cos(a)).toFixed(1)}`; };
const bow = (a, b, r = R) => `M${on(a, r)}A${r} ${r} 0 0 ${b > a ? 1 : 0} ${on(b, r)}`;
/** One degree of heading takes this many degrees of the arch, so that 100 degrees of the horizon fit between the fuels. */
const STEP = 0.066;
const NAMES = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
/** The game does not send a top speed, so a gauge ends at a round number above the speed. */
const above = (v) => [100, 250, 500, 1000, 2000].find((n) => v <= n) ?? 10 ** Math.ceil(Math.log10(v));

export default {
  code: 'CRUS', file: 'crusader', finished: true,
  name: 'Crusader', surround: ['crusader', 298, 694, 84, 60, 116], title: 'Crusader Industries', makers: ['CRUS'], match: /crusader/i, shape: 'arch', frame: 'arch', rail: 'split', tex: 'smooth', sides: 0, dial: 'ring', dash: '', scene: 'clouds', boot: 'iris', tone: 830,
  font: '"Sofia Sans Condensed"', display: '"Sofia Sans Condensed"', style: 'normal', scale: 1.04, bg: '#14161d', glass: '#131c33', line: '#9fb8ee', ink: '#ffffff', dim: '#c0cce6', accent: '#eaf2ff', onAccent: '#0c1732', glow: '#7aa5ff', glow2: '#ff9d6a',
  hull: { n: 10, body: [[-1, .08, .06], [-.5, .2, .14], [.4, .24, .17], [.9, .16, .12]], wings: [[[.22, .04, -.1], [1, .1, .5], [1, .1, .65], [.22, .04, .5]], [[.14, .12, .6], [.4, .4, .95], [.4, .4, 1.05], [.14, .12, .85]]], pods: [[.55, .02, .3, .11, .5]] },
  arrow: [['M9 3Q19 6 24 12Q19 18 9 21', 2.4]], arrowRound: true,
  cockpit: {
    craft: {
      plates: ['M-74 -72 Q0 -116 74 -72 L64 -58 Q0 -96 -64 -58 Z', 'M-74 76 Q0 114 74 76 L64 62 Q0 95 -64 62 Z', 'M-86 -58 Q-116 2 -86 62 L-72 54 Q-98 2 -72 -50 Z', 'M86 -58 Q116 2 86 62 L72 54 Q98 2 72 -50 Z'],
      at: [[0, -81], [0, 93], [-94, 6], [94, 6]],
      body: ['M0 -50 C9 -46 12 -32 12 -18 L12 -8 L56 14 Q60 17 60 22 L58 25 L13 16 L10 34 L25 42 V47 L0 45 L-25 47 V42 L-10 34 L-13 16 L-58 25 L-60 22 Q-60 17 -56 14 L-12 -8 V-18 C-12 -32 -9 -46 0 -50 Z', 'M-7 -37 Q0 -43 7 -37 L6 -32 Q0 -36 -6 -32 Z M27 -6 h8 v18 h-8 Z M-27 -6 h-8 v18 h8 Z M0 -26 V32'],
    },
    ship: { middle: 'engines', extras: ['horizon'], compass: { top: 'horizon' }, dash: '' },
    ground: { extras: ['horizon'] },
    hover: { extras: ['horizon'] },
    signature: { name: 'One wide arch with the heading in the middle and a fuel at each end', css: '.horizon' },
    pieces: {
      /** The arch: hydrogen on the left, quantum fuel on the right, and between them the horizon as it passes by. The warning lights hang under it. */
      horizon(kit) {
        const { svg, el, set } = kit;
        const fuels = [['hydrogen', 'Hydrogen', -13.35, -4.35], ['quantumFuel', 'Quantum fuel', 13.35, 4.35]].map(([name, label, from, to], i) => {
          const fill = svg('path', { d: bow(from, to), class: 'hfill', pathLength: 100 }); const text = el('div', `hfuel ${i ? 'b' : 'a'}`); const value = el('b'); const note = el('small');
          text.append(el('span', '', label), value, note);
          const g = svg('g', { class: 'hbow' }, svg('path', { d: bow(from, to), class: 'htrack' }), fill);
          return { g, text, update(f) {
            const v = f?.vehicle?.[name] ?? null; const l = kit.level(name, v);
            g.toggleAttribute('hidden', v == null); kit.show(text, v != null); if (v == null) return;
            fill.style.strokeDasharray = `${(kit.clamp(v) * 100).toFixed(1)} 200`; g.dataset.level = l; text.dataset.level = l;
            set(value, `${kit.format.pct(v)}%`); set(note, l === 'crit' ? 'Low' : '');
          } };
        });
        const card = svg('g', { class: 'hcard' }); const names = [];
        for (let d = -60; d <= 420; d += 5) {
          const a = d * STEP; const q = (d + 360) % 360; card.append(svg('path', { d: `M${on(a, R - 2)}L${on(a, R - (d % 10 ? 6 : d % 30 ? 9 : 13))}`, class: d % 30 ? 'htick' : 'htick big' }));
          if (d % 30 === 0) { const [x, y] = on(a, R - 24).split(' '); const n = svg('text', { x, y, transform: `rotate(${a.toFixed(2)} ${x} ${y})`, class: q in NAMES ? 'hname main' : 'hname' }, NAMES[q] ?? String(q / 10).padStart(2, '0')); names.push([n, d]); card.append(n); }
        }
        const scale = svg('g', { class: 'hscale' }, svg('path', { d: bow(-3.95, 3.95), class: 'hline' }), svg('g', { 'clip-path': 'url(#crusader-view)' }, card), svg('path', { d: `M${CX} ${TOP + 1}l-6 -9h12Z`, class: 'hmark' }));
        const pic = svg('svg', { viewBox: '0 0 1000 76', class: 'harch', role: 'img', 'aria-label': 'Heading, hydrogen and quantum fuel' },
          svg('defs', {}, svg('clipPath', { id: 'crusader-view' }, svg('path', { d: `${bow(-3.95, 3.95)}L${on(3.95, R - 40)}${bow(3.95, -3.95, R - 40).replace('M', 'L')}Z` }))), ...fuels.map((x) => x.g), scale);
        const read = el('strong', 'hread'); const lamps = kit.piece('lampRow'); const node = el('div', 'horizon');
        node.append(pic, fuels[0].text, read, fuels[1].text, lamps.node);
        return { node, update(f) {
          const h = f?.vehicle?.heading ?? null; scale.toggleAttribute('hidden', h == null);
          if (h != null) { const to = ((h % 360) + 360) % 360; card.setAttribute('transform', `rotate(${(-to * STEP).toFixed(3)} ${CX} ${TOP + R})`); for (const [n, d] of names) n.toggleAttribute('hidden', Math.abs(d - to) > 56); }
          set(read, h == null ? '' : `${String(Math.round(h) % 360).padStart(3, '0')}°`);
          fuels.forEach((x) => x.update(f)); lamps.update(f);
        } };
      },
      /** Two round engine gauges, speed and boost, with their numbers in boxes; the quiet readings and the four keys below. */
      engines(kit, { keys = [] }) {
        const { svg, el, set, format } = kit; const at = (r, d) => { const a = (d * Math.PI) / 180; return `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`; };
        const ARC = `M${at(48, 0)}A48 48 0 1 1 ${at(48, 210)}`;
        const gauge = (label) => {
          const wedge = svg('path', { class: 'ewedge' }); const hand = svg('path', { d: 'M0 0H48', class: 'ehand' }); const value = svg('text', { x: 28, y: -19, class: 'enum' }); const end = svg('text', { x: -50, y: -36, class: 'eend' });
          const ticks = [0, 1, 2, 3, 4, 5, 6].map((i) => svg('path', { d: `M${at(48, i * 35)}L${at(i % 2 ? 44 : 41, i * 35)}`, class: 'etick' }));
          const cap = el('span'); const box = el('div', 'egauge'); box.append(svg('svg', { viewBox: '-56 -48 116 102', role: 'img', 'aria-label': label }, wedge, svg('path', { d: ARC, class: 'erim' }), ...ticks, hand, svg('rect', { x: 0, y: -44, width: 57, height: 33, rx: 6, class: 'ebox' }), value, end), cap);
          return { node: box, show(v, text, top, caption, level = '') {
            const a = kit.clamp(v) * 210; wedge.setAttribute('d', v == null || a < 1 ? '' : `M0 0L${at(48, 0)}A48 48 0 ${a > 180 ? 1 : 0} 1 ${at(48, a)}Z`);
            hand.toggleAttribute('hidden', v == null); hand.setAttribute('transform', `rotate(${a.toFixed(1)})`); set(value, text); value.classList.toggle('long', text.length > 4); set(end, top); set(cap, caption); box.dataset.level = level;
          } };
        };
        const node = el('div', 'centre engines'); const msg = el('p', 'message'); msg.setAttribute('role', 'status');
        const [speed, boost] = [gauge('Speed'), gauge('Boost')]; const pair = el('div', 'epair'); pair.append(speed.node, boost.node);
        const facts = [['Load', (v) => (v.g == null ? null : `${format.num(v.g, 1)} G`)], ['Height', (v) => { const a = format.altitude(v.altitude); return format.inSpace(v) ? 'Space' : a[0] === format.DASH ? null : a.join(' '); }], ['Climb', (v) => (v.climb == null ? null : `${format.signed(v.climb)} m/s`)]].map(([label, get]) => { const n = el('div'); const b = el('b'); n.append(el('span', '', label), b); return { n, update: (f) => set(b, (f?.vehicle && get(f.vehicle)) ?? format.DASH) }; });
        const row = el('div', 'efacts'); row.append(...facts.map((x) => x.n));
        const pads = keys.map((d) => kit.key(d)); const pad = el('div', 'mkeys ckeys'); pad.append(...pads.map((p) => p.node));
        node.append(msg, pair, row, pad);
        return { node, update(f, alert) {
          const v = f?.vehicle; set(msg, alert?.text ?? v?.name ?? ''); node.dataset.level = alert?.level ?? '';
          const pace = v?.speed == null ? null : Math.abs(v.speed); const far = pace != null && pace >= 1e4; const [n, unit] = pace == null ? [format.DASH, 'm'] : far ? format.distance(pace).split(' ') : [format.num(pace), 'm'];
          const top = pace == null ? null : above(pace); speed.show(pace == null ? null : pace / top, n, top == null ? '' : far ? format.distance(top) : format.num(top), `Speed, ${unit}/s`);
          const b = v?.boost?.reserves ?? null; const l = kit.level('boost', b); boost.show(b, format.pct(b), b == null ? '' : '100', l === 'crit' ? 'Boost, low' : 'Boost, %', l);
          facts.forEach((x) => x.update(f)); pads.forEach((p) => p.update(f));
        } };
      },
    },
  },
};

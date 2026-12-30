// Anvil: a painted metal T of caution lights and moving tapes, with a dark display bolted in on each side.
// What each part means: docs/COCKPITS.md
export default {
  code: 'ANVL', file: 'anvil', finished: true,
  name: 'Anvil', surround: ['anvil', 645, 347, 84, 60, 116], title: 'Anvil Aerospace', makers: ['ANVL'], match: /anvil/i, shape: 'bracket', frame: 'bracket', rail: 'bottom', tex: 'panel', sides: 0, dial: 'tape', dash: '4 2', scene: 'radar', boot: 'crt', tone: 392,
  font: '"Saira Condensed"', display: '"Saira Stencil One"', ds: 0.88, style: 'normal', caps: true, scale: 1, bg: '#0c0f09', glass: '#0a0f07', line: '#93a56a', ink: '#f3f1dd', dim: '#c0c4a2', accent: '#b9f03c', onAccent: '#141c02', glow: '#6f9a1c', glow2: '#e2cf9a',
  hull: { n: 6, body: [[-1, .06, .05], [-.4, .15, .14], [.3, .2, .15], [.9, .18, .13]], wings: [[[.18, .04, .1], [.65, 0, .35], [.65, 0, .7], [.18, .04, .65]], [[.12, .1, .6], [.32, .45, .9], [.32, .45, 1.1], [.12, .1, .95]]], pods: [[.13, 0, .85, .11, .35]] },
  arrow: [['M5 2H10.5L18 12L10.5 22H5L12.5 12Z'], ['M14.5 2H20L27.5 12L20 22H14.5L22 12Z']],
  cockpit: {
    craft: {
      plates: ['M-72 -78 V-96 H72 V-78 H56 V-84 H-56 V-78 Z', 'M-72 80 V98 H72 V80 H56 V86 H-56 V80 Z', 'M-84 -62 H-104 V66 H-84 V50 H-91 V-46 H-84 Z', 'M84 -62 H104 V66 H84 V50 H91 V-46 H84 Z'],
      at: [[0, -72], [0, 78], [-79, 5], [79, 5]],
      body: ['M-7 -50 H7 L12 -34 V-16 L20 -10 L56 6 V24 H22 V34 L34 42 V50 H15 V44 H5 V48 H-5 V44 H-15 V50 H-34 V42 L-22 34 V24 H-56 V6 L-20 -10 L-12 -16 V-34 Z', 'M-6 -36 L-3 -44 H3 L6 -36 V-24 H-6 Z M-12 -8 H12 V22 H-12 Z M-12 7 H12 M20 26 V44 M-20 26 V44 M44 4 V-8 M50 7 V-3 M-44 4 V-8 M-50 7 V-3'],
    },
    ship: { middle: 'tapes', extras: ['caution'], compass: { top: 'caution' }, dash: '' },
    ground: { extras: ['caution'] },
    hover: { extras: ['caution'] },
    signature: { name: 'A master caution block that names what is wrong, between the caution lights', css: '.master' },
    pieces: {
      /** The caution lights, five on each side of a block that says the alert, or names the lights that are lit. */
      caution(kit) {
        const { el, set } = kit; const lights = kit.piece('lampRow'); const [a, b] = lights.node.children;
        const node = el('div', 'caution'); const block = el('div', 'master'); const kind = el('small'); const text = el('b'); const words = el('p'); block.setAttribute('role', 'status');
        words.append(kind, text); block.append(el('i'), words, el('i')); node.append(a, block, b);
        const names = [['misl', 'Missile'], ['hit', 'Hit'], ['prox', 'Proximity'], ['shld', 'Shields'], ['pwr', 'Power'], ['thr', 'Thrusters'], ['cool', 'Cooling'], ['wpn', 'Weapons'], ['radr', 'Radar'], ['qdrv', 'Quantum']];
        return { node, update(f, alert) {
          const lamps = f?.vehicle?.lamps; const is = (how) => names.filter(([k]) => lamps?.[k]?.startsWith(how)).map(([, n]) => n);
          const major = is('major'); const lit = [...major, ...is('minor')];
          const level = alert?.level ?? (major.length ? 'serious' : lit.length ? 'warning' : '');
          if (block.dataset.level !== level) block.dataset.level = level;
          set(kind, !f ? '' : alert?.level === 'critical' ? 'Master warning' : level ? 'Master caution' : lamps ? 'No cautions' : '');
          set(text, alert?.text ?? (lit.length ? `Check ${lit.slice(0, 2).join(', ')}${lit.length > 2 ? ` +${lit.length - 2}` : ''}` : f?.vehicle?.name ?? ''));
          lights.update(f);
        } };
      },
      /** The heading on a sliding tape, the speed and the height on two ladders, and the two fuels. */
      tapes(kit, { keys = [] }) {
        const { el, svg, set, clamp, format: { DASH, pct, num, altitude, distance } } = kit;
        const node = el('div', 'centre tapes'); const PX = 2.1;
        const card = svg('g'); const marks = [];
        for (let d = -50; d <= 410; d += 5) card.append(svg('line', { x1: d * PX, x2: d * PX, y1: 30, y2: d % 10 ? 26 : 21, class: d % 30 ? 'tick' : 'tick big' }));
        for (let d = -30; d <= 390; d += 30) { const at = (d + 360) % 360; const t = svg('text', { x: d * PX, y: 16, class: at % 90 ? 'deg' : 'deg main' }, { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[at] ?? String(at / 10).padStart(2, '0')); card.append(t); marks.push([d, t]); }
        const hdg = svg('text', { y: 47, class: 'hdg' });
        const tape = svg('svg', { viewBox: '-90 3 180 49', class: 'htape', role: 'img', 'aria-label': 'Heading' }, svg('path', { d: 'M-88 30H88', class: 'base' }), card, svg('path', { d: 'M0 30L5 36H20V50H-20V36H-5Z', class: 'box' }), hdg);
        /** A ladder that slides past a window with the value in it. */
        const ladder = (label, right) => {
          const rungs = Array.from({ length: 6 }, () => { const g = svg('g', {}, svg('path', { d: right ? 'M3 0H12M3 11H7' : 'M107 0H98M107 11H103', class: 'tick big' })); const t = svg('text', { x: right ? 16 : 94, y: 4, class: right ? 'rung r' : 'rung' }); g.append(t); return [g, t]; });
          const val = svg('text', { x: right ? 62 : 48, y: 48, class: 'spd' }); const unit = svg('text', { x: right ? 62 : 48, y: 57.5, class: 'unit' }); const cap = svg('text', { x: right ? 107 : 3, y: 10, class: right ? 'cap r' : 'cap' }, label);
          const pic = svg('svg', { viewBox: '0 0 110 90', class: 'ladder', role: 'img', 'aria-label': label }, svg('path', { d: right ? 'M3 2V88' : 'M107 2V88', class: 'base' }), ...rungs.map(([g]) => g), svg('path', { d: right ? 'M5 45L15 36V27H109V63H15V54Z' : 'M105 45L95 36V27H1V63H95V54Z', class: 'box' }), cap, val, unit);
          const short = (n) => { const a = Math.abs(n); return a >= 1e6 ? `${num(n / 1e6)}M` : a >= 1e4 ? `${num(n / 1e3)}k` : num(n); };
          return { pic, show(v, text, small) {
            set(val, text); set(unit, small); val.setAttribute('y', small ? 48 : 53); val.classList.toggle('long', text.length > 5);
            const step = v == null ? 0 : 10 ** Math.max(1, Math.floor(Math.log10(Math.max(100, Math.abs(v)))));
            rungs.forEach(([g, t], i) => {
              const n = v == null ? 0 : (Math.floor(v / step) + i - 2) * step; const y = 45 - (n - v) / (step || 1) * 22;
              const on = v != null && y > 5 && y < 85 && (y < 22 || y > 68) && (right || n >= 0); g.setAttribute('visibility', on ? 'visible' : 'hidden');
              if (on) { g.setAttribute('transform', `translate(0 ${y.toFixed(1)})`); set(t, short(n)); }
            });
          } };
        };
        const speed = ladder('Speed', false); const high = ladder('Height', true); const both = el('div', 'ladders'); both.append(speed.pic, high.pic);
        const fuels = [['Hydrogen', 'hydrogen'], ['Quantum', 'quantumFuel']].map(([label, name]) => { const row = el('div', 'fuel'); const bar = el('i'); const b = el('b'); row.append(el('span', '', label), bar, b); return { row, update(v) { bar.style.setProperty('--v', clamp(v)); row.dataset.level = kit.level(name, v); set(b, v == null ? DASH : `${kit.low(name, v) ? 'Low ' : ''}${pct(v)}%`); } }; });
        const tanks = el('div', 'fuels'); tanks.append(...fuels.map((x) => x.row));
        const pads = keys.map((d) => kit.key(d)); const row = el('div', 'mkeys ckeys'); row.append(...pads.map((k) => k.node));
        node.append(tape, both, tanks, row);
        return { node, update(f) {
          const v = f?.vehicle; const h = v?.heading ?? null;
          card.setAttribute('transform', `translate(${(-(h ?? 0) * PX).toFixed(1)} 0)`); card.setAttribute('visibility', h == null ? 'hidden' : 'visible');
          marks.forEach(([d, t]) => t.setAttribute('visibility', h != null && Math.abs(d - h) < 38 ? 'visible' : 'hidden'));
          set(hdg, h == null ? DASH : `${String(Math.round(h) % 360).padStart(3, '0')}°`);
          const ms = v?.speed == null ? null : Math.abs(v.speed); const s = ms == null ? [DASH, ''] : ms < 1e4 ? [num(ms), 'm/s'] : `${distance(ms)}/s`.split(' ');
          speed.show(ms, s[0], s[1]);
          const a = altitude(v?.altitude); high.show(a[0] === DASH ? null : v.altitude, kit.format.inSpace(v) ? 'Space' : a[0], a[1]);
          fuels[0].update(v?.hydrogen ?? null); fuels[1].update(v?.quantumFuel ?? null); pads.forEach((k) => k.update(f));
        } };
      },
    },
  },
};

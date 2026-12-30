// Gatac: faceted panes on dark violet glass, read from top to bottom: hanging warning shards, upright gauges at both edges and a spine of three filling shards.
// What each part means: docs/COCKPITS.md
export default {
  code: 'GAMA', file: 'gatac', finished: true,
  name: 'Gatac', surround: ['gatac', 446, 546, 88, 60, 136], title: 'Gatac Manufacture', makers: ['GAMA', 'GATA'], match: /gatac/i, shape: 'shard', frame: 'hex', rail: 'split', tex: 'scales', sides: 6, dial: 'orb', dash: '5 1.5', scene: 'ribbons', boot: 'sweep', tone: 622,
  font: '"Titillium Web"', display: '"Titillium Web"', style: 'normal', caps: true, scale: .92, bg: '#0b0714', glass: '#120c20', line: '#8c7cc4', ink: '#f3fff9', dim: '#c0b9dc', accent: '#8ff0cc', onAccent: '#06241a', glow: '#6a48b8', glow2: '#8ff0cc',
  hull: { n: 6, body: [[-.9, .05, .12], [-.4, .15, .28], [.3, .16, .3], [.8, .08, .14]], wings: [[[.14, .2, -.1], [.5, .55, .2], [.45, .6, .6], [.12, .25, .5]], [[.14, -.2, -.1], [.5, -.5, .2], [.45, -.55, .6], [.12, -.22, .5]]], pods: [[.3, 0, .5, .09, .4]] },
  arrow: [['M7 1L27 11H13ZM13 13H27L7 23Z']],
  cockpit: {
    craft: {
      plates: ['M0 -98 L64 -82 L34 -66 H-34 L-64 -82 Z', 'M0 102 L64 86 L34 70 H-34 L-64 86 Z', 'M-104 0 L-88 -62 L-72 -36 V36 L-88 62 Z', 'M104 0 L88 -62 L72 -36 V36 L88 62 Z'],
      at: [[0, -77], [0, 88], [-87, 4], [87, 4]],
      body: ['M0 -54 L9 -20 L16 -4 L46 -26 L54 -44 L52 -8 L22 20 L12 26 L8 48 L0 38 L-8 48 L-12 26 L-22 20 L-52 -8 L-54 -44 L-46 -26 L-16 -4 L-9 -20 Z', 'M0 -54 V38 M0 -22 L5 -8 L0 6 L-5 -8 Z M16 -4 L12 26 M-16 -4 L-12 26 M46 -26 L22 20 M-46 -26 L-22 20'],
    },
    ship: { middle: 'spine', extras: ['lampRow'], compass: { top: 'lampRow' }, dash: '' },
    ground: { middle: ['drivenSpine', {}] },
    hover: { middle: ['drivenSpine', { height: true }] },
    signature: { name: 'A spine of three tall shards that fill with shields and fuel', css: '.trio' },
    pieces: {
      /** Three upright shards, each filled from below with a level. Without a value a shard is empty and has a dash. */
      trio(kit, { of = [] }) {
        const { el, set, clamp, format: { DASH, pct } } = kit; const node = el('div', 'trio');
        const all = of.map(([label, read, limit]) => { const s = el('div', 'shard'); const fill = el('i'); const b = el('b'); s.append(fill, b, el('span', '', label)); node.append(s); return (v) => { const x = v ? read(v) ?? null : null; fill.style.setProperty('--v', clamp(x)); set(b, x == null ? DASH : `${kit.low(limit, x) ? 'Low ' : ''}${pct(x)}%`); s.dataset.level = kit.level(limit, x); }; });
        return { node, update: (f) => all.forEach((u) => u(f?.vehicle)) };
      },
      /** The middle of a ship: heading in a kite with the speed and height beside it, then the shards, then the keys. */
      spine(kit, { keys = [] }) {
        const { el, svg, set, format: { DASH, num, altitude, distance } } = kit;
        const node = el('div', 'centre spine'); const msg = el('p', 'message'); msg.setAttribute('role', 'status');
        const needle = svg('path', { d: 'M0 -37L8 4L0 14L-8 4Z', class: 'needle' }); const edge = svg('path', { d: 'M0 -37V14', class: 'facet' }); const hand = svg('g', {}, needle, edge);
        const kite = svg('svg', { viewBox: '-62 -62 124 124', class: 'kite', role: 'img', 'aria-label': 'Heading' }, svg('path', { d: 'M0 -46L46 0L0 46L-46 0Z', class: 'rim' }), svg('path', { d: 'M-23 -23L-18 -18M23 -23L18 -18M-23 23L-18 18M23 23L18 18', class: 'facet' }), hand, ...[['N', 0, -50], ['E', 54, 4], ['S', 0, 59], ['W', -54, 4]].map(([t, x, y]) => svg('text', { x, y }, t)));
        const reads = el('div', 'reads'); const spd = el('strong'); const unit = el('small'); const hdg = el('span'); const alt = el('span'); reads.append(spd, unit, hdg, alt);
        const trio = kit.piece('trio', { of: [['Hydrogen', (v) => v.hydrogen, 'hydrogen'], ['Shields', (v) => v.shields?.level, 'shields'], ['Quantum', (v) => v.quantumFuel, 'quantumFuel']] });
        const pads = keys.map((d) => kit.key(d)); const row = el('div', 'mkeys ckeys'); row.append(...pads.map((k) => k.node));
        node.append(msg, kite, reads, trio.node, row);
        return { node, update(f, alert) {
          const v = f?.vehicle; const h = v?.heading ?? null;
          set(msg, alert?.text ?? v?.name ?? ''); node.dataset.level = alert?.level ?? '';
          hand.setAttribute('transform', `rotate(${(h ?? 0).toFixed(1)})`); hand.setAttribute('visibility', h == null ? 'hidden' : 'visible'); set(hdg, h == null ? DASH : `${String(Math.round(h) % 360).padStart(3, '0')}°`);
          const ms = v?.speed == null ? null : Math.abs(v.speed); const [n, u] = ms == null ? [DASH, ''] : ms < 1e4 ? [num(ms), 'm/s'] : `${distance(ms)}/s`.split(' '); set(spd, n); set(unit, u);
          const a = altitude(v?.altitude); set(alt, a[0] !== DASH ? a.join(' ') : kit.format.inSpace(v) ? 'Space' : DASH);
          trio.update(f); pads.forEach((k) => k.update(f));
        } };
      },
      /** The middle of a ground or hover vehicle, with the shards while the game sends readings of it. */
      drivenSpine(kit, options) {
        const base = kit.piece('driveMiddle', options); const trio = kit.piece('trio', { of: [['Hydrogen', (v) => v.hydrogen, 'hydrogen'], ['Shields', (v) => v.shields?.level, 'shields'], ['Hull', (v) => v.hull, 'hull']] });
        base.node.querySelector('.ckeys').before(trio.node);
        return { node: base.node, update(f, alert) { base.update(f, alert); kit.show(trio.node, Boolean(f?.vehicle)); trio.update(f); } };
      },
    },
  },
};

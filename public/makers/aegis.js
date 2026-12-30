// Aegis: a warship's fire control. Armoured eight-sided plates, warning lights racked down both sides, and a gun director in the middle.
// What each part means: docs/COCKPITS.md

/** A point at an angle (0 is up, clockwise) on an eight-sided ring with flat sides and corners at distance r. */
const corner = (a, r) => { const k = r * Math.cos(Math.PI / 8) / Math.cos(((((a + 22.5) % 45) + 45) % 45 - 22.5) * Math.PI / 180); const t = (a - 90) * Math.PI / 180; return `${(k * Math.cos(t)).toFixed(1)} ${(k * Math.sin(t)).toFixed(1)}`; };
/** A plate of the ring from one angle to another, between two distances. It bends at the corners it passes. */
function plate(from, to, outer, inner) {
  const turns = [from]; for (let a = 22.5 + 45 * Math.ceil((from - 22.4) / 45); a < to - .1; a += 45) turns.push(a); turns.push(to);
  return `M${turns.map((a) => corner(a, outer)).join('L')}L${turns.reverse().map((a) => corner(a, inner)).join('L')}Z`;
}
/**
 * The gun director: one armoured plate for each gun, in the order of the Weapons display. Solid amber is ready, striped is
 * waiting, dark and crossed has no power; the bar inside a plate means the gun is in the active group.
 */
function gunRing(kit) {
  const plates = kit.svg('g'); const track = kit.svg('path', { d: `${plate(0, 360, 109, 88)}`, class: 'gtrack' });
  const stripes = kit.svg('pattern', { id: 'aegis-wait', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, kit.svg('rect', { width: 2.4, height: 6, class: 'gstripe' }));
  return {
    nodes: [kit.svg('defs', {}, stripes), track, plates],
    update(f) {
      const guns = f?.weapons?.guns ?? []; const n = guns.length;
      kit.list(plates, JSON.stringify(guns.map((g) => [g.powered, g.ready, g.inGroup])), () => guns.flatMap((g, i) => {
        const [a, b] = [i * 360 / n + 1.6, (i + 1) * 360 / n - 1.6]; const [x, y] = corner((a + b) / 2, 98.5).split(' '); const state = !g.powered ? 'off' : g.ready ? 'ready' : 'wait';
        const out = [kit.svg('path', { d: plate(a, b, 109, 88), class: `gplate ${state}` })];
        if (g.inGroup) out.push(kit.svg('path', { d: plate(a, b, 85.5, 82.5), class: `gbar ${state}` }));
        if (n <= 16) out.push(kit.svg('circle', { cx: x, cy: y, r: 7.4, class: `gnum ${state}` }), kit.svg('text', { x, y: Number(y) + 3.8, class: `gtext ${state}` }, String(i + 1)));
        if (!g.powered) out.push(kit.svg('path', { d: `M${x - 6} ${y - 6}L${+x + 6} ${+y + 6}`, class: 'gcross' }));
        return out;
      }));
    },
  };
}
/** How many guns can fire now, or nothing when the game sends no guns. */
const ready = (f) => { const g = f?.weapons?.guns; return g?.length ? `${g.filter((x) => x.powered && x.ready).length} of ${g.length} guns` : ''; };

export default {
  code: 'AEGS', file: 'aegis', finished: true,
  name: 'Aegis', surround: ['aegis', 605, 387, 78, 44, 107], title: 'Aegis Dynamics', makers: ['AEGS'], match: /aegis/i, shape: 'oct', frame: 'oct', rail: 'left', tex: 'plates', sides: 8, dial: 'ring', dash: '12 2', scene: 'reticle', boot: 'shutter', tone: 440,
  font: '"Saira Condensed"', display: '"Oxanium"', ds: 0.95, style: 'normal', caps: true, scale: 1, bg: '#0e1514', glass: '#041614', line: '#4bbdae', ink: '#f1fffc', dim: '#97c6be', accent: '#62f5df', onAccent: '#002620', glow: '#00c9b0', glow2: '#ffa02e',
  hull: { n: 6, body: [[-1.2, .03, .03], [-.5, .12, .12], [.2, .16, .14], [.9, .16, .12]], wings: [[[.14, 0, 0], [.85, -.1, .55], [.85, -.1, .8], [.14, 0, .75]], [[.1, .1, .5], [.3, .4, .9], [.3, .4, 1.05], [.1, .1, .85]]], pods: [[.2, .02, .75, .1, .45]] },
  arrow: [['M6 2L28 12L6 22L12 12Z']],
  cockpit: {
    craft: {
      plates: ['M-58 -96 H58 L76 -78 L64 -66 H-64 L-76 -78 Z', 'M-64 70 H64 L76 82 L58 100 H-58 L-76 82 Z', 'M-104 -44 L-86 -62 L-74 -50 V54 L-86 66 L-104 48 Z', 'M104 -44 L86 -62 L74 -50 V54 L86 66 L104 48 Z'],
      at: [[0, -77], [0, 89], [-89, 6], [89, 6]],
      body: ['M-7 -49.2 H7 L11 -42.6 V-24.6 L16 -18 V-6.6 L42 11.5 L48 6.6 H54 L58 11.5 V31.2 L54 36.1 H44 L38 29.5 L18 27.9 V37.7 L12 44.3 H-12 L-18 37.7 V27.9 L-38 29.5 L-44 36.1 H-54 L-58 31.2 V11.5 L-54 6.6 H-48 L-42 11.5 L-16 -6.6 V-18 L-11 -24.6 V-42.6 Z', 'M-4 -42.6 H4 L7 -32.8 H-7 Z M-7 -23 H7 L10 -9.8 V3.3 L6 8.2 H-6 L-10 3.3 V-9.8 Z M42 11.5 V31.2 M-42 11.5 V31.2 M-10 16.4 H10 M-10 21.3 H10 M-10 44.3 L-7 32.8 H7 L10 44.3'],
    },
    ship: { middle: 'director', extras: ['lampRow'], dash: '' },
    ground: { middle: 'mount' },
    hover: { middle: ['mount', { height: true }] },
    signature: { name: 'A gun director: an armoured ring with a plate for every gun', css: '.gplate' },
    pieces: {
      /** The ring of guns around the heading and the speed, with two keys above it and two below. */
      director(kit, { keys = [] }) {
        const { el, svg, set } = kit; const node = el('div', 'centre director'); const msg = el('p', 'message'); msg.setAttribute('role', 'status');
        const guns = gunRing(kit); const card = svg('g', { class: 'card' }); const text = (y, cls) => svg('text', { y, class: cls });
        for (let d = 0; d < 360; d += 10) card.append(svg('line', { x1: 0, x2: 0, y1: -76, y2: d % 30 ? -72 : -68, transform: `rotate(${d})`, class: d % 30 ? 'tick' : 'tick big' }));
        for (const [t, d] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) card.append(svg('text', { y: -55, transform: `rotate(${d})`, class: 'deg main' }, t));
        const hdg = text(-25, 'hdg'); const spd = text(9, 'spd'); const unit = text(20, 'unit'); const alt = text(33, 'alt'); const count = text(46, 'gcount');
        const dial = svg('svg', { viewBox: '-110 -110 220 220', class: 'compass', role: 'img', 'aria-label': 'Guns, heading and speed' }, ...guns.nodes, svg('circle', { r: 77, class: 'ring' }), card, svg('path', { d: 'M0 -64 L6 -78 H-6 Z', class: 'mark' }), hdg, spd, unit, alt, count);
        const pads = keys.map((d) => kit.key(d)); const rows = [['ckeys above', pads.slice(0, 2)], ['ckeys below', pads.slice(2)]].map(([cls, some]) => { const row = el('div', `mkeys ${cls}`); row.append(...some.map((k) => k.node)); return row; });
        node.append(msg, rows[0], dial, rows[1]);
        return { node, update(f, alert) {
          const v = f?.vehicle; const { DASH } = kit.format; guns.update(f); set(count, ready(f));
          set(msg, alert?.text ?? v?.name ?? ''); node.dataset.level = alert?.level ?? '';
          card.classList.toggle('unsent', v?.heading == null); card.setAttribute('transform', `rotate(${(-(v?.heading ?? 0)).toFixed(1)})`); set(hdg, v?.heading == null ? '' : `${String(Math.round(v.heading) % 360).padStart(3, '0')}°`);
          const s = v?.speed; const far = s != null && s >= 1e4; const [n, u] = far ? kit.format.distance(s).split(' ') : [s == null ? DASH : kit.format.num(s), 'm']; set(spd, n); set(unit, s == null ? '' : `${u}/s`);
          const a = kit.format.altitude(v?.altitude); set(alt, a[0] === DASH ? '' : `Alt ${a.join(' ')}`); pads.forEach((k) => k.update(f));
        } };
      },
      /** The same ring around what a ground or hover vehicle has there: the speed dial, or its picture without readings. */
      mount(kit, options) {
        const mid = kit.piece('driveMiddle', options); const box = kit.el('div', 'gunmount'); const guns = gunRing(kit);
        const ring = kit.svg('svg', { viewBox: '-110 -110 220 220', class: 'gring', role: 'img', 'aria-label': 'Guns' }, ...guns.nodes);
        const [dial, pic] = ['.sdial', '.dpic'].map((s) => mid.node.querySelector(s)); dial.before(box); box.append(ring, dial, pic);
        return { node: mid.node, update(f, alert) { mid.update(f, alert); guns.update(f); box.classList.toggle('unarmed', !f?.weapons?.guns?.length); } };
      },
    },
  },
};

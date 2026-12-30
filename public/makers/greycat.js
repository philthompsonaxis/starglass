// Greycat: the dashboard of a small work cart. A cream half-moon gauge under a thick hood, tell-tale lights with plain words, a fuel gauge of blocks and one big switch.
// What each part means: docs/COCKPITS.md

const PLATES = ['M-52 -94 H52 L60 -86 V-76 H-60 V-86 Z', 'M-52 96 H52 L60 88 V78 H-60 V88 Z', 'M-104 -52 L-96 -60 H-82 V62 H-96 L-104 54 Z', 'M104 -52 L96 -60 H82 V62 H96 L104 54 Z'];
const AT = [[0, -81], [0, 91], [-93, 5], [93, 5]];
/** The warning lights in words a driver knows. */
const PLAIN = { PWR: 'Power', WPN: 'Guns', THR: 'Thrust', SHLD: 'Shields', COOL: 'Cooling', QTM: 'Jump', RADR: 'Radar', PROX: 'Too close', HIT: 'Hit', MISL: 'Missile' };
/** The game does not send a top speed, so the gauge ends at a round number above the fastest so far. */
const above = (v, steps) => steps.find((n) => v <= n) ?? 10 ** Math.ceil(Math.log10(v));
const at = (r, d) => { const a = ((d - 90) * Math.PI) / 180; return `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`; };

/** The half-moon: speed on a cream face, with the heading and the height in windows below it. Without readings it is a plain plate, with nothing that could look like a gauge. */
function moon(kit) {
  const { svg, set, format } = kit; const drive = kit.layout !== 'ship'; const SPAN = 80;
  const marks = svg('g'); const labels = [0, 1, 2, 3, 4].map((i) => { const [x, y] = at(66, -SPAN + i * SPAN / 2).split(' '); return svg('text', { x: i % 4 ? x : (i ? 75 : -75), y: Number(y) + (i % 4 ? 5 : 8), class: `gnum${['', ' a', ' b'][i === 0 ? 1 : i === 4 ? 2 : 0]}` }); });
  for (let i = 0; i <= 20; i++) marks.append(svg('path', { d: `M${at(92, -SPAN + i * SPAN / 10)}L${at(i % 5 ? 86 : 80, -SPAN + i * SPAN / 10)}`, class: i % 5 ? 'gtick' : 'gtick big' }));
  const hand = svg('path', { d: 'M-3.2 8L-1.4 -84H1.4L3.2 8Z', class: 'ghand' }); const text = (x, y, cls) => svg('text', { x, y, class: cls });
  const [spd, hdg, alt] = [text(0, 29, 'gval main'), text(-74, 27, 'gval'), text(74, 27, 'gval')]; const [unit, capH, capA] = [0, -74, 74].map((x) => text(x, 43, 'gcap'));
  const live = svg('g', {}, marks, ...labels, hand, svg('circle', { r: 9, class: 'ghub' }), svg('rect', { x: -40, y: 7, width: 80, height: 26, rx: 5, class: 'gwin' }), spd, unit, hdg, alt, capH, capA);
  const hood = svg('path', { class: 'ghood' }); const pic = svg('g', { class: 'gpic', transform: 'translate(0 -44) scale(.82)' }, ...kit.craft.body.map((d) => svg('path', { d })));
  const node = svg('svg', { class: 'moon', role: 'img', 'aria-label': 'Speed, heading and height' },
    hood, svg('path', { d: 'M-98 0A98 98 0 0 1 98 0Z', class: 'gface' }), pic, live);
  /** With readings the hood is deep enough for the windows; without them it ends below the face. */
  const shape = (deep) => { node.setAttribute('viewBox', `-110 -110 220 ${deep ? 160 : 122}`); hood.setAttribute('d', `M-108 ${deep ? 49 : 10}V0A108 108 0 0 1 108 0V${deep ? 49 : 10}Z`); }; shape(true); let deep = true;
  let top = 0; let who = null;
  return { node, update(f) {
    const v = f?.vehicle; live.toggleAttribute('hidden', !v); pic.toggleAttribute('hidden', Boolean(v) || !f); if (deep !== Boolean(v)) { deep = Boolean(v); shape(deep); } if (!v) return;
    if (who !== v.className) { who = v.className; top = 0; }
    const pace = v.speed == null ? null : Math.abs(v.speed) * (drive ? 3.6 : 1); const far = pace != null && !drive && pace >= 1e4;
    if (pace != null) { const now = above(pace, drive ? [40, 100, 200, 400, 800, 1600] : [100, 200, 400, 1000, 2000]); top = drive ? Math.max(top, now) : now; }
    hand.toggleAttribute('hidden', pace == null); hand.setAttribute('transform', `rotate(${(-SPAN + kit.clamp(top ? pace / top : 0) * SPAN * 2).toFixed(1)})`);
    labels.forEach((l, i) => set(l, !top || pace == null ? '' : top >= 1e4 ? (i === 4 ? `${format.distance(top)}/s` : '') : top >= 1000 && i % 2 ? '' : format.num(top * i / 4)));
    set(unit, pace == null || far ? '' : drive ? 'km/h' : 'm/s'); set(spd, pace == null ? '' : far ? `${format.distance(pace)}/s` : format.num(pace)); spd.classList.toggle('long', far);
    set(hdg, v.heading == null ? '' : `${String(Math.round(v.heading) % 360).padStart(3, '0')}°`); set(capH, v.heading == null ? '' : 'Heading');
    const h = kit.layout === 'ground' ? null : drive ? v.groundHeight : v.altitude; const a = format.altitude(h); const no = a[0] === format.DASH;
    set(alt, no ? (kit.layout === 'ship' && format.inSpace(v) ? 'Space' : '') : a.join(' ')); set(capA, no ? '' : drive ? 'Off the ground' : 'Height');
  } };
}
/** Hydrogen as ten fat blocks, empty to full. */
function fuel(kit) {
  const node = kit.el('div', 'cfuel'); const bar = kit.el('i'); const text = kit.el('b'); for (let i = 0; i < 10; i++) bar.append(kit.el('u'));
  node.append(kit.el('span', '', 'Fuel'), bar, text);
  return { node, update(f) {
    const v = f?.vehicle?.hydrogen ?? null; kit.show(node, v != null); if (v == null) return;
    const l = kit.level('hydrogen', v); node.dataset.level = l; const n = v > 0 ? Math.max(1, Math.round(kit.clamp(v) * 10)) : 0;
    [...bar.children].forEach((u, i) => u.classList.toggle('in', i < n)); kit.set(text, `${kit.format.pct(v)}%${l === 'crit' ? ' Low' : ''}`);
  } };
}
/** The shared warning lights, with plain words on them. */
function tells(kit) {
  const row = kit.piece('lampRow'); row.node.classList.add('tells'); for (const l of row.node.querySelectorAll('.lamp')) l.firstChild.textContent = PLAIN[l.textContent] ?? l.textContent;
  return { node: row.node, update(f) { kit.show(row.node, !f || f.vehicle); row.update(f); } };
}
/** A round switch. turn(reading) gives its angle, or null when it is not known: then it has no mark. It says nothing by itself, the words on the keys do. */
function knob(kit, cls, turn) {
  const { svg } = kit; const cap = svg('g', { class: 'kcap' }, svg('circle', { r: 34, class: 'kbody' }), svg('path', cls === 'ignite' ? { d: 'M-5 -30H5V30H-5Z', class: 'kslot' } : { d: 'M-9 -34H9L7 30H-7Z', class: 'kgrip' }), svg('path', { d: 'M0 -31V-17', class: 'kmark' })); const node = svg('svg', { viewBox: '-48 -48 96 96', class: `knob ${cls}`, 'aria-hidden': 'true' }, svg('circle', { r: 45, class: 'kring' }), cap);
  return { node, update(f) { const a = turn(f); node.classList.toggle('unsent', a == null); cap.setAttribute('transform', `rotate(${a ?? 0})`); } };
}

export default {
  code: 'GRIN', file: 'greycat', finished: true,
  name: 'Greycat', surround: ['greycat', 716, 276, 84, 60, 116], title: 'Greycat Industrial', makers: ['GRIN'], match: /greycat/i, shape: 'chunky', frame: 'round', rail: 'bottom', tex: 'panel', sides: 0, dial: 'gauge', dash: '2 1', scene: 'contour', boot: 'crt', tone: 523,
  font: '"Saira Condensed"', display: '"Saira Condensed"', style: 'normal', scale: 1, bg: '#171614', glass: '#23211e', line: '#b3a78c', ink: '#fff8e6', dim: '#d6cbb2', accent: '#ff9a2e', onAccent: '#1d1200', glow: '#ff8a1f', glow2: '#f2e5c6',
  hull: { n: 4, body: [[-.6, .24, .08], [-.2, .28, .24], [.3, .28, .24], [.6, .26, .1]], wings: [], pods: [[.36, -.15, -.45, .15, .22], [.36, -.15, .45, .15, .22]] },
  arrow: [['M8 2L25 12L8 22Z']],
  cockpit: {
    craft: {
      plates: PLATES, at: AT,
      body: ['M-13 -44 H13 L20 -34 V-18 H26 V-30 H44 V-2 H26 V6 H20 V28 H26 V22 H44 V46 H26 V38 H16 V44 H-16 V38 H-26 V46 H-44 V22 H-26 V28 H-20 V6 H-26 V-2 H-44 V-30 H-26 V-18 H-20 V-34 Z', 'M-13 -36 H13 V-22 H-13 Z M-14 -12 H14 V32 H-14 Z M-14 2 H14 M-14 17 H14 M-35 -24 V-8 M35 -24 V-8 M-35 28 V40 M35 28 V40'],
    },
    ship: { middle: 'cart', extras: [], dash: '' },
    ground: {
      middle: 'cart', extras: [],
      craft: { plates: PLATES, at: AT, body: ['M-20 -46 H20 L24 -40 V42 L20 47 H-20 L-24 42 V-40 Z M26 -38 H37 V-14 H26 Z M26 18 H37 V42 H26 Z M-26 -38 H-37 V-14 H-26 Z M-26 18 H-37 V42 H-26 Z', 'M-15 -40 H-6 V-35 H-15 Z M6 -40 H15 V-35 H6 Z M-17 -29 H17 M-14 -20 H-3 V-7 H-14 Z M3 -20 H14 V-7 H3 Z M-18 1 H18 V41 H-18 Z M-18 14 H18 M-18 27 H18'] },
    },
    hover: { middle: ['cart', { height: true }], extras: [] },
    signature: { name: 'A cream half-moon cart gauge with tell-tale lights and one big switch', css: '.moon' },
    pieces: {
      /** The whole dashboard of the cart, between the displays. On the ground the shared middle gives the name, the question and the alert. */
      cart(kit, { keys = [], height = false }) {
        const { el } = kit; const face = moon(kit); const gas = fuel(kit); const lights = tells(kit); const parts = [face, gas, lights]; let node;
        if (kit.layout === 'ship') {
          node = el('div', 'centre'); const msg = el('p', 'message'); msg.setAttribute('role', 'status'); parts.push({ update(f, alert) { kit.set(msg, alert?.text ?? f?.vehicle?.name ?? ''); node.dataset.level = alert?.level ?? ''; } });
          const [scm, nav, ...rest] = keys.map((d) => kit.key(d)); if (!scm) { node.append(msg, face.node, gas.node); node.classList.add('cart'); return { node, update: (f, alert) => parts.forEach((p) => p.update(f, alert)) }; } // the Compass view has its own keys and lights
          const turn = knob(kit, 'pick', (f) => ({ scm: -52, navigation: 52 })[f?.vehicle?.master?.mode] ?? null);
          const pick = el('div', 'cpick'); pick.append(scm.node, nav.node, turn.node); const pad = el('div', 'mkeys ckeys'); pad.append(...rest.map((k) => k.node));
          node.append(msg, face.node, gas.node, lights.node, pick, pad); parts.push(scm, nav, turn, ...rest);
        } else {
          const base = kit.piece('driveMiddle', { keys: keys.slice(1), height }); node = base.node; parts.push(base);
          const start = kit.key(keys[0], 'mkey cstart'); const turn = knob(kit, 'ignite', (f) => { const on = f?.vehicle?.power?.plant; return on == null ? null : on ? 42 : 0; }); start.node.prepend(turn.node);
          node.append(face.node, gas.node, lights.node, start.node); parts.push(start, turn);
        }
        node.classList.add('cart');
        return { node, update: (f, alert) => parts.forEach((p) => p.update(f, alert)) };
      },
    },
  },
};

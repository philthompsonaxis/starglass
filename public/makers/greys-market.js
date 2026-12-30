// Grey’s Market: a tower with a porthole on the left, then a putty-coloured terminal and one odd blue screen. No two parts are from the same ship.
// What each part means: docs/COCKPITS.md

/** Everything that runs down: name, name in limits.js, read(reading). Boost is left out because it comes back by itself. */
const STORES = [
  ['Hull', 'hull', (f) => f.vehicle?.hull], ['Shields', 'shields', (f) => f.vehicle?.shields?.level], ['Fuel', 'hydrogen', (f) => f.vehicle?.hydrogen], ['Quantum fuel', 'quantumFuel', (f) => f.vehicle?.quantumFuel],
  ['Oxygen', 'oxygen', (f) => f.vitals?.oxygen], ['Health', 'health', (f) => f.vitals?.health], ['Food', 'hunger', (f) => f.vitals?.hunger], ['Water', 'thirst', (f) => f.vitals?.thirst],
];
const URGENT = { crit: 2, warn: 1, '': 0 };

/** The add-on box: whichever store is worst off now. A red one goes before a yellow one, then the lowest number. Dark when the game sends none of them. */
function box(kit) {
  const { el, svg, set } = kit; const node = el('div', 'addon'); const name = el('b'); const value = el('strong'); const bar = el('i', 'cells');
  const wires = svg('svg', { viewBox: '0 0 60 60', preserveAspectRatio: 'none', class: 'wires', 'aria-hidden': 'true' }, ...['M0 30 C26 26 22 2 60 6', 'M0 40 C34 44 30 14 60 16', 'M0 50 C44 62 34 28 60 26'].map((d) => svg('path', { d })));
  node.append(wires, el('i', 'shell'), el('span', 'label', 'Lowest now'), name, value, bar);
  return { node, update(f) {
    const [worst] = f ? STORES.map(([label, limit, read]) => { const v = read(f) ?? null; return { label, v, level: kit.level(limit, v) }; }).filter((s) => s.v != null).sort((a, b) => URGENT[b.level] - URGENT[a.level] || a.v - b.v) : [];
    set(name, worst?.label ?? ''); set(value, worst ? `${kit.format.pct(worst.v)}%` : ''); bar.style.setProperty('--v', kit.clamp(worst?.v ?? 0));
    const level = worst?.level ?? ''; if (node.dataset.level !== level) node.dataset.level = level;
  } };
}
/** A shared middle with the box taped on under its keys. */
const tower = (name) => (kit, options) => {
  const base = kit.piece(name, options); const extra = box(kit); base.node.classList.add('tower'); base.node.append(extra.node);
  return { node: base.node, update(f, alert) { base.update(f, alert); extra.update(f); } };
};

export default {
  code: 'GREY', file: 'greys-market', finished: true,
  name: 'Grey’s Market', surround: ['greys-market', 631, 361, 84, 60, 134], title: 'Grey’s Market', makers: ['GREY', 'GLSN'], match: /grey.?s/i, shape: 'patch', frame: 'crt', rail: 'right', tex: 'rust', sides: 6, dial: 'tape', dash: '3 2', scene: 'glitch', boot: 'glitch', tone: 185,
  font: '"Titillium Web"', display: '"Titillium Web"', style: 'normal', scale: .95, bg: '#17100b', glass: '#0b1007', line: '#9aa583', ink: '#f3f7e2', dim: '#c0c9a6', accent: '#c4f046', onAccent: '#152000', glow: '#7fae1e', glow2: '#ff6a1f',
  hull: { n: 5, body: [[-.9, .1, .07], [-.4, .2, .16], [.2, .16, .2], [.8, .24, .16]], wings: [[[.2, .05, .2], [.6, .15, .3], [.7, -.05, .7], [.2, 0, .6]]], pods: [[.5, .1, .5, .14, .5], [.3, -.15, .6, .08, .4]] },
  arrow: [['M9 3L25 11L10 21Z', 2.6], ['M13 10h4v4h-4z']],
  cockpit: {
    craft: {
      plates: ['M-62 -92 H40 L60 -80 V-68 H-62 Z', 'M-52 70 H64 V92 H-40 L-52 84 Z', 'M-102 -54 H-80 V40 L-88 58 H-102 Z', 'M80 -46 L90 -58 H102 V54 H80 Z'],
      at: [[0, -75], [6, 86], [-91, 4], [91, 4]],
      body: ['M-8 -50 L6 -52 L14 -36 V-12 L22 -8 V-18 H38 V34 H26 V20 L14 22 V38 L8 46 H-10 L-14 38 V16 L-48 32 V20 L-14 -10 V-36 Z', 'M-6 -44 L5 -45 L9 -30 H-9 Z M-14 -10 H14 M-10 -4 H6 V14 H-10 Z M22 -8 V22 M26 -12 H34 V4 H26 Z M-14 4 L-40 20 M-14 28 H14 M-2 28 V46'],
    },
    ship: { middle: ['ringTower', { flat: 1 }], extras: ['lampRow'], dash: '' },
    ground: { middle: 'driveTower' },
    hover: { middle: ['driveTower', { height: true }] },
    signature: { name: 'A hand-wired box, taped on, that names whatever is running out first', css: '.addon' },
    pieces: { ringTower: tower('ring'), driveTower: tower('driveMiddle') },
  },
};

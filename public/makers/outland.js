// Consolidated Outland: one dark glass in a worn, bolted metal frame, white text, yellow numbers and turquoise blocks.
// What each part means: docs/COCKPITS.md
export default {
  code: 'CNOU', file: 'outland', finished: true,
  name: 'Consolidated Outland', surround: ['outland', 251, 741, 84, 60, 116], title: 'Consolidated Outland', makers: ['CNOU'], match: /consolidated|outland/i, shape: 'round', frame: 'oct', rail: 'left', tex: 'plates', sides: 8, dial: 'gauge', dash: '3 2', scene: 'grid', boot: 'sweep', tone: 523,
  font: '"Chakra Petch"', display: '"Chakra Petch"', style: 'normal', caps: true, scale: .93, bg: '#0a0e10', glass: '#0d1517', line: '#8fb3b5', ink: '#f6fbfb', dim: '#b9c8c9', accent: '#66f3e0', onAccent: '#00211d', glow: '#2fd9c8', glow2: '#e9f04e',
  hull: { n: 6, body: [[-1.1, .05, .04], [-.4, .14, .13], [.3, .16, .12], [.9, .2, .1]], wings: [[[.12, .02, .1], [.85, -.06, .3], [.8, -.06, .65], [.15, .02, .8]]], pods: [[.42, .02, .7, .1, .5]] },
  arrow: [['M8 3H14L23 10V14L14 21H8L17 13V11Z']],
  cockpit: {
    craft: {
      plates: ['M-62 -92 H62 L74 -80 L62 -66 H-62 L-74 -80 Z', 'M-62 66 H62 L74 80 L62 94 H-62 L-74 80 Z', 'M-94 -60 L-80 -48 V50 L-94 62 L-106 50 V-48 Z', 'M94 -60 L80 -48 V50 L94 62 L106 50 V-48 Z'],
      at: [[0, -75], [0, 84], [-93, 5], [93, 5]],
      body: ['M-6 -50 H6 L11 -30 L12 -8 L34 -2 L48 14 V22 L14 18 L11 34 H-11 L-14 18 L-48 22 V14 L-34 -2 L-12 -8 L-11 -30 Z', 'M-5 -40 H5 L7 -24 L4 -14 H-4 L-7 -24 Z M-12 0 H12 M-9 22 H9 M-44 14 V0 M44 14 V0 M-20 34 V24 M20 34 V24'],
    },
    ship: { middle: ['ring', { flat: 0.74 }], extras: ['lampRow'], dash: '' },
    ground: {},
    hover: {},
    signature: { name: 'A worn metal frame with bolts', css: '.decks::after' },
  },
};

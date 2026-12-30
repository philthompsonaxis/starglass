// Kruger: one dark green glass under a blue-edged cowl, mint text, cream outlines, pale yellow readings and a row of capsule lights.
// What each part means: docs/COCKPITS.md
export default {
  code: 'KRIG', file: 'kruger', finished: true,
  name: 'Kruger', surround: ['kruger', 277, 715, 84, 60, 116], title: 'Kruger Intergalactic', makers: ['KRIG'], match: /kr[uü]ger/i, shape: 'round', frame: 'capsule', rail: 'split', tex: 'carbon', sides: 0, dial: 'gauge', dash: '3 1.5', scene: 'speed', boot: 'sweep', tone: 698,
  font: '"Exo 2"', display: '"Exo 2"', style: 'normal', caps: true, scale: .94, bg: '#060b0b', glass: '#0a1a18', line: '#cfcaa6', ink: '#f7f5e4', dim: '#b9c9b8', accent: '#66f5b4', onAccent: '#00261a', glow: '#1fff9a', glow2: '#2b46ff',
  hull: { n: 10, body: [[-1.2, .02, .02], [-.6, .1, .08], [.1, .16, .13], [.8, .13, .11], [1, .08, .08]], wings: [[[.12, 0, .1], [.55, 0, .7], [.5, 0, .9], [.12, 0, .7]]], pods: [[.55, 0, .45, .08, .8]] },
  arrow: [['M16 2a10 10 0 1 1 0 20a10 10 0 1 1 0-20', 1.7], ['M14 7.5L18.5 12L14 16.5', 2.6]],
  cockpit: {
    craft: {
      plates: ['M-60 -76 Q0 -104 60 -76 L52 -62 Q0 -84 -52 -62 Z', 'M-60 80 Q0 104 60 80 L52 66 Q0 86 -52 66 Z', 'M-80 -56 Q-108 4 -80 62 L-68 52 Q-90 4 -68 -46 Z', 'M80 -56 Q108 4 80 62 L68 52 Q90 4 68 -46 Z'],
      at: [[0, -80], [0, 85], [-86, 4], [86, 4]],
      body: ['M0 -50 C7 -40 9 -24 9 -8 L36 12 L40 26 L12 20 L9 38 L0 44 L-9 38 L-12 20 L-40 26 L-36 12 L-9 -8 C-9 -24 -7 -40 0 -50 Z', 'M0 -34 C4 -28 4 -18 3 -10 L-3 -10 C-4 -18 -4 -28 0 -34 Z M-9 -2 L9 -2 M-6 22 L6 22 M38 16 V2 M-38 16 V2'],
    },
    ship: { middle: ['ring', { flat: 0.8 }], extras: ['lampRow'], dash: '<i class="cowl"></i>' },
    ground: {},
    hover: {},
    signature: { name: 'A blue-edged cowl over the glass', css: '.cowl' },
  },
};

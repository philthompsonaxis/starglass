// Aopoa: thin slanted glass on an open frame, blue lettering, lime values and blocks, a floating ring over a metal bracket.
// What each part means: docs/COCKPITS.md
export default {
  code: 'XNAA', file: 'aopoa', finished: true,
  name: 'Aopoa', surround: ['aopoa', 438, 554, 90, 60, 128], title: 'Aopoa', makers: ['XNAA', 'XIAN', 'AOPO'], match: /aopoa/i, shape: 'round', frame: 'capsule', rail: 'split', tex: 'carbon', sides: 3, dial: 'ring', dash: '1 3', scene: 'ripple', boot: 'sweep', tone: 1175,
  font: '"Exo 2"', display: '"Jura"', ds: 0.98, style: 'normal', caps: true, scale: .94, bg: '#040607', glass: '#050b16', line: '#3f86e8', ink: '#e6f1ff', dim: '#9dbde8', accent: '#d9f22f', onAccent: '#1a2000', glow: '#2f8bff', glow2: '#c8e81e',
  hull: { n: 10, body: [[-.5, .08, .1], [-.25, .24, .24], [.1, .22, .22], [.35, .08, .1]], wings: [[[.1, .2, .1], [.35, .9, .2], [.28, 1, .5], [.08, .25, .4]], [[.1, -.2, .1], [.35, -.9, .2], [.28, -1, .5], [.08, -.25, .4]]], pods: [[.3, .55, .4, .07, .3], [.3, -.55, .4, .07, .3]] },
  arrow: [['M8 1C18 4 25 8 27 12C25 16 18 20 8 23C14 18 16 15 16 12C16 9 14 6 8 1Z']],
  cockpit: {
    craft: {
      plates: ['M-50 -88 C-20 -100 20 -100 50 -88 L66 -68 C20 -80 -20 -80 -66 -68 Z', 'M-66 72 C-20 84 20 84 66 72 L50 92 C20 104 -20 104 -50 92 Z', 'M-82 -58 L-68 -40 C-78 -10 -78 18 -68 48 L-82 64 C-104 24 -104 -18 -82 -58 Z', 'M82 -58 L68 -40 C78 -10 78 18 68 48 L82 64 C104 24 104 -18 82 -58 Z'],
      at: [[0, -80], [0, 92], [-86, 4], [86, 4]],
      body: ['M0 -46 L8 -22 L14 -14 L44 -30 L50 -22 L30 2 L16 6 L12 26 L26 44 L18 46 L0 32 L-18 46 L-26 44 L-12 26 L-16 6 L-30 2 L-50 -22 L-44 -30 L-14 -14 L-8 -22 Z', 'M0 -30 L5 -14 L0 -2 L-5 -14 Z M-10 8 L0 14 L10 8 M-40 -22 L-18 -4 M40 -22 L18 -4'],
    },
    ship: { middle: ['ring', { flat: 0.7 }], extras: ['lampRow'], dash: '<svg viewBox="0 0 1000 600" preserveAspectRatio="none"><path class="screen" d="M150 170 C250 20 750 20 850 170"/><path class="wing" d="M0 108 L70 84 L330 78 L392 96 L300 150 L250 118 L90 122 L40 190 L0 196 Z M1000 108 L930 84 L670 78 L608 96 L700 150 L750 118 L910 122 L960 190 L1000 196 Z"/><path class="glow" d="M30 104 L330 92 M970 104 L670 92 M60 178 L110 132 L240 130 M940 178 L890 132 L760 130"/></svg>' },
    ground: {},
    hover: {},
    signature: { name: 'A metal bracket under the floating ring', css: '.ckeys' },
  },
};

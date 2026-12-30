// MISC: gold outlines, cyan values and brown title bars floating in a dark canopy, with the readings strip below.
// What each part means: docs/COCKPITS.md
export default {
  code: 'MISC', file: 'misc', finished: true,
  name: 'MISC', surround: ['misc', 634, 358, 76, 54, 132], title: 'Musashi Industrial', makers: ['MISC'], match: /musashi|\bmisc\b/i, shape: 'round', frame: 'leaf', rail: 'right', tex: 'smooth', sides: 0, dial: 'gauge', dash: '', scene: 'aurora', boot: 'sweep', tone: 587,
  font: '"Barlow Condensed"', display: '"Kanit"', ds: 0.92, style: 'normal', caps: true, scale: 1, bg: '#050a0a', glass: '#07110f', line: '#e6c55a', ink: '#fff8e2', dim: '#d6c58c', accent: '#2fe3e0', onAccent: '#03201f', glow: '#0fae9f', glow2: '#e8b93c',
  hull: { n: 10, body: [[-1, .1, .08], [-.6, .22, .15], [0, .25, .19], [.7, .2, .16], [1, .1, .08]], wings: [[[.2, .02, 0], [.55, .02, .2], [.5, .02, .55], [.2, .02, .6]]], pods: [[.55, .02, .4, .13, .9]] },
  arrow: [['M12 6L22 12L12 18Z', 5, 1, true]], arrowRound: true,
  cockpit: {
    craft: {
      plates: ['M-72 -94 Q0 -82 72 -94 L74 -62 Q0 -52 -74 -62 Z', 'M-74 62 Q0 54 74 62 L70 95 Q0 90 -70 95 Z', 'M-92 -76 Q-78 -52 -86 -22 Q-88 20 -72 74 L-82 72 Q-106 20 -106 -20 Q-104 -56 -92 -76 Z', 'M92 -76 Q78 -52 86 -22 Q88 20 72 74 L82 72 Q106 20 106 -20 Q104 -56 92 -76 Z'],
      at: [[0, -72], [0, 81], [-94, 0], [94, 0]],
      body: ['M0 -46 Q15 -44 17 -22 L15 -8 L21 4 L19 34 Q0 44 -19 34 L-21 4 L-15 -8 L-17 -22 Q-15 -44 0 -46 Z M21 8 L36 6 L36 14 L21 18 Z M-21 8 L-36 6 L-36 14 L-21 18 Z M36 -4 Q46 -6 48 2 L46 28 L38 28 L36 14 Z M-36 -4 Q-46 -6 -48 2 L-46 28 L-38 28 L-36 14 Z', 'M-10 -36 Q0 -42 10 -36 L12 -20 Q0 -15 -12 -20 Z M-15 -8 L15 -8 M-13 6 L13 6 L11 30 L-11 30 Z M0 6 L0 30 M-21 18 L21 18'],
    },
    ship: { middle: ['ring', { flat: 0.84, sides: true }], extras: [], dash: '<svg viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden="true"><path class="rim" d="M0 0 H1600 V74 Q800 -6 0 74 Z"/><path class="rimline" d="M0 74 Q800 -6 1600 74"/><path class="strut" d="M250 900 L560 300 M1350 900 L1040 300 M0 640 Q800 560 1600 640"/></svg><i class="lampglow a"></i><i class="lampglow b"></i>' },
    ground: {},
    hover: {},
    signature: { name: 'A curved canopy rim with two glowing lamps', css: '.lampglow' },
  },
};

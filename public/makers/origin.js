// Origin: thin blue lines and slanted tabs on dark glass, with two beams of light rising from the dash.
// What each part means: docs/COCKPITS.md
export default {
  code: 'ORIG', file: 'origin', finished: true,
  name: 'Origin', surround: ['origin', 630, 362, 78, 48, 130], title: 'Origin Jumpworks', makers: ['ORIG'], match: /origin/i, shape: 'slant', frame: 'notch', rail: 'right', tex: 'carbon', sides: 0, dial: 'ring', dash: '', scene: 'warp', boot: 'sweep', tone: 880,
  font: '"Barlow Condensed"', display: '"Jost"', ds: 0.95, style: 'normal', caps: true, scale: 1, bg: '#05070b', glass: '#04101f', line: '#6fc3ff', ink: '#f6fbff', dim: '#9cc6e6', accent: '#c9ecff', onAccent: '#04182c', glow: '#1488ff', glow2: '#ff3b2a',
  hull: { n: 8, body: [[-1.2, .02, .02], [-.7, .1, .07], [0, .18, .13], [.7, .2, .12], [1, .1, .08]], wings: [[[.15, 0, .1], [.75, -.12, .75], [.7, -.12, .95], [.15, 0, .8]], [[.1, .1, .6], [.35, .42, 1], [.35, .42, 1.12], [.1, .1, .9]]], pods: [[.26, 0, .75, .09, .6]] },
  arrow: [['M8 3L18 12L8 21', 2.2], ['M17 5L25 12L17 19', 2.2, .55]],
  cockpit: {
    craft: {
      plates: ['M-62 -92 L62 -92 L78 -66 L44 -58 L-44 -58 L-78 -66 Z', 'M-44 62 L44 62 L74 72 L58 94 L-58 94 L-74 72 Z', 'M-98 -48 L-72 -42 L-60 42 L-78 62 L-104 22 Z', 'M98 -48 L72 -42 L60 42 L78 62 L104 22 Z'],
      at: [[0, -70], [0, 84], [-82, 6], [82, 6]],
      body: ['M0 -46 L5 -24 L9 -6 L40 22 L40 31 L12 27 L10 38 L-10 38 L-12 27 L-40 31 L-40 22 L-9 -6 L-5 -24 Z', 'M0 -30 L4 -12 L0 -4 L-4 -12 Z M-9 -6 L-7 30 M9 -6 L7 30 M-24 9 L-24 27 M24 9 L24 27'],
    },
    ship: { middle: 'dial', extras: [], dash: '<svg viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden="true"><path class="trim soft" d="M0 250 C240 215 330 120 470 112 L1130 112 C1270 120 1360 215 1600 250"/><path class="trim" d="M0 250 C240 215 330 120 470 112 L1130 112 C1270 120 1360 215 1600 250"/><path class="seam" d="M560 900 L500 620 L560 470 M1040 900 L1100 620 L1040 470 M0 640 L500 620 M1600 640 L1100 620"/></svg><i class="beam a"></i><i class="beam b"></i>' },
    ground: {},
    hover: {},
    signature: { name: 'Two beams of light rising from the dash', css: '.beam' },
  },
};

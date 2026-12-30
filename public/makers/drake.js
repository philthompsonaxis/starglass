// Drake: three bolted monitors hanging from an overhead beam, burnt-orange pixel text and cream blocks.
// What each part means: docs/COCKPITS.md
export default {
  code: 'DRAK', file: 'drake', finished: true,
  name: 'Drake', surround: ['drake', 422, 570, 84, 64, 132], title: 'Drake Interplanetary', makers: ['DRAK'], match: /drake/i, shape: 'plate', frame: 'crt', rail: 'left', tex: 'plates', sides: 4, dial: 'tape', dash: '5 3', scene: 'crt', boot: 'crt', tone: 220,
  font: '"Share Tech Mono"', display: '"Share Tech Mono"', style: 'normal', caps: true, scale: .95, bg: '#0e0b08', glass: '#1a0f06', line: '#e2762f', ink: '#ffe7c4', dim: '#eba56c', accent: '#ffdf9f', onAccent: '#2a1204', glow: '#ff6a1f', glow2: '#ff3b1c',
  hull: { n: 4, body: [[-1, .14, .1], [-.5, .24, .18], [.6, .26, .22], [.9, .24, .2]], wings: [[[.25, 0, .1], [.6, .05, .2], [.6, .05, .7], [.25, 0, .7]]], pods: [[.72, .06, .4, .16, .8]] },
  arrow: [['M9 2h5v4h-5zM13 6h5v4h-5zM17 10h5v4h-5zM13 14h5v4h-5zM9 18h5v4h-5z']],
  cockpit: {
    craft: {
      plates: ['M-70 -94 H70 V-66 H-70 Z', 'M-70 66 H70 V94 H-70 Z', 'M-104 -56 H-78 V56 H-104 Z', 'M104 -56 H78 V56 H104 Z'],
      at: [[0, -76], [0, 84], [-91, 4], [91, 4]],
      body: ['M-9 -46 H9 L15 -34 V-6 H28 V-16 H46 V30 H34 V18 H15 V36 H-15 V18 H-34 V30 H-46 V-16 H-28 V-6 H-15 V-34 Z', 'M-7 -38 H7 L9 -26 H-9 Z M-15 -6 H15 M-15 18 H15 M-37 -16 V30 M37 -16 V30 M0 -6 V36'],
    },
    ship: { middle: ['ring', { flat: 0.66 }], extras: ['lampRow'], dash: '<i class="overhead"></i><i class="tube"></i><i class="arm a"></i><i class="arm b"></i><i class="arm c"></i><i class="arm d"></i>' },
    ground: {},
    hover: {},
    signature: { name: 'Monitors on arms from an overhead beam', css: '.tube' },
  },
};

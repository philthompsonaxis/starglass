// Mirai: one screen in a black bezel, lavender bars, pink values, a rack of toggle switches above and a blue strip below.
// What each part means: docs/COCKPITS.md
export default {
  code: 'MRAI', file: 'mirai', finished: true,
  name: 'Mirai', surround: ['mirai', 618, 374, 78, 54, 124], title: 'Mirai', makers: ['MRAI'], match: /mirai/i, shape: 'round', frame: 'hex', rail: 'right', tex: 'hexmesh', sides: 6, dial: 'gauge', dash: '3 2', scene: 'hex', boot: 'glitch', tone: 988,
  font: '"Chakra Petch"', display: '"Tomorrow"', ds: 0.92, style: 'normal', caps: false, scale: .97, bg: '#0a0807', glass: '#1c1009', line: '#b7a4ee', ink: '#fff7f0', dim: '#dcc8d6', accent: '#ff8397', onAccent: '#2a0509', glow: '#ff7a1f', glow2: '#8f7bff',
  hull: { n: 6, body: [[-1.1, .03, .03], [-.3, .16, .1], [.5, .18, .12], [.8, .12, .1]], wings: [[[.12, 0, -.1], [.55, -.1, -.5], [.62, -.1, -.35], [.15, 0, .3]], [[.15, 0, .3], [.75, .12, .75], [.7, .12, 1], [.15, 0, .75]]], pods: [[.32, 0, .65, .1, .5]] },
  arrow: [['M4 4H7L13 12L7 20H4L10 12Z', 0, .35], ['M11 3H14.5L21 12L14.5 21H11L17.5 12Z', 0, .65], ['M18 2H22L29 12L22 22H18L25 12Z']],
  cockpit: {
    craft: {
      plates: ['M-56 -92 L56 -92 L84 -64 L66 -56 L-66 -56 L-84 -64 Z', 'M-66 58 L66 58 L84 66 L56 94 L-56 94 L-84 66 Z', 'M-90 -58 L-74 -46 L-74 48 L-90 60 L-106 36 L-106 -34 Z', 'M90 -58 L74 -46 L74 48 L90 60 L106 36 L106 -34 Z'],
      at: [[0, -70], [0, 81], [-90, 5], [90, 5]],
      body: ['M0 -30 L11 -18 L15 2 L11 24 L0 32 L-11 24 L-15 2 L-11 -18 Z M12 -12 L40 -40 L46 -36 L24 0 Z M-12 -12 L-40 -40 L-46 -36 L-24 0 Z M13 14 L38 34 L34 42 L10 25 Z M-13 14 L-38 34 L-34 42 L-10 25 Z', 'M0 -22 L6 -12 L5 4 L-5 4 L-6 -12 Z M-8 12 L8 12 M36 -36 L42 -48 M-36 -36 L-42 -48'],
    },
    ship: { middle: ['ring', { flat: 0.72 }], extras: ['rack', 'lampRow'], compass: { pad: 'rack' }, dash: '<i class="side a"></i><i class="side b"></i>' },
    ground: {},
    hover: {},
    signature: { name: 'A rack of toggle switches', css: '.rack' },
    pieces: {
      /** Four toggle switches, then four lit buttons: the keys other makers have in the middle. */
      rack: (kit) => kit.group('rack', [
        ['v_target_hail', 'Hail'], ['v_power_toggle', 'Pwr'], ['v_power_toggle_shields', 'Shld'], ['v_power_toggle_weapons', 'Wpn'],
        ['v_master_mode_set_scm', 'SCM'], ['v_master_mode_set_nav', 'NAV'], ['v_toggle_landing_system', 'Gear'], ['v_lights', 'Lights'],
      ].map(([action, label], i) => { const b = kit.key(kit.control(action, label), i < 4 ? 'toggle' : 'rocker'); if (i < 4) b.node.prepend(kit.el('i')); return b; })),
    },
  },
};

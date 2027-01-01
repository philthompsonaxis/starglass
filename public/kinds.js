// What a piece is to the player: something that only shows, or something to press, and then which of three.
// The screens and "Make a view" both ask here, so that they never say different things. No page code: the look is in kinds.css.
//   read    only shows. A press does nothing.
//   switch  turns something on or off, and the game says which it is.
//   mode    picks one of several, and is lit while that one is active.
//   action  does something once. The game says nothing about it that could be shown.
//   feature a picture or a list, sometimes with keys in it.   list  a checklist: ticked by the game or by a tap.
const MODE = /^v_(set_\w+_mode|master_mode_set_\w+)$/;

/** def: a control of mfd.js. One without an action is display only. */
export const kindOf = (def) => (!def?.action ? 'read' : MODE.test(def.action) ? 'mode' : def.state ? 'switch' : 'action');
/** A piece of the catalogue (board.js). */
export const kindOfPiece = (piece) => (piece.type === 'key' ? kindOf(piece.def) : piece.type);
export const KIND_NAMES = { read: 'Reading', switch: 'Switch', mode: 'Mode', action: 'Action', feature: 'Feature', list: 'Checklist' };

/** What each piece shows or does, for the list in "Make a view". A test asks for one for every piece. */
const WORDS = {
  'view.ship': 'Shows your ship, its hull and four shield sides', 'view.compass': 'Shows heading, speed, height, shields, boost and fuel', 'view.lights': 'Shows ten warnings. A tap on most opens their view',
  'view.power': 'Shows which systems have power', 'view.guns': 'Shows each gun and whether it is ready', 'view.trip': 'Shows your quantum trip and how far it is',
  'view.scanner': 'Has a scan button that is held for you', 'view.hover': 'Shows height, drift and climb', 'view.tools': 'Has the salvage buttons, grouped', 'view.drive': 'Shows what the game sends about your vehicle',
  'view.vitals': 'Shows four bars about you', 'view.contract': 'Shows the contract you track', 'view.where': 'Shows your location', 'view.wallet': 'Shows your balance and earnings', 'view.needs': 'Shows if all is set for a quantum jump',
  'read.speed': 'Shows your speed', 'read.heading': 'Shows where the nose points', 'read.hull': 'Shows how whole the hull is', 'read.shields': 'Shows shield strength', 'read.hydrogen': 'Shows hydrogen fuel left',
  'read.boost': 'Shows boost left', 'read.quantum': 'Shows quantum fuel left', 'read.g': 'Shows G-force, and the most so far', 'read.climb': 'Shows how fast you rise or sink', 'read.ground': 'Shows height above ground',
  'read.decoys': 'Shows decoys left', 'read.noise': 'Shows noise left', 'read.health': 'Shows your health', 'read.oxygen': 'Shows oxygen in your suit', 'read.outside': 'Shows the temperature outside',
  'read.pwr': 'Shows the power warning light', 'read.cool': 'Shows the cooling warning light', 'read.running': 'Shows how many systems are on', 'read.guns': 'Shows how many guns are ready', 'read.master': 'Shows SCM or NAV',
  'read.sensors': 'Shows if the sensors have power', 'read.gear': 'Shows if the landing gear is down', 'read.doors': 'Shows if the doors are open', 'read.locks': 'Shows if the doors are locked', 'read.lights': 'Shows if the lights are on',
  'read.mode': 'Shows what you are doing, such as Mining', 'read.drive': 'Shows what the quantum drive is doing', 'read.distance': 'Shows how far is left', 'read.arrival': 'Shows the time to arrival',
  'read.heart': 'Shows your heart rate', 'read.body': 'Shows your body temperature', 'read.air': 'Shows if you can breathe the air', 'read.radiation': 'Shows radiation', 'read.crime': 'Shows your CrimeStat',
  'read.objectives': 'Shows objectives done', 'read.time': 'Shows time left on the contract', 'read.earned': 'Shows what you earned this session', 'read.hourly': 'Shows earnings per hour', 'read.played': 'Shows time played', 'read.deaths': 'Shows deaths this session',
  'read.set.boost-disables-g-safe': 'Shows this game setting', 'read.set.spacebrake-uses-boost': 'Shows this game setting', 'read.set.fallback-convergence': 'Shows this game setting', 'read.set.advanced-hud-in-scm': 'Shows this game setting',
  'read.set.advanced-hud-in-nav': 'Shows this game setting', 'read.set.hud-labels': 'Shows this game setting', 'read.set.course-prediction': 'Shows this game setting',
  'key.v_toggle_landing_system': 'Landing gear down or up', 'key.v_vtol_toggle': 'VTOL thrusters down or up', 'key.v_lights': 'Ship lights on or off', 'key.v_ifcs_vector_decoupling_toggle': 'Coupled or decoupled flight',
  'key.v_ifcs_toggle_gforce_safety': 'G-force safety on or off', 'key.v_ifcs_toggle_esp': 'Enhanced stick precision on or off', 'key.v_ifcs_proximity_assist_toggle': 'Proximity assist on or off', 'key.v_ifcs_gravity_compensation_toggle': 'Gravity compensation on or off',
  'key.v_ifcs_throttle_swap_mode': 'Cruise control on or off', 'key.v_ifcs_speed_limiter_toggle': 'Speed limiter on or off', 'key.v_ifcs_speed_limiter_down': 'Lowers the speed limit', 'key.v_ifcs_speed_limiter_up': 'Raises the speed limit',
  'key.v_master_mode_set_scm': 'Goes to SCM', 'key.v_master_mode_set_nav': 'Goes to NAV', 'key.v_ifcs_reset_gmeter_max': 'Clears the highest G-force', 'key.v_power_toggle_thrusters': 'Engine power on or off', 'key.v_power_toggle_weapons': 'Weapon power on or off',
  'key.v_power_toggle_shields': 'Shield power on or off', 'key.v_ifcs_core_toggle': 'Flight control core on or off', 'key.v_flightready': 'Starts the ship', 'key.v_power_set_on': 'Turns all power on', 'key.v_power_set_off': 'Turns all power off', 'key.v_power_toggle': 'All ship power on or off',
  'key.v_set_mining_mode': 'Goes to mining', 'key.v_set_flight_mode': 'Goes to flight', 'key.v_set_scan_mode': 'Goes to scanning', 'key.v_set_salvage_mode': 'Goes to salvage', 'key.v_set_guns_mode': 'Goes to guns', 'key.v_set_quantum_mode': 'Goes to quantum travel', 'key.v_set_refuel_mode': 'Goes to refueling',
  'key.v_toggle_mining_laser_type': 'Changes the mining laser type', 'key.v_mining_use_consumable1': 'Uses mining module 1', 'key.v_mining_use_consumable2': 'Uses mining module 2', 'key.v_mining_use_consumable3': 'Uses mining module 3', 'key.v_mining_use_permanent_modifier': 'Uses the fixed mining module',
  'key.v_scanning_trigger_scan': 'Holds the scan for 4 seconds', 'key.v_dec_scan_focus_level': 'Changes scan focus, less', 'key.v_inc_scan_focus_level': 'Changes scan focus, more', 'key.v_invoke_ping': 'Sends a quick ping', 'key.v_invoke_ping.charged': 'Holds the ping, then sends it',
  'key.v_jettison_volatile_cargo': 'Drops volatile cargo', 'key.v_salvage_toggle_gimbal_mode': 'Changes the salvage gimbal', 'key.v_salvage_reset_gimbal': 'Centers the salvage gimbal', 'key.v_salvage_decrease_beam_spacing': 'Moves the beams closer', 'key.v_salvage_increase_beam_spacing': 'Moves the beams apart',
  'key.v_salvage_toggle_beam_spacing_axis': 'Turns the beam spacing', 'key.v_salvage_focus_left': 'Picks the left head', 'key.v_salvage_focus_all_heads': 'Picks all heads', 'key.v_salvage_focus_right': 'Picks the right head', 'key.v_salvage_focus_fracture': 'Picks the fracture tool',
  'key.v_salvage_focus_disintegrate': 'Picks the disintegrate tool', 'key.v_salvage_cycle_modifiers_focused': 'Goes to the next modifier', 'key.tractor_beam_vehicle_decrease_distance': 'Pulls the load closer', 'key.tractor_beam_vehicle_increase_distance': 'Pushes the load away',
  'key.v_weapon_gimbals_state_toggle': 'Gimbals locked or free', 'key.v_weapon_staggered_fire_toggle': 'Staggered fire on or off', 'key.v_weapon_pip_prec_line_toggle': 'Aim lines on or off', 'key.v_weapon_pip_toggle_lead_lag': 'Lag pips on or off', 'key.v_weapon_pip_combination_type_toggle': 'Single pip on or off',
  'key.v_weapon_pip_fade_toggle': 'Fading pips on or off', 'key.v_weapon_ui_scale_toggle': 'Magnified sight on or off', 'key.v_starmap': 'Opens the star map', 'key.v_toggle_qdrive_engagement': 'Starts or stops the quantum jump', 'key.v_atc_request': 'Calls air traffic control', 'key.v_toggle_docking_request': 'Asks to dock',
  'key.v_toggle_all_doors': 'All doors open or closed', 'key.v_toggle_all_doorlocks': 'All doors locked or not', 'key.v_toggle_all_portlocks': 'Locks or unlocks all ports', 'key.v_light_amplification_toggle': 'Night vision on or off', 'key.v_atc_loading_area_request': 'Asks for a loading area',
  'key.v_enter_remote_turret_1': 'Takes you to turret 1', 'key.v_enter_remote_turret_2': 'Takes you to turret 2', 'key.v_enter_remote_turret_3': 'Takes you to turret 3', 'key.v_target_hail': 'Hails your target', 'key.v_emergency_exit': 'Leaves the seat at once', 'key.v_eject': 'Ejects you', 'key.v_self_destruct': 'Destroys your ship',
  'key.mobiglas': 'Opens mobiGlas', 'key.toggleEquipHelmet': 'Puts the helmet on or off', 'key.toggle_flashlight': 'Turns the flashlight on or off', 'key.visor_wipe': 'Wipes your visor', 'key.emote_wave': 'Waves',
  'key.v_ifcs_stability_toggle': 'Stability assist on or off', 'key.v_ifcs_wind_compensation_toggle': 'Wind compensation on or off', 'key.v_transform_cycle': 'Changes the shape of the ship',
};
export const wordsOf = (piece) => (piece.type === 'list' ? 'Ticks itself, and you tap the rest' : WORDS[piece.id] ?? '');

/** What belongs together: a reading and what changes it, or modes that take turns. Offered in one press. */
export const PAIRS = [
  ['read.shields', 'key.v_power_toggle_shields'], ['read.guns', 'key.v_power_toggle_weapons'], ['key.v_master_mode_set_scm', 'key.v_master_mode_set_nav'], ['read.speed', 'key.v_ifcs_speed_limiter_toggle'],
  ['read.g', 'key.v_ifcs_toggle_gforce_safety'], ['read.ground', 'key.v_toggle_landing_system'], ['read.drive', 'key.v_toggle_qdrive_engagement'], ['read.distance', 'key.v_starmap'], ['read.outside', 'key.toggleEquipHelmet'],
];

/**
 * Modes next to each other are one strip. The pads of the makers are laid out by their sheets, so only the page knows which
 * keys ended up side by side. host: where to look. Called after a view is built and when the size changes.
 */
export function joinModes(host) {
  const keys = [...host.querySelectorAll('.mkey')].filter((k) => k.dataset.kind === 'mode');
  for (const k of keys) { delete k.dataset.join; k.style.setProperty('--join', '0px'); }
  const at = keys.map((k) => ({ k, r: k.getBoundingClientRect() })).filter(({ r }) => r.width > 0);
  const joins = [];
  for (const a of at) for (const b of at) { const gap = b.r.left - a.r.right; if (a !== b && gap >= 0 && gap < 24 && Math.abs(a.r.top - b.r.top) < 2 && Math.abs(a.r.height - b.r.height) < 2) joins.push([a.k, b.k, gap]); }
  for (const [a, b, gap] of joins) { // written after everything is measured
    for (const [k, side] of [[a, 'right'], [b, 'left']]) { k.dataset.join = k.dataset.join && k.dataset.join !== side ? 'both' : side; k.style.setProperty('--join', `${(gap / 2).toFixed(1)}px`); }
  }
}

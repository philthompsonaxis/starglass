// The groups and plain names on the Controls page. The game gives only code names, such as v_toggle_qdrive_engagement, and a
// category that is as raw. Nothing here changes what is sent: that is always the game's own name.
import { actionLabel } from './format.js';
import { svg } from './shared.js';

/** In the order of the page: [id, name, line icon on a 24 by 24 grid]. */
export const GROUPS = [
  ['flight', 'Flight and landing', 'M12 3l2.500 8L21 16v2l-6.500-1.500L12 20l-2.500-3.500L3 18v-2l6.500-5z'],
  ['power', 'Power and systems', 'M12 3v9M7 6a8 8 0 1 0 10 0'],
  ['lights', 'Lights and doors', 'M12 3a6 6 0 0 0-3 11.200V17h6v-2.800A6 6 0 0 0 12 3zM10 20.500h4'],
  ['weapons', 'Weapons and targeting', 'M12 3v5M12 16v5M3 12h5M16 12h5M12 6a6 6 0 1 0 0 12a6 6 0 1 0 0-12'],
  ['missiles', 'Missiles and countermeasures', 'M12 3c2.500 2 3 4 3 6v7H9V9c0-2 .500-4 3-6zM9 12l-3 4v2h3M15 12l3 4v2h-3M12 18.500V21'],
  ['quantum', 'Quantum travel', 'M4 5L11 12L4 19M12 5L19 12L12 19'],
  ['scan', 'Scanning', 'M12 12l6-6M12 4a8 8 0 1 0 8 8M12 8a4 4 0 1 0 4 4'],
  ['mining', 'Mining and salvage', 'M4 20L14.500 9.500M8 4c6-.500 12 5.500 12 12-2-4-7.500-9.500-12-12z'],
  ['seats', 'Turrets and seats', 'M7 3h5l1.500 9H18l1.500 5H9zM13 17v4M9 21h8'],
  ['foot', 'On foot and emotes', 'M12 3a2 2 0 1 0 .010 0M12 9v6M7 11.500L12 9l5 2.500M12 15l-3.500 6M12 15l3.500 6'],
  ['views', 'Views and displays', 'M2.500 12c5-7.500 14-7.500 19 0-5 7.500-14 7.500-19 0zM12 9.500a2.500 2.500 0 1 0 .010 0'],
  ['emergency', 'Emergency', 'M12 4l9 16H3zM12 10v4.500M12 17.200h.010'],
  ['other', 'Other', 'M5 12h.010M12 12h.010M19 12h.010'],
];
const ALL = 'M4 6h16M4 12h16M4 18h16';
export const groupIcon = (id) => svg('svg', { viewBox: '0 0 24 24', class: 'ui-icon', 'aria-hidden': 'true', 'data-group': id }, svg('path', { d: GROUPS.find(([g]) => g === id)?.[2] ?? ALL }));

/** toggleEquipHelmet and v_toggle_all_doors, as words. */
const wordsOf = (name) => (name ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase();
// The first that fits wins, so a narrow meaning comes before a wide one: weapon power is power, a mining gimbal is mining.
const BY_WORD = [
  ['emergency', /\b(eject|self destruct|destruct|scuttle|suicide|emergency|jettison)/],
  ['mining', /\b(mining|salvage|tractor|fracture|disintegrate)/],
  ['missiles', /\b(missiles?|torpedo|bombs?|countermeasures?|decoys?|noise|chaff|flares?|defensive)\b/],
  ['quantum', /\b(qdrive|quantum|qd|qed|qt|starmap|star map|mapui)\b/],
  ['seats', /\b(turrets?|seats?|copilot|gunner)\b/],
  ['scan', /\b(scan|scanning|ping|radar)\b/],
  ['power', /\b(power|flightready|flight ready|capacitors?|engineering|shields?|coolers?|life support|powerplants?|fuses?|relays?)\b/],
  ['weapons', /\b(weapons?|guns?|gimbals?|pips?|targets?|targeting|attack\d*|aim|hail|hailing|fire)\b/],
  ['lights', /\b(lights?|headlights?|doors?|doorlocks?|portlocks?|ramps?)\b/],
  ['views', /\b(views?|camera|hud|mfds?|cursor|zoom|look|freelook)\b/],
  ['flight', /\b(ifcs|vtol|landing|autoland|master mode|flight|throttle|brakes?|spacebrake|boost|afterburner|strafe|pitch|yaw|roll|transform|atc|dock|docking|gear|speed|cruise|refuel|refueling|movement|driver)\b/],
];
const ON_FOOT = /\b(player|prone|emotes?|eva|zero gravity|incapacitated|mobiglas|helmet|visor|flashlight|inventory|medpen|jump|crouch|sprint|walk|melee|grenade|reload|undersuit|backpack)\b/;
const find = (words) => BY_WORD.find(([, fits]) => fits.test(words))?.[0];

/** The group of a command, from its name and then its category. What nobody knows yet goes in Other, never away. */
export function groupOf(name, category) {
  const words = wordsOf(name); const kind = wordsOf(category);
  const foot = !words.startsWith('v ') && (ON_FOOT.test(words) || ON_FOOT.test(kind)); // names of a vehicle begin with v_, and "reload" there is about the ship
  return foot ? 'foot' : find(words) ?? find(kind) ?? 'other';
}

/** The names the screens use too, a little longer where there is room. */
const NAMES = {
  v_toggle_landing_system: 'Landing gear', v_vtol_toggle: 'VTOL', v_transform_cycle: 'Transform the ship', v_set_flight_mode: 'Flight mode', v_set_refuel_mode: 'Refuel mode',
  v_master_mode_set_scm: 'SCM mode (combat)', v_master_mode_set_nav: 'NAV mode (travel)', v_master_mode_set_stealth: 'Stealth mode',
  v_ifcs_core_toggle: 'Flight computer (IFCS core)', v_ifcs_vector_decoupling_toggle: 'Coupled mode', v_ifcs_toggle_gforce_safety: 'G-Safe', v_ifcs_toggle_esp: 'Enhanced stick precision (ESP)',
  v_ifcs_proximity_assist_toggle: 'Proximity assist', v_ifcs_gravity_compensation_toggle: 'Gravity compensation', v_ifcs_wind_compensation_toggle: 'Wind compensation', v_ifcs_stability_toggle: 'Stability assist',
  v_ifcs_throttle_swap_mode: 'Cruise mode', v_ifcs_speed_limiter_toggle: 'Speed limiter', v_ifcs_speed_limiter_down: 'Speed limiter: lower', v_ifcs_speed_limiter_up: 'Speed limiter: higher', v_ifcs_reset_gmeter_max: 'Reset the G meter maximum',
  v_atc_request: 'Call ATC', v_atc_loading_area_request: 'Call ATC for a loading area', v_toggle_docking_request: 'Ask to dock',
  v_flightready: 'Flight ready', v_power_set_on: 'All power on', v_power_set_off: 'All power off', v_power_toggle: 'Main power', v_power_toggle_thrusters: 'Engine power', v_power_toggle_weapons: 'Weapon power', v_power_toggle_shields: 'Shield power',
  v_lights: 'Lights', v_light_amplification_toggle: 'Night vision', v_toggle_all_doors: 'All doors', v_toggle_all_doorlocks: 'All door locks', v_toggle_all_portlocks: 'All port locks',
  v_set_guns_mode: 'Guns mode', v_target_hail: 'Hail target', v_weapon_gimbals_state_toggle: 'Gimbal lock', v_weapon_staggered_fire_toggle: 'Staggered fire', v_weapon_pip_prec_line_toggle: 'Aim lines',
  v_weapon_pip_toggle_lead_lag: 'Lag pips', v_weapon_pip_combination_type_toggle: 'Single pip', v_weapon_pip_fade_toggle: 'Fading pips', v_weapon_ui_scale_toggle: 'Magnified sight',
  v_set_quantum_mode: 'Quantum mode', v_toggle_qdrive_engagement: 'Engage quantum drive', v_starmap: 'Star map',
  v_set_scan_mode: 'Scan mode', v_scanning_trigger_scan: 'Scan', v_invoke_ping: 'Ping', v_dec_scan_focus_level: 'Scan focus: less', v_inc_scan_focus_level: 'Scan focus: more',
  v_set_mining_mode: 'Mining mode', v_toggle_mining_laser_type: 'Mining laser type', v_mining_use_consumable1: 'Mining module 1', v_mining_use_consumable2: 'Mining module 2', v_mining_use_consumable3: 'Mining module 3', v_mining_use_permanent_modifier: 'Mining fixed module',
  v_set_salvage_mode: 'Salvage mode', v_salvage_toggle_gimbal_mode: 'Salvage gimbal', v_salvage_reset_gimbal: 'Reset salvage gimbal', v_salvage_decrease_beam_spacing: 'Beam spacing: less', v_salvage_increase_beam_spacing: 'Beam spacing: more', v_salvage_toggle_beam_spacing_axis: 'Beam spacing axis',
  v_salvage_focus_left: 'Left salvage head', v_salvage_focus_right: 'Right salvage head', v_salvage_focus_all_heads: 'All salvage heads', v_salvage_focus_fracture: 'Fracture', v_salvage_focus_disintegrate: 'Disintegrate', v_salvage_cycle_modifiers_focused: 'Next salvage modifier',
  tractor_beam_vehicle_decrease_distance: 'Tractor beam: closer', tractor_beam_vehicle_increase_distance: 'Tractor beam: farther',
  v_enter_remote_turret_1: 'Enter turret 1', v_enter_remote_turret_2: 'Enter turret 2', v_enter_remote_turret_3: 'Enter turret 3',
  mobiglas: 'Open mobiGlas', toggleEquipHelmet: 'Helmet on or off', toggle_flashlight: 'Flashlight', visor_wipe: 'Wipe the visor',
  v_emergency_exit: 'Leave the seat fast', v_eject: 'Eject', v_self_destruct: 'Self destruct', v_jettison_volatile_cargo: 'Jettison volatile cargo',
};
const names = new Map(Object.entries(NAMES)); // not the object itself: a name from the game may be "constructor"

/** A name for people. An unknown one keeps every word that means something; only code words are put in plain ones. */
export function plainName(name) {
  if (names.has(name)) return names.get(name);
  const words = name.replace(/([a-z])([A-Z])/g, '$1_$2').replace(/^(v|pl|ui)_/, '').toLowerCase()
    .replace(/^emote_(?=.)/, '').replace(/^(ifcs|invoke)_(?=.)/, '').replace(/^inc_/, 'increase_').replace(/^dec_/, 'decrease_').replace(/qdrive/, 'quantum_drive').replace(/^(.+)_toggle$/, 'toggle_$1');
  return words.replace(/^(v|pl|ui)_/, '') ? actionLabel(words) : name || 'No name';
}

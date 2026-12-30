// What each cockpit display (MFD) holds. No page code here: deck.js draws these.
// A switch is { label, action, state } like a key in pages.js. Without an action it is display only.
import { SYSTEMS, onoff } from './systems.js';
import { PAGES } from './pages.js';
import { isDangerous } from './format.js';

const known = new Map([...SYSTEMS.map(([, read, a]) => [a, (f) => (f.vehicle ? read(f.vehicle) : null)]), ...Object.values(PAGES).flatMap((p) => p.keys).filter((k) => k.state).map((k) => [k.action, k.state])]);
const s = (label, action, opts = {}) => ({ label, action, state: known.get(action), confirm: isDangerous(action), ...opts });
const shown = (label, field) => ({ label, state: (f) => onoff(f.vehicle?.settings?.[field]) });
const gun = (label, field, action) => ({ label, action, state: (f) => onoff(f.weapons?.aim[field]) });
const sys = (label, field) => ({ label, state: (f) => onoff(f.vehicle?.power?.[field]) });

/** The game wants its scan button held down, so one tap asks for a timed hold. */
export const SCAN = s('Scan', 'v_scanning_trigger_scan', { hold: 4000 });

export const VIEWS = {
  config: { title: 'Configuration', tabs: {
    Flight: [
      s('Coupled mode', 'v_ifcs_vector_decoupling_toggle'), s('Cruise mode', 'v_ifcs_throttle_swap_mode'), s('Gravity compensation', 'v_ifcs_gravity_compensation_toggle'),
      s('Proximity assist', 'v_ifcs_proximity_assist_toggle'), s('G-Safe', 'v_ifcs_toggle_gforce_safety'), shown('Boost disables G-Safe', 'boostDisablesGSafe'),
      s('Enhanced stick precision', 'v_ifcs_toggle_esp'), s('Speed limiter', 'v_ifcs_speed_limiter_toggle'), s('Stability assist', 'v_ifcs_stability_toggle'),
      s('Wind compensation', 'v_ifcs_wind_compensation_toggle'), shown('Spacebrake uses boost', 'spacebrakeBoost'),
    ],
    Gunnery: [
      gun('Gimbals locked', 'gimbalsLocked', 'v_weapon_gimbals_state_toggle'), gun('Precision lines', 'precisionLines', 'v_weapon_pip_prec_line_toggle'), gun('Lag pips', 'lagPips', 'v_weapon_pip_toggle_lead_lag'),
      gun('Fading pips', 'fadingPips', 'v_weapon_pip_fade_toggle'), gun('Single pip', 'singlePip', 'v_weapon_pip_combination_type_toggle'), gun('Staggered fire', 'stagger', 'v_weapon_staggered_fire_toggle'),
      gun('Magnified sight', 'magnified', 'v_weapon_ui_scale_toggle'), gun('Fallback convergence', 'fallbackConvergence'),
    ],
    HUD: [
      s('Night vision', 'v_light_amplification_toggle'), shown('Advanced HUD in SCM', 'hudScm'), shown('Advanced HUD in NAV', 'hudNav'),
      shown('HUD labels', 'hudLabels'), shown('Course prediction', 'coursePrediction'),
    ],
  } },
  power: { title: 'Power Management', columns: [s('Engines', 'v_power_toggle_thrusters'), s('Weapons', 'v_power_toggle_weapons'), s('Shields', 'v_power_toggle_shields')],
    status: [sys('Power plant', 'plant'), sys('Coolers', 'coolers'), sys('Life support', 'lifeSupport'), sys('Gravity', 'gravity'), sys('Sensors', 'sensors')],
    keys: [s('Flight ready', 'v_flightready'), s('All on', 'v_power_set_on'), s('All off', 'v_power_set_off')] },
  weapons: { title: 'Weapon Status', guns: true, keys: [s('Guns mode', 'v_set_guns_mode'), s('Gimbal lock', 'v_weapon_gimbals_state_toggle'), s('Stagger', 'v_weapon_staggered_fire_toggle')] },
  status: { title: 'Self Status', silhouette: true },
  comms: { title: 'Communications', readouts: ['location', 'law'], keys: [s('Hail', 'v_target_hail'), s('Call ATC', 'v_atc_request'), s('Docking', 'v_toggle_docking_request'), s('Loading area', 'v_atc_loading_area_request')] },
  scanning: { title: 'Scanning', headline: 'scan', keys: [s('Scan mode', 'v_set_scan_mode'), SCAN, s('Ping', 'v_invoke_ping'), s('Focus −', 'v_dec_scan_focus_level'), s('Focus +', 'v_inc_scan_focus_level'), s('Flight mode', 'v_set_flight_mode')] },
  quantum: { title: 'Quantum Travel', headline: 'quantum', bars: ['spool', 'calibration', 'fuel'], readouts: ['distance', 'eta'], keys: [s('Quantum mode', 'v_set_quantum_mode'), s('Engage', 'v_toggle_qdrive_engagement'), s('Star map', 'v_starmap')] },
  mining: { title: 'Mining', headline: 'mode', readouts: ['ground', 'speed'], keys: [
    s('Mining mode', 'v_set_mining_mode'), s('Laser type', 'v_toggle_mining_laser_type'), s('Fixed module', 'v_mining_use_permanent_modifier'),
    s('Module 1', 'v_mining_use_consumable1'), s('Module 2', 'v_mining_use_consumable2'), s('Module 3', 'v_mining_use_consumable3'), s('Limiter', 'v_ifcs_speed_limiter_toggle'), s('Lights', 'v_lights'), s('Jettison volatile', 'v_jettison_volatile_cargo'),
  ] },
  salvage: { title: 'Salvage', headline: 'mode', keys: [s('Salvage mode', 'v_set_salvage_mode'), ...PAGES.salvage.keys.slice(1, 14)] },
  systems: { title: 'Ship Systems', keys: PAGES.ship.keys.slice(0, 6).concat([s('VTOL', 'v_vtol_toggle'), s('Transform', 'v_transform_cycle'), s('IFCS core', 'v_ifcs_core_toggle')]) },
  crew: { title: 'Crew and Exit', keys: PAGES.ship.keys.slice(9, 11).concat([s('Turret 3', 'v_enter_remote_turret_3')], PAGES.ship.keys.slice(12)) },
  checklists: { title: 'Checklists', lists: true },
  pilot: { title: 'Mobi-Glass', bars: ['health', 'oxygen', 'food', 'water'], readouts: ['heart', 'outside', 'contract', 'objective'], keys: PAGES.pilot.keys },
};

/** The middle section, offered as a display of its own on small screens. */
export const OVERVIEW = { title: 'Compass', middle: true };

/** Everything that can fill a screen on its own: /screen/flight?only=power */
export const SECTIONS = { overview: OVERVIEW, ...VIEWS };

/** The two displays each page opens with. The arrows on a display change it. */
export const PRESETS = {
  flight: ['config', 'status'], power: ['power', 'status'], mining: ['mining', 'scanning'], salvage: ['salvage', 'status'],
  weapons: ['weapons', 'config:Gunnery'], quantum: ['quantum', 'comms'], ship: ['systems', 'crew'], pilot: ['pilot', 'comms'],
};
/** Keys that stay put in the middle of every page. */
export const CENTRE = [s('SCM', 'v_master_mode_set_scm'), s('NAV', 'v_master_mode_set_nav'), s('Gear', 'v_toggle_landing_system'), s('Lights', 'v_lights')];
/** The eight buttons of the Compass view. */
export const PILOT = [...CENTRE.slice(0, 3), s('VTOL', 'v_vtol_toggle'), CENTRE[3], s('Coupled', 'v_ifcs_vector_decoupling_toggle'), s('Cruise', 'v_ifcs_throttle_swap_mode'), s('Call ATC', 'v_atc_request')];
/** The four buttons of the Self Status view on its own screen. */
export const SELF = [s('Shields', 'v_power_toggle_shields'), s('Doors', 'v_toggle_all_doors'), s('Locks', 'v_toggle_all_doorlocks'), s('Lights', 'v_lights')];
const mode = (label, action) => { const read = known.get(action); return s(label, action, { state: (f) => { const v = read(f); return v && [v[0], v[0] ? 'On' : '']; } }); };
/** The buttons of these views on their own screens. */
export const SCREEN_KEYS = {
  scanning: [mode('Scan mode', 'v_set_scan_mode'), mode('Flight mode', 'v_set_flight_mode'), s('Ping', 'v_invoke_ping', { note: () => 'Quick' }), s('Ping', 'v_invoke_ping', { note: () => 'Charged', hold: 2000, icon: 'charged' }), s('Focus −', 'v_dec_scan_focus_level'), s('Focus +', 'v_inc_scan_focus_level')],
  mining: [mode('Mining mode', 'v_set_mining_mode'), s('Laser type', 'v_toggle_mining_laser_type'), s('Module 1', 'v_mining_use_consumable1'), s('Module 2', 'v_mining_use_consumable2'), s('Module 3', 'v_mining_use_consumable3'), s('Fixed module', 'v_mining_use_permanent_modifier'), s('Lights', 'v_lights'), s('Jettison volatile', 'v_jettison_volatile_cargo', { note: () => 'Press twice' })],
  salvage: [mode('Salvage mode', 'v_set_salvage_mode'), mode('Flight mode', 'v_set_flight_mode'), s('Gimbal', 'v_salvage_toggle_gimbal_mode'), s('Reset gimbal', 'v_salvage_reset_gimbal'), s('Next modifier', 'v_salvage_cycle_modifiers_focused'), s('Lights', 'v_lights')],
  power: [s('Engines', 'v_power_toggle_thrusters'), s('Weapons', 'v_power_toggle_weapons'), s('Shields', 'v_power_toggle_shields'), s('Flight ready', 'v_flightready'), s('All on', 'v_power_set_on'), s('All off', 'v_power_set_off')],
  weapons: [s('Guns mode', 'v_set_guns_mode'), s('Weapon power', 'v_power_toggle_weapons'), s('Gimbal lock', 'v_weapon_gimbals_state_toggle'), s('Stagger', 'v_weapon_staggered_fire_toggle'), s('Aim lines', 'v_weapon_pip_prec_line_toggle'), s('Lag pips', 'v_weapon_pip_toggle_lead_lag')],
  quantum: [s('NAV', 'v_master_mode_set_nav'), s('Quantum mode', 'v_set_quantum_mode'), s('Star map', 'v_starmap'), s('Engage', 'v_toggle_qdrive_engagement'), s('SCM', 'v_master_mode_set_scm'), s('Call ATC', 'v_atc_request')],
};
/** Salvage tools, by what they are for. */
export const SALVAGE_GROUPS = [
  ['Head', [s('Left', 'v_salvage_focus_left'), s('All', 'v_salvage_focus_all_heads'), s('Right', 'v_salvage_focus_right')]],
  ['Break up', [s('Fracture', 'v_salvage_focus_fracture'), s('Disintegrate', 'v_salvage_focus_disintegrate')]],
  ['Beam spacing', [s('−', 'v_salvage_decrease_beam_spacing'), s('Axis', 'v_salvage_toggle_beam_spacing_axis'), s('+', 'v_salvage_increase_beam_spacing')]],
  ['Tractor distance', [s('−', 'tractor_beam_vehicle_decrease_distance'), s('+', 'tractor_beam_vehicle_increase_distance')]],
];
/** Mirai's toggle switches above the screen, then its four lit buttons. */
export const RACK = [s('Hail', 'v_target_hail'), s('Pwr', 'v_power_toggle', { state: (f) => onoff(f.vehicle?.power?.plant) }), s('Shld', 'v_power_toggle_shields'), s('Wpn', 'v_power_toggle_weapons'), ...CENTRE];
/** The buttons of the ground and hover layouts. The first four are also in the middle of a whole cockpit. */
const doors = [s('Doors', 'v_toggle_all_doors'), s('Door locks', 'v_toggle_all_doorlocks')];
export const DRIVE_KEYS = [s('Start up', 'v_flightready'), s('Lights', 'v_lights'), ...doors, s('Night vision', 'v_light_amplification_toggle'), s('Ping', 'v_invoke_ping'), s('Star map', 'v_starmap'), s('Exit seat', 'v_emergency_exit', { note: () => 'Press twice' })];
export const HOVER_KEYS = [s('Start up', 'v_flightready'), s('Lights', 'v_lights'), s('Gear', 'v_toggle_landing_system'), s('Cruise', 'v_ifcs_throttle_swap_mode'), s('Limiter', 'v_ifcs_speed_limiter_toggle'), s('Night vision', 'v_light_amplification_toggle'), s('Ping', 'v_invoke_ping'), s('Star map', 'v_starmap')];
export const controls = (v) => [...Object.values(v.tabs ?? {}).flat(), ...(v.columns ?? []), ...(v.keys ?? [])].filter((c) => c.action);
export const DECK_CONTROLS = [...Object.values(VIEWS).flatMap(controls), ...RACK, ...PILOT, ...DRIVE_KEYS, ...HOVER_KEYS, ...SELF, ...Object.values(SCREEN_KEYS).flat(), ...SALVAGE_GROUPS.flatMap(([, keys]) => keys)];
const byAction = new Map([...Object.values(PAGES).flatMap((p) => p.keys), ...DECK_CONTROLS].map((c) => [c.action, c]));
/** A control by the name of its command, for a maker's own keys. Only commands that are on the screens already. */
export function controlFor(action, label) {
  const c = byAction.get(action);
  if (!c) throw new Error(`${action} is not a control of the screens.`);
  return label ? { ...c, label } : c;
}

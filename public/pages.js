// What each touch page holds: instruments (see instruments.js) and keys.
import { SYSTEMS, onoff } from './systems.js';
import { isDangerous } from './format.js';

const readers = new Map(SYSTEMS.filter(([, , a]) => a).map(([, read, a]) => [a, (f) => (f.vehicle ? read(f.vehicle) : null)]));
const k = (label, action, opts = {}) => ({ label, action, state: readers.get(action), confirm: isDangerous(action), ...opts });
const mode = (label, name, action) => k(label, action, { state: (f) => { const m = f.me?.mode; return m ? [m === name, ''] : null; } });
const master = (label, name, action) => k(label, action, { state: (f) => { const m = f.vehicle?.master; if (!m) return null; const on = m.mode === name; return [on, on && !m.ready ? 'Switching' : '']; } });
const gun = (label, action, field) => k(label, action, { state: (f) => onoff(f.weapons?.aim[field]) });

export const PAGES = {
  flight: { title: 'Flight', show: ['compass', 'flight', 'fuel'], keys: [
    k('Gear', 'v_toggle_landing_system'), k('VTOL', 'v_vtol_toggle'), k('Lights', 'v_lights'),
    k('Coupled', 'v_ifcs_vector_decoupling_toggle'), k('G-Safe', 'v_ifcs_toggle_gforce_safety'), k('ESP', 'v_ifcs_toggle_esp'),
    k('Proximity', 'v_ifcs_proximity_assist_toggle'), k('Grav comp', 'v_ifcs_gravity_compensation_toggle'), k('Cruise', 'v_ifcs_throttle_swap_mode'),
    k('Limiter', 'v_ifcs_speed_limiter_toggle'), k('Limit −', 'v_ifcs_speed_limiter_down'), k('Limit +', 'v_ifcs_speed_limiter_up'),
    master('SCM', 'scm', 'v_master_mode_set_scm'), master('NAV', 'navigation', 'v_master_mode_set_nav'), k('Reset G', 'v_ifcs_reset_gmeter_max'),
  ] },
  power: { title: 'Power', show: ['bus', 'condition'], keys: [
    k('Engines', 'v_power_toggle_thrusters'), k('Weapons', 'v_power_toggle_weapons'), k('Shields', 'v_power_toggle_shields'),
    k('Lights', 'v_lights'), k('IFCS core', 'v_ifcs_core_toggle'), k('Flight ready', 'v_flightready'),
    k('All power on', 'v_power_set_on'), k('All power off', 'v_power_set_off'),
  ] },
  mining: { title: 'Mining', show: ['mode', 'hover', 'condition'], keys: [
    mode('Mining mode', 'mining', 'v_set_mining_mode'), mode('Flight mode', 'flight', 'v_set_flight_mode'), k('Laser type', 'v_toggle_mining_laser_type'),
    k('Module 1', 'v_mining_use_consumable1'), k('Module 2', 'v_mining_use_consumable2'), k('Module 3', 'v_mining_use_consumable3'),
    k('Fixed module', 'v_mining_use_permanent_modifier'), mode('Scan mode', 'scanning', 'v_set_scan_mode'), k('Scan', 'v_scanning_trigger_scan', { hold: 4000 }),
    k('Focus −', 'v_dec_scan_focus_level'), k('Focus +', 'v_inc_scan_focus_level'), k('Ping', 'v_invoke_ping'),
    k('Limiter', 'v_ifcs_speed_limiter_toggle'), k('Lights', 'v_lights'), k('Jettison volatile', 'v_jettison_volatile_cargo'),
  ] },
  salvage: { title: 'Salvage', show: ['mode', 'hover', 'condition'], keys: [
    mode('Salvage mode', 'salvage', 'v_set_salvage_mode'), k('Gimbal', 'v_salvage_toggle_gimbal_mode'), k('Reset gimbal', 'v_salvage_reset_gimbal'),
    k('Spacing −', 'v_salvage_decrease_beam_spacing'), k('Spacing +', 'v_salvage_increase_beam_spacing'), k('Spacing axis', 'v_salvage_toggle_beam_spacing_axis'),
    k('Left head', 'v_salvage_focus_left'), k('All heads', 'v_salvage_focus_all_heads'), k('Right head', 'v_salvage_focus_right'),
    k('Fracture', 'v_salvage_focus_fracture'), k('Disintegrate', 'v_salvage_focus_disintegrate'), k('Next modifier', 'v_salvage_cycle_modifiers_focused'),
    k('Tractor −', 'tractor_beam_vehicle_decrease_distance'), k('Tractor +', 'tractor_beam_vehicle_increase_distance'), mode('Flight mode', 'flight', 'v_set_flight_mode'),
  ] },
  weapons: { title: 'Weapons', show: ['shields', 'guns'], keys: [
    mode('Guns mode', 'combat', 'v_set_guns_mode'), master('SCM', 'scm', 'v_master_mode_set_scm'), k('Ping', 'v_invoke_ping'),
    gun('Gimbal lock', 'v_weapon_gimbals_state_toggle', 'gimbalsLocked'), gun('Stagger', 'v_weapon_staggered_fire_toggle', 'stagger'), gun('Aim lines', 'v_weapon_pip_prec_line_toggle', 'precisionLines'),
    gun('Lag pips', 'v_weapon_pip_toggle_lead_lag', 'lagPips'), gun('Single pip', 'v_weapon_pip_combination_type_toggle', 'singlePip'), gun('Fade pips', 'v_weapon_pip_fade_toggle', 'fadingPips'),
    k('Weapon power', 'v_power_toggle_weapons'), k('Shield power', 'v_power_toggle_shields'), k('ESP', 'v_ifcs_toggle_esp'),
  ] },
  quantum: { title: 'Quantum', show: ['quantum', 'fuel'], keys: [
    master('NAV', 'navigation', 'v_master_mode_set_nav'), mode('Quantum mode', 'quantum_navigation', 'v_set_quantum_mode'),
    k('Star map', 'v_starmap'), k('Engage', 'v_toggle_qdrive_engagement'),
    k('Call ATC', 'v_atc_request'), k('Docking', 'v_toggle_docking_request'),
    mode('Refuel mode', 'refuel', 'v_set_refuel_mode'), master('SCM', 'scm', 'v_master_mode_set_scm'),
  ] },
  ship: { title: 'Ship', show: ['holo', 'access', 'condition'], keys: [
    k('Doors', 'v_toggle_all_doors'), k('Door locks', 'v_toggle_all_doorlocks'), k('Port locks', 'v_toggle_all_portlocks'),
    k('Lights', 'v_lights'), k('Night vision', 'v_light_amplification_toggle', { state: (f) => onoff(f.nightVision) }), k('Gear', 'v_toggle_landing_system'),
    k('Call ATC', 'v_atc_request'), k('Docking', 'v_toggle_docking_request'), k('Loading area', 'v_atc_loading_area_request'),
    k('Turret 1', 'v_enter_remote_turret_1'), k('Turret 2', 'v_enter_remote_turret_2'), k('Hail target', 'v_target_hail'),
    k('Exit seat fast', 'v_emergency_exit'), k('Eject', 'v_eject'), k('Self destruct', 'v_self_destruct'),
  ] },
  pilot: { title: 'Mobi-Glass', show: ['vitals', 'surroundings'], onFoot: true, keys: [
    k('Open mobiGlas', 'mobiglas'), k('Star map', 'v_starmap'), k('Helmet', 'toggleEquipHelmet'),
    k('Flashlight', 'toggle_flashlight'), k('Wipe visor', 'visor_wipe'), k('Wave', 'emote_wave'),
  ] },
};

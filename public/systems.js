// How to read each ship system from the vehicle in a reading. A reader returns [isOn, text], or null
// when the ship does not have the system. Action pairings follow the SDK's field catalogue.
import { word } from './format.js';

const is = (v, on) => (v == null ? null : [v === on, word(v)]);
export const onoff = (v) => (v == null ? null : [v, v ? 'On' : 'Off']);

export const SYSTEMS = [
  ['Landing gear', (v) => is(v.gear, 'deployed'), 'v_toggle_landing_system'],
  ['VTOL', (v) => is(v.vtol, 'deployed'), 'v_vtol_toggle'],
  ['Transform', (v) => is(v.transform, 'deployed'), 'v_transform_cycle'],
  ['Lights', (v) => onoff(v.lights), 'v_lights'],
  ['Doors', (v) => is(v.doors, 'opened'), 'v_toggle_all_doors'],
  ['Door locks', (v) => is(v.locks, 'locked'), 'v_toggle_all_doorlocks'],
  ['Engine power', (v) => onoff(v.power?.engines), 'v_power_toggle_thrusters'],
  ['Weapon power', (v) => onoff(v.power?.weapons), 'v_power_toggle_weapons'],
  ['Shield power', (v) => onoff(v.power?.shields), 'v_power_toggle_shields'],
  ['Powerplants', (v) => onoff(v.power?.plant)],
  ['Coolers', (v) => onoff(v.power?.coolers)],
  ['Life support', (v) => onoff(v.power?.lifeSupport)],
  ['Gravity', (v) => onoff(v.power?.gravity)],
  ['Sensors', (v) => onoff(v.power?.sensors)],
  ['Coupled', (v) => onoff(v.settings?.coupled), 'v_ifcs_vector_decoupling_toggle'],
  ['G-Safe', (v) => onoff(v.settings?.gSafe), 'v_ifcs_toggle_gforce_safety'],
  ['ESP', (v) => onoff(v.settings?.esp), 'v_ifcs_toggle_esp'],
  ['Gravity comp.', (v) => onoff(v.settings?.gravityComp), 'v_ifcs_gravity_compensation_toggle'],
  ['Wind comp.', (v) => onoff(v.settings?.wind), 'v_ifcs_wind_compensation_toggle'],
  ['Proximity', (v) => onoff(v.settings?.proximity), 'v_ifcs_proximity_assist_toggle'],
  ['Stability', (v) => onoff(v.settings?.stability), 'v_ifcs_stability_toggle'],
  ['Speed limiter', (v) => onoff(v.settings?.limiter), 'v_ifcs_speed_limiter_toggle'],
  ['Cruise', (v) => onoff(v.settings?.cruise), 'v_ifcs_throttle_swap_mode'],
  ['IFCS core', (v) => onoff(v.settings?.core), 'v_ifcs_core_toggle'],
];

export const LAMPS = [['pwr', 'PWR', 'Power'], ['wpn', 'WPN', 'Weapons'], ['thr', 'THR', 'Thrusters'], ['shld', 'SHLD', 'Shields'], ['cool', 'COOL', 'Cooling'], ['qdrv', 'QTM', 'Quantum drive'], ['radr', 'RADR', 'Radar'], ['prox', 'PROX', 'Proximity'], ['hit', 'HIT', 'Taking hits'], ['misl', 'MISL', 'Missile']];
/** The look of a warning light, from its state such as 'major_flashing'. One the game sent nothing for says so: it is not a good one. */
export function lampClass(state, base = 'lamp') {
  if (state == null) return `${base} unsent`;
  const s = state;
  return `${base}${s.startsWith('major') ? ' major' : s.startsWith('minor') ? ' minor' : s === 'off' ? ' off' : ''}${s.endsWith('flashing') ? ' flash' : ''}`;
}

/** The same in words, for people who hear the screen. */
export const lampWords = (state) => (state == null ? 'no reading' : state.startsWith('major') ? 'major warning' : state.startsWith('minor') ? 'minor warning' : state === 'off' ? 'off' : 'normal');

/** Shield values for front, back, left, right. One value is a bubble; two are front and back. */
export function shieldFaces(shields) {
  const f = shields?.faces ?? [];
  return f.length === 1 ? Array(4).fill(f[0]) : [0, 1, 2, 3].map((k) => f[k]);
}

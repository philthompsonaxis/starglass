// The only place that knows the game's own field names. It turns a raw telemetry frame into a "reading":
// plain names, one unit each, and null for anything the game did not send. When a patch changes the schema,
// this file changes and the rest of the app does not. Known problems in the game's data are dealt with here
// too; the numbers are issues at github.com/cig-oss/starcitizen-sdk.
//
// Units: metres, metres per second, degrees, Celsius, and 0 to 1 for every level. Full shape: docs/READING.md

/** The largest number a game value can hold (3.4e38) stands for "nothing" (#24). */
const finite = (v) => (typeof v === 'number' && Math.abs(v) < 1e30 ? v : null);
/** A level from 0 to 1. A little past the ends is the end; far past them it is not a level, so it is nothing. */
const portion = (v) => { const n = finite(v); return n == null || n < -1 || n > 2 ? null : Math.min(1, Math.max(0, n)); };
/** Degrees from 0 up to 360, also when the game counts to 180 on both sides. */
const degrees = (v) => { const n = finite(v); return n == null || Math.abs(n) > 720 ? null : ((n % 360) + 360) % 360; };
const text = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const bool = (v) => (typeof v === 'boolean' ? v : null);
const share = (g) => (g && finite(g.max) > 0 ? portion(g.current / g.max) : null);
/** 'ENUM_PREFIX_SOME_VALUE' to 'some_value'; null when unset. */
const word = (v, prefix) => (typeof v !== 'string' || !v.startsWith(prefix) || v.endsWith('UNSPECIFIED') ? null : v.slice(prefix.length).toLowerCase());
/** A system the ship has: true or false. One it lacks: null. */
const fitted = (a) => (a?.enabled ? Boolean(a.active) : null);
/** Heights beyond any world mean "nothing below" (#24). */
const height = (v) => { const n = finite(v); return n == null || Math.abs(n) >= 1e6 ? null : n; };

const KINDS = { spaceship: 'ship', ground: 'ground', gravlev: 'hover', boat: 'ship' };
const ROLES = { pilot: 'pilot', gunner: 'gunner', crew: 'crew' };
const LAMPS = ['pwr', 'wpn', 'thr', 'shld', 'cool', 'qdrv', 'radr', 'prox', 'hit', 'misl'];
const SETTINGS = {
  coupled: 'ifcs_coupled', esp: 'ifcs_esp', gravityComp: 'ifcs_gravity_compensation', gSafe: 'ifcs_g_safe', cruise: 'ifcs_cruise_mode', limiter: 'ifcs_speed_limiter',
  proximity: 'ifcs_proximity_assist', proximityLanding: 'ifcs_proximity_assist_landing', stability: 'ifcs_stability', core: 'ifcs_core', wind: 'ifcs_wind_compensation', command: 'ifcs_command_behaviour',
};
const FLAGS = {
  spacebrakeBoost: 'ifcs_spacebreak_enables_boost', hudScm: 'advanced_hud_enabled_scm', hudNav: 'advanced_hud_enabled_nav', hudLabels: 'advanced_hud_labels',
  coursePrediction: 'course_prediction', boostDisablesGSafe: 'ifcs_g_safe_disabled_by_boost',
};
const AIM = { fallbackConvergence: 'fallback_convergence_distance', magnified: 'magnified_ui', precisionLines: 'precision_lines', stagger: 'staggered_fire', lagPips: 'use_lag_pips', singlePip: 'use_single_pips', fadingPips: 'use_fading_pips', gimbalsLocked: 'gimbals_locked' };
const POWER = { plant: 'powerplants', engines: 'engines', weapons: 'weapons', coolers: 'coolers', lifeSupport: 'life_support', gravity: 'gravity_generators', sensors: 'sensors', shields: 'shield_generators', emitters: 'shield_emitters' };
const pickAll = (from, map, how) => Object.fromEntries(Object.entries(map).map(([k, v]) => [k, how(from?.[v])]));

/** Gun names can arrive as KLWE_LaserRepeater_S2_1003628226818 (#15). */
export function gunName(raw) {
  const t = text(raw);
  if (!t || !/^[A-Za-z0-9]+(_[A-Za-z0-9]+)+$/.test(t)) return t;
  const parts = t.split('_').filter((p) => !/^\d{5,}$/.test(p));
  if (parts.length > 1 && /^[A-Z]{3,4}$/.test(parts[0])) parts.shift(); // the maker's code
  return parts.map((p) => p.replace(/([a-z])([A-Z])/g, '$1 $2')).join(' ');
}
/** Objectives can hold a blank the game never filled in (#29). */
export const objectiveText = (raw) => text(text(raw)?.replace(/\s*%l?[a-z]\b(\s*\/\s*\d+)?/g, '').replace(/[:\s]+$/, ''));

/** What a seat name says about its vehicle. One form is known: RSI_URSA_ROVER_SCITEM_SEAT_PILOT_<id> (#21). */
export function fromSeat(raw) {
  const key = text(raw)?.replace(/_\d+$/, '') ?? null;
  const className = /^([A-Za-z]{3,5}_[A-Za-z0-9_]+?)_(?:SCITEM_)?SEAT(?:_|$)/i.exec(key ?? '')?.[1] ?? null;
  const name = className?.split('_').slice(1).filter(Boolean).map((p) => p[0].toUpperCase() + p.slice(1).toLowerCase()).join(' ') ?? null;
  return { key, className, name };
}

function readVehicle(v) {
  if (!v) return null;
  const i = v.flight?.instruments; const st = v.flight?.state; const q = v.quantum_travel;
  const power = v.power ? pickAll(v.power, POWER, bool) : null;
  if (power?.plant === false) power.weapons = false; // stays true after the ship is shut off (#16)
  const deploy = (x) => word(x, 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_');
  let hydrogen = portion(i?.hydrogen_fuel);
  if (hydrogen === 0 && !power?.engines) hydrogen = null; // reads 0 until the engines run (#25), so without power data it says nothing
  return {
    name: text(v.name), className: text(v.class_name), maker: text(v.manufacturer), type: word(v.type, 'VEHICLE_TYPE_'),
    lights: bool(v.lights_enabled), doors: word(v.doors?.open_state, 'DOOR_OPEN_STATE_'), locks: word(v.doors?.lock_state, 'DOOR_LOCK_STATE_'),
    lamps: v.annunciators ? Object.fromEntries(LAMPS.map((k) => [k, word(v.annunciators[k], 'ANNUNCIATOR_STATE_')])) : null,
    landed: bool(st?.is_landed), gear: deploy(st?.gear), vtol: deploy(st?.vtol), transform: deploy(st?.transformation),
    settings: v.flight?.settings ? { ...pickAll(v.flight.settings, SETTINGS, fitted), ...pickAll(v.flight.settings, FLAGS, bool) } : null,
    speed: finite(i?.speed), climb: finite(i?.vertical_speed_indicator), heading: degrees(i?.heading), altitude: height(i?.altitude), groundHeight: i?.altitude == null ? null : height(i.radar_altitude),
    airDensity: finite(i?.atmospheric_density), g: finite(i?.g_meter?.current), gPeak: finite(i?.g_meter?.max),
    hydrogen, quantumFuel: portion(i?.quantum_fuel),
    boost: i?.boost ? { engaged: bool(i.boost.engaged), output: portion(i.boost.output), reserves: portion(i.boost.reserves), critical: bool(i.boost.critical) } : null,
    power, shields: v.shields ? { level: portion(v.shields.level), faces: (v.shields.faces ?? []).map(portion) } : null, hull: portion(v.health),
    master: v.master_mode ? { mode: word(v.master_mode.mode, 'VEHICLE_MASTER_MODE_'), ready: v.master_mode.spooled !== false } : null,
    jump: q ? { state: word(q.state, 'QUANTUM_TRAVEL_STATE_'), spool: portion(q.spool_ratio), calibration: portion(q.calibration_ratio), destination: text(q.destination?.display_name), eta: finite(q.eta_seconds), distance: finite(q.remaining_distance_m) } : null,
  };
}
function readWeapons(w) {
  if (!w) return null;
  const pods = (type) => { const all = (w.countermeasures ?? []).filter((c) => word(c.type, 'COUNTERMEASURE_TYPE_') === type); return all.length ? all.reduce((n, c) => n + (finite(c.amount) ?? 0), 0) : null; };
  return {
    aim: pickAll(w.settings, AIM, bool), group: (finite(w.preset_index) ?? 0) + 1, groupName: text(w.preset_name),
    guns: (w.weapons ?? []).map((g) => ({ name: gunName(g.name) ?? 'Gun', powered: Boolean(g.is_powered), ready: Boolean(g.is_powered && g.ready_to_fire), inGroup: Boolean(g.contained_in_preset) })),
    decoys: pods('decoy'), noise: pods('noise'),
  };
}
function readMe(a) {
  if (!a) return null;
  const l = a.location; const places = (l?.hierarchy ?? []).map((p) => ({ id: p.id, name: p.display_name })).filter((p) => text(p.name));
  const on = { on_foot: 'foot', eva: 'eva', seated: 'seat' }[word(a.locomotion, 'ACTOR_LOCOMOTION_STATE_')] ?? null;
  return {
    name: text(a.player_name), balance: a.uec_balance > 0 ? a.uec_balance : null, crime: finite(a.crime_stat), on,
    role: ROLES[word(a.crew_role, 'ACTOR_CREW_ROLE_')] ?? null, seat: text(a.seat_name), mode: word(a.operator_mode, 'ACTOR_OPERATOR_MODE_'),
    place: places.at(-1)?.name ?? null, places, law: text(l?.jurisdiction?.display_name), armistice: bool(l?.armistice_zone),
  };
}
const readVitals = (v) => (v ? {
  health: share(v.health), oxygen: share(v.oxygen), hunger: share(v.hunger), thirst: share(v.thirst), bodyTemperature: finite(v.body_temperature?.current) || null,
  heartRate: finite(v.heart_rate), gravity: finite(v.gravity), pressure: finite(v.pressure), intoxication: finite(v.intoxication_level),
} : null);
const readContract = (c) => ({
  id: text(c.contract_id), title: text(c.title), giver: text(c.giver_name), objective: objectiveText(c.current_objective?.text),
  done: c.objectives_completed ?? 0, total: c.objectives_total ?? 0, endsAt: finite(c.ends_at_unix_ms),
});
/** Only the logbook uses these. They cannot be listed, so they are never sent to a page or a device. */
const onlyHere = (o, more) => Object.defineProperties(o, Object.fromEntries(Object.entries(more).map(([k, value]) => [k, { value }])));
const readDebug = (d) => (d ? onlyHere({
  fps: finite(d.fps), gpuMs: finite(d.gpu_ms), serverFps: finite(d.server?.fps), ping: finite(d.network?.ping_ms), loss: finite(d.network?.packet_loss_percent),
  vramUsed: finite(d.vram?.used_mb), vramBudget: finite(d.vram?.budget_mb), shard: text(d.shard_name),
}, { shardId: text(d.shard_id), universe: finite(d.universe_time_unix_ms) || null }) : null);

/** What the player is controlling. The game sends no vehicle data for ground vehicles (#21), so those are told by the seat. */
function readCraft(vehicle, me) {
  if (vehicle) return { kind: KINDS[vehicle.type] ?? 'ship', className: vehicle.className, name: vehicle.name, maker: vehicle.maker, seatKey: null, from: 'game' };
  if (me?.on !== 'seat' || me.role !== 'pilot') return null;
  const s = fromSeat(me.seat);
  return { kind: 'ground', className: s.className, name: s.name, maker: null, seatKey: s.key, from: 'seat' };
}

/** Returns read(frame). Keep one per connection: the game sends contract details once, and they are remembered here. */
export function createReader() {
  let contract = null;
  return (f) => {
    const a = f?.actor?.state; const c = a?.tracked_contract;
    if (!c?.revision) contract = null; else if (c.details) contract = readContract(c.details);
    const vehicle = readVehicle(f?.vehicle?.state); const me = readMe(a);
    const state = { front_end: 'menu', loading: 'loading', in_game: 'playing' }[word(f?.game?.state, 'GAME_STATE_')] ?? null;
    const e = f?.actor?.environment;
    return {
      seq: f?.header?.sequence ?? null, time: finite(f?.header?.game_time_unix_ms) || null, state, playing: state === 'playing', menuOpen: Boolean(f?.game?.menu_open), gameMode: text(f?.game?.game_mode),
      me, craft: readCraft(vehicle, me), vehicle, weapons: readWeapons(f?.weapons), vitals: readVitals(f?.actor?.vitals),
      outside: e ? { temperature: finite(e.external_temperature), radiation: finite(e.ambient_radiation_rate), breathable: bool(e.breathable_atmosphere) } : null,
      nightVision: bool(f?.turret?.light_amplification) ?? bool(f?.vehicle?.state?.flight?.settings?.flight_light_amplification),
      contract, events: (f?.events?.events ?? []).map((x) => word(x.type, 'GAME_EVENT_TYPE_ACTOR_')).filter(Boolean), debug: readDebug(f?.game?.debug),
    };
  };
}
/** The reading without what only the wallet shows. Sent to paired devices on every other view. */
export const withoutWallet = (r) => (r?.me ? { ...r, me: { ...r.me, name: null, balance: null } } : r);

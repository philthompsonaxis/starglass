// A stand-in for the game: same service, same schema, made-up data. Used by --demo and the tests.
import grpc from '@grpc/grpc-js';
import { loadService } from './telemetry.js';
import { PAGES } from '../public/pages.js';
import { THEMES } from '../public/themes.js';
import { DECK_CONTROLS } from '../public/mfd.js';

export const DEMO_PASSPHRASE = 'demo';
const LOOP_S = 180;

// Every action the touch pages use, under the names the game gives them, plus a holdable one.
const ACTIONS = [...new Set([...Object.values(PAGES).flatMap((p) => p.keys), ...DECK_CONTROLS].map((k) => k.action))]
  .map((action_name) => ({ action_name, category: action_name.split('_').slice(0, 2).join('_'), holdable: ['v_invoke_ping', 'v_scanning_trigger_scan'].includes(action_name) }));
const MODES = { v_set_flight_mode: 'FLIGHT', v_set_guns_mode: 'COMBAT', v_set_mining_mode: 'MINING', v_set_salvage_mode: 'SALVAGE', v_set_scan_mode: 'SCANNING', v_set_quantum_mode: 'QUANTUM_NAVIGATION', v_set_refuel_mode: 'REFUEL' };
// The demo boards a ship from the next maker on each loop.
/** A real model where there is an outline for it, so the demo shows it. */
const MODEL = { ORIG: '300i', RSI: 'Aurora_MR', DRAK: 'Cutlass_Black', MISC: 'Prospector', ARGO: 'MOLE', CNOU: 'Mustang_Alpha', XNAA: 'Khartu_Al', XIAN: 'Nox', MRAI: 'Fury', KRIG: 'P52_Merlin' };
const MAKERS = Object.values(THEMES).flatMap((t) => t.makers.slice(0, 1));

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ramp = (t, a, b) => clamp((t - a) / (b - a));
const loc = (name) => ({ id: name, display_name: name });

/** Situations that are hard to come by in the demo flight. Each changes one finished frame. Start with --demo=ground. */
export const SCENARIOS = {
  // Everything the screens react to together (public/living.js), again and again: see livingFrame().
  living: (f) => livingFrame(flyingFrame(f), (Date.now() / 1000) % 60),
  // As the game does today: no vehicle data at all, but a pilot seat and guns.
  ground: (f) => seated(f, 'RSI_URSA_ROVER_SCITEM_SEAT_PILOT_1003628226818'),
  'unknown-seat': (f) => seated(f, 'Seat_Driver_42'),
  // As it may do after a patch.
  'ground-data': (f) => craft(f, 'VEHICLE_TYPE_GROUND', 'TMBL_Cyclone', 'Cyclone'),
  hover: (f) => craft(f, 'VEHICLE_TYPE_GRAVLEV', 'DRAK_Dragonfly', 'Dragonfly'),
  passenger: (f) => { seated(f, 'RSI_URSA_ROVER_SCITEM_SEAT_PASSENGER_7'); f.weapons = null; f.actor.state.crew_role = 'ACTOR_CREW_ROLE_CREW'; return f; },
  // Several pods, and the names, blanks and heights the game is known to get wrong.
  faults: (f) => {
    f = craft(f, 'VEHICLE_TYPE_SPACESHIP', 'MISC_Starlancer_MAX', 'Starlancer MAX');
    f.weapons.countermeasures = ['DECOY', 'DECOY', 'NOISE', 'NOISE'].map((t, i) => ({ type: `COUNTERMEASURE_TYPE_${t}`, amount: 10 + i }));
    f.weapons.weapons.forEach((w, i) => { w.name = `KLWE_LaserRepeater_S2_100362822681${i}`; });
    const v = f.vehicle.state; v.power = { ...v.power, powerplants: false, engines: false, weapons: true }; v.flight.instruments.hydrogen_fuel = 0; v.flight.instruments.radar_altitude = 3.4028235e38;
    return f;
  },
};
function seated(f, seat) {
  f = flyingFrame(f); f.vehicle = null;
  Object.assign(f.actor.state, { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'ACTOR_CREW_ROLE_PILOT', seat_name: seat });
  return f;
}
function craft(f, type, class_name, name) { f = flyingFrame(f); Object.assign(f.vehicle.state, { type, class_name, name }); return f; }
/** One minute of a ship's life: power off 0-4, spooling 10-16, a jump 16-24, hits 28-38, a missile 34-42, low hull until 52, power off again from 56. */
export function livingFrame(f, p) {
  const v = f.vehicle.state; const i = v.flight.instruments; const on = p >= 4 && p < 56; const jump = p >= 16 && p < 24; const spool = p >= 10 && p < 16;
  const hits = Math.floor(clamp((p - 28) / 10) * 8); // eight separate hits, first on the left shield, then on the hull
  Object.assign(v, { class_name: 'AEGS_Gladius', name: 'Demo Courier', health: p < 52 ? 1 - Math.max(0, hits - 3) * 0.12 : 1 });
  Object.assign(v.power, { powerplants: on, engines: on, weapons: on, shield_generators: on, shield_emitters: on });
  v.annunciators = Object.fromEntries(Object.keys(v.annunciators).map((k) => [k, `ANNUNCIATOR_STATE_${k === 'misl' && p >= 34 && p < 42 ? 'MAJOR_FLASHING' : 'NOMINAL'}`]));
  const left = p < 52 ? Math.max(0, 1 - hits * 0.25) : 1; const faces = [1, 1, left, 1].map((x) => (on ? x : 0)); v.shields = { level: faces.reduce((a, b) => a + b, 0) / 4, faces };
  v.quantum_travel = { state: `QUANTUM_TRAVEL_STATE_${jump ? 'TRAVELING' : spool ? 'ALIGNING' : 'IDLE'}`, spool_ratio: jump ? 1 : ramp(p, 10, 15) * spool, calibration_ratio: jump ? 1 : ramp(p, 12, 16) * spool, destination: loc('Relay Station') };
  Object.assign(i, { speed: !on ? 0 : jump ? 9e7 : 180, vertical_speed_indicator: 0 }); i.g_meter.current = p >= 44 && p < 47 ? 7 : 1; i.boost = { engaged: p >= 44 && p < 47, output: 1, reserves: 0.7, critical: false };
  v.flight.state.is_landed = false;
  return f;
}
/** The demo walks part of the time; these scenarios are always in a seat. */
const flyingFrame = (f) => (f.vehicle ? f : { ...demoFrame(30, f.sw, f.header.sequence), header: f.header, events: f.events });

/** Builds the frame for second `t` of the demo flight. */
export function demoFrame(t, sw, seq, events = []) {
  const p = t % LOOP_S;
  const loops = Math.floor(t / LOOP_S);
  // 0-15 on foot, 15-50 climb out, 50-90 quantum, 90-150 fight, 150-180 approach
  const flying = p >= 15;
  const qt = p >= 62 && p < 90;
  const align = p >= 50 && p < 62;
  const fight = p >= 90 && p < 150;
  const wob = Math.sin(t * 0.9);

  let speed = 0;
  if (p >= 20) speed = 220 * ramp(p, 20, 45);
  if (align) speed = 60;
  if (qt) speed = 60 + 9e7 * Math.sin(Math.PI * ramp(p, 62, 90));
  if (fight) speed = 200 + 70 * Math.sin(t * 0.5);
  if (p >= 150) speed = 200 * (1 - ramp(p, 150, 176));
  const hover = !align && !qt && p >= 20 && ['MINING', 'SALVAGE'].includes(sw.mode); // hold still to work
  if (hover) speed = Math.max(0, 0.4 + 0.9 * Math.sin(t * 0.35));
  const hit = fight ? ramp(p, 95, 125) - ramp(p, 128, 148) * 0.8 : 0;
  const faces = [0.85, 0.35, 0.6, 0.45].map((k) => clamp(1 - hit * k * 1.1)).map((v) => (sw.shields ? v : 0));
  const planet = p < 50 || p >= 150;
  const alt = p < 50 ? 40 + 9000 * ramp(p, 20, 50) ** 2 : 9000 * (1 - ramp(p, 150, 176));
  const tri = (k) => ({ enabled: true, active: sw[k] });
  const here = p < 50 ? ['Demo System', 'Planet One', 'North Spaceport'] : p < 90 ? ['Demo System'] : ['Demo System', 'Planet Two', 'Relay Station'];

  return {
    header: { sequence: seq, game_time_unix_ms: Date.now() },
    game: {
      state: 'GAME_STATE_IN_GAME', menu_open: false, game_mode: 'SC_Default',
      debug: {
        fps: 84 + 6 * wob, frame_time_ms: 11.9, main_thread_ms: 9.1, render_thread_ms: 7.4, gpu_ms: 10.8,
        vram: { used_mb: 9120, budget_mb: 15300 },
        network: { ping_ms: 41 + 5 * wob, packet_loss_percent: 0, bits_per_second_in: 410000, bits_per_second_out: 90000 },
        server: { fps: 27 + wob, min_frame_time_ms: 31, max_frame_time_ms: 52, hitch_count: 0 },
        universe_time_unix_ms: Date.now(), shard_name: 'demo-shard',
      },
    },
    vehicle: flying ? { state: {
      name: 'Demo Courier', class_name: ((m) => `${m}_${MODEL[m] ?? 'Demo'}`)(MAKERS[loops % MAKERS.length]), manufacturer: 'Example Shipworks', type: 'VEHICLE_TYPE_SPACESHIP',
      lights_enabled: sw.lights,
      doors: { open_state: sw.doors ? 'DOOR_OPEN_STATE_OPENED' : 'DOOR_OPEN_STATE_CLOSED', lock_state: sw.locks ? 'DOOR_LOCK_STATE_LOCKED' : 'DOOR_LOCK_STATE_UNLOCKED' },
      annunciators: Object.fromEntries(['pwr', 'wpn', 'thr', 'shld', 'cool', 'qdrv', 'radr', 'prox', 'hit', 'misl'].map((k) => [k,
        `ANNUNCIATOR_STATE_${k === 'misl' && p > 112 && p < 118 ? 'MAJOR_FLASHING' : k === 'shld' && hit > 0.8 ? 'MINOR_ON' : 'NOMINAL'}`])),
      flight: {
        state: { is_landed: p < 20 || p > 176, gear: `VEHICLE_COMPONENT_DEPLOYMENT_STATE_${sw.gear ? 'DEPLOYED' : 'RETRACTED'}`, vtol: `VEHICLE_COMPONENT_DEPLOYMENT_STATE_${sw.vtol ? 'DEPLOYED' : 'RETRACTED'}` },
        settings: { ifcs_core: tri('core'), ifcs_coupled: tri('coupled'), ifcs_g_safe: tri('gsafe'), ifcs_esp: tri('esp'), ifcs_gravity_compensation: tri('gravcomp'), ifcs_proximity_assist: tri('prox'), ifcs_speed_limiter: tri('limiter'), ifcs_cruise_mode: tri('cruise'), ifcs_stability: tri('stability'), ifcs_g_safe_disabled_by_boost: true, ifcs_spacebreak_enables_boost: false, advanced_hud_enabled_scm: true, advanced_hud_enabled_nav: true, advanced_hud_labels: false, course_prediction: false, flight_light_amplification: sw.night },
        instruments: {
          speed, hydrogen_fuel: clamp(0.92 - p / 230), quantum_fuel: clamp(0.8 - 0.35 * ramp(p, 62, 90)),
          g_meter: { current: fight ? 3 + 2.6 * Math.sin(t * 1.3) : 1 + 0.2 * wob, max: 5.8 },
          boost: { engaged: fight && wob > 0.6, output: fight ? clamp(wob) : 0, reserves: fight ? 0.6 + 0.3 * wob : 1, critical: false },
          ...(planet ? { altitude: alt } : {}), radar_altitude: hover && planet ? 38 + wob : planet ? alt - 38 : 0,
          vertical_speed_indicator: hover ? 0.3 * wob : p > 20 && p < 50 ? 120 : p >= 150 && p < 176 ? -140 : 0, atmospheric_density: planet ? clamp(1.2 - alt / 9000) : 0,
          heading: (t * 6) % 360,
        },
      },
      power: { powerplants: sw.plant !== false, engines: sw.engines, weapons: sw.weapons, coolers: true, life_support: true, gravity_generators: true, sensors: true, shield_generators: sw.shields, shield_emitters: sw.shields },
      shields: { level: faces.reduce((a, b) => a + b, 0) / 4, faces },
      health: 1 - 0.18 * ramp(p, 118, 124),
      master_mode: { mode: qt || align ? 'VEHICLE_MASTER_MODE_NAVIGATION' : 'VEHICLE_MASTER_MODE_SCM', spooled: !(p > 50 && p < 53) },
      quantum_travel: {
        state: `QUANTUM_TRAVEL_STATE_${qt ? 'TRAVELING' : align ? 'ALIGNING' : p >= 90 && p < 100 ? 'COOLDOWN' : 'IDLE'}`,
        spool_ratio: qt ? 1 : align ? ramp(p, 50, 57) : 0, calibration_ratio: qt ? 1 : align ? ramp(p, 53, 61) : 0,
        ...(align || qt ? { destination: loc('Relay Station') } : {}),
        ...(qt ? { eta_seconds: 90 - p, remaining_distance_m: (90 - p) * 1.4e9 } : {}),
      },
    } } : null,
    weapons: flying ? {
      settings: { gimbals_locked: sw.gimbal, staggered_fire: sw.stagger, precision_lines: sw.lines, use_lag_pips: sw.lag, use_fading_pips: sw.fade, use_single_pips: sw.single, magnified_ui: sw.zoom, fallback_convergence_distance: true }, preset_index: 0, preset_name: 'All Weapons',
      weapons: ['Demo Repeater', 'Demo Repeater', 'Demo Cannon'].map((name, i) => ({ name, is_powered: sw.weapons, ready_to_fire: sw.weapons && !(i === 2 && fight && wob > 0), contained_in_preset: true })),
      countermeasures: [{ type: 'COUNTERMEASURE_TYPE_DECOY', amount: p > 113 ? 18 : 24 }, { type: 'COUNTERMEASURE_TYPE_NOISE', amount: 4 }],
    } : null,
    events: events.length ? { events: events.map((type) => ({ type })) } : null,
    actor: {
      vitals: {
        health: { current: 100, max: 100 }, oxygen: { current: 98, max: 100 }, hunger: { current: 71 - (t / 60) % 50, max: 100 }, thirst: { current: 58 - (t / 40) % 50, max: 100 },
        body_temperature: { current: 36.8, max: 45 }, heart_rate: fight ? 118 + 9 * wob : 74 + 3 * wob, gravity: planet ? 0.98 : 1, pressure: 1, intoxication_level: 0,
      },
      state: {
        locomotion: flying ? 'ACTOR_LOCOMOTION_STATE_SEATED' : 'ACTOR_LOCOMOTION_STATE_ON_FOOT',
        crew_role: flying ? 'ACTOR_CREW_ROLE_PILOT' : 'ACTOR_CREW_ROLE_UNSPECIFIED',
        ...(flying ? { operator_mode: `ACTOR_OPERATOR_MODE_${sw.mode ?? 'FLIGHT'}` } : {}), uec_balance: 1284500 + loops * 42500 + (p > 150 ? 42500 : 0),
        location: { hierarchy: here.map(loc), ...(p < 90 || p > 150 ? { jurisdiction: loc('Demo Authority') } : {}), armistice_zone: p < 25 },
        tracked_contract: { revision: loops * 2 + (p > 150 ? 2 : 1) }, crime_stat: 0, player_name: 'DemoPilot',
      },
      environment: { external_temperature: 14, ambient_radiation_rate: 0, breathable_atmosphere: p < 50 },
    },
  };
}

const contractDetails = (done) => ({
  contract_id: 'demo', title: 'Escort: Relay Station Resupply', giver_name: 'Example Logistics',
  current_objective: { text: done ? 'Land at Relay Station' : 'Defend the convoy (2/3 waves)' },
  objectives_completed: done ? 3 : 2, objectives_total: 4, ends_at_unix_ms: Date.now() + 42 * 60000,
});

export async function startMock({ passphrase = DEMO_PASSPHRASE, port = 0, start = 0, scenario = null } = {}) {
  const sw = { core: true, coupled: true, gsafe: true, esp: true, gravcomp: true, prox: true, limiter: false, gear: false, vtol: false, engines: true, weapons: true, shields: true, lights: true, doors: false, locks: true, gimbal: true, stagger: false, cruise: false, stability: true, night: false, lines: true, lag: false, fade: true, single: false, zoom: false, mode: 'FLIGHT' };
  const SWITCH = {
    v_ifcs_core_toggle: 'core',
    v_toggle_landing_system: 'gear', v_vtol_toggle: 'vtol', v_ifcs_vector_decoupling_toggle: 'coupled', v_ifcs_toggle_gforce_safety: 'gsafe', v_ifcs_toggle_esp: 'esp',
    v_ifcs_gravity_compensation_toggle: 'gravcomp', v_ifcs_proximity_assist_toggle: 'prox', v_ifcs_speed_limiter_toggle: 'limiter', v_power_toggle_thrusters: 'engines',
    v_power_toggle_weapons: 'weapons', v_power_toggle_shields: 'shields', v_lights: 'lights', v_toggle_all_doors: 'doors', v_toggle_all_doorlocks: 'locks', v_weapon_gimbals_state_toggle: 'gimbal', v_weapon_staggered_fire_toggle: 'stagger',
    v_ifcs_throttle_swap_mode: 'cruise', v_ifcs_stability_toggle: 'stability', v_light_amplification_toggle: 'night', v_weapon_pip_prec_line_toggle: 'lines', v_weapon_pip_toggle_lead_lag: 'lag', v_weapon_pip_fade_toggle: 'fade', v_weapon_pip_combination_type_toggle: 'single', v_weapon_ui_scale_toggle: 'zoom',
  };
  const mock = { quiet: false, scenario, actions: 'on' }; // actions: 'off' as with Game Telemetry Actions on No, or 'fail'; quiet: stay connected but send nothing, as a stalled game does
  const triggered = [];
  const lastTrigger = new Map();
  const heldUntil = new Map();
  const t0 = Date.now() - start * 1000;
  let seq = 0;

  const ok = (call) => call.metadata.get('authorization')[0] === `Bearer ${passphrase}`;
  const denied = { code: grpc.status.UNAUTHENTICATED, details: 'bad passphrase' };

  const server = new grpc.Server();
  server.addService(loadService().service, {
    TelemetryStream(call) {
      if (!ok(call)) return call.emit('error', denied);
      let revision = -1;
      let lastLoop = -1;
      const timer = setInterval(() => {
        if (mock.quiet) return;
        const t = (Date.now() - t0) / 1000;
        const loop = Math.floor(t / LOOP_S);
        const events = loop !== lastLoop ? ['GAME_EVENT_TYPE_ACTOR_SPAWN'] : [];
        lastLoop = loop;
        let frame = demoFrame(t, sw, ++seq, events);
        const change = typeof mock.scenario === 'function' ? mock.scenario : SCENARIOS[mock.scenario]; // a function of a test's own: (frame) => frame
        if (change) frame = change(Object.assign(frame, { sw }));
        const c = frame.actor.state.tracked_contract;
        if (c.revision !== revision) c.details = contractDetails(c.revision % 2 === 0);
        revision = c.revision;
        call.write(frame);
      }, 50);
      const stop = () => clearInterval(timer);
      call.on('cancelled', stop);
      call.on('close', stop);
      call.on('error', stop);
    },
    ListTriggerableActions: (call, cb) => (!ok(call) ? cb(denied) : mock.actions === 'fail' ? cb({ code: grpc.status.INTERNAL, details: 'loading' }) : cb(null, { actions: mock.actions === 'off' ? [] : ACTIONS })),
    TriggerGameAction(call, cb) {
      if (!ok(call)) return cb(denied);
      const { action_name: name, hold_ms = 0 } = call.request;
      const reply = (s) => cb(null, { status: `TRIGGER_GAME_ACTION_STATUS_${s}`, message: '' });
      if (!ACTIONS.some((a) => a.action_name === name)) return reply('UNKNOWN_ACTION');
      if (Date.now() - (lastTrigger.get(name) ?? 0) < 200) return reply('RATE_LIMITED');
      if (Date.now() < (heldUntil.get(name) ?? 0)) return reply('RATE_LIMITED');
      lastTrigger.set(name, Date.now()); heldUntil.set(name, Date.now() + hold_ms);
      triggered.push({ name, hold_ms });
      const all = { v_flightready: true, v_power_set_on: true, v_power_set_off: false }[name];
      if (all !== undefined) setTimeout(() => Object.assign(sw, { plant: all, engines: all, weapons: all, shields: all }), 600); // power takes a moment
      if (SWITCH[name]) sw[SWITCH[name]] = !sw[SWITCH[name]];
      if (MODES[name]) sw.mode = MODES[name];
      reply('OK');
    },
  });
  const bound = await new Promise((resolve, reject) =>
    server.bindAsync(`127.0.0.1:${port}`, grpc.ServerCredentials.createInsecure(), (e, p) => (e ? reject(e) : resolve(p))));
  return Object.assign(mock, { port: bound, triggered, stop: () => server.forceShutdown() });
}

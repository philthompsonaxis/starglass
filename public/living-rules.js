// What the screens react to: from readings to effects. No page code and no clock of its own here, so that it can be tested, and
// nothing here can send anything to the game. living.js draws what this says.
//
// Every screen reads the same readings and so comes to the same answer. An effect that starts needs a change that was seen:
// a screen that joins halfway, or after a gap, takes what it finds as how things are and shows no start of it.
import { LIMITS, HARD_G } from './limits.js';

export const STRENGTHS = { off: 'Off', calm: 'Calm', full: 'Full' };
/** The kinds of effect, each with a switch of its own: name, and what happens. The ids are saved. */
export const KINDS = {
  power: ['Power on and off', 'Screens start one after another, and go dim when the ship is off'],
  jump: ['Quantum travel', 'Spooling builds up, then streaks until you arrive'],
  missile: ['Missile warning', 'Red light around every screen'],
  hit: ['Damage', 'A jolt when you are hit, light from the side where a shield drops, and faults while the hull is weak'],
  flight: ['Boost, G-force and landing', 'Light behind the instruments, darker edges, and a bump on touchdown'],
  heat: ['Heat', 'A warm glow for a cooling warning or a fast descent into an atmosphere'],
  scan: ['Scanning', 'One sweep of light when scanning mode starts'],
  down: ['Downed or dead', 'The screens fade for a few seconds'],
};
export const DEFAULTS = { strength: 'full', effects: Object.fromEntries(Object.keys(KINDS).map((k) => [k, true])) };
/** Makes settings out of anything. What is missing or wrong becomes the default. */
export function cleanLiving(raw) {
  const strength = typeof raw?.strength === 'string' && Object.hasOwn(STRENGTHS, raw.strength) ? raw.strength : DEFAULTS.strength;
  return { strength, effects: Object.fromEntries(Object.keys(KINDS).map((k) => [k, raw?.effects?.[k] !== false])) };
}

/** Nothing going on. standby: the ship is off. charge: spooling, 0 to 1. worn: 1 or 2 for a weak hull. pull: hard G, 0 to 1. */
export const QUIET = Object.freeze({ standby: false, charge: 0, travel: false, missile: false, worn: 0, boost: false, pull: 0, heat: 0 });
/** What belongs to which switch. */
const PART = { standby: 'power', charge: 'jump', travel: 'jump', missile: 'missile', worn: 'hit', boost: 'flight', pull: 'flight', heat: 'heat' };
const EVENT = { start: 'power', stop: 'power', jump: 'jump', arrive: 'jump', hit: 'hit', land: 'flight', scan: 'scan', down: 'down', up: 'down' };
/** Leaves out the kinds that are switched off. */
export function allowed({ look, events }, settings) {
  if (!settings || settings.strength === 'off') return { look: QUIET, events: [] };
  return { look: Object.fromEntries(Object.entries(look).map(([k, v]) => [k, settings.effects[PART[k]] ? v : QUIET[k]])), events: events.filter((e) => settings.effects[EVENT[e.kind]]) };
}

const GAP_MS = 2500; // after this long without a reading, start afresh
const UNSENT_MS = 1500; // a value that is left out for a moment is still true, but not for longer
export const HIT_GAP_MS = 700; // at most one hit in this time, however heavy the fire: nothing may flash more than 3 times a second
const TRAIL_MS = 300; // a drop has to happen within this time; a slow drain is not a hit
const HULL_DROP = 0.008; const SHIELD_DROP = 0.03;
const lit = (lamp) => (lamp == null ? null : /^(minor|major)_/.test(lamp));
const share = (v, from, to) => Math.min(1, Math.max(0, (v - from) / (to - from)));
/** In steps, so that a value that trembles changes nothing. */
const steps = (v, n = 5) => Math.round(v * n) / n;

/** true or false, once it has been so for onMs or offMs. The first one counts at once. */
function settled(onMs, offMs) {
  let now = null; let since = 0; let next = null; let seen = 0;
  return (v, t) => {
    if (v == null) { if (now != null && t - seen > UNSENT_MS) now = next = null; return now; }
    seen = t;
    if (now == null) { now = next = v; return now; }
    if (v !== next) { next = v; since = t; }
    if (next !== now && t - since >= (next ? onMs : offMs)) now = next;
    return now;
  };
}
/** Is the ship switched on? Null when the game does not say. */
function powered({ power: p }) {
  if (!p) return null;
  if (p.plant != null) return p.plant;
  const known = [p.engines, p.weapons, p.shields].filter((x) => x != null);
  return known.length ? known.some(Boolean) : null;
}
const SIDES = { 4: ['front', 'back', 'left', 'right'], 2: ['front', 'back'] };

/** What is remembered of one ship while the player is in it. */
const fresh = (key) => ({
  key, on: null, state: null, mode: null, landed: null, worn: 0, spool: 0, rise: -1e9, trail: [], shieldsAt: -1e9, hitAt: -1e9, owed: null, lamp: null, lampAt: null, sinks: [], landAt: -1e9,
  power: settled(350, 350), travel: settled(0, 250), missile: settled(0, 800), boost: settled(60, 300), hot: settled(400, 1000), entry: settled(500, 1200), ground: settled(200, 400), scan: settled(300, 300),
});

/**
 * read(reading, ms) returns { look, events }: how things are now (see QUIET), and what has just happened: { kind, power, side, hull }.
 * power is 0 to 1. ms only has to count up. A null reading ends everything at once.
 */
export function createRules() {
  let ship = null; let last = -1e9; let downAt = -1e9;
  function read(f, t) {
    if (t - last > GAP_MS || t < last) ship = null;
    last = t;
    const events = [];
    if (!f?.playing) { ship = null; return { look: QUIET, events }; }
    if (f.events?.some((e) => e === 'dead' || e === 'downed') && t - downAt > 8000) { downAt = t; events.push({ kind: 'down', power: 1 }); }
    if (f.events?.some((e) => e === 'respawn' || e === 'spawn')) events.push({ kind: 'up', power: 1 });
    const v = f.vehicle;
    if (!v) { ship = null; return { look: QUIET, events }; }
    const key = `${v.className}|${v.name}`; if (ship?.key !== key) ship = fresh(key);
    const s = ship;

    const on = s.power(powered(v), t);
    if (s.on != null && on != null && on !== s.on) events.push({ kind: on ? 'start' : 'stop', power: 1 });
    s.on = on;

    const j = v.jump; const travel = s.travel(j?.state == null ? null : j.state === 'traveling', t);
    if (s.state != null && travel != null && travel !== s.state) events.push({ kind: travel ? 'jump' : 'arrive', power: 1 });
    s.state = travel;

    if (s.landed != null || v.landed != null) {
      if (v.climb != null) { s.sinks.push([t, v.landed ? 0 : -v.climb]); s.sinks = s.sinks.filter(([at]) => t - at < 1500); }
      const down = s.ground(v.landed, t);
      if (s.landed === false && down && t - s.landAt > 4000) { s.landAt = t; events.push({ kind: 'land', power: Math.max(0.25, share(Math.max(0, ...s.sinks.map(([, x]) => x)), 0, 12)) }); }
      s.landed = down;
    }

    const scan = s.scan(f.me?.mode == null ? null : f.me.mode === 'scanning', t);
    if (s.mode === false && scan) events.push({ kind: 'scan', power: 1 });
    s.mode = scan;

    const hit = struck(s, v, t); if (hit) events.push(hit);
    s.worn = v.hull == null ? 0 : v.hull < 0.25 || (s.worn === 2 && v.hull < 0.3) ? 2 : v.hull < LIMITS.hull.crit || (s.worn && v.hull < LIMITS.hull.crit + 0.05) ? 1 : 0;

    return { look: {
      standby: on === false, charge: travel ? 0 : charging(s, j, t), travel: Boolean(travel), missile: Boolean(s.missile(lit(v.lamps?.misl), t)), worn: s.worn,
      boost: Boolean(s.boost(v.boost?.engaged, t)), pull: v.g == null ? 0 : steps(share(Math.abs(v.g), HARD_G - 1, HARD_G + 4)), heat: warmth(s, v, t),
    }, events };
  }
  return { read };
}

/** Spooling, while it goes up. A drive that is ready can stay so for minutes, and then there is nothing to build up to. */
function charging(s, j, t) {
  const level = j?.state === 'aligning' ? (j.calibration == null ? j.spool ?? 0.5 : 0.6 * (j.spool ?? 0) + 0.4 * j.calibration) : j?.state === 'idle' && j.spool < 1 ? (j.spool ?? 0) * 0.6 : 0;
  if (level > s.spool + 0.001) s.rise = t; else if (level < s.spool - 0.02) s.rise = -1e9;
  s.spool = level;
  return t - s.rise > 5000 ? 0 : steps(level, 20);
}
/** A cooling warning, or air that burns: fast, going down, and still thin. */
function warmth(s, v, t) {
  const lamp = s.hot(lit(v.lamps?.cool), t);
  const burning = v.airDensity == null || v.speed == null ? null : v.airDensity > 0.01 && v.airDensity < 0.7 && v.speed > 300 && (v.climb ?? 0) < -20 && v.jump?.state !== 'traveling';
  return Math.max(s.entry(burning, t) ? 1 : 0, lamp ? 0.6 : 0);
}
/** A hit: a sudden drop of the hull or of a shield, or the hit lamp when no number says more. */
function struck(s, v, t) {
  const p = v.power; const shieldsOn = v.shields?.level != null && p?.shields !== false && p?.emitters !== false && p?.plant !== false;
  if (!shieldsOn) s.shieldsAt = t; // shields that are switched off, or just back, did not get hit
  const now = { t, hull: v.hull, level: shieldsOn && t - s.shieldsAt > 1000 ? v.shields.level : null, faces: v.shields?.faces ?? [] };
  let hull = 0; let shield = 0; let side = null; let most = SHIELD_DROP;
  for (const b of s.trail) {
    if (b.hull != null && now.hull != null) hull = Math.max(hull, b.hull - now.hull);
    if (b.level == null || now.level == null) continue;
    shield = Math.max(shield, b.level - now.level);
    if (b.faces.length === now.faces.length) now.faces.forEach((x, n) => { const d = (b.faces[n] ?? 0) - (x ?? 0); if (x != null && d > most) { most = d; shield = Math.max(shield, d); side = SIDES[now.faces.length]?.[n] ?? null; } });
  }
  s.trail = [...s.trail.filter((b) => t - b.t < TRAIL_MS), now];
  const lamp = lit(v.lamps?.hit); if (s.lamp === false && lamp) s.lampAt = t;
  if (lamp != null) s.lamp = lamp;
  let found = null;
  if (hull >= HULL_DROP) found = { power: Math.min(1, 0.35 + hull * 5), side, hull: true };
  else if (shield >= SHIELD_DROP) found = { power: Math.min(0.85, 0.25 + shield * 1.5), side, hull: false };
  if (found) { s.trail = [now]; s.lampAt = null; if (!s.owed || found.power > s.owed.power) s.owed = found; } // the same drop is not counted again
  else if (s.lampAt != null && t - s.lampAt > 150) { s.lampAt = null; if (t - s.hitAt > 1000) s.owed ??= { power: 0.3, side: null, hull: false }; } // the numbers had time to follow
  if (!s.owed || t - s.hitAt < HIT_GAP_MS) return null;
  const hit = { kind: 'hit', ...s.owed }; s.owed = null; s.hitAt = t;
  return hit;
}

/** What "Try it" plays: from which moment on, what is changed in QUIET, and what happens then. The last step ends it. */
export const SHOWS = {
  power: [[0, { standby: true }, { kind: 'stop' }], [2600, {}, { kind: 'start' }], [5600]],
  jump: [[0, { charge: 0.2 }], [700, { charge: 0.45 }], [1400, { charge: 0.7 }], [2100, { charge: 1 }], [2900, { travel: true }, { kind: 'jump' }], [7200, {}, { kind: 'arrive' }], [8800]],
  missile: [[0, { missile: true }], [4500, {}], [5200]],
  hit: [[0, {}, { kind: 'hit', power: 0.5, side: 'left' }], [1300, {}, { kind: 'hit', power: 0.7, side: 'front' }], [2600, { worn: 2 }, { kind: 'hit', power: 1, hull: true }], [3800, { worn: 2 }, { kind: 'fault' }], [5000]],
  flight: [[0, { boost: true }], [1800, { boost: true, pull: 0.8 }], [3600, {}], [4600, {}, { kind: 'land', power: 0.8 }], [5600]],
  heat: [[0, { heat: 0.6 }], [1500, { heat: 1 }], [4000, {}], [5000]],
  scan: [[0, {}, { kind: 'scan' }], [3000]],
  down: [[0, {}, { kind: 'down' }], [6500]],
};
export const showLasts = (kind) => SHOWS[kind].at(-1)[0];

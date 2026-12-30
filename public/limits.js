// The only place for warning limits. Alerts, gauges and readings all use these, so they always agree.
// Below `warn` a gauge turns yellow. Below `crit` it turns red, and that is also when an alert starts.
export const LIMITS = {
  shields: { warn: 0.5, crit: 0.25 }, hull: { warn: 0.75, crit: 0.5 },
  hydrogen: { warn: 0.5, crit: 0.2 }, quantumFuel: { warn: 0.5, crit: 0.2 }, boost: { warn: 0.4, crit: 0.15 },
  health: { warn: 0.7, crit: 0.4 }, oxygen: { warn: 0.7, crit: 0.4 }, hunger: { warn: 0.4, crit: 0.2 }, thirst: { warn: 0.4, crit: 0.2 },
};
export const BODY = { cold: 35, hot: 39 }; // Celsius
export const RADIATION = 0.7;
export let HARD_G = 5; // the player can move this one, so read it when it is needed and do not copy it
/** Countermeasures: this many or fewer is few. The game does not say how many a full load is. */
export const FEW = { decoys: 5, noise: 1 };
/** Only for alerts, no gauge shows them. gear: m/s with the gear out. fall and arrive: seconds that are left. contract: minutes that are left. */
export const SOON = { gear: 120, fall: 5, arrive: 10, contract: 5 };

// ---- limits the player moved on the "Alerts and voice" page
// A gauge follows its alert: what is called low out loud is also red on every screen. Yellow starts where it did, or a tenth above red.
const YELLOW = Object.fromEntries(Object.entries(LIMITS).map(([k, v]) => [k, v.warn]));
const share = (name, max = 90) => ({ unit: '%', min: 5, max, step: 5, get: () => Math.round(LIMITS[name].crit * 100), set(v) { LIMITS[name].crit = v / 100; LIMITS[name].warn = Math.min(1, Math.max(YELLOW[name], v / 100 + 0.1)); } });
const one = (from, key, unit, min, max, step = 1) => ({ unit, min, max, step, get: () => from[key], set(v) { from[key] = v; } });
/** The limits that can be moved, by the id of their alert. get and set use the unit the player sees. */
export const MOVABLE = {
  shields: share('shields'), hull: share('hull'), hydrogen: share('hydrogen'), quantum: share('quantumFuel'), health: share('health'), oxygen: share('oxygen'), hunger: share('hunger'), thirst: share('thirst'),
  'temperature-low': one(BODY, 'cold', '\u00b0C', 30, 36, 0.5), 'temperature-high': one(BODY, 'hot', '\u00b0C', 37.5, 42, 0.5),
  decoys: one(FEW, 'decoys', 'left', 1, 50), 'high-g': { unit: 'g', min: 2, max: 15, step: 0.5, get: () => HARD_G, set(v) { HARD_G = v; } },
  gear: one(SOON, 'gear', 'm/s', 30, 500, 10), falling: one(SOON, 'fall', 'seconds', 2, 15), arriving: one(SOON, 'arrive', 'seconds', 5, 60, 5), 'contract-time': one(SOON, 'contract', 'minutes', 1, 60),
};
const FIRST = Object.fromEntries(Object.entries(MOVABLE).map(([id, m]) => [id, m.get()]));
export const usualLimit = (id) => FIRST[id];
/** A limit as it may be, or null when it cannot be used. */
export function limitFor(id, v) { const m = Object.hasOwn(MOVABLE, id) ? MOVABLE[id] : null; return m && typeof v === 'number' && Number.isFinite(v) ? Math.min(m.max, Math.max(m.min, v)) : null; }
/** Puts the player's limits in use, { alert id: value }, and the usual ones back for the rest. True when anything changed. */
export function useLimits(mine = {}) {
  let changed = false;
  for (const [id, m] of Object.entries(MOVABLE)) { const v = limitFor(id, mine[id]) ?? FIRST[id]; if (m.get() !== v) { m.set(v); changed = true; } }
  return changed;
}

/** 'crit', 'warn' or '' for a level named in LIMITS. No value is not a warning. */
export const level = (name, v) => (v == null ? '' : v < LIMITS[name].crit ? 'crit' : v < LIMITS[name].warn ? 'warn' : '');
export const low = (name, v) => level(name, v) === 'crit';

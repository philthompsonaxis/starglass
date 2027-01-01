// The alerts: when each one starts, how it reads on a screen, and what is said. Display and speech only: an alert never triggers
// a game action. The limits are in limits.js, the player's choices in src/alerts.js, and the sound in voice.js.
import { attempt } from './guard.js';
import { LIMITS, BODY, RADIATION, HARD_G, FEW, SOON, MOVABLE, useLimits, limitFor, usualLimit } from './limits.js';

/** From most to least urgent. info: good to know, without an alarm colour. */
export const LEVELS = ['critical', 'serious', 'warning', 'info'];
export const GROUPS = ['Combat', 'Ship', 'Flight', 'Travel', 'You', 'Law and contracts', 'Other'];
export const AMOUNTS = ['essential', 'normal', 'everything'];

// `off` is a looser limit than `on`, so a value hovering at the limit does not start the alert again.
const below = (name, v) => (v == null ? null : { on: v < LIMITS[name].crit, off: v > LIMITS[name].crit + 0.05, value: v });
const flag = (v) => (v == null ? null : { on: v, off: !v });
const lit = (lamp) => /^(minor|major)_/.test(lamp ?? '');
/** A warning light at its worst, while the system it belongs to is meant to be running. */
const failing = (f, lamp, running) => (f.vehicle?.lamps?.[lamp] == null || !running ? null : flag(/^major_/.test(f.vehicle.lamps[lamp])));
/** Not when the game does not say: only a system that is known to be off is off. */
const powered = (v) => v?.power?.shields !== false && v?.power?.plant !== false;
const flying = (v) => v?.landed === false && v.jump?.state !== 'traveling';
const minutesLeft = (f) => (f.contract?.endsAt && f.time ? (f.contract.endsAt - f.time) / 60000 : null);

// Each has a fixed id, under which players keep recordings and settings: never rename one.
//   label  its name on the setup page and on the screens
//   say    what is spoken unless the player wrote something else; the most important word comes first
//   from   the smallest amount it belongs to: 0 essential, 1 normal, 2 everything
//   test   (reading, memory) => { on, off, value } or null when the reading does not say. Null never starts anything
//   unit   what kind of number `value` is (UNITS)
// and, where needed:
//   seen   it starts only after the opposite was seen: joining halfway is not news
//   event  something that happens; it leaves the screens by itself
//   hold   how long it must last before it starts, in ms; linger: how long it must be over before it ends, for lamps that flash
//   gap    it is not spoken again within this time, in ms
//   key    (reading) => what it is about. Another ship or contract starts afresh
//   ship   there is reason to believe that ships in the game say something about this too (see the note below the table)
export const ALERTS = [
  { id: 'missile', label: 'Missile warning', group: 'Combat', level: 'critical', from: 0, say: 'Missile incoming.', when: 'A missile is coming at your ship', urgent: true, linger: 1500, gap: 5000, ship: true, test: (f) => (f.vehicle?.lamps?.misl == null ? null : flag(lit(f.vehicle.lamps.misl))) },
  { id: 'shields', label: 'Low shields', group: 'Combat', level: 'serious', from: 0, say: 'Warning, shields at {value}.', unit: '%', when: 'Shields drop below', test(f) {
    const v = f.vehicle;
    return !v?.shields || v.power?.shields === false || v.power?.plant === false ? null : below('shields', v.shields.level); // switched off on purpose
  } },
  { id: 'shields-down', label: 'Shields down', group: 'Combat', level: 'critical', from: 0, say: 'Shields down.', when: 'Shields are gone while they are switched on', instead: 'shields', test: (f) => (powered(f.vehicle) && f.vehicle?.shields?.level != null ? { on: f.vehicle.shields.level <= 0.01, off: f.vehicle.shields.level > 0.05 } : null) },
  { id: 'shields-back', label: 'Shields restored', group: 'Combat', level: 'info', from: 1, say: 'Shields restored.', when: 'Shields are half full again after they were gone', seen: true, event: true, test: (f) => (powered(f.vehicle) && f.vehicle?.shields?.level != null ? { on: f.vehicle.shields.level >= 0.5, off: f.vehicle.shields.level <= 0.01 } : null) },
  { id: 'hits', label: 'Taking hits', group: 'Combat', level: 'warning', from: 2, say: 'Taking hits.', when: 'The HIT light comes on', linger: 4000, gap: 30_000, test: (f) => (f.vehicle?.lamps?.hit == null ? null : flag(lit(f.vehicle.lamps.hit))) },
  { id: 'decoys', label: 'Few decoys', group: 'Combat', level: 'warning', from: 1, say: 'Decoys low, {value} left.', unit: 'n', when: 'Decoys left:', seen: true, ship: true, test: (f) => (f.weapons?.decoys == null ? null : { on: f.weapons.decoys <= FEW.decoys, off: f.weapons.decoys > FEW.decoys, value: f.weapons.decoys }) },

  { id: 'hull', label: 'Hull damage', group: 'Ship', level: 'critical', from: 0, say: 'Warning, hull at {value}.', unit: '%', when: 'The hull drops below', test: (f) => below('hull', f.vehicle?.hull) },
  { id: 'power', label: 'Power failing', group: 'Ship', level: 'critical', from: 0, say: 'Power failing.', when: 'The PWR light turns red while the power plant is on', hold: 1500, linger: 2000, test: (f) => failing(f, 'pwr', f.vehicle?.power?.plant === true) },
  { id: 'thrusters', label: 'Thrusters failing', group: 'Ship', level: 'serious', from: 1, say: 'Thrusters failing.', when: 'The THR light turns red while the engines are on', hold: 1500, linger: 2000, test: (f) => failing(f, 'thr', f.vehicle?.power?.engines === true && f.vehicle.power.plant !== false) },
  { id: 'cooling', label: 'Overheating', group: 'Ship', level: 'serious', from: 1, say: 'Overheating. Check the coolers.', when: 'The COOL light turns red while the power plant is on', hold: 1500, linger: 2000, test: (f) => failing(f, 'cool', f.vehicle?.power?.plant === true) },
  { id: 'hydrogen', label: 'Low hydrogen fuel', group: 'Ship', level: 'serious', from: 1, say: 'Hydrogen fuel at {value}.', unit: '%', when: 'Hydrogen fuel drops below', test: (f) => below('hydrogen', f.vehicle?.hydrogen) },
  { id: 'quantum', label: 'Low quantum fuel', group: 'Ship', level: 'warning', from: 1, say: 'Quantum fuel at {value}.', unit: '%', when: 'Quantum fuel drops below', test: (f) => below('quantumFuel', f.vehicle?.quantumFuel) },
  { id: 'ready', label: 'Ship powered up', group: 'Ship', level: 'info', from: 1, say: 'All systems online.', when: 'Power and engines come on in a ship that was off', seen: true, event: true, test: (f) => (f.vehicle?.power?.plant == null ? null : { on: f.vehicle.power.plant && f.vehicle.power.engines === true, off: !f.vehicle.power.plant }) },

  { id: 'falling', label: 'Falling fast', group: 'Flight', level: 'critical', from: 1, say: 'Falling fast. Pull up.', when: 'At this speed you hit the ground within', hold: 400, gap: 15_000, test(f) {
    const v = f.vehicle; if (v?.climb == null || v.groundHeight == null || v.landed == null) return null;
    const left = v.climb < 0 ? v.groundHeight / -v.climb : Infinity;
    return { on: flying(v) && v.climb < -25 && left < SOON.fall, off: !flying(v) || v.climb > -15 || left > SOON.fall + 3 };
  } },
  { id: 'gear', label: 'Landing gear still down', group: 'Flight', level: 'warning', from: 1, say: 'Landing gear is still down.', when: 'You fly with the gear out faster than', hold: 3000, gap: 60_000, test(f) {
    const v = f.vehicle; if (v?.gear == null || v.speed == null || v.landed == null) return null;
    return { on: v.gear === 'deployed' && flying(v) && v.speed > SOON.gear, off: v.gear !== 'deployed' || !flying(v) || v.speed < SOON.gear * 0.7 };
  } },
  { id: 'doors', label: 'Doors open in flight', group: 'Flight', level: 'warning', from: 2, say: 'Doors are open.', when: 'You fly off with a door open', hold: 3000, gap: 60_000, test(f) {
    const v = f.vehicle; if (v?.doors == null || v.speed == null || v.landed == null) return null;
    return { on: v.doors === 'opened' && flying(v) && v.speed > 50, off: v.doors !== 'opened' || !flying(v) };
  } },
  { id: 'high-g', label: 'High G', group: 'Flight', level: 'warning', from: 2, say: 'High G.', when: 'G-force stays above', hold: 700, gap: 30_000, test: (f) => { const g = f.vehicle?.g; return g == null ? null : { on: Math.abs(g) > HARD_G, off: Math.abs(g) < HARD_G - 1 }; } },
  { id: 'landed', label: 'Landed', group: 'Flight', level: 'info', from: 2, say: 'Landed.', when: 'Your ship touches down', seen: true, event: true, hold: 1000, test: (f) => flag(f.vehicle?.landed) },

  { id: 'quantum-ready', label: 'Quantum drive ready', group: 'Travel', level: 'info', from: 1, say: 'Quantum drive ready.', when: 'The quantum drive is spooled and calibrated', seen: true, event: true, test(f) {
    const j = f.vehicle?.jump; if (j?.spool == null || !j.state) return null;
    return { on: j.spool >= 0.99 && (j.calibration ?? 1) >= 0.99 && j.state !== 'traveling' && j.state !== 'cooldown', off: j.spool < 0.5 };
  } },
  { id: 'arriving', label: 'Arriving soon', group: 'Travel', level: 'info', from: 1, say: 'Arriving in {value} seconds.', unit: 'n', when: 'Time left in quantum travel:', seen: true, event: true, test(f) {
    const j = f.vehicle?.jump; if (!j?.state) return null;
    if (j.state !== 'traveling') return { on: false, off: true };
    return j.eta == null ? null : { on: j.eta > 0 && j.eta <= SOON.arrive, off: j.eta > SOON.arrive + 2, value: Math.ceil(j.eta) };
  } },
  { id: 'arrived', label: 'Arrived', group: 'Travel', level: 'info', from: 2, say: 'Quantum travel complete.', when: 'You leave quantum travel at your destination', seen: true, event: true, test(f, m) {
    const j = f.vehicle?.jump; if (!j?.state) return null;
    if (j.state === 'traveling') { m.eta = j.eta; return { on: false, off: true }; }
    return { on: m.eta != null && m.eta <= 5, off: false }; // pulled out halfway is not arriving
  } },

  { id: 'health', label: 'Low health', group: 'You', level: 'critical', from: 0, say: 'Your health is low.', unit: '%', when: 'Your health drops below', test: (f) => below('health', f.vitals?.health) },
  { id: 'oxygen', label: 'Low oxygen', group: 'You', level: 'critical', from: 0, say: 'Oxygen is low.', unit: '%', when: 'Your oxygen drops below', test: (f) => below('oxygen', f.vitals?.oxygen) },
  { id: 'temperature-low', label: 'Too cold', group: 'You', level: 'serious', from: 0, say: 'Body temperature is low.', when: 'Your body temperature drops below', test: (f) => { const t = f.vitals?.bodyTemperature; return t == null ? null : { on: t < BODY.cold, off: t >= BODY.cold + 0.3 }; } },
  { id: 'temperature-high', label: 'Too hot', group: 'You', level: 'serious', from: 0, say: 'Body temperature is high.', when: 'Your body temperature rises above', test: (f) => { const t = f.vitals?.bodyTemperature; return t == null ? null : { on: t > BODY.hot, off: t <= BODY.hot - 0.3 }; } },
  { id: 'radiation', label: 'Radiation', group: 'You', level: 'serious', from: 0, say: 'Radiation is high.', when: 'Radiation around you is high', test: (f) => { const r = f.outside?.radiation; return r == null ? null : { on: r > RADIATION, off: r < RADIATION - 0.2 }; } },
  { id: 'air', label: 'Unsafe air', group: 'You', level: 'warning', from: 2, say: 'The air here is not safe. Keep your helmet on.', when: 'You walk to where the air cannot be breathed', seen: true, event: true, hold: 2000, gap: 60_000, test: (f) => (f.outside?.breathable == null || f.me?.on == null ? null : { on: !f.outside.breathable && f.me.on === 'foot', off: f.outside.breathable }) },
  { id: 'hunger', label: 'Hungry', group: 'You', level: 'warning', from: 1, say: 'Eat something soon.', unit: '%', when: 'Food drops below', gap: 300_000, test: (f) => below('hunger', f.vitals?.hunger) },
  { id: 'thirst', label: 'Thirsty', group: 'You', level: 'warning', from: 1, say: 'Drink something soon.', unit: '%', when: 'Drink drops below', gap: 300_000, test: (f) => below('thirst', f.vitals?.thirst) },

  { id: 'crime', label: 'CrimeStat', group: 'Law and contracts', level: 'warning', from: 1, say: 'Crime stat {value}.', unit: 'n', when: 'You have a CrimeStat', test: (f) => (f.me?.crime == null ? null : { ...flag(f.me.crime > 0), value: f.me.crime }) },
  { id: 'armistice-in', label: 'Entering an armistice zone', group: 'Law and contracts', level: 'info', from: 2, say: 'Entering an armistice zone.', when: 'You enter a place where weapons are not allowed', seen: true, event: true, hold: 1500, gap: 60_000, test: (f) => flag(f.me?.armistice) },
  { id: 'armistice-out', label: 'Leaving an armistice zone', group: 'Law and contracts', level: 'info', from: 2, say: 'Leaving the armistice zone.', when: 'You leave a place where weapons are not allowed', seen: true, event: true, hold: 1500, gap: 60_000, test: (f) => (f.me?.armistice == null ? null : flag(!f.me.armistice)) },
  { id: 'contract-done', label: 'Contract done', group: 'Law and contracts', level: 'info', from: 1, say: 'Contract objectives complete.', when: 'The last objective of your contract is done', seen: true, event: true, key: (f) => f.contract?.id, test: (f) => (f.contract?.total > 0 ? flag(f.contract.done >= f.contract.total) : null) },
  { id: 'contract-time', label: 'Contract nearly out of time', group: 'Law and contracts', level: 'warning', from: 1, say: 'Contract, {value} minutes left.', unit: 'min', when: 'Time left for your contract:', key: (f) => f.contract?.id, test: (f) => { const left = minutesLeft(f); return left == null ? null : { on: left > 0 && left <= SOON.contract, off: left <= 0 || left > SOON.contract + 1, value: Math.ceil(left) }; } },

  { id: 'on', label: 'Alerts turned on', group: 'Other', level: 'info', from: 0, say: 'Alerts on.', when: 'You turn on Speak alerts', only: 'sound' }, // not an alert: said by voice.js
];
// About `ship`: the makers of the game wrote that renaming flares and chaff meant recording the ship computers again (Alpha 3.11
// postmortem), and described ship sounds for a missile lock (monthly report, November 2014). For the rest nothing solid was found.
const BY_ID = new Map(ALERTS.map((a) => [a.id, a]));
export const alertOf = (id) => BY_ID.get(id) ?? null;

// ---- numbers and words
/** How a value reads on a screen and how it is said. What is said is rounded, so that every line can be made ahead of time. */
const UNITS = {
  '%': { shown: (v) => `${Math.round(v * 100)}%`, said: (v) => `${v <= 0 ? 0 : Math.max(5, Math.round(v * 20) * 5)} percent` },
  n: { shown: (v) => String(v), said: (v) => String(Math.round(v)) },
  min: { shown: (v) => `${v} min`, said: (v) => String(Math.round(v)) },
};
/** What the player may put in a spoken text. */
export const FILLS = { value: 'the number', ship: 'your ship', place: 'where you are' };
export const TEXT_MAX = 160;
export const cleanText = (text) => String(text ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, TEXT_MAX).trim();
/** The words between brackets that mean nothing here, so that the player can be told. */
export const unknownFills = (id, text) => [...String(text).matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]).filter((n) => !Object.hasOwn(FILLS, n) || (n === 'value' && !alertOf(id)?.unit));
/** The text to say. values: { value, ship, place }; what is not known is left out. */
export const fill = (text, values = {}) => cleanText(text.replace(/\{([^{}]*)\}/g, (_, n) => values[n] ?? '').replace(/\s+([.,!?])/g, '$1').replace(/^[\s.,!?]+/, '').replace(/\b1 (minute|second)s\b/g, '1 $1'));
export const saidValue = (id, value) => { const u = UNITS[alertOf(id)?.unit]; return u && value != null ? u.said(value) : undefined; };
/** A value to try an alert with: what it would be when it starts. */
export const exampleValue = (id) => { const a = alertOf(id); return a?.unit === '%' ? Math.max(0, (MOVABLE[id]?.get() ?? 25) / 100 - 0.02) : a?.unit ? MOVABLE[id]?.get() ?? 1 : null; };

// ---- the player's choices
/** Puts the limits the player moved in use, on a page and on the server. True when one is not where it was. */
export const moveLimits = (settings) => useLimits(Object.fromEntries(Object.entries(settings.each).map(([id, one]) => [id, one.limit])));
export const REPEATS = [0, 15, 30, 60]; // seconds; 0 is once
export const VOICE = { name: null, effect: 'light', speed: 'normal' };
const pickOf = (list, v, usual) => (list.includes(v) ? v : usual);
const screenList = (v) => (Array.isArray(v) ? [...new Set(v)].filter((n) => Number.isInteger(n) && n >= 1 && n <= 9).sort() : []);
/** The player's own choices for one alert, or null when nothing in it differs from the usual. */
function cleanOne(a, raw) {
  if (!raw || typeof raw !== 'object') return null;
  const one = {}; const text = typeof raw.text === 'string' ? cleanText(raw.text) : '';
  if (text && text !== a.say) one.text = text;
  if (['off', 'say', 'clip'].includes(raw.sound)) one.sound = raw.sound;
  if (!a.only) {
    if (typeof raw.on === 'boolean') one.on = raw.on;
    if (raw.show === 'none') one.show = 'none'; else if (screenList(raw.show).length) one.show = screenList(raw.show);
    const limit = limitFor(a.id, raw.limit); if (limit != null && limit !== usualLimit(a.id)) one.limit = limit;
    if (!a.event && raw.repeat && REPEATS.includes(raw.repeat)) one.repeat = raw.repeat;
  }
  return Object.keys(one).length ? one : null;
}
/** Settings that can be used, from anything. on is null until the player has chosen. */
export function cleanSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {}; const v = s.voice && typeof s.voice === 'object' ? s.voice : {}; const own = s.each && typeof s.each === 'object' ? s.each : {};
  return {
    on: typeof s.on === 'boolean' ? s.on : null, amount: pickOf(AMOUNTS, s.amount, 'normal'), leaveOut: s.leaveOut === true,
    volume: typeof s.volume === 'number' && s.volume >= 0 && s.volume <= 100 ? Math.round(s.volume) : 80,
    speaker: Number.isInteger(s.speaker) && s.speaker >= 1 && s.speaker <= 9 ? s.speaker : 'pc',
    voice: { name: typeof v.name === 'string' && v.name ? cleanText(v.name) : null, effect: pickOf(['off', 'light', 'strong'], v.effect, VOICE.effect), speed: pickOf(['slow', 'normal', 'fast'], v.speed, VOICE.speed) },
    each: Object.fromEntries(ALERTS.map((a) => [a.id, cleanOne(a, Object.hasOwn(own, a.id) ? own[a.id] : null)]).filter(([, one]) => one)),
  };
}
// sound: 'say' the voice, also when there is a recording; 'clip' the recording; 'off' nothing. Not set: the recording when there is one
export const isOn = (settings, a) => settings.each[a.id]?.on ?? a.from <= AMOUNTS.indexOf(settings.amount);
/** Whether an alert is heard at all. An own choice for it wins from "Leave out what my ship already says". */
export const isHeard = (settings, a) => { const { sound } = settings.each[a.id] ?? {}; return sound ? sound !== 'off' : !(settings.leaveOut && a.ship); };
export const textOf = (settings, a) => settings.each[a.id]?.text ?? a.say;
const isShown = (settings, a, screen) => { const { show = 'all' } = settings.each[a.id] ?? {}; return show !== 'none' && (show === 'all' || screen == null || show.includes(screen)); };
/** The line to say for an alert. clip: the name of its recording, or null when the voice must read it. */
export function lineFor(settings, id, value = null, around = {}) {
  const a = alertOf(id);
  return { id, clip: settings.each[id]?.sound === 'say' ? null : id, text: fill(textOf(settings, a), { ...around, value: saidValue(id, value) }) || a.label, urgent: Boolean(a.urgent) };
}
/** What {ship} and {place} stand for now. */
export const around = (f) => ({ ship: f?.vehicle?.name ?? f?.craft?.name ?? undefined, place: f?.me?.place ?? undefined });

/** Every line that can be made ahead of time, the most urgent first. Lines about a ship or place are made when they are needed. */
export function linesAhead(settings) {
  const out = [];
  for (const a of [...ALERTS].sort((x, y) => LEVELS.indexOf(x.level) - LEVELS.indexOf(y.level) || Boolean(y.urgent) - Boolean(x.urgent))) {
    const text = textOf(settings, a); if (!isOn(settings, a) || !isHeard(settings, a) || /\{(ship|place)\}/.test(text)) continue;
    let values = [null]; const top = settings.each[a.id]?.limit ?? usualLimit(a.id) ?? 5;
    if (a.unit && text.includes('{value}')) values = a.unit === '%' ? Array.from({ length: Math.round(top / 5) + 1 }, (_, i) => (top - i * 5) / 100) : Array.from({ length: Math.min(12, top) + 1 }, (_, i) => top - i);
    for (const v of values) out.push(lineFor(settings, a.id, v).text);
  }
  return [...new Set(out)];
}

// ---- following the readings
const SHOW_MS = 6000; // how long something that happened stays on the screens
const GAP_MS = 20_000; // how soon an alert may be spoken again
const JOIN_MS = 2000; // what is found in the first moments was already going on
const CHARGE_MS = 20_000; // shields that were just switched on may take this long before they count as low
const AT_ONCE = 2; // lines for one reading

/** The most urgent alert, or null. */
export const worst = (active) => [...active.values()].sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level))[0] ?? null;

export class Alerts {
  /** What this screen shows now: id -> { id, level, text, value, clip }. */
  active = new Map();
  /** What the reading that came last gives reason to say: lines for voice.js. Only the page that speaks uses them. */
  lines = [];
  #settings; #screen;
  #memory = new Map(); // id -> { seen, since, over, alert, key }
  #said = new Map(); // id -> when; this stays when readings stop for a moment
  #joined = null; #charging = null;

  /** screen: its number, or null for the main window and screens without one. */
  constructor(settings = cleanSettings(), screen = null) { this.#settings = settings; this.#screen = screen; }
  /** Takes the player's choices. True when a limit moved, so gauges that were drawn for the old one can be drawn again. */
  use(settings) {
    if (settings.amount !== this.#settings.amount) this.#joined = null; // alerts that are new to the player and already going on are not news
    this.#settings = settings;
    return moveLimits(settings);
  }

  /** Takes a reading. Returns the alerts that started with it. */
  update(reading, now = Date.now()) {
    this.#joined ??= now; const started = []; const say = []; const s = this.#settings;
    const v = reading.vehicle;
    if (v?.power && !powered(v)) this.#charging = now; else if (this.#charging && (now - this.#charging > CHARGE_MS || v?.shields?.level > LIMITS.shields.crit + 0.05)) this.#charging = null;
    for (const a of ALERTS) {
      if (a.only) continue;
      const r = isOn(s, a) && !(this.#charging && a.id.startsWith('shields')) ? attempt(`alert ${a.id}`, () => this.#test(a, reading)) : null;
      const m = r ? this.#memory.get(a.id) : null;
      if (!r) { this.#memory.delete(a.id); continue; }
      if (r.off) m.seen = true;
      m.since = r.on ? m.since ?? now : null; m.over = r.off ? m.over ?? now : null;
      if (m.alert) {
        if (m.over != null && now - m.over >= (a.linger ?? 0)) { m.alert = null; continue; }
        if (!a.event) {
          Object.assign(m.alert, words(a, r)); const every = s.each[a.id]?.repeat;
          if (every && r.on && now - m.told >= every * 1000) { m.told = now; say.push({ a, value: r.value }); }
        }
        continue;
      }
      if (!r.on || (a.seen && !m.seen) || now - m.since < (a.hold ?? 0)) continue;
      m.alert = { id: a.id, level: a.level, clip: a.id, ...words(a, r) }; m.start = m.told = now; m.seen = false;
      started.push(m.alert);
      if (now - (this.#said.get(a.id) ?? -Infinity) < (a.gap ?? GAP_MS)) continue;
      if (now - this.#joined < JOIN_MS && a.level !== 'critical') continue; // it was already going on
      say.push({ a, value: r.value });
    }
    this.active.clear();
    for (const a of ALERTS) { const m = this.#memory.get(a.id); if (m?.alert && isShown(s, a, this.#screen) && !(a.event && now - m.start > SHOW_MS)) this.active.set(a.id, m.alert); }
    for (const a of ALERTS) if (a.instead && this.active.has(a.id)) this.active.delete(a.instead); // one of the two says enough
    const joining = now - this.#joined < JOIN_MS; const less = new Set(say.map((x) => x.a.instead));
    this.lines = say.filter((x) => isHeard(s, x.a) && !less.has(x.a.id)).sort((x, y) => LEVELS.indexOf(x.a.level) - LEVELS.indexOf(y.a.level) || Boolean(y.a.urgent) - Boolean(x.a.urgent)).slice(0, joining ? 1 : AT_ONCE)
      .map((x) => { this.#said.set(x.a.id, now); return { ...lineFor(s, x.a.id, x.value, around(reading)), value: x.value ?? null }; });
    return started;
  }
  #test(a, reading) {
    let m = this.#memory.get(a.id); const v = reading.vehicle;
    const key = a.key ? a.key(reading) : a.group === 'You' || a.group === 'Law and contracts' ? '' : `${v?.className}|${v?.name}`;
    if (!m || m.key !== key) { m = { key, seen: false, since: null, over: null, alert: null }; }
    const r = a.test(reading, m); if (r) this.#memory.set(a.id, m);
    return r;
  }

  /** The readings stopped or are old: nothing is known now. */
  clear() { this.active.clear(); this.#memory.clear(); this.lines = []; this.#joined = null; this.#charging = null; }
}
const words = (a, r) => ({ text: r.value != null && UNITS[a.unit] ? `${a.label}, ${UNITS[a.unit].shown(r.value)}` : a.label });

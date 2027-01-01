// Checklists: the ready-made ones, what an item can wait for, and what a list looks like for a reading.
// No page code here: the server checks and keeps lists with this, and every page works out the ticks with it.
// Nothing in a checklist can press anything in the game; it only reads.
// A list is { name, fresh, items: [{ id, text, when?, level? }] }. when: a name from CONDITIONS. Never rename one: saved lists hold them.
import { BODY, RADIATION } from './limits.js';

const is = (v, wanted) => (v == null ? null : v === wanted);
const least = (v, level) => (v == null ? null : v >= level);
const percent = (v) => (v == null ? '' : `${Math.floor(v * 100 + 1e-6)}%`);
/** At least this much of something that has a level from 0 to 1. */
const share = (group, label, from, read) => ({ group, label: (n) => `${label} at least ${n}%`, pick: `${label} at least`, level: { from, min: 5, max: 100, unit: '%' }, read: (f, n) => least(read(f), (n - 0.5) / 100), now: (f) => percent(read(f)) });
const count = (group, label, from, read) => ({ group, label: (n) => `At least ${n} ${label}`, pick: `${label[0].toUpperCase()}${label.slice(1)} left, at least`, level: { from, min: 1, max: 200, unit: '' }, read: (f, n) => least(read(f), n), now: (f) => { const v = read(f); return v == null ? '' : String(v); } });
const plain = (group, label, read, now) => ({ group, label: () => label, pick: label, read, now });
const system = (label, name, on = true) => plain('Power', label, (f) => is(f.vehicle?.power?.[name], on));
const mode = (label, name) => plain('Modes', label, (f) => is(f.me?.mode, name));
const master = (label, name) => plain('Modes', label, (f) => { const m = f.vehicle?.master; return m?.mode == null ? null : m.mode === name && m.ready; });
const setting = (label, name, on = true) => plain('Modes', label, (f) => is(f.vehicle?.settings?.[name], on));

/**
 * What an item can wait for: read(reading, level) gives true, false, or null when the game does not send it.
 * now(reading): the present value in a few letters, for the ones with a level.
 */
export const CONDITIONS = {
  'doors.closed': plain('Ship', 'Doors closed', (f) => is(f.vehicle?.doors, 'closed')), 'doors.open': plain('Ship', 'Doors open', (f) => is(f.vehicle?.doors, 'opened')),
  'doors.locked': plain('Ship', 'Doors locked', (f) => is(f.vehicle?.locks, 'locked')), 'doors.unlocked': plain('Ship', 'Doors unlocked', (f) => is(f.vehicle?.locks, 'unlocked')),
  'gear.up': plain('Ship', 'Landing gear up', (f) => is(f.vehicle?.gear, 'retracted')), 'gear.down': plain('Ship', 'Landing gear down', (f) => is(f.vehicle?.gear, 'deployed')),
  'lights.on': plain('Ship', 'Lights on', (f) => is(f.vehicle?.lights, true)), 'lights.off': plain('Ship', 'Lights off', (f) => is(f.vehicle?.lights, false)),
  landed: plain('Ship', 'Landed', (f) => is(f.vehicle?.landed, true)), flying: plain('Ship', 'Off the ground', (f) => is(f.vehicle?.landed, false)),
  slow: { group: 'Ship', label: (n) => `Speed ${n} m/s or less`, pick: 'Speed at most', level: { from: 10, min: 1, max: 1000, unit: 'm/s' }, read: (f, n) => { const v = f.vehicle?.speed; return v == null ? null : v <= n; }, now: (f) => { const v = f.vehicle?.speed; return v == null ? '' : `${Math.ceil(v)} m/s`; } },
  hull: share('Ship', 'Hull', 75, (f) => f.vehicle?.hull),
  // Every light has to be known before "none" can be said.
  warnings: plain('Ship', 'No warning lights', (f) => { const all = Object.values(f.vehicle?.lamps ?? {}); return all.some((s) => /^(minor|major)/.test(s ?? '')) ? false : all.length && !all.includes(null) ? true : null; }),
  'power.on': system('Main power on', 'plant'), 'engines.on': system('Engines on', 'engines'), 'engines.off': system('Engines off', 'engines', false), 'weapons.on': system('Weapon power on', 'weapons'), 'weapons.off': system('Weapon power off', 'weapons', false),
  'shields.on': system('Shield power on', 'shields'), 'life.on': system('Life support on', 'lifeSupport'), 'coolers.on': system('Coolers on', 'coolers'),
  shields: share('Power', 'Shields', 95, (f) => f.vehicle?.shields?.level), boost: share('Power', 'Boost', 80, (f) => f.vehicle?.boost?.reserves),
  hydrogen: share('Fuel', 'Hydrogen fuel', 50, (f) => f.vehicle?.hydrogen), 'quantum.fuel': share('Fuel', 'Quantum fuel', 50, (f) => f.vehicle?.quantumFuel),
  // No destination may mean that none is picked or that the game does not say, so only having one counts.
  'quantum.destination': plain('Quantum', 'Quantum destination set', (f) => (f.vehicle?.jump?.destination ? true : null)),
  'quantum.ready': plain('Quantum', 'Quantum drive on and cooled down', (f) => { const s = f.vehicle?.jump?.state; return s == null ? null : s !== 'off' && s !== 'cooldown'; }),
  'quantum.spool': { ...share('Quantum', 'Quantum drive spooled', 100, (f) => f.vehicle?.jump?.spool), label: () => 'Quantum drive spooled', pick: 'Quantum drive spooled', level: null, read: (f) => least(f.vehicle?.jump?.spool, 0.995) },
  'quantum.calibration': { ...share('Quantum', 'Quantum drive calibrated', 100, (f) => f.vehicle?.jump?.calibration), label: () => 'Quantum drive calibrated', pick: 'Quantum drive calibrated', level: null, read: (f) => least(f.vehicle?.jump?.calibration, 0.995) },
  'mode.scm': master('SCM mode', 'scm'), 'mode.nav': master('NAV mode', 'navigation'), 'mode.guns': mode('Guns mode', 'combat'), 'mode.mining': mode('Mining mode', 'mining'), 'mode.salvage': mode('Salvage mode', 'salvage'), 'mode.scanning': mode('Scan mode', 'scanning'),
  coupled: setting('Coupled mode on', 'coupled'), 'cruise.off': setting('Cruise mode off', 'cruise', false), gsafe: setting('G-Safe on', 'gSafe'), limiter: setting('Speed limiter on', 'limiter'),
  guns: plain('Combat', 'All guns have power', (f) => { const g = f.weapons?.guns; return g?.length ? g.every((x) => x.powered) : null; }),
  decoys: count('Combat', 'decoys', 6, (f) => f.weapons?.decoys), noise: count('Combat', 'noise', 2, (f) => f.weapons?.noise),
  'weapons.allowed': plain('Combat', 'Weapons allowed here', (f) => is(f.me?.armistice, false)),
  health: share('You', 'Health', 70, (f) => f.vitals?.health), oxygen: share('You', 'Oxygen', 80, (f) => f.vitals?.oxygen), food: share('You', 'Food', 40, (f) => f.vitals?.hunger), water: share('You', 'Water', 40, (f) => f.vitals?.thirst),
  heat: plain('You', 'Body heat normal', (f) => { const t = f.vitals?.bodyTemperature; return t == null ? null : t >= BODY.cold && t <= BODY.hot; }),
  air: plain('You', 'Air outside is safe', (f) => is(f.outside?.breathable, true)), radiation: plain('You', 'Radiation low', (f) => { const r = f.outside?.radiation; return r == null ? null : r <= RADIATION; }),
  'night.on': plain('You', 'Night vision on', (f) => is(f.nightVision, true)), clean: plain('You', 'No CrimeStat', (f) => { const c = f.me?.crime; return c == null ? null : c <= 0; }),
  contract: plain('Contract', 'A contract is tracked', (f) => (f.contract ? true : null)), 'contract.done': plain('Contract', 'All objectives done', (f) => { const c = f.contract; return c?.total > 0 ? c.done >= c.total : null; }),
};
const conditionOf = (item) => (item.when && Object.hasOwn(CONDITIONS, item.when) ? CONDITIONS[item.when] : null);
/** What an item says: its own words, or those of its condition with the level that is set. */
export const wordsOf = (item) => item.text || conditionOf(item)?.label(item.level) || 'Something this version does not know';
/** true, false, or null when the game does not send it, when nothing is asked of the game, or without a reading. */
export const valueOf = (item, reading) => { const c = conditionOf(item); return c && reading?.playing ? c.read(reading, item.level) : null; };

/**
 * When a list starts over. The words end the sentence "Starts over". Every one but hand also starts over with all that ends a
 * flight (ALSO). Only moments the game reports for certain belong here: an old tick that stays is worse than one tap more.
 * Older versions know these names too, so a list can go back to one of them.
 */
export const FRESH = { landing: 'when you land', takeoff: 'when you take off', jump: 'when you finish a quantum jump or land', seat: 'when you take a seat', hand: 'only when you press Start over' };
const ALSO = 'Also when you take another model of ship or vehicle, respawn or go back to the main menu.';
/** What belongs with that choice, and the whole truth in two sentences. */
export const freshNote = (fresh) => (fresh === 'hand' ? 'Ticks are not kept when you quit Star Glass.' : ALSO);
export const freshWords = (fresh) => `Starts over ${FRESH[fresh]}. ${freshNote(fresh)}`;
/**
 * Choices of older versions, still in saved lists and files. contract: the game tells only which contract is tracked, so looking
 * at a second one wiped the ticks of the first. craft: getting back into the same vehicle kept the ticks of the last drive.
 */
const OLD_FRESH = { contract: 'hand', craft: 'seat' };
const freshOf = (raw) => { if (typeof raw !== 'string') return 'hand'; const now = Object.hasOwn(OLD_FRESH, raw) ? OLD_FRESH[raw] : raw; return Object.hasOwn(FRESH, now) ? now : 'hand'; };

const items = (...all) => all.map((one, i) => { const [text, when, level] = typeof one === 'string' ? [one] : one; return { id: `r${i + 1}`, text, ...(when && { when }), ...(level && { level }) }; });
const wait = (when, level) => ['', when, level ?? CONDITIONS[when].level?.from];
/** The lists that come with Star Glass. The ids never change: views on the grid use them. */
export const READY = {
  takeoff: { name: 'Before takeoff', fresh: 'landing', items: items('Everyone on board', wait('doors.closed'), wait('power.on'), wait('engines.on'), wait('shields.on'), wait('hydrogen'), wait('quantum.fuel'), wait('warnings'), 'Takeoff permission from ATC', wait('flying'), wait('gear.up')) },
  quantum: { name: 'Before a quantum jump', fresh: 'jump', items: items(wait('gear.up'), wait('doors.closed'), wait('quantum.fuel', 30), wait('mode.nav'), wait('quantum.destination'), 'Nothing between you and the target', wait('quantum.ready'), wait('quantum.spool'), wait('quantum.calibration')) },
  landing: { name: 'Landing', fresh: 'takeoff', items: items(wait('mode.scm'), 'Landing permission from ATC', 'The right pad is in sight', wait('lights.on'), wait('gear.down'), wait('slow', 20), wait('landed'), wait('engines.off'), 'Ship stored or locked') },
  combat: { name: 'Combat', fresh: 'landing', items: items(wait('mode.scm'), wait('mode.guns'), wait('guns'), wait('shields'), wait('boost'), wait('decoys'), wait('noise'), wait('hull'), wait('gear.up'), 'Crew at their stations', 'You know the way out') },
  mining: { name: 'Mining run', fresh: 'landing', items: items('Room left for ore', 'Modules and gadgets loaded', wait('shields.on'), 'No other ships on the radar', wait('lights.on'), wait('mode.mining'), 'Rock scanned: your laser can break it', wait('slow', 5), 'Volatile cargo watched') },
  salvage: { name: 'Salvage run', fresh: 'landing', items: items('Room left for material', 'The wreck is yours to take', wait('shields.on'), 'No other ships on the radar', wait('lights.on'), wait('mode.salvage'), 'The right head or beam picked', wait('slow', 5)) },
  hauling: { name: 'Hauling and delivery', fresh: 'hand', items: items(wait('contract'), 'Cargo matches the contract', 'Cargo is on the grid and secured', wait('doors.closed'), wait('hydrogen'), wait('quantum.fuel'), 'Destination checked', 'Arrived at the delivery point', 'Cargo handed over', wait('contract.done')) },
  foot: { name: 'Leaving the ship on foot', fresh: 'seat', items: items(['Helmet on, or the air is safe', 'air'], wait('oxygen'), wait('health'), wait('food'), wait('water'), wait('radiation'), 'Weapon and ammunition', 'Medical supplies', 'Tools for the job', ['Ship locked behind you', 'doors.locked']) },
  ground: { name: 'Ground vehicle', fresh: 'seat', items: items(wait('power.on'), wait('hydrogen'), wait('lights.on'), wait('doors.closed'), wait('oxygen', 50), 'Everyone on board', 'You know the way back to the ship', 'Room to turn on the ramp') },
};

// ---- what the server keeps ----
export const MOST = { own: 20, items: 24, text: 60, name: 30 };
export const OWN_LIST = /^c[0-9a-f]{8}$/; const ITEM = /^[a-z0-9]{1,8}$/; const CONDITION = /^[a-z][a-z.]{1,29}$/;
export const GONE_LIST = 'This checklist was deleted.'; export const STALE_LIST = 'This checklist was changed in another window.';
const isObject = (o) => Boolean(o) && typeof o === 'object' && !Array.isArray(o);
export const isReady = (id) => typeof id === 'string' && Object.hasOwn(READY, id);
/** One line of plain text: nothing that breaks the line or turns the writing around. */
const tidy = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim();
const length = (text) => [...text].length;

/** What the server keeps of a list, or an error that says what is wrong. A condition from a newer version is kept, and ticked by hand here. */
export function checkList(raw) {
  if (!isObject(raw)) throw new Error('That is not a checklist.');
  const name = tidy(raw.name); if (!name || length(name) > MOST.name) throw new Error(`Give the checklist a name of up to ${MOST.name} letters.`);
  if (!Array.isArray(raw.items) || !raw.items.length) throw new Error('Add at least one item.');
  if (raw.items.length > MOST.items) throw new Error(`A checklist holds up to ${MOST.items} items.`);
  const given = raw.items.map((one) => (isObject(one) && typeof one.id === 'string' && ITEM.test(one.id) ? one.id : null)); const used = new Set(); let n = 0;
  const free = () => { let id; do id = `i${n += 1}`; while (used.has(id) || given.includes(id)); return id; };
  const out = raw.items.map((one, i) => {
    if (!isObject(one)) throw new Error('An item of this checklist cannot be saved.');
    const when = typeof one.when === 'string' && CONDITION.test(one.when) ? one.when : null; if (one.when != null && !when) throw new Error('An item of this checklist cannot be saved.');
    const text = tidy(one.text); if (length(text) > MOST.text) throw new Error(`An item holds up to ${MOST.text} letters.`); if (!text && !when) throw new Error('An item needs a few words.');
    const id = given[i] && !used.has(given[i]) ? given[i] : free(); used.add(id); const kept = { id, text }; if (!when) return kept;
    kept.when = when; const known = conditionOf(kept)?.level;
    if (known) { const v = typeof one.level === 'number' && Number.isFinite(one.level) ? one.level : known.from; kept.level = Math.min(known.max, Math.max(known.min, Math.round(v))); } else if (!conditionOf(kept) && typeof one.level === 'number' && Math.abs(one.level) < 1e6) kept.level = one.level;
    return kept;
  });
  return { name, fresh: freshOf(raw.fresh), items: out };
}
/** Every list by its id, the ready-made ones first, each as the player changed it. */
export const allLists = (own = {}) => ({ ...Object.fromEntries(Object.entries(READY).map(([id, list]) => [id, Object.hasOwn(own, id) ? own[id] : list])), ...Object.fromEntries(Object.entries(own).filter(([id]) => !isReady(id))) });
export const listOf = (id, own = {}) => (typeof id !== 'string' ? null : Object.hasOwn(own, id) ? own[id] : isReady(id) ? READY[id] : null);

// ---- what a list looks like ----
/**
 * ticks: what was tapped, { by: { item id: 'hand' or 'over' }, seen: [ids the game ticked since the list began] }.
 * 'over' was tapped although the game says no; it counts for as long as the game says no.
 * Each item gets a state. Done: 'game' (the game says so), 'hand', 'over'. Not done: 'wait' (the game says no),
 * 'lost' (it was so, and is not any more), 'tap' (nothing the game tells) and 'unsent' (the game could tell, but does not).
 */
export function look(list, ticks, reading) {
  const by = ticks?.by ?? {}; const seen = ticks?.seen ?? [];
  const rows = list.items.map((item) => {
    const v = valueOf(item, reading); const tap = Object.hasOwn(by, item.id) ? by[item.id] : null;
    const state = v === true ? 'game' : v === false ? (tap === 'over' ? 'over' : seen.includes(item.id) ? 'lost' : 'wait') : tap ? 'hand' : item.when ? 'unsent' : 'tap';
    return { id: item.id, text: wordsOf(item), state, done: DONE.has(state), now: v === false ? conditionOf(item).now?.(reading) ?? '' : '' };
  });
  const done = rows.filter((r) => r.done).length;
  return { rows, done, total: rows.length, complete: done === rows.length, next: rows.find((r) => !r.done) ?? null, tapped: Object.keys(by).length > 0 };
}
const DONE = new Set(['game', 'hand', 'over']);

/** The ready-made list for what the player is doing. before: the one until now, which stays when nothing says otherwise. */
export function listFor(reading, before = null) {
  if (!reading?.playing) return before;
  const { me, craft, vehicle: v } = reading;
  if (!craft) return me?.on === 'foot' || me?.on === 'eva' ? 'foot' : before;
  if (me?.mode === 'mining' || me?.mode === 'salvage') return me.mode;
  if (craft.kind === 'ground' || craft.kind === 'hover') return 'ground';
  if (v?.landed) return before === 'landing' ? 'landing' : 'takeoff'; // the landing list ends on the ground; its own items are still to do
  if (['combat', 'turret', 'missile'].includes(me?.mode)) return 'combat';
  if (me?.mode === 'quantum_navigation' || v?.master?.mode === 'navigation' || ['aligning', 'traveling'].includes(v?.jump?.state)) return 'quantum';
  if (v?.landed === false && v.gear === 'deployed') return before === 'takeoff' ? 'takeoff' : 'landing'; // the gear is still down after takeoff, too
  return ['takeoff', 'landing', 'combat', 'mining', 'salvage'].includes(before) ? before : v?.landed === false ? 'landing' : 'takeoff';
}

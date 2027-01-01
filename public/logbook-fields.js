// Everything the Logbook can show of a session, and what is on show until the player chooses. The page, the export and the
// server use this list. It touches no page. Never rename an id: saved choices hold them.
//
// A fact has `raw(s)`, for the export, and `say(s)`, the words on the page. Both give null for what was not recorded: an
// older session simply lacks it. `s` is a session or its summary. The numbers in s.stats come from src/logbook-watch.js.
import { num, signed, distance } from './format.js';

const isObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const plain = (word) => (word ? word[0].toUpperCase() + word.slice(1).replaceAll('_', ' ') : '');
export const played = (ms) => { const m = Math.round(ms / 60000); return m < 1 ? 'Under 1 min' : m < 60 ? `${m} min` : `${num(Math.floor(m / 60))} h ${m % 60} min`; };
export const longest = (times) => Object.entries(times).sort((a, b) => b[1] - a[1]);
export const netOf = (s) => (s.uecStart == null || s.uecEnd == null ? null : s.uecEnd - s.uecStart);
const join = (all) => (all?.length ? all.join(', ') : null);
const some = (all, max) => (all.length > max ? `${all.slice(0, max).join(', ')} and ${all.length - max} more` : all.join(', '));

/** What a number of the session is: undefined or null when it was never recorded. */
const of = (s, group, name) => s.stats?.[group]?.[name] ?? null;
const mean = (s, name) => { const a = of(s, 'avg', name); return a ? a[1] / a[0] : null; };
const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const hour = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const isDate = (t) => typeof t === 'number' && Math.abs(t) < 8e15;
/** A moment of a clock that is not this PC's. Never moved to the time zone here. */
export const clockTime = (t) => (isDate(t) ? hour.format(t) : null);
const clockText = (a, b) => (isDate(a) && isDate(b) ? `${day.format(a)} to ${Math.floor(a / 864e5) === Math.floor(b / 864e5) ? hour.format(b) : day.format(b)}` : null);

const fact = (id, name, raw, say, unit = '') => ({ id, name, header: unit ? `${name}, ${unit}` : name, raw, say: (s) => { const v = raw(s); return v == null ? null : say(v, s); } });
/** Numbers, by where they are in s.stats. */
const number = (id, name, group, key, say, unit, as = (v) => v) => fact(id, name, (s) => { const v = group === 'avg' ? mean(s, key) : of(s, group, key); return v == null ? null : as(v); }, say, unit);
const time = (id, name, key) => fact(id, name, (s) => of(s, 'sum', key) && Math.round(of(s, 'sum', key) / 1000), (v) => played(v * 1000), 'seconds');
const count = (id, name, what) => fact(id, name, (s) => s.counts?.[what] ?? null, (v) => num(v));
const list = (id, name, get) => fact(id, name, (s) => join(get(s)), (v) => v);
const percent = (v) => Math.round(v * 1000) / 10; const pct = (v) => `${num(v)}%`; const kmh = (v) => Math.round(v * 3.6);
const tank = (v) => Math.round(v * 100) / 100; const tanks = (v) => (v < 0.01 ? 'Under 1% of a tank' : v < 1 ? `${num(v * 100)}% of a tank` : `${num(v, 1)} tanks`);
const each = (v) => num(v);

const SEATS = { pilot: 'Pilot', gunner: 'Gunner', crew: 'Crew', seat: 'Another seat', foot: 'On foot', eva: 'In zero-G' }; const MASTERS = { navigation: 'NAV', scm: 'SCM', stealth: 'Stealth' };
const parts = (s, before, names) => Object.entries(names).map(([k, name]) => [name, of(s, 'sum', before + k)]).filter(([, ms]) => ms);
/** Several times in one fact: "Pilot (1 h 2 min), On foot (4 min)". */
const split = (id, name, get) => fact(id, name, (s) => { const all = get(s).sort((a, b) => b[1] - a[1]).map(([n, ms]) => `${n} (${played(ms).toLowerCase()})`); return join(all); }, (v) => v);

/** Groups of facts, in the order they are shown and offered. */
export const FACTS = [
  { group: 'Session', facts: [
    fact('played', 'Played', (s) => s.playedMs, (v) => played(v)),
    fact('income', 'Income', (s) => (s.sums && !s.imported ? s.sums.income : null), (v) => num(v)), fact('spending', 'Spending', (s) => (s.sums && !s.imported ? s.sums.spending : null), (v) => num(v)),
    fact('net', 'Net change', netOf, (v) => signed(v)), fact('deaths', 'Deaths', (s) => s.deaths, (v) => num(v)),
    fact('ended', 'Ended', (s) => (s.running ? null : s.endedAt), (v) => new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(v)),
    split('ships', 'Vehicles', (s) => longest(s.ships)), list('places', 'Places', (s) => s.places), list('contracts', 'Contracts', (s) => Object.keys(s.contracts)),
    split('activities', 'Activities', (s) => longest(s.activities).map(([n, ms]) => [plain(n), ms])), split('seats', 'Seats and on foot', (s) => parts(s, 'as-', SEATS)),
  ] },
  { group: 'Server and clocks', facts: [
    list('shard', 'Shard', (s) => s.shards), list('rules', 'Game mode', (s) => s.modes),
    fact('universe', 'Universe clock', (s) => clockText(of(s, 'first', 'universe'), of(s, 'last', 'universe')), (v) => v),
    fact('server', 'Server clock (UTC)', (s) => clockText(of(s, 'first', 'server'), of(s, 'last', 'server')), (v) => v),
  ] },
  { group: 'Flight', facts: [
    time('flying', 'Time in flight', 'flying'), time('parked', 'Time on the ground in a vehicle', 'landed'), count('landings', 'Landings', 'landed'), count('takeoffs', 'Take-offs', 'takeoff'),
    number('speed', 'Top speed', 'max', 'speed', (v) => `${num(v)} km/h`, 'km/h', kmh), number('g', 'Highest G', 'max', 'g', (v) => `${num(v, 1)} G`, 'G'),
    number('altitude', 'Highest altitude', 'max', 'altitude', (v) => distance(v), 'metres', Math.round), number('hydrogen', 'Hydrogen used', 'sum', 'hydrogen', tanks, 'full tanks', tank),
    time('boost', 'Time on boost', 'boost'), split('masters', 'Master modes', (s) => parts(s, 'master-', MASTERS)),
  ] },
  { group: 'Quantum travel', facts: [
    count('jumps', 'Quantum travels', 'jump'), number('jump-distance', 'Quantum distance', 'sum', 'jumpMetres', (v) => distance(v), 'metres', Math.round), time('jumping', 'Time in quantum travel', 'jumping'),
    number('jump-speed', 'Top quantum speed', 'max', 'jumpSpeed', (v) => `${distance(v)}/s`, 'm/s', Math.round), number('quantum-fuel', 'Quantum fuel used', 'sum', 'quantumFuel', tanks, 'full tanks', tank),
  ] },
  { group: 'Fights and damage', facts: [
    number('hull', 'Lowest hull', 'min', 'hull', pct, '%', percent), number('shields', 'Lowest shields', 'min', 'shields', pct, '%', percent), count('shields-down', 'Shields lost', 'shields'),
    count('missiles', 'Missile warnings', 'missile'), count('hits', 'Times under fire', 'hit'), number('decoys', 'Decoys used', 'sum', 'decoys', each), number('noise', 'Noise used', 'sum', 'noise', each),
  ] },
  { group: 'You', facts: [
    number('health', 'Lowest health', 'min', 'health', pct, '%', percent), number('oxygen', 'Lowest oxygen', 'min', 'oxygen', pct, '%', percent), number('hunger', 'Lowest hunger level', 'min', 'hunger', pct, '%', percent), number('thirst', 'Lowest thirst level', 'min', 'thirst', pct, '%', percent),
    number('heart', 'Highest heart rate', 'max', 'heartRate', (v) => `${num(v)} per minute`, 'per minute', Math.round), number('drugs', 'Most intoxicated', 'max', 'drugs', (v) => ['Sober', 'Mildly', 'Intoxicated', 'Overdosed'][v] ?? num(v), '0 to 3'),
    fact('temperature', 'Outside temperature', (s) => { const [a, b] = [of(s, 'min', 'temperature'), of(s, 'max', 'temperature')]; return a == null || b == null ? null : Math.round(a) === Math.round(b) ? `${num(a)} °C` : `${num(a)} to ${num(b)} °C`; }, (v) => v),
    number('radiation', 'Highest radiation', 'max', 'radiation', (v) => num(v, 1)),
  ] },
  { group: 'Contracts and the law', facts: [
    list('givers', 'Contract givers', (s) => [...new Set((s.jobs ?? []).map((j) => j.giver).filter(Boolean))]), list('objectives', 'Objectives done', (s) => (s.jobs ?? []).filter((j) => j.total).map((j) => `${j.title} (${j.done} of ${j.total})`)),
    number('crime', 'Highest CrimeStat', 'max', 'crime', each), list('laws', 'Jurisdictions', (s) => s.laws), time('armistice', 'Time in armistice zones', 'armistice'),
  ] },
  { group: 'Performance', facts: [
    number('fps', 'Average game FPS', 'avg', 'fps', each, '', (v) => Math.round(v)), number('fps-low', 'Lowest game FPS', 'min', 'fps', each, '', Math.round), number('server-fps', 'Average server FPS', 'avg', 'serverFps', each, '', Math.round), number('server-fps-low', 'Lowest server FPS', 'min', 'serverFps', each, '', Math.round),
    number('ping', 'Average ping', 'avg', 'ping', (v) => `${num(v)} ms`, 'ms', Math.round), number('ping-high', 'Highest ping', 'max', 'ping', (v) => `${num(v)} ms`, 'ms', Math.round), number('loss', 'Average packet loss', 'avg', 'loss', (v) => `${num(v, 1)}%`, '%', (v) => Math.round(v * 10) / 10),
    number('gpu', 'Average GPU time', 'avg', 'gpuMs', (v) => `${num(v, 1)} ms`, 'ms', (v) => Math.round(v * 10) / 10), number('vram', 'Most video memory', 'max', 'vram', (v) => `${num(v / 1024, 1)} GB`, 'MiB'),
  ] },
];
export const ALL_FACTS = FACTS.flatMap((g) => g.facts);
/** Shown as big numbers at the top of an opened session. */
export const STRIP = ['played', 'income', 'spending', 'net', 'deaths'];
/** In the export these have columns of their own already. */
const OWN_COLUMNS = new Set(['played', 'net', 'deaths', 'ended', 'ships', 'places', 'contracts']);
export const EXPORTED = ALL_FACTS.filter((f) => !OWN_COLUMNS.has(f.id));

/** Kinds of lines of the timeline that can be chosen. `whats` are the names an event is saved under. */
export const KINDS = [
  { group: 'Main things', kinds: [
    { id: 'place', name: 'Places' }, { id: 'craft', name: 'Vehicles you took and left' }, { id: 'money', name: 'Money' }, { id: 'contract', name: 'Contracts you started tracking' }, { id: 'life', name: 'Deaths and spawns', whats: ['spawn', 'dead', 'respawn', 'downed'] },
    { id: 'jump', name: 'Quantum travel' }, { id: 'crime', name: 'CrimeStat changes' },
  ] },
  { group: 'Flying and fighting', kinds: [
    { id: 'landing', name: 'Landings and take-offs', whats: ['landed', 'takeoff'] }, { id: 'warnings', name: 'Missile warnings and hits', whats: ['missile', 'hit'] }, { id: 'damage', name: 'Shields lost and hull damage', whats: ['shields', 'hull'] },
    { id: 'seat', name: 'Gunner and crew seats, zero-G' }, { id: 'work', name: 'Modes, such as mining or scanning' },
  ] },
  { group: 'Everything else', kinds: [
    { id: 'progress', name: 'Contract progress', whats: ['progress', 'closed'] }, { id: 'task', name: 'Each objective' }, { id: 'shard', name: 'Shard changes' }, { id: 'law', name: 'Jurisdictions' }, { id: 'zone', name: 'Armistice zones' },
    { id: 'body', name: 'Low health and intoxication' }, { id: 'rules', name: 'Game mode' }, { id: 'universe', name: 'Universe clock beside each line' },
  ] },
];
const BY_WHAT = new Map(KINDS.flatMap((g) => g.kinds).flatMap((k) => (k.whats ?? [k.id]).map((w) => [w, k.id])));
/** Which choice an event belongs to, or null for one that nobody can hide. Older ones have only their words, always the same ones. */
export function kindIdOf(e) {
  if (e.money) return 'money';
  if (e.what) return BY_WHAT.get(e.what) ?? null;
  if (/^(Took control of|Left the controls of) /.test(e.text)) return 'craft';
  return e.text.startsWith('Arrived: ') ? 'place' : e.text.startsWith('Tracking contract: ') ? 'contract' : ['Spawned', 'Died', 'Respawned', 'Incapacitated'].includes(e.text) ? 'life' : null;
}

/** The three choices. Each has groups of { id, name }, and what is on until the player says otherwise. */
export const PARTS = {
  list: { name: 'List', about: 'What each session shows in the list. Its vehicles and the time it began are always there.',
    groups: [{ group: 'In the row', items: [{ id: 'note', name: 'Your note' }, { id: 'unsorted', name: 'Money to sort' }, ...FACTS[0].facts.filter((f) => f.id !== 'ships')] }, ...FACTS.slice(1).map((g) => ({ group: g.group, items: g.facts }))],
    usual: ['note', 'unsorted', 'played', 'net', 'places'] },
  session: { name: 'Session', about: 'What you see when you open a session. A fact that was not recorded is left out.',
    groups: [{ group: 'Sections', items: [{ id: 'note', name: 'Note' }, { id: 'money', name: 'Money' }, { id: 'timeline', name: 'Timeline' }] }, ...FACTS.map((g) => ({ group: g.group, items: g.facts }))],
    usual: ['note', 'money', 'timeline', ...STRIP, 'ships', 'places', 'contracts', 'shard'] },
  timeline: { name: 'Timeline', about: 'Which lines the timeline has. Everything is saved, also what you hide here.',
    groups: KINDS.map((g) => ({ group: g.group, items: g.kinds })),
    usual: ['place', 'craft', 'money', 'contract', 'life', 'jump', 'crime'] },
};
/** Only what differs from usual is saved, so that a later version can add things: { list: {id: true | false}, session: {}, timeline: {} }. */
export function cleanView(raw) {
  return Object.fromEntries(Object.keys(PARTS).map((part) => [part, Object.fromEntries((isObject(raw?.[part]) ? Object.entries(raw[part]) : []).filter(([id, on]) => /^[a-z][a-z0-9-]{0,39}$/.test(id) && typeof on === 'boolean').slice(0, 300))]));
}
/** Whether something is on show. */
export const shows = (view, part, id) => (Object.hasOwn(view?.[part] ?? {}, id) ? view[part][id] : PARTS[part].usual.includes(id));
/** The view with one thing, or everything, switched. on null: as usual. */
export function choose(view, part, on, ids = PARTS[part].groups.flatMap((g) => g.items.map((i) => i.id))) {
  const next = cleanView(view);
  for (const id of ids) if (on === null || on === PARTS[part].usual.includes(id)) delete next[part][id]; else next[part][id] = on;
  return next;
}
/** The Live page has the lines that are usual in the Logbook, whatever is chosen there. */
export const usualEvent = (e) => { const id = kindIdOf(e); return id === null || PARTS.timeline.usual.includes(id); };

/** The facts of a session for its row in the list, shortened. */
export const listFacts = (s, view) => ALL_FACTS.filter((f) => !['played', 'net', 'places', 'ships'].includes(f.id) && shows(view, 'list', f.id)).map((f) => [f.name, f.say(s)]).filter(([, text]) => text != null).map(([name, text]) => `${name}: ${text}`);
export const shortPlaces = (s) => some(s.places, 2);

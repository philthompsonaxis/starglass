// Views the player makes: a grid of squares, as many as suit the shape of the screen, that holds buttons, readings and features.
// No page code here: the server uses this to check what it saves, board-view.js draws it, builder.js changes it.
// Saved as { name, shape, pieces: [{ p: piece id, s: size, x, y }] }: the shape it was made on and where everything is there.
// layouts: { [shape]: pieces } has the shapes the player arranged by hand as well. Which pieces a view has is the same on every
// shape: whatever is in any of these lists (piecesOf). Place and size belong to one shape. Never rename an id: saved views hold them.
import { PAGES } from './pages.js';
import { VIEWS, DECK_CONTROLS, SCREEN_KEYS, PILOT, DRIVE_KEYS, HOVER_KEYS, controlFor } from './mfd.js';
import { PIECES as SWAPS } from './slots.js';
import { POWER, WEAPONS, QUANTUM } from './panels.js';
import { PARTS } from './status.js';
import { BODY, JOB, MONEY } from './mobi.js';
import { SENSORS } from './jobs.js';
import { DASH, word } from './format.js';
import { READY } from './checklist-rules.js';
import { arrange, enlarge } from './arrange.js';
import { boxesOf, centred } from './ready-shapes.js';

/** Columns by rows. Never rename one: saved views hold them. */
export const SHAPES = { wide: [8, 4], tall: [4, 8], classic: [8, 6], classicTall: [6, 8], square: [6, 6], ultra: [12, 4], ultraTall: [4, 12], bar: [16, 4], barTall: [4, 16] };
export const SHAPE_NAMES = { wide: 'Wide', tall: 'Upright', classic: 'Classic 4:3', classicTall: 'Classic 4:3, upright', square: 'Square', ultra: 'Ultrawide', ultraTall: 'Ultrawide, upright', bar: 'Long bar', barTall: 'Long bar, upright' };
/** Pieces in one view: a small one on every square of the longest bar. */
export const MOST = 64;
/** Characters of a request that saves a view: 64 pieces on every shape. */
export const MAX_VIEW = 100000;
/** What a button can be: any control in any of these. A reading has the first two. Everything else has one size of its own. */
export const SIZES = { small: [1, 1], medium: [2, 1], large: [2, 2] };
export const SIZE_NAMES = { small: 'Small', medium: 'Medium', large: 'Large', fixed: 'One size', full: 'Whole list', compact: 'Next step' };
const READ_SIZES = { small: SIZES.small, medium: SIZES.medium };

const GROUPS = { flight: 'Flight', power: 'Power', weapons: 'Weapons', quantum: 'Quantum and calls', mining: 'Mining', salvage: 'Salvage', scanning: 'Scanning', ship: 'Doors, crew and exit', pilot: 'On foot', config: 'Settings' };
const CHARGED = SCREEN_KEYS.scanning.find((k) => k.hold);
/** A checklist by its piece id, view.list.<id>. Those of the player come and go, so every id has a size, also one the server or this page has not heard of. */
const LIST = /^view\.list\.[a-z0-9]{2,12}$/; const LIST_SIZES = { full: [4, 4], compact: [4, 2] };
const listPiece = (id, label) => ({ id, type: 'list', group: 'Checklists', label, sizes: LIST_SIZES });
const all = new (class extends Map { get(id) { return super.get(id) ?? (typeof id === 'string' && LIST.test(id) ? listPiece(id, 'Deleted checklist') : undefined); } })();
const add = (id, piece) => { if (!all.has(id)) all.set(id, { id, ...piece }); };

// ---- features: a picture or a list, always the same number of squares ----
const feature = (name, label, w, h, more = {}) => add(`view.${name}`, { type: 'feature', group: 'Features', label, sizes: { fixed: [w, h] }, ...more });
feature('ship', 'Ship and shields', 4, 4); feature('compass', 'Compass', 4, 3); feature('lights', 'Warning lights', 4, 1); feature('power', 'Power diagram', 4, 4);
feature('guns', 'Guns', 4, 4); feature('trip', 'Quantum trip', 4, 4); feature('scanner', 'Scan button with timer', 4, 4); feature('hover', 'Height and drift', 4, 4);
feature('tools', 'Salvage tools', 4, 4); feature('drive', 'Driving panel', 4, 4); feature('vitals', 'Health, oxygen, food and water', 4, 2);
feature('contract', 'Tracked contract', 4, 2); feature('needs', 'Ready for a jump', 2, 2); feature('where', 'Where you are', 4, 1); feature('wallet', 'Wallet', 4, 2, { money: true });

// ---- checklists: "now" picks the list for what the player is doing ----
/** lists: { id: { name } }, all there are now. Called again when the player has changed them. */
export function setLists(lists) {
  for (const id of [...all.keys()]) if (LIST.test(id)) all.delete(id);
  all.set('view.list.now', listPiece('view.list.now', 'The list for what you are doing')); for (const [id, { name }] of Object.entries(lists)) all.set(`view.list.${id}`, listPiece(`view.list.${id}`, name));
}
setLists(READY);

// ---- readings ----
const reading = (id, group, [label, read], more = {}) => add(`read.${id}`, { type: 'read', group: `Readings: ${group}`, label, read, sizes: READ_SIZES, ...more });
for (const [id, p] of Object.entries(SWAPS)) if (p.type === 'read') reading(id.slice(5), ['health', 'oxygen', 'outside'].includes(id.slice(5)) ? 'you' : 'craft', [id === 'read.quantum' ? 'Quantum fuel' : p.label, p.read]);
['pwr', 'cool', 'running'].forEach((id, i) => reading(id, 'craft', i < 2 ? [`${POWER[i][0]} warning`, POWER[i][1]] : POWER[i]));
reading('guns', 'craft', ['Guns ready', WEAPONS[0][1]]); reading('master', 'craft', ['Ship mode', WEAPONS[1][1]]); reading('sensors', 'craft', SENSORS);
reading('mode', 'craft', ['Mode', (f) => { const m = f.me?.mode; return [m === 'quantum_navigation' ? 'Quantum' : word(m), '']; }]);
reading('drive', 'trip', ['Quantum drive', QUANTUM[0][1]]); reading('distance', 'trip', QUANTUM[2]); reading('arrival', 'trip', QUANTUM[3]);
['gear', 'doors', 'locks', 'lights'].forEach((id, i) => reading(id, 'craft', PARTS[i]));
['heart', 'body', 'outdoors', 'air', 'radiation', 'crime'].forEach((id, i) => { if (id !== 'outdoors') reading(id, 'you', id === 'body' ? ['Body heat', BODY[i][1]] : BODY[i]); });
['objectives', 'time'].forEach((id, i) => reading(id, 'contract', JOB[i]));
['earned', 'hourly', 'played', 'deaths'].forEach((id, i) => reading(id, 'session', MONEY[i], i < 2 ? { money: true } : {}));
for (const c of Object.values(VIEWS.config.tabs).flat().filter((d) => !d.action)) {
  reading(`set.${c.label.toLowerCase().replace(/[^a-z]+/g, '-')}`, 'settings', [c.label, (f) => { const v = c.state(f); return v ? [v[0] ? 'On' : 'Off', ''] : [DASH, '']; }]);
}

// ---- buttons: every command the screens can press, under the name the game gives it ----
const LONGER = { v_power_toggle: 'Main power', v_power_toggle_thrusters: 'Engine power', v_power_toggle_weapons: 'Weapon power', v_power_toggle_shields: 'Shield power' };
function button(def, group) {
  const { state, icon } = controlFor(def.action);
  add(`key.${def.action}`, { type: 'key', group: `Buttons: ${GROUPS[group]}`, label: LONGER[def.action] ?? def.label, sizes: SIZES, def: { ...def, label: LONGER[def.action] ?? def.label, state: def.state ?? state, icon: def === CHARGED ? icon : undefined } });
}
for (const [group, page] of Object.entries(PAGES)) for (const def of page.keys) button(def, group);
for (const def of Object.values(VIEWS.config.tabs).flat()) if (def.action) button(def, 'config');
for (const def of SCREEN_KEYS.scanning) if (def !== CHARGED) button(def, 'scanning');
for (const def of DECK_CONTROLS) button(def, 'ship');
add('key.v_invoke_ping.charged', { type: 'key', group: `Buttons: ${GROUPS.scanning}`, label: 'Charged ping', sizes: SIZES, def: { ...CHARGED, label: 'Charged ping', note: undefined } });

/** Every piece by its id: { id, type, group, label, sizes }, with def for a button and read for a reading. */
export const CATALOGUE = all;
export const keyId = (def) => (def.hold && def.action === CHARGED.action ? 'key.v_invoke_ping.charged' : `key.${def.action}`);

// ---- placing ----
/** How many squares a placed piece takes: [w, h], or null for a piece or size this version does not know. */
export const sizeOf = ({ p, s }) => { const sizes = all.get(p)?.sizes; return sizes && Object.hasOwn(sizes, s) ? sizes[s] : null; };
const boxOf = (one) => { const z = sizeOf(one); return z && { x: one.x, y: one.y, w: z[0], h: z[1] }; };
/** True when nothing in pieces is in the way of one, and it is inside the grid. */
export function fits(shape, pieces, one) {
  const [cols, rows] = SHAPES[shape]; const a = boxOf(one);
  if (!a || a.x < 0 || a.y < 0 || a.x + a.w > cols || a.y + a.h > rows) return false;
  return !pieces.some((other) => { const b = boxOf(other); return b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; });
}
/** The first free place for a piece, from the top left, or null when there is none. */
export function place(shape, pieces, { p, s }) {
  const [cols, rows] = SHAPES[shape];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const one = { p, s, x, y }; if (fits(shape, pieces, one)) return one; }
  return null;
}
/**
 * The pieces after number i is put at (x, y), or given another size there. What is in the way moves to the nearest free place.
 * null when there is no room for that.
 */
export function moved(shape, pieces, i, change) {
  const one = { ...pieces[i], ...change }; const size = sizeOf(one); if (!size) return null;
  const [cols, rows] = SHAPES[shape]; one.x = Math.max(0, Math.min(cols - size[0], one.x)); one.y = Math.max(0, Math.min(rows - size[1], one.y));
  const out = pieces.map(() => null); out[i] = one; const done = () => out.filter(Boolean); const homeless = [];
  pieces.forEach((p, n) => { if (n === i) return; if (!sizeOf(p) || fits(shape, [one], p)) out[n] = p; else homeless.push(n); });
  const area = (n) => { const [w, h] = sizeOf(pieces[n]) ?? [0, 0]; return w * h; };
  for (const n of homeless.sort((a, b) => area(b) - area(a))) {
    const p = pieces[n]; let best = null; let near = Infinity;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const d = (x - p.x) ** 2 + (y - p.y) ** 2; if (d < near && fits(shape, done(), { ...p, x, y })) { best = { ...p, x, y }; near = d; } }
    if (!best) return null; out[n] = best;
  }
  return out;
}
/** The pieces that can be shown: known here, and not on top of one before them. */
export const usable = ({ shape, pieces }) => pieces.reduce((out, one) => (fits(shape, out, one) ? [...out, one] : out), []);
const ON_FOOT = new Set(['view.vitals', 'view.contract', 'view.where', 'view.wallet']); const FOOT_GROUPS = ['Readings: you', 'Readings: contract', 'Readings: session', `Buttons: ${GROUPS.pilot}`];
/** True for a view with something in it that works outside a vehicle. */
export const onFoot = (pieces) => pieces.some(({ p }) => ON_FOOT.has(p) || all.get(p)?.type === 'list' || FOOT_GROUPS.includes(all.get(p)?.group));
// ---- shapes of screens ----
/** Width by height of the screens a shape is for. */
const LOOKS = { wide: 16 / 9, tall: 9 / 16, classic: 4 / 3, classicTall: 3 / 4, square: 1, ultra: 21 / 9, ultraTall: 9 / 21, bar: 3.8, barTall: 1 / 3.8 };
const TURNED = { wide: 'tall', classic: 'classicTall', ultra: 'ultraTall', bar: 'barTall' }; for (const [a, b] of Object.entries(TURNED)) TURNED[b] = a;
const TITLE = 48; // pixels of height for the title bar and the edges
const LONG = 84; const SHORT = 60; // pixels a square needs along the long and the short side of the screen, for a finger and for a word
const LESS = { wide: 0.7, tall: 0.7 }; // phones: these grids have the largest squares, so they may go lower than the others
const KEEP = 0.06; // how much nearer another shape must be before a screen changes over
const isShape = (s) => typeof s === 'string' && Object.hasOwn(SHAPES, s);
/** The sides of one square: [along the long side of the screen, along the short one]. */
function square(shape, width, height) { const [cols, rows] = SHAPES[shape]; const s = [width / cols, (height - TITLE) / rows]; return width >= height ? s : s.reverse(); }
/** The shape for a screen of this size: the nearest proportion whose squares are large enough to press. now: the one it has, so that it does not change back and forth. */
export function shapeFor(width, height, now = null) {
  if (!(width > 0 && height > 0)) return 'wide';
  const far = (s) => Math.abs(Math.log(width / height / LOOKS[s])) - (s === now ? KEEP : 0); const side = (s) => Math.min(...square(s, width, height));
  const names = Object.keys(SHAPES); const ok = names.filter((s) => { const [a, b] = square(s, width, height); const less = (LESS[s] ?? 1) * (s === now ? 1 - KEEP : 1); return a >= LONG * less && b >= SHORT * less; });
  return ok.length ? ok.reduce((a, b) => (far(b) < far(a) ? b : a)) : names.reduce((a, b) => (side(b) > side(a) ? b : a)); // a very small screen: the largest squares there are
}
/** The shape a numbered screen uses. wished: what the player said it is, or null. Held the other way up it is that shape turned; a phone standing in for a large screen gets its own. */
export function shapeOn(width, height, { wished = null, now = null } = {}) {
  if (!isShape(wished)) return shapeFor(width, height, now);
  const [cols, rows] = SHAPES[wished]; let shape = wished;
  if (cols !== rows && width > 0 && height > 0) {
    if (Math.abs(Math.log(width / height)) < KEEP && now === TURNED[wished]) shape = now; else if (width >= height !== cols > rows) shape = TURNED[wished];
  }
  const [a, b] = square(shape, width, height); return a >= LONG * 0.7 && b >= SHORT * 0.7 ? shape : shapeFor(width, height, now);
}

// ---- one view on every shape ----
/** What of list is not in have. The same piece can be in a view twice. */
function lacking(list, have) {
  const n = new Map(); for (const { p } of have) n.set(p, (n.get(p) ?? 0) + 1);
  return list.filter(({ p }) => { const left = n.get(p) ?? 0; if (left) n.set(p, left - 1); return !left; });
}
/** Every piece of a view, once, whatever shape it has a place on. spare: those that have one nowhere. */
export function piecesOf({ pieces = [], layouts, spare }) { const out = [...pieces]; for (const list of [...Object.values(layouts ?? {}), spare ?? []]) out.push(...lacking(list, out)); return out; }
const SMALLER = ['large', 'medium', 'small'];
/** Puts what has no place yet in the free squares, smaller if that is the only way. { pieces, left } */
export function fill(shape, pieces, waiting) {
  const out = [...pieces]; const left = [];
  for (const one of waiting) {
    const sizes = [one.s, ...SMALLER.slice(SMALLER.indexOf(one.s) + 1).filter((s) => SMALLER.includes(one.s) && sizeOf({ p: one.p, s }))];
    const at = sizes.map((s) => place(shape, out, { p: one.p, s })).find(Boolean); if (at) out.push(at); else left.push(one);
  }
  return { pieces: out, left };
}
/**
 * A view on one shape: { pieces, left, hand, cols, rows }. hand: the player arranged it. Otherwise it is made from the most similar shape
 * that has been arranged, and cols and rows are the squares it needs: the rest is not drawn, so it fills the screen. left: known pieces without room.
 */
export function layoutOf(view, shape) {
  const lists = { ...view.layouts, [view.shape]: view.pieces }; const all = piecesOf(view).filter(sizeOf); const [cols, rows] = SHAPES[shape];
  if (Object.hasOwn(lists, shape)) { const own = usable({ shape, pieces: lists[shape] }); return { ...fill(shape, own, lacking(all, own)), hand: true, cols, rows }; }
  const far = (s) => Math.abs(Math.log(LOOKS[s] / LOOKS[shape])); const known = Object.keys(lists).filter(isShape);
  const from = known.reduce((a, b) => (a !== null && far(a) < far(b) + (b === view.shape ? 0.01 : 0) ? a : b), null);
  const base = from ? usable({ shape: from, pieces: lists[from] }) : view.pieces.filter(sizeOf);
  const start = [...base, ...lacking(all, base).map((one) => ({ ...one, y: one.y + 100 }))]; // what has no place there comes last
  return { ...arrange(start, SHAPES[shape], sizeOf), hand: false };
}
/** The pieces of a view on another shape, or null when they do not all fit. */
export function turned(view, shape) { const { pieces, left } = layoutOf(view, shape); return left.length ? null : pieces; }
/** The view after its pieces on one shape have changed, or with pieces null after that shape goes back to the automatic arrangement. Nothing in the view is lost. */
export function withLayout(view, shape, pieces) {
  const next = { ...view, layouts: { ...view.layouts } }; delete next.spare;
  if (shape === view.shape) next.pieces = pieces ?? view.pieces; else if (pieces) next.layouts[shape] = pieces; else delete next.layouts[shape];
  const lost = lacking(piecesOf(view), piecesOf(next)); if (lost.length) next.spare = lost;
  return next;
}
/** The view without a piece, on every shape. nth: which one, when it is there more than once. */
export function without(view, p, nth = 0) {
  const most = piecesOf(view).filter((one) => one.p === p).length - 1;
  const cut = (list) => { const at = list.flatMap((one, i) => (one.p === p ? [i] : [])); const drop = at.length > most ? at[nth] ?? at.at(-1) : -1; return list.filter((_, i) => i !== drop); };
  return { ...view, pieces: cut(view.pieces), layouts: Object.fromEntries(Object.entries(view.layouts ?? {}).map(([s, list]) => [s, cut(list)])), ...(view.spare && { spare: cut(view.spare) }) };
}
/** The pieces of a ready-made view as a start on this shape. Buttons grow into the room there is. */
export const startOn = (shape, pieces) => (shape === 'wide' ? pieces : enlarge(pieces, SHAPES[shape], sizeOf, (one) => Object.keys(all.get(one.p)?.sizes ?? {})));

// ---- saving ----
const NAME_MAX = 30; const PIECE = /^(key|read|view)\.[a-z0-9][\w.-]{0,59}$/i; const isObject = (o) => Boolean(o) && typeof o === 'object' && !Array.isArray(o);
const SHAPE = /^[a-z][a-z0-9]{1,19}$/i; const LAYOUTS_MOST = 12; const FAR = 64; // a newer version may have shapes this one does not know
export const OWN_ID = /^my-[a-z0-9]{4,12}$/;
/** Why a changed view cannot be saved under its own id any more. What was made can still be saved as a new view. */
export const GONE = 'This view was deleted on the gaming PC.'; export const STALE = 'This view was changed on another screen.';
function checkPieces(raw, shape, saved) {
  if (!Array.isArray(raw) || raw.length > MOST) throw new Error(`A view holds up to ${MOST} pieces.`);
  const known = isShape(shape); const [cols, rows] = known ? SHAPES[shape] : [FAR, FAR]; const pieces = [];
  for (const one of raw) {
    const { p, s, x, y } = isObject(one) ? one : {};
    if (typeof p !== 'string' || !PIECE.test(p) || typeof s !== 'string' || !/^[a-z]{1,10}$/.test(s) || !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= cols || y >= rows) throw new Error('A piece of this view cannot be saved.');
    if (!saved && known && sizeOf({ p, s }) && !fits(shape, pieces, { p, s, x, y })) throw new Error('Two pieces of this view are in the same place.');
    pieces.push({ p, s, x, y });
  }
  return pieces;
}
/**
 * What the server keeps of a view, or an error that says what is wrong. A piece or a shape from a newer version is kept, and not shown here.
 * saved: it was saved before. Then pieces may overlap, as they can once this version knows a piece it did not, and a layout that cannot be read is left out.
 */
export function checkView(raw, { saved = false } = {}) {
  if (!isObject(raw)) throw new Error('That is not a view.');
  const name = String(raw.name ?? '').replace(/\s+/g, ' ').trim();
  if (!name || name.length > NAME_MAX) throw new Error(`Give the view a name of up to ${NAME_MAX} letters.`);
  if (typeof raw.shape !== 'string' || !SHAPE.test(raw.shape)) throw new Error('This view has no screen shape.');
  const view = { name, shape: raw.shape, pieces: checkPieces(raw.pieces, raw.shape, saved) }; const layouts = {};
  if (raw.layouts != null && !isObject(raw.layouts) && !saved) throw new Error('A layout of this view cannot be saved.');
  for (const shape of Object.keys(isObject(raw.layouts) ? raw.layouts : {}).filter((s) => s !== raw.shape).sort()) { // sorted, so that equal views are equal as text
    try { if (!SHAPE.test(shape) || Object.keys(layouts).length >= LAYOUTS_MOST) throw new Error('A layout of this view cannot be saved.'); layouts[shape] = checkPieces(raw.layouts[shape], shape, saved); } catch (err) { if (!saved) throw err; }
  }
  if (Object.keys(layouts).length) view.layouts = layouts;
  if (Array.isArray(raw.spare) && raw.spare.length) { try { view.spare = checkPieces(raw.spare, '', true); } catch (err) { if (!saved) throw err; } }
  return view;
}
/** True when two saved views have the same in the same places on every shape. */
export const sameView = (a, b) => { const text = ({ shape, pieces, layouts, spare }) => JSON.stringify([shape, pieces, layouts, spare]); return text(a) === text(b); };

// ---- the ready-made views ----
// They are on the grid too, on the screens as well as in the editor. So what a player starts to change looks the same as before.
const at = (p, s, x, y) => ({ p, s, x, y }); const reads = (...ids) => ids.map((id) => `read.${id}`); const keys = (defs) => defs.map(keyId);
/** Four readings, a feature, and up to eight buttons or more readings: how most views look. LOOSE: the sizes of fewer buttons, so that they fill their column. */
const LOOSE = { power: 'ssssmm', weapons: 'mmssss', salvage: 'ssssmm', scanning: 'ssmmss' };
const THREE = {
  status: [reads('hull', 'shields', 'decoys', 'noise'), 'ship', reads('boost', 'hydrogen', 'quantum', 'g', 'gear', 'doors', 'locks', 'lights')], power: [reads('pwr', 'cool', 'running', 'hydrogen'), 'power', keys(SCREEN_KEYS.power)],
  weapons: [reads('guns', 'master', 'decoys', 'noise'), 'guns', keys(SCREEN_KEYS.weapons)], quantum: [reads('drive', 'quantum', 'distance', 'arrival'), 'trip', keys(SCREEN_KEYS.quantum)],
  scanning: [reads('mode', 'sensors', 'speed', 'ground'), 'scanner', keys(SCREEN_KEYS.scanning)], mining: [reads('mode', 'shields', 'hull', 'hydrogen'), 'hover', keys(SCREEN_KEYS.mining)],
  salvage: [reads('mode', 'speed', 'shields', 'hull'), 'tools', keys(SCREEN_KEYS.salvage)], overview: [reads('g', 'climb', 'ground', 'hull'), 'compass', keys(PILOT)],
};
/** What was swapped with Edit gauges comes along: the last two readings and the last two buttons. */
function swapped(list, chosen, slots, type, kind) {
  const out = [...list]; if (out.length < 4) return out;
  slots.forEach((slot, i) => {
    const id = chosen?.[slot]; const p = typeof id === 'string' && Object.hasOwn(SWAPS, id) ? SWAPS[id] : null; if (p?.type !== type || !p.kinds.includes(kind)) return;
    const to = type === 'read' ? id : `key.${p.action}`; if (all.has(to) && !out.includes(to)) out[out.length - 2 + i] = to;
  });
  return out;
}
/** Buttons in the last two columns, one row after the other. sizes: s or m for each. */
function column(list, sizes = '') { let spot = 0; return list.map((p, i) => { const medium = sizes[i] === 'm'; const one = at(p, medium ? 'medium' : 'small', 6 + spot % 2, spot >> 1); spot += medium ? 2 : 1; return one; }); }
/** A ready-made view as pieces on the wide grid. kind: ship, ground or hover. chosen: this screen's swapped pieces of that view. tab: the open tab. */
export function recipe(name, { kind = 'ship', chosen = {}, tab = '' } = {}) {
  const k = (list) => swapped(list, chosen, ['c', 'd'], 'key', kind);
  if (name === 'overview' && kind !== 'ship') return [at('view.drive', 'fixed', 0, 0), ...k(keys(kind === 'hover' ? HOVER_KEYS : DRIVE_KEYS)).map((p, i) => at(p, 'medium', 4 + i % 2 * 2, i >> 1))];
  if (Object.hasOwn(THREE, name)) {
    const [r, middle, buttons] = THREE[name]; const left = swapped(r, chosen, ['a', 'b'], 'read', kind);
    if (name === 'quantum') return [...left.map((p, i) => at(p, 'medium', 0, i)), at('view.trip', 'fixed', 2, 0), at('view.needs', 'fixed', 6, 0), ...k(buttons).map((p, i) => at(p, 'medium', 6, 2 + i))];
    return [...left.map((p, i) => at(p, 'medium', 0, i)), ...(middle === 'compass' ? [at('view.lights', 'fixed', 2, 0), at('view.compass', 'fixed', 2, 1)] : [at(`view.${middle}`, 'fixed', 2, 0)]),
      ...column(k(buttons), LOOSE[name])];
  }
  if (name === 'pilot') return [at('view.vitals', 'fixed', 0, 0), at(tab === 'Wallet' ? 'view.wallet' : 'view.contract', 'fixed', 0, 2), at('view.where', 'fixed', 4, 0),
    ...reads('heart', 'body', 'outside', 'air', 'radiation', 'crime').concat(keys(VIEWS.pilot.keys)).map((p, i) => at(p, 'small', 4 + i % 4, 1 + (i >> 2)))];
  if (name === 'config') return keys(Object.values(VIEWS.config.tabs).flat().filter((d) => d.action)).map((p, i) => (i < 15 ? at(p, 'medium', i % 4 * 2, i >> 2) : at(p, 'small', 6 + i - 15, 3)));
  if (name === 'checklists') return [at('view.list.now', 'full', 0, 0), at('view.list.quantum', 'compact', 4, 0), at('view.list.landing', 'compact', 4, 2)];
  const list = k(keys(VIEWS[name]?.keys ?? []));
  if (name === 'comms') return [...list.map((p, i) => at(p, 'large', i % 2 * 2, (i >> 1) * 2)), at('view.where', 'fixed', 4, 0), at('view.contract', 'fixed', 4, 1), ...reads('speed', 'ground').map((p, i) => at(p, 'medium', 4 + i * 2, 3))];
  if (name === 'crew') return [...list.map((p, i) => at(p, 'large', i % 3 * 2, (i / 3 | 0) * 2)), ...reads('doors', 'locks', 'gear', 'lights').map((p, i) => at(p, 'medium', 6, i))];
  return list.map((p, i) => (i < 7 ? at(p, 'large', i % 4 * 2, (i >> 2) * 2) : at(p, 'medium', 6, i - 5))); // Ship Systems has nine
}
/** A ready-made view the way a saved one is, on this shape: for the screens and for the editor. */
export const readyView = (name, title, shape, options) => ({ name: title, shape, pieces: readyOn(shape, name, options) });
/** Its pieces there: by the maps of ready-shapes.js, or else arranged. */
function readyOn(shape, name, options) {
  const all = recipe(name, options); if (shape === 'wide') return all; const [cols, rows] = SHAPES[shape];
  const driving = name === 'overview' && (options?.kind ?? 'ship') !== 'ship'; const count = all.filter(({ p }) => p.startsWith('key.')).length;
  const kind = driving ? 'driving' : Object.hasOwn(THREE, name) && !['status', 'quantum'].includes(name) ? { 6: 'six', 8: 'eight' }[count] : name; const boxes = boxesOf(kind, shape, SHAPES[shape]);
  if (!boxes) return ['comms', 'crew', 'systems', 'checklists'].includes(name) && cols >= 8 && rows >= 4 ? centred(all, SHAPES[shape]) : startOn(shape, all);
  const next = { read: [...(name === 'pilot' ? 'rstuvw' : name === 'status' ? '1234abcdefgh' : '1234')], key: [...'abcdefghi'] };
  const NAMED = { 'view.where': 'W', 'view.vitals': 'V', 'view.contract': 'C', 'view.wallet': 'C', 'view.needs': 'n', 'view.list.now': 'X', 'view.list.quantum': 'Y', 'view.list.landing': 'Z' };
  return all.map(({ p }) => {
    const box = { ...boxes.get(NAMED[p] ?? next[p.split('.')[0]]?.shift() ?? 'F') }; if (p === 'view.lights') box.h = 1; if (p === 'view.compass') { box.y++; box.h--; }
    const s = Object.entries(CATALOGUE.get(p).sizes).find(([, [w, h]]) => w === box.w && h === box.h)?.[0]; return at(p, s, box.x, box.y);
  });
}
/** The pieces that Edit gauges can swap, by their place: the last two readings and the last two buttons. */
export function slotsOf(name, options) {
  if (['pilot', 'config', 'checklists'].includes(name)) return {};
  const all = recipe(name, options); const last = (type, [a, b]) => { const some = all.filter(({ p }) => p.startsWith(type)); return some.length < 4 ? {} : { [a]: some.at(-2).p, [b]: some.at(-1).p }; };
  return { ...(Object.hasOwn(THREE, name) && (name !== 'overview' || (options?.kind ?? 'ship') === 'ship') && name !== 'status' ? last('read.', ['a', 'b']) : {}), ...last('key.', ['c', 'd']), ...(name === 'status' ? { a: all[2].p, b: all[3].p } : {}) };
}
/** The pieces a view shows, as ids: for saying which screen has a button already. */
export const idsOf = (name, own, options) => (own?.[name] ? piecesOf(own[name]).map((one) => one.p) : recipe(name, options).map((one) => one.p));
export const ownNames = (own) => Object.fromEntries(Object.entries(own ?? {}).map(([id, v]) => [id, v.name]));

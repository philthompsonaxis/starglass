// Cockpits: which one a ship uses, the ready-made ones, the player's desk, and what goes on the arrows when a desk has
// fewer screens than a cockpit fills. No page code here: the server, the screens and the Screens page all use it.
import * as board from './board.js';
import { SITUATIONS, SCREENS, DEFAULTS } from './situations.js';

export const COCKPITS_MOST = 20;
export const SHIPS_MOST = 30; // per cockpit
export const NAME_MOST = 30;
export const COCKPIT_ID = /^cp-[a-z0-9]{4,12}$/; // no name an object already has, such as __proto__, can pass as one

// ---- ships ----
/** A ship is written down as its class name (DRAK_Cutlass_Black), or as words: "Cutlass" covers every ship with that word in its name. */
const wordsOf = (text) => String(text ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
/** How well an entry fits a craft: 0 is not at all. The class name goes before the name, and more words before fewer. */
export function fitOf(entry, craft) {
  if (!craft) return 0;
  if (same(entry, craft.className)) return 3000;
  if (same(entry, craft.name)) return 2000;
  const has = new Set([...wordsOf(craft.className), ...wordsOf(craft.name)]); const words = wordsOf(entry);
  return words.length && words.every((w) => has.has(w)) ? words.join('').length : 0;
}
/** The cockpit with an entry for this craft: { id, ship }, or null when it uses the normal one. */
export function matchFor(cockpits, craft) {
  let best = null; let most = 0;
  for (const [id, c] of Object.entries(cockpits)) for (const ship of c.ships ?? []) { const fit = fitOf(ship, craft); if (fit > most) { best = { id, ship }; most = fit; } }
  return best;
}
/** An entry in words for the player: a class name without its maker and lines. */
export const shipName = (entry) => entry.replace(/^[A-Z]{3,5}_(?=.)/, '').replace(/_+/g, ' ').trim();
/** Offered before the player has flown them. Words only, so that each covers every model. */
export const KNOWN_SHIPS = ['100i', '300i', '400i', '600i', 'Arrow', 'Aurora', 'Avenger', 'Buccaneer', 'C1 Spirit', 'C2 Hercules', 'Carrack', 'Caterpillar', 'Constellation', 'Corsair', 'Cutlass', 'Cutter', 'Cyclone', 'Freelancer', 'Fury', 'Gladius', 'Hammerhead', 'Hornet', 'Hull A', 'Hull C', 'Khartu-al', 'Merlin', 'MOLE', 'MPUV', 'Mustang', 'Nomad', 'Nox', 'Prospector', 'RAFT', 'Reclaimer', 'Redeemer', 'ROC', 'Sabre', 'Starfarer', 'Ursa', 'Vanguard', 'Vulture', 'Zeus'];

// ---- the ready-made cockpits ----
const KEYS = Object.keys(SITUATIONS);
const row = (...views) => Object.fromEntries(KEYS.map((s, i) => [s, views[i]]));
const MAIN = row('pilot', 'overview', 'overview', 'overview', 'overview', 'overview', 'overview');
// Situations in order: on foot, ship, ground, hover, mining, salvage, scanning. Only Mobi-Glass has something to show on
// foot, so the other screens keep their view there. The first screens hold what a player needs most in each situation.
const SECOND = row(null, 'weapons', 'weapons', 'weapons', 'mining', 'salvage', 'scanning');
const THIRD = row(null, 'status', 'status', 'status', 'status', 'status', 'status');
const FOURTH = row(null, 'power', 'comms', 'power', 'scanning', 'power', 'quantum');
const FIFTH = row(null, 'quantum', 'systems', 'comms', 'power', 'comms', 'power');
const SIXTH = row(null, 'comms', 'crew', 'systems', 'quantum', 'quantum', 'weapons');
export const READY = {
  one: { name: 'One screen', about: 'The Compass, and the tools of the job when you mine, salvage or scan.', rows: [row('pilot', 'overview', 'overview', 'overview', 'mining', 'salvage', 'scanning')] },
  two: { name: 'Two screens', about: 'The Compass stays. The second screen has shields and doors, or the tools of the job.', rows: [MAIN, row(null, 'status', 'weapons', 'status', 'mining', 'salvage', 'scanning')] },
  three: { name: 'Three screens', about: 'Compass, the state of your ship or the tools of the job, and quantum travel.', rows: [MAIN, row(null, 'status', 'weapons', 'status', 'mining', 'salvage', 'scanning'), row(null, 'quantum', 'status', 'weapons', 'status', 'status', 'status')] },
  four: { name: 'Four screens', about: 'The setup Star Glass starts with: Compass, Self Status, quantum travel and power.', rows: [1, 2, 3, 4].map((n) => DEFAULTS[n]) },
  six: { name: 'Six screens', about: 'Everything for flying in view, with scanning beside the mining laser.', rows: [MAIN, SECOND, THIRD, FOURTH, FIFTH, SIXTH] },
  nine: { name: 'Nine screens', about: 'Every view of the ship at once.', rows: [MAIN, SECOND, THIRD, FOURTH, FIFTH, SIXTH,
    row(null, 'scanning', 'scanning', 'scanning', 'comms', 'scanning', 'comms'), row(null, 'systems', 'power', 'crew', 'systems', 'systems', 'systems'), row(null, 'config', 'config', 'config', 'config', 'config', 'config')] },
  combat: { name: 'Combat', purpose: true, about: 'Guns and shields stay in view, whatever you do.', rows: [MAIN, row(null, 'weapons', 'weapons', 'weapons', 'weapons', 'weapons', 'weapons'), THIRD, row(null, 'power', 'comms', 'power', 'mining', 'salvage', 'scanning')] },
  mining: { name: 'Mining', purpose: true, about: 'Find the rock, fly there, and put the laser on the main screen.', rows: [
    row('pilot', 'overview', 'overview', 'overview', 'mining', 'salvage', 'scanning'), row(null, 'quantum', 'scanning', 'scanning', 'overview', 'overview', 'overview'), row(null, 'scanning', 'comms', 'status', 'scanning', 'status', 'quantum')] },
  salvage: { name: 'Salvage', purpose: true, about: 'The salvage tools on the main screen, and travel and scanning between wrecks.', rows: [
    row('pilot', 'overview', 'overview', 'overview', 'mining', 'salvage', 'scanning'), row(null, 'quantum', 'comms', 'comms', 'overview', 'overview', 'overview'), row(null, 'scanning', 'status', 'status', 'scanning', 'status', 'quantum')] },
  hauling: { name: 'Hauling', purpose: true, about: 'Travel, calls to the station, and lights, gear and doors.', rows: [
    MAIN, row(null, 'quantum', 'comms', 'comms', 'mining', 'salvage', 'scanning'), row(null, 'comms', 'status', 'status', 'status', 'status', 'quantum'), row(null, 'systems', 'systems', 'systems', 'comms', 'comms', 'status')] },
};
/** The screens of a ready-made cockpit, or of an empty one without a key. */
export const screensOf = (key) => Object.fromEntries(SCREENS.map((n) => [n, { views: { ...(READY[key]?.rows[n - 1] ?? row(...KEYS.map(() => null))) }, slots: {} }]));
/** What a screen of a cockpit showed at first: from is the ready-made one it began as. */
export const startOf = (from, n) => ({ ...(typeof from === 'string' && Object.hasOwn(READY, from) ? screensOf(from)[n].views : DEFAULTS[n]) });
/** The ready-made cockpit for a number of screens: the largest that is not larger. */
export const readyFor = (count) => ({ 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'four' })[count] ?? (count > 8 ? 'nine' : count > 5 ? 'six' : 'four');
/** How many screens a cockpit fills: up to the last one that shows something of its own. */
export const filled = (screens) => Math.max(0, ...SCREENS.filter((n) => Object.values(screens?.[n]?.views ?? {}).some(Boolean)));

// ---- fewer screens than the cockpit fills ----
/**
 * What the screens that are not on the desk would show now, shared out over those that are: { screen: [views] }.
 * The least important screen gets the first one, so that the main one is left alone the longest.
 */
export function onArrows(screens, desk, situation) {
  const real = (desk ?? []).map((d) => d.screen).sort((a, b) => a - b); const out = Object.fromEntries(real.map((n) => [n, []]));
  if (!real.length) return out;
  const viewOf = (n) => screens?.[n]?.views?.[situation] ?? null; const seen = new Set(real.map(viewOf)); let i = 0;
  for (const n of SCREENS) {
    const view = real.includes(n) ? null : viewOf(n); if (!view || seen.has(view)) continue;
    seen.add(view); out[real[real.length - 1 - (i++ % real.length)]].push(view);
  }
  return out;
}
/** The views in the order the arrows go through them: the screen's own, those of the missing screens, then the rest. */
export function arrowOrder(home, extra, all) {
  const first = [home, ...extra.filter((v) => v !== home)].filter((v) => all.includes(v));
  return extra.length ? [...first, ...all.filter((v) => !first.includes(v))] : all;
}

// ---- the order of the player ----
/** What the arrows start with: the views a pilot needs most, then the rest as they are listed. */
const COMMON = ['overview', 'status', 'quantum', 'power', 'weapons'];
/** order: the player's own, empty for the usual one. hidden: only in the menu, never on the arrows. skip: pass over what other open screens show. */
export const ARROWS = { skip: true, order: [], hidden: [] };
/** Every view of all, in the order of the player. A view that is newer than that order comes last. */
export function viewOrder(all, order = []) {
  const first = (order.length ? order : COMMON).filter((v) => all.includes(v));
  return [...first, ...all.filter((v) => !first.includes(v))];
}
/**
 * The views the arrows of one screen go through. now: the open view, home: the one the screen shows by itself; both are
 * always in it. extra: see onArrows(). elsewhere: what the other open screens are set to show.
 */
export function arrowPath({ now, home, extra = [], all, arrows, elsewhere = [] }) {
  const { skip, order, hidden } = { ...ARROWS, ...arrows }; const usual = viewOrder(all, order);
  const path = order.length ? usual : arrowOrder(home, extra, usual);
  const without = (gone) => path.filter((v) => v === now || v === home || !gone.includes(v));
  const some = without([...hidden, ...(skip ? elsewhere : [])]); if (some.length > 1) return some;
  const more = without(hidden); return more.length > 1 ? more : path; // arrows that do nothing look broken
}
/** What other open screens are set to show in a situation. open: the numbers of the open screens. */
export const shownElsewhere = (screens, open, screen, situation) => open.filter((n) => n !== Number(screen)).map((n) => screens?.[n]?.views?.[situation]).filter(Boolean);
/** What the server keeps of it. strict: anything wrong is an error; otherwise it is left out. */
export function checkArrows(raw, strict = true) {
  const list = (v) => Array.isArray(v) && v.length <= 100 && v.every((x) => typeof x === 'string' && /^[a-z][\w-]{0,39}$/i.test(x)) && new Set(v).size === v.length;
  const ok = raw && typeof raw === 'object' && typeof raw.skip === 'boolean' && list(raw.order) && list(raw.hidden);
  if (!ok) { if (strict) throw new Error('That is not an order of views.'); return structuredClone(ARROWS); }
  return { skip: raw.skip, order: [...raw.order], hidden: [...raw.hidden] };
}

// ---- the desk ----
/** Shapes in words and as they stand on a desk, width by height. A shape that is not here takes its grid. */
const LOOKS = {
  wide: ['Wide (16:9)', 16, 9], tall: ['Upright (9:16)', 9, 16], classic: ['Classic (4:3)', 12, 9], classicTall: ['Classic upright (3:4)', 9, 12], square: ['Square', 10, 10],
  ultra: ['Ultrawide (21:9)', 21, 9], ultraTall: ['Ultrawide upright', 9, 21], bar: ['Bar (32:9)', 32, 9], barTall: ['Bar upright', 9, 32],
};
export const shapes = () => Object.keys(board.SHAPES);
export const knowsShape = (shape) => typeof shape === 'string' && Object.hasOwn(board.SHAPES, shape);
export const shapeName = (shape) => (shape === null ? 'Automatic (its window)' : board.SHAPE_NAMES?.[shape] ?? LOOKS[shape]?.[0] ?? shape);
export function sizeOnDesk(shape) {
  if (Object.hasOwn(LOOKS, shape ?? 'wide')) return LOOKS[shape ?? 'wide'].slice(1);
  const [w, h] = board.SHAPES[shape] ?? [16, 9]; const k = 9 / Math.min(w, h); return [Math.round(w * k), Math.round(h * k)];
}
const FAR = 400; // how far a screen can stand from the corner
const GAP = 1;
const boxOf = (d) => { const [w, h] = sizeOnDesk(d.shape); return { x: d.x, y: d.y, w, h }; };
const clear = (a, b) => a.x >= b.x + b.w + GAP || b.x >= a.x + a.w + GAP || a.y >= b.y + b.h + GAP || b.y >= a.y + a.h + GAP;
/** Puts one screen as near as it can to where it was let go, without covering another. */
export function settleOn(desk, one) {
  const others = desk.filter((d) => d.screen !== one.screen).map(boxOf); const { w, h } = boxOf(one);
  // The nearest free place always touches another screen, or is the place itself.
  const xs = [one.x, ...others.flatMap((o) => [o.x + o.w + GAP, o.x - w - GAP])]; const ys = [one.y, ...others.flatMap((o) => [o.y + o.h + GAP, o.y - h - GAP])];
  let best = null; let near = Infinity;
  for (const x of xs) for (const y of ys) { const d = (x - one.x) ** 2 + (y - one.y) ** 2; if (d < near && others.every((o) => clear({ x, y, w, h }, o))) { best = { x, y }; near = d; } }
  return tidy([...desk.filter((d) => d.screen !== one.screen), { ...one, ...best }]);
}
/** In order of the number, with the first screen at the left and top edge. */
export function tidy(desk) {
  if (!desk.length) return [];
  const left = Math.min(...desk.map((d) => d.x)); const top = Math.min(...desk.map((d) => d.y));
  return desk.map((d) => ({ screen: d.screen, shape: d.shape, x: Math.min(FAR, d.x - left), y: Math.min(FAR, d.y - top) })).sort((a, b) => a.screen - b.screen);
}
/** A desk to begin with, in rows. */
export function startDesk(count) {
  const wide = count <= 3 ? count : count === 4 ? 2 : count <= 6 ? 3 : count <= 8 ? 4 : 3;
  return Array.from({ length: Math.min(9, count) }, (_, i) => ({ screen: i + 1, shape: null, x: (i % wide) * 17, y: Math.floor(i / wide) * 10 }));
}
/** One more screen, to the right of the last one, with the lowest number that is free. */
export function addScreen(desk) {
  const screen = SCREENS.find((n) => !desk.some((d) => d.screen === n)); if (!screen) return desk;
  const last = desk.at(-1); const x = last ? last.x + sizeOnDesk(last.shape)[0] + GAP : 0;
  return settleOn(desk, { screen, shape: null, x, y: last?.y ?? 0 });
}
/** What the server keeps of a desk. strict: anything wrong is an error, as in a request; otherwise it is left out, as from an older or newer file. */
export function checkDesk(raw, strict = true) {
  const bad = () => { if (strict) throw new Error('That is not a desk with 1 to 9 screens.'); };
  if (!Array.isArray(raw)) { bad(); return []; }
  const out = [];
  for (const one of raw.slice(0, strict ? undefined : 100)) {
    const { screen, shape = null, x, y } = one && typeof one === 'object' ? one : {};
    if (!SCREENS.includes(screen) || out.some((d) => d.screen === screen) || ![x, y].every((v) => Number.isInteger(v) && v >= 0 && v <= FAR)) { bad(); continue; }
    if (shape !== null && !knowsShape(shape)) bad();
    out.push({ screen, shape: knowsShape(shape) ? shape : null, x, y });
  }
  return out.sort((a, b) => a.screen - b.screen);
}

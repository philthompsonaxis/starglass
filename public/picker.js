// "What are you driving?" The game sends no data for ground vehicles, only a seat name, and not every name says which
// vehicle it is. Then the player can say. The answer changes only the look: it is never shown as something the game sent.
import { THEMES } from './themes.js';
import { el } from './shared.js';

/** Ground vehicles by maker, the makers known for them first. Every other maker offers only "Another vehicle". */
export const VEHICLES = {
  TMBL: ['Cyclone', 'Nova', 'Storm'],
  GRIN: ['MDC', 'MTC', 'PTV', 'ROC', 'ROC-DS', 'STV'],
  RSI: ['Lynx', 'Ursa'],
  ANVL: ['Ballista', 'Centurion', 'Spartan'],
  ARGO: ['ATLS', 'CSV-SM'],
  DRAK: ['Mule'],
};
export const OTHER = 'Another vehicle';
const KEY = 'driving'; // in localStorage: { seats: { seat: pick }, recent: [pick] }, a pick being { maker, name }
const SEATS = 50;
const RECENT = 4;

/** The makers in the order of the list: [code, maker's name, vehicles]. */
export const groups = (themes = THEMES) => [...new Set([...Object.keys(VEHICLES), ...Object.keys(themes)])]
  .filter((code) => code !== 'DEFAULT' && Object.hasOwn(themes, code)).map((code) => [code, themes[code].name, VEHICLES[code] ?? []]);

const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const clean = (p, themes) => (p && typeof p.maker === 'string' && p.maker !== 'DEFAULT' && Object.hasOwn(themes, p.maker) ? { maker: p.maker, name: VEHICLES[p.maker]?.includes(p.name) ? p.name : null } : null);
function load(store, themes) {
  let raw = null;
  try { raw = JSON.parse(store?.getItem(KEY)); } catch { /* unreadable: start again */ }
  const seats = Object.entries(raw?.seats ?? {}).map(([k, p]) => [k, clean(p, themes)]).filter(([, p]) => p);
  return { seats: new Map(seats), recent: (Array.isArray(raw?.recent) ? raw.recent : []).map((p) => clean(p, themes)).filter(Boolean).slice(0, RECENT) };
}
const seatOf = (craft) => craft.seatKey ?? '?'; // a seat without a name is remembered too
/** The game did not say who made it: only possible when the craft was told by its seat. */
function unknownMaker(craft, themes) {
  if (craft?.from !== 'seat') return false;
  const prefix = (craft.className ?? '').split('_')[0].toUpperCase();
  return !Object.values(themes).some((t) => t.makers.includes(prefix) || (craft.maker && t.match?.test(craft.maker)));
}

/** True when the player is driving something unknown and has not said what it is. */
export const needsPicker = (reading, themes = THEMES, store = storage()) =>
  Boolean(reading?.playing) && unknownMaker(reading.craft, themes) && !load(store, themes).seats.has(seatOf(reading.craft));

/**
 * The craft with the maker the player picked for this seat, or the craft exactly as it is.
 * picked is the maker's theme code. className stays null, since the game never gave one.
 */
export function pickedCraft(reading, themes = THEMES, store = storage()) {
  const craft = reading?.craft ?? null;
  if (!unknownMaker(craft, themes)) return craft;
  const pick = load(store, themes).seats.get(seatOf(craft));
  return pick ? { ...craft, maker: themes[pick.maker].title, name: craft.name ?? pick.name, picked: pick.maker } : craft;
}

/** Remembers the answer for this seat. pick: { maker, name }, or null to forget it. */
export function remember(craft, pick, themes = THEMES, store = storage()) {
  const { seats, recent } = load(store, themes);
  const p = clean(pick, themes);
  seats.delete(seatOf(craft)); // put back at the end, so the oldest go first
  if (p) seats.set(seatOf(craft), p);
  const next = p ? [p, ...recent.filter((r) => r.maker !== p.maker || r.name !== p.name)].slice(0, RECENT) : recent;
  try { store?.setItem(KEY, JSON.stringify({ seats: Object.fromEntries([...seats].slice(-SEATS)), recent: next })); } catch { /* storage is off or full: ask again next time */ }
}

/** Builds the picker for this craft inside host. onPick(pick) comes after it is remembered; onClose when it is put away. */
export function mountPicker(host, { craft, themes = THEMES, onPick = () => {}, onClose = () => {}, store = storage() }) {
  const key = (label, pick) => { const b = el('button', '', label); b.type = 'button'; b.onclick = () => { remember(craft, pick, themes, store); onPick(pick); }; return b; };
  const keys = (list) => { const d = el('div', 'pick-keys'); d.append(...list); return d; };
  const parts = [el('h2', '', 'What are you driving?'), el('p', '', 'The game does not say. Your answer changes only the look, and is remembered for this seat.')];
  const { recent } = load(store, themes);
  if (recent.length) { const s = el('section'); s.append(el('h3', '', 'Picked before'), keys(recent.map((p) => key(p.name ? `${themes[p.maker].name} ${p.name}` : `${themes[p.maker].name}: other`, p)))); parts.push(s); }
  for (const [code, name, vehicles] of groups(themes)) {
    const d = el('details'); d.name = 'pick-maker'; // one open at a time
    d.append(el('summary', '', name), keys([...vehicles.map((v) => key(v, { maker: code, name: v })), key(OTHER, { maker: code, name: null })]));
    parts.push(d);
  }
  const close = el('button', 'pick-close', 'Not now'); close.type = 'button'; close.onclick = () => onClose();
  parts.splice(2, 0, close);
  host.classList.add('pick-card');
  host.replaceChildren(...parts);
}

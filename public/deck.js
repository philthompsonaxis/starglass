// The full cockpits: a strip of readings, a middle section and two displays, or one display on a small screen.
// The layout says which pieces go where (layouts.js), the maker gives them their style (makers/).
import { arrow } from './arrows.js';
import { el, set, show, clamp } from './shared.js';
import { VIEWS, OVERVIEW, SELF, SCREEN_KEYS } from './mfd.js';
import { DASH, num, pct, altitude, distance, clock, word } from './format.js';
import { mobiGlass } from './mobi.js';
import { compassView } from './compass.js';
import { statusView } from './status.js';
import { scanScreen, miningScreen, salvageScreen } from './jobs.js';
import { powerScreen, weaponScreen, quantumScreen, followTrip } from './panels.js';
import { low } from './limits.js';
import { createKit, button, group, line, velocity } from './pieces.js';
import { LAYOUTS, layoutFor } from './layouts.js';
import { swapper } from './slots.js';
import { MAKERS } from './makers/index.js';
import { attempt, guarded } from './guard.js';
import { boardView } from './board-view.js';
import { CATALOGUE, piecesOf } from './board.js';
import { checklist } from './checklists.js';

const READ = {
  location: ['Location', (f) => f.me?.place ?? 'Unknown'],
  law: ['Law', (f) => `${f.me?.law ?? (f.me?.place ? 'None' : DASH)}${f.me?.armistice ? ', armistice' : ''}`],
  contract: ['Contract', (f) => f.contract?.title ?? 'None tracked'],
  objective: ['Objective', (f) => f.contract?.objective ?? DASH],
  distance: ['Distance', (f) => distance(f.vehicle?.jump?.distance)],
  eta: ['Arrival', (f) => clock(f.vehicle?.jump?.eta)],
  ground: ['Ground', (f) => altitude(f.vehicle?.groundHeight).join(' ')],
  speed: ['Speed', (f) => velocity(f.vehicle?.speed)],
  heart: ['Heart rate', (f) => `${num(f.vitals?.heartRate)} bpm`],
  outside: ['Outside', (f) => [`${num(f.outside?.temperature)} °C`, f.outside?.breathable == null ? null : f.outside.breathable ? 'air is safe' : 'helmet on'].filter(Boolean).join(', ')],
};
const vital = (label, name) => [label, (f) => f.vitals?.[name], name];
/** Label, reading, and the name in limits.js when it can be low. */
const BAR = {
  spool: ['Spool', (f) => f.vehicle?.jump?.spool], calibration: ['Calibration', (f) => f.vehicle?.jump?.calibration], fuel: ['Quantum fuel', (f) => f.vehicle?.quantumFuel, 'quantumFuel'],
  health: vital('Health', 'health'), oxygen: vital('Oxygen', 'oxygen'), food: vital('Food', 'hunger'), water: vital('Water', 'thirst'),
};
const HEADLINE = {
  scan: (f) => (!f.me?.mode ? DASH : f.me.mode === 'scanning' ? 'Scanning mode active' : 'Scanning mode off'),
  mode: (f) => (f.me?.mode ? `${word(f.me.mode)} mode` : DASH),
  quantum: (f) => { const q = f.vehicle?.jump; return q ? q.destination ?? word(q.state) : f.vehicle ? 'No quantum drive' : DASH; },
};

/** One line of the configuration list: the whole line is the touch target. */
function switchRow(def, wire) {
  const row = el(def.action ? 'button' : 'div', `row${def.action ? '' : ' fixed'}`); const sub = el('small');
  row.append(el('span', '', def.label), sub, el('i', 'switch'));
  if (def.action) return { node: row, update: wire(row, def, sub, { needsState: true, quiet: true }) };
  return { node: row, update: (f) => { const v = f && def.state(f); row.classList.toggle('on', Boolean(v?.[0])); row.classList.toggle('none', !v); row.classList.toggle('unsent', !v); set(sub, v ? 'Display only' : f ? 'Not fitted' : ''); } };
}
function bar([label, read, limit]) {
  const node = el('div', 'mbar'); const track = el('i'); const val = el('b');
  node.append(el('span', '', label), track, val);
  return { node, update: (f) => { const v = f && read(f); node.classList.toggle('warn', Boolean(limit) && low(limit, v)); track.style.setProperty('--v', clamp(v)); set(val, v == null ? DASH : `${pct(v)}%`); } };
}

function powerView(v, wire) {
  const cols = group('pcols', v.columns.map((d) => { const b = button(d, wire, 'pcol'); b.node.prepend(el('i')); return b; }));
  const stat = group('pstat', v.status.map((d) => { const n = el('div', 'line'); const val = el('b'); n.append(el('span', '', d.label), val); return { node: n, update: (f) => { const r = f && d.state(f); set(val, r ? (r[0] ? 'Online' : 'Offline') : DASH); n.classList.toggle('off', Boolean(r && !r[0])); } }; }));
  return group('power', [stat, cols]);
}

/** A made-up craft for makers without a drawing of their own. */
const SPARE = MAKERS.find((m) => m.cockpit?.craft)?.cockpit.craft;

const ALL = { ...VIEWS, overview: OVERVIEW };
const compact = () => document.documentElement.hasAttribute('data-compact');
/** Views with a layout of their own when they fill a screen. */
const OWN = { power: powerScreen, weapons: weaponScreen, quantum: quantumScreen, scanning: scanScreen, mining: miningScreen, salvage: salvageScreen };
/** Views that hold little else than readings of the vehicle: without those they show what the game does send. */
const NEEDS_VEHICLE = new Set(['config', 'power', 'status', 'quantum', 'mining']);
/** One projected display with a title bar and arrows. */
function display({ kit, layout, craft, swap, own: mine }, side, view, change, single) {
  const { wire } = kit; const made = mine?.(view.split(':')[0]);
  const [name, wanted] = view.split(':'); const mobi = !made && name === 'pilot' && compact(); const own = !made && compact() && OWN[name]; const v = made ? { title: made.name } : mobi || own ? { title: ALL[name].title } : ALL[name];
  const node = el('section', `mfd ${side}`); node.dataset.view = name; node.dataset.slot = side; const heading = !made && name === 'overview' ? layout.overview.title : v.title; node.setAttribute('aria-label', heading);
  const body = el('div', 'mbody'); const parts = [];
  const add = (make) => attempt(`view ${name}`, () => { const p = guarded(`view ${name}`, make()); body.append(p.node); parts.push(p); });
  if (made) add(() => boardView(made, { kit, layout, craft, open: (to) => single?.open(to) }));
  if (v.tabs) {
    const strip = el('div', 'mtabs'); const names = Object.keys(v.tabs); let open = null; const rows = el('div', 'rows'); let current = null;
    const pick = (t) => { open = t; current = group('rowlist', v.tabs[t].map((d) => switchRow(d, wire))); rows.replaceChildren(current.node); for (const b of strip.children) b.setAttribute('aria-pressed', b.textContent === t); };
    strip.append(...names.map((t) => { const b = el('button', '', t); b.onclick = () => { pick(t); change(0, `${name}:${t}`); }; return b; }));
    pick(names.includes(wanted) ? wanted : names[0]);
    body.append(strip, rows); parts.push(guarded(`view ${name}`, { node: rows, update: (f) => current.update(f) }));
  }
  if (mobi) add(() => mobiGlass(ALL.pilot.keys.map((d) => ({ ...button(d, wire), action: d.action })), wanted, (t) => change(0, `${name}:${t}`)));
  if (own) add(() => own(swap.keys(SCREEN_KEYS[name]).map((d) => ({ ...button(d, wire), action: d.action, icon: d.icon })), wire, swap.reads));
  if (v.middle && layout.overview.piece) add(() => kit.piece(layout.overview.piece, { ...layout.overview.options, keys: swap.keys(layout.overview.keys) }));
  else if (v.middle) {
    const own = Object.fromEntries(Object.entries(layout.compass).filter(([, p]) => p).flatMap(([place, [piece, options]]) => attempt(piece, () => [[place, kit.piece(piece, { ...options, keys: [] })]], () => [])));
    add(() => compassView(own.pad ? [] : swap.keys(layout.overview.keys).map((d) => ({ ...button(d, wire), action: d.action })), (to) => (single ? single.open(to) : change(0, to, true)), own, swap.reads));
  }
  if (v.lists) add(() => checklist('now', 'view'));
  if (v.headline) { const h = el('h3', 'headline'); body.append(h); parts.push(guarded(`view ${name}`, { node: h, update: (f) => set(h, f ? HEADLINE[v.headline](f) : DASH) })); }
  if (v.columns) add(() => powerView(v, wire));
  if (v.guns) add(() => kit.piece('guns'));
  if (v.silhouette) add(() => compact() ? statusView(swap.keys(SELF).map((d) => ({ ...button(d, wire), action: d.action })), craft.body, swap.reads) : kit.piece('self', { craft }));
  if (v.bars) add(() => group('mbars', v.bars.map((k) => bar(BAR[k]))));
  if (v.readouts) add(() => group('lines', v.readouts.map((k) => line(READ[k]))));
  if (v.keys) add(() => { const g = group('mkeys', swap.keys(v.keys).map((d) => button(d, wire))); g.node.style.setProperty('--n', v.keys.length === 4 ? 2 : 3); return g; });
  const known = !made && NEEDS_VEHICLE.has(name) && layout.overview.piece ? attempt('known', () => kit.piece('known', { keys: layout.keys })) : null;
  if (known) add(() => known);
  let live = true; // the game sends readings of this vehicle; while there is no reading at all, what was true stays
  const foot = el('div', 'mtitle'); const back = el('button'); const next = el('button');
  const { theme } = document.documentElement.dataset; back.append(arrow(theme, true)); next.append(arrow(theme));
  back.setAttribute('aria-label', 'Previous display'); next.setAttribute('aria-label', 'Next display');
  back.onclick = () => (single ? single.step(-1) : change(-1)); next.onclick = () => (single ? single.step(1) : change(1));
  const title = el('h2', '', heading);
  if (single) { // tapping the title lists every view
    title.tabIndex = 0; title.setAttribute('role', 'button');
    title.onclick = single.menu; title.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) single.menu(); } };
  }
  foot.append(back, title, next);
  node.append(body, foot);
  return { node, update: (f, alert, session) => {
    if (f) live = Boolean(f.vehicle) || !f.craft;
    body.classList.toggle('bare', !live); body.classList.toggle('told', !live && Boolean(known));
    parts.forEach((p) => p.update(f, alert, session));
    if (single) { set(title, alert?.text ?? heading); foot.dataset.level = alert?.level ?? ''; } // the only place left for a warning
  } };
}

/**
 * The whole cockpit for one maker and one kind of vehicle. maker: a look from themes.js. kind: a layout's name.
 * wire(button, def, sub, opts) comes from screen.js and returns an updater. ask() opens "What are you driving?".
 * money(on) is told whether the balance is on show; only the Wallet page of Mobi-Glass has it.
 * own(name) gives a view the player made (board.js), with on: the shape of this screen, or null. drawn(board) is told the grid of each view as it is built, or null.
 * swaps(view) gives the player's own pieces in a view that fills a numbered screen, and null everywhere else.
 */
const FIXED = { reads: (r) => r, keys: (k) => k, places: [] };
export function createDeck(host, wire, { maker, kind = 'ship', money, ask, drawn = () => {}, swaps = () => null, own: mine = () => null }) {
  let parts = []; let page = null; let only = null; let nav = null; let screens = []; let picks = []; let last = []; let swap = FIXED;
  const layout = layoutFor(kind, maker, SPARE); const { craft } = layout; const kit = createKit({ wire, maker, layout: kind, craft, ask });
  const none = () => ({ node: el('div'), update() {} }); const middle = ([name, options]) => kit.piece(name, { ...options, keys: layout.keys });
  const strip = attempt(layout.strip, () => kit.piece(layout.strip), none); const mid = attempt('the middle', () => middle(layout.middle), () => attempt('the shared middle', () => middle(LAYOUTS[kind].middle), none)); mid.node.dataset.slot = 'middle';
  const off = el('p', 'doff'); const dash = el('div', 'dash'); const row = el('div', 'decks');
  dash.innerHTML = layout.dash; // written in the maker's own file, never anything from the game
  const extras = layout.extras.flatMap((e) => attempt(e, () => [kit.piece(e)], () => []));
  host.replaceChildren(dash, strip.node, ...extras.map((e) => e.node), row, off);
  const place = kind === 'ship' ? '' : `${kind}-`; // each layout remembers its own displays
  const valid = (v) => typeof v === 'string' && Object.hasOwn(compact() ? ALL : VIEWS, v.split(':')[0]);
  const slot = () => only ? `only:${only}` : `${place}${compact() ? 'panel' : 'deck'}:${page}`;
  const watchMoney = () => money(compact() && (mine(picks[0]) ? piecesOf(mine(picks[0])).some((one) => CATALOGUE.get(one.p)?.money) : picks[0] === 'pilot:Wallet'));
  const build = () => {
    watchMoney();
    const own = only && !mine(only) && swaps(only); swap = own ? swapper(kind, own) : FIXED;
    screens = picks.map((v, n) => display({ kit, layout, craft, swap, own: mine }, n ? 'right' : 'left', v, (by, exact, rebuild) => {
      if (exact) picks[n] = exact; else {
        const names = Object.keys(compact() ? ALL : VIEWS); let at = names.indexOf(picks[n].split(':')[0]);
        do at = (at + by + names.length) % names.length; while (names[at] === picks[1 - n]?.split(':')[0]); // never the same display twice
        picks[n] = names[at];
      }
      localStorage.setItem(slot(), picks.join());
      watchMoney();
      if (!exact || rebuild) { build(); api.update(...last); }
    }, only && nav));
    if (compact()) { row.replaceChildren(screens[0].node); parts = screens; } else { row.replaceChildren(screens[0].node, mid.node, screens[1].node); parts = [strip, ...extras, mid, ...screens]; }
    drawn(api.board());
  };
  const api = {
    /** The places of this view that the player can change, with their nodes. Only those that are on the screen. */
    places: () => swap.places.map((p) => ({ ...p, node: row.querySelector(`[data-slot=${p.slot}]`) })).filter((p) => p.node).sort((a, b) => a.slot.localeCompare(b.slot)),
    /** The pieces of a view the player made, with their nodes, and the grid they are on. */
    board: () => row.querySelector('.board'),
    /** Which tab of the view is open. */
    tab: () => picks[0]?.split(':')[1] ?? '',
    /** The title bar of the view that fills the screen. */
    bar: () => row.querySelector('.mtitle'),
    rebuild() { build(); api.update(...last); },
    /** One section on its own, whose arrows move the whole screen to another view. */
    single(name, controls) { only = name; nav = controls; const saved = localStorage.getItem(slot()) ?? ''; picks = [valid(saved) && saved.split(':')[0] === name ? saved : name]; build(); },
    open(name) { page = name; only = null; const n = compact() ? 1 : 2; const saved = (localStorage.getItem(slot()) ?? '').split(','); picks = saved.length === n && saved.every(valid) ? saved : n === 1 && layout.small[name] ? [layout.small[name]] : layout.presets[name].slice(0, n); build(); },
    update(reading, alert, message, session) { last = [reading, alert, message, session]; followTrip(reading); if (kind !== 'ship' && reading) for (const e of extras) show(e.node, reading.vehicle); show(off, message); set(off, message); row.classList.toggle('dim', Boolean(message)); parts.forEach((p) => p.update(reading, alert, session)); },
  };
  return api;
}

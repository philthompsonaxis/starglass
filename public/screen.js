import { $, el, set, show, fire, post, request, subscribe, stalled, holdFor } from './shared.js';
import { PAGES } from './pages.js';
import { INSTRUMENTS } from './instruments.js';
import { THEMES, themeFor } from './themes.js';
import { LAMPS } from './systems.js';
import { lamp } from './lamp.js';
import { Alerts, worst } from './alerts.js';
import { createBackdrop } from './backdrop.js';
import { createDeck } from './deck.js';
import { LAYOUTS } from './layouts.js';
import { SECTIONS } from './mfd.js';
import { say, beat, joinSpeakers, takeAlerts, takeSpeaker, reloadClips } from './voice.js';
import { createSwitcher, situationOf, firstView, DEFAULTS } from './situations.js';
import { arrowPath, onArrows, shownElsewhere } from './cockpits.js';
import { pickedCraft } from './picker.js';
import { createArtwork } from './artwork.js';
import { createScreenMenu } from './screen-menu.js';
import { keyLook, showKey } from './keys.js';
import { createEditor } from './edit.js';
import { changed } from './slots.js';
import { createBuilder } from './builder.js';
import { createLiving } from './living.js';
import { kindOf, joinModes } from './kinds.js';
import { takeLists } from './checklists.js';
import { readyView, shapeOn, piecesOf, idsOf, onFoot, OWN_ID } from './board.js';
import { namesIn } from './setup.js';
import { attempt, guarded, report } from './guard.js';
import { ARMED_MS, CALM_MS, pressGuard } from './press.js';

// Small panels (7 inch, up to 620 pixels on the short side) get one large display and a menu.
const small = matchMedia('(max-width:620px),(max-height:620px)');
// ?only=power fills the screen with that one section and nothing else.
// ?screen=2 is a numbered screen: the same, but it follows the setup of that screen (situations.js) and has a pin.
const query = new URLSearchParams(location.search);
/**
 * The Screens page, when it holds this one to show and change a view in (screens-page-frame.js). Only a page of this app can: see
 * frame-ancestors in server.js. Then this page has no feed of its own, makes no sound, moves nothing, and none of its keys sends anything.
 */
const holder = query.get('edit') === 'here' && parent !== window ? parent.starGlassScreens?.(window) ?? null : null;
document.documentElement.toggleAttribute('data-held', Boolean(holder));
let held = null; // what that page wants to see: { view, own, shape, kind, chosen }
const monitor = /^[1-9]$/.test(query.get('screen') ?? '') ? query.get('screen') : null;
if (monitor) navigator.locks?.request(`starglass-screen-${monitor}`, { mode: 'shared' }, () => new Promise(() => {})); // held while this window is open, so the Screens page can say so
// That page can also ask where the windows stand, to lay out its picture of the desk.
/** The views the player made, as last heard from the server: kept here so that this window can open on one at once. */
let made = {}; try { made = JSON.parse(localStorage.getItem('own-views')) ?? {}; } catch { /* none kept */ }
const views = [...Object.keys(SECTIONS), ...Object.keys(made)]; // the same list for as long as the page is open: takeOwn() changes what is in it
const titleOf = (name) => made[name]?.name ?? SECTIONS[name]?.title ?? '';
/** Decides what a numbered screen shows. It only changes this window; nothing is sent to the game. */
const switching = (setup, saved) => createSwitcher({ setup, known: views, first: firstView(Number(monitor)), saved });
const KEPT = `screen:${monitor}`; let kept = monitor && localStorage.getItem(KEPT); // what this window saved last
let switcher = monitor ? switching(DEFAULTS[monitor], kept) : null;
let setUp = false; // the server has said what this screen shows
const opened = Date.now();
let only = switcher?.view ?? (views.includes(query.get('only')) || OWN_ID.test(query.get('only') ?? '') ? query.get('only') : null);
const fitScreen = () => { document.documentElement.toggleAttribute('data-compact', small.matches || Boolean(only)); document.documentElement.toggleAttribute('data-only', Boolean(only)); };
fitScreen();

let page = null;
let frame = null; // the latest reading, see docs/READING.md
let shown = null; // the reading that is on the screen: null while there is nothing to show, whatever came last
let frameAt = 0;
let quiet = false; // connected, but the game has stopped sending
let status = { state: 'idle' };
let actions = null;
let instruments = [];
let keys = [];
let shipTheme = only && THEMES[localStorage.getItem('last-ship')] ? localStorage.getItem('last-ship') : 'DEFAULT';
let session = null;
let layout = 'ship'; // or ground, or hover: the kind of vehicle you were in last
let built = null; // what the deck was made for
let deck = null; // the cockpit, for makers that have one and for single views
let dirty = true;
const alerts = new Alerts(undefined, monitor ? Number(monitor) : null);
/** The shape of the grid for the player's own views: what they said this numbered screen is, or that of the window. Kept, so that opening does not draw twice. */
const DESK = `desk-shape:${monitor}`; let desk = monitor && localStorage.getItem(DESK); let grid = shapeOn(innerWidth, innerHeight, { wished: desk });
let remote = false; // a paired device, not the gaming PC
let money = false; // the balance is on show
let allSetup = null; // what every screen shows, from the server
let waiting = null; // the setup of another cockpit, while something is being edited or asked here
let slots = {}; // the player's own pieces on this numbered screen, by view (slots.js)
let feed = null; // see subscribe()
/** A paired device holds the balance only while it is on show. The PC always has it. */
function askWallet() { feed?.(remote && money); }

// ---- theme: follows the ship unless one is picked by hand --------------------
const pick = $('theme');
pick.append(new Option('Match ship', 'auto'), ...Object.entries(THEMES).map(([code, t]) => new Option(t.name, code)));
/** One look for every screen, saved on the gaming PC. Kept here as well, so that a screen opens in it at once. */
const chosen = () => { const c = allSetup ? allSetup.look : localStorage.getItem('look'); return Object.hasOwn(THEMES, c ?? '') ? c : 'auto'; };
function takeLook(look) {
  if (look) localStorage.setItem('look', look); else localStorage.removeItem('look');
  const old = localStorage.getItem('theme'); localStorage.removeItem('theme'); // before, each browser had its own
  if (!look && !remote && !holder && Object.hasOwn(THEMES, old ?? '')) post('/api/look', { look: old }).catch(() => {});
  pick.disabled = remote && !monitor; // a device changes it from a numbered screen
  if (raw && frame) take(raw); else applyTheme();
}
let applied = null;
/** The name of the cockpit. Without one for this maker, single views and ground and hover vehicles use a plain one in the maker's colours. */
const deckOf = () => THEMES[applied].deck ?? (only || layout !== 'ship' ? 'plain' : null);
const backdrop = createBackdrop($('scene'));
const boot = $('boot');
const artwork = createArtwork();
/** Loads a maker's style sheet the first time it is needed. The cockpit stays hidden until then. */
function loadSheet(name) {
  if (!name || $(`maker-${name}`)) return;
  const root = document.documentElement; const link = el('link'); link.id = `maker-${name}`; link.rel = 'stylesheet'; link.href = `/makers/${name}.css`;
  root.dataset.loading = name;
  link.onload = link.onerror = () => { if (root.dataset.loading === name) delete root.dataset.loading; };
  $('after-maker').before(link);
}
/** Text and title bar grow with the squares of the grid (board.css). */
function fitGrid(board) {
  const root = document.documentElement; root.toggleAttribute('data-grid', Boolean(board));
  if (board) for (const n of ['cols', 'rows']) root.style.setProperty(`--g${n}`, board.style.getPropertyValue(`--${n}`));
}
/** Builds the cockpit again when the maker or the kind of vehicle has changed. */
function buildDeck() {
  const name = deckOf(); const key = `${applied}:${layout}`;
  if (key === built || editor.on) return;
  built = key; const root = document.documentElement; root.dataset.layout = layout;
  if (name) root.dataset.deck = name; else root.removeAttribute('data-deck');
  loadSheet(THEMES[applied].deck);
  show('deck', name);
  const make = (maker) => createDeck($('deck'), wire, { maker, kind: layout, money: (on) => { money = on; askWallet(); }, ask: () => panel.ask(), swaps: (view) => (monitor ? slots[view] ?? {} : held?.chosen ?? null), shape: () => grid, drawn(board) { fitGrid(board); joinSoon(); }, own: (view) => (builder.on ? builder.draft : made[view] ? { ...made[view], on: grid } : OWN_ID.test(view) ? { name: '', shape: 'wide', pieces: [], coming: true } : null) }); // coming: the server has not said yet what is in it
  deck = name ? attempt(`cockpit ${name}`, () => make(THEMES[applied]), () => make({ ...THEMES[applied], cockpit: null })) : null;
  if (page) openPage(page);
  builder.lay();
}
function applyTheme() {
  if (editor.on) return; // the gauges that are being edited stay as they are; onChange catches up
  pick.value = chosen();
  const code = pick.value === 'auto' ? shipTheme : pick.value;
  if (code !== applied) paint(code);
  buildDeck();
}
function paint(code) {
  const t = THEMES[code];
  const root = document.documentElement;
  Object.assign(root.dataset, { theme: code, shape: t.shape, frame: t.frame, rail: t.rail, tex: t.tex, boot: t.boot });
  for (const [name, v] of Object.entries({ bg: t.bg, glass: t.glass, line: t.line, ink: t.ink, dim: t.dim, accent: t.accent, 'on-accent': t.onAccent, glow: t.glow, glow2: t.glow2, crit: t.crit ?? '#ff4d55', display: t.display, ds: t.ds ?? 1, dash: t.dash || 'none', scale: t.scale, caps: t.caps ? 'uppercase' : 'none', font: t.font, style: t.style })) root.style.setProperty(`--${name}`, v);
  artwork.theme(code, t);
  boot.firstChild.textContent = t.title;
  boot.lastChild.textContent = pick.value === 'auto' ? frame?.vehicle?.name ?? '' : '';
  document.body.classList.remove('boot');
  void document.body.offsetWidth; // restart the power-up effect
  if (code !== 'DEFAULT') document.body.classList.add('boot');
  applied = code;
  backdrop.theme(t);
}
pick.onchange = async () => { try { takeLook((await post('/api/look', { look: pick.value })).look); } catch { pick.value = chosen(); } };
addEventListener('storage', (e) => { // a choice on one screen applies to all of them
  if (switcher && e.key === KEPT && e.newValue) { kept = e.newValue; switcher.adopt(kept); follow(); }
  if (e.key === null || e.key === 'driving') { if (raw && frame) take(raw); else applyTheme(); }
});

// ---- motion and sound: remembered on this PC, shared by all screens -----------
const motionOn = () => !holder && (localStorage.getItem('motion') ?? (matchMedia('(prefers-reduced-motion:reduce)').matches ? 'off' : 'on')) === 'on';
const soundOn = () => !holder && localStorage.getItem('sound') === 'on';
function applyOptions() {
  document.documentElement.dataset.motion = motionOn() ? 'on' : 'off';
  $('motion').setAttribute('aria-pressed', motionOn()); $('sound').setAttribute('aria-pressed', soundOn());
  backdrop.moving(motionOn());
}
$('motion').onclick = () => { localStorage.setItem('motion', motionOn() ? 'off' : 'on'); applyOptions(); };
$('sound').onclick = () => { localStorage.setItem('sound', soundOn() ? 'off' : 'on'); applyOptions(); beep(); };
addEventListener('storage', applyOptions);
let audio = null;
function beep(up = 1) {
  if (!soundOn()) return;
  audio ??= new AudioContext();
  const o = audio.createOscillator(); const g = audio.createGain(); const now = audio.currentTime;
  o.type = THEMES[applied].tone < 400 ? 'square' : 'triangle';
  o.frequency.setValueAtTime(THEMES[applied].tone, now); o.frequency.exponentialRampToValueAtTime(THEMES[applied].tone * (up > 0 ? 1.5 : 0.6), now + 0.08);
  g.gain.setValueAtTime(0.06, now); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
  o.connect(g).connect(audio.destination); o.start(now); o.stop(now + 0.15);
}

// ---- keys ---------------------------------------------------------------------------
const guard = pressGuard();
addEventListener('pointerdown', guard.down, true);
/** Makes a button press def.action. Returns the function that keeps its look up to date. */
function wire(b, def, sub, { needsState = false, quiet = false } = {}) {
  let note = null;
  let armed = null; let armedAt = 0; const born = guard.now();
  const disarm = () => { clearTimeout(armed); armed = null; guard.waiting.delete(disarm); b.classList.remove('armed'); note = null; dirty = true; };
  b.onclick = async (e) => {
    if (holder || editor.on || builder.on || def.busy?.() || !guard.meant(e, b, born)) return; // nothing is sent while the gauges are being edited, or while a key is still held
    if (armed && guard.now() - armedAt < CALM_MS) return;
    beep(def.confirm && !armed ? -1 : 1);
    if (motionOn()) { b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); }
    if (def.confirm && !armed) {
      armed = setTimeout(disarm, ARMED_MS); armedAt = guard.now(); guard.waiting.add(disarm);
      b.classList.add('armed');
      note = 'Press again'; dirty = true;
      return;
    }
    disarm();
    const hold = holdFor(actions, def.action, typeof def.hold === 'function' ? def.hold() : def.hold); // milliseconds
    const result = await fire(def.action, hold);
    if (result === 'Sent' && hold && def.sent) { def.sent(hold); dirty = true; return; }
    if (result === 'Sent' && def.state) return; // the state change is the feedback
    note = result === 'Sent' && hold ? 'Holding' : result; dirty = true;
    setTimeout(() => { if (!armed) { note = null; dirty = true; } }, result === 'Sent' && hold ? hold : 1200);
  };
  return () => {
    const offered = Boolean(actions?.some((a) => a.action_name === def.action));
    showKey(b, sub, keyLook(def, shown, { offered, none: !actions?.length, connected: status.state === 'connected', said: note, needsState, quiet }));
  };
}
function makeKey(def) {
  const b = el('button', `key${def.confirm ? ' risk' : ''}`);
  const sub = el('small');
  b.append(el('span', '', def.label), sub, el('b')); b.dataset.kind = kindOf(def); if (b.dataset.kind !== 'action') b.append(el('i', 'km'));
  $('keys').append(b);
  return wire(b, def, sub);
}

// ---- pages ------------------------------------------------------------------------------
function buildInstruments() {
  const t = THEMES[applied];
  instruments = PAGES[page].show.flatMap((n) => attempt(`gauge ${n}`, () => [guarded(`gauge ${n}`, INSTRUMENTS[n](t))], () => []));
  $('instruments').replaceChildren(...instruments.map((i) => i.node));
  backdrop.extras(instruments.filter((i) => i.draw));
  dirty = true;
}
function openPage(name) {
  page = only ? (only === 'pilot' ? 'pilot' : 'flight') : PAGES[name] ? name : 'flight';
  history.replaceState(null, '', `/screen/${page}${monitor ? `?screen=${monitor}` : only ? `?only=${only}` : ''}`);
  document.title = `Star Glass${monitor ? ` ${monitor}` : ''}: ${only ? titleOf(only) : PAGES[page].title}`;
  document.documentElement.dataset.page = page;
  for (const t of $('tabs').children) { if (t.dataset.page === (only ?? page)) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); }
  set('title', PAGES[page].title);
  $('keys').replaceChildren();
  if (deckOf()) { instruments = []; keys = []; $('instruments').replaceChildren(); backdrop.extras([]); if (only) deck.single(only, { step: stepView, open: openView, menu: toggleMenu }); else deck.open(page); show('edit', monitor && deck.places().length); show('own', only && (monitor || !remote)); set('own', made[only] ? 'Edit this view' : 'Make my own view'); dirty = true; return; }
  money = false; askWallet();
  buildInstruments();
  const n = PAGES[page].keys.length;
  const half = n > 8 ? 2 : 1;
  for (const [k, v] of Object.entries({ cols: n > 8 ? 3 : 2, wide: n > 12 ? 5 : n > 8 ? 6 : n > 6 ? 4 : 3, half, rows: Math.ceil(n / half / 2), mid: half > 1 ? '46%' : '58%' })) document.documentElement.style.setProperty(`--${k}`, v);
  keys = PAGES[page].keys.map(makeKey);
  dirty = true;
}
function drawTabs() {
  $('tabs').replaceChildren(...(only ? views : Object.keys(PAGES)).map((name) => {
    const t = el('button', 'tab', only ? titleOf(name) : PAGES[name].title); t.dataset.page = name;
    if (name === (only ?? page)) t.setAttribute('aria-current', 'page');
    t.onclick = () => { if (only) openView(name); else openPage(name); };
    return t;
  }));
}
drawTabs();
/** Shows one view on a screen that has one. */
function showView(name) { if (name === only || builder.on || editor.on) return; // a view being made stays until it is saved or cancelled
  editor.stop(); only = name; menu(false); openPage(page); }
/** Keeps what the switcher decided, and shows it. */
function follow() {
  if (!switcher) return;
  const state = JSON.stringify(switcher.save());
  if (state !== kept) { kept = state; localStorage.setItem(KEPT, state); } // only a change of its own: two windows of one screen must not answer each other
  panel.pinned(switcher.pinned); panel.situation(switcher.situation);
  showView(switcher.view);
}
/** A view picked by hand: it lasts until the situation changes, or until the pin is released. */
function openView(name) { menu(false); if (switcher) { switcher.choose(name); follow(); } else showView(name); }
let openScreens = []; // the numbered screens that are open anywhere
/** The views the arrows go through: in the player's order, without those the other open screens show (cockpits.js). */
function arrowViews() {
  const { screens, desk, arrows } = allSetup ?? {}; if (!switcher) return arrowPath({ now: only, home: only, all: views, arrows });
  const situation = switcher.situation ?? 'ship';
  return arrowPath({ now: only, home: switcher.home, extra: onArrows(screens, desk, situation)[monitor], all: views, arrows, elsewhere: shownElsewhere(screens, openScreens, monitor, situation) });
}
const stepView = (by) => { const all = arrowViews(); openView(all[(all.indexOf(only) + by + all.length) % all.length]); };
/** The player's own pieces, as the server has them. The view is built again only when its own have changed. */
function takeSlots(all) {
  if (!monitor || !all) return;
  const was = JSON.stringify(slots[only] ?? {}); slots = all;
  if (deck && JSON.stringify(slots[only] ?? {}) !== was) { deck.rebuild(); editor.lay(); }
}
/** The views the player made. A screen that shows one of them draws it again when it has changed. */
function takeOwn(own) {
  if (!own) return;
  const was = JSON.stringify(made); const now = JSON.stringify(own); if (was === now && (!only || views.includes(only))) return;
  const before = JSON.stringify(made[only]); made = own; try { localStorage.setItem('own-views', now); } catch { /* more than a browser keeps: they come from the server anyway */ }
  views.splice(0, views.length, ...Object.keys(SECTIONS), ...Object.keys(made)); drawTabs();
  if (only && !views.includes(only) && !switcher) showView('overview');
  else if (made[only] && JSON.stringify(made[only]) !== before && !builder.on) openPage(page);
}
/** Saves one place of the open view. The server is asked first, so a change made on another device is not lost. */
async function changeSlot(slot, piece) {
  const view = only; const res = await request(`/api/screen-setup?screen=${monitor}&cockpit=${allSetup?.active ?? ''}`); const now = await res.json();
  if (!res.ok) throw new Error(now.error);
  takeSlots((await post('/api/screen-setup/slots', { screen: Number(monitor), cockpit: allSetup?.active, slots: changed(now.slots, view, slot, piece), was: now.slots })).slots);
}
/** The server's setup for this screen. The first one is where this window starts, not a change to it. */
function takeSetup(table) {
  if (!switcher || !table) return;
  if (setUp) switcher.setup(table); else { switcher = switching(table, switcher.save()); setUp = true; if (!RELOADED) { switcher.start(query.get('at')); startLayout(); } tellSize(); }
  follow();
}
/** Until the game says what the player is in, a view for a ground or hover vehicle is drawn for that. */
function startLayout() { if (!frame) { layout = Object.hasOwn(LAYOUTS, switcher.situation ?? '') ? switcher.situation : 'ship'; applyTheme(); } }
/** A reload, such as after an update, goes on where it was. A window that is opened starts on what the page Screens shows for it. */
const RELOADED = performance.getEntriesByType('navigation')[0]?.type === 'reload';
if (monitor) addEventListener('starglass-show', (e) => { if (setUp) { switcher.start(e.detail); startLayout(); follow(); } }); // opened again from the page Screens while it was open: desktop/windows.js
/** The setup from the server. Another cockpit waits while the player edits this screen or answers a question on it. */
function takeAll(data) {
  takeDesk(data.desk); takeOwn(data.own);
  if (allSetup && data.active !== allSetup.active && (builder.on || editor.on || panel.open)) { waiting = data; panel.another(data.cockpits?.[data.active]?.name ?? 'of this ship'); return; }
  const look = allSetup?.look; const first = !allSetup; waiting = null; allSetup = data; if (first || look !== data.look) takeLook(data.look); panel.setup(data); takeSetup(data.screens?.[monitor]?.views); takeSlots(data.screens?.[monitor]?.slots);
}
const step = (by) => { const all = Object.keys(PAGES); openPage(all[(all.indexOf(page) + by + all.length) % all.length]); };
$('prev').onclick = () => step(-1);
$('next').onclick = () => step(1);
const lamps = LAMPS.map(([key, , title], n) => {
  const l = lamp(key);
  l.node.title = title;
  $(n < 5 ? 'lamps-a' : 'lamps-b').append(l.node);
  return l.update;
});
$('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
show('full', document.documentElement.requestFullscreen); // iPhones have no full screen button; a home screen icon does it
$('home').onclick = () => { location.href = '/'; }; // on a phone or tablet: back to the list of screens
document.onfullscreenchange = () => set('full', document.fullscreenElement ? 'Exit' : 'Full');
function menu(open) { if (open !== document.documentElement.hasAttribute('data-menu')) guard.moved(); document.documentElement.toggleAttribute('data-menu', open); $('menu').setAttribute('aria-expanded', open); }
const panel = createScreenMenu({
  screen: monitor ? Number(monitor) : null, close: () => menu(false), closed: () => guard.moved(), onSetup: takeSetup,
  onPin(on) { switcher.pin(on); follow(); menu(false); },
  picked() { if (raw && frame) take(raw); }, // the look follows the answer at once
});
const named = () => namesIn(layout, { [only]: titleOf(only) })[only];
/** The other screens that show a piece in what the player is doing now, for the list of pieces. */
function usedOn() {
  const seen = new Map(); const at = switcher?.situation ?? 'ship';
  for (const [n, one] of Object.entries(allSetup?.screens ?? {})) {
    const view = n === monitor ? null : one.views[at]; if (!view || !views.includes(view)) continue;
    for (const id of idsOf(view, made, { kind: layout, chosen: one.slots[view] })) if (!seen.get(id)?.includes(n)) seen.set(id, [...seen.get(id) ?? [], n]);
  }
  return seen;
}
/** Modes side by side become one strip, once the view has its places. */
let joining = 0; function joinSoon() { cancelAnimationFrame(joining); joining = requestAnimationFrame(() => joinModes($('deck'))); }
new ResizeObserver(joinSoon).observe($('deck')); document.fonts?.ready.then(joinSoon);
const builder = createBuilder({
  reading: () => shown, desk: holder,
  board: () => deck?.board(), bar: () => deck.bar(), redraw() { deck?.rebuild(); show('off', false); dirty = true; }, ask: panel.show, shut: panel.shut, usedOn, taken: () => views.map(titleOf),
  instead: () => (monitor && Object.hasOwn(SECTIONS, only) ? named() : null),
  /** instead: the new view takes the place of the one it was made from, wherever this screen shows that one. */
  async save({ id, rev, name, shape, pieces, layouts, spare }, instead) {
    const from = only; const { id: key, ...view } = await post('/api/views', { id, rev, view: { name, shape, pieces, layouts, spare } });
    let left = '';
    if (instead) {
      try { for (const [s, v] of Object.entries(allSetup?.screens?.[monitor]?.views ?? {})) if (v === from) takeSetup((await post('/api/screen-setup', { screen: Number(monitor), cockpit: allSetup.active, situation: s, view: key })).views); } catch (err) { left = err.message; }
    }
    return { key, view, left };
  },
  onChange(saved) {
    menu(false); guard.moved(); dirty = true;
    if (builder.on) { deck?.rebuild(); return; }
    if (holder) return openPage(page);
    reshape();
    if (saved) { takeOwn({ ...made, [saved.key]: saved.view }); openView(saved.key); }
    if (switcher) follow(); else if (!views.includes(only)) only = 'overview'; // it was deleted meanwhile
    openPage(page);
    if (saved?.left) panel.show((card) => { card.classList.add('edit-card'); card.append(el('h2', '', `${saved.view.name} is saved`), el('p', '', `This screen is not set to show it everywhere yet. ${saved.left} Choose it under Set up this screen.`)); });
  },
});
/** The grid follows the window. A view that is being edited keeps the grid it was opened on. */
function reshape() {
  if (builder.on || holder) return;
  const next = shapeOn(innerWidth, innerHeight, { wished: desk, now: grid }); if (next === grid) return;
  grid = next; if (only || document.documentElement.hasAttribute('data-compact')) { guard.moved(); deck?.rebuild(); dirty = true; }
}
let resized = null; addEventListener('resize', () => { clearTimeout(resized); resized = setTimeout(reshape, 150); tellSize(); }); // once it is still
/** The page Screens draws this screen at the size of its real window. */
let telling = null; function tellSize() { if (!monitor || holder) return; clearTimeout(telling); telling = setTimeout(() => { if (Math.min(innerWidth, innerHeight) >= 200) post('/api/seen', { screen: Number(monitor), width: innerWidth, height: innerHeight }).catch(() => {}); }, 800); }
/** all: the player's real screens, when they have said what those are. */
function takeDesk(all) {
  if (!monitor) return;
  const shape = (Array.isArray(all) ? all.find((d) => d?.screen === Number(monitor))?.shape : null) ?? null;
  if (shape) localStorage.setItem(DESK, shape); else localStorage.removeItem(DESK);
  desk = shape; reshape();
}
/** What a new view starts as: the open view, or nothing. Editing one is about its places on the grid of this screen. */
function startOwn(what, view) {
  if (only !== view) { if (!views.includes(view)) return; showView(view); } // the situation changed while the question was open
  const old = made[only];
  if (what === 'edit') return builder.start({ id: only, ...old }, grid);
  if (what === 'copy' && old) return builder.start({ ...old, rev: undefined, name: '' }, grid, named());
  builder.start(what === 'blank' ? { name: '', shape: grid, pieces: [] } : readyView(only, '', grid, { kind: layout, chosen: slots[only] }), grid, what === 'blank' ? '' : named());
}
$('own').onclick = () => panel.show((card) => {
  const view = only;
  card.classList.add('edit-card'); const list = el('div', 'edit-list wide'); const name = named();
  const choice = (what, label, small) => { const b = el('button', 'edit-choice'); b.type = 'button'; b.append(el('span', '', label), el('small', '', small)); b.onclick = () => { panel.shut(); startOwn(what, view); }; list.append(b); };
  if (made[only]) choice('edit', `Edit ${name}`, 'It changes on every screen that shows it');
  choice('copy', `Copy ${name}`, made[only] ? 'Starts a second view from this one' : 'The ready-made one stays as it is'); choice('blank', 'Start empty', 'Add every piece yourself');
  card.append(el('h2', '', made[only] ? 'Edit this view' : 'Make my own view'), list); list.firstChild.focus();
});
const editor = createEditor({
  title: named, places: () => deck?.places() ?? [], bar: () => deck.bar(), ask: panel.show, shut: panel.shut, change: changeSlot,
  onChange(on) { menu(false); guard.moved(); dirty = true; if (!on) { applyTheme(); follow(); } }, // what the ship changed in the meantime
});
$('edit').onclick = () => editor.start();
function toggleMenu() { menu(!document.documentElement.hasAttribute('data-menu')); }
$('menu').onclick = toggleMenu;
$('tabs').addEventListener('click', () => menu(false));
small.onchange = () => { editor.stop(); fitScreen(); menu(false); openPage(page); };
document.oncontextmenu = (e) => e.preventDefault(); // a long press is not a right-click here

// ---- what you are in ----------------------------------------------------------------------------
const SEAT_MS = 1000; // boarding a ship can show the seat a moment before the ship
let raw = null; // the reading as it arrived
let seated = null; // since when the seat alone has said what this is
/** The reading with the craft as this screen should show it: with the player's own answer, and null while it is not sure yet. */
function settle(f) {
  const craft = pickedCraft(f);
  if (craft?.from !== 'seat') { seated = null; return craft === f.craft ? f : { ...f, craft }; }
  seated ??= raw ? Date.now() : 0; // nothing to wait for on opening
  return { ...f, craft: Date.now() - seated < SEAT_MS ? null : craft };
}
/** The look follows what you are in. A screen with one view keeps the last look on foot too, and so does every seat that is not at the controls. */
function followLook(f) {
  if (f.craft) {
    layout = held?.kind ?? (Object.hasOwn(LAYOUTS, f.craft.kind) ? f.craft.kind : 'ship');
    const code = f.craft.picked ?? themeFor(f.craft);
    if (code !== shipTheme) { shipTheme = code; if (f.vehicle || code !== 'DEFAULT') localStorage.setItem('last-ship', code); }
  } else if (!only && f.me?.on !== 'seat') { shipTheme = 'DEFAULT'; layout = held?.kind ?? 'ship'; }
  applyTheme();
}
/** Keys that wait for their second press do so for this craft and this activity. A new craft also puts its keys under a finger that is down. */
let craftNow = ''; let doing = '';
function notice(f) {
  const c = f?.craft; const craft = f?.playing ? `${c?.kind} ${c?.className} ${c?.name} ${c?.seatKey} ${Boolean(f.vehicle)}` : ''; const at = `${f?.me?.on} ${situationOf(f)}`;
  if (craft !== craftNow) guard.moved(); else if (at !== doing) guard.calm();
  craftNow = craft; doing = at;
}
function take(f) {
  frame = settle(f); raw = f; dirty = true;
  notice(frame);
  followLook(frame);
  panel.craft(frame.craft ? f : null, frame.craft);
  if (switcher && (setUp || Date.now() - opened > 2000)) { switcher.read(frame); follow(); } // the setup comes first, so the view does not change twice
}

function render() {
  const inGame = status.state === 'connected' && frame?.playing;
  const ship = inGame ? frame.vehicle : null;
  const usable = inGame && (frame.craft || PAGES[page].onFoot || only === 'checklists' || (builder.on ? onFoot(builder.draft.pieces) : made[only] && onFoot(piecesOf(made[only]))));
  shown = usable ? frame : null;
  show('instruments', usable); show('off', !usable);
  const why = usable ? '' : status.state === 'stopped' ? 'Star Glass is not running' : status.state !== 'connected' ? 'Waiting for the game' : quiet ? 'No data from the game' : !inGame ? 'Waiting for the universe' : frame.me?.on === 'seat' ? 'You are not at the controls' : 'Take the controls of a vehicle';
  set('off', why);
  const first = worst(alerts.active); const alarm = first && first.level !== 'info' ? first.text : null;
  const alert = alarm || !first ? first : { ...first, level: '' }; // good to know, and not a warning: no alarm colour
  set('banner', alert?.text ?? ship?.name ?? 'Star Glass');
  $('banner').className = alert?.level ?? ''; builder.alert(alarm);
  document.documentElement.dataset.alert = alert?.level ?? '';
  lamps.forEach((l) => l(ship?.lamps));
  editor.alert(alarm);
  if (deckOf()) return deck.update(shown, alert, why, session);
  if (usable) instruments.forEach((i) => i.update(frame));
  keys.forEach((k) => k());
}
function loop(now) {
  requestAnimationFrame(loop); // first, so that an error below stops one picture and not the screen
  if (dirty) { dirty = false; attempt('the screen', render); }
  attempt('the background', () => backdrop.tick(now, shown?.vehicle));
}
// Old numbers must not look live: when the game goes quiet, they are taken off the screen.
setInterval(() => { if (waiting) takeAll(waiting); if (!quiet && stalled(status.state, frameAt)) { quiet = true; frame = null; notice(null); panel.craft(null, null); alerts.clear(); living.reading(null); dirty = true; } }, 500);

applyTheme();
applyOptions();
openPage(location.pathname.split('/')[2]);
const living = holder ? { reading() {}, settings() {} } : createLiving({ root: document.documentElement, screen: monitor ? Number(monitor) : null });
if (!holder) joinSpeakers({ screen: monitor ? Number(monitor) : null });
const handlers = {
  living(s) { living.settings(s); },
  checklists(c) { takeLists(c); dirty = true; },
  info(i) { remote = i.remote; show('own', only && (monitor || !remote)); show('demo', i.demo); document.documentElement.toggleAttribute('data-demo', Boolean(i.demo)); askWallet(); show('home', i.remote); artwork.load(); }, // also after the connection comes back
  status(s) { status = s; frameAt = Date.now(); quiet = false; if (s.state !== 'connected') { frame = null; notice(null); panel.craft(null, null); alerts.clear(); living.reading(null); } dirty = true; },
  setup(data) { takeAll(data); if (query.get('edit') && made[only]) { query.delete('edit'); startOwn('edit', only); } },
  /** Without the game, every window and the page Screens take the look of the last craft from the same place. */
  seen({ ship }) { if (frame || !only) return; shipTheme = THEMES[ship] ? ship : 'DEFAULT'; localStorage.setItem('last-ship', shipTheme); applyTheme(); },
  open(list) { openScreens = list; },
  uploads() { artwork.load(); reloadClips(); },
  session(s) { session = s.current; dirty = true; beat(false); },
  alerts(a) { takeAlerts(a); if (alerts.use(a.settings)) { built = null; buildDeck(); } dirty = true; }, // some gauges have their limits drawn in
  speaker: takeSpeaker,
  actions(a) { actions = a; dirty = true; },
  frame(f) {
    frameAt = Date.now(); quiet = false;
    attempt('the effects', () => living.reading(f));
    if (f.playing) { alerts.update(f); for (const line of alerts.lines) say(line); } else alerts.clear();
    try { take(f); } catch (e) { report('the reading', e); quiet = true; frame = null; dirty = true; } // the numbers of the one before must not stay
  },
};
/** What the Screens page asks for: a ready-made view as every screen shows it, or one of the player's own (own). grid: with the squares to change it on. */
function present(next) {
  const was = held; held = next; const { view, own, shape, kind } = next; const turned = grid !== shape; grid = shape;
  if (own && next.grid) { only = view; if (builder.on) builder.held.take(own, shape); else builder.start(own, shape); if (layout !== kind) { layout = kind; buildDeck(); } return; }
  made = own ? { [view]: own } : {};
  const same = !builder.on && !turned && was && !own && !was.own && only === view && JSON.stringify(was.chosen) === JSON.stringify(next.chosen); only = view;
  if (builder.on) builder.held.end(); else if (!same) openPage(page);
  if (layout !== kind) { layout = kind; buildDeck(); }
}
if (holder) {
  for (const n of document.body.children) n.inert = true; // the grid for changing a view comes on top, and is not
  holder.feed({ ...handlers, living() {}, speaker() {}, open() {}, uploads: () => artwork.load(), setup(d) { allSetup = d; takeLook(d.look); }, session(s) { session = s.current; dirty = true; }, alerts(a) { if (alerts.use(a.settings)) { built = null; buildDeck(); } dirty = true; } });
  holder.ready({ show: present, held: builder.held, lit: (on) => document.documentElement.toggleAttribute('data-lit', on) });
} else feed = subscribe(handlers);
requestAnimationFrame(loop);

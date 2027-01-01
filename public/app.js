// The main window: navigation, the live feed, alerts, and the state every page draws from. Each page is a module of its own.
import { $, el, set, show, list, post, subscribe, stalled } from './shared.js';
import { Alerts, LEVELS } from './alerts.js';
import { say, beat, joinSpeakers, takeAlerts, takeSpeaker, reloadClips } from './voice.js';
import { SECTIONS } from './mfd.js';
import { createSwitcher } from './situations.js';
import { ROUTES, PARTS, partOf, pageOf } from './routes.js';
import { checkForUpdate, tellUpdated } from './update.js';
import { gameState } from './game-state.js';
import { mountLive } from './page-live.js';
import { mountHome } from './page-home.js';
import { mountScreens } from './screens-page.js';
import { mountDevices } from './page-devices.js';
import { mountLookPage } from './page-look.js';
import { dress } from './menu-look.js';
import { mountTheme } from './theme-menu.js';
import { mountControls } from './page-controls.js';
import { mountConnection } from './page-connection.js';
import { mountLogbook } from './logbook.js';
import { mountUploads } from './uploads.js';
import { mountAlerts } from './alerts-setup.js';
import { mountBackup } from './backup-page.js';
import { mountChecklists } from './checklists-page.js';
import { ownNames } from './board.js';
import { mountJump } from './jump.js';
import './guard.js'; // errors go to the log

const viewNames = Object.fromEntries(Object.entries(SECTIONS).map(([name, v]) => [name, v.title]));
/** What pages draw from. reading: the latest one while the game is sending, else null (see docs/READING.md). */
const state = { status: { state: 'connecting', message: '' }, actions: [], session: null, reading: null, quiet: false, setup: null, info: {}, situation: null, seen: null, viewNames };
let readingAt = 0;
let dirty = true;
const alerts = new Alerts();
const noSituation = () => createSwitcher({ setup: {}, known: [], first: null }); // used only for its settled situation
let situations = noSituation();

// ---- pages: each is built the first time it is opened ----------------------------------------------
const theme = mountTheme($('theme'));
const BUILD = {
  home: (host) => mountHome(host, theme.open),
  live: (host) => mountLive(host),
  logbook: (host) => { const page = mountLogbook(host); return { opened: () => page.refresh(), draw: (s) => page.live(s.session) }; },
  screens: (host) => { host.classList.add('wide'); return mountScreens(host); },
  devices: (host) => mountDevices(host),
  look: (host) => mountLookPage(host),
  checklists: (host) => mountChecklists(host),
  alerts: (host) => mountAlerts(host),
  artwork: (host) => mountUploads(host),
  controls: (host) => mountControls(host),
  connection: (host) => mountConnection(host),
  backup: (host) => mountBackup(host),
};
const built = {};
const hostOf = (name) => document.querySelector(`[data-page=${name}]`);
const links = [...document.querySelectorAll('.nav-sub a')]; const tops = [...document.querySelectorAll('.nav-top')];
const lastIn = {}; // the page that was open last in each part
const places = new Map(); // how far each page was scrolled, for Back
let open = null;
let clicked = false; // a link was followed, so the new page starts at its top

const entitle = () => { document.title = `${state.info.demo ? 'Demo: ' : ''}${ROUTES[open]} - Star Glass`; };
function go(name) {
  if (name === open) return;
  const first = open === null;
  if (!first) places.set(open, scrollY);
  open = name;
  const part = partOf(name); lastIn[part] = name;
  for (const a of links) { if (a.hash === `#${name}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  for (const a of tops) { const on = a.parentElement.dataset.part === part; a.parentElement.classList.toggle('on', on); if (on) { a.setAttribute('aria-current', 'true'); a.hash = name; } else a.removeAttribute('aria-current'); }
  document.body.classList.toggle('has-sub', PARTS[part].length > 1); document.body.classList.toggle('is-wide', name === 'screens');
  for (const other of Object.keys(ROUTES)) show(hostOf(other), other === name);
  entitle();
  set('bar-title', ROUTES[name]);
  menu(false, false);
  built[name] ??= BUILD[name](hostOf(name)) ?? {};
  built[name].opened?.(); set('tip', built[name].tip ?? '');
  dirty = true; draw();
  if (first) return;
  scrollTo(0, clicked ? 0 : places.get(name) ?? 0);
  clicked = false;
  const title = [...hostOf(name).querySelectorAll('h1')].find((h) => h.checkVisibility()); // Live has one for each state
  if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
}
addEventListener('hashchange', () => go(pageOf(location.hash)));
for (const a of [...links, ...tops]) a.addEventListener('click', () => { clicked = a.hash !== `#${open}`; if (!clicked) menu(false); });
mountJump({ button: $('jump'), theme: theme.open, state: () => state, to(name, tab) { if (location.hash !== `#${name}`) { clicked = true; location.hash = name; go(name); } if (tab) built[name].tab?.(tab); return built[name]; } });
// ---- from part to part, as in a game menu: every key that is drawn is also a button ----
function step(by) { const all = Object.keys(PARTS); const part = all[(all.indexOf(partOf(open)) + by + all.length) % all.length]; clicked = true; location.hash = lastIn[part] ?? PARTS[part][0]; }
for (const b of document.querySelectorAll('[data-step]')) b.onclick = () => step(Number(b.dataset.step));
$('foot-find').onclick = () => $('jump').click();
addEventListener('keydown', (e) => {
  const by = { q: -1, e: 1 }[e.key.toLowerCase()];
  if (!by || e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.defaultPrevented || e.target.closest?.('input,select,textarea,[contenteditable],[role=listbox],[role=combobox],dialog') || document.querySelector('dialog[open],:popover-open')) return;
  step(by);
});
$('skip').onclick = () => $('main').focus();

// ---- the menu of a narrow window --------------------------------------------------------------------
const narrow = matchMedia('(max-width:1099px)');
function menu(on, focus = true) {
  if (on === document.body.classList.contains('menu-open')) return;
  document.body.classList.toggle('menu-open', on);
  $('menu').setAttribute('aria-expanded', on);
  show('shade', on);
  for (const n of [$('main'), $('skip'), document.querySelector('.foot')]) n.inert = on;
  if (focus) (on ? links.find((a) => a.hasAttribute('aria-current')) ?? links[0] : $('menu')).focus();
}
$('menu').onclick = () => menu(true);
$('menu-close').onclick = $('shade').onclick = () => menu(false);
$('side').onkeydown = (e) => { if (e.key === 'Escape') menu(false); };
narrow.onchange = () => menu(false, false);

// ---- alerts and the state of the game ------------------------------------------------------------------
const MARK = { critical: 'bad', serious: 'warn', warning: 'warn' };
function drawAlerts() {
  const all = [...alerts.active.values()].sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
  list('alerts', JSON.stringify(all), () => all.map((a) => { const li = el('li', a.level); li.append(el('span', `ui-state ${MARK[a.level] ?? ''}`, a.text)); return li; }));
}
/** Old readings must not look live: with no news, they and their alerts go. */
function forget() { state.reading = null; state.situation = null; alerts.clear(); drawAlerts(); set('alert-now', ''); }
function drawGame() {
  state.quiet = stalled(state.status.state, readingAt);
  if (state.quiet && state.reading) { forget(); dirty = true; }
  const [mark, words] = gameState(state);
  for (const n of document.querySelectorAll('[data-game]')) { const cls = `ui-state ${mark}`; if (n.className !== cls) n.className = cls; set(n, words); n.title = state.status.message ?? ''; }
  set('game-now', words);
}
setInterval(() => { drawGame(); dirty = true; }, 1000);

// Every open page hears the alerts, but only one says them: the server picks it (voice.js).
$('voice').onchange = async (e) => {
  const box = e.target;
  try { await post('/api/alerts', { on: box.checked }); } catch (err) { box.checked = !box.checked; set('alert-now', err.message); }
};

// Only the Windows app can check for updates; the server says so in `info`. One question to GitHub, only when pressed.
$('update').onclick = async (e) => {
  const b = e.target; b.disabled = true;
  try { await checkForUpdate(); } finally { b.disabled = false; b.focus(); }
};

function draw() { if (dirty && built[open]) { dirty = false; dress(state); theme.draw(state.setup); built[open].draw?.(state); } }
(function loop() { draw(); requestAnimationFrame(loop); })();

// ---- the live feed ---------------------------------------------------------------------------------------
const handlers = {
  info(i) { state.info = i; show('demo', i.demo); show('demo-note', i.demo); entitle(); drawGame(); show('version', i.version); set('version', i.version ? `Version ${i.version}` : ''); show('update', i.updates); tellUpdated(i.version); },
  status(s) {
    state.status = s;
    if (s.state === 'connected') readingAt = Date.now(); else { forget(); situations = noSituation(); }
    drawGame();
  },
  actions(a) { state.actions = a; },
  session(s) { state.session = s.current; beat(false); },
  seen(s) { state.seen = s; },
  setup(s) { state.setup = s; state.viewNames = { ...viewNames, ...ownNames(s.own) }; },
  checklists(c) { state.checklists = c; },
  uploads() { reloadClips(); built.artwork?.refresh(); built.alerts?.refresh(); },
  alerts(a) {
    // Before, the choice to speak was kept in this browser.
    if (a.settings.on === null && localStorage.getItem('voice') === '1') { localStorage.removeItem('voice'); post('/api/alerts', { on: true }).catch(() => {}); }
    alerts.use(a.settings); takeAlerts(a); $('voice').checked = Boolean(a.settings.on); built.alerts?.settings(a.settings);
  },
  speaker(s) { takeSpeaker(s); built.alerts?.speaker(s); },
  frame(f) {
    const news = state.quiet || f.playing !== state.reading?.playing;
    state.reading = f; readingAt = Date.now();
    situations.read(f);
    built.live?.heard(f);
    state.situation = f.playing ? situations.situation : null;
    const started = f.playing ? alerts.update(f) : (alerts.clear(), []);
    drawAlerts();
    if (started.some((a) => alerts.active.has(a.id))) set('alert-now', started.filter((a) => alerts.active.has(a.id)).map((a) => a.text).join('. '));
    if (f.playing) for (const line of alerts.lines) say(line);
    if (news) drawGame();
  },
};
subscribe(Object.fromEntries(Object.entries(handlers).map(([name, fn]) => [name, (data) => { fn(data); dirty = true; }])));

joinSpeakers({ main: true });
go(pageOf(location.hash));

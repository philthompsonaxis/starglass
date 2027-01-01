// The numbered screens as windows of the app: no browser bars, and each one opens where it was. See places.js.
import { fileURLToPath } from 'node:url';
import { BrowserWindow, screen } from 'electron';
import { Places, firstPlace, reachable } from './places.js';

const SETTLE_MS = 400; // dragging a window reports every step
const MONITOR_MS = 1500;
const FULL = 'document.documentElement.requestFullscreen().catch(() => {})';
const TOGGLE = `document.fullscreenElement ? document.exitFullscreen() : ${FULL}`;

/**
 * site(): the address of the running server. chosen(n): the player opened a screen or took it out of the list. changed():
 * the list or its switches changed. waiting(): the screens that wait for their monitor.
 * Returns what the server needs for /api/my-screens, and what with-game.js needs.
 */
export function createWindows({ dataDir, site, chosen = () => {}, changed = () => {}, waiting = () => [] }) {
  const places = new Places(dataDir); const open = new Map(); // number: { w, since, lost, goBack }
  const areasNow = () => screen.getAllDisplays().map((d) => d.workArea);

  /** at: the situation whose view it starts on, when it is opened from the page Screens. */
  function show(n, from) {
    const old = open.get(n)?.w;
    if (old) { if (from) old.webContents.executeJavaScript(`dispatchEvent(new CustomEvent('starglass-show', { detail: ${JSON.stringify(from)} }))`).catch(() => {}); if (old.isMinimized()) old.restore(); old.moveTop(); return; }
    const areas = areasNow(); const main = areas[screen.getAllDisplays().findIndex((d) => d.id === screen.getPrimaryDisplay().id)];
    const saved = places.at[n]; const at = saved && reachable(saved, areas) ? saved : firstPlace(n, areas, main);
    const { full, max, ...bounds } = at;
    const w = new BrowserWindow({ ...bounds, show: false, title: `Star Glass ${n}`, icon: fileURLToPath(new URL('icon.ico', import.meta.url)), backgroundColor: '#000000', minWidth: 200, minHeight: 150,
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required' } }); // spoken alerts must not wait for a touch
    const mine = { w, since: performance.now(), lost: false, goBack: () => {} }; open.set(n, mine);
    w.setBounds(bounds); // again: a monitor with another scale changes the size the first time
    const page = w.webContents;
    page.setWindowOpenHandler(() => ({ action: 'deny' }));
    page.on('will-navigate', (event) => { if (new URL(event.url).origin !== site()) event.preventDefault(); });
    page.session.setPermissionRequestHandler((_page, what, done) => done(what === 'fullscreen'));
    page.on('before-input-event', (event, key) => { if (key.type === 'keyDown' && key.key === 'F11' && !key.isAutoRepeat) { event.preventDefault(); byHand(); page.executeJavaScript(TOGGLE, true).catch(() => {}); } });

    let timer = null; let ready = false; let closing = false;
    // Windows moves a window itself when its monitor goes away or to sleep. That is not where the player wants it, so its
    // own place stays saved until the player moves it. will-move and will-resize come only from a hand on the window.
    let moved = false;
    const byHand = () => { moved = true; };
    w.on('will-move', byHand); w.on('will-resize', byHand);
    const keep = () => {
      clearTimeout(timer); timer = null;
      if (!ready || w.isDestroyed() || w.isMinimized()) return;
      if (places.at[n] && !moved && !reachable(places.at[n], areasNow())) { mine.lost = true; return; }
      try { places.put(n, { ...w.getNormalBounds(), full: w.isFullScreen(), max: w.isMaximized() }); moved = false; } catch (err) { console.error(`The place of Screen ${n} could not be saved: ${err.message}`); }
    };
    const later = () => { if (closing) return; clearTimeout(timer); timer = setTimeout(keep, SETTLE_MS); };
    for (const what of ['move', 'resize', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'enter-html-full-screen', 'leave-html-full-screen']) w.on(what, later);
    /** Its monitor is back. */
    mine.goBack = async () => {
      const to = places.at[n];
      if (!mine.lost || moved || !to || !reachable(to, areasNow())) return;
      mine.lost = false; clearTimeout(timer); ready = false;
      if (w.isFullScreen()) await page.executeJavaScript('document.fullscreenElement && document.exitFullscreen()', true).catch(() => {});
      if (w.isDestroyed()) return;
      if (w.isMaximized()) w.unmaximize();
      const { full: wasFull, max: wasMax, ...box } = to;
      w.setBounds(box); w.setBounds(box); // twice, as above
      if (wasMax) w.maximize();
      if (wasFull) await page.executeJavaScript(FULL, true).catch(() => {});
      ready = true;
    };
    w.on('close', () => { if (!closing) { if (timer) keep(); closing = true; clearTimeout(timer); } });
    w.on('closed', () => { clearTimeout(timer); open.delete(n); }); // with-game.js does not open it again for the same game
    page.once('did-finish-load', async () => {
      if (w.isDestroyed()) return;
      if (max) w.maximize();
      w.showInactive(); // the game keeps the keyboard
      if (full) await page.executeJavaScript(FULL, true).catch(() => {});
      ready = true;
      if (!saved) keep(); // so that it opens on this monitor again, also when the player never moves it
      else mine.lost = at !== saved;
    });
    page.on('render-process-gone', () => { if (!w.isDestroyed()) w.close(); });
    w.loadURL(`${site()}/screen/flight?screen=${n}${from ? `&at=${from}` : ''}`).catch((err) => { console.error(`Screen ${n} could not be opened: ${err.message}`); if (!w.isDestroyed()) w.close(); });
  }

  // Windows reports a monitor that wakes up in several steps, and moves windows itself meanwhile.
  let settle = null;
  function watchMonitors(back) {
    const soon = () => { clearTimeout(settle); settle = setTimeout(() => { for (const o of open.values()) o.goBack().catch((err) => console.error(`A screen could not go back to its monitor: ${err.message}`)); back(); }, MONITOR_MS); };
    screen.on('display-added', soon); screen.on('display-metrics-changed', soon);
    screen.on('display-removed', () => { for (const [n, o] of open) if (places.at[n] && !reachable(places.at[n], areasNow())) o.lost = true; });
  }

  const list = () => ({ mine: [...places.mine], auto: { ...places.auto }, waiting: waiting() });
  const after = (run) => { run(); changed(); return list(); };
  return {
    list, watchMonitors, reload: () => places.load(),
    include(n, on) { return after(() => { places.include(n, on); if (!on) chosen(n); }); },
    /** The screens on the player's desk, whenever the setup changed. */
    desk(numbers) { try { if (places.setDesk(numbers)) changed(); } catch (err) { console.error(`The list of your screens could not be saved: ${err.message}`); } },
    setAuto(how) { return after(() => places.setAuto(how)); },
    /** One screen, which then belongs to "my screens"; or all of those. */
    open(n, from) {
      return after(() => {
        if (n === undefined) { if (!places.mine.length) throw new Error('Open a screen first. It is then one of your screens.'); for (const m of places.mine) { chosen(m); show(m, from); } } else { places.include(n, true); chosen(n); show(n, from); }
      });
    },
    /** For the report of the check-up: sizes only. */
    monitors: () => screen.getAllDisplays().map((d) => ({ width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor), scale: d.scaleFactor, main: d.id === screen.getPrimaryDisplay().id })),

    // ---- for with-game.js ----
    get auto() { return places.auto; },
    /** A screen that was never opened here may be on a tablet: only Open my screens opens that one. */
    get mine() { return places.mine.filter((n) => places.at[n]); },
    /** Opens a screen in its own place. One that is open is left alone, also when it is minimised. False: its monitor is not there. */
    place(n) {
      if (open.has(n)) return true;
      const areas = areasNow();
      // A screen may never land on top of the game: with no place of its own it needs a second monitor.
      if (places.at[n] ? !reachable(places.at[n], areas) : areas.length < 2) return false;
      show(n);
      return true;
    },
    /** Closes the screens that were open before a moment, but none in which a view is being edited. */
    closeOlder(time) {
      for (const { w, since } of [...open.values()]) {
        if (since > time) continue;
        w.webContents.executeJavaScript("document.documentElement.hasAttribute('data-building')").catch(() => false).then((busy) => { if (!busy && !w.isDestroyed()) w.close(); });
      }
    },
  };
}

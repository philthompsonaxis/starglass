// One screen as it is, drawn small: the real page of a touch screen in a frame. The Screens page gives it the readings (one feed for
// all of them), says what it shows, and hears every change. The pointer never reaches the frame: a cover lies over it, so that a piece
// can be dragged from one screen onto another. The keyboard and screen readers do reach the pieces inside.
import { el, show, subscribe } from './shared.js';

/** How large the window of each shape is, before it is made to fit. */
export const FRAMES = { wide: [1280, 720], tall: [720, 1280], classic: [1120, 840], classicTall: [840, 1120], square: [960, 960], ultra: [1680, 720], ultraTall: [720, 1680], bar: [1900, 500], barTall: [500, 1900] };
/** The same for a window of this size. Not larger than needed: every picture is a live page. */
export const frameFor = (size) => { const by = Math.min(1, Math.sqrt(1280 * 800 / (size[0] * size[1]))); return size.map((v) => Math.round(v * by)); };
const READ_MS = 250; // small pictures do not need every reading
const AT_ONCE = 3; // frames that load at the same time: a browser has six connections for this page and all its frames
const LATE_MS = 6000;
const TRIES = 3;

/** The readings of this window for all frames. seen(): the page is open; otherwise the frames rest. */
export function createFeed(seen) {
  const latest = new Map(); const ears = new Map(); let frameAt = 0;
  const tell = (name, data) => { for (const handlers of ears.values()) handlers[name]?.(data); };
  const hear = (name) => (data) => {
    latest.set(name, data); if (name === 'status' && data.state !== 'connected') latest.delete('frame');
    if (name === 'frame') { const now = performance.now(); if (!seen() || now - frameAt < READ_MS) return; frameAt = now; }
    tell(name, data);
  };
  let started = false;
  return {
    start() { if (started) return; started = true; subscribe(Object.fromEntries(['info', 'status', 'actions', 'session', 'setup', 'seen', 'uploads', 'alerts', 'checklists', 'frame'].map((name) => [name, hear(name)]))); },
    add(who, handlers) { ears.set(who, handlers); for (const [name, data] of latest) if (name !== 'uploads') handlers[name]?.(data); },
    remove(who) { ears.delete(who); },
  };
}

const all = new Set(); // every frame on the page
let loading = 0; const queue = [];
const next = () => { while (loading < AT_ONCE && queue.length) queue.shift()(); };
globalThis.starGlassScreens = (win) => { for (const f of all) if (f.window === win) return f.link; return null; };

/**
 * said(state), changed(view, words), undo(), key(event): what the frame has to say. feed: see createFeed().
 * show(what) says what it is to show; it can be called before the frame is there.
 */
export function createFrame({ title, feed, said, changed, undo, key }) {
  const node = el('div', 'sp-view'); const cover = el('div', 'sp-cover'); const wait = el('p', 'sp-wait', 'Opening'); node.append(wait, cover);
  let frame = null; let port = null; let want = null; let lit = false; let dims = FRAMES.wide; let by = 1; let tries = 0; let late = null; let counted = false; let told = false; let last = ''; let put_ = '';
  const done = () => { if (counted) { counted = false; loading--; next(); } };
  function load() {
    if (counted || !all.has(me)) return; counted = true; loading++; port = null; clearTimeout(late); feed.remove(me); frame?.remove();
    frame = el('iframe'); frame.title = title; frame.inert = !lit; frame.src = `/screen/flight?only=${want && !want.own ? want.view : 'overview'}&edit=here`; node.prepend(frame); size();
    late = setTimeout(() => { done(); if (port) return; if (++tries < TRIES) begin(); else { wait.textContent = 'This picture did not load.'; } }, LATE_MS);
  }
  const begin = () => { queue.push(load); next(); };
  const size = () => { const [w, h] = dims; if (frame) Object.assign(frame.style, { width: `${w}px`, height: `${h}px`, transform: `scale(${by})` }); };
  const me = {
    node, cover, get window() { return frame?.contentWindow ?? null; }, get ready() { return Boolean(port); }, get held() { return port?.held ?? null; }, get what() { return want; },
    link: {
      feed: (handlers) => feed.add(me, handlers), said: (s) => { const news = JSON.stringify([s, [...s.here]]); if (told || news === last) return; last = news; said(s); }, changed: (view, words) => changed(view, words), undo: () => undo(),
      ready(p) { port = p; put_ = ''; clearTimeout(late); done(); show(wait, false); frame.contentWindow.addEventListener('keydown', key); put(); },
    },
    /** Loads the page, once, as soon as there is room. */
    load() { if (!all.has(me)) { all.add(me); begin(); } },
    /** what: { view, own, shape, kind, chosen }, see present() in screen.js. */
    show(what) { want = what; if (what.size.join() !== dims.join()) { dims = what.size; size(); } put(); },
    lit(on) { if (on === lit) return; lit = on; last = ''; if (frame) frame.inert = !on; if (port) { port.lit(on); if (on) hear(); else quiet(() => { if (port.held.ready) port.held.leave(); }); } },
    /** Says again what is going on in it: it is the one the page works with now. The others let go of what was picked in them. */
    tell(mine) { if (!lit || !port?.held.ready) return; if (!mine) return quiet(() => port.held.leave()); last = ''; hear(); },
    /** Makes it this wide on the page, and gives the height. */
    fit(width) { const [w, h] = dims; by = width / w; size(); return h * by; },
    /** A point of the page in the frame. */
    point(e) { const r = cover.getBoundingClientRect(); return [(e.clientX - r.left) / by, (e.clientY - r.top) / by]; },
    rename(words) { title = words; if (frame && frame.title !== words) frame.title = words; },
    remove() { feed.remove(me); all.delete(me); clearTimeout(late); const i = queue.indexOf(load); if (i >= 0) queue.splice(i, 1); done(); node.remove(); port = null; },
  };
  /** What it shows was decided here, so it is not news. */
  function put() { if (!port || !want) return; const next = JSON.stringify(want); if (next === put_) return; put_ = next; quiet(() => { port.show(want); port.lit(lit); }); hear(); }
  function quiet(run) { const was = told; told = true; try { run(); } finally { told = was; } }
  function hear() { if (lit && want?.own && port?.held.ready) port.held.relay(); }
  return me;
}

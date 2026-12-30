// Pieces used by both the dashboard and the touch screens.

/** Browsers click a button again and again while Enter is held. Held keys must never count as a second press. */
export function ignoreHeldKeys(page) {
  page.addEventListener('keydown', (e) => {
    if (e.repeat && e.key === 'Enter' && e.target.closest?.('button, [role=button]')) e.preventDefault();
  }, true);
}
if (globalThis.document) ignoreHeldKeys(document);

export const $ = (id) => document.getElementById(id);
export const el = (tag, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text; // game text is always inserted as text, never as HTML
  return e;
};
const SVG_NS = 'http://www.w3.org/2000/svg';
export const svg = (tag, attrs = {}, ...kids) => {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};
/** Keeps a level between 0 and 1. A missing one counts as 0. */
export const clamp = (v) => Math.min(1, Math.max(0, v ?? 0));
export const set = (node, text) => {
  if (typeof node === 'string') node = $(node);
  if (node.textContent !== String(text)) node.textContent = text;
};
export const show = (node, on) => { (typeof node === 'string' ? $(node) : node).hidden = !on; };
/** Rebuilds a list only when its key changes. */
export function list(host, key, build) {
  const node = typeof host === 'string' ? $(host) : host;
  if (node.dataset.key === key) return;
  node.dataset.key = key;
  node.replaceChildren(...build());
}

/**
 * Calls handlers[name](data) for info, status, actions, session, setup (docs/CONTRACTS.md), uploads (pictures or clips
 * changed) and frame (a reading, see docs/READING.md).
 * Returns wallet(on): a paired device calls it with true while its view shows the balance.
 */
export function subscribe(handlers) {
  let wanted = false; // the balance is on show
  const pressed = handlers.session; let restored; let version; const told = handlers.info;
  /** A backup was put back, or Star Glass was updated, while this page was open: all it holds is of before. */
  const again = (i) => { const now = i.restored ?? null; if (restored !== undefined && now && now !== restored) location.reload(); if (version !== undefined && i.version !== version) location.reload(); restored = now; version = i.version; };
  handlers = { ...handlers, info: (i) => { again(i); told?.(i); }, session: (data) => { stamp = data.stamp ?? null; stampAt = performance.now(); pressed?.(data); } };
  let feed; let stop = () => {}; let heard; let silent = 0;
  const pass = (name, data) => { heard = Date.now(); silent = 0; if (name === 'locked') location.reload(); else handlers[name]?.(data); };
  /** The feed shared by all windows. A browser can put it to sleep and never wake it, so it must be heard from (feed-worker.js). */
  function shared(name) {
    const worker = new SharedWorker('/feed-worker.js', { name, type: 'module' });
    const { port } = worker; const bye = () => port.postMessage('closing');
    worker.onerror = next;
    port.onmessage = ({ data: [what, data] }) => pass(what, data);
    port.postMessage({ screen: location.pathname.startsWith('/screen/') ? new URLSearchParams(location.search).get('screen') : null });
    addEventListener('pagehide', bye);
    feed = { wallet: (on) => port.postMessage({ wallet: on }) };
    stop = () => { worker.onerror = port.onmessage = null; removeEventListener('pagehide', bye); bye(); };
  }
  /** A feed of this window alone. Chrome on Android has no shared one; a phone shows one window anyway. */
  function own() {
    clearInterval(watch);
    const mine = import('./feed.js').then((m) => m.openFeed(pass));
    feed = { wallet: (on) => mine.then((f) => f.wallet(on)) };
    stop = () => {};
  }
  // A second shared feed comes before one for each window: browsers allow only about six connections.
  const ways = globalThis.SharedWorker ? [() => shared('kneeboard-feed'), () => shared('kneeboard-feed-2'), own] : [own];
  function next() { stop(); heard = Date.now(); silent = 0; ways.shift()(); if (wanted) feed.wallet(true); }
  // Seen silent twice: after this window itself was asleep, its waiting messages come first.
  const watch = setInterval(() => { silent = Date.now() - heard > SILENT_MS ? silent + 1 : 0; if (silent > 1) next(); }, 1000);
  next();
  addEventListener('pageshow', (e) => e.persisted && location.reload());
  return (on) => { wanted = on; feed.wallet(on); };
}
const SILENT_MS = 6000;

/** fetch(), but with words for the player when Star Glass is not there to answer. */
export const request = (path, options) => fetch(path, options).catch(() => { throw Object.assign(new Error('Star Glass did not answer. Check that it is still running.'), { unreachable: true }); });
export async function post(path, body = {}, options = {}) {
  const res = await request(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kneeboard': '1' }, body: JSON.stringify(body), ...options });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

const STALL_MS = 3000;
/** True when the game is connected but has gone quiet, so the last numbers are old. */
export const stalled = (state, frameAt, now = Date.now()) => state === 'connected' && now - frameAt > STALL_MS;
/** How long to ask the game to hold a button: 0 when it does not allow holding this one. */
export const holdFor = (actions, action, ms) => (actions?.find((a) => a.action_name === action)?.holdable ? ms ?? 0 : 0);

const RESULT = { OK: 'Sent', RATE_LIMITED: 'Too fast', MAP_INACTIVE: 'Not available now', UNKNOWN_ACTION: 'Not allowed', FILTERED: 'Blocked by game', HOLD_NOT_ALLOWED: 'Cannot be held', FAILED: 'Failed' };
const PRESS_MS = 4000; // a little longer than the PC waits for the game
let stampAt = 0; let stamp = null; // the newest one from the server, which refuses a press that comes with an old one
/** Presses a game action. Only ever call this from a click or touch. */
export async function fire(action, holdMs = 0) {
  const fresh = performance.now() - stampAt < 2000; // it only just came in, so if it is old, the connection is slow
  try {
    const r = await post('/api/trigger', { action, holdMs, stamp }, { signal: AbortSignal.timeout?.(PRESS_MS) });
    return RESULT[r.status] ?? 'Unknown result';
  } catch (err) {
    return err.unreachable ? 'No answer' : fresh && /^Too late/.test(err.message) ? 'Slow connection' : err.message; // it has to fit on a button
  }
}

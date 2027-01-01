// What a screen shows in each situation, in the screen's own menu. The Screens page does the same for all of them (screens-page.js).
import { el, set, show, post, request } from './shared.js';
import { SITUATIONS } from './situations.js';
import { startOf } from './cockpits.js';
import { LAYOUTS } from './layouts.js';
import { OWN_ID } from './board.js';

const NO_CHANGE = 'No change';
let ids = 0;

async function get(path) {
  const res = await request(path);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}
/** The names of the views as a screen titles them in one situation: Compass is called Driving or Hover in those vehicles. */
export function namesIn(situation, viewNames) {
  const title = LAYOUTS[situation]?.overview.title; const { overview } = viewNames;
  return title && overview && title !== overview ? { ...viewNames, overview: `${title} (${overview})` } : viewNames;
}
/** One cell. save(view or null) returns a promise; the saved value comes back if it fails. */
function viewSelect(viewNames, label, save) {
  const s = el('select');
  s.setAttribute('aria-label', label);
  /** The views on offer. The player's own come and go, so this can be called again. */
  let listed = '';
  const names = (all) => {
    const now = JSON.stringify(all); if (now === listed) return; listed = now; const value = s.value;
    const group = (label_, own) => { const some = Object.entries(all).filter(([name]) => OWN_ID.test(name) === own); const g = el('optgroup'); g.label = label_; g.append(...some.map(([name, title]) => new Option(title, name))); return some.length ? [g] : []; };
    s.replaceChildren(new Option(NO_CHANGE, ''), ...group('My views', true), ...group('Ready-made', false)); s.value = value;
  };
  names(viewNames);
  let saved = '';
  let waiting = 0; // saves on their way: until they are done, the player's own choice stays in view
  const put = (view) => {
    saved = view ?? '';
    if (waiting) return;
    if (s.value !== saved) s.value = saved;
    s.classList.toggle('keep', !saved);
  };
  s.onchange = async () => {
    waiting++; s.classList.toggle('keep', !s.value);
    try { await save(s.value || null); } catch { /* save has said why */ }
    waiting--; put(saved);
  };
  return { node: s, put, names };
}
const button = (text, press, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = press; return b; };

/** Opens a numbered screen in its own window, the same one each time. */
export const openScreen = (n, at) => window.open(`/screen/flight?screen=${n}${at ? `&at=${at}` : ''}`, `kneeboard-screen-${n}`, 'popup,width=1024,height=600');

/** What a reset of screen n would take away, as short lines. from: the ready-made cockpit it began as. Empty when it has its ready-made setup already. */
export function lostByReset(n, { views, slots }, viewNames, from = null) {
  const start = startOf(from, n);
  const name = (view, s) => (view ? namesIn(s, viewNames)[view] ?? view : 'not set');
  const lost = Object.entries(SITUATIONS).filter(([s]) => views[s] !== start[s]).map(([s, label]) => `${label}: ${name(views[s], s)} becomes ${name(start[s], s)}`);
  const pieces = Object.values(slots).reduce((sum, view) => sum + Object.keys(view).length, 0);
  if (pieces) lost.push(pieces === 1 ? '1 swapped gauge or key goes back' : `${pieces} swapped gauges and keys go back`);
  return lost;
}
/** The pin for a screen's menu: holds the view that is showing. onChange(true or false). */
export function pinControl({ pinned = false, onChange }) {
  const node = button('', () => { put(!on); onChange(on); }, 'setup-pin');
  let on;
  const put = (next) => { on = Boolean(next); node.setAttribute('aria-pressed', on); set(node, on ? 'Pinned: press to release' : 'Pin this view'); };
  put(pinned);
  return { node, set: put };
}

/**
 * The setup of one screen, for its own menu. Works on the gaming PC and on a paired device.
 * viewNames() gives { name: title } as it is now, with the player's own views.
 * onSetup(views) is called with this screen's setup whenever it is read or changed.
 * Call refresh() when the menu opens, situation(name) when it changes, and update(data) when the server sends the setup.
 */
export function mountScreenSetup(host, { screen, viewNames, pinned = false, onPin = null, onSetup = () => {} }) {
  const cells = {};
  const message = el('p', 'setup-msg'); message.setAttribute('role', 'status'); message.hidden = true;
  const say = (words = '', bad = false) => { set(message, words); message.hidden = !words; message.classList.toggle('bad', bad); };
  let shown = null; // this screen as last read
  let sure = null; // waiting for the second press on the reset
  const calm = () => { clearTimeout(sure); sure = null; set(reset, 'Ready-made setup'); };
  const put = (row) => { shown = row; set(title, `Screen ${screen} shows${row.more ? ` (${row.name})` : ''}`); for (const [s, c] of Object.entries(cells)) { c.names(namesIn(s, viewNames())); c.put(row.views[s]); } onSetup(row.views); };
  async function attempt(change, done = '') {
    try { put(await change()); say(done); return true; } catch (err) { say(err.message, true); return false; }
  }
  const items = Object.entries(SITUATIONS).map(([s, label]) => {
    const line = el('label', 'setup-line'); line.dataset.situation = s;
    cells[s] = viewSelect(namesIn(s, viewNames()), `${label}, on this screen`, async (view) => { if (sure) calm(); if (!await attempt(() => post('/api/screen-setup', { screen, situation: s, view, cockpit: shown?.cockpit, was: shown?.views[s] }))) throw new Error(); });
    line.append(el('span', '', label), cells[s].node);
    return line;
  });
  const pin = onPin && pinControl({ pinned, onChange: onPin });
  const title = el('h2', '', `Screen ${screen} shows`); title.id = `setup-title-${ids += 1}`;
  // There is no Undo here, so it says what goes and asks for a second press.
  const reset = button('Ready-made setup', () => {
    if (sure) { calm(); return attempt(() => post('/api/screen-setup/reset', { screen, cockpit: shown.cockpit }), 'This screen has its ready-made setup again.'); }
    const lost = shown ? lostByReset(screen, shown, viewNames(), shown.from) : [];
    if (!lost.length) return say('This screen already has its ready-made setup.');
    set(reset, 'Press again to reset'); say(`You lose: ${lost.join('; ')}.`);
    sure = setTimeout(() => { calm(); say(); }, 10000);
  });
  const buttons = el('div', 'setup-bar'); buttons.append(...(pin ? [pin.node] : []), reset);
  const lines = el('div', 'setup-lines'); lines.append(...items);
  host.classList.add('setup-touch'); host.setAttribute('role', 'group'); host.setAttribute('aria-labelledby', title.id);
  const elsewhere = el('p', 'setup-msg'); elsewhere.setAttribute('role', 'status'); elsewhere.hidden = true;
  host.replaceChildren(title, elsewhere, lines, buttons, message);
  const refresh = () => attempt(() => get(`/api/screen-setup?screen=${screen}`));
  return {
    ready: refresh(), refresh, pin: (on) => pin?.set(on),
    update: (data) => { if (data?.screens?.[screen]) { const own = data.cockpits?.[data.active]; show(elsewhere, false); put({ ...data.screens[screen], cockpit: data.active, name: own?.name, from: own?.from ?? null, more: Object.keys(data.cockpits ?? {}).length > 1 }); } },
    /** The screen has another cockpit now, which it shows once this is closed. */
    another: (name) => { set(elsewhere, `Your ship uses the cockpit ${name} now. This still changes ${shown?.name ?? 'the one before'}. Close it to see ${name}.`); show(elsewhere, true); },
    situation: (name) => { for (const i of items) i.classList.toggle('now', i.dataset.situation === name); },
  };
}

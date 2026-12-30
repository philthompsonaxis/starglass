// Pages for choosing what each screen shows in each situation: the table on the main page, and a small one in a screen's own menu.
import { el, set, show, post, request } from './shared.js';
import { SITUATIONS, SCREENS } from './situations.js';
import { startOf } from './cockpits.js';
import { LAYOUTS } from './layouts.js';
import { ownNames } from './board.js';

const NO_CHANGE = 'No change';
const NOT_SET = 'Not set: keeps view';
const MAX_FILE = 8000000;
// What fits side by side with whole names. Most people use the first four.
const GROUPS = [['Screens 1 to 4', [1, 2, 3, 4]], ['5 to 7', [5, 6, 7]], ['8 and 9', [8, 9]]];
const TOAST_MS = 12000;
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
function viewSelect(viewNames, label, save, unset = NO_CHANGE) {
  const s = el('select');
  s.setAttribute('aria-label', label);
  /** The views on offer. The player's own come and go, so this can be called again. */
  let listed = '';
  const names = (all) => {
    const now = JSON.stringify(all); if (now === listed) return; listed = now; const value = s.value;
    s.replaceChildren(new Option(unset, ''), ...Object.entries(all).map(([name, title]) => new Option(title, name))); s.value = value;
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
export const openScreen = (n) => window.open(`/screen/flight?screen=${n}`, `kneeboard-screen-${n}`, 'popup,width=1024,height=600');

/** What a reset of screen n would take away, as short lines. from: the ready-made cockpit it began as. Empty when it has its ready-made setup already. */
export function lostByReset(n, { views, slots }, viewNames, from = null) {
  const start = startOf(from, n);
  const name = (view, s) => (view ? namesIn(s, viewNames)[view] ?? view : 'not set');
  const lost = Object.entries(SITUATIONS).filter(([s]) => views[s] !== start[s]).map(([s, label]) => `${label}: ${name(views[s], s)} becomes ${name(start[s], s)}`);
  const pieces = Object.values(slots).reduce((sum, view) => sum + Object.keys(view).length, 0);
  if (pieces) lost.push(pieces === 1 ? '1 swapped gauge or key goes back' : `${pieces} swapped gauges and keys go back`);
  return lost;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const reason = (err) => (err instanceof SyntaxError ? 'Star Glass did not answer.' : err.message);

/**
 * The Situations page, on the main page. viewNames: { name: title }. Needs ui.css and setup.css.
 * Call update(data) when the server says the setup changed, and situation(name or null) when the player's situation does.
 */
export function mountSetup(host, { viewNames: ready, open = openScreen }) {
  let viewNames = ready;
  let data = null;
  let undo = null; // { path, body, still(): nobody changed it since, focus }
  let queue = Promise.resolve(); // one change at a time, so an earlier answer never hides a later choice
  const cells = []; // [screen, situation, cell]
  const cellOf = (n, s) => cells.find((c) => c[0] === n && c[1] === s)[2].node;

  // ---- the message at the bottom ----
  const toast = el('div', 'ui-toast');
  const words = el('span');
  const back = button('Undo', goBack);
  const close = button('Close', () => { const to = focusTo; hide(); to?.focus(); }, 'ui-quiet');
  toast.append(words, back, close);
  const live = el('div'); live.setAttribute('role', 'status'); live.append(toast);
  let timer = null;
  let focusTo = null; // where the keyboard goes when the message closes
  const hide = () => { clearTimeout(timer); toast.hidden = true; undo = null; };
  /** A failure stays until it is closed; the rest goes by itself, but never from under the pointer or the keyboard. */
  function say(text, { before = null, bad = false, focus = null } = {}) {
    clearTimeout(timer);
    undo = before; focusTo = focus; back.hidden = !before; toast.hidden = false; toast.classList.toggle('bad', bad); set(words, text);
    const later = () => { timer = setTimeout(() => (toast.matches(':hover,:focus-within') ? later() : hide()), TOAST_MS); };
    if (!bad) later();
    if (focus?.getBoundingClientRect().bottom > toast.getBoundingClientRect().top) focus.scrollIntoView({ block: 'center' }); // the message must not cover what it is about
  }
  function goBack() {
    const u = undo; const to = focusTo;
    if (!u) return;
    back.disabled = true;
    run(async () => {
      if (!u.still()) { say('Not undone: it was changed somewhere else since.', { bad: true, focus: to }); return; }
      take(await post(u.path, u.body)); say('Undone. It is as it was before.', { focus: to });
    }, (why) => say(`Not undone. ${why}`, { bad: true, before: u, focus: to })).then(() => { back.disabled = false; (back.hidden ? to : back)?.focus(); });
  }

  // ---- changes ----
  /** Does one change after the ones before it. failed(why) is called if it does not work. */
  const run = (change, failed) => { queue = queue.then(change).catch((err) => failed(reason(err))); return queue; };
  const take = (r) => {
    if (r.screens) return update(r);
    const c = data.cockpits[r.cockpit]; const screens = { ...c.screens, [r.screen]: { views: r.views, slots: r.slots } }; // the cockpit in use may be another one by now
    update({ ...data, ...(r.cockpit === data.active && { screens }), cockpits: { ...data.cockpits, [r.cockpit]: { ...c, screens } } });
  };
  /** The screens of the cockpit a change was made in, as they are now. */
  const inside = (cockpit) => data.cockpits[cockpit]?.screens;

  const setCell = (n, s, view, cockpit = data.active) => run(async () => {
    const old = inside(cockpit)?.[n].views[s];
    if (old === view) return;
    take(await post('/api/setup/cell', { cockpit, screen: n, situation: s, view, was: old }));
    say(view ? `Screen ${n}, ${SITUATIONS[s]}: ${namesIn(s, viewNames)[view]}.` : `Screen ${n}, ${SITUATIONS[s]}: not set. The screen keeps its view.`,
      { focus: cellOf(n, s), before: { path: '/api/setup/cell', body: { cockpit, screen: n, situation: s, view: old, was: view }, still: () => inside(cockpit)?.[n].views[s] === view } });
  }, (why) => say(`Not saved. Screen ${n}, ${SITUATIONS[s]} is as it was. ${why}`, { bad: true, focus: cellOf(n, s) }));

  const reset = (n, from, cockpit) => run(async () => {
    const old = inside(cockpit)[n];
    take(await post('/api/setup/reset', { cockpit, screen: n }));
    const now = inside(cockpit)[n];
    say(`Screen ${n} has its ready-made setup.`, { focus: from, before: { path: '/api/setup/screen', body: { ...old, cockpit, screen: n }, still: () => same(inside(cockpit)?.[n], now) } });
  }, (why) => say(`Screen ${n} was not reset. ${why}`, { bad: true, focus: from }));

  const load = (f, from, cockpit = data.active) => run(async () => {
    if (f.size > MAX_FILE) throw new Error('It is too large to be a Star Glass setup.');
    let json;
    try { json = JSON.parse(await f.text()); } catch { throw new Error('This file is not a Star Glass setup.'); }
    const path = `/api/setup/import?cockpit=${cockpit}`; const old = { ...data, screens: inside(cockpit) };
    const r = await post(path, json);
    take(r);
    const now = inside(cockpit);
    const left = r.ignored ? ` ${r.ignored === 1 ? '1 entry this version does not know was' : `${r.ignored} entries this version does not know were`} left out.` : '';
    say(`The setup from ${f.name} is in use.${left}`, { focus: from, before: { path, body: old, still: () => same(inside(cockpit), now) } });
  }, (why) => say(`${f.name} was not loaded and nothing was changed. ${why}`, { bad: true, focus: from }));

  // ---- the question before a reset ----
  const ask = el('dialog', 'setup-ask ui-panel');
  function askReset(n, from) {
    const cockpit = data.active; // the one that is asked about, also if the player takes another ship meanwhile
    const lost = lostByReset(n, data.screens[n], viewNames, data.cockpits?.[cockpit]?.from);
    if (!lost.length) return say(`Screen ${n} already has its ready-made setup.`, { focus: from });
    const title = el('h2', '', `Reset Screen ${n}?`); title.id = 'setup-ask-title';
    const what = el('ul'); what.append(...lost.map((l) => el('li', '', l)));
    const buttons = el('div', 'setup-ask-keys');
    buttons.append(button('Cancel', () => ask.close()), button(`Reset Screen ${n}`, () => { ask.close(); reset(n, from, cockpit); }, 'ui-danger'));
    ask.setAttribute('aria-labelledby', title.id);
    ask.replaceChildren(title, el('p', '', 'It goes back to the ready-made setup. You lose:'), what, buttons);
    ask.showModal(); // Escape closes it, and the keyboard returns to where it was
  }

  // ---- the table ----
  const table = el('table', 'setup-table');
  const top = el('tr');
  top.append(el('td'), ...SCREENS.map((n) => {
    const h = el('th'); h.scope = 'col'; h.dataset.screen = n;
    const buttons = el('div');
    const o = button('Open', () => Promise.resolve(open(n)).catch((err) => say(`Screen ${n} did not open. ${err.message}`, { bad: true, focus: o }))); const r = button('Reset', () => askReset(n, r), 'ui-quiet');
    o.setAttribute('aria-label', `Open Screen ${n}`); r.setAttribute('aria-label', `Reset Screen ${n}`);
    buttons.append(o, r);
    h.append(el('strong', '', `Screen ${n}`), buttons);
    return h;
  }));
  const rows = Object.entries(SITUATIONS).map(([s, label]) => {
    const tr = el('tr'); tr.dataset.situation = s;
    const h = el('th'); h.scope = 'row';
    const now = el('b', 'ui-chip', 'Now'); now.hidden = true;
    h.append(el('span', '', label), now);
    tr.append(h, ...SCREENS.map((n) => {
      const td = el('td'); td.dataset.screen = n;
      const cell = viewSelect(namesIn(s, viewNames), `Screen ${n}, ${label}`, (view) => setCell(n, s, view), NOT_SET);
      cells.push([n, s, cell]);
      td.append(cell.node);
      return td;
    }));
    return { s, tr, now };
  });
  const [head, body] = [el('thead'), el('tbody')];
  head.append(top); body.append(...rows.map((r) => r.tr)); table.append(head, body);

  // ---- which screens are in view: two to four in a wide window, one in a narrow one ----
  const columns = [...table.querySelectorAll('[data-screen]')];
  function picker(cls, label, choices, mark) {
    const box = el('div', `ui-pick ${cls}`); box.setAttribute('role', 'group'); box.setAttribute('aria-label', label);
    const pick = (choice) => {
      for (const b of box.children) b.setAttribute('aria-pressed', b.dataset.screens === choice);
      for (const c of columns) c.classList.toggle(mark, choice.split(' ').includes(c.dataset.screen));
    };
    box.append(...choices.map(([text, screens, full]) => { const b = button(text, () => pick(b.dataset.screens)); b.dataset.screens = screens.join(' '); if (full) b.setAttribute('aria-label', full); return b; }));
    pick(box.firstChild.dataset.screens);
    return box;
  }
  const few = picker('setup-few', 'Screens to show', GROUPS, 'wide');
  const one = picker('setup-one', 'Screen to set up', SCREENS.map((n) => [String(n), [n], `Screen ${n}`]), 'picked');

  // ---- the page ----
  const file = el('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
  const choose = button('Load from a file', () => file.click());
  file.onchange = () => { const f = file.files[0]; if (f) load(f, choose).then(() => { file.value = ''; }); }; // emptied, so the same file can be picked again
  const save = button('Save to a file', () => { const a = el('a'); a.href = '/api/setup/export'; a.download = 'star-glass-setup.json'; a.click(); });
  const intro = el('div', 'ui-head');
  intro.append(el('h1', '', 'Situations'), choose, save, file, el('p', '', 'Pick what each screen shows; it switches by itself when your situation changes, unless a view is pinned there.'));
  const bar = el('header'); const which = el('p', 'setup-which'); const whose = el('b'); const link = el('a', '', 'Open the Cockpit builder'); link.href = '#cockpit';
  which.append('Cockpit: ', whose, '. ', link); bar.append(el('h2', '', 'What each screen shows'), few, one, which);
  const panel = el('section', 'ui-panel'); panel.append(bar, table);
  const problem = el('section', 'ui-panel ui-empty');
  const why = el('p');
  problem.append(el('b', '', 'The setup could not be read'), why, button('Try again', () => read()));
  host.classList.add('setup', 'ui-page');
  host.replaceChildren(intro, panel, problem, el('p', 'setup-note', 'The file holds this table and the views you made, not your other cockpits. Your passphrase, devices, pictures and logbook are never in it.'), ask, live);
  hide(); panel.hidden = true; problem.hidden = true; choose.disabled = true; save.disabled = true;

  function update(next) {
    const { name } = next.cockpits[next.active]; const other = data && data.active !== next.active;
    set(whose, name);
    if (other) say(`Your screens use the cockpit ${name} now, so this page shows that one.`);
    data = next; viewNames = { ...ready, ...ownNames(next.own) };
    for (const [, s, cell] of cells) cell.names(namesIn(s, viewNames));
    for (const [n, s, cell] of cells) cell.put(next.screens[n]?.views[s]);
    GROUPS.forEach(([label, screens], i) => { // screens out of view that change by themselves are mentioned
      const used = i ? screens.filter((n) => Object.values(next.screens[n]?.views ?? {}).some(Boolean)).length : 0;
      set(few.children[i], used ? `${label} (${used} in use)` : label);
    });
    panel.hidden = false; problem.hidden = true; choose.disabled = false; save.disabled = false;
  }
  const read = () => get('/api/setup').then(update, (err) => { if (data) return; set(why, reason(err)); problem.hidden = false; });
  return {
    ready: read(), update,
    situation: (s) => { for (const r of rows) { const on = r.s === s; r.now.hidden = !on; if (on) r.tr.setAttribute('aria-current', 'true'); else r.tr.removeAttribute('aria-current'); } },
  };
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

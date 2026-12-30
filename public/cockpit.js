// The Cockpit builder page: a picture of the player's desk, the views to put on it, and which ship uses which cockpit.
// Every change is saved at once and can be undone. Each says what was there before, so that a change made on another device
// in the meantime is never lost without a word. What a cockpit is, and the rules around it, are in cockpits.js.
import { el, set, show, list, svg, post, request } from './shared.js';
import { SECTIONS } from './mfd.js';
import { SITUATIONS, SCREENS } from './situations.js';
import { namesIn } from './setup.js';
import { onFoot, piecesOf as allPieces } from './board.js';
import { askFirst } from './ask.js';
import { watchNetwork } from './network.js';
import { openScreen, openHere, whereOpen } from './open-screens.js';
import { layoutOf, tells, drawing } from './cockpit-preview.js';
import { READY, KNOWN_SHIPS, NAME_MOST, matchFor, shipName, screensOf, readyFor, filled, onArrows, shapes, shapeName, sizeOnDesk, settleOn, startDesk, addScreen } from './cockpits.js';

const KEEPS = 'Keeps its view';
const NONE = '-'; // the template that takes a view away
const TOAST_MS = 9000;
const UNDO_MOST = 50;
const MAX_FILE = 8000000; // as MAX_IMPORT in src/setup.js
const HOLD_MS = 280; // a finger that rests this long picks a template up; a shorter move scrolls the page
const button = (text, press, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = press; return b; };
const named = (node, name) => { node.setAttribute('aria-label', name); return node; };
const kindOf = (situation) => (situation === 'ground' || situation === 'hover' ? situation : 'ship');
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const and = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0] ?? '');

/**
 * Lets a node be dragged. start(event) returns false to refuse; move and end get the pointer. A mouse drags after a few
 * pixels. A finger has to rest first (touch: 'hold'), so that the page still scrolls, or drags at once (touch: 'now').
 */
function drags(node, { touch = 'hold', start, move, end, cancel }) {
  let from = null; let on = false; let timer = null; let last = null; let roll = null;
  const begin = () => {
    if (on || !from || start(from) === false) return stop();
    on = true; document.documentElement.classList.add('dk-dragging'); move(last);
    roll = setInterval(() => { const by = last.clientY < 70 ? -12 : last.clientY > innerHeight - 50 ? 12 : 0; if (by) { scrollBy(0, by); move(last); } }, 16); // near an edge the page comes along
  };
  const moving = (e) => {
    if (e.pointerId !== from?.pointerId) return;
    last = e; if (on) { move(e); return; }
    const far = Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) > 6; if (!far) return;
    if (from.pointerType === 'touch' && touch === 'hold') stop(); else begin();
  };
  const up = (e) => { if (e.pointerId !== from?.pointerId) return; const was = on; stop(); if (was) { addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 60); end(e); } };
  const eat = (e) => { e.preventDefault(); e.stopPropagation(); }; // letting go is not a press
  const off = (e) => { if (e.type === 'keydown' && e.key !== 'Escape') return; if (e.pointerId !== undefined && e.pointerId !== from?.pointerId) return; const was = on; stop(); if (was) { e.stopPropagation(); cancel(); } };
  const still = (e) => { if (on) e.preventDefault(); };
  const LISTEN = [['pointermove', moving], ['pointerup', up], ['pointercancel', off], ['keydown', off]];
  function stop() {
    clearTimeout(timer); clearInterval(roll); from = null; on = false; document.documentElement.classList.remove('dk-dragging');
    for (const [type, fn] of LISTEN) removeEventListener(type, fn, true); removeEventListener('touchmove', still);
  }
  node.addEventListener('pointerdown', (e) => {
    if (e.button || from) return;
    from = last = e; for (const [type, fn] of LISTEN) addEventListener(type, fn, true);
    if (e.pointerType === 'touch') { addEventListener('touchmove', still, { passive: false }); if (touch === 'hold') timer = setTimeout(begin, HOLD_MS); }
  });
  node.addEventListener('contextmenu', (e) => { if (from?.pointerType === 'touch' || on) e.preventDefault(); });
  node.addEventListener('dragstart', (e) => e.preventDefault());
}

export function mountCockpit(host) {
  let state = null; let data = null; // the whole setup, as the server keeps it
  let at = null; // the cockpit in view. It never changes by itself: the player may be in the middle of something
  let situation = null; let mode = 'views'; let picked = null; // { view } from the list, or { screen }
  let here = new Set(); let net = null; let ships = [];
  const past = []; let queue = Promise.resolve(); let busyDrag = false;
  let moving = null; // the desk while a screen is being moved
  let pushed = null; // arrow keys: { was, timer }
  host.classList.add('ui-page', 'cockpit');

  const cockpit = () => data.cockpits[at]; const screens = () => cockpit().screens; const desk = () => moving ?? data.desk;
  const viewOf = (n) => screens()[n]?.views[situation] ?? null;
  const names = () => ({ ...namesIn(situation, state.viewNames), [NONE]: KEEPS });
  const nameOf = (view) => (view ? names()[view] ?? view : KEEPS);
  const piecesOf = (view, shape = null, chosen = {}) => layoutOf(view, { own: data.own, kind: kindOf(situation), shape, chosen });
  /** On foot only Mobi-Glass, and views of the player's own with something in them for that, show anything. */
  const useless = (view) => situation === 'foot' && view && !['pilot', 'checklists'].includes(view) && !(data.own[view] && onFoot(allPieces(data.own[view])));

  // ---- messages ----
  const toast = el('div', 'ui-toast'); const words = el('span'); const back = button('Undo', () => undo()); const close = button('Close', () => hide(), 'ui-quiet');
  toast.append(words, back, close); const live = el('div'); live.setAttribute('role', 'status'); live.append(toast); let timer = null;
  const hide = () => { clearTimeout(timer); toast.hidden = true; };
  function say(text, { bad = false, undoable = false } = {}) {
    clearTimeout(timer); set(words, text); toast.hidden = false; toast.classList.toggle('bad', bad); back.hidden = !undoable;
    const later = () => { timer = setTimeout(() => (toast.matches(':hover,:focus-within') ? later() : hide()), TOAST_MS); }; if (!bad) later();
  }

  // ---- changes: one at a time, each with the way back ----
  const take = (next) => { data = next; if (!Object.hasOwn(data.cockpits, at)) { at = data.active; picked = null; } draw(); };
  /** way: { path, body } that undoes it, or null. Resolves with the answer, or null when it did not work. */
  function change(path, body, text, way = null) {
    const run = queue.then(async () => {
      const r = await post(path, body); take(r);
      if (way) { past.push({ ...way, text }); if (past.length > UNDO_MOST) past.shift(); }
      drawUndo(); if (text) say(text, { undoable: Boolean(way) });
      return r;
    }).catch((err) => { say(`Not saved. ${err.message}`, { bad: true }); draw(); return null; });
    queue = run; return run;
  }
  function undo() {
    if (pushed) savePushed();
    queue = queue.then(async () => {
      const last = past.pop(); if (!last) return;
      try { take(await post(last.path, last.body)); say('Undone.'); } catch (err) { say(`Not undone. ${err.message}`, { bad: true }); if (err.unreachable) past.push(last); }
      drawUndo();
    });
    return queue;
  }
  /** views: { screen: view or null } in the situation on show. */
  function cells(views, text) {
    const was = Object.fromEntries(Object.keys(views).map((n) => [n, viewOf(n)]));
    if (Object.entries(views).every(([n, v]) => was[n] === v)) return;
    const body = { cockpit: at, situation }; change('/api/cockpits/cells', { ...body, views, was }, text, { path: '/api/cockpits/cells', body: { ...body, views: was, was: views } });
  }
  function saveDesk(next, was, text) { if (JSON.stringify(next) !== JSON.stringify(was)) change('/api/desk', { desk: next, was }, text, { path: '/api/desk', body: { desk: was, was: next } }); }

  // ---- putting a view on a screen ----
  const put = (view, n) => cells({ [n]: view }, view ? `${nameOf(view)} is on Screen ${n}.` : `Screen ${n} keeps its view.`);
  const swap = (a, b) => cells({ [a]: viewOf(b), [b]: viewOf(a) }, `Screens ${a} and ${b} changed places.`);
  function drop(what, n) { if (what.screen) { if (what.screen !== n) swap(what.screen, n); } else put(what.view, n); }
  /** A press: the first picks something up, the second puts it down. */
  function press(what) {
    if (!picked) picked = what;
    else if (what.screen) { const from = picked; picked = null; drop(from, what.screen); }
    else if (picked.screen) { const { screen } = picked; picked = null; put(what.view, screen); }
    else picked = picked.view === what.view ? null : what;
    draw(); if (picked && !what.screen) stage.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }
  const letGo = () => { if (!picked) return; picked = null; draw(); };
  const ghost = el('div', 'dk-ghost'); ghost.hidden = true;
  const target = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.cockpit [data-screen]');
  let over = null; const mark = (node) => { if (node === over) return; over?.classList.remove('over'); over = node ?? null; over?.classList.add('over'); };
  function carries(node, what) {
    const done = () => { busyDrag = false; ghost.hidden = true; mark(null); draw(); };
    drags(node, {
      start() { if (mode !== 'views') return false; const w = what(); picked = null; busyDrag = true; const view = w.screen ? viewOf(w.screen) : w.view; ghost.replaceChildren(el('b', '', nameOf(view)), ...(view ? [drawing(piecesOf(view))] : [])); ghost.hidden = false; hide(); },
      move(e) { ghost.style.transform = `translate(${e.clientX > innerWidth - 170 ? e.clientX - 162 : e.clientX + 12}px,${e.clientY + 12}px)`; mark(target(e)); },
      end(e) { const n = Number(target(e)?.dataset.screen); const w = what(); done(); if (n) drop(w, n); }, cancel: done,
    });
  }

  // ---- head ----
  const undoKey = button('Undo', () => undo()); const drawUndo = () => { undoKey.disabled = !past.length; undoKey.title = past.at(-1)?.text ?? ''; };
  const file = el('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
  file.onchange = () => { const f = file.files[0]; if (f) load(f).then(() => { file.value = ''; }); };
  const head = el('div', 'ui-head');
  head.append(el('h1', '', 'Cockpit builder'), undoKey, button('Load from a file', () => file.click()), button('New cockpit', () => askNew(), 'ui-main'), file, el('p', '', 'Say how your screens stand on your desk, and put a view on each. A ship can have a cockpit of its own that comes up when you take its controls.'));

  // ---- which cockpit ----
  const which = el('section', 'ui-panel dk-which'); const choose = el('select', 'ui-field'); choose.onchange = () => { at = choose.value; picked = null; draw(); };
  const chosen = el('label', 'dk-label', 'Cockpit'); chosen.append(choose);
  const inUse = el('span', 'ui-state good', 'On your screens now'); const normal = el('span', 'ui-chip', 'Normal cockpit');
  const useKey = button('Use now', () => change('/api/cockpits/use', { cockpit: at }, `Your screens use ${cockpit().name} until you take another ship.`)); const baseKey = button('Make normal', () => change('/api/cockpits/base', { cockpit: at }, `${cockpit().name} is for every ship without its own.`, { path: '/api/cockpits/base', body: { cockpit: data.base } }));
  const renameKey = button('Rename', () => askName(), 'ui-quiet'); const copyKey = button('Copy', () => copy(), 'ui-quiet'); const deleteKey = button('Delete', () => remove(), 'ui-quiet');
  const saveKey = button('Save to file', () => { const a = el('a'); a.href = `/api/cockpits/export?id=${at}`; a.download = ''; a.click(); }, 'ui-quiet');
  const row = el('div', 'dk-bar'); row.append(chosen, inUse, normal, el('span', 'dk-space'), useKey, baseKey, renameKey, copyKey, saveKey, deleteKey);
  const elsewhere = el('p', 'app-text'); which.append(row, elsewhere);
  const copy = () => { const from = cockpit().name; change('/api/cockpits/new', { name: free(from), from: at }, '').then((r) => { if (r) { at = r.id; draw(); say(`${cockpit().name} was made from ${from}.`); choose.focus(); } }); };
  async function remove() {
    const { name, ships: own } = cockpit(); const id = at;
    if (!await askFirst(`Delete ${name}?`, `${own.length ? `${and(own.map(shipName))} will use the normal cockpit. ` : ''}The views you made yourself stay. This cannot be undone.`, 'Delete')) return;
    if (await change('/api/cockpits/delete', { cockpit: id }, `${name} was deleted.`)) { for (let i = past.length - 1; i >= 0; i--) if (past[i].body.cockpit === id) past.splice(i, 1); drawUndo(); choose.focus(); }
  }
  const free = (name) => { const used = new Set(Object.values(data.cockpits).map((c) => c.name.toLowerCase())); let out = name; for (let n = 2; used.has(out.toLowerCase()); n++) out = `${name.replace(/ \d+$/, '').slice(0, NAME_MOST - 4)} ${n}`; return out; };
  async function load(f) {
    try {
      if (f.size > MAX_FILE) throw new Error('It is too large to be a Star Glass cockpit.');
      let json; try { json = JSON.parse(await f.text()); } catch { throw new Error('This file is not a Star Glass cockpit.'); }
      const r = await post('/api/cockpits/import', json); at = r.id; picked = null; take(r);
      say(`${cockpit().name} was added${r.ignored ? `, without ${count(r.ignored, 'part')} this version does not know` : ''}. Nothing else changed.`);
    } catch (err) { say(`${f.name} was not loaded. ${err.message}`, { bad: true }); }
  }

  // ---- dialogs ----
  function dialog(title, ...nodes) {
    const box = el('dialog', 'ui-panel ui-ask dk-ask'); const h = el('h2', '', title); h.id = 'dk-ask-title'; box.setAttribute('aria-labelledby', h.id);
    const form = el('form'); const bad = el('p', 'app-note bad'); bad.setAttribute('role', 'alert'); bad.hidden = true; form.append(h, ...nodes, bad); box.append(form); document.body.append(box); box.onclose = () => box.remove();
    return { box, form, fail: (why) => { set(bad, why); bad.hidden = false; }, keys(label) { const k = el('div', 'ui-tools'); const go = el('button', 'ui-main', label); k.append(button('Cancel', () => box.close()), go); form.append(k); box.showModal(); return go; } };
  }
  const nameField = (value) => { const i = el('input', 'ui-field'); i.value = value; i.maxLength = NAME_MOST; i.required = true; const l = el('label', 'dk-label', 'Name'); l.append(i); return { node: l, input: i }; };
  function askName() {
    const n = nameField(cockpit().name); const id = at; const was = cockpit().name; const d = dialog('Rename this cockpit', n.node); const go = d.keys('Rename'); n.input.select();
    d.form.onsubmit = async (e) => { e.preventDefault(); go.disabled = true; try { const name = n.input.value; const r = await post('/api/cockpits/rename', { cockpit: id, name }); d.box.close(); past.push({ path: '/api/cockpits/rename', body: { cockpit: id, name: was }, text: 'Rename' }); drawUndo(); take(r); say(`Now called ${r.cockpits[id].name}.`, { undoable: true }); } catch (err) { go.disabled = false; d.fail(err.message); } };
  }
  /** Small pictures of the screens of a ready-made cockpit, in a ship. */
  const sketch = (of) => { const box = el('div', 'dk-sketch'); for (const n of SCREENS.slice(0, filled(of))) { const v = of[n].views.ship; const one = el('div'); if (v) one.append(drawing(layoutOf(v, { own: data.own }))); box.append(one); } return box; };
  function askNew(pick = readyFor(data.desk.length || 4)) {
    const n = nameField(''); let typed = false; n.input.oninput = () => { typed = true; };
    const choices = el('div', 'dk-choices'); choices.setAttribute('role', 'radiogroup'); choices.setAttribute('aria-label', 'Start from');
    const suggest = (name) => { if (!typed) n.input.value = free(name); };
    const add = (group, key, title, about, of) => {
      const l = el('label', 'dk-choice'); const r = el('input'); r.type = 'radio'; r.name = 'from'; r.value = key; r.checked = key === pick; r.onchange = () => suggest(title);
      const text = el('span'); text.append(el('b', '', title), el('small', '', about)); l.append(r, text, ...(of ? [sketch(of)] : [])); group.append(l); if (r.checked) suggest(title);
    };
    const group = (title) => { const g = el('div', 'dk-group'); g.append(el('h3', '', title)); choices.append(g); return g; };
    const [size, use, other] = [group('By number of screens'), group('By what you do'), group('Something else')];
    for (const [key, r] of Object.entries(READY)) add(r.purpose ? use : size, key, r.name, r.about, screensOf(key));
    add(other, 'copy', cockpit().name, 'A copy of the cockpit in view.', screens()); add(other, 'empty', 'Empty', 'Every screen keeps the view it has until you put one there.');
    const from = at; const d = dialog('New cockpit', choices, n.node); d.box.classList.add('dk-new'); const go = d.keys('Make it'); choices.querySelector(':checked')?.focus(); choices.querySelector(':checked')?.scrollIntoView({ block: 'nearest' });
    d.form.onsubmit = async (e) => {
      e.preventDefault(); go.disabled = true; const key = new FormData(d.form).get('from');
      try { const r = await post('/api/cockpits/new', { name: n.input.value, ...(key === 'copy' ? { from } : key === 'empty' ? {} : { ready: key }) }); d.box.close(); at = r.id; picked = null; take(r); say(`${cockpit().name} was made. Your other cockpits are as they were.`); choose.focus(); } catch (err) { go.disabled = false; d.fail(err.message); }
    };
  }

  // ---- the desk ----
  const work = el('div', 'dk-work'); const deskPanel = el('section', 'ui-panel dk-desk'); const top = el('header'); const deskTitle = el('h2', '', 'Your desk');
  const modes = el('div', 'ui-pick'); modes.setAttribute('role', 'group'); modes.setAttribute('aria-label', 'What to change');
  const modeKeys = [['views', 'Place views'], ['desk', 'Arrange screens']].map(([m, label]) => { const b = button(label, () => { if (pushed) savePushed(); mode = m; picked = null; draw(); }); b.dataset.mode = m; return b; }); modes.append(...modeKeys);
  const hint = el('p'); hint.setAttribute('role', 'status'); top.append(deskTitle, modes, hint);
  const situations = el('div', 'ui-pick dk-situations'); situations.setAttribute('role', 'group'); situations.setAttribute('aria-label', 'Situation to arrange');
  const situationKeys = Object.entries(SITUATIONS).map(([s, label]) => { const b = button(label, () => { situation = s; picked = null; draw(); }); b.dataset.s = s; const now = el('span', 'ui-chip', 'Now'); b.append(now); return { s, b, now }; }); situations.append(...situationKeys.map((k) => k.b));
  const stage = el('div', 'dk-stage'); const tiles = new Map();
  const start = el('div', 'ui-empty dk-start'); const startKeys = el('div', 'ui-tools');
  startKeys.append(...SCREENS.map((n) => named(button(`${n}`, () => { saveDesk(startDesk(n), data.desk, `Your desk has ${count(n, 'screen')}. Press Arrange screens to move them and set their shape.`); }), count(n, 'screen'))));
  start.append(el('b', '', 'How many screens do you have?'), el('p', '', 'Count the touch screens, monitors, tablets and phones that show Star Glass, not the monitor you play on.'), startKeys);
  const spare = el('div', 'dk-spare'); const gap = el('div', 'dk-gap');
  const rows = el('ul', 'ui-rows dk-rows'); const addRow = el('div', 'app-end'); const addKey = button('Add a screen', () => { const next = addScreen(data.desk); const n = next.find((d) => !data.desk.some((o) => o.screen === d.screen))?.screen; saveDesk(next, data.desk, `Screen ${n} was added.`); }); addRow.append(addKey);
  deskPanel.append(top, situations, start, stage, gap, spare, rows, addRow);

  /** One screen of the desk, or one that the desk does not have. It stays the same node, so the keyboard keeps its place. */
  function tile(n) {
    if (tiles.has(n)) return tiles.get(n);
    const node = el('button', 'dk-tile'); node.type = 'button'; node.dataset.screen = n;
    const bar = el('span', 'dk-top'); const num = el('b', 'dk-num', String(n)); const name = el('span', 'dk-name'); const open = el('span', 'ui-state good dk-open', 'Open'); bar.append(num, name, open);
    const pic = el('span', 'dk-face'); const foot = el('span', 'dk-foot'); node.append(bar, pic, foot);
    node.onclick = () => { if (mode === 'views') press({ screen: n }); };
    node.onkeydown = (e) => {
      const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (mode !== 'desk' || !by) return;
      e.preventDefault(); nudge(n, by.map((v) => v * (e.shiftKey ? 10 : 2)));
    };
    carries(node, () => ({ screen: n }));
    let from = null; let was = null;
    drags(node, {
      touch: 'now',
      start(e) { if (mode !== 'desk') return false; if (pushed) savePushed(); busyDrag = true; was = data.desk; const { x, y } = was.find((d) => d.screen === n); from = { x, y, px: e.clientX, py: e.clientY }; node.classList.add('held'); hide(); },
      move(e) { const k = scale.k; from.nx = Math.round(from.x + (e.clientX - from.px) / k); from.ny = Math.round(from.y + (e.clientY - from.py) / k); node.style.left = `${(from.nx - scale.x) * k}px`; node.style.top = `${(from.ny - scale.y) * k}px`; },
      end() { busyDrag = false; node.classList.remove('held'); const next = settleOn(was, { ...was.find((d) => d.screen === n), x: from.nx, y: from.ny }); moving = next; draw(); saveDesk(next, was, `Screen ${n} was moved.`); queue.then(() => { moving = null; draw(); }); },
      cancel() { busyDrag = false; node.classList.remove('held'); draw(); },
    });
    const one = { node, name, open, pic, foot }; tiles.set(n, one); return one;
  }
  /** Arrow keys move a screen by a step, or past the one that is in the way. Saved once the keys rest. */
  function nudge(n, [dx, dy]) {
    pushed ??= { was: data.desk, n }; clearTimeout(pushed.timer); if (pushed.n !== n) { savePushed(); pushed = { was: moving ?? data.desk, n }; }
    const now = desk(); const one = now.find((d) => d.screen === n); let next = settleOn(now, { ...one, x: one.x + dx, y: one.y + dy });
    if (JSON.stringify(next) === JSON.stringify(now)) { // held by its neighbour: jump over it
      const other = now.filter((d) => d.screen !== n); const [w, h] = sizeOnDesk(one.shape); let to = { ...one };
      for (let i = 0; i < 20; i++) { to = { ...to, x: to.x + dx, y: to.y + dy }; if (other.every((o) => { const [ow, oh] = sizeOnDesk(o.shape); return to.x >= o.x + ow + 1 || o.x >= to.x + w + 1 || to.y >= o.y + oh + 1 || o.y >= to.y + h + 1; })) { next = settleOn(now, to); break; } }
    }
    moving = next; draw(); pushed.timer = setTimeout(savePushed, 700);
  }
  function savePushed() { const p = pushed; if (!p) return; clearTimeout(p.timer); pushed = null; const next = moving; saveDesk(next, p.was, `Screen ${p.n} was moved.`); queue.then(() => { if (!pushed) { moving = null; draw(); } }); }

  // ---- the views to put on a screen ----
  const palette = el('section', 'ui-panel dk-views'); const paletteTop = el('header'); paletteTop.append(el('h2', '', 'Views')); const cards = el('div', 'dk-cards'); palette.append(paletteTop, cards);
  work.append(deskPanel, palette);

  // ---- ships ----
  const shipPanel = el('section', 'ui-panel'); const shipTop = el('header'); const shipTitle = el('h2', '', 'Ships for this cockpit'); const shipAbout = el('p'); shipTop.append(shipTitle, shipAbout);
  const shipNow = el('div', 'dk-now'); const shipWords = el('p'); const shipKey = button('', () => shipKey.act?.()); shipNow.append(shipWords, shipKey);
  const shipList = el('ul', 'ui-rows'); const shipForm = el('form', 'ui-tools dk-add'); const shipField = el('input', 'ui-field'); shipField.maxLength = 60; shipField.setAttribute('list', 'dk-ships'); shipField.autocomplete = 'off'; const known = el('datalist'); known.id = 'dk-ships';
  const shipLabel = el('label', 'dk-label', 'Add a ship'); shipLabel.append(shipField); shipForm.append(shipLabel, known, el('button', '', 'Add'), el('p', 'ui-sub', 'Cutlass covers every ship with Cutlass in its name. Cutlass Black goes before it for that model.'));
  shipForm.onsubmit = (e) => { e.preventDefault(); const v = shipField.value.trim(); if (v) giveShip(v, at).then((r) => { if (r) { shipField.value = ''; shipField.focus(); } }); };
  shipPanel.append(shipTop, shipNow, shipList, shipForm);
  const holderOf = (ship) => Object.entries(data.cockpits).find(([, c]) => c.ships.some((s) => s.toLowerCase() === ship.toLowerCase()))?.[0] ?? null;
  const giveShip = (ship, id) => { const was = holderOf(ship); return change('/api/cockpits/ship', { ship, cockpit: id }, id ? `${shipName(ship)} uses ${data.cockpits[id].name}.` : `${shipName(ship)} has no cockpit of its own any more.`, { path: '/api/cockpits/ship', body: { ship, cockpit: was } }); };

  const loading = el('p', 'app-text', 'Waiting for Star Glass.');
  const main = el('div', 'dk-main'); main.append(which, work, shipPanel); main.hidden = true;
  host.append(head, loading, main, live, ghost); hide();
  host.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && picked) { e.preventDefault(); letGo(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !e.target.closest('input')) { e.preventDefault(); undo(); }
  });

  // ---- drawing ----
  let scale = { k: 1, x: 0, y: 0 };
  function place() {
    const all = data ? desk() : []; if (!all.length || !stage.clientWidth) return;
    const room = mode !== 'desk' ? 0 : stage.clientWidth < 600 ? 3 : 8; const boxes = all.map((d) => [d, ...sizeOnDesk(d.shape)]);
    if (!busyDrag) {
      const x = -room; const y = -room; const w = Math.max(...boxes.map(([d, bw]) => d.x + bw)) + room - x; const h = Math.max(...boxes.map(([d, , bh]) => d.y + bh)) + room - y;
      const k = Math.min(stage.clientWidth / w, Math.max(280, innerHeight * .6) / h, 30); scale = { k, x: x - (stage.clientWidth / k - w) / 2, y }; stage.style.height = `${Math.ceil(h * k)}px`;
    }
    for (const [d, w, h] of boxes) { const { node } = tile(d.screen); if (node.classList.contains('held')) continue; Object.assign(node.style, { left: `${(d.x - scale.x) * scale.k}px`, top: `${(d.y - scale.y) * scale.k}px`, width: `${w * scale.k}px`, height: `${h * scale.k}px` }); }
  }
  new ResizeObserver(() => place()).observe(stage);

  function drawTile(n, shape, extra, where) {
    const t = tile(n); const view = viewOf(n); const title = nameOf(view); const arranging = mode === 'desk';
    set(t.name, arranging ? shapeName(shape) : title); show(t.open, where);
    const more = extra?.length ? `On the arrows: ${extra.map(nameOf).join(', ')}` : ''; const foot = arranging ? '' : useless(view) ? 'Shows nothing on foot' : more;
    set(t.foot, foot); show(t.foot, foot); t.node.classList.toggle('keep', !view && !arranging); t.node.classList.toggle('arrange', arranging);
    if (arranging) t.node.removeAttribute('aria-pressed'); else t.node.setAttribute('aria-pressed', picked?.screen === n);
    named(t.node, arranging ? `Screen ${n}, ${shapeName(shape)}. The arrow keys move it.` : [`Screen ${n}: ${title}`, foot, where].filter(Boolean).join('. '));
    const layout = view && !arranging ? piecesOf(view, shape, screens()[n].slots[view]) : null;
    list(t.pic, layout ? JSON.stringify(layout) : 'none', () => (layout ? [drawing(layout)] : []));
  }
  function drawDesk() {
    const all = desk(); const real = all.map((d) => d.screen); const everywhere = new Set([...here, ...(net?.here ?? [])]); const where = (n) => whereOpen(n, everywhere, net?.devices);
    show(start, !all.length); show(stage, all.length); show(modes, all.length); show(situations, all.length && mode === 'views');
    for (const b of modeKeys) b.setAttribute('aria-pressed', b.dataset.mode === mode);
    for (const { s, b, now } of situationKeys) { b.setAttribute('aria-pressed', s === situation); show(now, s === state.situation); }
    set(deskTitle, all.length ? `Your desk: ${count(all.length, 'screen')}` : 'Your desk');
    set(hint, !all.length ? '' : mode === 'desk' ? 'Drag each screen to where it stands, or move it with the arrow keys. Screen 1 is the most important one.'
      : !picked ? 'Drag a view onto a screen, or from one screen to another to swap them. Or press one, then the other.'
        : picked.screen ? `Screen ${picked.screen} is picked. Press another screen to swap, or a view to put there. Escape lets go.` : `${nameOf(picked.view)} is picked. Press the screen it goes on. Escape lets go.`);
    const extra = onArrows(screens(), all, situation);
    for (const d of all) drawTile(d.screen, d.shape, extra[d.screen], where(d.screen));
    const missing = all.length && mode === 'views' ? SCREENS.filter((n) => !real.includes(n) && n <= filled(screens())) : [];
    for (const n of missing) drawTile(n, null, null, '');
    if (!busyDrag) {
      const now = all.map((d) => tile(d.screen).node); if ([...stage.children].some((c, i) => c !== now[i]) || stage.children.length !== now.length) { const f = document.activeElement; stage.replaceChildren(...now); if (now.includes(f)) f.focus({ preventScroll: true }); }
      list(spare, JSON.stringify([missing]), () => {
        if (!missing.length) return [];
        const grid = el('div', 'dk-missing'); grid.append(...missing.map((n) => { const { node } = tile(n); node.removeAttribute('style'); return node; }));
        const h = el('h3', '', 'On the arrows'); return [h, el('p', 'ui-sub', `This cockpit fills ${count(missing.length, 'screen')} your desk does not have. What they would show comes first when you press the arrows on a screen. Drag one onto your desk to swap it in.`), grid];
      });
    }
    show(spare, missing.length); place();
    // a cockpit that leaves screens of this desk empty
    const empty = all.length && mode === 'views' ? real.filter((n) => !Object.values(screens()[n].views).some(Boolean)) : []; const better = readyFor(all.length);
    list(gap, JSON.stringify([empty, at]), () => (empty.length ? [el('p', '', `${and(empty.map((n) => `Screen ${n}`))} ${empty.length > 1 ? 'have' : 'has'} nothing set in this cockpit, so ${empty.length > 1 ? 'they keep' : 'it keeps'} the view you leave there.`), button(`Start from ${READY[better].name}`, () => askNew(better))] : [])); show(gap, empty.length);
    // the same desk as a list
    const arranging = all.length > 0 && mode === 'desk'; show(rows, arranging); show(addRow, arranging); addKey.disabled = all.length >= SCREENS.length;
    if (arranging) drawRows(all, where);
  }
  function drawRows(all, where) {
    const focus = rows.contains(document.activeElement) ? document.activeElement.dataset.f : null;
    list(rows, JSON.stringify([all, all.map((d) => where(d.screen)), shapes()]), () => all.map((d) => {
      const n = d.screen; const li = el('li'); const now = where(n); const field = (label, options, value, on, f) => { const s = el('select', 'ui-field'); s.append(...options); s.value = value; s.onchange = () => on(s.value); s.dataset.f = `${f}${n}`; const l = el('label', 'dk-label', label); l.append(s); named(s, `${label} of Screen ${n}`); return l; };
      const number = field('Number', SCREENS.map((o) => new Option(`Screen ${o}`, o)), n, (v) => renumber(n, Number(v)), 'n');
      const shape = field('Shape', [new Option(shapeName(null), ''), ...shapes().map((s) => new Option(shapeName(s), s))], d.shape ?? '', (v) => saveDesk(settleOn(data.desk, { ...d, shape: v || null }), data.desk, `Screen ${n}: ${shapeName(v || null)}.`), 's');
      const open = named(button('Open', async () => { try { await openScreen(n, state.info?.app); } catch (err) { say(err.message, { bad: true }); } look(); }), `Open Screen ${n}`); open.dataset.f = `o${n}`;
      const gone = named(button('Remove', () => { saveDesk(data.desk.filter((o) => o.screen !== n), data.desk, `Screen ${n} is off your desk. What it shows goes on the arrows.`); }, 'ui-quiet'), `Remove Screen ${n}`); gone.dataset.f = `r${n}`;
      li.append(number, shape, el('span', now ? 'ui-state good' : 'ui-state', now || 'Not open'), open, gone); return li;
    }));
    if (focus && !rows.contains(document.activeElement)) rows.querySelector(`[data-f=${focus}]`)?.focus({ preventScroll: true });
  }
  /** Another number for a screen. If another one has it, the two change numbers. */
  function renumber(n, to) {
    const next = data.desk.map((d) => ({ ...d, screen: d.screen === n ? to : d.screen === to ? n : d.screen })).sort((a, b) => a.screen - b.screen);
    saveDesk(next, data.desk, data.desk.some((d) => d.screen === to) ? `Screens ${n} and ${to} changed numbers.` : `Screen ${n} is Screen ${to} now.`);
  }
  const cardNodes = new Map();
  function drawCards() {
    show(palette, desk().length && mode === 'views');
    const all = [NONE, ...Object.keys(SECTIONS), ...Object.keys(data.own).sort((a, b) => data.own[a].name.localeCompare(data.own[b].name))]; const title = names();
    list(cards, JSON.stringify(all), () => {
      cardNodes.clear(); const make = (v) => {
        const view = v === NONE ? null : v; const b = el('button', 'dk-card'); b.type = 'button'; const pic = el('span', 'dk-face'); const name = el('b'); const text = el('small'); const used = el('span', 'ui-chip'); const w = el('span', 'dk-words'); w.append(name, text, used); b.append(pic, w);
        b.onclick = () => press({ view }); carries(b, () => ({ view })); cardNodes.set(v, { view, b, pic, name, text, used }); return b;
      };
      const mine = all.filter((v) => data.own[v]); const link = el('a', '', mine.length ? 'Make or change your own views' : 'Make a view of your own'); link.href = '#screens';
      return [...all.filter((v) => !data.own[v]).map(make), el('h3', '', 'My views'), ...mine.map(make), link];
    });
    for (const [v, c] of cardNodes) {
      const layout = c.view ? piecesOf(c.view) : null; const on = c.view ? SCREENS.filter((n) => viewOf(n) === c.view) : [];
      set(c.name, title[v] ?? data.own[v]?.name ?? v); set(c.text, layout ? (useless(c.view) ? 'Shows nothing on foot' : tells(layout.pieces)) : 'The screen does not change in this situation'); set(c.used, on.length ? `Screen ${on.join(', ')}` : ''); show(c.used, on.length);
      c.b.setAttribute('aria-pressed', Boolean(picked) && !picked.screen && picked.view === c.view);
      list(c.pic, layout ? JSON.stringify(layout) : 'none', () => (layout ? [drawing(layout)] : [svg('svg', { viewBox: '0 0 160 80', class: 'dk-pic keep', 'aria-hidden': 'true' }, svg('path', { d: 'M62 40H98', class: 'pen bold' }))]));
    }
  }
  function drawShips() {
    const { name, ships: mine } = cockpit(); const base = at === data.base; const craft = state.reading?.craft ?? null; const sure = craft && (craft.className ?? craft.name);
    set(shipAbout, base ? `${name} is the normal cockpit: every ship without one of its own uses it.` : mine.length ? `${name} comes up when you take the controls of one of these.` : `No ship uses ${name} yet. Add one, or make it the normal cockpit.`);
    show(shipNow, sure);
    if (sure) {
      const hit = matchFor(data.cockpits, craft); const uses = hit?.id ?? data.base; const label = craft.name ?? shipName(craft.className); const entry = craft.className ?? craft.name;
      set(shipWords, `You are in: ${label}. It uses ${data.cockpits[uses].name}${hit ? '' : ', the normal cockpit'}.`);
      set(shipKey, `Use ${name} for this ship`); show(shipKey, uses !== at); shipKey.act = () => giveShip(entry, at);
    }
    list(shipList, JSON.stringify([at, mine]), () => mine.map((s) => { const li = el('li'); li.append(el('span', 'ui-grow', shipName(s)), named(button('Remove', () => giveShip(s, null).then(() => shipField.focus()), 'ui-quiet'), `Remove ${shipName(s)}`)); return li; })); show(shipList, mine.length);
    const offered = [...new Map([...ships, ...KNOWN_SHIPS].map((s) => [s.toLowerCase(), s])).values()].filter((s) => !holderOf(s)); list(known, offered.join('|'), () => offered.map((s) => new Option(s, s)));
  }
  function draw() {
    if (!data || !state || busyDrag) return;
    show(loading, false); show(main, true);
    const all = Object.entries(data.cockpits); list(choose, JSON.stringify(all.map(([id, c]) => [id, c.name])), () => all.map(([id, c]) => new Option(c.name, id))); choose.value = at;
    const active = at === data.active; const base = at === data.base; show(inUse, active); show(normal, base); show(useKey, !active); show(baseKey, !base); show(deleteKey, !base);
    set(elsewhere, active ? '' : `Your screens show ${data.cockpits[data.active].name} now. You can change this one meanwhile.`); show(elsewhere, !active);
    drawUndo(); drawDesk(); drawCards(); drawShips();
  }
  async function look() { here = await openHere(); if (data) draw(); }
  const watch = watchNetwork((n) => { const news = JSON.stringify([n.here, n.devices]) !== JSON.stringify([net?.here, net?.devices]); net = n; look().then(() => news && draw()); });

  return {
    async opened() {
      watch.follow(host); if (data) { at = data.active; picked = null; }
      // The ships in the logbook, to choose from. Only this page on the gaming PC asks for them.
      try { const res = await request('/api/logbook'); const r = await res.json(); if (res.ok) { ships = r.choices?.ships ?? []; if (data) drawShips(); } } catch { /* the list that is built in is enough */ }
    },
    draw(s) {
      const before = state; state = { ...s };
      if (s.setup && s.setup !== before?.setup) { data = s.setup; if (!at || !Object.hasOwn(data.cockpits, at)) at = data.active; }
      situation ??= s.situation ?? (s.setup ? 'ship' : null);
      const craft = (x) => `${x?.reading?.craft?.className} ${x?.reading?.craft?.name}`;
      if (!before || before.setup !== s.setup || before.situation !== s.situation || before.info !== s.info || craft(before) !== craft(s)) draw();
    },
  };
}

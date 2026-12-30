// A checklist on a screen: the whole list, only its next step, or a view of its own that picks the list by itself.
// Which items are ticked comes from the reading (checklist-rules.js) and from the server, which keeps what was tapped, so
// every screen shows the same. Nothing here can press anything in the game: a tap only ticks an item.
import { el, set, show, post } from './shared.js';
import { allLists, listOf, look } from './checklist-rules.js';
import { setLists } from './board.js';
import { ARMED_MS, CALM_MS } from './press.js';

let data = { own: {}, ticks: {}, now: null }; let heard = false; let picked = null; // the list picked by hand where the list picks itself
/** What the server says: { own, ticks, now }. */
export function takeLists(next) { if (next.now !== data.now) picked = null; data = next; heard = true; if (picked && !listOf(picked, data.own)) picked = null; setLists(allLists(data.own)); }

/** The lists as the server has them. The page for making them gives another source, for a list that is not saved yet. */
const SERVER = {
  find(id) { const at = id === 'now' ? picked ?? data.now ?? 'takeoff' : id; const list = listOf(at, data.own); return list && { id: at, list, ticks: data.ticks[at] }; },
  /** False while the lists are still on their way; until then nothing is called deleted. */
  known: () => heard,
  names: () => Object.entries(allLists(data.own)).map(([id, l]) => [id, l.name]),
  tick: (id, item, on) => post('/api/checklists/tick', { id, item, on }), restart: (id) => post('/api/checklists/restart', { id }),
};
const MARK = { game: '✓', hand: '✓', over: '✓', lost: '!', wait: '', tap: '', unsent: '' };
const NOTE = { game: '', hand: 'By you', over: 'By you, game says no', lost: 'Not any more', wait: 'Not yet', tap: 'Tap', unsent: 'Not reported, tap' };
const noteOf = (r) => (r.now && r.state !== 'over' ? (r.state === 'lost' ? `${NOTE.lost}: ${r.now}` : `Now ${r.now}`) : NOTE[r.state]);
const REST_MS = 3000; // a list being used by hand does not move by itself
const UNDO_MS = 6000;

/** size: 'full', 'compact' or 'view'. Returns { node, update(reading) }. */
export function checklist(id, size, source = SERVER) {
  const node = el('div', 'ck'); node.dataset.size = size; const compact = size === 'compact'; const chooses = id === 'now' && !compact;
  const head = el('div', 'ck-head'); const name = el(chooses ? 'button' : 'div', 'ck-name'); const title = el('b'); const count = el('span', 'ck-count'); name.append(title, count);
  const again = el('button', 'mkey ck-again'); const word = el('span'); again.append(word); head.append(name, again);
  const track = el('i', 'ck-bar'); const rows = el('div', 'ck-list'); const quiet = el('p', 'ck-none'); node.append(head, track, rows, quiet);
  let last = null; let choosing = false; let moved = -Infinity; let touched = -Infinity; let next = null; let wanted = false;
  let armed = null; let undo = null; let problem = null; let now = null; // what is on show: { id, view }
  const clock = () => performance.now(); const calm = () => clock() - moved < CALM_MS; // it moved under the finger
  const again_ = () => update(last);
  async function send(run) { try { await run(); } catch (err) { problem = err.unreachable ? 'No answer' : err.message; setTimeout(() => { problem = null; again_(); }, 3000); } again_(); }
  function press(row) {
    if (!now || calm()) return; const r = now.view.rows.find((x) => x.id === row); if (!r || r.state === 'game') return;
    const on = !r.done; const list = now.id; touched = clock(); disarm(); if (compact && on) undo = { list, item: r.id, at: clock() };
    send(() => source.tick(list, r.id, on));
  }
  const disarm = () => { clearTimeout(armed); armed = null; };
  const undoing = () => (undo && undo.list === now?.id && clock() - undo.at < UNDO_MS && now.view.rows.some((r) => r.id === undo.item && (r.state === 'hand' || r.state === 'over')) ? undo : null);
  again.type = 'button'; again.onclick = () => {
    if (!now) return; const back = undoing(); if (back) { undo = null; send(() => source.tick(back.list, back.item, false)); return; }
    if (armed) { if (clock() - moved < CALM_MS) return; disarm(); const { id: list } = now; send(() => source.restart(list)); return; }
    if (now.view.tapped && !now.view.complete) { armed = setTimeout(() => { armed = null; again_(); }, ARMED_MS); moved = clock(); again_(); return; }
    const { id: list } = now; send(() => source.restart(list));
  };
  if (chooses) { name.type = 'button'; name.onclick = () => { choosing = !choosing; moved = clock(); again_(); }; }
  rows.addEventListener('pointerdown', () => { touched = clock(); }); rows.addEventListener('scroll', () => more());
  const more = () => rows.classList.toggle('more', rows.scrollHeight - rows.scrollTop - rows.clientHeight > 6);

  /** Rebuilt only when the items themselves are others, so a finger never loses the row it is on. */
  let built = ''; let parts = [];
  function build(key, make) { if (built === key) return false; built = key; parts = make(); rows.replaceChildren(...parts.map((p) => p.node)); rows.scrollTop = 0; return true; }
  const item = (r) => { const b = el('button', 'ck-item'); b.type = 'button'; const mark = el('i', 'ck-mark'); mark.setAttribute('aria-hidden', 'true'); const text = el('span', 'ck-text'); const note = el('small'); b.append(mark, text, note); const part = { node: b, id: r.id, mark, text, note }; b.onclick = () => press(part.id); return part; };
  function dress(p, r) { p.id = r.id; p.node.dataset.state = r.state; set(p.mark, MARK[r.state]); set(p.text, r.text); set(p.note, noteOf(r)); p.node.setAttribute('aria-pressed', r.done); }

  function choice() {
    const all = [['', 'Pick by itself'], ...source.names()]; const at = picked ?? '';
    build(`names ${JSON.stringify(all)}`, () => all.map(([key, label]) => { const b = el('button', 'ck-item ck-choice', label); b.type = 'button'; b.onclick = () => { if (calm()) return; picked = key || null; choosing = false; moved = clock(); again_(); }; return { node: b, key }; }));
    for (const p of parts) p.node.setAttribute('aria-current', p.key === at);
  }
  function update(f) {
    last = f; const found = source.find(id); show(head, found); show(track, found && !choosing); show(rows, found); show(quiet, !found);
    if (!found) { now = null; built = ''; set(quiet, source.known() ? 'This checklist is not on this PC. It was deleted, or the view came from another PC.' : ''); return; }
    const view = look(found.list, found.ticks, f); if (found.id !== now?.id) { disarm(); choosing = choosing && !now; } now = { id: found.id, view };
    set(title, choosing ? 'Pick a checklist' : found.list.name); set(count, problem ?? (choosing ? 'Tap to go back' : view.complete ? 'All done' : `${view.done} of ${view.total}`));
    node.classList.toggle('all', view.complete); track.style.setProperty('--v', view.total ? view.done / view.total : 0);
    if (chooses) name.setAttribute('aria-expanded', choosing);
    set(word, armed ? 'Press again' : undoing() ? 'Undo' : 'Start over'); again.classList.toggle('armed', Boolean(armed)); show(again, !choosing); again.disabled = !view.tapped && !view.rows.some((r) => r.state === 'lost');
    if (choosing) { choice(); more(); return; }
    if (compact) {
      const step = view.next; const after = step && view.rows.slice(view.rows.indexOf(step) + 1).find((r) => !r.done);
      build('step', () => { const p = item({ id: '' }); const then = el('p', 'ck-then'); return [p, { node: then }]; });
      if (step?.id !== next) { next = step?.id; moved = clock(); }
      if (step) dress(parts[0], step); else dress(parts[0], { id: '', state: 'game', done: true, text: 'All done', now: '' });
      set(parts[1].node, after ? `Then: ${after.text}` : ''); return;
    }
    const fresh = build(`${found.id} ${view.rows.map((r) => r.id).join()}`, () => view.rows.map(item)); rows.style.setProperty('--half', Math.ceil(view.total / 2));
    view.rows.forEach((r, i) => dress(parts[i], r));
    if (fresh || view.next?.id !== next) { next = view.next?.id; wanted = true; }
    if (wanted && clock() - touched > REST_MS) { // the next step comes into view
      wanted = false; const row = parts.find((p) => p.id === next)?.node;
      if (row && (row.offsetTop < rows.scrollTop || row.offsetTop + row.offsetHeight > rows.scrollTop + rows.clientHeight)) { rows.scrollTop = Math.max(0, row.offsetTop - rows.clientHeight / 3); moved = clock(); }
    }
    more();
  }
  return { node, update };
}

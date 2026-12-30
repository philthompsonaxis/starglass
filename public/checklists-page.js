// The "Checklists" page: the ready-made lists and the player's own, with an editor and a preview that follows the game.
// Nothing is saved until Save is pressed. The rules are in checklist-rules.js, and the server has the last word (src/checklists.js).
import { el, post, set, show } from './shared.js';
import { askFirst } from './ask.js';
import { checklist } from './checklists.js';
import { CONDITIONS, FRESH, MOST, READY, GONE_LIST, STALE_LIST, allLists, isReady, listOf, look, valueOf } from './checklist-rules.js';

const TOAST_MS = 10_000; const MAX_FILE = 200000;
const button = (text, press, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = press; return b; };
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const itself = (list) => list.items.filter((i) => i.when).length;
const about = (list) => `${plural(list.items.length, 'item')}, ${itself(list) ? `${itself(list)} can tick by ${itself(list) === 1 ? 'itself' : 'themselves'}` : 'all by hand'}`;

/** Rows that change places: by dragging the handle, or with the two buttons. done(from, to) is called once, at the end. */
function mover(row, label, index, total, done) {
  const handle = el('span', 'cl-grip', '⠿'); handle.setAttribute('aria-hidden', 'true'); handle.title = 'Drag to move';
  let to = null; const all = () => [...row.parentNode.children].filter((n) => n.classList.contains('cl-row'));
  handle.onpointerdown = (e) => { if (!e.isPrimary || e.button) return; e.preventDefault(); handle.setPointerCapture(e.pointerId); to = index; row.classList.add('moving'); };
  handle.onpointermove = (e) => {
    if (to === null) return; const rows = all(); const over = rows.findIndex((n) => { const r = n.getBoundingClientRect(); return e.clientY < r.bottom; }); const at = over < 0 ? rows.length - 1 : over; const from = rows.indexOf(row); if (at === from) return;
    const target = rows[at].getBoundingClientRect(); // past its middle, so that rows of unequal height do not jump back and forth
    if (at > from ? e.clientY < target.top + target.height / 2 : e.clientY > target.top + target.height / 2) return;
    // The others move around this row: a row that leaves the page, even for a moment, loses the finger.
    if (at > from) row.before(...rows.slice(from + 1, at + 1)); else row.after(...rows.slice(at, from)); to = at;
  };
  const end = (keep) => { if (to === null) return; const at = to; to = null; row.classList.remove('moving'); done(index, keep ? at : index); };
  handle.onpointerup = () => end(true); handle.onpointercancel = () => end(false);
  const arrow = (sign, by, word) => { const b = button(sign, () => done(index, index + by), 'ui-quiet cl-arrow'); b.setAttribute('aria-label', `Move ${label} ${word}`); b.dataset.move = by; b.disabled = index + by < 0 || index + by >= total; return b; };
  return [handle, arrow('↑', -1, 'up'), arrow('↓', 1, 'down')];
}
const shifted = (all, from, to) => { const out = [...all]; out.splice(to, 0, ...out.splice(from, 1)); return out; };

export function mountChecklists(host) {
  let data = null; let reading = null; let draft = null; let dirty = false; let ticks = { by: {}, seen: [] }; let busy = false; let size = 'full';
  host.classList.add('ui-page', 'cl-page');

  // ---- the message at the bottom ----
  const toast = el('div', 'ui-toast'); const words = el('span'); let back = null; let timer = null; const undo = button('Undo', () => { const run = back; hide(); run?.(); }); const shut = button('Close', () => hide(), 'ui-quiet'); toast.append(words, undo, shut);
  const live = el('div'); live.setAttribute('role', 'status'); live.append(toast); toast.hidden = true;
  function hide() { clearTimeout(timer); toast.hidden = true; back = null; }
  function say(text, before = null, bad = false) { clearTimeout(timer); back = before; set(words, text); show(undo, before); toast.hidden = false; toast.classList.toggle('bad', bad); if (!bad) timer = setTimeout(hide, TOAST_MS); }
  /** Sends one change. failed(why) says it in its own words. */
  async function send(run, failed) { if (busy) return false; busy = true; states(); try { return await run() ?? true; } catch (err) { say(failed(err.message), null, true); return false; } finally { busy = false; states(); } }

  // ---- the head ----
  const head = el('div', 'ui-head'); const file = el('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
  const add = button('New checklist', () => leave(() => open({ id: null, rev: null, name: free('My checklist'), fresh: 'craft', items: [{ id: 'n1', text: '' }] }, 'name')));
  const load = button('Load from a file', () => file.click()); const saveAll = button('Save mine to a file', () => download('/api/checklists/export'));
  head.append(el('h1', '', 'Checklists'), add, load, saveAll, file, el('p', '', 'Items tick themselves when the game reports them, and you tap the rest. Show the view Checklists on any screen, or add a list to a view of your own.'));
  const download = (href) => { const a = el('a'); a.href = href; a.download = ''; a.click(); };
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return;
    await send(async () => {
      if (f.size > MAX_FILE) throw new Error('It is too large to hold Star Glass checklists.');
      let json; try { json = JSON.parse(await f.text()); } catch { throw new Error('This file does not hold Star Glass checklists.'); }
      const r = await post('/api/checklists/import', json); const left = r.ignored ? ` ${plural(r.ignored, 'list')} could not be read.` : '';
      say(r.added.length ? `${plural(r.added.length, 'checklist')} added.${r.had ? ` You had ${r.had} already.` : ''}${left}` : `You have ${r.had === 1 ? 'this checklist' : 'these checklists'} already.${left}`);
    }, (why) => `${f.name} was not loaded and nothing was changed. ${why}`);
    file.value = '';
  };

  // ---- the lists ----
  const side = el('div', 'ui-panel cl-side'); const ready = el('ul', 'ui-rows'); const mine = el('ul', 'ui-rows'); const none = el('p', 'cl-hint', 'None yet. Press New checklist, or open a ready-made one and press Copy.');
  const heading = (text) => { const h = el('header'); h.append(el('h2', '', text)); return h; }; side.append(heading('Ready-made'), ready, heading('Yours'), mine, none);
  function drawLists() {
    if (!data) return; const focus = side.contains(document.activeElement) ? [document.activeElement.closest('li')?.dataset.id, document.activeElement.dataset.move] : null;
    const row = (id, list) => {
      const li = el('li', 'cl-row'); li.dataset.id = id; const b = button('', () => { if (draft?.id !== id) leave(() => openList(id)); }, 'cl-open'); b.append(el('span', '', list.name), el('small', 'ui-sub', about(list))); li.append(b);
      if (draft?.id === id) b.setAttribute('aria-current', 'true'); if (isReady(id) && data.own[id]) li.append(el('span', 'ui-chip', 'Changed')); if (id === data.now) li.append(el('span', 'ui-chip', 'Now')); return li;
    };
    const own = Object.keys(data.own).filter((id) => !isReady(id));
    ready.replaceChildren(...Object.keys(READY).map((id) => row(id, listOf(id, data.own))));
    mine.replaceChildren(...own.map((id, i) => { const li = row(id, data.own[id]); const [grip, up, down] = mover(li, data.own[id].name, i, own.length, (from, to) => { if (from === to) drawLists(); else send(() => post('/api/checklists/order', { ids: shifted(own, from, to) }), (why) => { drawLists(); return `Not moved. ${why}`; }); }); li.prepend(grip); li.append(up, down); return li; }));
    show(none, !own.length); show(mine, own.length);
    if (focus?.[0]) { const li = [...side.querySelectorAll('li')].find((n) => n.dataset.id === focus[0]); const at = focus[1] && li?.querySelector(`[data-move="${focus[1]}"]`); (at && !at.disabled ? at : li?.querySelector('.cl-open'))?.focus({ preventScroll: true }); }
  }

  // ---- the editor ----
  const edit = el('section', 'ui-panel cl-edit'); const title = el('h2'); const top = el('header'); top.append(title); const body = el('div', 'ui-body cl-body');
  const name = el('input'); name.maxLength = MOST.name; const fresh = el('select'); fresh.append(...Object.entries(FRESH).map(([k, v]) => new Option(v[0].toUpperCase() + v.slice(1), k)));
  const field = (label, control) => { const l = el('label', 'cl-field'); control.classList.add('ui-field'); l.append(el('span', '', label), control); return l; };
  name.oninput = () => { draft.name = name.value; touch(); }; fresh.onchange = () => { draft.fresh = fresh.value; touch(); };
  const fields = el('div', 'cl-fields'); fields.append(field('Name', name), field('Starts over', fresh));
  const rows = el('ol', 'cl-items'); let marks = [];
  const more = button('Add an item', () => { change([...draft.items, { id: newId(), text: '' }]); marks.at(-1).text.focus(); });
  const keep = button('Save', () => save()); const drop = button('Cancel changes', () => { const { id } = draft; if (id) openList(id); else openList(Object.keys(READY)[0]); });
  const copy = button('Copy', () => { const { fresh: f, items } = draft; const from = draft.name; leave(() => open({ id: null, rev: null, name: free(from), fresh: f, items: structuredClone(items) }, 'name', true)); });
  const share = button('Save to a file', () => download(`/api/checklists/export?id=${draft.id}`)); const remove = button('', () => removeList(), 'ui-quiet');
  const keys = el('div', 'ui-tools'); keys.append(keep, drop, copy, share, remove);
  // The preview is the piece itself. Its ticks are only here, so trying a list changes nothing on the screens.
  const box = el('div', 'cl-demo'); let piece = null; const sizes = el('div', 'ui-pick'); sizes.setAttribute('role', 'group'); sizes.setAttribute('aria-label', 'Size of the preview');
  const source = {
    known: () => true, names: () => [], find: () => (draft ? { id: 'draft', list: { ...draft, name: draft.name || 'No name yet', items: draft.items.filter((i) => i.text.trim() || i.when) }, ticks } : null),
    async tick(_, item, on) { const one = draft.items.find((i) => i.id === item); if (on) ticks.by[item] = valueOf(one, reading) === false ? 'over' : 'hand'; else delete ticks.by[item]; }, async restart() { ticks = { by: {}, seen: [] }; },
  };
  const preview = (to) => { size = to; for (const b of sizes.children) b.setAttribute('aria-pressed', b.dataset.size === to); piece = checklist('draft', to, source); box.dataset.size = to; box.replaceChildren(piece.node); drawNow(); };
  sizes.append(...[['full', 'Whole list'], ['compact', 'Next step']].map(([k, label]) => { const b = button(label, () => preview(k)); b.dataset.size = k; return b; }));
  const see = el('div', 'cl-see'); const seeHead = el('div', 'ui-tools'); const told = el('p', 'cl-hint'); seeHead.append(el('h3', '', 'On a screen'), sizes); see.append(seeHead, box, told);
  body.append(fields, rows, more, keys, see); edit.append(top, body);

  const newId = () => { const used = new Set(draft.items.map((i) => i.id)); let n = 1; while (used.has(`n${n}`) || newId.last >= n) n++; newId.last = n; return `n${n}`; }; newId.last = 0;
  function free(wanted) { const used = new Set(Object.values(allLists(data?.own)).map((l) => l.name.toLowerCase())); let out = wanted; for (let n = 2; used.has(out.toLowerCase()); n++) out = `${wanted.replace(/ \d+$/, '').slice(0, MOST.name - 3)} ${n}`; return out; }
  function touch() { dirty = true; states(); drawNow(); }
  function change(items) { draft.items = items; drawItems(); touch(); }
  /** Goes on at once, or after the player agrees to lose what was not saved. */
  async function leave(then) { if (busy) return; if (dirty && !await askFirst('Leave this checklist?', 'What you changed is not saved yet and will be lost.', 'Leave without saving')) return; then(); }
  function open(next, focus = null, changed = next.id === null && Boolean(focus)) {
    draft = structuredClone(next); for (const i of draft.items) i.text ??= ''; dirty = changed; ticks = { by: {}, seen: [] }; name.value = draft.name; fresh.value = draft.fresh; drawItems(); drawLists(); preview(size); states();
    if (focus) { edit.scrollIntoView?.({ block: 'nearest' }); name.focus(); name.select(); }
  }
  function openList(id) { const list = listOf(id, data.own); if (list) open({ id, rev: list.rev ?? 0, name: list.name, fresh: list.fresh, items: list.items }); }

  function choices(item) {
    const s = el('select', 'ui-field cl-when'); s.setAttribute('aria-label', 'What ticks it'); s.append(new Option('You tap it', '')); const groups = new Map();
    for (const [k, c] of Object.entries(CONDITIONS)) { if (!groups.has(c.group)) { const g = el('optgroup'); g.label = c.group; groups.set(c.group, g); s.append(g); } groups.get(c.group).append(new Option(c.pick, k)); }
    if (item.when && !Object.hasOwn(CONDITIONS, item.when)) s.append(new Option('From a newer version: you tap it', item.when));
    s.value = item.when ?? ''; return s;
  }
  function drawItems(focus = null) {
    const all = draft.items; marks = all.map((item, i) => {
      const li = el('li', 'cl-row cl-item'); const c = item.when && Object.hasOwn(CONDITIONS, item.when) ? CONDITIONS[item.when] : null; const text = el('input', 'ui-field cl-text'); text.maxLength = MOST.text; text.value = item.text; text.setAttribute('aria-label', `Item ${i + 1}, words`);
      const hint = () => { text.placeholder = c ? c.label(item.level) : 'What to do or check'; }; hint(); text.oninput = () => { item.text = text.value; touch(); };
      text.onkeydown = (e) => { if (e.key !== 'Enter' || e.isComposing || all.length >= MOST.items) return; e.preventDefault(); change([...all.slice(0, i + 1), { id: newId(), text: '' }, ...all.slice(i + 1)]); marks[i + 1].text.focus(); };
      const when = choices(item); when.onchange = () => { const next = { id: item.id, text: item.text }; if (when.value) { next.when = when.value; const level = CONDITIONS[when.value]?.level; if (level) next.level = level.from; } change(all.map((x) => (x === item ? next : x))); marks[i].when.focus(); };
      const level = el('label', 'cl-level'); if (c?.level) { const n = el('input', 'ui-field'); Object.assign(n, { type: 'number', min: c.level.min, max: c.level.max, step: 1, value: item.level }); n.setAttribute('aria-label', `${c.pick}, in ${c.level.unit || 'number'}`); n.oninput = () => { if (n.value === '' || !n.checkValidity()) return; item.level = Number(n.value); hint(); touch(); }; n.onblur = () => { n.value = item.level; }; level.append(n, el('span', '', c.level.unit)); }
      const state = el('small', 'cl-state'); const off = button('Remove', () => { const before = [...all]; const at = draft; change(all.filter((x) => x !== item)); (marks[Math.min(i, marks.length - 1)]?.text ?? more).focus(); say('Item removed.', () => { if (draft === at) change(before); }); }, 'ui-quiet'); off.setAttribute('aria-label', `Remove item ${i + 1}`);
      const [grip, up, down] = mover(li, `item ${i + 1}`, i, all.length, (from, to) => { if (from === to) { drawItems(); return; } change(shifted(all, from, to)); }); const step = el('span', 'cl-steps'); step.append(up, down, off);
      up.addEventListener('click', () => marks[i - 1]?.up.focus()); down.addEventListener('click', () => marks[i + 1]?.down.focus());
      li.append(grip, text, when, level, state, step); return { id: item.id, li, text, when, up, down, state };
    });
    rows.replaceChildren(...marks.map((m) => m.li)); if (focus) focus.focus();
  }

  async function save() {
    const { id, rev } = draft; const list = { name: draft.name, fresh: draft.fresh, items: draft.items.filter((i) => i.text.trim() || i.when) }; if (!draft.name.trim()) { name.focus(); say('Give the checklist a name first.', null, true); return; }
    const saved = await send(() => post('/api/checklists', { id, rev, list }), (why) => {
      if (![GONE_LIST, STALE_LIST].includes(why)) return `Not saved. ${why}`;
      Object.assign(draft, { id: null, rev: null, name: free(draft.name) }); name.value = draft.name; return `Not saved. ${why} Press Save to keep yours as a new one.`;
    });
    if (!saved) return; data.own[saved.id] = saved; const { id: key, ...kept } = saved; data.own[key] = kept; openList(key); say(`${kept.name} is saved.`);
  }
  async function removeList() {
    const { id, name: was } = draft; const ready_ = isReady(id);
    const done = await send(() => post('/api/checklists/delete', { id }), (why) => `Nothing was changed. ${why}`); if (!done) return;
    delete data.own[id]; dirty = false; openList(ready_ ? id : Object.keys(data.own).find((k) => !isReady(k)) ?? Object.keys(READY)[0]);
    say(ready_ ? `${was} is as it came.` : `${was} is deleted. Views that show it say so.`, () => send(async () => { await post('/api/checklists/restore', { id }); if (!dirty && draft.id === id) draft = { ...draft, rev: -1 }; }, (why) => `Not undone. ${why}`));
  }

  /** What can be pressed now, and the words on it. */
  function states() {
    show(edit, draft); add.disabled = !data || busy || Object.keys(data.own).filter((id) => !isReady(id)).length >= MOST.own; add.title = add.disabled && data && !busy ? `You have ${MOST.own} checklists of your own. Delete one first.` : ''; load.disabled = !data || busy; saveAll.disabled = !data || !Object.keys(data.own).length;
    add.classList.toggle('ui-main', !dirty); keep.classList.toggle('ui-main', dirty); if (!draft) return;
    const { id } = draft; set(title, id ? `Edit ${data.own[id]?.name ?? listOf(id, data.own)?.name ?? draft.name}` : 'New checklist'); keep.disabled = busy || !dirty; drop.disabled = busy || !dirty; copy.disabled = busy || add.disabled; share.disabled = busy || dirty || !id; more.disabled = draft.items.length >= MOST.items; set(more, more.disabled ? `${MOST.items} items is the most` : 'Add an item');
    show(remove, id && Object.hasOwn(data.own, id)); set(remove, isReady(id) ? 'Reset to ready-made' : 'Delete'); remove.classList.toggle('ui-danger', !isReady(id)); remove.classList.toggle('ui-quiet', isReady(id)); remove.disabled = busy;
  }
  /** What follows the game: the state beside each item, and the preview. */
  function drawNow() {
    if (!draft) return; const playing = Boolean(reading?.playing); const view = look(draft, ticks, reading);
    view.rows.forEach((r, i) => { if (!marks[i]) return; const { when } = draft.items[i]; const known = when && Object.hasOwn(CONDITIONS, when); set(marks[i].state, !known || !playing ? '' : r.state === 'game' ? 'True now' : r.state === 'unsent' || r.state === 'hand' ? 'Not reported now' : r.now ? `Now ${r.now}` : 'Not true now'); });
    set(told, playing ? 'It follows the game. Ticks here are only for trying it out.' : 'There is no reading from the game now, so every item is one to tap.'); attemptUpdate();
  }
  const attemptUpdate = () => piece?.update(reading?.playing ? reading : null);

  const split = el('div', 'ui-split'); split.append(side, edit); host.append(head, split, live); states();
  return {
    draw(state) {
      if (state.checklists && state.checklists !== data) {
        const before = data; data = state.checklists; if (!before) openList(data.now ?? 'takeoff');
        const now = draft?.id ? listOf(draft.id, data.own) : null;
        if (draft?.id && !dirty && !busy && (now?.rev ?? 0) !== draft.rev) openList(now ? draft.id : 'takeoff'); // changed or deleted in another window
        if (!before || JSON.stringify(before.own) !== JSON.stringify(data.own) || before.now !== data.now) { if (!side.querySelector('.moving')) drawLists(); states(); }
      }
      if (state.reading !== reading) { reading = state.reading; drawNow(); }
    },
  };
}

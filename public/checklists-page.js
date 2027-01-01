// The "Checklists" page: one list at a time. It is shown as it reads; Edit opens its fields, and what is seldom needed is under More.
// Nothing is saved until Save is pressed. The rules are in checklist-rules.js, and the server has the last word (src/checklists.js).
import { el, post, set, show, svg } from './shared.js';
import { askFirst } from './ask.js';
import { checklist } from './checklists.js';
import { mover, shifted } from './mover.js';
import { picker } from './checklist-picker.js';
import { CONDITIONS, FRESH, MOST, READY, GONE_LIST, STALE_LIST, allLists, freshNote, freshWords, isReady, listOf, look, valueOf, wordsOf } from './checklist-rules.js';

const TOAST_MS = 10_000; const MAX_FILE = 200000;
const button = (text, press, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = press; return b; };
const cross = () => svg('svg', { viewBox: '0 0 24 24', class: 'ui-icon', 'aria-hidden': 'true' }, svg('path', { d: 'M6 6l12 12M18 6L6 18' }));
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** What ticks an item, beside its words. */
const ticker = (item) => { const c = item.when && Object.hasOwn(CONDITIONS, item.when) ? CONDITIONS[item.when] : null; return !c ? 'You tap it' : item.text ? `Ticks itself: ${c.label(item.level)}` : 'Ticks itself'; };

export function mountChecklists(host) {
  let data = null; let reading = null; let draft = null; let dirty = false; let ticks = { by: {}, seen: [] }; let busy = false; let size = 'full';
  let mode = 'read'; let trying = false; let wanted = null; let heard = null; let chosen = false; // mode: 'read', 'edit' or 'order'. trying: as on a screen. wanted: a list to open once the server has told of it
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
  const add = button('New checklist', () => begin({ name: free('My checklist'), fresh: 'hand', items: [{ id: 'n1', text: '' }] }), 'ui-main');
  head.append(el('h1', '', 'Checklists'), add, file, el('p', '', 'Items tick themselves when the game reports them. You tap the rest.'));
  const download = (href) => { const a = el('a'); a.href = href; a.download = ''; a.click(); };
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return;
    await send(async () => {
      if (f.size > MAX_FILE) throw new Error('It is too large to hold Star Glass checklists.');
      let json; try { json = JSON.parse(await f.text()); } catch { throw new Error('This file does not hold Star Glass checklists.'); }
      const r = await post('/api/checklists/import', json); const left = r.ignored ? ` ${plural(r.ignored, 'list')} could not be read.` : '';
      if (r.added.length) goTo(r.added[0]);
      say(r.added.length ? `${plural(r.added.length, 'checklist')} added.${r.had ? ` You had ${r.had} already.` : ''}${left}` : `You have ${r.had === 1 ? 'this checklist' : 'these checklists'} already.${left}`);
    }, (why) => `${f.name} was not loaded and nothing was changed. ${why}`);
    file.value = '';
  };

  // ---- the list as it reads ----
  const panel = el('section', 'ui-panel cl-panel'); const top = el('header', 'cl-top'); const choose = picker((id) => { chosen = true; openList(id); }); const title = el('h2'); title.tabIndex = -1;
  const edit = button('Edit', () => { mode = 'edit'; trying = false; wanted = null; drawAll(); title.focus({ preventScroll: true }); });
  const extra = el('details', 'cl-more'); const extras = el('div', 'cl-menu'); const summary = el('summary', '', 'More'); extra.append(summary, extras);
  const shutMore = (back) => { if (!extra.open) return; extra.open = false; if (back) summary.focus(); };
  extra.onkeydown = (e) => { if (e.key === 'Escape') shutMore(true); }; extra.addEventListener('focusout', (e) => { if (e.relatedTarget && !extra.contains(e.relatedTarget)) shutMore(); }); globalThis.document?.addEventListener?.('pointerdown', (e) => { if (!extra.contains(e.target)) shutMore(); });
  const rare = (text, press) => button(text, () => { shutMore(true); press(); }, 'ui-quiet');
  const copy = rare('Copy', () => { const { fresh: f, items } = draft; begin({ name: free(draft.name), fresh: f, items: structuredClone(items) }); });
  const share = rare('Save to a file', () => download(`/api/checklists/export?id=${draft.id}`)); const remove = rare('', () => removeList());
  const sort = rare('Put yours in order', () => { mode = 'order'; drawAll(); title.focus({ preventScroll: true }); }); const load = rare('Load from a file', () => file.click()); const saveAll = rare('Save all of yours to a file', () => download('/api/checklists/export'));
  extras.append(copy, share, remove, el('hr'), sort, load, saveAll);
  const told = el('p', 'cl-hint'); const lines = el('ol', 'cl-lines');
  function drawLines() { lines.replaceChildren(...draft.items.map((item) => { const li = el('li'); li.append(el('span', '', wordsOf(item)), el('small', '', ticker(item))); return li; })); }
  function drawPicker() {
    if (!data || !draft?.id) return; const list = listOf(draft.id, data.own); if (!list) return;
    const row = (id) => ({ id, name: listOf(id, data.own).name, notes: [...(id === data.now ? ['Now'] : []), ...(isReady(id) && data.own[id] ? ['Changed'] : [])] });
    choose.draw({ id: draft.id, name: list.name, groups: [['Yours', own().map(row)], ['Ready-made', Object.keys(READY).map(row)]] });
  }
  const own = () => Object.keys(data?.own ?? {}).filter((id) => !isReady(id));

  // ---- the player's own lists in order ----
  const order = el('ul', 'ui-rows cl-order');
  function drawOrder(focus = null) {
    const ids = own(); if (ids.length < 2) { mode = 'read'; drawAll(); return; }
    order.replaceChildren(...ids.map((id, i) => {
      const li = el('li', 'cl-row'); li.dataset.id = id;
      const [grip, up, down] = mover(li, data.own[id].name, i, ids.length, async (from, to) => {
        if (from === to) { drawOrder(); return; } const by = String(Math.sign(to - from)); const next = shifted(ids, from, to);
        if (await send(() => post('/api/checklists/order', { ids: next }), (why) => `Not moved. ${why}`)) data.own = Object.fromEntries([...Object.keys(data.own).filter(isReady), ...next].map((k) => [k, data.own[k]]));
        if (mode === 'order') drawOrder([id, by]);
      });
      li.append(grip, el('span', 'ui-grow', data.own[id].name), up, down); return li;
    }));
    if (focus) { const li = [...order.children].find((n) => n.dataset.id === focus[0]); const all = [...(li?.querySelectorAll('.cl-arrow') ?? [])]; (all.find((b) => b.dataset.move === focus[1] && !b.disabled) ?? all.find((b) => !b.disabled))?.focus(); }
  }

  // ---- the editor ----
  const body = el('div', 'ui-body cl-body'); const form = el('div', 'cl-form');
  const name = el('input'); name.maxLength = MOST.name; const fresh = el('select'); fresh.append(...Object.entries(FRESH).map(([k, v]) => new Option(v[0].toUpperCase() + v.slice(1), k)));
  const field = (label, control) => { const l = el('label', 'cl-field'); control.classList.add('ui-field'); l.append(el('span', '', label), control); return l; };
  name.oninput = () => { draft.name = name.value; touch(); }; fresh.onchange = () => { draft.fresh = fresh.value; touch(); };
  const fields = el('div', 'cl-fields'); const when_ = el('p', 'cl-hint'); fields.append(field('Name', name), field('Starts over', fresh), when_);
  const rows = el('ol', 'cl-items'); let marks = [];
  const more = button('Add an item', () => { change([...draft.items, { id: newId(), text: '' }]); marks.at(-1).text.focus(); }); form.append(fields, rows, more);
  const keep = button('Save', () => save(), 'ui-main'); const drop = button('Cancel', () => leave(() => { const { id, from } = draft; openList(id ?? from); edit.focus(); }), 'ui-quiet'); const done = button('Done', () => { mode = 'read'; drawAll(); choose.focus(); }, 'ui-main');
  const keys = el('div', 'ui-tools cl-keys'); keys.append(edit, extra, drop, keep, done); top.append(choose.node, title, keys);

  // ---- as on a screen ----
  // The piece itself, in place of the list. Its ticks are only here, so trying a list changes nothing on the screens.
  const box = el('div', 'cl-demo'); let piece = null; const sizes = el('div', 'ui-pick'); sizes.setAttribute('role', 'group'); sizes.setAttribute('aria-label', 'Size on a screen');
  const source = {
    known: () => true, names: () => [], find: () => (draft ? { id: 'draft', list: { ...draft, name: draft.name || 'No name yet', items: draft.items.filter((i) => i.text.trim() || i.when) }, ticks } : null),
    async tick(_, item, on) { const one = draft.items.find((i) => i.id === item); if (on) ticks.by[item] = valueOf(one, reading) === false ? 'over' : 'hand'; else delete ticks.by[item]; }, async restart() { ticks = { by: {}, seen: [] }; },
  };
  const preview = (to) => { size = to; for (const b of sizes.children) b.setAttribute('aria-pressed', b.dataset.size === to); piece = checklist('draft', to, source); box.dataset.size = to; box.replaceChildren(piece.node); drawNow(); };
  sizes.append(...[['full', 'Whole list'], ['compact', 'Next step']].map(([k, label]) => { const b = button(label, () => preview(k)); b.dataset.size = k; return b; }));
  const see = el('div', 'cl-see'); const tip = el('p', 'cl-hint'); see.append(sizes, box, tip);
  const swap = button('', () => { trying = !trying; drawAll(); }, 'ui-quiet cl-swap');
  body.append(told, lines, form, see, swap); panel.append(top, body, order);

  const newId = () => { const used = new Set(draft.items.map((i) => i.id)); let n = 1; while (used.has(`n${n}`) || newId.last >= n) n++; newId.last = n; return `n${n}`; }; newId.last = 0;
  function free(wanted) { const used = new Set(Object.values(allLists(data?.own)).map((l) => l.name.toLowerCase())); let out = wanted; for (let n = 2; used.has(out.toLowerCase()); n++) out = `${wanted.replace(/ \d+$/, '').slice(0, MOST.name - 3)} ${n}`; return out; }
  function touch() { dirty = true; states(); drawNow(); }
  function change(items) { draft.items = items; drawItems(); touch(); }
  /** Goes on at once, or after the player agrees to lose what was not saved. */
  async function leave(then) { if (busy) return; if (dirty && !await askFirst('Leave without saving?', 'What you changed in this checklist will be lost.', 'Leave without saving', { no: 'Keep editing' })) return; then(); }
  globalThis.addEventListener?.('beforeunload', (e) => { if (dirty && !heard?.info?.app) e.preventDefault(); }); // a browser asks. The app's own window would only refuse to close
  function open(next, to = 'read') {
    draft = structuredClone(next); for (const i of draft.items) i.text ??= ''; dirty = false; mode = to; trying = false; ticks = { by: {}, seen: [] }; name.value = draft.name; fresh.value = draft.fresh; drawAll();
  }
  /** A new list, which is not kept until it is saved. */
  function begin(list) { const from = draft.id; wanted = null; open({ id: null, rev: null, from, ...list }, 'edit'); dirty = true; states(); panel.scrollIntoView?.({ block: 'nearest' }); name.focus(); name.select?.(); }
  function openList(id, to = 'read') { const at = listOf(id, data.own) ? id : 'takeoff'; const list = listOf(at, data.own); wanted = null; open({ id: at, rev: list.rev ?? 0, name: list.name, fresh: list.fresh, items: list.items }, at === id ? to : 'read'); }
  /** Opens a list as soon as it is here. */
  function goTo(id) { if (Object.hasOwn(data.own, id)) openList(id); else wanted = id; }
  /** Shows what belongs to reading, editing or putting in order. */
  function drawAll() {
    const editing = mode === 'edit'; const sorting = mode === 'order'; shutMore(); panel.classList.toggle('editing', editing);
    show(choose.node, mode === 'read'); show(edit, mode === 'read'); show(extra, mode === 'read'); show(title, mode !== 'read'); show(keep, editing); show(drop, editing); show(done, sorting); show(add, mode === 'read');
    show(body, !sorting); show(order, sorting); show(told, !editing && !trying); show(lines, !editing && !trying); show(form, editing && !trying); show(see, trying); set(swap, trying ? editing ? 'Back to editing' : 'Back to the list' : 'See it on a screen');
    set(title, sorting ? 'Your checklists, in order' : draft.id ? `Edit ${listOf(draft.id, data.own)?.name ?? draft.name}` : 'New checklist'); set(told, freshWords(draft.fresh));
    drawPicker(); if (sorting) drawOrder(); else if (editing) drawItems(); else { marks = []; drawLines(); }
    if (trying) preview(size); else piece = null;
    states(); drawNow();
  }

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
      const state = el('small', 'ui-state cl-state'); const off = button('', () => { const at = draft; change(all.filter((x) => x !== item)); (marks[Math.min(i, marks.length - 1)]?.text ?? more).focus(); say('Item removed.', () => putBack(at, item, i)); }, 'ui-quiet cl-off'); off.append(cross()); off.setAttribute('aria-label', `Remove item ${i + 1}`); off.title = 'Remove';
      const [grip, up, down] = mover(li, `item ${i + 1}`, i, all.length, (from, to) => { if (from === to) { drawItems(); return; } change(shifted(all, from, to)); }); const step = el('span', 'cl-steps'); up.title = 'Move up'; down.title = 'Move down'; step.append(up, down, off);
      const asks = el('div', 'cl-asks'); asks.append(when, level);
      up.addEventListener('click', () => marks[i - 1]?.up.focus()); down.addEventListener('click', () => marks[i + 1]?.down.focus());
      li.append(grip, text, asks, state, step); return { id: item.id, li, text, when, up, down, state };
    });
    rows.replaceChildren(...marks.map((m) => m.li)); if (focus) focus.focus();
  }

  /** Undo of a removal: only that item comes back, so what was changed since stays. */
  function putBack(at, item, i) {
    if (draft !== at) return; if (draft.items.length >= MOST.items) { say(`Not put back. ${MOST.items} items is the most.`, null, true); return; }
    const to = Math.min(i, draft.items.length); change([...draft.items.slice(0, to), item, ...draft.items.slice(to)]); marks[to].text.focus();
  }

  async function save() {
    const { id, rev } = draft; const list = { name: draft.name, fresh: draft.fresh, items: draft.items.filter((i) => i.text.trim() || i.when) }; if (!draft.name.trim()) { name.focus(); say('Give the checklist a name first.', null, true); return; }
    const saved = await send(() => post('/api/checklists', { id, rev, list }), (why) => {
      if (![GONE_LIST, STALE_LIST].includes(why)) return `Not saved. ${why}`;
      Object.assign(draft, { id: null, rev: null, from: id, name: free(draft.name) }); name.value = draft.name; set(title, 'New checklist'); return `Not saved. ${why} Press Save to keep yours as a new one.`;
    });
    if (!saved) return; data.own[saved.id] = saved; const { id: key, ...kept } = saved; data.own[key] = kept; openList(key); edit.focus(); say(`${kept.name} is saved.`);
  }
  async function removeList() {
    const { id, name: was } = draft; const ready_ = isReady(id);
    const done = await send(() => post('/api/checklists/delete', { id }), (why) => `Nothing was changed. ${why}`); if (!done) return;
    const all = own(); const at = all.indexOf(id); delete data.own[id]; openList(ready_ ? id : all[at + 1] ?? all[at - 1] ?? data.now ?? 'takeoff'); choose.focus();
    say(ready_ ? `${READY[id].name} is as it came.` : `${was} is deleted. Views that show it say so.`, () => send(async () => { wanted = id; try { await post('/api/checklists/restore', { id }); } catch (err) { wanted = null; throw err; } }, (why) => `Not undone. ${why}`));
  }

  /** What can be pressed now, and the words on it. */
  function states() {
    show(panel, draft); if (!data || !draft) { add.disabled = true; return; }
    const { id } = draft; const full = own().length >= MOST.own; const why = full ? `You have ${MOST.own} checklists of your own. Delete one first.` : '';
    for (const b of [add, copy]) { b.disabled = busy || full; b.title = why; } edit.disabled = load.disabled = busy; share.disabled = busy || !id; show(saveAll, Object.keys(data.own).length); show(sort, own().length > 1);
    keep.disabled = busy || !dirty; drop.disabled = busy; more.disabled = draft.items.length >= MOST.items; set(more, more.disabled ? `${MOST.items} items is the most` : 'Add an item'); set(when_, freshNote(draft.fresh));
    show(remove, id && Object.hasOwn(data.own, id)); set(remove, isReady(id) ? 'Reset to ready-made' : 'Delete'); remove.classList.toggle('ui-danger', !isReady(id)); remove.disabled = busy;
  }
  /** What follows the game: the state beside each item, and the preview. */
  function drawNow() {
    if (!draft || (mode !== 'edit' && !trying)) return; const playing = Boolean(reading?.playing); const view = look(draft, ticks, reading);
    view.rows.forEach((r, i) => { if (!marks[i]) return; const { when } = draft.items[i]; const known = when && Object.hasOwn(CONDITIONS, when); const now = !known || !playing ? '' : r.state === 'game' ? 'True now' : r.state === 'unsent' || r.state === 'hand' ? 'Not reported' : r.now ? `Now ${r.now}` : 'Not true now'; set(marks[i].state, now); show(marks[i].state, now); marks[i].state.classList.toggle('good', r.state === 'game'); }); rows.classList.toggle('playing', playing);
    set(tip, `${playing ? 'It follows the game. Ticks here are only for trying it out.' : 'There is no reading from the game now, so every item is one to tap.'} To use it, show the view Checklists on a screen, or add the list to a view of your own.`); piece?.update(playing ? reading : null);
  }

  host.append(head, panel, live); states();
  return {
    /** The page opens on the list for now, unless something is being changed. */
    opened() { if (data?.now && mode === 'read' && draft?.id !== data.now) openList(data.now); },
    draw(state) {
      heard = state;
      if (state.checklists && state.checklists !== data) {
        const before = data; data = state.checklists; const here = draft?.id ? listOf(draft.id, data.own) : null;
        if (!before || (!before.now && data.now && mode === 'read' && !chosen)) openList(data.now ?? 'takeoff');
        else if (wanted && mode === 'read' && Object.hasOwn(data.own, wanted)) openList(wanted);
        else if (draft.id && !dirty && !busy && (here?.rev ?? 0) !== draft.rev) openList(draft.id, mode); // changed or deleted in another window
        else if (JSON.stringify(before.own) !== JSON.stringify(data.own) || before.now !== data.now) { drawPicker(); if (mode === 'order' && !busy && !order.querySelector('.moving')) drawOrder(); states(); }
      }
      if (state.reading !== reading) { reading = state.reading; drawNow(); }
    },
  };
}

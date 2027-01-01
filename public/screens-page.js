// The Screens page: every screen of the player at once, live, and everything that can be changed about them. On the left the cockpits and
// the views, in the middle the screens as they stand on the desk, on the right the screen that is picked and the pieces for it.
// One rule: views, where they are, and the desk wait for Save all, and one Undo goes back over them in order (screens-page-model.js).
// Whole cockpits (new, rename, copy, delete, ships) are saved at once, in a question of their own. Nothing here reaches the game.
import { el, set, show, post, request } from './shared.js';
import { SECTIONS } from './mfd.js';
import { SITUATIONS, SCREENS } from './situations.js';
import { OWN_ID, SHAPES, ownNames, recipe, readyView, piecesOf, onFoot, shapeOn } from './board.js';
import { namesIn } from './setup.js';
import { settleOn } from './cockpits.js';
import { button, named, KEEPS } from './screens-page-parts.js';
import { createModel, isNew } from './screens-page-model.js';
import { createFeed, FRAMES, frameFor } from './screens-page-frame.js';
import { mountDesk } from './screens-page-desk.js';
import { mountViewList } from './screens-page-views.js';
import { mountPieces } from './screens-page-piece.js';
import { mountMore } from './screens-page-more.js';
import { askClashes, askUnsaved } from './screens-page-ask.js';
import { watchNetwork } from './network.js';
import { openScreen, openHere, whereOpen } from './open-screens.js';

const KEPT = 'screens-draft'; // what was not saved, kept in this browser until it is
const TITLES = Object.fromEntries(Object.entries(SECTIONS).map(([k, s]) => [k, s.title]));
const isOwn = (key) => OWN_ID.test(key ?? '') || isNew(key);
const typing = (node) => Boolean(node?.closest?.('input:not([type=checkbox],[type=radio]),select,textarea'));

export function mountScreens(host) {
  host.classList.add('ui-page', 'sp'); host.dataset.tab = 'screens';
  const model = createModel(); let state = null; let busy = false; let stored = true; let later = null; let ask = null; let net = null; let here = new Set(); let dumped = null;
  const feed = createFeed(() => !host.hidden);

  const page = {
    model, host, feed, at: null, situation: null, sel: null, solo: null, mode: 'views', editing: false, picked: null, hold: new Set(), held: null,
    // sel: the number of the picked screen, or 0 for a view that is open by itself. solo: { screen } or { view }, shown alone and large.
    // editing: all screens show their squares and can be changed. Picking a screen changes nothing about it.
    // picked: { view } or { screen }, on its way to a screen. hold: screens that show their squares while a piece is dragged over them.
    get state() { return state; }, get busy() { return busy; }, get app() { return Boolean(state?.info?.app); },
    kind: () => (['ground', 'hover'].includes(page.situation) ? page.situation : 'ship'),
    names: () => namesIn(page.situation, { ...TITLES, ...ownNames(model.own()) }),
    nameOf: (key) => (key === null ? KEEPS : page.names()[key] ?? model.view(key)?.name ?? key),
    isOwn, titleOf: (key) => model.view(key)?.name ?? TITLES[key] ?? key,
    free(name, but = null) { const used = new Set([...Object.values(TITLES), ...Object.entries(model.own()).filter(([k]) => k !== but).map(([, v]) => v.name)].map((x) => x.toLowerCase())); let out = name; for (let n = 2; used.has(out.toLowerCase()); n++) out = `${name.slice(0, 27)} ${n}`; return out; },
    desk: () => model.desk(), on: (n) => model.desk().find((d) => d.screen === n),
    keyOf: (n) => (n === 0 ? page.solo?.view ?? null : model.cell(page.at, page.situation, n)),
    /** The grid of screen n, and the size it is drawn at: those of its real window, once that has been open. */
    sizeOf(n) { const real = n && page.state.seen?.sizes[n]; return real ? frameFor(real) : FRAMES[page.shapeOf(n)]; },
    shapeOf(n) { const real = n && page.state.seen?.sizes[n]; if (real) return shapeOn(...real, { wished: page.on(n)?.shape }); if (n) return page.on(n)?.shape ?? 'wide'; const s = page.solo?.shape ?? model.view(page.solo?.view)?.shape; return Object.hasOwn(SHAPES, s ?? '') ? s : 'wide'; },
    /** What screen n is to show, for its frame, or null while it keeps its view. grid: with the squares to change it on. */
    whatOf(n, grid) {
      const key = page.keyOf(n); if (key === null) return null; const shape = page.shapeOf(n); const kind = page.kind(); const own = model.view(key); const size = page.sizeOf(n); if (own) return { view: key, own, grid, shape, size, kind, chosen: null };
      const chosen = (n && model.slots(page.at, n)[key]) || {}; return { view: key, own: grid ? readyView(key, page.nameOf(key), shape, { kind, chosen }) : null, grid, shape, size, kind, chosen };
    },
    /** On foot only Mobi-Glass, and views of the player's own with something in them for that, show anything. */
    useless: (key) => page.situation === 'foot' && key && !['pilot', 'checklists'].includes(key) && !(model.view(key) && onFoot(piecesOf(model.view(key)))),
    where: (n) => whereOpen(n, new Set([...here, ...(net?.here ?? [])]), net?.devices),
    look: () => openHere().then((h) => { here = h; draw(); }),

    say(text = '', { bad = false } = {}) { set(told, text); told.classList.toggle('bad', bad); show(told, text); },
    draw: () => draw(),
    tab(name) { host.dataset.tab = name; for (const b of tabs.children) b.setAttribute('aria-pressed', b.dataset.tab === name); requestAnimationFrame(() => desk.place()); },

    // ---- picking and placing ----
    select(n, { quiet = false } = {}) { if (n !== null && n !== page.sel) { page.sel = n; page.held = null; if (!quiet) page.say(); draw(); } },
    /** Is there a screen with something on it to change? */
    canEdit: () => page.mode === 'views' && (page.solo ? [page.solo.screen ?? 0] : page.desk().map((d) => d.screen)).some((n) => page.keyOf(n) !== null),
    /** Starts or ends changing what is on the screens, all of them at once. */
    edit(on) { if (on && !page.canEdit()) return; page.editing = on; page.picked = null; page.held = null; page.say(); draw(); },
    pick(what) { page.picked = what; if (what) page.say(what.screen ? `Screen ${what.screen} is picked. Press the screen to swap it with. Escape lets go.` : `${page.nameOf(what.view)} is picked. Press the screen it goes on. Escape lets go.`); else page.say(); draw(); },
    /** Puts what is picked or dragged on screen n: a view, or the view of another screen, and then they swap. */
    drop(what, n) {
      page.picked = null; const { at, situation } = page;
      if (what.screen) { if (what.screen === n) return draw(); const [a, b] = [what.screen, n]; model.put(at, situation, { [a]: page.keyOf(b), [b]: page.keyOf(a) }, `Screens ${a} and ${b} changed places`); } else model.put(at, situation, { [n]: what.view }, what.view ? `${page.nameOf(what.view)} is on Screen ${n}` : `Screen ${n} keeps its view`);
      page.sel = n; page.held = null; page.say(`${model.lastText}.`); draw();
    },
    /** A view by itself, large: one that is on no screen, or one screen of many. */
    alone(solo) { page.editing = Boolean(solo?.view) || (page.editing && !page.solo?.view); page.solo = solo; page.sel = solo ? solo.screen ?? 0 : page.sel === 0 ? page.desk()[0]?.screen ?? null : page.sel; page.held = null; page.picked = null; page.say(); draw(); },
    go(situation) { page.situation = situation; page.picked = null; page.held = null; if (page.solo?.view) page.alone(null); page.say(); draw(); },
    use(at) { page.at = at; page.picked = null; page.held = null; if (page.solo?.view) page.solo = null; page.say(); draw(); },

    // ---- views ----
    /** A frame has changed its view. A ready-made one becomes the player's own copy, on this screen. */
    changed(n, view, words) {
      if (busy) return draw(); const key = page.keyOf(n); if (key === null) return;
      if (model.view(key)) { model.change(key, { ...view, name: model.view(key).name }, words); page.say(words && `${words}.`); } else {
        const name = page.free(`My ${TITLES[key]}`.slice(0, 28)); model.add({ ...view, name }, words, { cell: { cp: page.at, s: page.situation, n }, from: key }); page.say(`${words || 'Changed'}. This is your own copy now: ${name}.`);
      }
      draw();
    },
    rename(key, raw) { const name = raw.replace(/\s+/g, ' ').trim(); const old = model.view(key); if (!name || !old || name === old.name) return draw(); model.change(key, { ...old, name }, `Renamed to ${name}`); page.say(`Now called ${name}.`); draw(); },
    copyView(key) { const old = model.view(key); const name = page.free(old ? `${old.name.slice(0, 24)} copy` : `My ${TITLES[key]}`.slice(0, 28)); const to = model.add(old ? { ...structuredClone(old), name } : { name, shape: 'wide', pieces: recipe(key, { kind: page.kind() }) }, `${name} was made`); page.alone({ view: to }); page.say(`${name} was made. Drag it onto a screen when it is done.`); },
    fresh() { const name = page.free('My view'); const to = model.add({ name, shape: page.sel ? page.shapeOf(page.sel) : 'wide', pieces: [] }, `${name} was made`); page.alone({ view: to }); page.say('An empty view. Add the pieces you want to it.'); },
    /** Shows a view where it can be changed: on a screen of the desk, in the situation where it is, or by itself. */
    openView(key) {
      if (!model.view(key)) return; const on = page.desk().map((d) => d.screen); page.tab('screens');
      for (const s of [page.situation, ...Object.keys(SITUATIONS)]) { const n = on.find((x) => model.cell(page.at, s, x) === key); if (n) { page.solo = null; if (s !== page.situation) page.go(s); page.sel = null; page.select(n); return page.edit(true); } }
      page.alone({ view: key });
    },
    setDesk(next, words) { if (model.setDesk(next, words)) page.say(`${words}.`); draw(); },

    /** Opens one screen, or all of mine, on what this page shows for it. What is not saved is asked about first. */
    async openWindow(n = null) {
      if (busy || ask) return; if (model.dirty) { const what = await askUnsaved(model.count); if (!what) return; if (what === 'save') { await save(); if (model.dirty) return; } }
      try { if (n === null) await post('/api/my-screens/open', { at: page.situation }); else await openScreen(n, page.app, page.situation); } catch (err) { page.look(); return page.say(err.message, { bad: true }); }
      // the game, or another cockpit, can have it show something else than the picture here
      const { active, cockpits, screens } = model.base; const live = page.state.situation; const now = live && live !== page.situation ? screens[n]?.views[live] : null;
      if (page.at !== active) page.say(`Your screens use ${cockpits[active].name} now, not ${cockpits[page.at].name}.`); else if (now && now !== page.keyOf(n)) page.say(`The game says: ${SITUATIONS[live].toLowerCase()}. So Screen ${n} shows ${page.nameOf(now)}.`);
      page.look();
    },
    undo() { if (busy) return; const words = model.undo(); page.held = null; if (page.solo?.view && !model.view(page.solo.view)) page.solo = null; if (page.sel === 0 && !page.solo?.view) page.sel = page.desk()[0]?.screen ?? null; page.say(words === null ? 'There is nothing to undo.' : `Undone: ${words || 'the last change'}.`); draw(); },
    save, piecePicked: () => page.held?.picked ?? null,
    /** Something about whole cockpits, saved at once. Gives the answer, or throws with words for the player. */
    async now(path, body) { const r = await post(path, body); take(r); return r; },
  };

  // ---- the page ----
  const h1 = el('h1', 'unseen', 'Screens'); const tabs = el('div', 'sp-tabs'); tabs.setAttribute('role', 'group'); named(tabs, 'Part of this page');
  tabs.append(...[['screens', 'Screens'], ['views', 'Views'], ['add', 'Add']].map(([key, title]) => { const b = button(title, () => page.tab(key)); b.dataset.tab = key; b.setAttribute('aria-pressed', key === 'screens'); return b; }));
  const left = el('div', 'sp-left'); const mid = el('div', 'sp-mid'); const right = el('div', 'sp-right'); named(left, 'Cockpits and views').setAttribute('role', 'region'); named(right, 'The picked screen').setAttribute('role', 'region');
  const told = el('p', 'sp-told'); told.setAttribute('role', 'status'); told.hidden = true;
  const keep = button('Save all', () => save(), 'ui-main sp-main'); keep.setAttribute('aria-keyshortcuts', 'Control+S'); const back = button('Undo', () => page.undo(), 'sp-second'); back.setAttribute('aria-keyshortcuts', 'Control+Z');
  const counts = el('p', 'sp-count'); const countWords = el('span'); const dropAll = button('Drop them', () => { if (model.drop('Dropped every change')) page.say('Every change that was not saved is dropped. Undo brings them back.'); page.solo = page.solo?.view && !model.view(page.solo.view) ? null : page.solo; if (page.sel === 0 && !page.solo) page.sel = page.desk()[0]?.screen ?? null; draw(); }, 'sp-link'); counts.append(countWords, dropAll);
  const save_ = el('div', 'sp-save'); const keys = el('div', 'sp-keys'); keys.append(keep, back); save_.append(told, counts, keys);
  const more = mountMore(page); const views = mountViewList(left, page, more); const desk = mountDesk(mid, page, more); const pieces = mountPieces(right, page); right.append(save_);
  const loading = el('p', 'app-text sp-loading', 'Waiting for Star Glass.'); host.append(h1, loading, tabs, left, mid, right);
  page.desks = desk; for (const n of [tabs, left, mid, right]) n.hidden = true;

  // ---- changes on the server ----
  function take(data) {
    const first = !model.base; for (const words of model.take(data)) page.say(words);
    if (first) { model.settle(); if (model.dirty) page.say('What you had not saved last time is still here.'); }
    if (!page.at || !data.cockpits[page.at]) page.at = data.active; draw();
  }
  const describe = (key) => { const [cp, s, n] = key.split('|'); return `Screen ${n}, ${SITUATIONS[s].toLowerCase()}${cp === page.at ? '' : `, ${model.base.cockpits[cp]?.name}`}`; };
  model.renamed = (from, to) => { if (page.solo?.view === from) page.solo = { ...page.solo, view: to }; if (page.picked?.view === from) page.picked = { view: to }; };
  async function save() {
    if (busy || !model.dirty || ask) return;
    const clashes = model.clashes();
    if (clashes.length) { ask = askClashes(page, clashes); const go = await ask; ask = null; if (!go) return draw(); if (!model.dirty) { page.say('Nothing is left to save.'); return draw(); } }
    busy = true; page.say('Saving'); draw(); let failed;
    try { failed = await model.save(post, describe); } catch (err) { failed = [{ what: 'Something', why: err.message }]; }
    if (failed.length) try { const res = await request('/api/setup'); if (res.ok) take(await res.json()); } catch { /* it says so already */ }
    busy = false;
    if (failed.length) page.say(`${[...new Set(failed.map((f) => `Not saved: ${f.what}. ${f.why}`))].join(' ')}${failed.some((f) => f.again) ? ' Press Save all again to choose what stays.' : ' It is still here.'}`, { bad: true }); else page.say('Saved. Your screens show it now.');
    draw();
  }

  // ---- drawing ----
  function draw() {
    if (!model.base || !state) return; if (loading.isConnected) { loading.remove(); for (const n of [tabs, left, mid, right]) n.hidden = false; }
    page.situation ??= state.situation ?? 'ship'; const on = page.desk().map((d) => d.screen);
    if (page.solo?.screen && !on.includes(page.solo.screen)) page.solo = null; if (page.solo?.view && !model.view(page.solo.view)) page.solo = null;
    if (page.sel === 0 ? !page.solo?.view : !on.includes(page.sel)) { page.sel = on[0] ?? null; page.held = null; }
    if (!page.canEdit()) page.editing = false;
    host.toggleAttribute('data-busy', busy); host.dataset.mode = page.mode; host.toggleAttribute('data-placing', Boolean(page.picked));
    keep.disabled = busy || !model.dirty; back.disabled = busy || !model.canUndo; back.title = model.lastText; const n = model.count;
    set(countWords, n ? `${n} ${n === 1 ? 'change' : 'changes'} not saved.` : 'Everything is saved.'); show(dropAll, n); dropAll.disabled = busy;
    views.draw(); desk.draw(); pieces.draw(); more.draw(); keepDraft();
  }
  /** What is not saved outlives a reload and a restart. */
  function keepDraft() {
    if (dumped === model.draft) return; dumped = model.draft; clearTimeout(later);
    later = setTimeout(() => { try { const d = model.dump(); if (d) localStorage.setItem(KEPT, JSON.stringify(d)); else localStorage.removeItem(KEPT); stored = true; } catch { stored = false; } }, 200);
  }
  addEventListener('pagehide', () => { try { const d = model.dump(); if (d && model.base) localStorage.setItem(KEPT, JSON.stringify(d)); } catch { /* asked below */ } });
  addEventListener('beforeunload', (e) => { if (!stored && model.dirty && !page.app) e.preventDefault(); });
  try { model.restore(JSON.parse(localStorage.getItem(KEPT))); } catch { /* none, or not readable */ }

  // ---- keys: the same on the page and inside a screen ----
  page.key = (e) => {
    if (host.hidden || e.defaultPrevented || document.querySelector('dialog[open]') || !model.base) return; const key = e.key.toLowerCase(); const frame = e.view !== window; const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.ctrlKey || e.metaKey) {
      if (e.altKey || e.shiftKey) return;
      if (key === 's') { stop(); save(); } else if (key === 'z' && !typing(e.target)) { stop(); page.undo(); } else if (key === 'k' && frame) { stop(); document.getElementById('jump')?.click(); }
      return;
    }
    if (typing(e.target)) return;
    if (e.key === 'Escape') { if (page.picked) { stop(); page.pick(null); } else if (page.editing && !page.solo?.view) { stop(); page.edit(false); } else if (page.solo && !frame) { stop(); page.alone(null); } } else if (/^[1-9]$/.test(key) && page.mode === 'views' && page.on(Number(key))) {
      stop(); const n = Number(key); if (page.solo) page.alone(null); if (page.picked) page.drop(page.picked, n); else page.select(n); desk.focus(n);
    }
  };
  addEventListener('keydown', page.key);

  const watch = watchNetwork((n) => { const news = JSON.stringify([n.here, n.devices]) !== JSON.stringify([net?.here, net?.devices]); net = n; openHere().then((h) => { const other = [...h].join() !== [...here].join(); here = h; if (news || other) draw(); }); });
  let wanted = null; const first = () => { const run = wanted; wanted = null; run?.(); };
  return {
    tip: 'Drag a view onto a screen. Press Edit screens to change what is on them.',
    opened() { feed.start(); watch.follow(host); more.opened(); if (model.base && !model.dirty && page.at !== model.base.active) { page.at = model.base.active; page.picked = null; } requestAnimationFrame(() => { desk.place(); draw(); }); },
    draw(s) {
      const before = state; state = { ...s }; if (s.setup && s.setup !== before?.setup) { take(s.setup); first(); } else if (!before || before.situation !== s.situation || before.seen !== s.seen || before.info !== s.info) draw();
      more.live(state);
    },
    edit(id) { if (model.base) page.openView(id); else wanted = () => page.openView(id); },
    fresh() { if (model.base) page.fresh(); else wanted = () => page.fresh(); },
  };
}

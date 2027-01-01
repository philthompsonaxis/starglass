// The left of the Screens page: the cockpits, and the views to put on a screen. The player's own views come first.
import { el, set, show, list } from './shared.js';
import { SECTIONS } from './mfd.js';
import { SCREENS, SITUATIONS } from './situations.js';
import { shipName } from './cockpits.js';
import { askFirst } from './ask.js';
import { button, named, and, count, KEEPS } from './screens-page-parts.js';
import { drags } from './screens-page-drag.js';

const NONE = '-'; // the row that takes a view away
export function mountViewList(left, page, more) {
  const { model } = page;
  // ---- cockpits ----
  const cockpits = el('div', 'sp-list'); const ships = (id) => { const c = model.base.cockpits[id]; return id === model.base.base ? 'Every ship' : c.ships.length ? `${shipName(c.ships[0])}${c.ships.length > 1 ? ` +${c.ships.length - 1}` : ''}` : 'No ship'; };
  const options = el('details', 'sp-more'); const optionsName = el('summary', '', 'Options'); const keys = el('div', 'sp-links'); options.append(optionsName, keys);
  const use = button('Use now', () => more.use()); const base = button('Use it for every ship', () => more.base());
  keys.append(use, button('Ships that use it', () => more.askShips()), base, button('Rename', () => more.askName()), button('Copy', () => more.copy()), button('Save to a file', () => more.saveCockpit()), button('Load from a file', () => more.loadCockpit())); const gone = button('Delete', () => more.remove(), 'ui-danger'); keys.append(gone);
  const inUse = el('p', 'sp-hint'); const fresh = button('New cockpit', () => more.askNew(), 'sp-row');
  // ---- views ----
  const search = el('input', 'ui-field sp-find'); search.type = 'search'; search.placeholder = 'Search'; named(search, 'Search views'); search.oninput = () => draw();
  search.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); views.querySelector('.sp-row')?.click(); } else if (e.key === 'Escape' && search.value) { e.stopPropagation(); search.value = ''; draw(); } };
  const views = el('div', 'sp-list');
  const label = el('h2', 'sp-label', 'Views'); left.append(el('h2', '', 'Cockpit'), cockpits, inUse, fresh, options, label, search, views);

  /** On which screens a view is now, and on which it is in other situations, in words. */
  const onNow = (key) => SCREENS.filter((n) => page.on(n) && model.cell(page.at, page.situation, n) === key);
  const usesOf = (key) => { const all = Object.entries(model.base.cockpits); return all.flatMap(([cp, c]) => SCREENS.flatMap((n) => Object.keys(SITUATIONS).filter((s) => model.cell(cp, s, n) === key).map((s) => `${all.length > 1 ? `${c.name}, ` : ''}Screen ${n}, ${SITUATIONS[s].toLowerCase()}`))); };
  async function drop(key) {
    const name = page.titleOf(key); const uses = usesOf(key);
    if (model.never(key)) { model.discard(key, `${name} was taken away`); page.picked = null; page.say(`${name} was taken away. Undo brings it back.`); return page.draw(); }
    if (!await askFirst(`Delete ${name}?`, `${uses.length ? `It is shown on ${uses.slice(0, 6).join('; ')}${uses.length > 6 ? ` and ${uses.length - 6} more places` : ''}. A ready-made view comes in its place. ` : ''}It is deleted at once, and this cannot be undone.`, 'Delete')) return;
    if (page.solo?.view === key) page.solo = null; page.picked = null; model.discard(key, `The changes to ${name} were dropped`);
    try { await page.now('/api/views/delete', { id: key }); page.say(`${name} was deleted.`); } catch (err) { page.say(err.message, { bad: true }); page.draw(); }
    label.tabIndex = -1; label.focus();
  }
  function row(key) {
    const view = key === NONE ? null : key; const own = page.isOwn(key); const b = button('', () => { if (page.picked && !page.picked.screen && page.picked.view === view) page.pick(null); else if (page.picked?.screen) page.drop({ view }, page.picked.screen); else { page.pick({ view }); if (matchMedia('(max-width:1099px)').matches) page.tab('screens'); } }, 'sp-row');
    b.dataset.view = key; if (view) b.append(el('i', 'sp-grip')); if (own) b.append(el('i', 'sp-dot')); b.append(el('span'), el('small'));
    drags(b, { scrolls: () => null, start: () => !page.busy && page.mode === 'views' && page.desks.lift({ view }), move: page.desks.onto, end: (e) => page.desks.land(e, { view }), cancel: page.desks.letGo }); return b;
  }
  function draw() {
    const { base: data } = model; const all = Object.entries(data.cockpits); const active = data.active; const at = data.cockpits[page.at];
    list(cockpits, JSON.stringify([all.map(([id, c]) => [id, c.name, ships(id)]), page.at, active]), () => all.map(([id, c]) => { const b = button('', () => page.use(id), 'sp-row'); b.append(el('span', '', c.name), el('small', '', all.length > 1 && id === active ? `${ships(id)}, in use` : ships(id))); if (id === page.at) b.setAttribute('aria-current', 'true'); return b; }));
    set(inUse, page.at === active ? '' : `Your screens show ${data.cockpits[active].name} now. You can change this one meanwhile.`); show(inUse, page.at !== active);
    set(optionsName, `Options for ${at.name}`); show(use, page.at !== active); show(base, page.at !== data.base); show(gone, page.at !== data.base); show(options, page.mode === 'views');

    const own = model.own(); const names = page.names(); const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean); const fits = (name) => words.every((w) => name.toLowerCase().includes(w));
    const mine = Object.keys(own).filter((k) => fits(own[k].name)).sort((a, b) => own[a].name.localeCompare(own[b].name)); const ready = Object.keys(SECTIONS).filter((k) => fits(names[k])); const picked = page.picked && !page.picked.screen ? page.picked.view ?? NONE : null;
    list(views, JSON.stringify([mine, ready, picked, words]), () => {
      const focus = views.contains(document.activeElement) ? document.activeElement.dataset.view : null; if (focus) setTimeout(() => views.querySelector(`[data-view="${focus}"]`)?.focus({ preventScroll: true }));
      const act = (key) => {
        if (key !== picked || key === NONE) return []; const name = page.titleOf(key); const box = el('div', 'sp-links'); const mineIt = page.isOwn(key);
        box.append(...(mineIt ? [named(button('Edit', () => { page.picked = null; page.openView(key); }), `Edit ${name}`), named(button('Copy', () => page.copyView(key)), `Copy ${name}`), named(button('Delete', () => drop(key), 'ui-danger'), `Delete ${name}`)] : [named(button('Make my own copy', () => page.copyView(key)), `Make my own copy of ${name}`)])); return [box];
      };
      const group = (title, keys_, end = []) => { const box = el('div', 'sp-group'); box.setAttribute('role', 'group'); named(box, title); box.append(el('h3', '', title), ...keys_.flatMap((k) => [row(k), ...act(k)]), ...end); return box; };
      const none = el('p', 'sp-hint', words.length ? 'None of yours has that name.' : 'None yet. Change any screen, and your copy is kept here.');
      const empty = button('New empty view', () => page.fresh(), 'sp-row sp-new');
      return [group('Mine', mine, [...(mine.length ? [] : [none]), ...(words.length ? [] : [empty])]), group('Ready-made', ready, [...(ready.length ? [] : [el('p', 'sp-hint', 'No ready-made view has that name.')]), ...(words.length ? [] : [row(NONE)])])];
    });
    for (const b of views.querySelectorAll('[data-view]')) {
      const key = b.dataset.view; const on = key === NONE ? [] : onNow(key); const uses = key === NONE ? [] : usesOf(key); const [name, small] = b.querySelectorAll('span,small'); const fresh_ = model.unsaved(key);
      set(name, key === NONE ? KEEPS : names[key] ?? own[key]?.name ?? key); set(small, on.length ? `Screen ${on.join(', ')}` : ''); b.title = uses.length ? `${uses.slice(0, 8).join('\n')}${uses.length > 8 ? `\nand ${uses.length - 8} more` : ''}` : ''; b.classList.toggle('hot', picked === key); b.classList.toggle('unsaved', fresh_); b.setAttribute('aria-pressed', picked === key);
      named(b, [name.textContent, on.length ? `on ${and(on.map((n) => `Screen ${n}`))}` : key === NONE ? 'the screen does not change in this situation' : uses.length ? `on ${count(uses.length, 'other place')}` : 'on no screen', fresh_ && 'not saved yet'].filter(Boolean).join(', '));
    }
  }
  return { draw };
}

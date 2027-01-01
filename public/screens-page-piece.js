// The right of the Screens page: the picked screen, the picked piece on it, and everything that can be added to it.
import { el, set, show, list } from './shared.js';
import { SITUATIONS } from './situations.js';
import { CATALOGUE, SIZE_NAMES, idsOf } from './board.js';
import { TABS } from './builder.js';
import { kindOfPiece, wordsOf, KIND_NAMES } from './kinds.js';
import { button, named, and, carry, tip, GROUP, SHORT } from './screens-page-parts.js';
import { drags } from './screens-page-drag.js';

/** The pieces of the list under their groups, for a tab and what was typed. With words typed, every tab is searched. */
export function choices(tab, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean); const kinds = TABS[tab][1]; const groups = new Map();
  for (const p of CATALOGUE.values()) {
    const kind = kindOfPiece(p); const all = `${p.label} ${p.group} ${KIND_NAMES[kind]} ${wordsOf(p)}`.toLowerCase();
    if (words.length ? !words.every((w) => all.includes(w)) : !kinds.includes(kind)) continue;
    const name = p.group.includes(': ') ? p.group.split(': ')[1] : p.group; const head = name[0].toUpperCase() + name.slice(1); groups.set(head, [...groups.get(head) ?? [], p]);
  }
  return [...groups].sort(([a], [b]) => (b === 'Features') - (a === 'Features'));
}

/** The sizes of a piece in the order small, medium, large. A checklist has two: its next step, and the whole list. */
export const sizesOf = (names) => (names.includes('full') ? ['compact', null, 'full'] : ['small', 'medium', 'large'].map((s) => (names.includes(s) ? s : null)));
/** Which sizes a piece has, and why not the others. */
function sizeWords(p) {
  if (p.sizes.fixed) return `A feature has one size: ${p.sizes.fixed.join(' by ')} squares.`;
  if (p.type === 'list') return 'Small shows the next step, large the whole list.';
  return p.type === 'read' ? 'A reading is small or medium.' : 'A button can have any size.';
}

export function mountPieces(right, page) {
  const { model } = page; let tab = 'control'; let noted = '';
  // ---- the screen ----
  const about = el('div', 'sp-about'); const title = el('h2'); const info = el('p', 'sp-hint'); const name = el('input', 'ui-field'); name.maxLength = 30; named(name, 'Name of this view'); name.onchange = () => page.rename(page.keyOf(page.sel), name.value);
  const nameRow = el('label', 'sp-namerow'); nameRow.append(el('span', '', 'Name'), name); const also = button('', () => also.act?.(), 'sp-link'); about.append(title, info, also, nameRow);
  // ---- the piece: always the same controls in the same place. What a piece cannot use is off, and the line under its name says why. ----
  const piece = el('div', 'sp-piece'); const what = el('p', 'sp-label'); what.setAttribute('role', 'status'); const why = el('p', 'sp-hint sp-why');
  const sizes = el('div', 'sp-sizes'); sizes.setAttribute('role', 'group'); named(sizes, 'Size'); const sizeKeys = ['small', 'medium', 'large'].map((s) => { const b = button(SIZE_NAMES[s], () => held()?.size(b.dataset.size)); sizes.append(b); return b; });
  const remove = button('Remove', () => held()?.remove()); const arrange = button('Arrange for me', () => held()?.automatic(), 'sp-link'); arrange.title = 'Back to the arrangement Star Glass makes for this shape of screen';
  const move = el('select', 'ui-field'); move.onchange = () => { const x = Number(move.value); const p = page.held?.picked; move.value = ''; if (x && p) page.desks.send(page.sel, x, { i: p.i, id: p.id, size: p.size }); };
  const last = el('div', 'sp-links'); last.append(remove, move); const tools = el('div', 'sp-piecetools'); tools.append(sizes, last); piece.append(what, why, tools);
  // ---- the list ----
  const add = el('div', 'sp-add'); const search = el('input', 'ui-field sp-find'); search.type = 'search'; search.placeholder = 'Search readings and buttons'; named(search, 'Search everything that can be added'); const tabs = el('div', 'sp-kinds'); tabs.setAttribute('role', 'group'); named(tabs, 'What to add'); const found = el('div', 'sp-list sp-found'); const wait = el('div', 'sp-wait');
  tabs.append(...Object.entries({ control: 'Buttons', show: 'Readings', list: 'Checklists' }).map(([key, words]) => { const b = button(words, () => { tab = key; search.value = ''; drawList(); found.scrollTop = 0; }); b.dataset.tab = key; return b; }));
  const head = el('div', 'sp-addhead'); const addTo = el('h3', 'sp-label'); head.append(addTo, arrange); add.append(head, search, tabs, wait, found); right.append(about, piece, add);
  search.oninput = () => { drawList(); found.scrollTop = 0; }; search.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); found.querySelector('button')?.click(); } else if (e.key === 'Escape' && search.value) { e.stopPropagation(); search.value = ''; drawList(); } };

  const held = () => page.desks?.held();
  const put = (id) => { if (page.busy) return; const h = held(); if (!h?.ready) return page.say(page.keyOf(page.sel) === null ? 'Put a view on this screen first.' : 'This screen is still opening. Try again in a moment.'); const ok = h.add(id); if (!ok) page.say(page.held?.note || `No room for ${CATALOGUE.get(id).label}.`); else if (matchMedia('(max-width:1099px)').matches) page.tab('screens'); };

  function draw() {
    const n = page.sel; const key = n === null ? null : page.keyOf(n); const own = key !== null && model.view(key); const s = page.held; const arranging = page.mode === 'desk'; const kept = n !== null && key === null;
    set(title, arranging ? 'Arranging the desk' : n === null ? 'No screen picked' : n ? `Screen ${n}, ${page.nameOf(key)}` : page.nameOf(key));
    set(info, arranging ? 'The most important screen is Screen 1. The shape says how the pieces of a view are laid out there.' : n === null ? 'Say how many screens you have to begin.' : kept ? 'Keeps its view in this situation. Drag a view onto it to change that.' : page.editing ? (own ? 'One of yours. A change shows wherever this view is used.' : 'Ready-made. Your first change makes a copy under Mine.') : `${own ? 'One of yours.' : 'Ready-made.'} Press Edit screens to change what is on it.`); title.title = title.textContent;
    show(nameRow, page.editing && !arranging && n !== null); name.disabled = !own; if (document.activeElement !== name) name.value = own ? own.name : key === null ? '' : page.nameOf(key);
    // the copy of a ready-made view can take the place of the original in other situations too
    const from = own && n && !arranging ? model.from(key) : null; const same = (x) => (['ground', 'hover'].includes(x) ? x : 'ship'); const others = from ? Object.keys(SITUATIONS).filter((x) => x !== page.situation && same(x) === page.kind() && model.cell(page.at, x, n) === from) : [];
    show(also, others.length); show(info, !others.length); info.title = info.textContent; if (others.length) { set(also, `Show it for ${and(others.map((x) => SHORT[x].toLowerCase()))} too`); also.act = () => { const words = `${page.nameOf(key)} is on Screen ${n} for ${and(others.map((x) => SHORT[x].toLowerCase()))} too`; model.group(words, () => { for (const x of others) model.put(page.at, x, { [n]: key }, words); }); page.say(`${words}.`); page.draw(); }; }

    const p = s?.picked; const usable = page.editing && !arranging && n !== null; show(piece, usable); show(add, usable);
    addTo.textContent = n ? `Add to Screen ${n}` : 'Add to this view';
    set(what, p ? `Selected: ${p.label}` : s?.aim ? `Column ${s.aim.x + 1}, row ${s.aim.y + 1}: pick what goes there` : 'Nothing selected'); what.title = what.textContent;
    const note = s?.note && !/added|removed/.test(s.note) ? s.note : ''; if (note !== noted) { noted = note; if (note) page.say(note); } set(why, (p ? sizeWords(CATALOGUE.get(p.id)) : 'Click a piece on a screen to change it.'));
    for (const [i, b] of sizeKeys.entries()) { const its = p && sizesOf(p.sizes)[i]; b.disabled = !its || p.sizes.length < 2; b.dataset.size = its || ''; b.setAttribute('aria-pressed', Boolean(its) && its === p.size); }
    const to = !p || page.solo ? [] : page.desk().map((d) => d.screen).filter((x) => x !== n && page.keyOf(x) !== null && page.keyOf(x) !== key);
    remove.disabled = !p; named(remove, p ? `Remove ${p.label}` : 'Remove'); arrange.disabled = !s?.own; move.disabled = !to.length; named(move, p ? `Move ${p.label} to another screen` : 'Move to another screen');
    list(move, JSON.stringify(to.map((x) => [x, page.nameOf(page.keyOf(x))])), () => [new Option('Move to', ''), ...to.map((x) => new Option(`Screen ${x}, ${page.nameOf(page.keyOf(x))}`, x))]);
    list(wait, JSON.stringify(s?.waiting ?? []), () => (s?.waiting.length ? [el('h3', '', 'No room on this shape'), ...s.waiting.map((w, i) => { const b = button('', () => held()?.unwait(i), 'sp-row'); b.append(el('span', '', w), el('small', '', 'Take off')); return named(b, `${w} has no room on this shape. Take it off the view`); })] : []));
    if (usable) drawList();
  }
  function drawList() {
    const text = search.value.trim(); for (const b of tabs.children) b.setAttribute('aria-pressed', !text && b.dataset.tab === tab); const groups = choices(tab, text); const here = page.held?.here ?? new Set();
    const used = new Map(); if (!page.solo) for (const { screen } of page.desk()) { const key = screen === page.sel ? null : page.keyOf(screen); if (key) for (const id of idsOf(key, model.own(), { kind: page.kind(), chosen: model.slots(page.at, screen)[key] })) if (!used.get(id)?.includes(screen)) used.set(id, [...used.get(id) ?? [], screen]); }
    list(found, JSON.stringify([tab, text, [...CATALOGUE.keys()].length]), () => (groups.length ? groups.flatMap(([head, all]) => { const box = el('div', 'sp-group'); box.setAttribute('role', 'group'); named(box, head); box.append(el('h3', '', head), ...all.map(row)); return [box]; }) : [el('p', 'sp-hint', 'Nothing has that name.')]));
    for (const b of found.querySelectorAll('[data-id]')) {
      const p = CATALOGUE.get(b.dataset.id); if (!p) continue; const kind = KIND_NAMES[kindOfPiece(p)]; const on = used.get(p.id); const note = here.has(p.id) ? 'Added' : on ? `Screen ${on.join(', ')}` : GROUP[kindOfPiece(p)]; set(b.lastChild, note); b.classList.toggle('there', here.has(p.id));
      named(b, [p.label, kind, wordsOf(p), here.has(p.id) ? 'Already on this screen' : on ? `Also on ${and(on.map((n) => `Screen ${n}`))}` : ''].filter(Boolean).join('. '));
    }
  }
  function row(p) {
    const b = button('', () => put(p.id), 'sp-row'); b.dataset.id = p.id; b.onpointermove = (e) => { if (e.pointerType !== 'touch' && !page.desks.dragging) tip.show(p, e); }; b.onpointerleave = () => tip.hide(); b.append(el('span', '', p.label), el('small')); let to = null;
    const over = (e) => page.desks.tileAt(e); const clear = () => { to?.view.held?.still(); to = null; page.desks.mark(null); page.desks.dragging = false; carry.hide(); };
    drags(b, {
      start() { if (page.busy || page.mode !== 'views') return false; tip.hide(); page.desks.dragging = true; carry.show(p.label); return true; },
      move(e) { carry.at(e); const now = over(e); if (now !== to) { to?.view.held?.still(); to = now; page.desks.mark(to); page.desks.holding(to ? to.n : null); } if (to?.view.ready && to.view.held.ready) to.view.held.hover(p.id, ...to.view.point(e)); },
      end(e) { const at = to; clear(); if (at && page.keyOf(at.n) === null) { page.desks.holding(); page.say(`Screen ${at.n} has no view of its own here. Put one on it first.`); return; } if (at?.view.ready && at.view.held.ready) { const ok = at.view.held.drop(p.id, ...at.view.point(e)); page.hold = new Set(); page.sel = at.n; page.held = null; if (!ok) page.say(`${p.label} does not fit there.`); } page.desks.holding(); page.draw(); }, cancel() { clear(); page.desks.holding(); },
    });
    return b;
  }
  return { draw };
}

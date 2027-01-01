// Making a view: pieces are added to the grid, dragged, given another size and taken off. Nothing here reaches the game:
// a sheet of glass lies over the whole page and everything under it is inert, as in edit.js.
// Nothing is saved until Save is pressed.
// Places and sizes belong to the shape of screen it is done on; which pieces a view has is the same on every shape. So adding,
// removing and the name count everywhere, and moving and resizing only here. A piece of the view without room waits, and comes in by itself
// as soon as there is some.
import { el, set } from './shared.js';
import { CALM_MS } from './press.js';
import { CATALOGUE, SHAPES, SHAPE_NAMES, SIZE_NAMES, MOST, GONE, STALE, sizeOf, fits, place, moved, fill, layoutOf, withLayout, without, piecesOf } from './board.js';
import { namesOf } from './board-view.js';
import { icon, hasIcon } from './icons.js';
import { DASH } from './format.js';
import { attempt } from './guard.js';
import { kindOfPiece, wordsOf, KIND_NAMES, PAIRS } from './kinds.js';

const DRAG = 8; // pixels before a tap becomes a drag
/** The list of pieces: what only shows, what you press, and checklists. Each kind has a sentence that says what it is. */
export const TABS = { show: ['Show', ['read', 'feature']], control: ['Control', ['switch', 'mode', 'action']], list: ['Checklists', ['list']] };
const ABOUT = {
  show: 'These only show something. Pressing a reading does nothing.', read: 'A reading is one value from the game. Pressing it does nothing.', feature: 'A feature is a larger display. Some have buttons in them.',
  control: 'These do something in the game when you press them.', switch: 'A switch turns something on or off. Its light is filled when it is on.', mode: 'A mode picks what the ship does. The active one is lit, and modes side by side join up.',
  action: 'An action does one thing. The game does not report its state, so it has no light.', list: 'Items tick themselves when the game reports them.', pairs: 'Two pieces that go well together. One press adds both.',
};
const PAIRED = 'pairs'; // a chip as well: two pieces in one press
const MANY = { read: 'Readings', feature: 'Features', switch: 'Switches', mode: 'Modes', action: 'Actions', [PAIRED]: 'Pairs' };
/** A small drawing of a piece, in the shape it has on a screen. reading: what the game sends now, or null. */
export function sampleOf(piece, reading) {
  const kind = kindOfPiece(piece); const node = el('span', 'smp'); node.dataset.kind = kind;
  if (kind === 'read') { const [value, note] = attempt(`sample ${piece.id}`, () => (reading && !piece.money ? piece.read(reading) : [DASH, '']), () => [DASH, '']); node.append(el('span', '', piece.label), el('b', '', value), el('small', '', note ?? '')); return node; }
  if (kind === 'feature') { const [w, h] = piece.sizes.fixed; const box = el('i', 'smp-box'); box.style.setProperty('--w', w); box.style.setProperty('--h', h); node.append(box, el('span', '', piece.label)); return node; }
  if (kind === 'list') { node.append(el('i', 'smp-tick'), el('span', '', piece.label)); return node; }
  const { def } = piece; const picture = def.icon ?? def.action; const state = reading ? attempt(`sample ${piece.id}`, () => def.state?.(reading), () => null) : null;
  if (hasIcon(picture)) node.append(icon(picture)); node.append(el('span', '', piece.label)); node.classList.toggle('on', Boolean(state?.[0])); node.classList.toggle('risk', Boolean(def.confirm));
  if (state?.[1]) node.append(el('small', '', state[1])); if (kind !== 'action') node.append(el('i', 'km')); return node;
}
const button = (text, press, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = press; return b; };

/**
 * board() and bar() give the grid and the title bar as they are drawn now; redraw() draws the view again from draft.
 * ask(build), shut(): the panel. usedOn(): a Map from piece id to the screens that have it. taken(): the names in use.
 * instead(): the view the new one could replace on this screen, or null. save(view, instead) returns a promise.
 * reading(): what the game sends now, or null, for the drawings in the list.
 * desk: { said(state), changed(view, words), undo() }, given when the Screens page holds this one (screens-page-frame.js). Then that page
 * has the list of pieces, the buttons, Undo and saving, nothing is drawn over the title, and it hears every change: see `held`.
 * onChange(saved) is called at the start, and at the end with what save gave, or with nothing after a cancel.
 */
export function createBuilder({ board, bar, redraw, ask, shut, usedOn, taken, instead, save, onChange, reading = () => null, desk = null }) {
  let glass = null; let draft = null; // the view as it is on this shape: { name, shape, pieces }
  let full = null; let waiting = []; // the whole view, with every shape; and what has no room here
  let from = ''; let picked = -1; let past = []; let note = ''; let alert = null; let busy = false; let sure = null; let askedAt = 0; let tab = 'control'; let only = null; // what the list of pieces was last open on
  let held = false; let aim = null; let again = false; // aim: the square the next piece goes in. held: a piece is under a finger, and what to do once it is let go
  let foot = null; let words = null; let sheet = null; let watch = null; let resting = [];
  const labelOf = (one) => CATALOGUE.get(one.p)?.label ?? '';
  const say = (text) => { if (text != null) note = text; if (!glass) return; if (desk) return desk.said(state()); set(words, alert ?? (note || 'Tap a piece to change it, drag to move it')); foot.dataset.level = alert ? 'alert' : ''; };
  const calm = () => { clearTimeout(sure); sure = null; };

  // ---- changes ----
  const step = () => ({ full, waiting, pieces: draft.pieces });
  function show(next, text, pick) { calm(); aim = null; ({ full, waiting } = next); draft = { ...draft, pieces: next.pieces }; picked = pick; note = text; redraw(); lay(); }
  /** pieces: how it is on this shape now. view: the whole view, when that has changed too. */
  function change(pieces, text = '', pick = picked, view = full, rest = waiting) {
    if (!desk) past.push(step()); const now = fill(draft.shape, pieces, rest); const came = now.pieces.slice(pieces.length);
    show({ full: withLayout(view, draft.shape, now.pieces), waiting: now.left, pieces: now.pieces }, [text, came.length && `${namesOf(came)} ${came.length > 1 ? 'have' : 'has'} room now`].filter(Boolean).join('. '), pick); tell();
  }
  const tell = () => desk?.changed(remote.view(), note);
  function undo() { if (desk) return desk.undo(); if (!busy && past.length) show(past.pop(), 'Undone', -1); }
  const others = () => draft.shape !== full.shape || Object.keys(full.layouts ?? {}).length > 0; // it has a place on other shapes too
  const gone = (one) => `${labelOf(one)} removed${others() ? ' on every screen shape' : ''}`;
  function remove(i) {
    const one = draft.pieces[i]; const nth = draft.pieces.slice(0, i).filter(({ p }) => p === one.p).length;
    change(draft.pieces.filter((_, n) => n !== i), gone(one), -1, without(full, one.p, nth));
  }
  function removeWaiting(one) { change(draft.pieces, gone(one), -1, without(full, one.p, Infinity), waiting.filter((x) => x !== one)); }
  /** True while this shape has an arrangement of the player's own, next to that of the shape the view was made on. */
  const own = () => draft.shape !== full.shape && Object.hasOwn(full.layouts ?? {}, draft.shape);
  function automatic() {
    if (!desk) past.push(step()); const view = withLayout(full, draft.shape, null); const { pieces, left } = layoutOf(view, draft.shape);
    show({ full: view, waiting: left, pieces }, 'Arranged for you. Undo brings yours back', -1); tell();
  }
  function put(i, to, why) {
    const one = draft.pieces[i]; const next = moved(draft.shape, draft.pieces, i, to);
    if (!next) { say(why ?? 'No room there. Remove a piece or make one smaller.'); lay(); return; }
    if (JSON.stringify(next) === JSON.stringify(draft.pieces)) { lay(); return; }
    change(next, to.s ? `${labelOf(one)}: ${SIZE_NAMES[to.s].toLowerCase()}` : '', i);
  }
  const ORDER = ['fixed', 'full', 'compact', 'medium', 'small'];
  /** One piece, or some that belong together: all of them or none, and one Undo takes them back. */
  function addPieces(ids, cell) {
    const all = ids.map((id) => CATALOGUE.get(id)); const label = all.map((p) => p.label).join(' and ');
    if (piecesOf(full).length + ids.length > MOST) return say(`A view holds up to ${MOST} pieces.`);
    const sizes = ORDER.filter((s) => all.every((p) => p.sizes[s]));
    const put = (s, from) => all.reduce((got, p, i) => { if (!got) return null; const at = i === 0 && from ? fits(draft.shape, got, { p: p.id, s, ...from }) && { p: p.id, s, ...from } : place(draft.shape, got, { p: p.id, s }); return at ? [...got, at] : null; }, draft.pieces);
    const next = (cell && sizes.map((s) => put(s, cell)).find(Boolean)) ?? sizes.map((s) => put(s)).find(Boolean);
    if (next) { change(next, `${label} added`, next.length - 1); return true; }
    const [w, h] = all[0].sizes[sizes.at(-1)]; say(`No room for ${label}. ${all.length > 1 ? `They need ${all.length} free squares` : `It needs ${w === 1 ? 'a free square' : `${w} by ${h} free squares together`}`}. Remove a piece first, or make one smaller.`);
  }

  // ---- the list of pieces ----
  function choose(cell = null) {
    if (busy) return;
    if (desk) { aim = aim && cell && aim.x === cell.x && aim.y === cell.y ? null : cell; picked = -1; note = ''; return lay(); }
    const used = usedOn(); const here = new Set(draft.pieces.map((one) => one.p)); const now = reading();
    ask((card) => {
      card.classList.add('edit-card', 'build-card'); const lists = el('div'); const top = el('div', 'build-top'); const about = el('p', 'build-about');
      const row = (cls, label) => { const n = el('div', cls); n.setAttribute('role', 'group'); n.setAttribute('aria-label', label); return n; }; const tabs = row('build-tabs', 'What to add'); const chips = row('build-chips', 'Kind of piece');
      const item = (pieces, notes) => { const b = button('', () => { shut(); addPieces(pieces.map((p) => p.id), cell); }, 'build-item'); const pics = el('span', 'smps'); pics.append(...pieces.map((p) => sampleOf(p, now))); b.append(pics, ...notes.filter(Boolean).map((t) => el('small', '', t))); return b; };
      const single = (p) => {
        const on = used.get(p.id); const where = here.has(p.id) ? 'Already in this view' : on ? `On screen ${on.join(', ')}` : ''; const size = p.sizes.fixed ? `${p.sizes.fixed.join(' by ')} squares` : '';
        const b = item([p], [wordsOf(p), [size, where].filter(Boolean).join('. ')]); b.classList.toggle('used', Boolean(where)); b.setAttribute('aria-label', [p.label, KIND_NAMES[kindOfPiece(p)], wordsOf(p), size, where].filter(Boolean).join('. ')); return b;
      };
      const part = (title, cls, items) => [...(title ? [el('h3', '', title)] : []), (() => { const box = el('div', cls); box.append(...items); return box; })()];
      const draw = () => {
        const [, kinds] = TABS[tab]; if (!kinds.includes(only) && (only !== PAIRED || tab === 'list')) only = null;
        for (const b of tabs.children) b.setAttribute('aria-pressed', b.dataset.tab === tab);
        chips.hidden = kinds.length < 2; chips.replaceChildren(...[null, ...kinds, PAIRED].map((k) => { const b = button(k ? MANY[k] : 'All', () => { only = k; draw(); }); b.setAttribute('aria-pressed', k === only); return b; }));
        about.textContent = ABOUT[only ?? tab];
        const groups = new Map(); for (const p of CATALOGUE.values()) if (kinds.includes(kindOfPiece(p)) && (!only || kindOfPiece(p) === only)) groups.set(p.group, [...groups.get(p.group) ?? [], p]);
        for (const list of groups.values()) list.sort((a, b) => kinds.indexOf(kindOfPiece(a)) - kinds.indexOf(kindOfPiece(b)));
        const pairs = only === PAIRED ? PAIRS.map((ids) => ids.map((id) => CATALOGUE.get(id))).filter((both) => both.some((p) => !here.has(p.id))) : [];
        const heading = (group) => { const name = group.includes(': ') ? group.split(': ')[1] : group; return name === 'Checklists' ? '' : name[0].toUpperCase() + name.slice(1); };
        lists.replaceChildren(...[...groups].sort(([a], [b]) => (a === 'Features') - (b === 'Features')).flatMap(([group, pieces]) => part(heading(group), 'build-items', pieces.map(single))));
        if (pairs.length) lists.prepend(...part('', 'build-items pairs', pairs.map((both) => { const b = item(both, both.filter((p) => here.has(p.id)).map((p) => `${p.label} is already in this view`)); b.setAttribute('aria-label', `Add both: ${both.map((p) => `${p.label}, ${KIND_NAMES[kindOfPiece(p)].toLowerCase()}`).join(', and ')}`); return b; })));
        card.scrollTop = 0;
      };
      tabs.append(...Object.entries(TABS).map(([key, [title]]) => { const b = button(title, () => { tab = key; draw(); }); b.dataset.tab = key; return b; }));
      top.append(tabs, chips); card.append(el('h2', '', 'Add a piece'), top, about, lists); draw(); [...tabs.children].find((b) => b.dataset.tab === tab).focus();
    });
  }

  /** What is in the view and has no room on this shape. */
  function showWaiting() {
    if (busy) return;
    ask((card) => {
      card.classList.add('edit-card', 'build-card'); const list = el('ul', 'build-wait');
      list.append(...waiting.map((one) => { const li = el('li'); const b = button('Remove', () => { shut(); removeWaiting(one); }); b.setAttribute('aria-label', `Remove ${labelOf(one)} from this view`); li.append(el('span', '', labelOf(one)), b); return li; }));
      card.append(el('h2', '', 'No room on this screen'), el('p', '', 'These are still in the view, and screens of another shape can show them. Make a piece smaller or take one off, and they come in by themselves.'), list); list.querySelector('button')?.focus();
    });
  }

  // ---- name and saving ----
  function free(name) { const all = new Set(taken().map((t) => t.toLowerCase())); let out = name; for (let n = 2; all.has(out.toLowerCase()); n++) out = `${name} ${n}`; return out; }
  /** Asks for the name; a new view is saved from here. */
  function askName(saving) {
    const other = saving && instead();
    ask((card) => {
      card.classList.add('edit-card', 'build-card'); const form = el('form'); const line = el('label', 'build-name'); const input = el('input'); input.maxLength = 30; input.value = draft.id ? draft.name : free(draft.name || (from ? `My ${from.replace(/ \(.*/, '')}`.slice(0, 26) : 'My view'));
      line.append(el('span', '', 'Name'), input); const swap = el('input'); swap.type = 'checkbox'; swap.checked = true; const use = el('label', 'build-use'); use.append(swap, el('span', '', `On this screen, show it instead of ${other}`));
      const go = el('button', 'build-go', saving ? 'Save' : 'Use this name'); go.type = 'submit'; form.append(line, ...(other ? [use] : []), go);
      form.onsubmit = (e) => { e.preventDefault(); const name = input.value.trim(); if (!name) { input.focus(); return; } draft = { ...draft, name }; shut(); if (saving) store(Boolean(other) && swap.checked); else { say(`Its name is ${name} when you save`); lay(); } };
      card.append(el('h2', '', saving ? 'Save this view' : 'Name of this view'), form); input.focus(); input.select();
    });
  }
  async function store(swap = false) {
    if (busy) return;
    busy = true; say('Saving'); lay(); let saved;
    try { saved = await save({ ...full, id: draft.id, rev: draft.rev, name: draft.name }, swap); } catch (err) {
      busy = false; let why = `Not saved. ${err.message}`;
      if (draft.id && [GONE, STALE].includes(err.message)) { draft = { ...draft, id: undefined, rev: undefined }; why += ' Press Save to keep yours as a new view.'; }
      say(why); lay(); return;
    }
    busy = false; end(saved);
  }
  function cancel() {
    if (busy) return;
    if (sure && Date.now() - askedAt < CALM_MS) return; // a double tap is not an answer
    if (past.length && !sure) { askedAt = Date.now(); sure = setTimeout(() => { calm(); say(''); lay(); }, 5000); say('Press Cancel again to lose your changes'); return; }
    end(null);
  }

  // ---- marks over the pieces ----
  const measure = () => {
    const node = board(); if (!node) return null; const r = node.getBoundingClientRect(); const [cols, rows] = SHAPES[draft.shape]; const gap = parseFloat(getComputedStyle(node).columnGap) || 0;
    const w = (r.width - gap * (cols - 1)) / cols; const h = (r.height - gap * (rows - 1)) / rows;
    return { r, cols, rows, w: w + gap, h: h + gap, box: (x, y, sw = 1, sh = 1) => ({ left: r.left + x * (w + gap), top: r.top + y * (h + gap), width: sw * (w + gap) - gap, height: sh * (h + gap) - gap }) };
  };
  const at = (node, q) => { for (const [k, v] of Object.entries(q)) node.style[k] = `${v}px`; return node; };
  function mark(one, i, m) {
    const size = sizeOf(one); if (!size) return []; const node = button('', null, 'build-piece'); node.dataset.i = i; const kind = kindOfPiece(CATALOGUE.get(one.p)); node.dataset.kind = kind; node.setAttribute('aria-label', `${labelOf(one)}, ${KIND_NAMES[kind].toLowerCase()}, column ${one.x + 1}, row ${one.y + 1}`); node.setAttribute('aria-pressed', i === picked);
    at(node, m.box(one.x, one.y, ...size)); let begin = null; let ghost = null; let to = null;
    const drop = () => { ghost?.remove(); ghost = null; begin = null; held = false; if (again) setTimeout(lay); node.classList.remove('moving'); node.style.transform = ''; };
    node.onpointerdown = (e) => { if (busy || !e.isPrimary || e.button) return; begin = { x: e.clientX, y: e.clientY }; held = true; node.setPointerCapture(e.pointerId); };
    node.onpointermove = (e) => {
      if (!begin) return; const dx = e.clientX - begin.x; const dy = e.clientY - begin.y; if (!ghost && Math.hypot(dx, dy) < DRAG) return;
      if (!ghost) { ghost = el('i', 'build-ghost'); sheet.prepend(ghost); node.classList.add('moving'); }
      node.style.transform = `translate(${dx}px,${dy}px)`;
      const x = Math.max(0, Math.min(m.cols - size[0], Math.round(one.x + dx / m.w))); const y = Math.max(0, Math.min(m.rows - size[1], Math.round(one.y + dy / m.h)));
      if (to?.x === x && to?.y === y) return; to = { x, y }; at(ghost, m.box(x, y, ...size)); ghost.classList.toggle('bad', !moved(draft.shape, draft.pieces, i, to));
    };
    node.onpointerup = () => { if (!begin) return; const was = ghost && to; drop(); if (was) { picked = i; put(i, was); } };
    node.onpointercancel = drop;
    let dragged = false; node.addEventListener('pointerdown', () => { dragged = false; }); node.addEventListener('pointermove', () => { if (ghost) dragged = true; });
    node.onclick = () => { if (busy || dragged) return; picked = picked === i ? -1 : i; aim = null; note = ''; lay(); };
    node.onkeydown = (e) => {
      const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (by) { e.preventDefault(); picked = i; put(i, { x: one.x + by[0], y: one.y + by[1] }); } else if (e.key === 'Delete') { e.preventDefault(); remove(i); }
    };
    return [node];
  }
  /** Puts the marks and the bar where the view is now. */
  function lay() {
    if (!glass) return;
    if (held) { again = true; return; }
    again = false; const focus = document.activeElement?.dataset?.i;
    // The view's title strip gets the bar's height, so the bar covers it and none of the pieces.
    if (!desk) { drawBar(); let strip = bar().getBoundingClientRect(); at(foot, { left: strip.left, width: strip.width }); document.documentElement.style.setProperty('--bar', `${foot.offsetHeight}px`); strip = bar().getBoundingClientRect(); at(foot, { top: strip.top }); }
    say();
    const m = measure(); const right = board()?.dataset.shape === draft.shape;
    if (!m || !right) { sheet.replaceChildren(); if (m) say('The grid cannot be shown here'); } else {
      const cells = [];
      for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) {
        if (draft.pieces.some((one) => { const z = sizeOf(one); return z && x >= one.x && x < one.x + z[0] && y >= one.y && y < one.y + z[1]; })) continue;
        const c = button('+', () => choose({ x, y }), 'build-cell'); c.setAttribute('aria-label', `Add at column ${x + 1}, row ${y + 1}`); if (desk) c.setAttribute('aria-pressed', aim?.x === x && aim.y === y); cells.push(at(c, m.box(x, y)));
      }
      drop = null; sheet.replaceChildren(...cells, ...draft.pieces.flatMap((one, i) => mark(one, i, m)));
      if (focus != null) sheet.querySelector(`[data-i="${picked >= 0 ? picked : focus}"]`)?.focus({ preventScroll: true });
    }
  }
  // ---- held by the Screens page ----
  let drop = null; // the mark where a dragged piece would go
  function state() {
    const one = draft.pieces[picked]; const p = one && CATALOGUE.get(one.p); const inIt = piecesOf(full);
    return {
      shape: draft.shape, count: inIt.length, here: new Set(inIt.map(({ p: id }) => id)), aim, note, waiting: waiting.map((w) => labelOf(w)), own: own(), others: others(),
      picked: p ? { id: one.p, i: picked, label: p.label, words: wordsOf(p), kind: KIND_NAMES[kindOfPiece(p)], size: one.s, sizes: Object.keys(p.sizes) } : null,
    };
  }
  /** The square under a point, for a piece of this size, or null outside the grid. dx, dy: how far from its middle the piece is held. */
  function squareAt(x, y, [w, h], dx = 0, dy = 0) {
    const m = measure(); if (!m || x < m.r.left || y < m.r.top || x > m.r.right || y > m.r.bottom) return null;
    return { m, x: Math.max(0, Math.min(m.cols - w, Math.round((x - dx - m.r.left) / m.w - w / 2))), y: Math.max(0, Math.min(m.rows - h, Math.round((y - dy - m.r.top) / m.h - h / 2))) };
  }
  /** Where a new piece held at a point would go: in size `first`, or else the largest of its sizes that is free there. Without s it fits in none. */
  function landing(id, x, y, first) {
    const { sizes } = CATALOGUE.get(id); let last = null;
    for (const s of [first, ...ORDER.filter((k) => k !== first)].filter((k) => sizes[k])) { const to = squareAt(x, y, sizes[s]); if (!to) return null; last ??= { ...to, size: sizes[s] }; if (fits(draft.shape, draft.pieces, { p: id, s, x: to.x, y: to.y })) return { ...to, size: sizes[s], s }; }
    return last;
  }
  function ghost(to, ok) { if (!to) { drop?.remove(); drop = null; return false; } if (!drop?.isConnected) { drop = el('i', 'build-ghost'); sheet.append(drop); } at(drop, to.m.box(to.x, to.y, ...to.size)); drop.classList.toggle('bad', !ok); return Boolean(ok); }
  const toOf = (i, x, y, dx, dy) => { const one = draft.pieces[i]; const size = one && sizeOf(one); const to = size && squareAt(x, y, size, dx, dy); return to && { ...to, size, next: moved(draft.shape, draft.pieces, i, { x: to.x, y: to.y }) }; };
  const remote = {
    /** The view as it is now; the same one from another screen, or after Undo, comes in with take(). What is picked stays picked while it is there. */
    view: () => ({ ...structuredClone(full), name: draft.name }),
    take(view, shape) {
      const { id, rev, ...rest } = structuredClone(view); if (shape === draft.shape && rest.name === draft.name && JSON.stringify(rest) === JSON.stringify({ ...full, name: draft.name })) return;
      const was = draft.pieces[picked]; load(rest, shape); picked = was ? draft.pieces.findIndex((one) => one.p === was.p && one.x === was.x && one.y === was.y) : -1; if (picked < 0 && was) picked = draft.pieces.findIndex((one) => one.p === was.p); note = ''; redraw(); lay();
    },
    /** What is under a point: { i, id, size, dx, dy } for a piece, { cell } for a free square, or null. */
    at(x, y) {
      const m = measure(); if (!m) return null; const inside = (b) => x >= b.left && y >= b.top && x < b.left + b.width && y < b.top + b.height;
      for (const [i, one] of draft.pieces.entries()) { const size = sizeOf(one); const b = size && m.box(one.x, one.y, ...size); if (b && inside(b)) return { i, id: one.p, size: one.s, label: labelOf(one), dx: x - b.left - b.width / 2, dy: y - b.top - b.height / 2 }; }
      const cell = { x: Math.floor((x - m.r.left) / m.w), y: Math.floor((y - m.r.top) / m.h) }; return cell.x >= 0 && cell.y >= 0 && cell.x < m.cols && cell.y < m.rows ? { cell } : null;
    },
    pick(i) { picked = i; aim = null; note = ''; lay(); }, aim(cell) { choose(cell); }, leave() { picked = -1; aim = null; note = ''; lay(); },
    add: (id) => Boolean(addPieces([id], aim)), automatic, undo,
    size(s) { if (picked >= 0) put(picked, { s }, `No room for ${SIZE_NAMES[s].toLowerCase()}. Remove a piece first.`); },
    remove(i = picked) { if (draft.pieces[i]) remove(i); }, unwait(i) { if (waiting[i]) removeWaiting(waiting[i]); },
    /** A piece from the list or from another screen: hover shows where it would go. drop puts it there, and says whether it did. */
    hover(id, x, y, size) { const to = landing(id, x, y, size); return ghost(to, to?.s); },
    drop(id, x, y, size) {
      const to = landing(id, x, y, size); ghost(null); if (!to) return false; const { label } = CATALOGUE.get(id);
      if (piecesOf(full).length >= MOST) { say(`A view holds up to ${MOST} pieces.`); return false; } if (!to.s) { say(`${label} does not fit there.`); return false; }
      change([...draft.pieces, { p: id, s: to.s, x: to.x, y: to.y }], `${label} added`, draft.pieces.length); return true;
    },
    /** A piece of this view on its way to another place in it. */
    drag(i, x, y, dx, dy) { const to = toOf(i, x, y, dx, dy); return ghost(to, to?.next); },
    move(i, x, y, dx, dy) { const to = toOf(i, x, y, dx, dy); ghost(null); if (to) put(i, { x: to.x, y: to.y }); }, still: () => ghost(null), /** The piece the pointer is over. */ under(i) { for (const n of sheet?.querySelectorAll('.build-piece') ?? []) n.classList.toggle('under', Number(n.dataset.i) === i); },
    /** True while what is in this view can be reached: the grid is drawn. */
    get ready() { return Boolean(glass && measure()); }, relay: () => lay(), end: () => end(null),
  };
  function drawBar() {
    const one = draft.pieces[picked]; const keys = []; const keep = button('Save', () => (draft.id ? store() : askName(true)), 'build-go'); keep.disabled = !draft.pieces.length;
    if (one) {
      const { sizes } = CATALOGUE.get(one.p); const names = Object.keys(sizes);
      if (names.length > 1) keys.push(...names.map((s) => { const b = button(SIZE_NAMES[s], () => put(picked, { s }, `No room for ${SIZE_NAMES[s].toLowerCase()}. Remove a piece first.`)); b.setAttribute('aria-pressed', one.s === s); return b; }));
      keys.push(button('Remove', () => remove(picked), 'build-off')); if (!note && !alert) note = [`${labelOf(one)}: ${wordsOf(CATALOGUE.get(one.p))}`, names.length > 1 ? '' : 'One size'].filter(Boolean).join('. ');
      keys.push(button('Back', () => { picked = -1; note = ''; lay(); }), keep);
    } else {
      const back = button('Undo', undo); back.disabled = !past.length; const name = button('Name', () => askName(false));
      const wait = waiting.length ? [button(`No room: ${waiting.length}`, showWaiting, 'build-off')] : []; const auto = own() ? [button('Automatic', automatic)] : []; auto[0]?.setAttribute('aria-label', 'Back to the automatic arrangement for this screen shape');
      keys.push(button('Add', () => choose()), back, ...wait, ...auto, ...(draft.id ? [name] : []), button('Cancel', cancel), keep);
    }
    if (busy) keys.forEach((b) => { b.disabled = true; });
    const row = foot.lastChild; const spot = [...row.children].indexOf(document.activeElement); row.replaceChildren(...keys); if (spot >= 0) (keys[spot] ?? keys[0]).focus({ preventScroll: true });
  }

  /** Lays a whole view out on a shape. */
  function load(view, shape) {
    full = view; const { pieces, left, hand } = layoutOf(full, shape); waiting = left;
    const later = hand ? (shape === full.shape ? full.pieces : full.layouts[shape]).filter((one) => !sizeOf(one)) : []; // from a newer version: not shown, and kept where it is
    draft = { name: full.name, shape, pieces: [...pieces, ...later], editing: true };
  }
  function end(saved) {
    calm(); watch.disconnect(); glass.remove(); glass = foot = words = sheet = null; draft = full = null; waiting = []; picked = -1; past = []; resting.forEach((n) => { n.inert = false; }); resting = [];
    document.documentElement.toggleAttribute('data-building', false); shut(); onChange(saved);
  }
  return {
    get on() { return Boolean(glass); }, held: remote, get draft() { return draft; }, lay,
    alert(text) { if (text === alert) return; alert = text; say(); },
    /** view: a saved one with its id and rev, or a new one. shape: the grid of this screen. name: what it starts from. */
    start(view, shape, name = '') {
      if (glass) return;
      const { id, rev, ...rest } = structuredClone(view); load(rest, shape); Object.assign(draft, { id, rev }); const left = waiting;
      from = name; picked = -1; past = []; busy = false; held = false;
      note = desk ? '' : left.length ? `No room on this screen: ${namesOf(left)}. Other screen shapes show ${left.length > 1 ? 'them' : 'it'}.` : others() ? `Grid: ${SHAPE_NAMES[shape]}. Places and sizes are for this shape only. Adding and removing count on every shape.` : '';
      glass = el('div'); glass.id = 'build-glass'; glass.setAttribute('role', desk ? 'group' : 'dialog'); glass.setAttribute('aria-label', 'Edit a view'); sheet = el('div', 'build-sheet'); glass.append(sheet); aim = null;
      if (!desk) { foot = el('div', 'build-bar'); words = el('p'); words.setAttribute('role', 'status'); foot.append(words, el('div')); glass.append(foot); } else glass.onkeydown = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); } else if (e.key === 'Escape') remote.leave(); };
      resting = [...document.body.children].filter((n) => n.id !== 'screen-panel' && !n.inert && n.tagName !== 'SCRIPT'); resting.forEach((n) => { n.inert = true; });
      glass.onclick = (e) => { if ((e.target === glass || e.target === sheet) && (picked >= 0 || aim)) { picked = -1; aim = null; note = ''; lay(); } };
      document.body.append(glass); document.documentElement.toggleAttribute('data-building', true); onChange(null);
      watch = new ResizeObserver(lay); watch.observe(document.body); watch.observe(bar()); lay();
    },
  };
}

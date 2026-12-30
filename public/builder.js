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

const DRAG = 8; // pixels before a tap becomes a drag
const KINDS = [['feature', 'Features'], ['key', 'Buttons'], ['read', 'Readings'], ['list', 'Checklists']];
const button = (text, press, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = press; return b; };

/**
 * board() and bar() give the grid and the title bar as they are drawn now; redraw() draws the view again from draft.
 * ask(build), shut(): the panel. usedOn(): a Map from piece id to the screens that have it. taken(): the names in use.
 * instead(): the view the new one could replace on this screen, or null. save(view, instead) returns a promise.
 * onChange(saved) is called at the start, and at the end with what save gave, or with nothing after a cancel.
 */
export function createBuilder({ board, bar, redraw, ask, shut, usedOn, taken, instead, save, onChange }) {
  let glass = null; let draft = null; // the view as it is on this shape: { name, shape, pieces }
  let full = null; let waiting = []; // the whole view, with every shape; and what has no room here
  let from = ''; let picked = -1; let past = []; let note = ''; let alert = null; let busy = false; let sure = null; let askedAt = 0; let tab = 'feature';
  let held = false; let again = false; // a piece is under a finger, and what to do once it is let go
  let foot = null; let words = null; let sheet = null; let watch = null; let resting = [];
  const labelOf = (one) => CATALOGUE.get(one.p)?.label ?? '';
  const say = (text) => { if (text != null) note = text; if (!glass) return; set(words, alert ?? (note || 'Tap a piece to change it, drag to move it')); foot.dataset.level = alert ? 'alert' : ''; };
  const calm = () => { clearTimeout(sure); sure = null; };

  // ---- changes ----
  const step = () => ({ full, waiting, pieces: draft.pieces });
  function show(next, text, pick) { calm(); ({ full, waiting } = next); draft = { ...draft, pieces: next.pieces }; picked = pick; note = text; redraw(); lay(); }
  /** pieces: how it is on this shape now. view: the whole view, when that has changed too. */
  function change(pieces, text = '', pick = picked, view = full, rest = waiting) {
    past.push(step()); const now = fill(draft.shape, pieces, rest); const came = now.pieces.slice(pieces.length);
    show({ full: withLayout(view, draft.shape, now.pieces), waiting: now.left, pieces: now.pieces }, [text, came.length && `${namesOf(came)} ${came.length > 1 ? 'have' : 'has'} room now`].filter(Boolean).join('. '), pick);
  }
  function undo() { if (past.length) show(past.pop(), 'Undone', -1); }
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
    past.push(step()); const view = withLayout(full, draft.shape, null); const { pieces, left } = layoutOf(view, draft.shape);
    show({ full: view, waiting: left, pieces }, 'Arranged for you. Undo brings yours back', -1);
  }
  function put(i, to, why) {
    const one = draft.pieces[i]; const next = moved(draft.shape, draft.pieces, i, to);
    if (!next) { say(why ?? 'No room there. Remove a piece or make one smaller.'); lay(); return; }
    if (JSON.stringify(next) === JSON.stringify(draft.pieces)) { lay(); return; }
    change(next, to.s ? `${labelOf(one)}: ${SIZE_NAMES[to.s].toLowerCase()}` : '', i);
  }
  function addPiece(id, cell) {
    const { sizes, label } = CATALOGUE.get(id); const order = ['fixed', 'full', 'compact', 'medium', 'small'].filter((s) => sizes[s]);
    const at = (cell && order.map((s) => ({ p: id, s, ...cell })).find((one) => fits(draft.shape, draft.pieces, one))) ?? order.map((s) => place(draft.shape, draft.pieces, { p: id, s })).find(Boolean);
    if (piecesOf(full).length >= MOST) return say(`A view holds up to ${MOST} pieces.`);
    if (at) return change([...draft.pieces, at], `${label} added`, draft.pieces.length);
    const [w, h] = sizes[order.at(-1)]; say(`No room for ${label}. It needs ${w === 1 ? 'a free square' : `${w} by ${h} free squares together`}.`);
  }

  // ---- the list of pieces ----
  function choose(cell = null) {
    if (busy) return;
    const used = usedOn(); const here = new Set(draft.pieces.map((one) => one.p));
    ask((card) => {
      card.classList.add('edit-card', 'build-card'); const lists = el('div'); const tabs = el('div', 'build-tabs'); tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', 'Kind of piece');
      const draw = () => {
        for (const b of tabs.children) b.setAttribute('aria-pressed', b.dataset.kind === tab);
        const groups = new Map(); for (const p of CATALOGUE.values()) if (p.type === tab) groups.set(p.group, [...groups.get(p.group) ?? [], p]);
        lists.replaceChildren(...[...groups].flatMap(([group, pieces]) => {
          const box = el('div', 'edit-list'); box.append(...pieces.map((p) => {
            const b = button('', () => { shut(); addPiece(p.id, cell); }, 'edit-choice'); const on = used.get(p.id); const size = p.sizes.fixed ? `${p.sizes.fixed.join(' by ')} squares` : '';
            const where = here.has(p.id) ? 'Already in this view' : on ? `On screen ${on.join(', ')}` : ''; b.append(el('span', '', p.label)); if (where || size) b.append(el('small', '', [size, where].filter(Boolean).join('. '))); b.classList.toggle('used', Boolean(where)); return b;
          }));
          const name = group.includes(': ') ? group.split(': ')[1] : ''; return name ? [el('h3', '', name[0].toUpperCase() + name.slice(1)), box] : [box];
        }));
        card.scrollTop = 0;
      };
      tabs.append(...KINDS.map(([kind, title]) => { const b = button(title, () => { tab = kind; draw(); }); b.dataset.kind = kind; return b; }));
      card.append(el('h2', '', 'Add a piece'), tabs, lists); draw(); [...tabs.children].find((b) => b.dataset.kind === tab).focus();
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
    const size = sizeOf(one); if (!size) return []; const node = button('', null, 'build-piece'); node.dataset.i = i; node.setAttribute('aria-label', `${labelOf(one)}, column ${one.x + 1}, row ${one.y + 1}`); node.setAttribute('aria-pressed', i === picked);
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
    node.onclick = () => { if (busy || dragged) return; picked = picked === i ? -1 : i; note = ''; lay(); };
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
    drawBar(); say(); let strip = bar().getBoundingClientRect(); at(foot, { left: strip.left, width: strip.width });
    document.documentElement.style.setProperty('--bar', `${foot.offsetHeight}px`); strip = bar().getBoundingClientRect(); at(foot, { top: strip.top });
    const m = measure(); const right = board()?.dataset.shape === draft.shape;
    if (!m || !right) { sheet.replaceChildren(); if (m) say('The grid cannot be shown here'); } else {
      const cells = [];
      for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) {
        if (draft.pieces.some((one) => { const z = sizeOf(one); return z && x >= one.x && x < one.x + z[0] && y >= one.y && y < one.y + z[1]; })) continue;
        const c = button('+', () => choose({ x, y }), 'build-cell'); c.setAttribute('aria-label', `Add at column ${x + 1}, row ${y + 1}`); cells.push(at(c, m.box(x, y)));
      }
      sheet.replaceChildren(...cells, ...draft.pieces.flatMap((one, i) => mark(one, i, m)));
      if (focus != null) sheet.querySelector(`[data-i="${picked >= 0 ? picked : focus}"]`)?.focus({ preventScroll: true });
    }
  }
  function drawBar() {
    const one = draft.pieces[picked]; const keys = []; const keep = button('Save', () => (draft.id ? store() : askName(true)), 'build-go'); keep.disabled = !draft.pieces.length;
    if (one) {
      const { sizes } = CATALOGUE.get(one.p); const names = Object.keys(sizes);
      if (names.length > 1) keys.push(...names.map((s) => { const b = button(SIZE_NAMES[s], () => put(picked, { s }, `No room for ${SIZE_NAMES[s].toLowerCase()}. Remove a piece first.`)); b.setAttribute('aria-pressed', one.s === s); return b; }));
      keys.push(button('Remove', () => remove(picked), 'build-off')); if (!note && !alert) note = labelOf(one) + (names.length > 1 ? '' : ', one size');
      keys.push(button('Back', () => { picked = -1; note = ''; lay(); }), keep);
    } else {
      const back = button('Undo', undo); back.disabled = !past.length; const name = button('Name', () => askName(false));
      const wait = waiting.length ? [button(`No room: ${waiting.length}`, showWaiting, 'build-off')] : []; const auto = own() ? [button('Automatic', automatic)] : []; auto[0]?.setAttribute('aria-label', 'Back to the automatic arrangement for this screen shape');
      keys.push(button('Add', () => choose()), back, ...wait, ...auto, ...(draft.id ? [name] : []), button('Cancel', cancel), keep);
    }
    if (busy) keys.forEach((b) => { b.disabled = true; });
    const row = foot.lastChild; const spot = [...row.children].indexOf(document.activeElement); row.replaceChildren(...keys); if (spot >= 0) (keys[spot] ?? keys[0]).focus({ preventScroll: true });
  }

  function end(saved) {
    calm(); watch.disconnect(); glass.remove(); glass = foot = words = sheet = null; draft = full = null; waiting = []; picked = -1; past = []; resting.forEach((n) => { n.inert = false; }); resting = [];
    document.documentElement.toggleAttribute('data-building', false); shut(); onChange(saved);
  }
  return {
    get on() { return Boolean(glass); }, get draft() { return draft; }, lay,
    alert(text) { if (text === alert) return; alert = text; say(); },
    /** view: a saved one with its id and rev, or a new one. shape: the grid of this screen. name: what it starts from. */
    start(view, shape, name = '') {
      if (glass) return;
      const { id, rev, ...rest } = structuredClone(view); full = rest; const { pieces, left, hand } = layoutOf(full, shape); waiting = left;
      const later = hand ? (shape === full.shape ? full.pieces : full.layouts[shape]).filter((one) => !sizeOf(one)) : []; // from a newer version: not shown, and kept where it is
      draft = { id, rev, name: full.name, shape, pieces: [...pieces, ...later], editing: true };
      from = name; picked = -1; past = []; busy = false; held = false;
      note = left.length ? `No room on this screen: ${namesOf(left)}. Other screen shapes show ${left.length > 1 ? 'them' : 'it'}.` : others() ? `Grid: ${SHAPE_NAMES[shape]}. Places and sizes are for this shape only. Adding and removing count on every shape.` : '';
      glass = el('div'); glass.id = 'build-glass'; glass.setAttribute('role', 'dialog'); glass.setAttribute('aria-label', 'Edit a view'); sheet = el('div', 'build-sheet'); foot = el('div', 'build-bar'); words = el('p'); words.setAttribute('role', 'status'); foot.append(words, el('div')); glass.append(sheet, foot);
      resting = [...document.body.children].filter((n) => n.id !== 'screen-panel' && !n.inert && n.tagName !== 'SCRIPT'); resting.forEach((n) => { n.inert = true; });
      glass.onclick = (e) => { if ((e.target === glass || e.target === sheet) && picked >= 0) { picked = -1; note = ''; lay(); } };
      document.body.append(glass); document.documentElement.toggleAttribute('data-building', true); onChange(null);
      watch = new ResizeObserver(lay); watch.observe(document.body); watch.observe(bar()); lay();
    },
  };
}

// The middle of the Screens page: the situations, and all screens of the desk at once, live, where they stand. A view is dragged by the
// name under a screen, a piece by the piece itself, also from one screen to another. A second mode moves the screens themselves.
import { el, set, show, list } from './shared.js';
import { SITUATIONS, SCREENS } from './situations.js';
import { CATALOGUE } from './board.js';
import { settleOn, sizeOnDesk, shapeName, shapes, startDesk, addScreen, filled, onArrows, readyFor, READY } from './cockpits.js';
import { button, named, count, and, carry, tip, SHORT } from './screens-page-parts.js';
import { createFrame } from './screens-page-frame.js';
import { drags } from './screens-page-drag.js';

const CAPTION = 38; // the line under a screen
const SMALL = 190; // a screen narrower than this on the page cannot be worked with, so the screens then stand in rows
const ROOM = 5; // squares around the desk while its screens are moved

export function mountDesk(mid, page, more) {
  const { model } = page; const tiles = new Map(); let moving = null; let pushed = null; let scale = null; let dragging = false; let talking = null;

  // ---- the line on top ----
  const top = el('div', 'sp-top'); const situations = el('div', 'sp-situations'); situations.setAttribute('role', 'group'); named(situations, 'Situation');
  const places = Object.keys(SITUATIONS).map((s) => { const b = button('', () => page.go(s)); const now = el('i', '', 'now'); b.append(SHORT[s], now); b.title = SITUATIONS[s]; return { s, b, now }; }); situations.append(...places.map((p) => p.b));
  const title = el('h2', 'sp-title'); const tools = el('div', 'sp-tools');
  const openAll = button('Open my screens', () => more.openMine()); const arrange = button('Arrange the desk', () => turn('desk')); const moreKey = button('More', () => more.open());
  tools.append(openAll, arrange, moreKey); top.append(situations, title);
  function turn(mode) { if (pushed) settlePushed(); page.mode = mode; page.picked = null; page.solo = null; page.say(); page.draw(); (mode === 'desk' ? editKey : arrange).focus({ preventScroll: true }); }

  // ---- the stage ----
  const start = el('div', 'sp-start'); const startKeys = el('div', 'sp-numbers');
  startKeys.append(...SCREENS.map((n) => named(button(String(n), () => page.setDesk(startDesk(n), `Your desk has ${count(n, 'screen')}`)), count(n, 'screen'))));
  start.append(el('h2', '', 'How many screens do you have?'), el('p', '', 'Count the touch screens, monitors, tablets and phones that show Star Glass, not the monitor you play on. You can change it later.'), startKeys);
  const box = el('div', 'sp-box'); const stage = el('div', 'sp-stage'); box.append(stage); const notes = el('div', 'sp-notes'); const rows = el('ul', 'sp-rows'); const addRow = el('div', 'sp-tools');
  const add = button('Add a screen', () => { const next = addScreen(page.desk()); const n = next.find((d) => !page.on(d.screen))?.screen; page.setDesk(next, `Screen ${n} was added`); });
  addRow.append(add); const guide = el('div', 'sp-guide'); const guideText = el('p'); 
  // the one key that begins and ends whatever is being done here
  const editKey = button('', () => (page.mode === 'desk' ? turn('views') : page.solo?.view ? page.alone(null) : page.edit(!page.editing)), 'sp-edit'); guide.append(guideText, editKey); mid.append(top, guide, start, box, notes, rows, addRow, tools);
  const seen = globalThis.IntersectionObserver ? new IntersectionObserver((all) => { for (const e of all) if (e.isIntersecting) { const t = [...tiles.values()].find((x) => x.node === e.target); if (t) { t.near = true; if (!t.view.node.hidden) t.view.load(); } } }, { root: box, rootMargin: '120px' }) : null;

  /** One screen. n is 0 for a view that is open by itself. It is made once and never moved in the page: a frame that moves loads again. */
  function tile(n) {
    if (tiles.has(n)) return tiles.get(n);
    const node = el('div', 'sp-tile'); node.dataset.screen = n; node.setAttribute('role', 'group');
    const name = button('', () => press(n), 'sp-name'); const words = el('span'); if (n) name.append(el('b', '', String(n))); name.append(words);
    const note = el('small'); const open = named(button('Open', () => page.openWindow(n), 'sp-open'), `Open Screen ${n}`); const focus = button('', () => page.alone(page.solo ? null : { screen: n }), 'sp-open'); const cap = el('div', 'sp-cap'); cap.append(name, note, focus, ...(n ? [open] : []));
    const bez = el('div', 'sp-bez'); const blank = el('p', 'sp-blank');
    const view = createFrame({ title: `Screen ${n}`, feed: page.feed, said: (s) => said(n, s), changed: (v, w) => page.changed(n, v, w), undo: () => page.undo(), key: (e) => page.key(e) });
    bez.append(view.node, blank); node.append(cap, bez); const t = { n, node, name, words, note, focus, open, bez, blank, view, near: !seen }; tiles.set(n, t);
    const after = [...tiles.values()].filter((o) => o.n > n && o.node.isConnected).sort((a, b) => a.n - b.n)[0]; if (after) after.node.before(node); else stage.append(node); seen?.observe(node);
    listen(t); return t;
  }
  let soon = null;
  function said(n, s) { if (n === page.sel) page.held = page.editing ? s : null; else if (s.picked && page.editing && page.mode === 'views' && !page.hold.has(n)) { page.sel = n; page.held = s; } else return; clearTimeout(soon); soon = setTimeout(page.draw); }
  function press(n) { if (page.mode !== 'views') return; if (page.picked && n) page.drop(page.picked, n); else page.select(n); }

  // ---- the pointer ----
  const tileAt = (e) => { const node = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.sp-tile'); return node && stage.contains(node) ? tiles.get(Number(node.dataset.screen)) : null; };
  let over = null; const mark = (t) => { if (t === over) return; over?.node.classList.remove('over'); over = t ?? null; over?.node.classList.add('over'); };
  /** The screens that show their squares, so that a piece can be put on them. */
  function holding(...which) { const next = new Set(which.filter((n) => n !== null && page.keyOf(n) !== null)); if ([...next].join() === [...page.hold].join()) return; for (const n of page.hold) if (!next.has(n)) tiles.get(n)?.view.held?.still(); page.hold = next; drawTiles(); }
  function listen(t) {
    const { n, node, name, view } = t; const { cover } = view;
    cover.onclick = (e) => {
      if (page.mode !== 'views' || page.busy) return; if (page.picked && n) return page.drop(page.picked, n);
      if (page.keyOf(n) === null) return page.select(n); const was = page.sel === n; page.select(n); if (!page.editing || !view.ready || !view.held.ready) return;
      const hit = view.held.at(...view.point(e)); if (!hit) { view.held.leave(); return; }
      if (hit.cell) { view.held.aim(hit.cell); if (page.held?.aim) { page.say(`Pick what goes in column ${hit.cell.x + 1}, row ${hit.cell.y + 1}.`); if (narrow()) page.tab('add'); } } else if (was && page.held?.picked?.i === hit.i) view.held.leave(); else { page.say(); view.held.pick(hit.i); }
    };
    cover.ondblclick = () => { if (page.mode === 'views' && !page.busy && !page.editing && !page.picked && page.keyOf(n) !== null) page.edit(true); };
    cover.onpointermove = (e) => {
      if (e.pointerType === 'touch' || dragging) return; if (page.mode !== 'views' || !page.editing || !view.ready || !view.held.ready) return tip.hide();
      const hit = view.held.at(...view.point(e)); view.held.under(hit?.i ?? -1); if (hit?.id) tip.show(CATALOGUE.get(hit.id), e); else tip.hide();
    };
    cover.onpointerleave = () => { tip.hide(); if (view.ready) view.held.under(-1); };
    // a piece
    let hit = null; let to; let whole = false; // whole: the screen is not being changed, so its view goes along
    drags(cover, {
      scrolls: () => box,
      start(e) { if (page.mode !== 'views' || page.picked || page.busy || page.keyOf(n) === null) return false; tip.hide(); whole = !page.editing; if (whole) return n > 0 && lift({ screen: n }); if (!view.ready || !view.held.ready) return false; hit = view.held.at(...view.point(e)); if (!hit || hit.cell) return false; page.select(n); dragging = true; view.held.pick(hit.i); carry.show(hit.label); return true; },
      move(e) {
        if (whole) return onto(e); carry.at(e); const now = tileAt(e); if (now !== to) { if (to && to !== t) to.view.held?.still(); if (to === t) view.held.still(); to = now; mark(to === t ? null : to); holding(n, to ? to.n : null); carry.show(to ? hit.label : `Remove ${hit.label}`); carry.bad(!to); }
        if (to === t) view.held.drag(hit.i, ...view.point(e), hit.dx, hit.dy); else if (to?.view.ready && to.view.held.ready) to.view.held.hover(hit.id, ...to.view.point(e), hit.size);
      },
      end(e) { if (whole) return land(e, { screen: n }); const at = to; stop(); if (at === t) view.held.move(hit.i, ...view.point(e), hit.dx, hit.dy); else if (at) send(n, at.n, hit, at.view.point(e)); else { view.held.remove(hit.i); page.say(`${hit.label} was taken off ${screenName(n)}. Undo brings it back.`); } holding(); }, cancel() { if (whole) return letGo(); stop(); holding(); },
    });
    const stop = () => { carry.bad(false); view.held?.still(); to?.view.held?.still(); to = undefined; dragging = false; carry.hide(); mark(null); };
    // the view, by its name; or the whole screen, while the desk is arranged
    drags(name, { scrolls: () => box, start: () => n > 0 && page.mode === 'views' && !page.busy && lift({ screen: n }), move: onto, end: (e) => land(e, { screen: n }), cancel: letGo });
    let from = null;
    drags(node, {
      touch: 'now', start(e) { if (page.mode !== 'desk') return false; if (pushed) settlePushed(); dragging = true; const { x, y } = page.on(n); from = { x, y, nx: x, ny: y, px: e.clientX, py: e.clientY }; node.classList.add('held'); return true; },
      move(e) { const { k } = scale; from.nx = Math.round(from.x + (e.clientX - from.px) / k); from.ny = Math.round(from.y + (e.clientY - from.py) / k); node.style.left = `${(from.nx - scale.x) * k}px`; node.style.top = `${(from.ny - scale.y) * k}px`; },
      end() { dragging = false; node.classList.remove('held'); page.setDesk(settleOn(page.desk(), { ...page.on(n), x: from.nx, y: from.ny }), `Screen ${n} was moved`); }, cancel() { dragging = false; node.classList.remove('held'); place(); },
    });
    name.onkeydown = (e) => { const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (page.mode !== 'desk' || !by) return; e.preventDefault(); nudge(n, by.map((v) => v * (e.shiftKey ? 10 : 2))); };
  }
  function lift(what) { dragging = true; page.host.toggleAttribute('data-lifting', true); page.picked = null; carry.show(page.nameOf(what.screen ? page.keyOf(what.screen) : what.view)); return true; }
  function onto(e) { carry.at(e); const t = tileAt(e); mark(t?.n ? t : null); }
  function letGo() { dragging = false; page.host.toggleAttribute('data-lifting', false); carry.hide(); mark(null); page.draw(); }
  function land(e, what) { const t = tileAt(e); letGo(); if (t?.n) page.drop(what, t.n); }

  /** Takes a piece from one screen to another, as one change. spot: where, or null for the first free place. */
  function send(a, b, piece, spot = null) {
    const [from, to] = [tiles.get(a), tiles.get(b)]; const { label } = CATALOGUE.get(piece.id); if (page.keyOf(b) === null) return page.say(`Screen ${b} has no view of its own here. Put one on it first.`);
    if (page.keyOf(a) === page.keyOf(b)) return page.say('Both screens show the same view, so the piece is on both already.');
    holding(a, b); if (!to.view.ready || !to.view.held.ready) { holding(); return page.say(`Screen ${b} is still opening. Try again in a moment.`); }
    let ok = false; let there = false;
    model.group(`${label} went from ${screenName(a)} to ${screenName(b)}`, () => { ok = Boolean(spot && to.view.held.drop(piece.id, ...spot, piece.size)); there = ok; if (!ok) { to.view.held.aim(null); ok = to.view.held.add(piece.id); } if (ok) from.view.held.remove(piece.i); });
    page.hold = new Set(); if (ok) { page.sel = b; page.held = null; page.say(`${model.lastText}.${spot && !there ? ' That spot was taken, so it is in the first free one.' : ''}`); } else page.say(`${label} has no room on ${screenName(b)}. Make something smaller or take it off.`); page.draw();
  }
  const screenName = (n) => (n ? `Screen ${n}` : page.nameOf(page.keyOf(0)));

  // ---- moving the screens themselves ----
  /** Arrow keys move a screen by a step, or past the one that is in the way. One change once the keys rest. */
  function nudge(n, [dx, dy]) {
    if (pushed && pushed.n !== n) settlePushed(); pushed ??= { n }; clearTimeout(pushed.timer);
    const now = moving ?? page.desk(); const one = now.find((d) => d.screen === n); let next = settleOn(now, { ...one, x: one.x + dx, y: one.y + dy });
    if (JSON.stringify(next) === JSON.stringify(now)) { // held by its neighbour: jump over it
      const other = now.filter((d) => d.screen !== n); const [w, h] = sizeOnDesk(one.shape); let to = { ...one };
      for (let i = 0; i < 20; i++) { to = { ...to, x: to.x + dx, y: to.y + dy }; if (other.every((o) => { const [ow, oh] = sizeOnDesk(o.shape); return to.x >= o.x + ow + 1 || o.x >= to.x + w + 1 || to.y >= o.y + oh + 1 || o.y >= to.y + h + 1; })) { next = settleOn(now, to); break; } }
    }
    moving = next; place(); pushed.timer = setTimeout(settlePushed, 700);
  }
  function settlePushed() { const p = pushed; if (!p) return; clearTimeout(p.timer); pushed = null; const next = moving; moving = null; if (next) page.setDesk(next, `Screen ${p.n} was moved`); }
  /** Another number for a screen. If another one has it, the two change numbers. */
  function renumber(n, to) {
    const next = page.desk().map((d) => ({ ...d, screen: d.screen === n ? to : d.screen === to ? n : d.screen })).sort((a, b) => a.screen - b.screen);
    page.setDesk(next, page.on(to) ? `Screens ${n} and ${to} changed numbers` : `Screen ${n} is Screen ${to} now`);
  }

  // ---- where everything stands ----
  const narrow = () => matchMedia('(max-width:1099px)').matches;
  const put = (t, x, y, w) => { t.node.style.left = `${x}px`; t.node.style.top = `${y}px`; t.node.style.width = `${w}px`; const h = t.view.fit(w); t.bez.style.height = `${h}px`; return h; };
  function place() {
    if (!model.base || mid.hidden || dragging && page.mode === 'desk') return; const wide = box.clientWidth - 6; const high = box.clientHeight - 6; if (wide < 50) return;
    if (page.solo) { const t = tile(page.solo.screen ?? 0); const [w, h] = page.sizeOf(t.n); const by = Math.min(wide / w, Math.max(200, high - CAPTION) / h); const y = put(t, Math.max(0, (wide - w * by) / 2) + 3, 3, w * by); stage.style.height = `${y + CAPTION + 6}px`; return; }
    const all = moving ?? page.desk(); if (!all.length) return; const boxes = all.map((d) => { const [w, h] = sizeOnDesk(d.shape); const [a, b] = page.sizeOf(d.screen); const real = page.mode === 'desk' ? w : Math.min(w, h * a / b); return { d, t: tile(d.screen), w: real, h: page.mode === 'desk' ? h : real * b / a }; });
    if (page.mode === 'desk') {
      const right = Math.max(...boxes.map((b) => b.d.x + b.w)) + ROOM; const low = Math.max(...boxes.map((b) => b.d.y + b.h)) + ROOM; const k = Math.min(wide / (right + ROOM), high / (low + ROOM), 26);
      scale = { k, x: -ROOM - (wide / k - right - ROOM) / 2, y: -ROOM }; for (const { d, t, w, h } of boxes) { Object.assign(t.node.style, { left: `${(d.x - scale.x) * k}px`, top: `${(d.y - scale.y) * k}px`, width: `${w * k}px` }); t.bez.style.height = `${h * k}px`; } stage.style.height = `${(low + ROOM) * k}px`; return;
    }
    // Each screen has a line of words under it, so what stands lower on the desk comes down by the lines above it.
    const lines = new Map(); const above = (b) => { if (!lines.has(b)) lines.set(b, Math.max(0, ...boxes.filter((o) => o !== b && o.d.y + o.h <= b.d.y).map((o) => above(o) + 1))); return lines.get(b); }; boxes.forEach(above);
    const right = Math.max(...boxes.map((b) => b.d.x + b.w)); const low = Math.max(...boxes.map((b) => b.d.y + b.h)); const most = Math.max(...lines.values()) + 1; const thin = Math.min(...boxes.map((b) => b.w));
    let k = Math.min((wide - 4) / right, Math.max(120, high - most * CAPTION) / low); const least = Math.min((wide - 4) / right, SMALL / thin); if (k < least) k = least;
    if (narrow()) k = Math.max(least, Math.min((wide - 4) / right, innerHeight * .6 / Math.max(...boxes.map((b) => b.h)))); // the page scrolls there, and nothing jumps when a piece is picked
    if (k * thin >= Math.min(SMALL, wide) - 1 && !(narrow() && wide < 700)) {
      let end = 0; for (const b of boxes) { const y = 3 + b.d.y * k + lines.get(b) * CAPTION; const h = put(b.t, Math.max(0, (wide - right * k) / 2) + 3 + b.d.x * k, y, b.w * k); end = Math.max(end, y + h + CAPTION); } stage.style.height = `${end}px`; return;
    }
    const cols = Math.max(1, Math.floor((wide + 20) / 300)); const each = (wide - (cols - 1) * 20) / cols; let y = 3;
    for (let i = 0; i < boxes.length; i += cols) { let tall = 0; boxes.slice(i, i + cols).forEach((b, c) => { const [w, h] = page.sizeOf(b.d.screen); const width = Math.min(each, Math.max(260, high * .85) * w / h); tall = Math.max(tall, put(b.t, 3 + c * (each + 20), y, width)); }); y += tall + CAPTION + 8; } stage.style.height = `${y}px`;
  }
  new ResizeObserver(() => place()).observe(box);

  // ---- drawing ----
  function drawTiles() {
    const all = page.desk(); const real = new Set(all.map((d) => d.screen)); const arranging = page.mode === 'desk'; const extra = onArrows(model.screens(page.at), all, page.situation);
    for (const n of [...tiles.keys()]) if (n ? !real.has(n) : !page.solo?.view) { const t = tiles.get(n); seen?.unobserve(t.node); t.view.remove(); t.node.remove(); tiles.delete(n); page.hold.delete(n); }
    for (const n of [...(page.solo?.view ? [0] : []), ...real]) {
      const t = tile(n); const key = page.keyOf(n); const lit = !arranging && page.sel === n; const open = !arranging && page.editing && key !== null; const name = page.nameOf(key); const shape = page.shapeOf(n); const alone = page.solo ? (page.solo.screen ?? 0) !== n : false; show(t.node, !alone);
      const where = n ? page.where(n) : ''; const useless = !arranging && page.useless(key); const what = page.whatOf(n, open || page.hold.has(n));
      set(t.words, arranging ? shapeName(n ? page.on(n).shape : null) : name); set(t.note, arranging ? '' : useless ? 'Shows nothing on foot' : open || lit ? '' : n ? `${shapeName(shape)}${where ? ', open' : ''}` : 'Not on a screen'); t.note.title = [where, extra[n]?.length ? `On its arrows: ${extra[n].map(page.nameOf).join(', ')}` : ''].filter(Boolean).join('\n');
      t.node.classList.toggle('on', lit); t.node.classList.toggle('edits', open); t.node.classList.toggle('keep', !what); show(t.open, n && !arranging); show(t.focus, !arranging && (page.solo || all.length > 1)); set(t.focus, page.solo ? 'All screens' : 'Focus'); named(t.focus, page.solo ? 'Back to all screens' : `Focus on Screen ${n}`); t.focus.classList.toggle('back', Boolean(page.solo)); if (arranging) t.name.removeAttribute('aria-pressed'); else t.name.setAttribute('aria-pressed', lit);
      named(t.name, arranging ? `Screen ${n}, ${shapeName(page.on(n).shape)}. The arrow keys move it` : [n ? `Screen ${n}: ${name}` : name, shapeName(shape), where, useless && 'Shows nothing on foot'].filter(Boolean).join('. ')); t.view.rename(n ? `Screen ${n}, ${name}` : name);
      show(t.view.node, what && !arranging); show(t.blank, !what || arranging); set(t.blank, arranging ? String(n) : what ? '' : 'Keeps the view it has');
      if (what) { t.view.show(what); if (t.near && !arranging && !alone) t.view.load(); } t.view.lit(open || page.hold.has(n));
    }
    // all screens are open at once, and the picked one says what is going on in it
    if (!page.editing) talking = null; else if (talking !== page.sel || !page.held) { if (talking !== page.sel) for (const t of tiles.values()) if (t.n !== page.sel) t.view.tell(false); talking = page.sel; tiles.get(page.sel)?.view.tell(true); }
  }
  function draw() {
    const all = page.desk(); const arranging = page.mode === 'desk'; const some = all.length > 0 || page.solo?.view; show(start, !some && !arranging); show(box, some); show(situations, all.length && !arranging && !page.solo?.view); show(title, arranging || page.solo?.view || !some); set(title, arranging ? 'Your desk' : page.solo?.view ? page.nameOf(page.solo.view) : 'Your screens');
    show(guide, all.length || page.solo || arranging); show(editKey, arranging || page.solo?.view || page.canEdit()); set(editKey, arranging ? 'Done' : page.editing ? 'Done editing' : 'Edit screens'); editKey.classList.toggle('ui-main', arranging || !page.editing); editKey.disabled = page.busy;
    set(guideText, arranging ? 'Drag each screen to where it stands on your desk, or move it with the arrow keys.' : page.editing ? `Drag a piece to move it, also to another screen. Drag it off a screen to remove it. ${narrow() ? 'Press Add for more pieces.' : 'Drag new pieces in from the right.'}` : narrow() ? 'Press Views and pick one, then press the screen it goes on.' : 'Drag a view from the left onto a screen below. Or click a view, then click a screen.');
    for (const { s, b, now } of places) { b.setAttribute('aria-pressed', s === page.situation); show(now, s === page.state.situation); }
    show(openAll, more.mine?.length && !arranging && !page.solo); show(arrange, !arranging && !page.solo && all.length); show(moreKey, !arranging);
    drawTiles(); drawNotes(all, arranging); show(rows, arranging); show(addRow, arranging); add.disabled = all.length >= SCREENS.length; if (arranging) drawRows(all); if (!dragging) place();
  }
  /** What the cockpit has and the desk has not, and the other way round. */
  function drawNotes(all, arranging) {
    const screens = model.screens(page.at); const real = all.map((d) => d.screen); const quiet = arranging || page.solo || !all.length;
    const missing = quiet ? [] : SCREENS.filter((n) => !real.includes(n) && n <= filled(screens)); const empty = quiet ? [] : real.filter((n) => !Object.values(screens[n].views).some(Boolean)); const better = readyFor(all.length);
    list(notes, JSON.stringify([page.at, missing.map((n) => [n, page.nameOf(page.keyOf(n))]), empty, page.picked]), () => {
      const out = [];
      if (missing.length) {
        const p = el('div', 'sp-missing'); p.append(el('span', '', `This cockpit fills ${count(missing.length, 'more screen')}. What they show comes first on the arrows:`), ...missing.map((n) => { const b = button(`${n} ${page.nameOf(page.keyOf(n))}`, () => (page.picked?.screen === n ? page.pick(null) : page.pick({ screen: n })), 'sp-chip'); b.setAttribute('aria-pressed', page.picked?.screen === n); named(b, `Screen ${n}, not on your desk: ${page.nameOf(page.keyOf(n))}. Pick it, then the screen to swap it with`); drags(b, { start: () => lift({ screen: n }), move: onto, end: (e) => land(e, { screen: n }), cancel: letGo }); return b; })); out.push(p);
      }
      if (empty.length) { const p = el('div', 'sp-missing'); p.append(el('span', '', `${and(empty.map((n) => `Screen ${n}`))} ${empty.length > 1 ? 'have' : 'has'} nothing set in this cockpit yet. Drag a view there, or`), button(`make a cockpit from ${READY[better].name}`, () => more.askNew(better), 'sp-link')); out.push(p); }
      return out;
    });
  }
  function drawRows(all) {
    const focus = rows.contains(document.activeElement) ? document.activeElement.dataset.f : null;
    list(rows, JSON.stringify([all, shapes()]), () => all.map((d) => {
      const n = d.screen; const li = el('li'); const field = (label, options, value, on, f) => { const s = el('select', 'ui-field'); s.append(...options); s.value = value; s.onchange = () => on(s.value); s.dataset.f = `${f}${n}`; named(s, `${label} of Screen ${n}`); return s; };
      const gone = named(button('Remove', () => page.setDesk(page.desk().filter((o) => o.screen !== n), `Screen ${n} is off your desk`), 'sp-link'), `Remove Screen ${n} from the desk`); gone.dataset.f = `r${n}`;
      li.append(field('Number', SCREENS.map((o) => new Option(`Screen ${o}`, o)), n, (v) => renumber(n, Number(v)), 'n'), field('Shape', [new Option(shapeName(null), ''), ...shapes().map((s) => new Option(shapeName(s), s))], d.shape ?? '', (v) => page.setDesk(settleOn(page.desk(), { ...d, shape: v || null }), `Screen ${n}: ${shapeName(v || null)}`), 's'), gone); return li;
    }));
    if (focus && !rows.contains(document.activeElement)) rows.querySelector(`[data-f=${focus}]`)?.focus({ preventScroll: true });
  }
  return { draw, place, send, lift, onto, land, letGo, tileAt, holding, mark, held: (n = page.sel) => tiles.get(n)?.view.held ?? null, tile: (n) => tiles.get(n), focus: (n) => tiles.get(n)?.name.focus({ preventScroll: true }), set dragging(on) { dragging = on; } };
}

// The "Artwork" page: people's own backgrounds and frames, one row for each maker. Recordings are on "Alerts and voice".
// The checks here only give a fast answer; the server decides (src/uploads.js).
import { el, post, request, set, show } from './shared.js';
import { THEMES } from './themes.js';
import { KINDS, PICTURE_MAX, WRONG_TYPE, pictureType, sizeProblem, tooBig, frameLayout, artFor } from './art.js';

const SHAPES = [['16:9', 1280, 720], ['4:3', 1024, 768], ['1024 x 600', 1024, 600], ['Upright', 720, 1280]];
const UPRIGHT = [['9:16', 720, 1280], ['3:4', 768, 1024], ['600 x 1024', 600, 1024], ['10:16', 800, 1280]];
const MARGIN = '#fbb315'; const STRETCH = '#338ced';
const TOAST_MS = 10_000;
const FIX_SIZE = 'Resize or crop it to that size, or start from the template.';

const button = (text, onclick, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = onclick; return b; };
const px = (n) => `${n} px`;

/** What a row shows: { own, shown, note }. own is this row's own picture; shown is what the screens use, which may come from another row. */
export function inUse(list, maker, kind) {
  const { background, frame } = artFor(list, maker, kind === 'background-upright');
  const shown = kind === 'frame' ? frame : background;
  const own = shown?.maker === maker && (shown.kind === kind || (kind === 'background' && shown.kind === 'legacy')) ? shown : null;
  const note = !shown || own ? '' : shown.maker === maker ? 'Uses the wide picture' : 'Uses the one for all makers';
  return { own, shown, note };
}

/** The other background, when a picture has exactly its size: then that is what it must be for. */
export const otherWay = (kind, width, height) => {
  const other = { background: 'background-upright', 'background-upright': 'background' }[kind];
  return other && KINDS[other].width === width && KINDS[other].height === height ? other : null;
};

/** [name, value] pairs to read before choosing a file. */
function facts(kind) {
  const { width, height, safe: [top, side, bottom], strip } = KINDS[kind];
  const first = [['Size', `Exactly ${width} x ${height}`], ['File', `PNG, JPG or WebP, up to ${PICTURE_MAX / 1024 / 1024} MB`]];
  if (strip) return [...first, ['Artwork', `Within ${px(top)} of the top, ${px(side)} of the sides and ${px(bottom)} of the bottom. The screen covers the rest.`], ['Rows to keep plain', `${strip.join(' to ')}, because that strip stretches`]];
  return [...first, ['Safe margins', `Keep important detail ${px(side)} from the left and right, and ${px(top)} from the top and bottom`]];
}

export async function send(path, query, file) {
  const res = await request(`${path}?${new URLSearchParams(query)}`, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: file });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

// ---- drawing: canvas only, because the page's security rules do not allow pictures from memory in an <img> ----
/** Dashed lines with a dark edge, so that they show on any picture. */
function dashed(g, x, y, w, h, width) {
  g.lineWidth = width * 2; g.setLineDash([]); g.strokeStyle = '#000a'; g.strokeRect(x, y, w, h);
  g.lineWidth = width; g.setLineDash([width * 6, width * 4]); g.strokeStyle = MARGIN; g.strokeRect(x, y, w, h); g.setLineDash([]);
}

/** Draws a picture as a screen of this shape would show it, with its margins over it. */
function preview(canvas, kind, bitmap, w, h) {
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.fillStyle = '#0b0c0e'; g.fillRect(0, 0, w, h);
  const { width, height, safe: [top, side, bottom], strip } = KINDS[kind];
  if (kind === 'frame') {
    const f = frameLayout(w, h); const middle = h - f.top - f.bottom;
    g.drawImage(bitmap, 0, 0, width, strip[0], 0, 0, w, f.top);
    g.drawImage(bitmap, 0, strip[1], width, height - strip[1], 0, h - f.bottom, w, f.bottom);
    g.drawImage(bitmap, 0, strip[0], width, strip[1] - strip[0], 0, f.top, w, middle);
    const c = f.clear; const glass = [c.side, c.top, w - 2 * c.side, h - c.top - c.bottom];
    g.fillStyle = '#0a0c10'; g.fillRect(...glass); // the screen covers this part
    g.fillStyle = `${STRETCH}66`; g.fillRect(0, f.top, c.side, middle); g.fillRect(w - c.side, f.top, c.side, middle);
    dashed(g, ...glass, w / 400);
  } else {
    const k = Math.max(w / width, h / height); const x = (w - width * k) / 2; const y = (h - height * k) / 2;
    g.drawImage(bitmap, x, y, width * k, height * k);
    dashed(g, x + side * k, y + top * k, (width - 2 * side) * k, (height - top - bottom) * k, w / 400);
  }
}

/** True when the strip that stretches is not the same all the way down, which would show as smears. */
function stripVaries(bitmap) {
  const { width, safe: [, side], strip: [from, to] } = KINDS.frame;
  const canvas = el('canvas'); canvas.width = side * 2; canvas.height = to - from;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, from, side, to - from, 0, 0, side, to - from);
  g.drawImage(bitmap, width - side, from, side, to - from, side, 0, side, to - from);
  const { data } = g.getImageData(0, 0, canvas.width, canvas.height); const row = canvas.width * 4;
  let changed = 0;
  for (let i = row; i < data.length; i++) if (Math.abs(data[i] - data[i % row]) > 24) changed++;
  return changed > data.length / 200;
}

/** A blank picture of the right size with everything marked, to draw over in any paint program. */
export function drawTemplate(kind) {
  const { name, width, height, safe: [top, side, bottom], strip } = KINDS[kind];
  const canvas = el('canvas'); canvas.width = width; canvas.height = height;
  const g = canvas.getContext('2d');
  const font = (px, weight = 400) => { g.font = `${weight} ${px}px Bahnschrift, "Segoe UI", sans-serif`; };
  const inner = [side, top, width - 2 * side, height - top - bottom];
  g.fillStyle = '#3a3222'; g.fillRect(0, 0, width, height);
  g.fillStyle = '#191a18'; g.fillRect(...inner);
  dashed(g, ...inner, 6);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (strip) {
    g.fillStyle = STRETCH; g.fillRect(0, strip[0], width, strip[1] - strip[0]);
    g.fillStyle = '#fff'; font(24, 600); g.fillText(`Rows ${strip[0]} to ${strip[1]}: this strip stretches. Keep the sides plain and straight here.`, width / 2, (strip[0] + strip[1]) / 2 + 1);
  }
  const lines = strip
    ? [`Star Glass: ${name}, ${width} x ${height}`, 'Draw only in the lighter border', 'The screen covers the middle', 'Use original art, not game artwork']
    : [`Star Glass: ${name}, ${width} x ${height}`, 'Keep important detail inside the dashed line', 'The border may be cut off on some screens', 'Use original art, not game artwork'];
  lines.forEach((t, i) => { g.fillStyle = i ? '#a3a196' : '#ece8dc'; font(i ? 52 : 64, i ? 400 : 600); g.fillText(t, width / 2, height * 0.28 + i * 84, inner[2] - 80); });
  g.fillStyle = '#ece8dc'; font(48, 600);
  g.fillText(`Top ${top} px`, width / 2, top / 2); g.fillText(`Bottom ${bottom} px`, width / 2, height - bottom / 2);
  for (const [x, turn] of [[side / 2, -1], [width - side / 2, 1]]) {
    g.save(); g.translate(x, height * 0.3); g.rotate(turn * Math.PI / 2); g.fillText(`Side ${side} px`, 0, 0); g.restore();
  }
  return canvas;
}
async function saveTemplate(kind) {
  const { width, height } = KINDS[kind];
  const blob = await new Promise((done) => drawTemplate(kind).toBlob(done, 'image/png'));
  const link = el('a'); link.href = URL.createObjectURL(blob); link.download = `star-glass-${kind}-${width}x${height}.png`; link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

// ---- the page ----
/** Builds the page inside an empty element. Call refresh() when the server says the files changed. */
export function mountUploads(host) {
  let saved = { pictures: [] };
  let tab = 'background'; // background or frame
  let shape = 'background'; // which of the two backgrounds
  let open = null; // the row being given a file: a maker or 'all'
  let chosen = null; // { file, bitmap } once a file has passed the checks
  let turn = 0; // goes up with every choice, so a slow check of an earlier file is ignored
  let busy = false;

  const kind = () => (tab === 'background' ? shape : tab);
  const nameOf = (id) => (id === 'all' ? 'All makers' : THEMES[id].name);

  // ---- the parts that stay ----
  const picker = (label, choices, picked) => {
    const box = el('div', 'ui-pick'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', label);
    const mark = (id) => box.childNodes.forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === id));
    box.append(...choices.map(([id, text]) => { const b = button(text, () => { mark(id); close(); picked(id); draw(); }); b.dataset.id = id; return b; }));
    mark(choices[0][0]); return { box, mark };
  };
  const tabs = picker('What to change', [['background', 'Backgrounds'], ['frame', 'Frames']], (id) => { tab = id; });
  const shapes = picker('Screen shape', [['background', 'Wide screens'], ['background-upright', 'Upright screens']], (id) => { shape = id; });
  const tools = el('div', 'ui-tools art-tools'); tools.append(tabs.box, shapes.box);
  const head = el('div', 'ui-head'); head.append(el('h1', '', 'Artwork'), el('p', '', 'Use original art, not artwork from the game. Your pictures are saved only on this PC.'));
  const problem = el('p', 'art-bad'); problem.setAttribute('role', 'alert'); problem.hidden = true;
  const about = el('p', '', 'You can also drop a picture on a row.'); const title = el('h2');
  const top = el('header'); top.append(title, about);
  const rows = el('ul', 'ui-rows art-rows');
  const panel = el('section', 'ui-panel'); panel.append(top, rows);
  const toast = el('div'); toast.setAttribute('role', 'status');
  host.classList.add('ui-page');
  host.append(head, tools, problem, panel, toast);

  // ---- the upload step, which opens inside a row ----
  const needs = el('dl', 'art-needs');
  const template = button('Download template', () => saveTemplate(kind()).catch((err) => say(err.message, true)));
  const file = el('input'); file.type = 'file'; file.id = 'art-file'; file.accept = 'image/png,image/jpeg,image/webp';
  const drop = el('label', 'art-drop'); drop.append(el('b', '', 'Choose a picture, or drop one here'), file);
  const msg = el('p', 'art-msg'); msg.setAttribute('role', 'status');
  const shots = el('div', 'art-shots');
  const save = button('Save', () => keep(), 'ui-main'); const cancel = button('Cancel', () => { const id = open; close(); draw(); focusRow(id); }, 'ui-quiet');
  const before = el('div', 'art-before'); before.append(needs, template);
  const actions = el('div', 'art-actions'); actions.append(save, cancel);
  const step = el('div', 'art-step'); step.setAttribute('role', 'group'); step.append(before, drop, msg, shots, actions);

  function say(text, bad = false) { set(msg, text); show(msg, text); msg.classList.toggle('art-bad', bad); }
  function buttons() { show(save, chosen); show(shots, chosen); save.disabled = cancel.disabled = busy; }
  function forget() { turn++; chosen?.bitmap.close(); chosen = null; buttons(); }
  function close() { forget(); file.value = ''; say(''); open = null; }

  function describe() { needs.replaceChildren(...facts(kind()).map(([name, value]) => { const d = el('div'); d.append(el('dt', '', name), el('dd', '', value)); return d; })); }
  function start(id, dropped = null) {
    if (busy) return;
    close(); open = id;
    describe();
    step.setAttribute('aria-label', `Upload for ${nameOf(id)}`);
    draw();
    if (dropped) check(dropped); else file.focus();
    step.scrollIntoView({ block: 'nearest' });
  }

  async function check(picked) {
    forget();
    const mine = turn; let got = null; let wrong = '';
    say('Checking the file...');
    if (picked.size > PICTURE_MAX) wrong = `${tooBig(picked.size, PICTURE_MAX)} Save it as JPG or WebP to make it smaller.`;
    else try {
      if (!pictureType(new Uint8Array(await picked.slice(0, 16).arrayBuffer()))) wrong = WRONG_TYPE;
      else {
        const bitmap = await createImageBitmap(picked); got = { bitmap };
        if (mine === turn && !otherWay(kind(), bitmap.width, bitmap.height)) wrong = sizeProblem(kind(), bitmap.width, bitmap.height);
        if (wrong) wrong += ` ${FIX_SIZE}`;
      }
    } catch { wrong = 'This picture could not be read. It may be damaged. Save it again and retry.'; }
    if (mine !== turn || wrong) { got?.bitmap.close(); if (mine === turn) say(wrong, true); return; }
    chosen = { file: picked, ...got };
    const other = otherWay(kind(), got.bitmap.width, got.bitmap.height);
    if (other) { shape = other; shapes.mark(other); describe(); draw(); }
    picture(Boolean(other));
    buttons(); shots.scrollIntoView({ block: 'nearest' });
  }

  /** Shows the picture on every shape of screen, with its margins. */
  function picture(moved) {
    const now = kind();
    shots.replaceChildren(...(now === 'background-upright' ? UPRIGHT : SHAPES).map(([name, w, h]) => {
      const canvas = el('canvas'); canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `The picture on a ${name} screen, with its margins`);
      preview(canvas, now, chosen.bitmap, w, h);
      const shot = el('figure', h > w ? 'tall' : ''); shot.append(canvas, el('figcaption', '', name)); return shot;
    }));
    const uneven = now === 'frame' && stripVaries(chosen.bitmap);
    say([moved && `This picture has the size for ${now === 'background' ? 'wide' : 'upright'} screens, so it will be used for those.`,
      now === 'frame' ? 'Dashed line: the edge of the screen. Blue: the strip that stretches.' : 'Dashed line: keep important detail inside it.',
      uneven && `Rows ${KINDS.frame.strip.join(' to ')} are not plain, so the sides may look smeared.`].filter(Boolean).join(' '), uneven);
  }

  // ---- saving, removing and Undo ----
  const put = (e, body) => send('/api/uploads/picture', { kind: e.kind, maker: e.maker, label: e.label }, body);
  /** The file behind an entry, so that it can be put back. Null for files from before the limits, which could not be saved again. */
  async function copyOf(e) {
    if (e.kind === 'legacy' || e.size > PICTURE_MAX) return null;
    const res = await request(e.url); return res.ok ? res.blob() : null;
  }
  const ownOf = (id) => inUse(saved.pictures, id, kind()).own;

  async function keep() {
    if (!chosen || busy) return;
    const id = open; const name = nameOf(id); const picked = chosen.file; const about = { kind: kind(), maker: id, label: picked.name.replace(/\.[^.]+$/, '').slice(0, 60) };
    const old = ownOf(id); const replaced = old && old.kind === about.kind ? old : null; // an earlier dash picture is kept
    busy = true; buttons();
    try {
      const copy = replaced && await copyOf(replaced);
      if (replaced && !copy && !confirm(`Replace the file for ${name}? The one in use now will be lost.`)) return;
      say('Saving...');
      const entry = await put(about, picked);
      close(); await load(); focusRow(id);
      tell(`${name}: ${replaced ? 'replaced' : 'saved'}.`, id, () => (replaced ? put(replaced, copy) : post('/api/uploads/remove', { id: entry.id })));
    } catch (err) { say(err.message, true); } finally { busy = false; buttons(); }
  }

  async function remove(id) {
    const e = ownOf(id); if (!e || busy) return;
    const name = nameOf(id); busy = true;
    try {
      const copy = await copyOf(e);
      if (!copy && !confirm(`Remove the file for ${name}? It was added before there were size limits, so it cannot be put back from here.`)) return;
      await post('/api/uploads/remove', { id: e.id }); await load(); focusRow(id);
      tell(`${name}: removed.`, id, copy && (() => put(e, copy)));
    } catch (err) { await load(); fail(err.message); } finally { busy = false; buttons(); }
  }

  let gone = 0;
  /** A message at the bottom. It waits while the pointer or the keyboard is on it. */
  function tell(text, id, undo) {
    const box = el('div', 'ui-toast'); box.append(el('span', '', text)); const view = [tab, shape];
    const later = () => { clearTimeout(gone); gone = setTimeout(() => (box.matches(':hover') || box.contains(document.activeElement) ? later() : box.remove()), TOAST_MS); };
    if (undo) box.append(button('Undo', async (ev) => {
      ev.currentTarget.disabled = true;
      try { await undo(); await load(); box.remove(); if (view[0] === tab && view[1] === shape) focusRow(id); } catch (err) { box.remove(); fail(`That could not be undone: ${err.message}`); }
    }));
    toast.replaceChildren(box); later();
  }
  function fail(text) { set(problem, text); show(problem, text); }
  async function load() {
    try {
      const res = await request('/api/uploads'); const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      saved = data; fail('');
    } catch (err) { fail(`Your files could not be listed: ${err.message}`); }
    draw();
  }

  // ---- the rows ----
  function thumb(id, shown) {
    const box = el('span', `art-thumb${shape === 'background-upright' && tab === 'background' ? ' tall' : ''}`);
    const t = THEMES[id]; const url = shown?.url ?? (tab === 'frame' && t?.surround ? `/frames/${t.surround[0]}.webp` : null);
    if (url) { const img = el('img'); img.src = url; img.alt = ''; img.loading = 'lazy'; box.append(img); }
    else if (t) { box.classList.add('drawn'); for (const n of ['bg', 'glass', 'line', 'accent']) box.style.setProperty(`--t-${n}`, t[n]); box.append(el('i')); }
    return box;
  }
  function row(id) {
    const { own, shown, note } = inUse(saved.pictures, id, kind());
    const item = el('li'); item.dataset.id = id; const name = nameOf(id); const text = el('div', 'art-name');
    const sub = own ? (own.kind === 'legacy' ? `${own.label}, ${own.width} x ${own.height}` : own.label) : id === 'all' ? 'For every maker without its own' : note;
    text.append(el('b', '', name)); if (sub) text.append(el('span', 'ui-sub', sub));
    const state = el('span', `ui-state${shown ? ' art-yours' : ''}`, shown ? 'Yours' : id === 'all' ? 'Not set' : tab === 'frame' && !THEMES[id].surround ? 'No frame' : 'Built in');
    const label = (b, word) => { b.setAttribute('aria-label', `${word}: ${name}`); return b; };
    const main = label(button(own ? 'Replace' : 'Upload', () => { if (open !== id) return start(id); close(); draw(); focusRow(id); }, 'art-main'), own ? 'Replace' : 'Upload');
    main.setAttribute('aria-expanded', open === id);
    const act = el('div', 'art-act'); act.append(main);
    if (own) act.append(label(button('Remove', () => remove(id), 'ui-quiet'), 'Remove'));
    item.append(thumb(id, shown), text, state, act);
    if (open === id) item.append(step);
    item.ondragover = (e) => { e.preventDefault(); item.classList.add('over'); };
    item.ondragleave = (e) => { if (!item.contains(e.relatedTarget)) item.classList.remove('over'); };
    item.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); item.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f && !busy) start(id, f); };
    return item;
  }
  function draw() {
    const at = document.activeElement; const inStep = step.contains(at);
    const id = !inStep && rows.contains(at) ? at.closest('li').dataset.id : null; const cls = at?.className;
    show(shapes.box, tab === 'background');
    set(title, tab === 'frame' ? 'Frame around the screen' : 'Picture behind the screen');
    rows.replaceChildren(...['all', ...Object.keys(THEMES)].map(row));
    if (inStep && step.isConnected) at.focus({ preventScroll: true });
    else if (id) ([...find(id)?.querySelectorAll('button') ?? []].find((b) => b.className === cls) ?? find(id)?.querySelector('.art-main'))?.focus({ preventScroll: true });
  }
  const find = (id) => [...rows.children].find((r) => r.dataset.id === id);
  function focusRow(id) { find(id)?.querySelector('.art-main').focus(); }

  file.onchange = () => { if (file.files[0]) check(file.files[0]); };
  // A file dropped beside a row would open in place of the page
  host.ondragover = host.ondrop = (e) => e.preventDefault();
  say(''); buttons(); draw(); load();
  return { refresh: load };
}

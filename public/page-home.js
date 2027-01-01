// The first page: what you are in, how it is, and a short menu. The craft is drawn in the style of its maker; it is not a model of it.
import { el, set, show, list, post } from './shared.js';
import { pct } from './format.js';
import { hologram } from './hologram.js';
import { themeOfPages, lookFor } from './menu-look.js';
import { titleOf, levelsOf, judge, emptyOf } from './live-view.js';
import { themeOf } from './live-look.js';
import { allLists, look as lookAt } from './checklist-rules.js';
import { openScreen, openHere } from './open-screens.js';
import { SCREENS } from './situations.js';

const FRAME_MS = 40; const calm = matchMedia('(prefers-reduced-motion:reduce)');
const signed = (n) => `${n < 0 ? '−' : '+'}${Math.abs(n).toLocaleString('en-US')}`;
const played = (ms) => { const m = Math.floor(ms / 60000); return m < 1 ? 'under a minute' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

/** theme(): opens the choice of a theme. */
export function mountHome(host, theme) {
  host.classList.add('ui-page', 'home'); let state = null; let mine = null; let last = null; let here = new Set(); let draw3d = null; let drawn = null;
  const left = el('div', 'home-menu'); const title = el('h1'); const sub = el('p', 'home-sub'); const rows = el('ul', 'home-items'); const problem = el('p', 'app-note bad'); problem.setAttribute('role', 'alert'); problem.hidden = true;
  left.append(title, sub, rows, problem);
  const right = el('div', 'home-ship'); const canvas = el('canvas'); canvas.setAttribute('aria-hidden', 'true'); const place = el('div', 'home-place'); const where = el('span'); const law = el('b'); place.append(where, law); const levels = el('dl', 'home-levels');
  right.append(canvas, place, levels); host.append(left, right);
  const fail = (text = '') => { set(problem, text); show(problem, text); };

  // ---- the menu: up and down move through it, Enter opens ----
  const go = (hash) => () => { location.hash = hash; };
  const openMine = async () => {
    fail();
    try { if (mine?.length) await post('/api/my-screens/open'); else await openScreen(SCREENS.find((n) => !here.has(n)) ?? 1, state?.info?.app); } catch (err) { fail(err.message); }
    look();
  };
  function items() {
    const s = state; const out = [];
    if (emptyOf(s)?.setup) out.push(['connect', 'Connect to the game', '', go('connection')]);
    const n = mine?.length || 0; out.push(['open', n ? 'Open my screens' : 'Open a screen', here.size ? `${here.size} open` : n ? String(n) : '', openMine]);
    out.push(['edit', 'Edit my screens', '', go('screens')], ['live', 'Live readings', '', go('live')]);
    const id = s.checklists?.now; const it = id && allLists(s.checklists.own ?? {})[id];
    if (it) { const { done, total } = lookAt(it, s.checklists.ticks?.[id], s.reading); out.push(['list', it.name, `${done} of ${total}`, go('checklists')]); } else out.push(['list', 'Checklists', '', go('checklists')]);
    const now = s.session; const net = now?.uecStart != null && now.uecEnd != null ? now.uecEnd - now.uecStart : last?.net;
    out.push(['log', now ? 'This session' : last ? 'Last session' : 'Logbook', !net ? '' : `${signed(net)} aUEC`, go('logbook')], ['set', 'Theme', '', theme]);
    return out;
  }
  rows.onkeydown = (e) => { const by = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!by) return; e.preventDefault(); const all = [...rows.querySelectorAll('button')]; all[(all.indexOf(document.activeElement) + by + all.length) % all.length].focus(); };
  function drawMenu() {
    const all = items();
    list(rows, JSON.stringify(all.map(([k, name]) => [k, name])), () => all.map(([key, name]) => { const li = el('li'); const b = el('button', 'home-item'); b.type = 'button'; b.dataset.key = key; b.append(el('span', '', name), el('small')); b.onclick = () => items().find(([k]) => k === key)?.[3](); li.append(b); return li; }));
    for (const [key, , note] of all) set(rows.querySelector(`[data-key=${key}] small`), note);
  }

  // ---- the craft ----
  const live = () => { const r = state?.reading; return r?.playing && !emptyOf(state) ? r : null; };
  function paint(t) {
    if (host.hidden || !draw3d) return;
    const { clientWidth: w, clientHeight: h } = canvas; if (!w || !h) return; const by = Math.min(2, devicePixelRatio || 1); if (canvas.width !== Math.round(w * by)) canvas.width = Math.round(w * by); if (canvas.height !== Math.round(h * by)) canvas.height = Math.round(h * by);
    const v = live()?.vehicle; const g = canvas.getContext('2d'); g.setTransform(by, 0, 0, by, 0, 0);
    draw3d(g, w, h, t / 2, { ...drawn, crit: '#ff5a4d', warn: '#ffc23d' }, { hull: v?.hull ?? 1, shield: v?.shields?.level ?? 0, speed: Math.min(1, (v?.speed ?? 0) / 250), engines: Boolean(v?.power?.engines) });
  }
  let at = 0; (function loop(now) { if (!host.hidden && now - at >= (calm.matches ? 1000 : FRAME_MS)) { at = now; paint(calm.matches ? 4.4 : now / 1000); } requestAnimationFrame(loop); })(0);

  async function look() {
    here = await openHere();
    if (state?.info?.app) try { const res = await fetch('/api/my-screens'); if (res.ok) ({ mine } = await res.json()); } catch { /* the top of the page says that Star Glass stopped */ }
    try { const res = await fetch('/api/logbook'); if (res.ok) { const { sessions = [] } = await res.json(); const s = sessions.reduce((a, b) => (a && a.startedAt > b.startedAt ? a : b), null); last = s && { net: s.uecStart == null || s.uecEnd == null ? null : s.uecEnd - s.uecStart }; } } catch { /* the menu goes without it */ }
    if (state) drawMenu();
  }
  return {
    opened() { look(); },
    draw(s) {
      const first = !state; state = s; if (first) look();
      const code = lookFor(s.setup?.uiLook, s.reading?.playing ? s.reading.craft : null, localStorage.getItem('last-maker')); const theme = themeOfPages(code); if (theme !== drawn) { drawn = theme; draw3d = hologram(theme.hull); }
      const r = live(); const none = emptyOf(s); const maker = r?.craft ? themeOf(r).name : '';
      set(title, r ? titleOf(r) : none?.title ?? 'Star Glass'); set(sub, r ? [maker, s.session ? `${played(s.session.playedMs)} this session` : ''].filter(Boolean).join(', ') : none?.text ?? '');
      set(where, r?.me?.place ?? ''); set(law, r?.me?.law ?? ''); show(place, r?.me?.place || r?.me?.law);
      const all = r ? levelsOf(r) : []; list(levels, all.map(([n]) => n).join(), () => all.map(([n]) => { const d = el('div'); d.append(el('dt', '', n), el('dd')); return d; })); show(levels, all.length);
      all.forEach(([, v, limit], i) => { const [mark, word] = judge(limit, v); const dd = levels.children[i].lastChild; set(dd, `${pct(v)}%${word ? ` ${word}` : ''}`); dd.className = mark; });
      drawMenu();
    },
  };
}

// The panel "Look" on the Touch screens page: every screen looks like the ship you are in, or always like one maker.
import { el, set, post } from './shared.js';
import { THEMES } from './themes.js';
import { layoutOf, drawing } from './cockpit-preview.js';

export function mountLook(host, failed) {
  let now = 'auto'; let busy = false;
  const head = el('header'); head.append(el('h2', '', 'Look of the screens'), el('p', '', 'Follow the ship you are in, or use one look for every ship, vehicle and screen, also on phones and tablets. Your own pictures from Artwork stay in use.'));
  const told = el('p', 'app-told'); told.setAttribute('role', 'status');
  const box = el('div', 'looks'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Look of the screens');
  const item = (code, name, sub, t) => {
    const b = el('button', 'look'); b.type = 'button'; b.dataset.look = code; const pic = el('span', 'look-pic');
    // Each drawn in its own colours; Match my ship shows several.
    for (const one of t) { const part = el('span'); for (const [k, v] of Object.entries({ bg: one.bg, line: one.line, accent: one.accent, ink: one.ink })) part.style.setProperty(`--l-${k}`, v); part.append(drawing(layoutOf('overview'))); pic.append(part); }
    const words = el('span', 'look-name', name); if (sub) words.append(el('span', 'ui-sub', sub)); b.append(pic, words); b.onclick = () => pick(code, name); return b;
  };
  const makers = Object.entries(THEMES).filter(([code]) => code !== 'DEFAULT');
  box.append(item('auto', 'Match my ship', 'Changes with what you are in', makers.slice(0, 3).map(([, t]) => t)), item('DEFAULT', THEMES.DEFAULT.name, 'Plain, no maker', [THEMES.DEFAULT]), ...makers.map(([code, t]) => item(code, t.name, '', [t])));
  host.className = 'ui-panel'; host.append(head, box, told);
  const mark = () => { for (const b of box.children) b.setAttribute('aria-pressed', b.dataset.look === now); };
  async function pick(look, name) {
    if (busy || look === now) return;
    busy = true; const was = now; now = look; mark(); failed();
    try { await post('/api/look', { look }); set(told, look === 'auto' ? 'Every screen follows your ship.' : `Every screen looks like ${name} now.`); } catch (err) { now = was; mark(); failed(err.message); } finally { busy = false; }
  }
  mark();
  return { node: host, draw(setup) { if (busy) return; now = Object.hasOwn(THEMES, setup?.look ?? '') ? setup.look : 'auto'; mark(); } };
}

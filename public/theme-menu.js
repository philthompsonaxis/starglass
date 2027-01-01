// The button "Theme" at the top: the look of these pages only. The look of the screens is a choice of its own (look-setup.js).
import { el, set, show, post } from './shared.js';
import { THEMES } from './themes.js';
import { themeOfPages } from './menu-look.js';

const makers = Object.entries(THEMES).filter(([code]) => code !== 'DEFAULT');
/** [code, name, themes it is drawn with] */
const ALL = [['auto', 'Match my ship', makers.slice(0, 3).map(([, t]) => t)], ['DEFAULT', 'Star Glass', [themeOfPages(null)]], ...makers.map(([code, t]) => [code, t.name, [t]])];

/** button: opens it. Returns { draw(setup), open() }. */
export function mountTheme(button) {
  let now = 'auto'; let busy = false;
  const box = el('div', 'theme-box'); box.id = 'theme-box'; box.popover = 'auto'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-labelledby', 'theme-title');
  const title = el('h2', '', 'Theme of the app'); title.id = 'theme-title'; const rows = el('div', 'theme-rows'); const problem = el('p', 'app-note bad'); problem.setAttribute('role', 'alert'); problem.hidden = true;
  const note = el('p', '', 'Your screens have their own, under '); const link = el('a', '', 'Look and effects'); link.href = '#look'; link.onclick = () => box.hidePopover(); note.append(link, '.');
  rows.append(...ALL.map(([code, name, drawn]) => {
    const b = el('button', 'theme-one'); b.type = 'button'; b.dataset.look = code; const swatch = el('span', 'theme-swatch'); swatch.setAttribute('aria-hidden', 'true');
    for (const t of drawn) { const part = el('span'); part.style.setProperty('--a', t.bg); part.style.setProperty('--b', t.line); part.style.setProperty('--c', t.accent); swatch.append(part); }
    b.append(swatch, el('span', '', name)); b.onclick = () => pick(code); return b;
  }));
  box.append(title, rows, problem, note); document.body.append(box);
  const mark = () => { for (const b of rows.children) b.setAttribute('aria-pressed', b.dataset.look === now); };
  async function pick(look) {
    if (busy || look === now) return;
    busy = true; const was = now; now = look; mark(); show(problem, false);
    try { await post('/api/ui-look', { look }); } catch (err) { now = was; mark(); set(problem, err.message); show(problem, true); } finally { busy = false; }
  }
  const open = () => { if (!box.matches(':popover-open')) box.showPopover(); (rows.querySelector('[aria-pressed=true]') ?? rows.firstChild).focus(); };
  button.setAttribute('popovertarget', box.id); button.setAttribute('aria-haspopup', 'dialog');
  box.ontoggle = (e) => { const on = e.newState === 'open'; button.setAttribute('aria-expanded', on); if (on) rows.querySelector('[aria-pressed=true]')?.focus(); };
  rows.onkeydown = (e) => { const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!by) return; e.preventDefault(); const all = [...rows.children]; all[(all.indexOf(document.activeElement) + by + all.length) % all.length].focus(); };
  mark();
  return { open, draw(setup) { if (busy) return; const next = Object.hasOwn(THEMES, setup?.uiLook ?? '') ? setup.uiLook : 'auto'; if (next !== now) { now = next; mark(); } } };
}

// The page Look and effects: one look for everything, or that of the ship, and how strongly the screens react to it.
import { el, set, show } from './shared.js';
import { mountLook } from './look-setup.js';
import { mountLiving } from './living-setup.js';

export function mountLookPage(host) {
  host.classList.add('ui-page', 'screens'); const head = el('div', 'ui-head'); head.append(el('h1', '', 'Look and effects'), el('p', '', 'For your screens, also on phones and tablets. The app itself has its own theme, at the top of the page.'));
  const problem = el('p', 'app-note bad'); problem.setAttribute('role', 'alert'); problem.hidden = true;
  const look = mountLook(el('section'), (text = '') => { set(problem, text); show(problem, text); }); const effects = el('section'); host.append(head, problem, look.node, effects); const living = mountLiving(effects);
  return { opened() { living.opened(); }, draw(s) { look.draw(s.setup); } };
}

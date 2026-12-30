// One warning light: its colour, and the same in words for people who hear the screen.
import { el } from './shared.js';
import { LAMPS, lampClass, lampWords } from './systems.js';

const NAMES = Object.fromEntries(LAMPS.map(([key, short, name]) => [key, { short, name }]));
/**
 * key: a light of a reading, such as 'pwr'. label: another text for it. base: the class. tag: a button when a tap opens something.
 * update(lamps) takes all lights of a reading, or null.
 */
export function lamp(key, { label = NAMES[key].short, base = 'lamp', tag = 'div' } = {}) {
  const node = el(tag, base); node.append(el('span', '', label)); node.dataset.lamp = key; if (tag === 'div') node.setAttribute('role', 'img');
  let was;
  const update = (lamps) => {
    const state = lamps?.[key] ?? null; if (state === was) return;
    was = state; node.className = lampClass(state, base); node.setAttribute('aria-label', `${NAMES[key].name}: ${lampWords(state)}`);
  };
  update(null);
  return { node, update };
}

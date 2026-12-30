// Beside "Open my screens": whether they open and close with the game. Only the Windows app can do that.
import { el, set, show, post } from './shared.js';

const SWITCHES = [
  ['open', 'Open my screens when the game starts', 'Each on its own monitor. The game keeps the keyboard. One that you close stays closed until the game starts again.'],
  ['close', 'Close them when the game is closed', 'Five minutes later, so a restart of the game leaves them alone.'],
];

/** changed(list): the list as the server now has it. fail(words): what went wrong, or nothing. */
export function mountAuto(changed, fail) {
  const node = el('div', 'screens-auto'); node.hidden = true; const ticks = {};
  for (const [key, name, about] of SWITCHES) {
    const l = el('label'); const tick = el('input'); tick.type = 'checkbox'; ticks[key] = tick;
    tick.onchange = async () => { fail(); try { const all = await post('/api/my-screens/auto', { [key]: tick.checked }); draw(all); changed(all); } catch (err) { tick.checked = !tick.checked; fail(err.message); } };
    const words = el('span', '', name); words.append(el('span', 'ui-sub', about)); l.append(tick, words); node.append(l);
  }
  const late = el('p', 'ui-sub'); node.append(late);
  function draw({ mine, auto, waiting = [] }) {
    show(node, auto && mine.length); if (!auto) return;
    for (const [key, tick] of Object.entries(ticks)) tick.checked = auto[key];
    show(late, waiting.length); set(late, `Waiting for ${waiting.length === 1 ? 'its monitor' : 'their monitors'}: ${waiting.map((n) => `Screen ${n}`).join(', ')}.`);
  }
  return { node, draw };
}

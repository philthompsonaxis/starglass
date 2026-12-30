// How a key or switch looks for a reading. No page and no sending here: screen.js presses, this only says what to show.
import { set } from './shared.js';

/**
 * def: a control of mfd.js. reading: null while there is nothing to show, and then a key has no state: not on, not off, and
 * not missing either. offered: the game lets us press it. said: what the last press had to say.
 * needsState: a switch that is no use without its state. quiet: leave the words out.
 */
export function keyLook(def, reading, { offered, connected, said = null, none = false, needsState = false, quiet = false }) {
  const s = (reading && def.state?.(reading)) || null;
  const words = !connected ? '' : !offered ? (none ? 'Check game options' : 'Not offered') : needsState && !s ? (reading ? 'Not fitted' : '') : quiet ? '' : def.note?.(reading) ?? s?.[1] ?? '';
  return { on: Boolean(s?.[0]), unsent: Boolean(def.state) && !s, disabled: !offered || (needsState && !s), text: said ?? words };
}
export function showKey(b, sub, { on, unsent, disabled, text }) {
  b.classList.toggle('on', on); b.classList.toggle('unsent', unsent); b.disabled = disabled; set(sub, text);
}

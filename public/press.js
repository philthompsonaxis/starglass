// One button for one game command. Used by Live and Controls, so a risky command asks for its second press the same way on both.
// The touch screens share the times, and pressGuard() says which presses there were meant for the key they landed on.
import { isDangerous } from './format.js';

export const ARMED_MS = 3000;
/** A second tap this soon is the same tap: nobody has read "Press again" yet, nor seen what a changed screen now shows. */
export const CALM_MS = 400;
const SHOWN_MS = 1500;

/**
 * Returns the click handler for a command. send() presses it and resolves with what the game answered.
 * show(state, answer) is told 'ready', 'armed' (waiting for the second press), 'busy' or 'done'.
 */
export function pressOf(action, send, show, { wait = setTimeout, stop = clearTimeout, now = () => performance.now() } = {}) {
  let armed = null; let armedAt = 0; let busy = false;
  return async () => {
    if (busy) return;
    if (isDangerous(action) && armed == null) {
      armed = wait(() => { armed = null; show('ready'); }, ARMED_MS);
      armedAt = now();
      show('armed');
      return;
    }
    if (armed != null && now() - armedAt < CALM_MS) return;
    if (armed != null) stop(armed);
    armed = null; busy = true;
    show('busy');
    show('done', await send());
    wait(() => { busy = false; show('ready'); }, SHOWN_MS);
  };
}

/**
 * A touch screen changes by itself, also under a finger, and a browser gives a tap to whatever is there when the finger lifts.
 * So a press counts only when it began on that same key, and the key had been there for a moment.
 */
export function pressGuard(now = () => performance.now()) {
  let down = { key: null, at: -Infinity }; let moved = -Infinity; const waiting = new Set();
  const calm = () => { for (const disarm of [...waiting]) disarm(); };
  return {
    now,
    /** Call for every pointerdown on the page. */
    down(e) { if (e.isPrimary) down = { key: e.target.closest?.('button') ?? null, at: e.timeStamp }; },
    /** Call when something else came under the finger, or the keys now belong to something else: another craft, a closed panel. */
    moved() { moved = now(); calm(); },
    /** The disarm functions of the keys that wait for their second press. */
    waiting,
    /** No key waits any longer: what the player is doing has changed. */
    calm,
    /** True when a click on this key, made at born, was meant for it. The keyboard has no finger to surprise. */
    meant: (e, key, born) => !e?.detail || ((!down.key || down.key === key) && down.at - Math.max(born, moved) >= CALM_MS),
  };
}

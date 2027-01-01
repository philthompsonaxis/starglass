// Which touch screens are open, as far as this can be known. Nothing is said about a screen when it is not known.
import { openScreen as openWindow } from './setup.js';
import { post } from './shared.js';

const BLOCKED = 'The browser blocked the new window. Allow pop-ups for this address, then press it again.';

const opened = new Map(); // windows opened from this page: [screen, window]

/** Opens a numbered screen in a window of its own: one of the Windows app when that runs (app), or one of the browser. at: the situation whose view it starts on. Fails with words for the player. */
export async function openScreen(n, app = false, at = undefined) {
  if (app) return void await post('/api/my-screens/open', { screen: n, at });
  const w = openWindow(n, at);
  if (!w) throw new Error(BLOCKED);
  opened.set(n, w);
}

/** Screens holding this lock are open in some window of this PC, also one opened by hand or before a reload. */
export const lockName = (n) => `starglass-screen-${n}`;
export const screensOf = (held) => (held ?? []).map((l) => /^starglass-screen-([1-9])$/.exec(l.name)?.[1]).filter(Boolean).map(Number);

/** The screens open on this PC, as a Set. */
export async function openHere() {
  const found = new Set([...opened].filter(([, w]) => !w.closed).map(([n]) => n));
  try { for (const n of screensOf((await navigator.locks.query()).held)) found.add(n); } catch { /* an older browser */ }
  return found;
}
/** Where screen n is open, in words, or ''. devices: from /api/network; `screens` holds the numbers of those it shows. */
export function whereOpen(n, here, devices = []) {
  const on = [...(here.has(n) ? ['this PC'] : []), ...devices.filter((d) => d.live && d.screens?.includes(n)).map((d) => d.name)];
  return on.length ? `Open on ${on.length > 1 ? `${on.slice(0, -1).join(', ')} and ${on.at(-1)}` : on[0]}` : '';
}

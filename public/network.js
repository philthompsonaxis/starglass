// Home network access as the server last told it. Phones and tablets and Connection both show it, and it is asked for only while one of them is open.
import { post } from './shared.js';

const EVERY_MS = 3000;

export function watchNetwork(changed) {
  let timer = null;
  let turn = 0; // an answer that was asked for before a change must not undo it
  const take = (data) => { turn++; changed(data); return data; };
  async function look() {
    const mine = turn;
    try {
      const res = await fetch('/api/network'); const data = await res.json();
      if (res.ok && mine === turn) take(data);
    } catch { /* the state in the sidebar says that Star Glass stopped */ }
  }
  return {
    look,
    /** Changes something and shows the answer. Throws with a message for the player. */
    change: async (path, body) => { turn++; return take(await post(path, body)); },
    /** Call while the page is open; it asks again by itself until the page is left. */
    follow(host) {
      clearInterval(timer); look();
      timer = setInterval(() => { if (host.hidden) { clearInterval(timer); timer = null; } else look(); }, EVERY_MS);
    },
  };
}
/** The network Windows treats as public, which blocks devices, or undefined. */
export const publicNet = (net) => (net?.on ? net.addresses.find((a) => a.public) : undefined);

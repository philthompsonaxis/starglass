// Opens the player's screens when the game connects, and can close them when it is gone. No Electron here: windows.js
// does the opening, and this decides when. The connection comes and goes for other reasons than the game starting, so a
// short gap is still the same game: what the player closed in it stays closed.

/** The game back within this time is the same game. Star Citizen itself takes longer than this to close and start. */
export const SAME_GAME_MS = 2 * 60 * 1000;
/** Gone for this long, the game counts as closed. */
export const CLOSED_MS = 5 * 60 * 1000;

/**
 * windows: { auto: { open, close }, mine: [numbers], place(n), closeOlder(time) }. place() opens a screen without taking
 * the keyboard, and gives false when its monitor is not there. now() never runs backwards, whatever the clock does.
 */
export function withGame(windows, { now = () => performance.now(), later = setTimeout, stop = clearTimeout } = {}) {
  let ready = false; let on = false; let state = 'idle';
  let leftAt = null; // when the game went away; null until it was there
  let due = false; // a game began before the windows could be opened
  let timer = null;
  let waiting = new Set(); // screens of this game whose monitor is missing or asleep

  /** One screen that fails must not stop the others, nor the readings. */
  const safely = (run, spare) => { try { return run(); } catch (err) { console.error(`A screen could not be opened or closed: ${err.message}`); return spare; } };
  const place = () => { for (const n of on && ready ? [...waiting] : []) if (!windows.auto.open || !windows.mine.includes(n) || safely(() => windows.place(n), true)) waiting.delete(n); };
  const begin = () => { due = false; waiting = new Set(windows.auto.open ? windows.mine : []); place(); };
  /** Only when it looks for the game and does not find it: a refused passphrase or Disconnect say nothing about the game. */
  const ended = () => { timer = null; if (!on && state === 'retrying' && windows.auto.close) safely(() => windows.closeOlder(leftAt)); };

  return {
    /** Every status of the connection. */
    status(s) {
      state = s.state; const connected = state === 'connected';
      if (connected === on) return;
      on = connected; stop(timer); timer = null;
      if (!on) { leftAt = now(); timer = later(ended, CLOSED_MS); return; }
      if (leftAt !== null && now() - leftAt < SAME_GAME_MS) return place();
      if (ready) begin(); else due = true;
    },
    /** Call once the pages can be opened. The game may be there already. */
    ready() { ready = true; if (due && on) begin(); },
    /** A monitor was added or woke up. */
    monitors: place,
    /** The player opened this screen or took it out of the list, so it no longer waits. */
    chosen: (n) => { waiting.delete(n); },
    waiting: () => [...waiting],
    close() { stop(timer); },
  };
}

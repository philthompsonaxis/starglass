// What each numbered screen shows in each situation, and when it changes by itself.
// No page code here, and nothing here can send anything to the game: it only says which view to show.

/** The columns of the setup, in the order people meet them. */
export const SITUATIONS = {
  foot: 'On foot', ship: 'Flying a ship', ground: 'Ground vehicle', hover: 'Hover vehicle',
  mining: 'Mining', salvage: 'Salvaging', scanning: 'Scanning',
};
export const SCREENS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const ACTIVITIES = ['mining', 'salvage', 'scanning'];

/** What the player is doing, or null when it says nothing about the screens: keep what is showing. */
export function situationOf(reading) {
  if (!reading?.playing) return null; // menus and loading
  const { me, craft } = reading;
  if (craft) {
    if (ACTIVITIES.includes(me?.mode)) return me.mode; // also from a mining or salvage seat
    if (me?.mode === 'turret' || me?.role === 'gunner' || me?.role === 'crew') return null;
    return Object.hasOwn(SITUATIONS, craft.kind) ? craft.kind : null;
  }
  return me?.on === 'foot' || me?.on === 'eva' ? 'foot' : null; // seated without a craft is a passenger or a turret
}

const row = (foot, ship, ground, hover, mining, salvage, scanning) => ({ foot, ship, ground, hover, mining, salvage, scanning });
const NOTHING = row(null, null, null, null, null, null, null); // null is "no change"
/** The ready-made setup. Only Mobi-Glass has something to show on foot, so the other screens then stay as they are. */
export const DEFAULTS = {
  1: row('pilot', 'overview', 'overview', 'overview', 'overview', 'overview', 'overview'),
  2: row(null, 'status', 'weapons', 'power', 'mining', 'salvage', 'scanning'),
  3: row(null, 'quantum', 'pilot', 'weapons', 'status', 'status', 'weapons'),
  4: row(null, 'power', 'comms', 'status', 'scanning', 'comms', 'quantum'),
  5: NOTHING, 6: NOTHING, 7: NOTHING, 8: NOTHING, 9: NOTHING,
};
/** The view a numbered screen opens on when it has never shown one. */
export const firstView = (screen) => DEFAULTS[(screen - 1) % 4 + 1].ship;

const FOOT_MS = 2000; // standing up and sitting straight down again changes nothing
const MODE_MS = 500; // nor does stepping past a mode
const settle = (from, to) => (from === 'foot' || to === 'foot' ? FOOT_MS : MODE_MS);

/** A saved state that can be trusted, or null. Before v1 only the name of the view was saved. */
export function readSaved(saved, known) {
  let s = saved;
  if (typeof s === 'string') { if (known.includes(s)) return { view: s, pinned: false, manual: false, situation: null }; try { s = JSON.parse(s); } catch { return null; } }
  if (!s || typeof s !== 'object' || !known.includes(s.view)) return null;
  const situation = typeof s.situation === 'string' && Object.hasOwn(SITUATIONS, s.situation) ? s.situation : null;
  return { view: s.view, pinned: s.pinned === true, manual: s.manual === true, situation };
}

/**
 * Decides what one screen shows. Every call returns the name of the view to show now.
 * setup: this screen's { situation: view or null }. known: the names of all views. first: shown when nothing else says so.
 * saved: what save() gave before the page was closed. now: the clock, for tests.
 */
export function createSwitcher({ setup, known, first, saved = null, now = Date.now }) {
  const old = readSaved(saved, known);
  let { view, pinned, manual, situation } = old ?? { view: first, pinned: false, manual: false, situation: null };
  let table = { ...setup };
  let home = view; // the view this screen shows by itself, which its arrows start from
  let opened = false; // true once the game has said what the situation is
  let moving = null; // [where to, since when]

  const wanted = () => { const v = situation && table[situation]; return known.includes(v) ? v : null; };
  /** Shows what the setup says, unless a pin or a choice by hand goes first. */
  const follow = () => { if (!pinned && !manual) home = view = wanted() ?? view; return view; };

  return {
    get view() { return view; }, get home() { return wanted() ?? (known.includes(home) ? home : first); }, get pinned() { return pinned; }, get manual() { return manual; }, get situation() { return situation; },
    read(reading) {
      const to = situationOf(reading);
      if (!to) { moving = null; return view; }
      if (to === situation) { moving = null; if (opened) return view; opened = true; return follow(); }
      if (opened) {
        if (moving?.[0] !== to) moving = [to, now()];
        if (now() - moving[1] < settle(situation, to)) return view;
      }
      // A view picked before the game said anything belongs to the first situation it reports.
      if (situation) manual = false;
      opened = true; situation = to; moving = null;
      return follow();
    },
    /** A view picked by hand. It stays until the situation changes; with the pin on, until the pin is released. */
    choose(name) {
      if (!known.includes(name)) return view;
      view = name; manual = true;
      if (!opened) situation = null; // what was saved may be from another day
      return view;
    },
    /** The window was just opened: it shows what the setup says, for the situation it was opened for, or a ship until the game says more. Only a pin outlives that. */
    start(at) { if (pinned) return view; situation = Object.hasOwn(SITUATIONS, at ?? '') ? at : 'ship'; manual = false; opened = false; moving = null; return follow(); },
    pin(on) { pinned = Boolean(on); return follow(); },
    /** The setup was changed. Changing what this very situation shows is itself a choice, so it goes before an earlier one. */
    setup(next) {
      const before = wanted();
      table = { ...next };
      if (!known.includes(view)) { pinned = false; manual = false; view = wanted() ?? first; } // a view of the player's own that was deleted
      if (wanted() !== before) manual = false;
      return follow();
    },
    /** Takes what another window of this same screen has saved, so that all of them show the same. */
    adopt(other) { const s = readSaved(other, known); if (s) { ({ view, pinned, manual, situation } = s); moving = null; } return view; },
    /** Plain data to keep for a reload. */
    save: () => ({ view, pinned, manual, situation }),
  };
}

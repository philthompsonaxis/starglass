// What each numbered screen shows in each situation. Kept on this PC so every device agrees.
// Shape: { app, kind, version, screens: { 1: { views: { foot: 'pilot', ship: null, ... }, slots: {} } }, own: { 'my-...': view }, desk, arrows, cockpits, base, active }.
// null is "no change". own: the views the player made (public/board.js), for every screen; rev counts the changes to one.
// cockpits: { 'cp-...': { name, screens, ships, from } }. from: the ready-made one it began as, for a reset; not there for the usual one. base is the normal one, active the one in use: screens is always that of the active one, so
// that a screen, and an older Star Glass, need to know nothing else. desk: the real screens of the player. See public/cockpits.js.
import { randomBytes } from 'node:crypto';
import { Download } from './api.js';
import { SITUATIONS, SCREENS, DEFAULTS, firstView, situationOf } from '../public/situations.js';
import { SECTIONS } from '../public/mfd.js';
import { checkView, sameView, OWN_ID, GONE, STALE } from '../public/board.js';
import { READY, COCKPIT_ID, COCKPITS_MOST, SHIPS_MOST, NAME_MOST, matchFor, screensOf, checkDesk, checkArrows, startOf } from '../public/cockpits.js';

const MARK = { app: 'Star Glass', kind: 'setup', version: 1 };
const COCKPIT = { ...MARK, kind: 'cockpit' }; // a file with one cockpit
const FIRST = 'cp-mine'; // the one a setup from before cockpits becomes
const CRAFT_MS = 1000; // a craft has to stay this long before its cockpit comes: shorter than the wait for the situation, so a screen changes once
const UNKNOWN_MS = 5000; // the same for a craft without a name, which is mostly a name that is missing for a moment
const TOO_MUCH = 'Your own views are too large together. Delete one first.';
const CHANGED = 'This was changed somewhere else in the meantime. Look at it again, then try once more.';
export const MAX_IMPORT = 8000000; // characters: 40 views of 64 pieces, arranged for every shape, as the export writes them
const OWN_MOST = 40;
const OWN_TEXT = 2000000; // characters of all of them together, as every page gets them with each change
const SLOTS_EACH = 12; // per view
const SLOT_TEXT = 4000; // characters of slots per screen
const NAME = /^[a-z0-9][\w :.-]{0,39}$/i;
const ACTIVITIES = ['mining', 'salvage', 'scanning'];
const isObject = (o) => Boolean(o) && typeof o === 'object' && !Array.isArray(o);
const names = Object.keys(SITUATIONS);

/** Before v1 one screen showed Mobi-Glass on foot and one showed the job; the others never changed by themselves. */
export function migrate({ footScreen, jobScreen } = {}) {
  const valid = (n) => Number.isInteger(n) && n >= 0 && n <= 9;
  const foot = valid(footScreen) ? footScreen : 1;
  const job = valid(jobScreen) ? jobScreen : 2;
  if (foot === 1 && job === 2) return DEFAULTS; // never changed: the ready-made setup does the same and more
  return Object.fromEntries(SCREENS.map((n) => {
    const views = Object.fromEntries(names.map((s) => [s, null]));
    if (n === foot || n === job) for (const s of names) if (s !== 'foot') views[s] = firstView(n); // so it goes back afterwards
    if (n === foot) views.foot = 'pilot';
    if (n === job) for (const s of ACTIVITIES) views[s] = s;
    return [n, views];
  }));
}

/** A name from a file, short enough to use. */
const nameText = (raw) => (typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, NAME_MOST).trim() : '');
/** A ship as it is written down (public/cockpits.js), or null for something that is not one. */
const shipText = (raw) => { const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : ''; return text.length <= 60 && /^[\p{L}\p{N}][\p{L}\p{N} _.'()-]+$/u.test(text) ? text : null; };
/** The ids of the player's own views that some screens show. */
const ownIn = (screens) => new Set(Object.values(screens).flatMap((one) => Object.values(isObject(one?.views) ? one.views : {})).filter((v) => typeof v === 'string' && OWN_ID.test(v)));
/** The same content, whatever the order of the keys: what a page sends back can come in another order. */
const sorted = (o) => (Array.isArray(o) ? o.map(sorted) : isObject(o) ? Object.keys(o).sort().map((k) => [k, sorted(o[k])]) : o);
const alike = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

/** A look is 'auto' or the code of a maker. A code this version does not know is kept, and shows as 'auto'. */
const isLook = (v) => typeof v === 'string' && /^(auto|[A-Z][A-Z0-9_]{1,15})$/.test(v);

export class Setup {
  #moving = null; // { key, at }: a craft that has to stay a moment longer
  #craft = null; // { key, className, name }: the one the player sat down in last
  #hand = false; // the cockpit in use was picked by hand: until the next other craft
  #left = null; // the cockpit in use before this one: a paired device may finish there what it was doing
  /**
   * saved: what was saved, or the settings from before v1. onChange(data, { auto }) saves; if it throws, the change is
   * undone. auto: nobody asked for it, the player sat down in another craft. now: the clock, for tests.
   */
  constructor(saved, onChange = () => {}, views = Object.keys(SECTIONS), now = Date.now) {
    this.views = views; this.onChange = onChange; this.now = now;
    const ready = isObject(saved) && !isObject(saved.screens) ? migrate(saved) : DEFAULTS;
    this.own = this.#readOwn(saved?.own).own; this.desk = checkDesk(saved?.desk ?? [], false); this.arrows = checkArrows(saved?.arrows, false); this.look = isLook(saved?.look) ? saved.look : null; this.uiLook = isLook(saved?.uiLook) ? saved.uiLook : null;
    this.cockpits = this.#readCockpits(saved?.cockpits);
    if (!Object.keys(this.cockpits).length) this.cockpits = { [FIRST]: { name: 'My cockpit', screens: this.#read(isObject(saved?.screens) ? saved.screens : {}, ready).screens, ships: [] } };
    const known = (id) => typeof id === 'string' && Object.hasOwn(this.cockpits, id);
    this.base = known(saved?.base) ? saved.base : Object.keys(this.cockpits)[0];
    this.active = known(saved?.active) ? saved.active : this.base;
  }

  get screens() { return this.cockpits[this.active].screens; }
  all() { return structuredClone({ ...MARK, screens: this.screens, own: this.own, desk: this.desk, arrows: this.arrows, look: this.look, uiLook: this.uiLook, cockpits: this.cockpits, base: this.base, active: this.active }); }
  /** What a paired device gets: what its screens show, not which ships the player flies or what the other cockpits hold. */
  forDevices() { return { ...this.all(), cockpits: Object.fromEntries(Object.entries(this.cockpits).map(([id, c]) => [id, { name: c.name, ...(c.from && { from: c.from }) }])) }; }
  /** The setup file: the cockpit in use as a setup any version can read. */
  file() { return structuredClone({ ...MARK, screens: this.screens, own: this.own }); }
  /** One screen of a cockpit; of the one in use without an id. */
  screen(n, id) { const cockpit = this.#cockpit(id); const { name, from } = this.cockpits[cockpit]; return { screen: this.#number(n), cockpit, name, from: from ?? null, more: Object.keys(this.cockpits).length > 1, ...structuredClone(this.cockpits[cockpit].screens[n]) }; }

  /** was: what the page showed before the change. When it is given and not true any more, somebody else was first. */
  setCell(n, situation, view, { cockpit, was } = {}) {
    this.#number(n); this.#check(situation, view);
    return this.setCells({ cockpit, situation, views: { [n]: view }, was: was === undefined ? undefined : { [n]: was } }) && this.screen(n, cockpit);
  }
  /** Changes what several screens show in one situation, all or nothing: views and was are { screen: view }. */
  setCells({ cockpit, situation, views, was }) {
    const id = this.#cockpit(cockpit); const { screens } = this.cockpits[id];
    const changes = Object.entries(isObject(views) ? views : {}).map(([n, v]) => [this.#number(Number(n)), v]);
    if (!changes.length) throw new Error('There is nothing to change.');
    for (const [n, v] of changes) { this.#check(situation, v); if (isObject(was) && Object.hasOwn(was, n) && was[n] !== screens[n].views[situation]) throw new Error(CHANGED); }
    this.#put(id, { ...screens, ...Object.fromEntries(changes.map(([n, v]) => [n, { ...screens[n], views: { ...screens[n].views, [situation]: v } }])) });
    return this.all();
  }
  /** Changes the given situations of one screen, and all its slots when slots are given. was: the slots before. */
  setScreen(n, { views, slots, cockpit, was } = {}) {
    this.#number(n); const id = this.#cockpit(cockpit);
    if (!isObject(views) && !isObject(slots)) throw new Error('There is nothing to change.');
    for (const [s, v] of Object.entries(views ?? {})) this.#check(s, v);
    const now = this.cockpits[id].screens[n];
    let next = now.slots;
    if (isObject(slots)) {
      if (isObject(was) && !alike(was, now.slots)) throw new Error(CHANGED);
      const r = this.#slots(slots); if (r.ignored) throw new Error('Those pieces cannot be saved for this screen.'); next = r.slots;
    }
    this.#put(id, { ...this.cockpits[id].screens, [n]: { views: { ...now.views, ...views }, slots: next } });
    return this.screen(n, id);
  }
  reset(n, cockpit) {
    const id = this.#cockpit(cockpit);
    this.#put(id, { ...this.cockpits[id].screens, [this.#number(n)]: { views: startOf(this.cockpits[id].from, n), slots: {} } });
    return this.screen(n, id);
  }

  // ---- cockpits ----
  /** A new one: a copy of another (from), a ready-made one (ready), or empty. Nothing shows it yet. */
  addCockpit({ name, from = null, ready = null }) {
    const clean = this.#name(name);
    if (ready !== null && !Object.hasOwn(READY, ready)) throw new Error('Pick a cockpit from the list.');
    const old = from !== null ? this.cockpits[this.#cockpit(from)] : null;
    return this.#add(clean, old ? structuredClone(old.screens) : screensOf(ready), this.own, old ? old.from : ready);
  }
  rename(id, name) { this.#cockpit(id); this.#edit(id, { name: this.#name(name, id) }); return this.all(); }
  removeCockpit(id) {
    this.#cockpit(id);
    if (id === this.base) throw new Error('This is the normal cockpit. Make another one the normal one first.');
    const { [id]: _, ...cockpits } = this.cockpits;
    const gone = id === this.active; this.#save({ cockpits, active: this.#wanted(cockpits, this.base, id) }); if (gone) this.#hand = false;
    return this.all();
  }
  /** The cockpit for every ship without one of its own. */
  setBase(id) { this.#cockpit(id); this.#save({ base: id, active: this.#wanted(this.cockpits, id) }); return this.all(); }
  /** Shows one now. It stays until the player sits down in another craft. */
  use(id) { this.#cockpit(id); const was = this.#hand; this.#hand = true; try { this.#save({ active: id }); } catch (err) { this.#hand = was; throw err; } return this.all(); }
  /** Gives a ship to one cockpit, and takes it from any other. id null: it has none of its own any more. */
  setShip(ship, id) {
    const text = shipText(ship); if (!text) throw new Error('Write the name of a ship, such as Cutlass.');
    if (id !== null) this.#cockpit(id);
    const cockpits = Object.fromEntries(Object.entries(this.cockpits).map(([k, c]) => {
      const others = c.ships.filter((s) => s.toLowerCase() !== text.toLowerCase());
      if (k === id && others.length >= SHIPS_MOST) throw new Error(`A cockpit can have ${SHIPS_MOST} ships. Remove one first.`);
      return [k, { ...c, ships: k === id ? [...others, text] : others }];
    }));
    const hand = this.#hand; if (id !== null && this.#craft && matchFor(cockpits, this.#craft)?.ship === text) this.#hand = false; // about the ship they sit in: show it at once
    try { this.#save({ cockpits, active: this.#wanted(cockpits, this.base) }); } catch (err) { this.#hand = hand; throw err; }
    return this.all();
  }
  setDesk(desk, was) {
    const next = checkDesk(desk);
    if (was !== undefined && !alike(checkDesk(was, false), this.desk)) throw new Error(CHANGED);
    this.#save({ desk: next }); return this.all();
  }
  /** The order the arrows go through the views, for every screen. */
  setArrows(arrows, was) {
    const next = checkArrows(arrows);
    if (was !== undefined && !alike(was, this.arrows)) throw new Error(CHANGED);
    this.#save({ arrows: next }); return this.all();
  }
  /** The look of every screen: that of the ship ('auto'), or of one maker whatever the player is in. */
  setLook(look) {
    if (!isLook(look)) throw new Error('That look is not known.');
    this.#save({ look }); return this.all();
  }
  /** The look of the pages around the screens, in the same words. */
  setUiLook(look) {
    if (!isLook(look)) throw new Error('That look is not known.');
    this.#save({ uiLook: look }); return this.all();
  }
  /**
   * Follows what the player sits in, for each reading. Only somebody at the controls counts, in the same seats that
   * change what a screen shows: a passenger, a gunner in a turret, a walk around the ship and the menus change nothing.
   */
  follow(reading) {
    const craft = situationOf(reading) ? reading.craft : null;
    if (!craft) { this.#moving = null; return; }
    const key = (craft.className ?? craft.name ?? '').toLowerCase();
    if (key === this.#craft?.key) { this.#moving = null; return; }
    if (this.#moving?.key !== key) this.#moving = { key, at: this.now() };
    if (this.now() - this.#moving.at < (key ? CRAFT_MS : UNKNOWN_MS)) return;
    this.#craft = { key, className: craft.className, name: craft.name }; this.#moving = null; this.#hand = false;
    const active = this.#wanted(this.cockpits, this.base);
    if (active !== this.active) this.#save({ active }, { auto: true });
  }

  /** One cockpit for a file, with the views of the player's own that it shows. The desk and the ships stay here. */
  cockpitFile(id) {
    const { name, screens } = this.cockpits[this.#cockpit(id)]; const used = ownIn(screens);
    return structuredClone({ ...COCKPIT, name, screens, own: Object.fromEntries(Object.entries(this.own).filter(([k]) => used.has(k))) });
  }
  /** Adds the cockpit of a file, or of a setup file, under a name that is free. Nothing that is here changes. */
  addFile(file) {
    if (!isObject(file) || file.app !== MARK.app || ![COCKPIT.kind, MARK.kind].includes(file.kind) || !Number.isInteger(file.version) || file.version < 1 || !isObject(file.screens)) throw new Error('This file is not a Star Glass cockpit.');
    const used = ownIn(file.screens); const views = Object.fromEntries(Object.entries(isObject(file.own) ? file.own : {}).filter(([k]) => used.has(k)));
    const { own, idFor, ignored: left } = this.#mix(views);
    const r = this.#read(file.screens, screensOf(), own, idFor);
    if (!r.used) throw new Error('This cockpit has nothing this version of Star Glass can use.');
    return { ...this.#add(this.#free(nameText(file.name) || 'Loaded cockpit'), r.screens, own), ignored: r.ignored + left };
  }
  /** Takes over everything from the setup of another copy, for one that has nothing of its own yet. */
  restore(saved) { const { own, desk, arrows, look, uiLook, cockpits, base, active } = new Setup(saved, () => {}, this.views); this.#save({ own, desk, arrows, look, uiLook, cockpits, base, active }); }

  /**
   * Saves a view the player made and returns it with its id. Without an id it is a new one. rev: the change it was opened
   * at, so that what another device saved in the meantime is not lost.
   */
  saveView({ id = null, rev = null, view }) {
    const clean = checkView(view);
    if (id !== null && !OWN_ID.test(id)) throw new Error('That is not one of your views.');
    const old = id && Object.hasOwn(this.own, id) ? this.own[id] : null;
    if (id && !old) throw new Error(GONE);
    if (old && rev !== old.rev) throw new Error(STALE);
    if (!old && Object.keys(this.own).length >= OWN_MOST) throw new Error(`You have ${OWN_MOST} views of your own. Delete one first.`);
    const name = clean.name.toLowerCase();
    if (Object.entries(this.own).some(([k, v]) => k !== id && v.name.toLowerCase() === name) || Object.values(SECTIONS).some((v) => v.title.toLowerCase() === name)) throw new Error(`There is already a view called ${clean.name}. Pick another name.`);
    let key = id; while (!key || (!id && Object.hasOwn(this.own, key))) key = `my-${randomBytes(4).toString('hex')}`;
    const own = { ...this.own, [key]: { ...clean, rev: (old?.rev ?? 0) + 1 } }; if (JSON.stringify(own).length > OWN_TEXT) throw new Error(TOO_MUCH);
    this.#save({ own });
    return { id: key, ...structuredClone(this.own[key]) };
  }
  /** Where it was shown, the ready-made setup says what comes instead. */
  removeView(id) {
    if (!Object.hasOwn(this.own, id)) throw new Error('That view is not there any more.');
    const { [id]: _, ...own } = this.own;
    const without = ({ screens, from }) => Object.fromEntries(Object.entries(screens).map(([n, one]) => [n, { ...one, views: Object.fromEntries(Object.entries(one.views).map(([s, v]) => [s, v === id ? startOf(from, n)[s] : v])) }]));
    this.#save({ own, cockpits: Object.fromEntries(Object.entries(this.cockpits).map(([k, c]) => [k, { ...c, screens: without(c) }])) });
    return this.all();
  }
  /** Replaces the setup of every screen of one cockpit. Views the player made are added, never taken away or changed: another version of one gets a name of its own. Entries from a newer version are left out and counted. */
  import(file, cockpit) {
    const id = this.#cockpit(cockpit);
    if (isObject(file) && file.app === MARK.app && file.kind === COCKPIT.kind) throw new Error('This file is one cockpit. Load it on the Screens page, under the options of a cockpit.');
    if (!isObject(file) || file.app !== MARK.app || file.kind !== MARK.kind || !Number.isInteger(file.version) || file.version < 1 || !isObject(file.screens)) throw new Error('This file is not a Star Glass setup.');
    const { own, idFor, ignored: left, added } = this.#mix(file.own);
    const { screens, used, ignored } = this.#read(file.screens, DEFAULTS, own, idFor);
    if (!used && !added) throw new Error('This setup has nothing this version of Star Glass can use.');
    this.#put(id, screens, own);
    return { ...this.all(), ignored: ignored + left };
  }
  /** The player's own views together with those of a file. idFor: the id each of the file's has here. */
  #mix(raw) {
    const more = this.#readOwn(raw); const own = { ...this.own };
    const same = sameView; const idFor = {};
    for (const [id, v] of Object.entries(more.own)) {
      const here = Object.hasOwn(own, id) && same(own[id], v) ? id : Object.keys(own).find((k) => same(own[k], v) && own[k].name.replace(/ \d+$/, '') === v.name.replace(/ \d+$/, ''));
      if (here) { idFor[id] = here; continue; }
      let key = id; while (Object.hasOwn(own, key)) key = `my-${randomBytes(4).toString('hex')}`;
      const names = new Set([...Object.values(own), ...Object.values(SECTIONS).map((s) => ({ name: s.title }))].map((o) => o.name.toLowerCase())); let { name } = v;
      for (let n = 2; names.has(name.toLowerCase()); n++) name = `${v.name.slice(0, 26)} ${n}`;
      own[key] = { ...v, name }; idFor[id] = key;
    }
    if (Object.keys(own).length > OWN_MOST) throw new Error(`With this file you would have more than ${OWN_MOST} views of your own. Delete some first.`);
    if (JSON.stringify(own).length > OWN_TEXT) throw new Error(TOO_MUCH);
    return { own, idFor, ignored: more.ignored, added: Object.keys(more.own).length };
  }

  #number(n) { if (!SCREENS.includes(n)) throw new Error('Pick a screen from the list.'); return n; }
  #check(situation, view) {
    if (!names.includes(situation)) throw new Error('Pick a situation from the list.');
    if (view !== null && !this.#knows(view)) throw new Error('Pick a view from the list.');
  }
  #knows(view, own = this.own) { return this.views.includes(view) || Object.hasOwn(own, view); }
  /** The id of a cockpit that is there: the one in use when none is named. */
  #cockpit(id = this.active) { if (typeof id !== 'string' || !Object.hasOwn(this.cockpits, id)) throw new Error('That cockpit is not there any more.'); return id; }
  /** The cockpit to show: the one picked by hand, else that of the craft. Before a craft is known, the one in use stays unless it was the normal one. gone: it is being deleted. */
  #wanted(cockpits, base, gone = null) {
    if (this.active !== gone && this.#hand) return this.active;
    if (this.#craft) return matchFor(cockpits, this.#craft)?.id ?? base;
    return this.active === gone || this.active === this.base ? base : this.active;
  }
  #taken(name, but = null) { return Object.entries(this.cockpits).some(([k, c]) => k !== but && c.name.toLowerCase() === name.toLowerCase()); }
  #name(raw, but = null) {
    const name = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
    if (!name || name.length > NAME_MOST) throw new Error(`Give the cockpit a name of up to ${NAME_MOST} letters.`);
    if (this.#taken(name, but)) throw new Error(`There is already a cockpit called ${name}. Pick another name.`);
    return name;
  }
  #free(name) { let out = name; for (let n = 2; this.#taken(out); n++) out = `${name.slice(0, NAME_MOST - 4)} ${n}`; return out; }
  #add(name, screens, own = this.own, from = null) {
    if (Object.keys(this.cockpits).length >= COCKPITS_MOST) throw new Error(`You have ${COCKPITS_MOST} cockpits. Delete one first.`);
    let id; do id = `cp-${randomBytes(4).toString('hex')}`; while (Object.hasOwn(this.cockpits, id));
    this.#save({ own, cockpits: { ...this.cockpits, [id]: { name, screens, ships: [], ...(from && { from }) } } });
    return { ...this.all(), id };
  }
  #edit(id, change, more = {}) { this.#save({ ...more, cockpits: { ...this.cockpits, [id]: { ...this.cockpits[id], ...change } } }); }
  #put(id, screens, own = this.own) { this.#edit(id, { screens }, { own }); }
  /** next: what changes of own, desk, arrows, look, uiLook, cockpits, base and active. */
  #save(next, { auto = false } = {}) {
    const { own, desk, arrows, look, uiLook, cockpits, base, active } = this; const left = this.#left;
    Object.assign(this, next); if (this.active !== active) this.#left = active;
    try { this.onChange(this.all(), { auto }); } catch (err) { Object.assign(this, { own, desk, arrows, look, uiLook, cockpits, base, active }); this.#left = left; throw err; }
  }
  /** The cockpits a screen may still be showing: the one in use, and the one before it. */
  reach(id = this.active) { if (id !== this.active && id !== this.#left) throw new Error('This screen has another cockpit now. Close this and open it again.'); return id; }
  #readCockpits(raw) {
    const out = {}; const ships = new Set();
    for (const [id, c] of Object.entries(isObject(raw) ? raw : {})) {
      if (!COCKPIT_ID.test(id) || !isObject(c) || !isObject(c.screens) || Object.keys(out).length >= COCKPITS_MOST) continue;
      const mine = [];
      for (const s of Array.isArray(c.ships) ? c.ships : []) { const text = shipText(s); if (text && mine.length < SHIPS_MOST && !ships.has(text.toLowerCase())) { ships.add(text.toLowerCase()); mine.push(text); } } // a ship has one cockpit
      out[id] = { name: nameText(c.name) || 'Cockpit', screens: this.#read(c.screens, DEFAULTS).screens, ships: mine, ...(typeof c.from === 'string' && Object.hasOwn(READY, c.from) && { from: c.from }) };
    }
    return out;
  }
  /** The player's own views from a file. One that cannot be read is left out and counted. */
  #readOwn(raw) {
    const own = {}; let ignored = 0;
    for (const [id, v] of Object.entries(isObject(raw) ? raw : {})) {
      try {
        if (!OWN_ID.test(id) || Object.keys(own).length >= OWN_MOST) throw new Error();
        own[id] = { ...checkView(v, { saved: true }), rev: Number.isInteger(v.rev) && v.rev > 0 ? v.rev : 1 };
      } catch { ignored++; }
    }
    return { own, ignored };
  }
  /** Reads screens from a file. What is missing or not known here comes from the ready-made setup. */
  #read(raw, ready, own = this.own, idFor = {}) {
    let used = 0;
    let ignored = Object.keys(raw).filter((n) => !SCREENS.map(String).includes(n)).length;
    const screens = Object.fromEntries(SCREENS.map((n) => {
      const views = { ...ready[n] };
      const from = Object.hasOwn(raw, n) ? raw[n] : null;
      if (!isObject(from)) { if (from !== null) ignored++; return [n, { views, slots: {} }]; }
      for (const [s, at] of Object.entries(isObject(from.views) ? from.views : {})) {
        const v = typeof at === 'string' && Object.hasOwn(idFor, at) ? idFor[at] : at;
        if (names.includes(s) && (v === null || this.#knows(v, own))) { views[s] = v; used++; } else ignored++;
      }
      const { slots, ignored: left } = this.#slots(from.slots);
      ignored += left;
      return [n, { views, slots }];
    }));
    return { screens, used, ignored };
  }
  /** { view: { slot: piece } }, for the pieces people swap inside a view. */
  #slots(raw) {
    const slots = {};
    let ignored = 0;
    let room = SLOT_TEXT;
    for (const [view, pieces] of Object.entries(isObject(raw) ? raw : {})) {
      if (!this.views.includes(view) || !isObject(pieces)) { ignored++; continue; }
      for (const [slot, piece] of Object.entries(pieces)) {
        const fits = NAME.test(slot) && typeof piece === 'string' && NAME.test(piece) && Object.keys(slots[view] ?? {}).length < SLOTS_EACH && room >= slot.length + piece.length;
        if (!fits) { ignored++; continue; }
        room -= slot.length + piece.length;
        (slots[view] ??= {})[slot] = piece;
      }
    }
    return { slots, ignored };
  }
}

/**
 * An older Star Glass saves only the parts of the setup it knows. So there is a copy in a file of its own, and when the
 * settings come back without cockpits, the copy is used, together with the views that were made in the meantime.
 */
export function whole(saved, copy) {
  const now = saved?.setup; if (!isObject(copy?.cockpits) || isObject(now?.cockpits)) return now ?? saved ?? {};
  return { ...copy, own: { ...(isObject(now?.own) ? now.own : {}), ...copy.own } };
}

const LIST = 'view.list.'; const isPiece = (one) => isObject(one) && typeof one.p === 'string';
/** Views with every piece changed by to(). */
const eachPiece = (own, to) => Object.fromEntries(Object.entries(own).map(([id, v]) => {
  if (!isObject(v)) return [id, v]; const all = (list) => (Array.isArray(list) ? list.map((one) => (isPiece(one) ? to(one) : one)) : list);
  return [id, { ...v, pieces: all(v.pieces), ...(isObject(v.layouts) && { layouts: Object.fromEntries(Object.entries(v.layouts).map(([s, l]) => [s, all(l)])) }), ...(v.spare && { spare: all(v.spare) }) }];
}));
/** A file with the checklists of the player's own that its views show. lists: src/checklists.js. */
function withLists(file, lists) {
  const ids = new Set(); eachPiece(file.own, (one) => { if (one.p.startsWith(LIST)) ids.add(one.p.slice(LIST.length)); return one; });
  const some = lists?.some([...ids]) ?? {}; return Object.keys(some).length ? { ...file, lists: some } : file;
}
/** Loads a file together with its checklists, or neither. load(file) loads the rest. */
function loadWithLists(file, lists, load) {
  if (!lists || !isObject(file) || !isObject(file.lists) || !isObject(file.own)) return load(file);
  const { idFor, ignored, undo } = lists.adopt(file.lists);
  try {
    const done = load({ ...file, own: eachPiece(file.own, (one) => { const id = one.p.startsWith(LIST) ? one.p.slice(LIST.length) : ''; return Object.hasOwn(idFor, id) ? { ...one, p: LIST + idFor[id] } : one; }) });
    return { ...done, ignored: done.ignored + ignored };
  } catch (err) { undo(); throw err; }
}

/** For the setup page on the gaming PC. */
export function setupApi(setup, lists = null) {
  const id = (body) => String(body.cockpit); // never the one in use by accident
  return {
    'GET /api/setup': () => setup.all(),
    'POST /api/ui-look': (body) => setup.setUiLook(body.look),
    'POST /api/setup/cell': (body) => setup.setCell(body.screen, body.situation, body.view, body),
    'POST /api/setup/screen': (body) => setup.setScreen(body.screen, body),
    'POST /api/setup/reset': (body) => setup.reset(body.screen, body.cockpit),
    'POST /api/views/delete': (body) => setup.removeView(String(body.id)),
    'GET /api/setup/export': () => new Download('star-glass-setup.json', 'application/json', JSON.stringify(withLists(setup.file(), lists), null, 2)),
    // The Screens page. Each names the cockpit it changes, and answers with the whole setup; see docs/CONTRACTS.md.
    'POST /api/cockpits/cells': (body) => setup.setCells(body),
    'POST /api/cockpits/new': (body) => setup.addCockpit(body),
    'POST /api/cockpits/rename': (body) => setup.rename(id(body), body.name),
    'POST /api/cockpits/delete': (body) => setup.removeCockpit(id(body)),
    'POST /api/cockpits/base': (body) => setup.setBase(id(body)),
    'POST /api/cockpits/use': (body) => setup.use(id(body)),
    'POST /api/cockpits/ship': (body) => setup.setShip(body.ship, body.cockpit === null ? null : id(body)),
    'POST /api/desk': (body) => setup.setDesk(body.desk, body.was),
    'POST /api/arrows': (body) => setup.setArrows(body.arrows, body.was),
    'GET /api/cockpits/export': (body, url) => {
      const file = withLists(setup.cockpitFile(url.searchParams.get('id') ?? undefined), lists);
      const name = file.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mine';
      return new Download(`star-glass-cockpit-${name}.json`, 'application/json', JSON.stringify(file, null, 2));
    },
  };
}
/** Goes in rawApi: with many swapped pieces a setup is larger than an ordinary request may be. */
export function setupRawApi(setup, lists = null) {
  const read = async (req, what) => {
    req.setEncoding('utf8');
    let raw = '';
    let size = 0;
    for await (const chunk of req) { size += chunk.length; if (size <= MAX_IMPORT) raw += chunk; } // read to the end, so the answer arrives
    if (size > MAX_IMPORT) throw new Error(`This file is too large to be a Star Glass ${what}.`);
    try { return JSON.parse(raw); } catch { throw new Error(`This file is not a Star Glass ${what}.`); }
  };
  return {
    'POST /api/setup/import': async (req, url) => loadWithLists(await read(req, 'setup'), lists, (file) => setup.import(file, url?.searchParams.get('cockpit') ?? undefined)),
    'POST /api/cockpits/import': async (req) => loadWithLists(await read(req, 'cockpit'), lists, (file) => setup.addFile(file)),
  };
}

/**
 * For a screen's own menu, on this PC or on a paired device. Each call names one screen and changes only that one.
 * Handlers get the device as a third argument: null on the gaming PC. A device may read every screen's setup, as its
 * list of screens does, but change only a screen it has open now: opens(device id) gives those as a Set. The player's
 * own views are shared by all screens, so a device may save one while it has any screen open. Deleting is for the PC.
 */
export function setupDeviceApi(setup, opens) {
  const allow = (n, device) => {
    if (device === undefined) throw new Error('Only on the gaming PC'); // the server did not say who is asking
    if (device && !opens(device.id).has(n)) throw new Error('This device is not showing that screen. Open the screen again, then try once more.');
    return n;
  };
  /** The cockpit a screen has in view may be the one before this one, while something is being edited there. A device reaches no other. */
  const at = ({ cockpit, was }, device) => ({ cockpit: device ? setup.reach(cockpit) : cockpit, was });
  return {
    'GET /api/screen-setup': (body, url, device) => setup.screen(Number(url.searchParams.get('screen')), at({ cockpit: url.searchParams.get('cockpit') || undefined }, device).cockpit),
    'POST /api/screen-setup': (body, url, device) => setup.setCell(allow(body.screen, device), body.situation, body.view, at(body, device)),
    'POST /api/screen-setup/slots': (body, url, device) => setup.setScreen(allow(body.screen, device), { ...at(body, device), slots: body.slots }),
    'POST /api/views': (body, url, device) => {
      if (device === undefined) throw new Error('Only on the gaming PC');
      if (device && !opens(device.id).size) throw new Error('This device is not showing a numbered screen. Open one, then try once more.');
      return setup.saveView({ id: body.id ?? null, rev: body.rev ?? null, view: body.view });
    },
    /** One look for every screen, so any open screen may change it. The answer has nothing else in it: a device gets no ships. */
    'POST /api/look': (body, url, device) => {
      if (device === undefined) throw new Error('Only on the gaming PC');
      if (device && !opens(device.id).size) throw new Error('This device is not showing a numbered screen. Open one, then try once more.');
      return { look: setup.setLook(body.look).look };
    },
    'POST /api/screen-setup/reset': (body, url, device) => setup.reset(allow(body.screen, device), at(body, device).cockpit),
  };
}

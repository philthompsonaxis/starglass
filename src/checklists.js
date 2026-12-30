// The player's checklists: the lists themselves are saved in checklists.json, and what is ticked lasts for as long as
// Star Glass runs, so that a list open on two screens is the same list. What the lists are is in public/checklist-rules.js.
// The game ticks items through the readings. Nothing here can send anything to the game.
import { randomBytes } from 'node:crypto';
import { Download } from './api.js';
import { keep } from './keep.js';
import { MOST, OWN_LIST, GONE_LIST, STALE_LIST, READY, checkList, allLists, listOf, listFor, isReady, valueOf, look } from '../public/checklist-rules.js';

const MARK = { app: 'Star Glass', kind: 'checklists', version: 1 };
const MAX_FILE = 200000; // characters
const SURE_MS = 3000; // a change of craft, of ground or air, counts once it has lasted this long
const SOON_MS = 1500; // the same for which list belongs to what the player does
const LANDED_MS = 120000; // after this long on the ground the landing is over, whatever was ticked
const DELETED_KEPT = 10;
const isObject = (o) => Boolean(o) && typeof o === 'object' && !Array.isArray(o);

/** What was in the file. A list that cannot be read is left out; a ready-made one then is as it came. */
function readOwn(raw, missed) {
  const own = {};
  for (const [id, one] of Object.entries(isObject(raw?.own) ? raw.own : {})) {
    if (!isReady(id) && (!OWN_LIST.test(id) || count(own) >= MOST.own)) { missed(); continue; }
    try { own[id] = { ...checkList(one), rev: Number.isInteger(one.rev) && one.rev > 0 ? one.rev : 1 }; } catch { missed(); }
  }
  return own;
}
const count = (own) => Object.keys(own).filter((id) => !isReady(id)).length;

/** A value that counts once it has lasted. read(v, at) gives [before, since] when it has changed, else null. null says nothing. */
function steady(ms) {
  let value = null; let next = null; let since = 0;
  return (v, at) => {
    if (v == null || v === value) { if (v != null) next = null; return null; }
    if (v !== next) { next = v; since = at; }
    if (value != null && at - since < ms) return null;
    const before = value; value = v; next = null;
    return before == null ? null : [before, since];
  };
}

export class Checklists {
  /** latest(): a fresh reading or null. changed(): something in state() is new. */
  constructor({ dir = null, latest = () => null, changed = () => {}, now = Date.now } = {}) {
    Object.assign(this, { latest, changed, now });
    this.file = keep(dir, 'checklists.json', (raw, missed) => ({ version: 1, own: readOwn(raw, missed) }));
    this.ticks = new Map(); // list id: { by: Map(item id: { how, at }), seen: Set }
    this.gone = new Map(); // what was deleted lately, so that it can be put back
    this.suggested = null; this.soon = null; // the list to come, once it has lasted
    this.watch = { craft: steady(SURE_MS), landed: steady(SURE_MS), jump: steady(SOON_MS), seat: steady(SURE_MS), contract: steady(SURE_MS), menu: steady(SURE_MS) };
    this.landedAt = null; // since when, while on the ground
  }
  get own() { return this.file.value.own; }
  /** For the pages. now: the ready-made list for what the player is doing, or null while the game has not said. */
  state() {
    const ticks = {};
    for (const [id, t] of this.ticks) if (t.by.size || t.seen.size) ticks[id] = { by: Object.fromEntries([...t.by].map(([k, v]) => [k, v.how])), seen: [...t.seen] };
    return { own: structuredClone(this.own), ticks, now: this.suggested };
  }

  // ---- ticking ----
  #of(id) { let t = this.ticks.get(id); if (!t) this.ticks.set(id, t = { by: new Map(), seen: new Set() }); return t; }
  #list(id) { const list = listOf(id, this.own); if (!list) throw new Error(GONE_LIST); return list; }
  /** Ticks an item by hand or takes that back. What the game itself says cannot be changed by hand. */
  tick({ id, item, on } = {}) {
    const one = this.#list(id).items.find((i) => i.id === item); if (!one) throw new Error('This checklist was changed. Try again.');
    if (typeof on !== 'boolean') throw new Error('Choose done or not done.');
    const t = this.#of(id); const v = valueOf(one, this.latest());
    if (!on) t.by.delete(item); else if (v !== true) t.by.set(item, { how: v === false ? 'over' : 'hand', at: this.now() });
    this.changed(); return { ok: true };
  }
  /** Every tick by hand goes. What the game says is so stays ticked, because it is so. */
  restart({ id } = {}) { this.#list(id); this.#clear(id); this.changed(); return { ok: true }; }
  /** since: ticks made after this stay. By the time a change is sure, the player may have begun the list again. */
  #clear(id, since = Infinity) {
    const t = this.ticks.get(id); if (!t) return; for (const [item, tap] of t.by) if (tap.at < since) t.by.delete(item);
    t.seen.clear(); this.#see(id, this.latest());
  }
  /** Notes what the game says now. A tick by hand gives way as soon as the game says something else than it did. True when anything changed. */
  #see(id, reading) {
    let news = false;
    for (const item of listOf(id, this.own).items) {
      const v = valueOf(item, reading); if (v === null && !this.ticks.has(id)) continue;
      const t = this.#of(id); const tap = t.by.get(item.id);
      if (v === true && !t.seen.has(item.id)) { t.seen.add(item.id); news = true; }
      if (tap && (v === true || (v === false && tap.how === 'hand'))) { t.by.delete(item.id); news = true; }
      if (tap && v === null && tap.how === 'over') { tap.how = 'hand'; news = true; }
    }
    return news;
  }

  /** Called for every reading: starts lists over when it is time, then ticks. */
  reading(r) {
    const at = this.now(); const began = []; let news = false;
    if (this.watch.menu(r.state === 'menu' ? 'menu' : r.playing ? 'play' : null, at)?.[0] === 'play') began.push([['landing', 'takeoff', 'jump', 'craft', 'seat', 'contract'], at]); // back to the main menu: that flight is over
    if (r.playing) {
      const { craft, vehicle: v, me } = r;
      const kind = craft && `${craft.kind} ${craft.className ?? craft.name ?? craft.seatKey ?? ''}`; const other = this.watch.craft(kind, at);
      if (other) began.push([['landing', 'takeoff', 'jump', 'craft'], other[1]]);
      const ground = this.watch.landed(v?.landed, at);
      if (ground) { began.push([[ground[0] ? 'takeoff' : 'landing'], ground[1]]); if (ground[0]) { this.suggested = 'takeoff'; news = true; } }
      if (v?.landed === false) this.landedAt = null; else if (v?.landed) this.landedAt ??= at;
      const jump = this.watch.jump(v?.jump?.state == null ? null : v.jump.state === 'traveling', at); if (jump?.[0]) began.push([['jump'], jump[1]]);
      const seat = this.watch.seat(me?.on == null ? null : me.on === 'seat', at); if (seat && !seat[0]) began.push([['seat'], seat[1]]);
      if (r.events?.some((e) => e === 'respawn' || e === 'spawn')) began.push([['seat'], at]);
      const job = this.watch.contract(r.contract?.id, at); if (job) began.push([['contract'], job[1]]);
      news = this.#suggest(r, at) || news;
    }
    for (const [id, list] of Object.entries(allLists(this.own))) {
      for (const [why, since] of began) if (why.includes(list.fresh) && this.ticks.has(id)) { this.#clear(id, since); news = true; }
      if (r.playing && this.#see(id, r)) news = true;
    }
    if (news) this.changed();
  }
  #suggest(r, at) {
    let before = this.suggested;
    if (before === 'landing' && r.vehicle?.landed && (at - this.landedAt > LANDED_MS || look(listOf('landing', this.own), this.state().ticks.landing, r).complete)) before = 'takeoff';
    const to = listFor(r, before);
    if (!to || to === this.suggested) { this.soon = null; return false; }
    if (this.soon?.to !== to) this.soon = { to, at };
    if (this.suggested !== null && at - this.soon.at < SOON_MS) return false;
    this.suggested = to; this.soon = null; return true;
  }

  // ---- the lists ----
  #save(own) { this.file.set({ version: 1, own }); for (const id of this.ticks.keys()) if (!listOf(id, own)) this.ticks.delete(id); this.changed(); }
  #name(name, but, own = this.own) { return Object.entries(allLists(own)).some(([id, l]) => id !== but && l.name.toLowerCase() === name.toLowerCase()); }
  #newId(own = this.own) { let id; do id = `c${randomBytes(4).toString('hex')}`; while (Object.hasOwn(own, id) || this.gone.has(id)); return id; }
  /** Saves a list and returns it with its id. Without an id it is a new one. rev: the change it was opened at; 0 for a ready-made one as it came. */
  save({ id = null, rev = null, list } = {}) {
    const clean = checkList(list); const old = id === null ? null : listOf(id, this.own);
    if (id !== null && !old) throw new Error(GONE_LIST);
    if (old && rev !== (old.rev ?? 0)) throw new Error(STALE_LIST);
    if (!old && count(this.own) >= MOST.own) throw new Error(`You have ${MOST.own} checklists of your own. Delete one first.`);
    if (this.#name(clean.name, id)) throw new Error(`There is already a checklist called ${clean.name}. Pick another name.`);
    const key = id ?? this.#newId(); this.#keepTicks(key, old, clean);
    this.#save({ ...this.own, [key]: { ...clean, rev: (old?.rev ?? 0) + 1 } });
    return { id: key, ...structuredClone(this.own[key]) };
  }
  /** Ticks stay with the items that are still about the same thing. */
  #keepTicks(id, old, next) {
    const t = this.ticks.get(id); if (!t || !old) return; const same = (a, b) => b && a.when === b.when && a.level === b.level && (a.when || a.text === b.text);
    for (const item of old.items) if (!same(item, next.items.find((i) => i.id === item.id))) { t.by.delete(item.id); t.seen.delete(item.id); }
  }
  /** Deletes a list of the player's own, or gives a ready-made one back as it came. restore() undoes both. */
  remove({ id } = {}) {
    if (typeof id !== 'string' || !Object.hasOwn(this.own, id)) throw new Error(isReady(id) ? 'This checklist is already as it came.' : GONE_LIST);
    const old = this.own[id]; const place = Object.keys(this.own).indexOf(id); const { [id]: _, ...own } = this.own;
    if (isReady(id)) this.#keepTicks(id, old, READY[id]);
    this.#save(own); this.gone.delete(id); this.gone.set(id, { old, place }); if (this.gone.size > DELETED_KEPT) this.gone.delete(this.gone.keys().next().value);
    return { ok: true };
  }
  restore({ id } = {}) {
    const was = this.gone.get(id); if (!was || Object.hasOwn(this.own, id)) throw new Error('This checklist cannot be put back any more.');
    if (!isReady(id) && count(this.own) >= MOST.own) throw new Error(`You have ${MOST.own} checklists of your own. Delete one first.`);
    if (this.#name(was.old.name, id)) throw new Error(`There is another checklist called ${was.old.name} now.`);
    const all = Object.entries(this.own); all.splice(was.place, 0, [id, was.old]); this.#save(Object.fromEntries(all)); this.gone.delete(id); return { ok: true };
  }
  /** ids: the player's own lists in their new order. */
  order({ ids } = {}) {
    const mine = Object.keys(this.own).filter((id) => !isReady(id));
    if (!Array.isArray(ids) || ids.length !== mine.length || new Set(ids).size !== ids.length || !ids.every((id) => mine.includes(id))) throw new Error(STALE_LIST);
    const ready = Object.entries(this.own).filter(([id]) => isReady(id)); this.#save(Object.fromEntries([...ready, ...ids.map((id) => [id, this.own[id]])])); return { ok: true };
  }

  // ---- files ----
  /** One list, or without an id all of the player's own and every ready-made one that was changed. */
  export(id) {
    const some = id === null ? Object.values(this.own) : [this.#list(id)]; if (!some.length) throw new Error('You have no checklists of your own yet.');
    return { ...MARK, lists: some.map(({ name, fresh, items }) => ({ name, fresh, items })) };
  }
  /** Of these ids the lists of the player's own, for a file with views that show them. */
  some(ids) { return Object.fromEntries(ids.filter((id) => OWN_LIST.test(id) && Object.hasOwn(this.own, id)).map((id) => { const { name, fresh, items } = this.own[id]; return [id, structuredClone({ name, fresh, items })]; })); }
  /** Adds the lists that came with views: { idFor: the id each has here, ignored, undo() }. One that is here already is used as it is. */
  adopt(raw) {
    const before = this.own; const { own, added, idFor, ignored } = this.#mix(Object.entries(isObject(raw) ? raw : {}).filter(([id]) => OWN_LIST.test(id)));
    if (added.length) this.#save(own);
    return { idFor, ignored, undo: () => { if (added.length && this.own === own) this.#save(before); } };
  }
  /** The player's lists together with [id or null, list] of a file. */
  #mix(some) {
    let ignored = 0; let had = 0; const own = { ...this.own }; const added = []; const idFor = {}; const plain = ({ fresh, items }) => JSON.stringify([fresh, items.map(({ text, when, level }) => [text, when, level])]);
    if (some.length > MOST.own + Object.keys(READY).length) throw new Error('This file holds too many checklists.');
    for (const [old, raw] of some) {
      let list; try { list = checkList(raw); } catch { ignored++; continue; }
      const here = Object.entries(allLists(own)).find(([, l]) => l.name.replace(/ \d+$/, '') === list.name.replace(/ \d+$/, '') && plain(l) === plain(list));
      if (here) { had++; if (old) idFor[old] = here[0]; continue; }
      const base = list.name; for (let n = 2; this.#name(list.name, null, own); n++) list.name = `${[...base].slice(0, MOST.name - 1 - String(n).length).join('').trim()} ${n}`;
      const id = old && !Object.hasOwn(own, old) && !this.gone.has(old) ? old : this.#newId(own); own[id] = { ...list, rev: 1 }; added.push(id); if (old) idFor[old] = id;
    }
    if (count(own) > MOST.own) throw new Error(`With this file you would have more than ${MOST.own} checklists of your own. Delete some first.`);
    return { own, added, idFor, had, ignored };
  }
  /** Adds the lists from a file. One you have already is left alone, and nothing of yours is ever replaced. */
  import(file) {
    if (!isObject(file) || file.app !== MARK.app || file.kind !== MARK.kind || !Number.isInteger(file.version) || file.version < 1 || !Array.isArray(file.lists)) throw new Error('This file does not hold Star Glass checklists.');
    const { own, added, had, ignored } = this.#mix(file.lists.map((raw) => [null, raw]));
    if (!added.length && !had) throw new Error('No checklist in this file can be used here.');
    if (added.length) this.#save(own);
    return { added, had, ignored };
  }
}

export function create({ dataDir, latest, broadcast }) {
  const lists = new Checklists({ dir: dataDir, latest, changed: () => broadcast('checklists', lists.state()) });
  return {
    lists,
    api: {
      'POST /api/checklists/tick': (body) => lists.tick(body ?? {}), 'POST /api/checklists/restart': (body) => lists.restart(body ?? {}),
      'POST /api/checklists': (body) => lists.save(body ?? {}), 'POST /api/checklists/delete': (body) => lists.remove(body ?? {}), 'POST /api/checklists/restore': (body) => lists.restore(body ?? {}), 'POST /api/checklists/order': (body) => lists.order(body ?? {}),
      'GET /api/checklists/export': (body, url) => { const id = url.searchParams.get('id'); return new Download(`star-glass-checklist${id === null ? 's' : ''}.json`, 'application/json', JSON.stringify(lists.export(id), null, 2)); },
    },
    raw: {
      'POST /api/checklists/import': async (req) => {
        req.setEncoding('utf8'); let raw = ''; let size = 0;
        for await (const chunk of req) { size += chunk.length; if (size <= MAX_FILE) raw += chunk; } // read to the end, so the answer arrives
        if (size > MAX_FILE) throw new Error('This file is too large to hold Star Glass checklists.');
        let file; try { file = JSON.parse(raw); } catch { throw new Error('This file does not hold Star Glass checklists.'); }
        return lists.import(file);
      },
    },
    remote: ['POST /api/checklists/tick', 'POST /api/checklists/restart'], // a paired device ticks; making and changing lists is for the gaming PC
    events: () => ({ checklists: lists.state() }),
    reading: (r) => lists.reading(r),
  };
}

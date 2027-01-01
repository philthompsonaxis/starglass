// Turns readings into play sessions: time, credits, vehicles, places, contracts, deaths, and every balance change.
// Files are in logbook-store.js, what a session holds in logbook-session.js, the routes in logbook-api.js.
import { FileStore, MemoryStore, newId } from './logbook-store.js';
import { addOld, importOld } from './logbook-import.js';
import { fold, summary, timeline, moneyText, LABELS } from './logbook-session.js';
import { Stats } from './logbook-stats.js';
import { Watch } from './logbook-watch.js';
import { keep } from './keep.js';
import { cleanView, usualEvent } from '../public/logbook-fields.js';

export { logbookApi } from './logbook-api.js';

const RESUME_MS = 10 * 60 * 1000; // a reconnect within this window continues the same session
const MAX_GAP_MS = 5000; // longer gaps between readings do not count as play time
const JOIN_MS = 2000; // the balance can move in steps; steps this close together are one change
const NEAR_MS = 30 * 1000; // a rise this close to a contract ending is probably its payout
const MAX_NOTE = 4000;
const STATS_MS = 5 * 60 * 1000; // the numbers of a session are written this often, and at its end

const EVENT_TEXT = { spawn: 'Spawned', dead: 'Died', respawn: 'Respawned', downed: 'Incapacitated' };
const KIND_NAMES = { ship: 'Ship', ground: 'Ground vehicle', hover: 'Hover vehicle' };
/** Controlling something the game does not name still counts. */
const craftName = (craft) => (craft ? craft.name ?? craft.className ?? KIND_NAMES[craft.kind] ?? 'Vehicle' : null);
const byStart = (a, b) => a.startedAt - b.startedAt;

export class Logbook {
  current = null; // the running session, with its timeline (events) and balance changes (money)
  sessions = []; // summaries of the finished ones, oldest first
  #store;
  #last = 0;
  #seq = -1;
  #craft = null;
  #place = null;
  #contract = null; // { key, title, left } as last seen
  #ended = null; // { title, at } of the contract that last finished or closed
  #change = null; // a balance change that may still get more steps
  #unsaved = new Map(); // play time not written yet
  #stats = null; // the numbers of the running session
  #statsAt = 0;
  #watch = null;
  #universe = null; // the universe clock of the last reading
  #view; // what the player chose to see

  /** @param dir the data folder, or null to keep everything in memory */
  constructor(dir = null, now = Date.now()) {
    this.#store = dir ? new FileStore(dir) : new MemoryStore();
    if (dir) {
      try { importOld(dir, this.#store, now); } catch (err) { console.error(`The old logbook could not be brought over, and will be tried again at the next start: ${err.message}`); }
    }
    this.#view = keep(dir, 'logbook-view.json', cleanView);
    this.#store.emptyTrash(now);
    try { this.sessions = this.#store.load().sort(byStart); } catch (err) { console.error(`The logbook could not be opened: ${err.message}`); }
  }

  /** How many files could not be read and were kept aside. */
  get damaged() { return this.#store.damaged; }

  /** Adds the sessions of an older copy's logbook, given as its list. Returns how many were { added, there, odd }, and the error that stopped it. */
  bringOver(all) {
    if (!Array.isArray(all)) throw new Error('logbook.json is not a logbook');
    const back = []; let good = 0; let error = null;
    try { ({ good } = addOld(all, this.#store, (s) => back.push(summary(s)))); } catch (err) { error = err.message; }
    this.sessions = [...this.sessions, ...back].sort(byStart);
    return { added: back.length, there: error ? 0 : good - back.length, odd: error ? 0 : all.length - good, error };
  }

  /** Folds one reading in. Returns the timeline entries it produced. */
  absorb(reading, now = Date.now()) {
    if (reading?.state === 'menu') { this.finish(); return []; }
    const me = reading?.me;
    if (!reading?.playing || !me) return [];

    if (!this.current) this.#begin(now);
    const added = [];
    const at = { t: now, u: reading.debug?.universe ?? null }; this.#universe = at.u;
    const tell = ({ t, u }, text, what, name, more) => {
      this.#record({ k: 'event', t, text, ...(what && { what }), ...(name && { name }), ...(u && { u }), ...more });
      added.push({ t, text });
    };
    const log = (text, what, name, more) => tell(at, text, what, name, more);
    this.#stats ??= new Stats(this.current.stats);
    this.#watch ??= new Watch(this.current, this.#stats, (...all) => this.#tell(...all));
    this.#tell = tell;

    const gap = now - this.#last;
    const dt = this.#last && gap > 0 && gap <= MAX_GAP_MS ? gap : 0;
    this.#last = now;
    const craft = craftName(reading.craft);
    const activity = me.mode === 'inactive' ? null : me.mode ?? null;
    const contract = reading.contract?.title ?? null;
    this.#play({ k: 'time', t: now, ms: dt, craft, contract, activity });

    if (craft !== this.#craft) {
      if (craft) log(`Took control of ${craft}`, 'craft', craft); else log(`Left the controls of ${this.#craft}`);
      this.#craft = craft;
    }
    if (me.place && me.place !== this.#place) {
      this.#place = me.place;
      log(`Arrived: ${me.place}`, 'place', me.place);
    }
    this.#watchContract(reading.contract, now, log);

    this.#watch.see(reading, at, dt);

    // A repeated sequence number is the same reading sent again; its events already counted.
    const seq = reading.seq ?? -1;
    if (seq !== this.#seq) for (const e of reading.events ?? []) if (EVENT_TEXT[e]) log(EVENT_TEXT[e], e);
    this.#seq = seq;

    // Last, so that a contract ending in this same reading is already known.
    added.push(...this.#watchBalance(me.balance ?? null, now, { contract, craft, activity, place: me.place ?? this.#place }));
    return added;
  }

  #watchContract(c, now, log) {
    const next = c ? { key: c.id ?? c.title, title: c.title, left: c.total > 0 ? Math.max(0, c.total - c.done) : null } : null;
    const before = this.#contract;
    this.#contract = next;
    const changed = before?.key !== next?.key;
    if (before && (changed || (next.left === 0 && before.left > 0))) {
      this.#ended = { title: before.title, at: now };
      // The money can come first. That entry said "unknown"; now more is known.
      for (const m of this.current.money) if (m.guess === 'unknown' && m.amount > 0 && now - m.t <= NEAR_MS && m.contract === before.title) this.#record({ k: 'guess', id: m.id, guess: 'payout' });
    }
    if (changed && before?.title) log(`No longer tracked: ${before.title}`, 'closed'); // finished, failed or put aside: the game does not say which
    if (changed && next?.title) log(`Tracking contract: ${next.title}`, 'contract', next.title, { ...(c.giver && { giver: c.giver }), ...(c.total > 0 && { done: c.done, total: c.total }) });
  }

  #watchBalance(balance, now, context) {
    const added = []; const s = this.current;
    const settle = () => { const e = this.#settle(); if (e) added.push(e); };
    if (this.#change && Math.abs(now - this.#change.t) > JOIN_MS) settle(); // also when the clock was set back
    if (balance == null) return added;
    if (s.uecStart == null) { this.#record({ k: 'balance', t: now, balance }); return added; }
    const amount = balance - s.uecEnd;
    if (!amount) return added;
    if (this.#change && Math.sign(this.#change.amount) !== Math.sign(amount)) settle();
    if (this.#change) Object.assign(this.#change, { amount: this.#change.amount + amount, balance });
    else this.#change = { k: 'money', id: s.money.length + 1, t: now, amount, balance, ...context, ...(this.#universe && { u: this.#universe }) };
    s.uecEnd = balance;
    return added;
  }

  /** Writes the balance change that was waiting for more steps. */
  #settle() {
    const m = this.#change;
    if (!m) return null;
    this.#change = null;
    const ended = this.#ended && this.#ended.at >= m.t - NEAR_MS ? this.#ended : null;
    m.guess = m.amount < 0 ? 'purchase' : ended ? 'payout' : 'unknown';
    if (m.guess === 'payout') m.contract = ended.title;
    this.#record(m);
    return { t: m.t, text: moneyText({ ...m, label: null }) };
  }

  /** Adds an event to the timeline while a reading is taken in. */
  #tell = () => {};

  /** Adds to the running session, in memory and on disk. */
  #record(r) { fold(this.current, r); this.#store.append(this.current.id, [r]); }

  /** Play time comes with every reading, so it is written only when saving. */
  #play(r) {
    fold(this.current, r);
    const key = JSON.stringify([r.craft, r.contract, r.activity]);
    this.#unsaved.set(key, { ...r, ms: r.ms + (this.#unsaved.get(key)?.ms ?? 0) });
  }

  #begin(now) {
    // Only sessions near in time: one written with a wrong clock can lie far ahead.
    const last = this.sessions.filter((s) => Math.abs(now - s.endedAt) < RESUME_MS).reduce((a, b) => (a && a.endedAt > b.endedAt ? a : b), null);
    if (last && !last.imported) {
      try {
        this.current = this.#store.read(last.id);
        this.sessions = this.sessions.filter((s) => s !== last);
        return;
      } catch (err) { console.error(`The last session could not be continued: ${err.message}`); }
    }
    const start = { k: 'start', id: newId(now), t: now };
    this.current = fold(null, start);
    this.#store.append(start.id, [start]);
  }

  /** Closes the running session and saves. */
  finish() {
    if (!this.current) return;
    this.#settle();
    this.#watch?.finish();
    this.#saveStats();
    this.save();
    this.sessions = [...this.sessions, summary(this.current)].sort(byStart);
    this.#forget();
    this.#store.saveIndex(this.sessions);
    this.#store.emptyTrash();
  }
  #forget() {
    this.current = null;
    this.#last = 0;
    this.#craft = this.#place = this.#contract = this.#ended = this.#change = null;
    this.#stats = this.#watch = this.#universe = null;
    this.#unsaved.clear();
  }

  #saveStats() {
    const v = this.#stats?.take(); this.#statsAt = this.#last;
    if (v) this.#store.append(this.current.id, [{ k: 'stats', t: this.#last, v }]);
  }

  /** Writes the play time so far, and whatever could not be written before. Never throws. */
  save() {
    if (this.current && this.#unsaved.size) { this.#store.append(this.current.id, [...this.#unsaved.values()]); this.#unsaved.clear(); }
    if (this.current && Math.abs(this.#last - this.#statsAt) >= STATS_MS) this.#saveStats();
    this.#store.flush();
  }

  /** What the wallet and "This session" show, or null when no session is running. */
  totals() {
    if (!this.current) return null;
    const { uecStart, uecEnd, playedMs, deaths } = this.current;
    return { uecStart, uecEnd, playedMs, deaths };
  }

  /** The running session for the Live page: totals and the end of the timeline, money included. */
  live(count = 20) {
    const s = this.current;
    return s && { id: s.id, startedAt: s.startedAt, endedAt: s.endedAt, ...this.totals(), events: timeline(s, count, usualEvent) };
  }

  /* ---- for the page ---- */

  /** What the player chose to see on the page, see logbook-fields.js. */
  get view() { return this.#view.value; }
  setView(view) {
    try { return this.#view.set(cleanView(view)); } catch (err) { throw new Error(`That could not be saved: ${err.message}`); }
  }

  /** Summaries of every session, newest first, with the running one marked. */
  all() {
    return [...this.sessions, ...(this.current ? [{ ...summary(this.current), running: true }] : [])].sort((a, b) => byStart(b, a));
  }

  /** One session in full. */
  session(id) {
    if (this.current?.id === id) return this.current;
    if (!this.sessions.some((s) => s.id === id)) throw new Error('That session is not in the logbook.');
    try { return this.#store.read(id); } catch (err) {
      if (!err.damaged) throw new Error(`That session could not be opened: ${err.message}`);
      this.#store.setAside(id, err.message);
      this.sessions = this.sessions.filter((s) => s.id !== id);
      throw new Error('That session could not be read. Its file was kept in the damaged folder of the logbook.');
    }
  }

  setNote(id, text) {
    if (typeof text !== 'string' || text.length > MAX_NOTE) throw new Error(`A note can have up to ${MAX_NOTE} characters.`);
    return this.#edit(id, { k: 'note', t: Date.now(), text: text.trim() });
  }

  /** Says what a balance change really was. The guess stays in the file. A null label takes the correction back. */
  correct(id, entry, { label = null, note = '' } = {}) {
    if (label !== null && !LABELS.includes(label)) throw new Error('Choose payout, purchase, sale, transfer or other.');
    if (typeof note !== 'string' || note.length > 500) throw new Error('A note on a balance change can have up to 500 characters.');
    if (!this.session(id).money.some((m) => m.id === entry)) throw new Error('That balance change is not in this session.');
    return this.#edit(id, { k: 'fix', id: entry, t: Date.now(), label, note: note.trim() });
  }

  #edit(id, record) {
    const s = this.session(id);
    try { this.#store.appendNow(id, record); } catch (err) { throw new Error(`That could not be saved: ${err.message}`); }
    fold(s, record);
    if (s !== this.current) this.sessions = this.sessions.map((x) => (x.id === id ? summary(s) : x));
    return s;
  }

  /** Moves a session to the trash. Deleting the running one ends it; play goes on in a new one. */
  remove(id, now = Date.now()) {
    this.session(id);
    if (this.current?.id === id) this.finish();
    try { this.#store.remove(id, now); } catch (err) { throw new Error(`That session could not be deleted: ${err.message}`); }
    this.sessions = this.sessions.filter((s) => s.id !== id);
    this.#store.emptyTrash(now);
  }
  restore(id) {
    this.#store.restore(id);
    this.sessions = [...this.sessions, summary(this.#store.read(id))].sort(byStart);
  }
  trashed() { return this.#store.trashed().sort((a, b) => b.deletedAt - a.deletedAt); }

  /** Deletes all history for good, trash and backups included. */
  clear() {
    this.#forget();
    try { this.#store.clear(); } finally { this.sessions = this.#store.load().sort(byStart); } // a failure is reported, with what is left
  }
}

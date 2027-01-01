// The logbook on disk, under <data folder>/logbook/:
//   sessions/<id>.jsonl       one file per session; lines are only ever added
//   trash/<id>.<ms>.jsonl     deleted sessions, for 30 days; clock.json beside them, see watchClock in storage.js
//   damaged/                  files that could not be read, exactly as they were found
//   index.json                a copy of the summaries, so starting does not read every file; rebuilt when missing or old
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fold, summary } from './logbook-session.js';
import { watchClock } from './storage.js';

const ID = /^\d{8}-\d{6}-[0-9a-f]{6}$/;
const FILE = /^(\d{8}-\d{6}-[0-9a-f]{6})\.jsonl$/;
const TRASHED = /^(\d{8}-\d{6}-[0-9a-f]{6})\.(\d+)\.jsonl$/;
const INDEX_VERSION = 2; // raise it when summaries change shape
export const TRASH_MS = 30 * 24 * 60 * 60 * 1000;

/** Ids become file names, so nothing else may pass. */
export const isId = (id) => typeof id === 'string' && ID.test(id);
export const newId = (t, end = randomBytes(3).toString('hex')) => `${new Date(t).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}-${end}`;
const toText = (records) => records.map((r) => `${JSON.stringify(r)}\n`).join('');
const ls = (dir) => { try { return fs.readdirSync(dir); } catch (err) { if (err.code === 'ENOENT') return []; throw err; } };

/** Builds a session from its file. A last line cut short by a crash is ignored; any other fault means damage. */
export function parse(text, id) {
  const lines = text.split('\n'); const last = lines.pop();
  try { if (last) lines.push(JSON.stringify(JSON.parse(last))); } catch { /* cut short */ }
  try {
    const s = lines.reduce((all, line) => fold(all, JSON.parse(line)), null);
    if (s?.id !== id) throw new Error('it has no beginning');
    return s;
  } catch (err) { throw Object.assign(new Error(err.message), { damaged: true }); }
}

export class FileStore {
  damaged = 0;
  #dir; #waiting = new Map(); #stamps = new Map(); #tidy = new Set(); #keep = new Map(); #lastError = '';

  constructor(dir) { this.#dir = path.join(dir, 'logbook'); }

  #at(...parts) { return path.join(this.#dir, ...parts); }
  #file(id) { if (!isId(id)) throw new Error('That is not a session.'); return this.#at('sessions', `${id}.jsonl`); }
  #stamp(id) { const { size, mtimeMs } = fs.statSync(this.#file(id)); return `${size}-${mtimeMs}`; }
  has(id) { return fs.existsSync(this.#file(id)) || ls(this.#at('trash')).some((n) => TRASHED.exec(n)?.[1] === id); }

  /** Reads every session, from the index where that is still right. */
  load() {
    let index = {};
    try { const saved = JSON.parse(fs.readFileSync(this.#at('index.json'), 'utf8')); if (saved.v === INDEX_VERSION) index = saved.sessions ?? {}; } catch { /* rebuilt below */ }
    this.damaged = ls(this.#at('damaged')).length;
    const found = []; let read = 0;
    for (const name of ls(this.#at('sessions'))) {
      const id = FILE.exec(name)?.[1];
      if (!id) continue;
      try {
        const stamp = this.#stamp(id);
        if (stamp.startsWith('0-')) { fs.unlinkSync(this.#file(id)); continue; } // created, then the PC stopped
        const known = Object.hasOwn(index, id) && index[id].stamp === stamp;
        found.push(known ? index[id].summary : summary(this.read(id)));
        if (!known) read++;
        this.#stamps.set(id, stamp);
      } catch (err) {
        if (err.damaged) this.setAside(id, err.message);
        else console.error(`Logbook session ${id} could not be opened: ${err.message}`);
      }
    }
    if (read || Object.keys(index).length !== found.length) this.saveIndex(found);
    return found;
  }

  read(id) {
    let text = '';
    try { text = fs.readFileSync(this.#file(id), 'utf8'); } catch (err) { if (err.code !== 'ENOENT' || !this.#waiting.has(id)) throw err; }
    return (this.#waiting.get(id) ?? []).reduce(fold, text ? parse(text, id) : null);
  }

  /** Moves a file that cannot be read out of the way, unchanged. */
  setAside(id, why) {
    try {
      fs.mkdirSync(this.#at('damaged'), { recursive: true });
      const to = this.#at('damaged', `${id}.${Date.now()}.jsonl`);
      fs.renameSync(this.#file(id), to);
      this.damaged++;
      console.error(`A logbook session could not be read (${why}). Its file was kept as ${to}`);
    } catch (err) { console.error(`Logbook session ${id} could not be read, nor moved: ${err.message}`); }
  }

  /** Adds records. A full or locked disk must not stop the app: they wait here and flush() tries again. */
  append(id, records) {
    this.#waiting.set(id, [...(this.#waiting.get(id) ?? []), ...records]);
    this.flush(id);
  }
  /** Adds a record the user asked for: they are told when it cannot be saved. */
  appendNow(id, record) { this.#write(id); this.#add(id, [record]); }

  flush(only = null) {
    for (const id of only ? [only] : [...this.#waiting.keys()]) {
      try { this.#write(id); this.#lastError = ''; } catch (err) {
        if (err.message !== this.#lastError) console.error(`The logbook could not be saved, and will be tried again: ${err.message}`);
        this.#lastError = err.message;
      }
    }
  }
  #write(id) {
    const records = this.#waiting.get(id);
    if (!records) return;
    this.#add(id, records);
    this.#waiting.delete(id);
  }
  #add(id, records) {
    const file = this.#file(id);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.#mend(id, file);
    const size = fs.existsSync(file) ? fs.statSync(file).size : 0;
    try { fs.appendFileSync(file, toText(records), { mode: 0o600 }); } catch (err) {
      this.#keep.set(id, size); // some of it may have been written; it is cut off before the next try
      throw err;
    }
    this.#stamps.set(id, this.#stamp(id));
  }
  /** Makes sure a file ends with a whole line, so a new one never joins a line that was cut short. */
  #mend(id, file) {
    if (this.#keep.has(id)) { if (fs.existsSync(file)) fs.truncateSync(file, this.#keep.get(id)); this.#keep.delete(id); }
    if (this.#tidy.has(id)) return;
    if (fs.existsSync(file)) {
      const all = fs.readFileSync(file); const end = all.lastIndexOf(10) + 1; const rest = all.subarray(end).toString();
      if (rest) { let whole = true; try { JSON.parse(rest); } catch { whole = false; } if (whole) fs.appendFileSync(file, '\n'); else fs.truncateSync(file, end); }
    }
    this.#tidy.add(id);
  }

  /** Writes a finished session in one go: it is there completely or not at all. */
  put(id, records) {
    const file = this.#file(id);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, toText(records), { mode: 0o600, flush: true });
    fs.renameSync(`${file}.tmp`, file);
  }

  /** Only saves time at the next start, so a failure here is no loss. */
  saveIndex(list) {
    const sessions = {};
    for (const s of list) if (this.#stamps.has(s.id) && !this.#waiting.has(s.id)) sessions[s.id] = { stamp: this.#stamps.get(s.id), summary: s };
    try {
      fs.mkdirSync(this.#dir, { recursive: true });
      fs.writeFileSync(this.#at('index.json.tmp'), JSON.stringify({ v: INDEX_VERSION, sessions }), { mode: 0o600 });
      fs.renameSync(this.#at('index.json.tmp'), this.#at('index.json'));
    } catch (err) { console.error(`The logbook index could not be saved: ${err.message}`); }
  }

  /* ---- trash ---- */
  remove(id, now = Date.now()) {
    this.#write(id);
    fs.mkdirSync(this.#at('trash'), { recursive: true });
    fs.renameSync(this.#file(id), this.#at('trash', `${id}.${now}.jsonl`));
    this.#tidy.delete(id);
  }
  restore(id) {
    const name = isId(id) && ls(this.#at('trash')).find((n) => TRASHED.exec(n)?.[1] === id);
    if (!name) throw new Error('That session is no longer in the trash.');
    if (fs.existsSync(this.#file(id))) throw new Error('That session is already in the logbook.');
    fs.mkdirSync(this.#at('sessions'), { recursive: true });
    fs.renameSync(this.#at('trash', name), this.#file(id));
    this.#stamps.set(id, this.#stamp(id));
  }
  trashed() {
    return ls(this.#at('trash')).flatMap((n) => {
      const [, id, at] = TRASHED.exec(n) ?? [];
      try { return id ? [{ ...summary(parse(fs.readFileSync(this.#at('trash', n), 'utf8'), id)), deletedAt: Number(at) }] : []; } catch { return []; }
    });
  }
  emptyTrash(now = Date.now()) {
    try {
      const all = ls(this.#at('trash')).map((n) => TRASHED.exec(n)).filter(Boolean);
      if (!all.length) return;
      const file = this.#at('trash', 'clock.json'); let saved = null;
      try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* the first time */ }
      const { steady, ...clock } = watchClock(saved, now);
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(clock)); fs.renameSync(`${file}.tmp`, file);
      if (steady) for (const [n, , at] of all) if (now - at > TRASH_MS) fs.unlinkSync(this.#at('trash', n));
    } catch (err) { console.error(`The logbook trash could not be emptied: ${err.message}`); }
  }

  /** Removes all history: sessions, trash, damaged files, and what the first logbook left behind. */
  clear() {
    fs.rmSync(this.#dir, { recursive: true, force: true });
    const parent = path.dirname(this.#dir);
    for (const n of ls(parent)) if (n.startsWith('logbook.json')) fs.unlinkSync(path.join(parent, n));
    this.#waiting.clear(); this.#stamps.clear(); this.#tidy.clear(); this.#keep.clear();
    this.damaged = 0;
  }
}

/** The same, kept in memory only: for the demo. */
export class MemoryStore {
  damaged = 0;
  #all = new Map(); #trash = new Map();

  load() { return []; }
  read(id) { return this.#all.get(id).reduce(fold, null); }
  append(id, records) { this.#all.set(id, [...(this.#all.get(id) ?? []), ...records]); }
  appendNow(id, record) { this.append(id, [record]); }
  flush() {}
  saveIndex() {}
  setAside() {}
  remove(id, now = Date.now()) { this.#trash.set(id, { records: this.#all.get(id), now }); this.#all.delete(id); }
  restore(id) {
    if (!this.#trash.has(id)) throw new Error('That session is no longer in the trash.');
    this.#all.set(id, this.#trash.get(id).records); this.#trash.delete(id);
  }
  trashed() { return [...this.#trash.values()].map((x) => ({ ...summary(x.records.reduce(fold, null)), deletedAt: x.now })); }
  emptyTrash(now = Date.now()) { for (const [id, x] of this.#trash) if (now - x.now > TRASH_MS) this.#trash.delete(id); }
  clear() { this.#all.clear(); this.#trash.clear(); }
}

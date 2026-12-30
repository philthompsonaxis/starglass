// Brings the first logbook, one JSON file holding every session, into the new one. It can stop at any point and
// run again: a session's id is worked out from its contents, so it is never added twice.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { newId } from './logbook-store.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, other) => (isNum(v) ? v : other);

function toRecords(old, id) {
  const ships = Object.fromEntries(Object.entries(old.ships ?? {}).filter(([, ms]) => isNum(ms)));
  const events = (Array.isArray(old.events) ? old.events : []).filter((e) => isNum(e?.t) && typeof e.text === 'string');
  return [
    { k: 'start', id, t: old.startedAt, imported: true },
    ...events.map(({ t, text }) => ({ k: 'event', t, text })),
    {
      k: 'old', endedAt: num(old.endedAt, old.startedAt), playedMs: num(old.playedMs, 0), deaths: num(old.deaths, 0), ships,
      uecStart: num(old.uecStart, null), uecEnd: num(old.uecEnd, null), places: (Array.isArray(old.places) ? old.places : []).filter((p) => typeof p === 'string'),
    },
  ];
}

/** Returns how many sessions were added. */
export function importOld(dir, store, now = Date.now()) {
  const file = path.join(dir, 'logbook.json');
  if (!fs.existsSync(file)) return 0;
  let all;
  try {
    all = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(all)) throw new SyntaxError('not a list');
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err; // locked, say: leave it for the next start
    const backup = `${file}.unreadable-${now}`;
    fs.renameSync(file, backup);
    console.error(`The old logbook could not be read (${err.message}). Kept as ${backup}`);
    return 0;
  }
  const { good, added } = addOld(all, store);
  if (good < all.length) console.error(`${all.length - good} entries of the old logbook were not sessions. They are still in the backup.`);
  fs.renameSync(file, `${file}.imported-${now}`);
  return added;
}

/** Adds the sessions of a first logbook, given as its list. Returns { good, added }: how many were sessions, and how many were new. */
export function addOld(all, store, onAdded = () => {}) {
  const good = all.filter((s) => s && isNum(s.startedAt) && Math.abs(s.startedAt) < 8e15);
  const seen = new Map(); const ids = new Set(); let added = 0;
  for (const old of good) {
    const text = JSON.stringify(old); const nth = seen.get(text) ?? 0; seen.set(text, nth + 1);
    const id = newId(old.startedAt, createHash('sha256').update(`${nth} ${text}`).digest('hex').slice(0, 6));
    ids.add(id);
    if (store.has(id)) continue; // from a run that was interrupted
    const records = toRecords(old, id);
    store.put(id, records); added++;
    const back = store.read(id);
    if (back.events.length !== records.length - 2 || back.playedMs !== records.at(-1).playedMs) throw new Error(`session ${id} was not copied correctly`);
    onAdded(back);
  }
  const there = [...ids].filter((id) => store.has(id)).length;
  if (there !== good.length) throw new Error(`${good.length} sessions were expected, ${there} were copied`);
  return { good: good.length, added };
}

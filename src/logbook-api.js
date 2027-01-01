// The logbook's routes, for this PC only: none of them belong in REMOTE_API. See docs/CONTRACTS.md.
import { Download } from './api.js';
import { isId } from './logbook-store.js';
import { addUp, net, summary, timeline, moneyText } from './logbook-session.js';
import { EXPORTED } from '../public/logbook-fields.js';

const PAGE = 50;
const DAY = /^(\d{4})-(\d\d)-(\d\d)$/;

/** Midnight at the start of a day on this PC, or of the day after. */
function day(text, after = 0) {
  if (!text) return null;
  const [, y, m, d] = DAY.exec(text) ?? [];
  const t = y ? new Date(Number(y), Number(m) - 1, Number(d) + after).getTime() : NaN;
  if (!Number.isFinite(t)) throw new Error('Write dates as year-month-day.');
  return t;
}
const checked = (id) => { if (!isId(id)) throw new Error('That is not a session.'); return id; };
const names = (list) => [...new Set(list)].sort((a, b) => a.localeCompare(b));

/** The sessions that match the search and every filter. */
export function search(all, params) {
  const get = (k) => params.get(k) ?? '';
  const words = get('q').toLowerCase().split(/\s+/).filter(Boolean);
  const [ship, place, contract, shard] = [get('ship'), get('place'), get('contract'), get('shard')];
  const from = day(get('from')); const to = day(get('to'), 1);
  return all.filter((s) => {
    if (ship && !Object.hasOwn(s.ships, ship)) return false;
    if (place && !s.places.includes(place)) return false;
    if (contract && !Object.hasOwn(s.contracts, contract)) return false;
    if (shard && !s.shards.includes(shard)) return false;
    if ((from != null && s.endedAt < from) || (to != null && s.startedAt >= to)) return false;
    const text = [s.note, ...s.entryNotes, ...Object.keys(s.ships), ...s.places, ...Object.keys(s.contracts), ...s.shards, ...s.laws, ...s.jobs.map((j) => j.giver ?? '')].join('\n').toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/* ---- export ---- */
const iso = (t) => new Date(t).toISOString();
const local = (t) => { const d = new Date(t); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
/** Spreadsheets run text that begins like a formula, and game and note text can begin with anything. */
export function cell(v) {
  if (v == null) return '';
  if (typeof v === 'number') return String(v);
  let text = String(v);
  if (/^\s*[=+\-@＝＋－＠]|^[\t\r\n]/.test(text)) text = `'${text}`;
  return /[",;\r\n]|^\s|\s$/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
/** With a byte order mark, or Excel reads the text in the wrong alphabet. */
const csv = (rows) => `\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

/** The universe clock of the game, written as the game counts it. */
const clock = (u) => (u && Math.abs(u) < 8e15 ? { universeClock: iso(u) } : {});
/** What logbook-fields.js knows of a session, by its name and unit. Only what was recorded. */
const facts = (s) => { const all = summary(s); return Object.fromEntries(EXPORTED.map((f) => [f.header, f.raw(all)]).filter(([, v]) => v != null)); };

const asJson = (s) => ({
  id: s.id, startedAt: iso(s.startedAt), endedAt: iso(s.endedAt), playedMs: s.playedMs, importedFromFirstLogbook: s.imported, note: s.note,
  balanceAtStart: s.uecStart, balanceAtEnd: s.uecEnd, deaths: s.deaths, places: s.places,
  playedMsByCraft: s.ships, playedMsByContract: s.contracts, playedMsByActivity: s.activities,
  shards: s.shards, jurisdictions: s.laws, contractDetails: s.jobs, facts: facts(s),
  timeline: s.events.map((e) => ({ time: iso(e.t), text: e.text, ...(e.what && { kind: e.what }), ...clock(e.u) })),
  money: s.money.map((m) => ({
    id: m.id, time: iso(m.t), amount: m.amount, balance: m.balance, guess: m.guess, correction: m.label, note: m.note,
    contract: m.contract, craft: m.craft, activity: m.activity, place: m.place, ...clock(m.u),
  })),
});

export function logbookApi(logbook) {
  const full = (id) => { const s = logbook.session(checked(id)); return { ...s, sums: summary(s).sums, running: s === logbook.current, timeline: timeline(s) }; };
  /** Every session in full, oldest first. One that cannot be read is named, not passed over in silence. */
  const everything = () => {
    const sessions = []; const unreadable = [];
    for (const { id } of logbook.all().reverse()) try { sessions.push(logbook.session(id)); } catch { unreadable.push(id); }
    return { sessions, unreadable };
  };
  const file = (kind, ext, type, body) => new Download(`star-glass-${kind}-${local(Date.now()).slice(0, 10)}.${ext}`, type, body);

  return {
    // ?q= &ship= &place= &contract= &shard= &from=2026-12-01 &to=2026-12-31 &page=1
    'GET /api/logbook': (_, url) => {
      const all = logbook.all(); const found = search(all, url.searchParams);
      const pages = Math.max(1, Math.ceil(found.length / PAGE));
      const page = Math.min(pages, Math.max(1, Math.floor(Number(url.searchParams.get('page'))) || 1));
      return {
        sessions: found.slice((page - 1) * PAGE, page * PAGE).map(({ by, entryNotes, ...s }) => s), total: found.length, all: all.length, page, pages,
        totals: addUp(found), damaged: logbook.damaged, view: logbook.view,
        choices: { ships: names(all.flatMap((s) => Object.keys(s.ships))), places: names(all.flatMap((s) => s.places)), contracts: names(all.flatMap((s) => Object.keys(s.contracts))), shards: names(all.flatMap((s) => s.shards)) },
      };
    },
    'GET /api/logbook/session': (_, url) => full(url.searchParams.get('id')),
    // What the player chose to see: { list, session, timeline }, see public/logbook-fields.js
    'POST /api/logbook/view': (body) => logbook.setView(body),
    'POST /api/logbook/note': (body) => { logbook.setNote(checked(body.id), body.note); return full(body.id); },
    // { id, entry, label: payout | purchase | sale | transfer | other | null, note }
    'POST /api/logbook/correct': (body) => { logbook.correct(checked(body.id), body.entry, { label: body.label, note: body.note }); return full(body.id); },
    'POST /api/logbook/delete': (body) => { logbook.remove(checked(body.id)); return {}; },
    'POST /api/logbook/restore': (body) => { logbook.restore(checked(body.id)); return {}; },
    'GET /api/logbook/trash': () => logbook.trashed().map(({ id, startedAt, playedMs, deletedAt }) => ({ id, startedAt, playedMs, deletedAt })),
    'POST /api/logbook/clear': () => { logbook.clear(); return {}; },
    'GET /api/logbook/export.json': () => {
      const { sessions, unreadable } = everything();
      return file('logbook', 'json', 'application/json', JSON.stringify({ app: 'Star Glass', format: 1, exportedAt: iso(Date.now()), unreadable, sessions: sessions.map(asJson) }, null, 1));
    },
    'GET /api/logbook/sessions.csv': () => file('sessions', 'csv', 'text/csv; charset=utf-8', csv([
      ['Session', 'Started', 'Ended', 'Hours played', 'Balance at start', 'Balance at end', 'Net aUEC', 'Deaths', 'Vehicles', 'Places', 'Contracts', 'Note', ...EXPORTED.map((f) => f.header)],
      ...everything().sessions.map((s) => [s.id, local(s.startedAt), local(s.endedAt), Number((s.playedMs / 3.6e6).toFixed(2)), s.uecStart, s.uecEnd, net(s), s.deaths, Object.keys(s.ships).join('; '), s.places.join('; '), Object.keys(s.contracts).join('; '), s.note, ...((all) => EXPORTED.map((f) => f.raw(all)))(summary(s))]),
    ])),
    'GET /api/logbook/money.csv': () => file('money', 'csv', 'text/csv; charset=utf-8', csv([
      ['Session', 'Time', 'Amount', 'New balance', 'Description', 'Guess', 'Your correction', 'Contract', 'Vehicle', 'Activity', 'Place', 'Note'],
      ...everything().sessions.flatMap((s) => s.money.map((m) => [s.id, local(m.t), m.amount, m.balance, moneyText(m).split(':')[0], m.guess, m.label, m.contract, m.craft, m.activity, m.place, m.note])),
    ])),
  };
}

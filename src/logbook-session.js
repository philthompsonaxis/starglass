// What a session is. Its file holds one record per line, and a session is those records folded together in order,
// so the live session and one read back from disk are built by the same code.
//
// Records, by `k`:
//   start   {id, t, imported?}
//   event   {t, text, what?, name?, u?}   what: craft, place, contract, dead, and the kinds of logbook-watch.js. u: the universe clock
//           of the game. For a contract also giver, done and total
//   stats   {t, v}         sums, extremes and averages since the last one, see logbook-stats.js
//   time    {t, ms, craft, contract, activity}   play time since the last one
//   balance {t, balance}   the first balance the game sent
//   money   {id, t, amount, balance, guess, contract, craft, activity, place}
//   guess   {id, guess}    a better guess, once more was known
//   fix     {id, t, label, note}   what the user says it was; label null takes a correction back
//   note    {t, text}
//   old     {…}            the totals of a session from the first logbook

import { addStats, isStats, noStats } from './logbook-stats.js';

export const LABELS = ['payout', 'purchase', 'sale', 'transfer', 'other'];
const RATE_MS = 5 * 60 * 1000; // a rate per hour over less than this would mislead

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isTime = (v) => isNum(v) && Math.abs(v) < 8e15; // what a date can hold
const isName = (v) => v == null || typeof v === 'string';
/** Kinds of events that are also listed by name, and under which list. */
const LISTED = { shard: 'shards', law: 'laws', rules: 'modes' };
const need = (ok) => { if (!ok) throw new Error('a line has unexpected contents'); };
/** Adds to a named total. Names come from the game, so one may be called "constructor". */
const bump = (totals, name, n) => { totals[name] = (Object.hasOwn(totals, name) ? totals[name] : 0) + n; };

/** Adds one record to a session and returns it. The first record must be a start. */
export function fold(s, r) {
  if (!s) {
    need(r?.k === 'start' && typeof r.id === 'string' && isTime(r.t));
    return {
      id: r.id, startedAt: r.t, endedAt: r.t, imported: r.imported === true, playedMs: 0, uecStart: null, uecEnd: null, deaths: 0,
      ships: {}, places: [], contracts: {}, activities: {}, note: '', events: [], money: [],
      shards: [], laws: [], modes: [], jobs: [], counts: {}, stats: noStats(),
    };
  }
  need(r && typeof r === 'object');
  const reach = () => { need(isTime(r.t)); s.endedAt = Math.max(s.endedAt, r.t); };
  switch (r.k) {
    case 'event':
      need(typeof r.text === 'string' && isName(r.name)); reach();
      s.events.push({ t: r.t, text: r.text, ...(typeof r.what === 'string' && { what: r.what }), ...(r.name && { name: r.name }), ...(isNum(r.u) && { u: r.u }) });
      if (typeof r.what === 'string') bump(s.counts, r.what, 1);
      if (Object.hasOwn(LISTED, r.what ?? '') && r.name && !s[LISTED[r.what]].includes(r.name)) s[LISTED[r.what]].push(r.name);
      if (r.name && (r.what === 'contract' || r.what === 'progress')) {
        let job = s.jobs.find((j) => j.title === r.name); if (!job) s.jobs.push(job = { title: r.name, giver: null, done: null, total: null });
        if (typeof r.giver === 'string') job.giver = r.giver;
        if (isNum(r.done) && isNum(r.total)) Object.assign(job, { done: r.done, total: r.total });
      }
      if (r.what === 'craft') bump(s.ships, r.name, 0);
      if (r.what === 'contract') bump(s.contracts, r.name, 0);
      if (r.what === 'place' && !s.places.includes(r.name)) s.places.push(r.name);
      if (r.what === 'dead') s.deaths++;
      break;
    case 'time':
      need(isNum(r.ms) && isName(r.craft) && isName(r.contract) && isName(r.activity)); reach();
      s.playedMs += r.ms;
      if (r.craft) bump(s.ships, r.craft, r.ms);
      if (r.contract) bump(s.contracts, r.contract, r.ms);
      if (r.activity) bump(s.activities, r.activity, r.ms);
      break;
    case 'stats': need(isStats(r.v)); reach(); addStats(s.stats, r.v); break;
    case 'balance':
      need(isNum(r.balance)); reach();
      s.uecStart ??= r.balance; s.uecEnd = r.balance;
      break;
    case 'money': {
      need(isNum(r.amount) && isNum(r.balance) && isName(r.contract) && isName(r.craft) && isName(r.activity) && isName(r.place)); reach();
      const { k, ...entry } = r;
      s.money.push({ ...entry, label: null, note: '' });
      s.uecEnd = r.balance;
      break;
    }
    case 'guess': { const m = s.money.find((x) => x.id === r.id); if (m) m.guess = r.guess; break; }
    case 'fix': { const m = s.money.find((x) => x.id === r.id); if (m) { m.label = LABELS.includes(r.label) ? r.label : null; m.note = String(r.note ?? ''); } break; }
    case 'note': s.note = String(r.text ?? ''); break;
    case 'old':
      need(isTime(r.endedAt) && isNum(r.playedMs) && (r.ships == null || (typeof r.ships === 'object' && !Array.isArray(r.ships) && Object.values(r.ships).every(isNum))) && (r.places == null || (Array.isArray(r.places) && r.places.every((p) => typeof p === 'string'))) && [r.uecStart, r.uecEnd, r.deaths].every((v) => v == null || isNum(v)));
      for (const key of ['endedAt', 'playedMs', 'uecStart', 'uecEnd', 'deaths', 'ships', 'places']) s[key] = r[key] ?? s[key];
      break;
    default: // written by a newer version: leave it alone
  }
  return s;
}

/* ---- totals ---- */
const GROUPS = { contract: 'contracts', craft: 'ships', activity: 'activities' }; // how money names it, and where its time is
const empty = () => ({ income: 0, spending: 0, transfers: 0, unconfirmed: { income: 0, spending: 0 } });

/** Adds one balance change. Moving your own money is neither earning nor spending. */
function count(sum, m) {
  if (m.label === 'transfer') { sum.transfers += m.amount; return; }
  const side = m.amount > 0 ? 'income' : 'spending';
  sum[side] += Math.abs(m.amount);
  if (!m.label) sum.unconfirmed[side]++;
}
function merge(a, b) {
  for (const k of ['income', 'spending', 'transfers']) a[k] += b[k];
  for (const k of ['income', 'spending']) a.unconfirmed[k] += b.unconfirmed[k];
}

/** A session without its timeline and entries: what lists, filters, totals and the index need. */
export function summary(s) {
  const { events, money, ...rest } = s;
  const sums = empty(); const by = { contract: {}, craft: {}, activity: {} };
  for (const m of money) {
    count(sums, m);
    for (const g of Object.keys(GROUPS)) { const name = m[g] ?? ''; if (!Object.hasOwn(by[g], name)) by[g][name] = empty(); count(by[g][name], m); }
  }
  return { ...rest, entries: money.length, entryNotes: money.map((m) => m.note).filter(Boolean), sums, by };
}

export const net = (s) => (s.uecStart == null || s.uecEnd == null ? null : s.uecEnd - s.uecStart);

/** Totals over any number of summaries. In the groups, the name '' is time and money with no contract, craft or activity. */
export function addUp(list) {
  const all = { sessions: list.length, playedMs: 0, deaths: 0, net: 0, ...empty(), imported: 0 };
  const groups = Object.fromEntries(Object.keys(GROUPS).map((g) => [g, new Map()]));
  for (const s of list) {
    all.playedMs += s.playedMs; all.deaths += s.deaths; all.net += net(s) ?? 0;
    if (s.imported) { all.imported++; continue; } // from before earnings were recorded
    merge(all, s.sums);
    for (const [g, field] of Object.entries(GROUPS)) {
      const row = (name) => { if (!groups[g].has(name)) groups[g].set(name, { name, playedMs: 0, ...empty() }); return groups[g].get(name); };
      let rest = s.playedMs;
      for (const [name, ms] of Object.entries(s[field])) { row(name).playedMs += ms; rest -= ms; }
      row('').playedMs += Math.max(0, rest);
      for (const [name, sums] of Object.entries(s.by[g])) merge(row(name), sums);
    }
  }
  const rows = (m) => [...m.values()].filter((r) => r.playedMs || r.income || r.spending || r.transfers)
    .map((r) => ({ ...r, perHour: r.playedMs >= RATE_MS ? Math.round(r.income / (r.playedMs / 3.6e6)) : null }))
    .sort((a, b) => b.income - a.income || b.playedMs - a.playedMs);
  return { ...all, by: Object.fromEntries(Object.entries(groups).map(([g, m]) => [g, rows(m)])) };
}

/* ---- in words ---- */
const amountText = (n) => `${n > 0 ? '+' : '−'}${Math.abs(n).toLocaleString('en-US')} aUEC`;
/** How a balance change is told. A guess is always called likely. */
export const moneyText = (m) => {
  const name = (w) => w[0].toUpperCase() + w.slice(1);
  return `${m.label ? name(m.label) : m.guess === 'unknown' ? 'Balance change' : `Likely ${m.guess}`}: ${amountText(m.amount)}`;
};

/** Events and balance changes in order of time; the last `count` when given. Only the events for which `want` is true. */
export function timeline(s, count = 0, want = null) {
  // Something that had to last is written a little later than it began, so the end of the list is sorted before it is cut.
  const events = (want ? s.events.filter(want) : s.events).slice(count ? -count - 20 : 0);
  const all = [...events, ...s.money.slice(-count).map((m) => ({ t: m.t, text: moneyText(m), money: m.id, ...(isNum(m.u) && { u: m.u }) }))];
  return all.sort((a, b) => a.t - b.t).slice(-count);
}

// The Logbook page: sessions by day, one session in full, earnings, search, notes, sorting money, and export.
import { el, set, show, post, request } from './shared.js';
import { num, signed } from './format.js';
import { drawTimeline } from './logbook-timeline.js';
import { RANGES, datesOf, wordsFor } from './logbook-dates.js';
import { FACTS, STRIP, listFacts, longest, netOf, played, shortPlaces, shows } from './logbook-fields.js';
import { customWindow } from './logbook-custom.js';

const LABELS = { payout: 'Payout', purchase: 'Purchase', sale: 'Sale', transfer: 'Transfer', other: 'Other' };
const CHOICES = { up: ['payout', 'sale', 'transfer', 'other'], down: ['purchase', 'transfer', 'other'] };
const GROUPS = { contract: ['Contract', 'No contract'], craft: ['Vehicle', 'Not in a vehicle'], activity: ['Activity', 'No activity'] };
const ROWS = 12; // earnings shown before "Show all"
const TOAST_MS = 10000;
const CALM = 7; // up to this many facts of a session stand together without headings

const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const thisYear = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const anyYear = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
const dayKey = (t) => new Date(t).toDateString();
function dayName(t) {
  const now = new Date(); const before = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (dayKey(t) === now.toDateString()) return 'Today';
  if (dayKey(t) === before.toDateString()) return 'Yesterday';
  return (new Date(t).getFullYear() === now.getFullYear() ? thisYear : anyYear).format(t);
}
const plain = (word) => (word ? word[0].toUpperCase() + word.slice(1).replaceAll('_', ' ') : '');
const count = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const some = (all, max = 3) => (all.length > max ? `${all.slice(0, max).join(', ')} and ${all.length - max} more` : all.join(', '));

const button = (text, run, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = run; return b; };
const named = (node, name) => { node.setAttribute('aria-label', name); return node; };
const totalsOf = (pairs) => pairs.map(([name, value]) => { const d = el('div'); d.append(el('dt', '', name), el('dd', '', value)); return d; });
/** Buttons of which one is on. Returns the element and mark(key). */
function choice(name, options, run) {
  const node = named(el('div', 'ui-pick'), name); node.setAttribute('role', 'group');
  const all = Object.entries(options).map(([key, text]) => { const b = button(text, () => run(key)); b.dataset.key = key; return b; });
  node.append(...all);
  return { node, mark: (key) => { for (const b of all) b.setAttribute('aria-pressed', b.dataset.key === key); } };
}

async function get(path) {
  const res = await request(path); const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

/** Builds the page inside an empty element. Call refresh() each time it is opened. */
export function mountLogbook(host) {
  let data = null; let list = []; let pages = 1; // pages of the list shown so far
  let open = null; let view = 'sessions'; let group = 'contract'; let allRows = false;
  let chosen = null; // what the player chose to see
  let asked = 0; let fetching = 0; let typing; let toastTimer;
  const wide = matchMedia('(min-width:901px)');

  /* ---- the parts ---- */
  host.classList.add('ui-page', 'log');
  const title = el('h1', '', 'Logbook'); title.tabIndex = -1;
  const exports = el('details', 'log-export'); const links = el('div');
  for (const [text, path] of [['Everything (JSON)', 'export.json'], ['Sessions for a spreadsheet (CSV)', 'sessions.csv'], ['Money for a spreadsheet (CSV)', 'money.csv']]) {
    const a = el('a', '', text); a.href = `/api/logbook/${path}`; a.download = ''; a.onclick = () => { exports.open = false; }; links.append(a);
  }
  exports.append(el('summary', 'ui-main', 'Export'), links);
  const custom = customWindow({ view: () => chosen, async save(next) {
    const before = chosen; chosen = next; redraw();
    // One after another, so that the last one made is the last one saved.
    const mine = saving = saving.then(() => post('/api/logbook/view', next)).then(() => true, () => false);
    const ok = await mine; if (!ok && chosen === next) { chosen = before; redraw(); }
    return ok;
  } });
  let saving = Promise.resolve(true); let shown = null; // shown: draws the picked session again as it is chosen now
  const redraw = () => { if (data) drawDays(); shown?.(); };
  const customize = button('Customize', () => custom.open());
  // The line that opened it may have been drawn again, or be gone.
  custom.node.onclose = () => { const at = document.activeElement; if (!at || at === document.body || custom.node.contains(at)) (detail.querySelector('.log-hidden') ?? customize).focus(); };
  const head = el('div', 'ui-head'); head.append(title, customize, exports, el('p', '', 'Every session you play with Star Glass running, saved only on this PC.'));

  const damaged = el('p', 'ui-state warn log-damaged');
  const sums = el('dl', 'ui-totals'); const sumNote = el('p', 'ui-sub');
  const strip = el('div'); strip.append(sums, sumNote);

  const q = named(el('input'), 'Search the logbook'); q.type = 'search'; q.placeholder = 'Search names and notes';
  const select = (name) => named(el('select'), name); const date = () => { const i = el('input'); i.type = 'date'; return i; };
  const pick = { ship: select('Vehicle'), place: select('Place'), contract: select('Contract'), shard: select('Shard'), from: date(), to: date() };
  const dated = (text, input) => { const l = el('label', '', text); l.append(input); return l; };
  const clearButton = button('Clear filters', clearFilters, 'ui-quiet');
  const tools = named(el('div', 'ui-tools'), 'Filters'); tools.setAttribute('role', 'search');
  // The quick choices fill in the two dates; the filter itself only knows those.
  let range = 'all'; const ranges = choice('Dates', RANGES, (key) => { setRange(key); if (key === 'dates') pick.from.focus(); return filterChanged(); });
  const dates = el('div', 'log-dates'); dates.append(dated('From', pick.from), dated('To', pick.to));
  const rangeSaid = el('span'); const rangeBox = el('div', 'log-range'); rangeBox.append(rangeSaid, button('Show all dates', () => { setRange('all'); ranges.node.querySelector('[aria-pressed=true]').focus(); return filterChanged(); }, 'ui-quiet'));
  const when = el('div', 'log-when'); when.append(ranges.node, dates, rangeBox);
  tools.append(q, pick.ship, pick.place, pick.contract, pick.shard, clearButton, when);
  const views = choice('Show', { sessions: 'Sessions', earnings: 'Earnings' }, (key) => { view = key; draw(); });

  const days = el('div'); const more = button('Show older sessions', older, 'ui-quiet log-more');
  const left = el('div', 'ui-panel log-list'); left.append(days, more);
  const detail = named(el('article', 'ui-panel log-detail'), 'Session');
  const split = el('div', 'ui-split'); split.append(left, detail);
  const groups = choice('Group by', Object.fromEntries(Object.entries(GROUPS).map(([k, [text]]) => [k, text])), (key) => { group = key; allRows = false; drawEarnings(); });
  const earnings = el('div', 'ui-panel'); const earnHead = el('header'); const earnRows = el('ul', 'ui-rows'); const earnMore = button('Show all', () => { allRows = true; drawEarnings(); groups.node.querySelector('[aria-pressed=true]').focus(); }, 'ui-quiet log-more');
  earnHead.append(el('h2', '', 'Income per hour'), groups.node, el('p', '', 'Money counts towards what you were doing when it arrived. Transfers are left out. A rate needs five minutes of play.'));
  earnings.append(earnHead, earnRows, earnMore);
  const none = el('div', 'ui-panel ui-empty');

  const bin = el('details'); const binTitle = el('summary'); const binRows = el('ul', 'ui-rows'); bin.append(binTitle, binRows);
  const wipe = button('Delete the whole logbook', deleteAll, 'ui-danger');
  const foot = el('div', 'log-foot'); foot.append(bin, wipe);
  const toasts = el('div'); toasts.setAttribute('role', 'status');
  const dialog = el('dialog', 'ui-panel log-ask');
  host.replaceChildren(head, damaged, strip, tools, views.node, split, earnings, none, foot, toasts, dialog, custom.node);

  /* ---- telling and asking ---- */
  function hush() { clearTimeout(toastTimer); toasts.replaceChildren(); }
  /** A line at the bottom, with a way back when there is one. It waits while the pointer or keyboard is on it. */
  function say(text, undo = null) {
    hush();
    const t = el('div', 'ui-toast'); t.append(el('span', '', text));
    if (undo) t.append(button('Undo', () => { hush(); undo(); }));
    t.append(button('Close', () => { hush(); title.focus(); }, 'ui-quiet'));
    toasts.append(t);
    const wait = () => { toastTimer = setTimeout(() => (t.matches(':hover,:focus-within') ? wait() : hush()), TOAST_MS); };
    wait();
  }
  const attempt = async (run) => { try { return await run(); } catch (err) { say(err.message || 'That did not work. Is Star Glass still running?'); return null; } };
  /** Asks before something is lost. Resolves with true only when the user agrees. */
  const ask = (question, text, yes) => new Promise((done) => {
    const h = el('h2', '', question); h.id = 'log-ask'; dialog.setAttribute('aria-labelledby', h.id);
    const no = button('Cancel', () => dialog.close('no')); const row = el('div', 'ui-tools'); row.append(no, button(yes, () => dialog.close('yes'), 'ui-danger'));
    dialog.replaceChildren(h, el('p', '', text), row); dialog.returnValue = '';
    dialog.onclose = () => done(dialog.returnValue === 'yes');
    dialog.showModal(); no.focus();
  });

  /* ---- loading ---- */
  function setRange(key) {
    range = key; const made = datesOf(key); if (made) { pick.from.value = made.from; pick.to.value = made.to; }
    ranges.mark(key); show(dates, key === 'dates'); sayRange();
  }
  function sayRange() { const words = wordsFor({ from: pick.from.value, to: pick.to.value }); set(rangeSaid, words); show(rangeBox, words); }
  const noFilters = () => { q.value = ''; for (const p of Object.values(pick)) p.value = ''; setRange('all'); };
  const filtering = () => Boolean(q.value.trim() || Object.values(pick).some((p) => p.value));
  const address = (page) => {
    const params = new URLSearchParams({ page });
    if (q.value.trim()) params.set('q', q.value.trim());
    for (const [k, p] of Object.entries(pick)) if (p.value) params.set(k, p.value);
    return `/api/logbook?${params}`;
  };
  async function load() {
    setRange(range); // "Today" is another day when the page stays open past midnight
    const mine = ++asked; const got = new Map(); let last;
    for (let page = 1; page <= pages; page++) {
      last = await get(address(page));
      if (mine !== asked) return; // a slow answer to an earlier search is dropped
      for (const s of last.sessions) got.set(s.id, s);
      if (page >= last.pages) pages = last.pages;
    }
    const trash = await get('/api/logbook/trash');
    if (mine !== asked) return;
    chosen ??= last.view; data = { ...last, trash }; list = [...got.values()];
    draw();
    if (!open && list.length && wide.matches) await fetchSession(list[0].id); // never an empty right side
  }
  const reload = () => attempt(load);
  /** A session that is still running has moved on. The one in view is left alone while something in it is in use. */
  async function refresh(only = open) {
    await reload();
    const at = document.activeElement; const heading = at === detail.querySelector('h2');
    if (!open || open !== only || (detail.contains(at) && !heading)) return;
    if (await fetchSession(open) && heading) detail.querySelector('h2').focus({ preventScroll: true });
  }
  const LIVE_MS = 60000; // how often the time played is brought up to date when nothing else happens
  let seen; let seenAt = 0; let running = null;
  /** Called about every second with the running session, or null: keeps an open page up to date while playing. */
  function live(now) {
    const last = now?.events?.at(-1); const key = now ? [now.id, last?.t, last?.text, now.uecEnd, now.deaths].join() : '';
    const age = Date.now() - seenAt;
    if (key === seen ? !now || age < LIVE_MS : age < 2000) return;
    if (dialog.open || custom.node.open || exports.open || foot.contains(document.activeElement)) return; // tried again in a moment
    const was = running; const first = seen === undefined; running = now?.id ?? null; seen = key; seenAt = Date.now();
    if (!first) refresh(running ?? was);
  }
  async function older() {
    const before = list.length; pages++;
    await reload(); rowOf(list[before]?.id)?.focus();
  }
  function filterChanged() { pages = 1; return reload(); }
  function clearFilters() { noFilters(); q.focus(); return filterChanged(); }

  /* ---- drawing ---- */
  function options(node, first, names) {
    const now = node.value; const all = now && !names.includes(now) ? [now, ...names] : names; const key = JSON.stringify(all);
    if (node.dataset.key === key) return;
    node.dataset.key = key;
    node.replaceChildren(...['', ...all].map((n) => { const o = el('option', '', n || first); o.value = n; return o; }));
    node.value = now;
  }
  function draw() {
    const { totals: t, choices, trash } = data; const any = data.all > 0; const found = data.total > 0;
    options(pick.ship, 'Any vehicle', choices.ships); options(pick.place, 'Any place', choices.places); options(pick.contract, 'Any contract', choices.contracts);
    options(pick.shard, 'Any shard', choices.shards); show(pick.shard, choices.shards.length > 0 || pick.shard.value);
    show(damaged, data.damaged > 0);
    set(damaged, `${count(data.damaged, 'session file')} could not be read. Nothing was deleted: look in logbook\\damaged in your Star Glass data folder.`);
    show(exports, any); show(customize, any); show(tools, any); show(clearButton, found && filtering());
    show(strip, found); show(views.node, found); views.mark(view);
    show(split, found && view === 'sessions'); show(earnings, found && view === 'earnings'); show(none, !found);
    const unsorted = t.unconfirmed.income + t.unconfirmed.spending;
    sums.replaceChildren(...totalsOf([
      ['Sessions', num(t.sessions)], ['Played', played(t.playedMs)], ['Income, aUEC', num(t.income)], ['Spending, aUEC', num(t.spending)],
      ...(t.transfers ? [['Transfers, aUEC', signed(t.transfers)]] : []), ['Net change, aUEC', signed(t.net)], ['Unsorted', num(unsorted)],
    ]));
    set(sumNote, [
      unsorted ? `${count(unsorted, 'balance change is', 'balance changes are')} unsorted: ${t.unconfirmed.income} in income, ${t.unconfirmed.spending} in spending. The game does not say what they were for, so Star Glass only guesses.` : '',
      t.imported ? `${count(t.imported, 'older session')} without a list of earnings ${t.imported === 1 ? 'counts' : 'count'} only towards time and balance change.` : '',
    ].filter(Boolean).join(' '));
    none.replaceChildren(...(any
      ? [el('b', '', 'No matches'), el('span', '', 'No session fits this search and these filters.'), button('Clear filters', clearFilters)]
      : [el('b', '', 'No sessions yet'), el('span', '', 'Play with Star Glass running and your first session appears here: where you went, what you flew and what you earned. There is nothing to switch on.')]));
    drawDays(); drawEarnings();
    show(bin, trash.length > 0); set(binTitle, `Recently deleted (${trash.length})`);
    binRows.replaceChildren(...trash.map((s) => {
      const li = el('li'); const text = el('div', 'ui-grow', `${dayName(s.startedAt)}, ${time.format(s.startedAt)}`); const name = `${text.textContent}`;
      text.append(el('span', 'ui-sub', `${played(s.playedMs)} played. Deleted ${dayName(s.deletedAt).toLowerCase()}, kept for 30 days.`));
      li.append(text, named(button('Restore', () => bringBack(s.id)), `Restore ${name}`)); return li;
    }));
    show(wipe, any || trash.length > 0 || data.damaged > 0);
  }

  const rowOf = (id) => [...days.querySelectorAll('button')].find((b) => b.dataset.id === id);
  function drawDays() {
    const focused = days.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    const byDay = new Map();
    for (const s of list) { const k = dayKey(s.startedAt); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(s); }
    const cut = list.length < data.total; let left = byDay.size;
    days.replaceChildren(...[...byDay.values()].map((all) => {
      const box = el('section'); const h = el('h2', 'ui-day'); const nets = all.map(netOf).filter((n) => n != null); left--;
      h.append(el('span', '', dayName(all[0].startedAt)));
      if (nets.length && !(cut && left === 0)) h.append(el('span', '', `${signed(nets.reduce((a, b) => a + b, 0))} aUEC`)); // the last day may go on in what is not shown yet
      const rows = el('ul', 'ui-rows'); rows.append(...all.map(row)); box.append(h, rows); return box;
    }));
    mark(); if (focused) rowOf(focused)?.focus();
    show(more, cut);
  }
  function row(s) {
    const li = el('li'); const b = button('', () => openSession(s.id)); b.dataset.id = s.id;
    const text = el('span', 'ui-grow', some(longest(s.ships).map(([name]) => name), 2) || 'On foot');
    const on = (id) => shows(chosen, 'list', id);
    text.append(el('span', 'ui-sub', [time.format(s.startedAt), on('played') && played(s.playedMs), on('places') && shortPlaces(s)].filter(Boolean).join(' · ')));
    const more = listFacts(s, chosen); if (more.length) { const facts = el('span', 'ui-sub log-more-facts'); facts.append(...more.map((f) => el('span', '', f))); text.append(facts); }
    if (s.note && on('note')) text.append(el('span', 'ui-sub log-quote', s.note.split('\n')[0]));
    const side = el('span', 'ui-num', on('net') ? signed(netOf(s)) : ''); const unsorted = s.sums.unconfirmed.income + s.sums.unconfirmed.spending;
    if (s.running) side.append(el('span', 'ui-sub', 'Playing now')); else if (unsorted && on('unsorted')) side.append(el('span', 'ui-sub', `${num(unsorted)} unsorted`));
    b.append(text, side); li.append(b); return li;
  }
  const mark = () => { for (const b of days.querySelectorAll('button')) if (b.dataset.id === open) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); };

  function drawEarnings() {
    groups.mark(group);
    const rows = data.totals.by[group]; const shown = allRows ? rows : rows.slice(0, ROWS);
    earnRows.replaceChildren(...shown.map((r) => {
      const li = el('li'); const unsorted = r.unconfirmed.income + r.unconfirmed.spending;
      const text = el('div', 'ui-grow', r.name ? (group === 'activity' ? plain(r.name) : r.name) : GROUPS[group][1]);
      text.append(el('span', 'ui-sub', [`${played(r.playedMs)} played`, unsorted ? `${num(unsorted)} unsorted` : ''].filter(Boolean).join(' · ')));
      const side = el('div', 'ui-num', r.perHour == null ? 'No rate yet' : `${num(r.perHour)} aUEC per hour`); side.append(el('span', 'ui-sub', `Income ${num(r.income)} · Spending ${num(r.spending)}`));
      li.append(text, side); return li;
    }));
    show(earnMore, rows.length > shown.length); set(earnMore, `Show all ${num(rows.length)}`);
  }

  /* ---- one session ---- */
  async function fetchSession(id) {
    const mine = ++fetching; const s = await attempt(() => get(`/api/logbook/session?id=${encodeURIComponent(id)}`));
    if (mine !== fetching) return undefined; // another session was picked meanwhile
    if (!s) { if (open === id) closeSession(false); return null; }
    open = id; mark(); drawSession(s); return s;
  }
  async function openSession(id) {
    const s = await fetchSession(id);
    if (!s) return s === null ? reload() : undefined;
    host.classList.add('log-open');
    detail.scrollTop = 0; detail.querySelector('h2').focus({ preventScroll: true });
    if (!wide.matches) host.scrollIntoView();
  }
  function closeSession(focus = true) {
    const was = open; open = null; mark(); shown = null; host.classList.remove('log-open'); detail.replaceChildren(emptySide());
    if (focus) (rowOf(was) ?? title).focus();
  }
  const emptySide = () => { const d = el('div', 'ui-empty'); d.append(el('span', '', 'Pick a session to see its money and timeline.')); return d; };
  detail.append(emptySide());

  const about = (name, text) => { const d = el('div'); d.append(el('dt', '', name), el('dd', '', text)); return d; };
  function drawSession(s) {
    const h = el('h2', '', `${dayName(s.startedAt)}, ${time.format(s.startedAt)} to ${s.running ? 'now' : time.format(s.endedAt)}`); h.tabIndex = -1;
    const top = el('header'); top.append(button('Back to sessions', () => closeSession(), 'log-back'), h);
    const side = (up) => s.money.filter((m) => m.label !== 'transfer' && (m.amount > 0) === up).reduce((n, m) => n + Math.abs(m.amount), 0);
    const strip = el('dl', 'ui-totals');
    const on = (id) => shows(chosen, 'session', id); const facts = el('div', 'log-all'); const note = noteBox(s);
    const known = (group, want) => group.facts.filter((f) => STRIP.includes(f.id) === want && on(f.id)).map((f) => [f.name, f.id === 'net' ? signed(netOf(s)) : f.say(s)]).filter(([, text]) => text != null);
    const fill = (now) => {
      s = now; const income = { ...s, sums: { income: side(true), spending: side(false) } };
      const top = known(FACTS[0], true).map(([name, text]) => [name, name === 'Income' ? num(income.sums.income) : name === 'Spending' ? num(income.sums.spending) : text]);
      strip.replaceChildren(...totalsOf(top)); show(strip, top.length);
      // The usual few stand together without a heading. Each further group says what it is about.
      const groups = FACTS.map((g) => [g.group, known(g, false)]).filter(([, all]) => all.length); const plainly = groups.reduce((n, [, all]) => n + all.length, 0) <= CALM;
      facts.classList.toggle('log-grouped', !plainly);
      facts.replaceChildren(...(plainly ? [['', groups.flatMap(([, all]) => all)]] : groups).filter(([, all]) => all.length).flatMap(([name, all]) => { const dl = el('dl', 'log-facts'); dl.append(...all.map(([n, text]) => about(n, text))); return name && name !== FACTS[0].group ? [el('h3', 'ui-sub', name), dl] : [dl]; }));
      show(note, on('note')); show(body, on('note') || groups.length);
    };
    const body = el('div', 'ui-body'); body.append(facts, note); fill(s);

    const sorted = el('span', 'ui-state'); const moneyHead = el('h3', 'log-h', 'Money'); moneyHead.append(sorted);
    const lines = el('div', 'log-lines');
    const update = (now) => {
      fill(now); const left = s.money.filter((m) => !m.label).length;
      show(sorted, s.money.length > 0); sorted.className = `ui-state ${left ? 'warn' : 'good'}`; set(sorted, left ? `${num(left)} of ${num(s.money.length)} unsorted` : 'All sorted');
      drawTimeline(lines, s, chosen, (n) => button(`${count(n, 'more line')} hidden. Choose what to show`, () => custom.open('timeline'), 'ui-quiet log-hidden'));
      show(moneyHead, on('money')); show(moneyRows, on('money')); show(timeHead, on('timeline')); show(lines, on('timeline'));
    };
    const rows = el('ul', 'ui-rows'); rows.append(...s.money.map((m) => moneyRow(s.id, m, update)));
    const moneyRows = s.money.length ? rows : el('p', 'log-none', s.imported ? 'This session is from before balance changes were recorded.' : 'Your balance did not change.'); const timeHead = el('h3', 'log-h', 'Timeline');
    update(s); shown = () => update(s);
    const gone = button('Delete this session', () => removeSession(s), 'ui-danger'); const end = el('div', 'log-end'); end.append(gone);
    detail.replaceChildren(top, strip, body, moneyHead, moneyRows, timeHead, lines, end);
  }
  function noteBox(s) {
    const box = el('div', 'log-note'); const text = el('textarea', 'ui-field'); text.rows = 2; text.maxLength = 4000; text.value = s.note; text.placeholder = 'What do you want to remember?';
    const state = el('span', 'ui-sub'); state.setAttribute('role', 'status'); let saved = s.note;
    // Saved after a pause and on leaving the box, so a reload or another session never loses what was typed.
    let pause;
    text.onchange = async () => {
      clearTimeout(pause); const value = text.value.trim(); const before = saved;
      if (value === saved) return;
      saved = value;
      try { await post('/api/logbook/note', { id: s.id, note: value }); set(state, 'Saved'); reload(); } catch (err) { saved = before; set(state, err.message || 'Not saved. Is Star Glass still running?'); }
    };
    text.oninput = () => { set(state, 'Saves by itself'); clearTimeout(pause); pause = setTimeout(text.onchange, 1000); };
    const label = el('label', '', 'Note'); label.append(text); box.append(label, state);
    return box;
  }

  /** One balance change. Its category is a menu, saved at once; `update` gets the session as it is afterwards. */
  function moneyRow(id, m, update) {
    const li = el('li'); const what = `${signed(m.amount)} aUEC at ${time.format(m.t)}`;
    const about = (m.amount > 0 && m.contract) || m.place || 'Balance change'; const text = el('div', 'ui-grow', about); // a contract pays; it does not buy
    text.append(el('span', 'ui-sub', [time.format(m.t), m.craft, plain(m.activity), ...[m.contract, m.place].filter((x) => x !== about), `balance ${num(m.balance)}`].filter(Boolean).join(' · ')));
    const menu = named(el('select', 'ui-field'), `Category of ${what}`); menu.dataset.part = 'menu';
    const first = el('option', '', m.guess === 'unknown' ? 'Unsorted' : `Unsorted, likely ${m.guess}`); first.value = '';
    menu.append(first, ...CHOICES[m.amount > 0 ? 'up' : 'down'].map((l) => { const o = el('option', '', LABELS[l]); o.value = l; return o; })); menu.value = m.label ?? '';
    const save = async (label, note) => {
      const now = await attempt(() => post('/api/logbook/correct', { id, entry: m.id, label, note }));
      if (!now) { menu.value = m.label ?? ''; return; }
      const next = moneyRow(id, now.money.find((x) => x.id === m.id), update); const part = li.contains(document.activeElement) && document.activeElement.dataset.part;
      if (open === id && li.isConnected) { li.replaceWith(next); update(now); if (part) (next.querySelector(`[data-part=${part}]`) ?? next.querySelector('select')).focus(); }
      reload();
      return next;
    };
    const sort = async (label) => {
      if (!await save(label, m.note)) return;
      say(label ? `${signed(m.amount)} sorted as ${LABELS[label].toLowerCase()}.` : `${signed(m.amount)} is unsorted again.`, async () => {
        const back = await attempt(() => post('/api/logbook/correct', { id, entry: m.id, label: m.label, note: m.note }));
        if (back && open === id) { drawSession(back); [...detail.querySelectorAll('select')][back.money.findIndex((x) => x.id === m.id)]?.focus(); }
        reload();
      });
    };
    menu.onchange = () => sort(menu.value || null);
    const keys = el('div', 'log-keys'); keys.append(menu);
    if (!m.label && m.guess !== 'unknown') { const b = named(button('Confirm', () => sort(m.guess)), `Confirm ${m.guess}: ${what}`); b.dataset.part = 'confirm'; keys.append(b); }
    const note = named(el('input', 'ui-field'), `Note on ${what}`); note.type = 'text'; note.maxLength = 500; note.value = m.note; note.placeholder = 'Note'; note.dataset.part = 'note';
    note.onchange = () => save(m.label, note.value);
    const add = named(button('Add note', () => { add.replaceWith(note); note.focus(); }, 'ui-quiet'), `Add a note to ${what}`);
    keys.append(m.note ? note : add);
    li.append(text, el('span', 'ui-num', signed(m.amount)), keys); return li;
  }

  /* ---- deleting ---- */
  async function removeSession(s) {
    const parts = ['its timeline', s.money.length ? count(s.money.length, 'balance change') : '', s.note ? 'your note' : ''].filter(Boolean);
    const lost = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
    if (!await ask('Delete this session?', `You lose ${lost}. It stays under Recently deleted for 30 days, then it is gone for good.`, 'Delete session')) return;
    if (!await attempt(() => post('/api/logbook/delete', { id: s.id }))) return;
    closeSession(false); await reload();
    say('Session deleted.', () => bringBack(s.id)); toasts.querySelector('button').focus();
  }
  async function bringBack(id) {
    if (!await attempt(() => post('/api/logbook/restore', { id }))) return;
    await reload(); await openSession(id); say('Session restored.');
  }
  async function deleteAll() {
    if (!await ask('Delete the whole logbook?', `You lose ${count(data.all, 'session')} with every note and category, ${count(data.trash.length, 'recently deleted session')}, and the backup of any older logbook. This cannot be undone. Export first if you may want it later. Backups made on the Backup page are not touched, and still hold it.`, 'Delete everything')) return;
    const done = await attempt(() => post('/api/logbook/clear'));
    if (done) { closeSession(false); noFilters(); pages = 1; }
    await reload();
    if (done) { say('The logbook is empty.'); title.focus(); }
  }

  /* ---- input ---- */
  q.oninput = () => { clearTimeout(typing); typing = setTimeout(filterChanged, 250); };
  for (const p of Object.values(pick)) p.onchange = filterChanged;
  detail.onkeydown = (e) => { if (e.key === 'Escape' && open) { e.preventDefault(); document.activeElement?.blur(); closeSession(); } };
  exports.onkeydown = (e) => { if (e.key === 'Escape') { exports.open = false; exports.querySelector('summary').focus(); } };
  exports.addEventListener('focusout', (e) => { if (e.relatedTarget && !exports.contains(e.relatedTarget)) exports.open = false; });
  return { refresh: () => refresh(), live };
}

// The timeline of one session in the Logbook: each place, and what happened there, with a line icon for its kind.
import { el, svg } from './shared.js';
import { pageIcon } from './page-icons.js';
import { num } from './format.js';
import { clockTime, kindIdOf, shows } from './logbook-fields.js';

const BEGAN_MS = 60000;
const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const own = (d) => () => svg('svg', { viewBox: '0 0 24 24', class: 'ui-icon', 'aria-hidden': 'true' }, svg('path', { d }));
/** The icon of each kind. Its colour is in logbook.css, by the same name. The words beside it always say the same. */
const ICONS = {
  craft: () => pageIcon('hull'), place: () => pageIcon('place'), contract: () => pageIcon('contract'), hurt: () => pageIcon('health'),
  left: own('M14 4H6v16h8M10.500 12H20M16.500 8.500L20 12l-3.500 3.500'),
  in: own('M12 4v11M7.500 10.500L12 15l4.500-4.500M5 19.500h14'), out: own('M12 15V4M7.500 8.500L12 4l4.500 4.500M5 19.500h14'),
  transfer: own('M5 8h14M15.500 4.500L19 8l-3.500 3.500M19 16H5M8.500 12.500L5 16l3.500 3.500'),
  dead: own('M12 3.500a7 7 0 0 0-7 7c0 2.500 1.200 4.200 3 5.200v4.300h8v-4.300c1.800-1 3-2.700 3-5.200a7 7 0 0 0-7-7zM9.300 10.800h.01M14.700 10.800h.01M12 17v3'),
  person: own('M12 4a3.500 3.500 0 1 0 .01 0M5 20c0-4 3-6.500 7-6.500s7 2.500 7 6.500'),
  jump: () => pageIcon('quantum'), warn: own('M12 4L3 20h18zM12 10v5M12 17.500h.01'), hull: () => pageIcon('hull'), shields: () => pageIcon('shields'), hit: () => pageIcon('hull'), body: () => pageIcon('health'),
  land: own('M4 19.500h16M12 4v11M7.500 10.500L12 15l4.500-4.500'), off: own('M4 19.500h16M12 15V4M7.500 8.500L12 4l4.500 4.500'), law: own('M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z'),
  work: () => pageIcon('systems'), progress: () => pageIcon('checklists'), server: own('M4 5h16v6H4zM4 13h16v6H4zM7.500 8h.01M7.500 16h.01'),
  other: own('M12 11a1 1 0 1 0 .01 0'),
};

/** What a balance change was, as a sentence. A guess always says "likely". */
export function moneySentence(m) {
  const sum = `${num(Math.abs(m.amount))} aUEC`; const up = m.amount > 0; const job = m.contract ? ` for ${m.contract}` : '';
  switch (m.label) {
    case 'payout': return `Received ${sum}${job}`;
    case 'purchase': return `Bought something for ${sum}`;
    case 'sale': return `Sold something for ${sum}`;
    case 'transfer': return up ? `Received a transfer of ${sum}` : `Transferred ${sum}`;
    case 'other': return `Balance ${up ? 'rose' : 'fell'} by ${sum}`;
    default: return m.guess === 'payout' ? `Likely received ${sum}${job}` : m.guess === 'purchase' ? `Likely bought something for ${sum}` : `Balance ${up ? 'rose' : 'fell'} by ${sum}, reason unknown`;
  }
}

const WORDS = { Died: 'dead', Incapacitated: 'hurt', Spawned: 'person', Respawned: 'person' };
const BEGINS = [['Arrived: ', 'place'], ['Took control of ', 'craft'], ['Left the controls of ', 'left'], ['Tracking contract: ', 'contract']];
const WHATS = { jump: 'jump', missile: 'warn', hit: 'hit', shields: 'shields', hull: 'hull', body: 'body', landed: 'land', takeoff: 'off', crime: 'law', law: 'law', zone: 'law', seat: 'person', work: 'work', progress: 'progress', closed: 'progress', task: 'progress', shard: 'server', rules: 'server' };
/** The kind of a line. The first logbook saved words only, but src/logbook.js always writes them the same way. */
export function kindOf(text, money = null, what = '') {
  if (Object.hasOwn(WHATS, what)) return WHATS[what];
  if (money) return money.label === 'transfer' ? 'transfer' : money.amount > 0 ? 'in' : 'out'; // moving your own money is neither good nor spent
  return Object.hasOwn(WORDS, text) ? WORDS[text] : BEGINS.find(([start]) => text.startsWith(start))?.[1] ?? 'other';
}

/** The timeline in stays: each place, when it was reached, and what happened there. wanted(e) says which lines to have. */
export function stays(s, wanted = () => true) {
  const all = [{ place: null, t: null, lines: [] }];
  for (const e of s.timeline.filter(wanted)) {
    const place = !e.money && /^Arrived: (.+)$/s.exec(e.text)?.[1];
    if (place) {
      // The first place is where the session began, so what came just before belongs to it. It then has no time of its own.
      const first = all.length === 1 && !all[0].place && all[0].lines[0];
      if (first === undefined || (first && e.t - first.t < BEGAN_MS)) Object.assign(all[0], { place, t: first ? s.startedAt : e.t, u: e.u }); else all.push({ place, t: e.t, u: e.u, lines: [] });
      continue;
    }
    const money = e.money ? s.money.find((m) => m.id === e.money) : null;
    all.at(-1).lines.push({ t: e.t, u: e.u, money: e.money, kind: kindOf(e.text, money, e.what), text: money ? moneySentence(money) : e.text.replace(/^Tracking contract: /, 'Started tracking ') });
  }
  return all.filter((x) => x.place || x.lines.length);
}

const row = (tag, kind, t, ...words) => {
  const node = el(tag, 'log-event'); node.dataset.kind = kind; const when = el('time');
  if (t != null) { when.textContent = time.format(t); when.dateTime = new Date(t).toISOString(); }
  const mark = el('span', 'log-mark'); mark.append(ICONS[kind]()); const text = el('div'); text.append(...words);
  node.append(when, mark, text); return node;
};
/** view: what the player chose, see logbook-fields.js. more(count): makes the line that says how many are hidden. */
export function drawTimeline(node, s, view = null, more = null) {
  const wanted = (e) => { const id = kindIdOf(e); return id === null || shows(view, 'timeline', id); };
  const all = stays(s, wanted); const hidden = s.timeline.filter((e) => !wanted(e)).length;
  const clock = (u) => { const at = shows(view, 'timeline', 'universe') && clockTime(u); return at ? [el('span', 'ui-sub', `Universe clock ${at}`)] : []; };
  node.replaceChildren(...(all.length ? all.map((x) => {
    const box = el('section'); const came = x.t !== s.startedAt; // the session may have begun here
    if (x.place) box.append(row('div', 'place', came ? x.t : null, el('h4', '', x.place), ...(came ? [el('span', 'ui-sub', 'Arrived')] : []), ...clock(x.u)));
    if (x.lines.length) { const ol = el('ol'); ol.append(...x.lines.map((l) => row('li', l.kind, l.t, l.text, ...clock(l.u)))); box.append(ol); }
    return box;
  }) : [el('p', 'log-none', hidden ? 'Every line of this session is hidden.' : 'Nothing was recorded.')]));
  if (hidden && more) node.append(more(hidden));
}

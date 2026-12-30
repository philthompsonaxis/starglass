// Mobi-Glass: your vitals, tracked contract and wallet, for when you are out of the ship.
// Shown when it has a screen to itself; a full cockpit uses the shorter list in mfd.js.
import { el, set, show, clamp } from './shared.js';
import { DASH, num, pct, signed, clock } from './format.js';
import { icon } from './icons.js';
import { tiles } from './compass.js';
import { BODY as LIMIT, RADIATION, low } from './limits.js';

const VITALS = [['Health', 'health'], ['Oxygen', 'oxygen'], ['Food', 'hunger'], ['Water', 'thirst']];

// Tiles: label, then read(reading, session) => [value, note, needs attention]
const degrees = (v, d) => (v == null ? DASH : `${num(v, d)}°`);
export const BODY = [
  ['Heart rate', (f) => [num(f.vitals?.heartRate), 'bpm']],
  ['Body', (f) => { const t = f.vitals?.bodyTemperature; const note = t == null ? '' : t < LIMIT.cold ? 'Too cold' : t > LIMIT.hot ? 'Too hot' : 'Normal'; return [degrees(t, 1), note, note.startsWith('Too')]; }],
  ['Outside', (f) => [degrees(f.outside?.temperature), 'Celsius']],
  ['Air', (f) => { const safe = f.outside?.breathable; return safe == null ? [DASH, ''] : safe ? ['Safe', 'Helmet optional'] : ['Unsafe', 'Keep helmet on', true]; }],
  ['Radiation', (f) => { const r = f.outside?.radiation; return r == null ? [DASH, ''] : [r > RADIATION ? 'High' : 'Low', num(r, 2), r > RADIATION]; }],
  ['CrimeStat', (f) => { const c = f.me?.crime; return c == null ? [DASH, ''] : c > 0 ? [String(c), 'Wanted', true] : ['None', 'Clear']; }],
];
export const JOB = [
  ['Objectives', ({ contract: c }) => (c ? [`${num(c.done)} of ${num(c.total)}`, 'done'] : [DASH, ''])],
  ['Time left', ({ contract: c, time }) => (!c ? [DASH, ''] : c.endsAt == null ? ['No limit', ''] : [clock(Math.max(0, (c.endsAt - (time ?? Date.now())) / 1000)), ''])],
];
const net = (s) => (s?.uecStart == null || s.uecEnd == null ? null : s.uecEnd - s.uecStart);
export const MONEY = [
  ['This session', (f, s) => [signed(net(s)), 'aUEC, spending included']],
  ['Per hour', (f, s) => (net(s) == null ? [DASH, ''] : s.playedMs < 3e5 ? [DASH, 'After 5 minutes'] : [signed(Math.round(net(s) / (s.playedMs / 3.6e6))), 'aUEC'])],
  ['Played', (f, s) => [s ? clock(s.playedMs / 1000) : DASH, 'this session']],
  ['Deaths', (f, s) => [num(s?.deaths), 'this session']],
];

export function vitals(body = true) {
  const node = el('div', 'pane vitals'); const bars = el('div', 'vbars'); const facts = tiles(BODY);
  const ups = VITALS.map(([label, key]) => {
    const n = el('div', 'vbar'); const v = el('b'); const track = el('i');
    n.append(icon(label), el('span', '', label), v, track); bars.append(n);
    return (f) => { const r = f?.vitals?.[key]; set(v, r == null ? DASH : `${pct(r)}%`); track.style.setProperty('--v', clamp(r)); n.classList.toggle('hot', low(key, r)); };
  });
  node.append(bars, ...(body ? [facts.node] : []));
  return { node, update: (f) => { ups.forEach((u) => u(f)); facts.update(f); } };
}
export function contract() {
  const node = el('div', 'pane job'); const giver = el('span', 'giver'); const title = el('h3'); const cap = el('small', 'cap', 'Current objective'); const goal = el('p'); const track = el('i', 'track'); const facts = tiles(JOB);
  node.append(giver, title, cap, goal, track, facts.node);
  return { node, update(f) {
    const c = f?.contract;
    set(title, c ? c.title || 'Untitled contract' : f ? 'No contract tracked' : ''); set(giver, c?.giver ?? '');
    set(goal, !f ? '' : c ? c.objective ?? DASH : 'Track one in your mobiGlas and it shows here.');
    show(cap, c); show(track, c); show(facts.node, c);
    track.style.setProperty('--v', c?.total ? c.done / c.total : 0);
    facts.update(f);
  } };
}
export function wallet() {
  const node = el('div', 'pane wallet'); const sum = el('b', 'sum'); const facts = tiles(MONEY);
  node.append(el('small', 'cap', 'Balance'), sum, facts.node);
  return { node, update(f, s) { const v = f?.me?.balance; set(sum, v == null ? DASH : `${num(v)} aUEC`); facts.update(f, s); } };
}

/** Where you are: the place, a sign while weapons are off, and whose law it is. */
export function where() {
  const node = el('div', 'where'); const place = el('b'); const tag = el('em', '', 'No weapons'); const law = el('span'); node.append(place, tag, law);
  return { node, update(f) { const me = f?.me; set(place, me?.place ?? (f ? 'Unknown location' : '')); set(law, me?.law ?? ''); show(tag, Boolean(me?.armistice)); } };
}

/** keys: ready-made buttons, each { node, update, action }. picked(tab) is told which tab was opened. */
export function mobiGlass(keys, wanted, picked) {
  const node = el('div', 'mobi'); const strip = el('div', 'mtabs'); const top = where(); const pad = el('div', 'pad');
  const panes = { Vitals: vitals(), Contract: contract(), Wallet: wallet() };
  const open = (t) => { for (const [k, p] of Object.entries(panes)) show(p.node, k === t); for (const b of strip.children) b.setAttribute('aria-pressed', b.textContent === t); };
  strip.append(...Object.keys(panes).map((t) => { const b = el('button', '', t); b.onclick = () => { open(t); picked(t); }; return b; }));
  open(panes[wanted] ? wanted : 'Vitals');
  for (const k of keys) { k.node.prepend(icon(k.action)); pad.append(k.node); }
  node.append(strip, top.node, ...Object.values(panes).map((p) => p.node), pad);
  return { node, update(f, alert, session) {
    top.update(f);
    for (const p of Object.values(panes)) p.update(f, session);
    keys.forEach((k) => k.update(f));
  } };
}

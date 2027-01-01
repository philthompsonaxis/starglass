import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from './lib/page.js';
import { Logbook, logbookApi } from '../src/logbook.js';
import { datesOf, wordsFor } from '../public/logbook-dates.js';
import { drawTimeline, kindOf, moneySentence, stays } from '../public/logbook-timeline.js';

const T0 = 1_800_000_000_000; let seq = 0;
const at = ({ balance = 1000, contract = null, craft = null, place = 'Area18', events = [] } = {}) => ({ seq: ++seq, state: 'playing', playing: true, me: { balance, mode: 'flight', place }, craft: craft && { kind: 'ship', className: null, name: craft }, contract, events });

test('every line the logbook writes gets its own kind', () => {
  const log = new Logbook(null, T0); const job = { id: 'a', title: 'Died', done: 0, total: 2 }; // a contract may be called anything
  [{ events: ['spawn'] }, { craft: 'Cutlass Black' }, { craft: 'Cutlass Black', contract: job }, { craft: 'Cutlass Black', contract: job, place: 'Daymar' }, { contract: job, place: 'Daymar' }, { contract: job, place: 'Daymar', events: ['downed'] }, { contract: job, place: 'Daymar', events: ['dead'] }, { contract: job, place: 'Daymar', events: ['respawn'] }].forEach((r, i) => log.absorb(at(r), T0 + i * 1000));
  const s = logbookApi(log)['GET /api/logbook/session']({}, new URL(`http://x/?id=${log.current.id}`)); const [first, second] = stays(s);
  assert.deepEqual([first.place, ...first.lines.map((l) => l.kind)], ['Area18', 'person', 'craft', 'contract']); assert.equal(first.lines[2].text, 'Started tracking Died');
  assert.deepEqual([second.place, ...second.lines.map((l) => l.kind)], ['Daymar', 'left', 'hurt', 'dead', 'person']);
  assert.equal(kindOf('Something of a newer version'), 'other'); assert.equal(kindOf('constructor'), 'other');
});
test('money is told by its direction, and moving your own is neither', () => {
  assert.equal(kindOf('', { amount: 5, label: null }), 'in'); assert.equal(kindOf('', { amount: -5, label: 'purchase' }), 'out'); assert.equal(kindOf('', { amount: 5, label: 'transfer' }), 'transfer');
  assert.equal(moneySentence({ amount: 85000, label: null, guess: 'payout', contract: 'A bounty' }), 'Likely received 85,000 aUEC for A bounty');
});
test('the timeline keeps its words beside each icon, in order of time', () => {
  openPage(); const min = 60000; const s = (first) => ({ startedAt: T0, money: [], timeline: [{ t: T0, text: 'Spawned' }, { t: T0 + first, text: 'Arrived: Lorville' }, { t: T0 + 20 * min, text: 'Died' }] });
  const node = document.createElement('div'); drawTimeline(node, s(5000)); const lines = node.querySelectorAll('.log-event');
  assert.deepEqual(lines.map((l) => l.dataset.kind), ['place', 'person', 'dead']); assert.ok(lines.every((l) => l.querySelector('svg')?.getAttribute('aria-hidden') === 'true')); assert.match(lines[2].textContent, /Died$/); assert.equal(lines[0].textContent, 'Lorville');
  drawTimeline(node, s(10 * min)); assert.deepEqual(node.querySelectorAll('.log-event').map((l) => l.dataset.kind), ['person', 'place', 'dead'], 'a place reached later comes later');
  drawTimeline(node, { startedAt: T0, money: [], timeline: [] }); assert.equal(node.textContent, 'Nothing was recorded.');
});
test('the quick dates are days of the calendar, today included', () => {
  const now = new Date(2027, 2, 2, 0, 30); // just past midnight, early in a month
  assert.deepEqual(datesOf('today', now), { from: '2027-03-02', to: '' }); assert.deepEqual(datesOf('week', now), { from: '2027-02-24', to: '' }); assert.deepEqual(datesOf('month', now), { from: '2027-02-01', to: '' });
  assert.deepEqual(datesOf('all', now), { from: '', to: '' }); assert.equal(datesOf('dates', now), null);
});
test('the dates in use are said in words', () => {
  const now = new Date(2027, 2, 2, 12); const words = (from, to = '') => wordsFor({ from, to }, now);
  assert.equal(words(''), ''); assert.match(words('2027-03-02'), /^Only /); assert.match(words('2027-02-24'), /^Since .*24/); assert.match(words('', '2027-02-24'), /^Up to /); assert.match(words('2027-02-01', '2027-02-24'), / to /); assert.match(words('2027-02-24', '2027-02-01'), /nothing fits/);
});

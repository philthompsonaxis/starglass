// The quick date choices of the Logbook. They only fill in the two dates the filter works with, as year-month-day on this PC.
export const RANGES = { today: 'Today', week: '7 days', month: '30 days', all: 'All', dates: 'Choose dates' };
const DAYS = { today: 1, week: 7, month: 30 }; // today is one of them

const two = (n) => String(n).padStart(2, '0');
const written = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
/** The dates of a quick choice, { from, to }; null for "Choose dates", which are the player's own. */
export function datesOf(range, now = new Date()) {
  if (range === 'dates') return null;
  // By the calendar and not by hours: a day can have 23 or 25 of them.
  return { from: DAYS[range] ? written(new Date(now.getFullYear(), now.getMonth(), now.getDate() - DAYS[range] + 1)) : '', to: '' };
}

const named = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
const say = (text) => { const [y, m, d] = text.split('-').map(Number); return named.format(new Date(y, m - 1, d)); };
/** What the dates let through, in words. Empty when they let everything through. */
export function wordsFor({ from, to }, now = new Date()) {
  if (from && to && from > to) return 'The first date is after the last, so nothing fits.';
  if (from && from === (to || written(now))) return `Only ${say(from)}`;
  return from && to ? `${say(from)} to ${say(to)}` : from ? `Since ${say(from)}` : to ? `Up to ${say(to)}` : '';
}

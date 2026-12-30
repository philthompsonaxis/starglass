// What the Live page says about a reading, apart from drawing it. A missing reading gives null, never a made-up number.
import { DASH, num, speed, distance } from './format.js';
import { level } from './limits.js';

/** A number with its unit, or a dash when it was not sent. */
export const unit = (v, name, digits = 0) => { const n = num(v, digits); return n === DASH ? DASH : `${n}${name}`; };

/** A speed and its unit, as the touch screens show it: m/s for a ship, km/h for a ground or hover vehicle. */
export function speedOf(ms, kind) {
  if (num(ms) === DASH) return [DASH, ''];
  if (kind === 'ground' || kind === 'hover') return [speed(ms), 'km/h'];
  if (Math.abs(ms) < 1e4) return [num(ms), 'm/s'];
  const [n, u] = distance(ms).split(' ');
  return [n, `${u}/s`];
}

/** What the player is in, for the title of the page. */
export function titleOf({ vehicle, craft, me }) {
  if (vehicle) return vehicle.name ?? 'Your vehicle';
  if (craft) return craft.name ?? 'Your vehicle';
  return { foot: 'On foot', eva: 'In space, outside a ship', seat: 'In a seat' }[me?.on] ?? 'In the game';
}

/** Says what the game leaves out, or '' when nothing is missing as a whole. */
export function gapOf({ vehicle, craft, me }) {
  if (vehicle) return '';
  if (craft) return `The game sends no speed, fuel, shields or hull for ${craft.className ? 'this ground vehicle' : 'this vehicle, as for ground vehicles'}. What it does send is below.`;
  return me?.on === 'seat' ? 'The game sends no vehicle readings for this seat. They appear when you take the controls of a ship.' : '';
}

/** Short facts about where you are and how the ship is set: [mark, words]. A mark only for what needs care. */
export function factsOf({ vehicle: v, me }) {
  const m = v?.master;
  return [
    m?.mode && ['', `${{ navigation: 'NAV mode', scm: 'SCM mode', stealth: 'Stealth mode' }[m.mode] ?? m.mode}${m.ready ? '' : ', switching'}`],
    v?.landed && ['', 'Landed'],
    me?.armistice && ['', 'Armistice zone'],
    me?.law && ['', me.law],
    me?.crime != null && (me.crime > 0 ? ['bad', `CrimeStat ${me.crime}`] : ['', 'No CrimeStat']),
  ].filter(Boolean);
}

/** Levels in one strip, the ones you would act on first at the front: [name, value, name in limits.js]. */
export function levelsOf({ vehicle: v, vitals: b }) {
  const all = v
    ? [['Shields', v.shields?.level, 'shields'], ['Hull', v.hull, 'hull'], ['Hydrogen', v.hydrogen, 'hydrogen'], ['Quantum fuel', v.quantumFuel, 'quantumFuel'], ['Boost', v.boost?.reserves, 'boost']]
    : bodyLevels(b);
  return all.filter(([, value]) => value != null);
}
export const bodyLevels = (b) => [['Health', b?.health, 'health'], ['Oxygen', b?.oxygen, 'oxygen'], ['Food', b?.hunger, 'hunger'], ['Water', b?.thirst, 'thirst']].filter(([, value]) => value != null);
/** [mark, word] for a level. No word when nothing is wrong. */
export const judge = (limit, value) => ({ crit: ['bad', 'Low'], warn: ['warn', 'Reduced'] }[level(limit, value)] ?? ['', '']);

const RATE_FROM = 5 * 60000; // an hourly rate from a few minutes of play is noise
/** { net, perHour, playedMs, balance }, each null when not known. */
export function moneyOf(session, balance) {
  const net = session?.uecStart == null || session.uecEnd == null ? null : session.uecEnd - session.uecStart;
  const playedMs = session?.playedMs ?? null;
  return { net, perHour: net != null && playedMs > RATE_FROM ? Math.round(net / (playedMs / 3.6e6)) : null, playedMs, balance: balance ?? null };
}

/** What stands in place of the numbers: { title, text, setup } when there is nothing live to show, else null. */
export function emptyOf({ status, quiet, reading }) {
  if (status.state !== 'connected') {
    if (status.state === 'idle') return { title: 'Not connected to the game', text: 'Your ship, your health and your session appear here while you play. Connect once, and Star Glass finds the game by itself after that.', setup: true };
    if (status.state === 'connecting') return { title: 'Connecting to the game', text: 'This takes a moment.', setup: true };
    if (status.state === 'refused') return { title: 'The passphrase was refused', text: 'Copy it again from the game options and enter it on the Connection page.', setup: true };
    if (status.state === 'retrying') return { title: 'Waiting for the game', text: `Start Star Citizen. Your readings appear here by themselves. ${status.message ?? ''}`.trim(), setup: true };
    return { title: 'Star Glass stopped', text: status.message || 'Start it again, then this page carries on by itself.', setup: false };
  }
  if (quiet) return { title: 'The game has gone quiet', text: 'It is connected but has sent nothing for a few seconds, so the last numbers were taken down. They return with the next reading.', setup: false };
  if (!reading) return { title: 'Connected to the game', text: 'Waiting for the first reading.', setup: false };
  if (reading.playing && reading.me) return null;
  return reading.state === 'loading' ? { title: 'Loading', text: 'Your readings appear once you are in the universe.', setup: false }
    : { title: 'Connected, in the menus', text: 'Your readings appear once you are in the universe.', setup: false };
}

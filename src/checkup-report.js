// The report a player can send to whoever helps. It is built only from numbers, words of this app and names of its own
// fields and commands. The one thing written by others is an error message, and of that only known words stay.
import { KNOWN_RESULTS } from './checkup-judge.js';

/** Words an error may be told with. Anything else in it could be a name, a place or a passphrase. */
const WORDS = new Set(`a about access action address again already an and another answer any argument array as asked at bad be because been before being bigint boolean bring brought by call
callback cannot changed character check circular clean clock close closed code command config connect connected connection constructor continued contract convert copied copy could country create
data deadline debug defined deleted demo denied descriptor device devices did directory disk does double emptied empty end ended entries error event exceeded exist existing exists expected failed feed file files folder for found from full
function game get gone had handle has have help home html id ignoring in index initialization input install instance invalid is it iterable its json kept large left length limit list locked logbook long lost map maximum memory missing module moved must
name network new no node none nor not null number object of off old on one only open opened operation option or out own page parameters parse part passphrase path permission picture pipe place point permitted port position program properties property protocol
quota range read readable reading reason refused rejected rename request required reset resolve resource response retry right run running same save saved screen script seconds sent server session sessions set settings size
socket some space spawn stack star glass start started state status stopped stream string such support supported syntax system system's table temporary terminated than that the their there they this time timed timeout to token too trash tried trigger true try type undefined under unexpected unique unknown
unlink unreadable unreachable unsupported until uploads use used user valid value variable version view vehicle voice was were when which while will window with without write writing yet you your
alerts automatic backup backups checklists checkup chosen drive restore restored living speaker cockpits desk pieces shape screens views weapons shields power settings typeerror rangeerror referenceerror syntaxerror`.split(/\s+/));
const CODES = new Set(['EACCES', 'EADDRINUSE', 'EBUSY', 'ECONNABORTED', 'ECONNREFUSED', 'ECONNRESET', 'EEXIST', 'EFOLDERINUSE', 'EINVAL', 'EIO', 'EISDIR', 'EMFILE', 'ENOENT', 'ENOSPC', 'ENOTDIR', 'ENOTEMPTY', 'EPERM', 'EPIPE', 'EROFS', 'ETIMEDOUT', 'EXDEV', 'UNKNOWN']);
const GAP = '[…]';

/** An error message without private data. secrets: values known to be private, also when they are made of plain words. */
export function clean(line, secrets = []) {
  // A piece of the damaged file is in such an error, and that can be a piece of the passphrase.
  let s = String(line).slice(0, 2000).replace(/\s+/g, ' ').replace(/(?:Unexpected token|").* is not valid JSON/g, 'not valid JSON');
  for (const v of [...new Set(secrets.filter((x) => typeof x === 'string').map((x) => x.replace(/\s+/g, ' ').trim()))].filter((x) => x.length > 1).sort((a, b) => b.length - a.length)) {
    s = s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu'), GAP);
  }
  // A path ends at a quote or at the end of the line: a folder can have spaces, and any word in its name.
  s = s.replace(/(?:file:\/+|\\\\|\b[a-z]:[\\/]|(?<![\w.])\/(?=[\w.]))[^"'`]*/gi, GAP);
  // Quoted text is somebody's text, but a system error quotes one known word too, such as 'read'.
  s = s.replace(/[\p{L}\p{M}\p{N}_$]+/gu, (w) => (CODES.has(w) || WORDS.has(w.toLowerCase()) ? w : GAP));
  return s.replace(/[^\p{L}[\]… .,:;()'-]+/gu, ' ').replace(/(?:\[…\][\s.,:;'-]*){2,}/g, `${GAP} `).replace(/\s+/g, ' ').trim().slice(0, 300);
}

/** The names of the fields that hold something, and of those that do not: ['vehicle.speed']. Lists count as one: their contents are the game's. */
export function fieldsOf(reading, before = '') {
  const there = []; const not = [];
  for (const [k, v] of Object.entries(reading ?? {})) {
    if (v && typeof v === 'object' && !Array.isArray(v)) { const inner = fieldsOf(v, `${before}${k}.`); there.push(...inner.there); not.push(...inner.not); } else (v == null || (Array.isArray(v) && !v.length) ? not : there).push(before + k);
  }
  return { there, not };
}

const ago = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 90 ? `${s} s ago` : `${Math.round(s / 60)} min ago`; };
/** Edge 140, from what a browser says about itself. */
export function browserName(agent = '') {
  const m = /(Edg|OPR|Firefox)\/(\d{1,4})/.exec(agent) ?? /(Chrome)\/(\d{1,4})/.exec(agent) ?? /(Version)\/(\d{1,4})[\d.]* (?:Mobile\/\w+ )?Safari/.exec(agent);
  return m ? `${{ Edg: 'Edge', OPR: 'Opera', Version: 'Safari' }[m[1]] ?? m[1]} ${m[2]}` : 'not known';
}
const wrap = (names, width = 100) => { const lines = ['']; for (const n of names) { if (lines.at(-1).length + n.length > width) lines.push(''); lines[lines.length - 1] += `${lines.at(-1) ? ', ' : ''}${n}`; } return lines.map((l) => `  ${l}`); };
const number = (v) => (Number.isFinite(v) && v >= 0 && v < 100000 ? Math.round(v * 100) / 100 : '?');

/** Everything in it is chosen here, one by one. Never add an object as a whole: it can get a private field later. */
export function makeReport({ now, version, app, demo, system, browser, oldBrowser, display, facts, checks, history, lastReading, monitors, missing, offered, errors, problems = [], secrets }) {
  const plain = (v) => (/^[\w .()+-]{1,60}$/.test(String(v ?? '')) ? String(v) : 'not known');
  const part = (title, lines) => ['', title, ...(lines.length ? lines : ['  none'])];
  const fields = lastReading && fieldsOf(lastReading.reading);
  const on = facts.network;
  return [
    'Star Glass report',
    'Made by the player with "Something\'s wrong".',
    'It has no passphrase, names, places, contracts, balance, addresses or folders.',
    ...part('Versions', [`  Star Glass ${plain(version)}, ${app ? 'Windows app' : 'run from its folder'}${demo ? ', DEMO' : ''}`, `  Windows: ${plain(system.name)}, ${plain(system.release)}`, `  Node ${plain(system.node)}`, `  Browser: ${plain(browser)}${oldBrowser ? ', too old' : ''}`]),
    ...part('Check-up', checks.map((c) => `  ${{ bad: 'WRONG', warn: 'MAYBE', note: 'NOTE', good: 'ok' }[c.state].padEnd(6)}${c.title}`)),
    ...part('Connection', [`  Now: ${facts.state}`, `  Game program running: ${facts.gameRuns == null ? 'not known' : facts.gameRuns ? 'yes' : 'no'}`, `  Telemetry port answers: ${facts.connected ? 'yes' : facts.portOpen == null ? 'not known' : facts.portOpen ? 'yes' : 'no'}`, `  Usual port: ${facts.gamePort === 2942 ? 'yes' : 'no'}`, `  Passphrase saved: ${facts.remembered ? 'yes' : 'no'}`]),
    ...part('Connection in the last 15 minutes', history.map((h) => `  ${ago(now - h.at)}: ${h.state}${h.problem ? ` (${h.problem})` : ''}`)),
    ...part('Commands', [`  Offered by the game: ${offered}${facts.commandsFailed ? ', and it gave an error when asked' : ''}`, `  On the screens but not offered: ${offered ? missing.length || 'none' : facts.connected ? 'all' : 'not known'}`, ...(missing.length ? wrap(missing) : [])]),
    ...part('Last presses', facts.presses.map((p) => `  ${ago(now - p.at)}: ${p.action}: ${KNOWN_RESULTS.has(p.result) ? p.result : 'OTHER'}`)),
    ...part(`Fields of the reading, names only${fields ? `, ${ago(now - lastReading.at)}` : ''}`, fields ? [`  Arrived: ${fields.there.length}`, ...wrap(fields.there), `  Empty: ${fields.not.length}`, ...wrap(fields.not)] : []),
    ...part('Screens open', on ? [`  On this PC: ${on.here.join(', ') || 'none'}`, ...on.devices.filter((d) => d.live).map((d, i) => `  On device ${i + 1}: ${d.screens.join(', ') || 'no numbered screen'}`), `  Devices added: ${on.devices.length}, access ${on.on ? 'on' : 'off'}`] : []),
    ...part('Monitors', monitors ? monitors.map((m, i) => `  ${i + 1}: ${number(m.width)} x ${number(m.height)}, scale ${number(m.scale)}${m.main ? ', main' : ''}`) : display ? [`  The one this page is on: ${number(display.width)} x ${number(display.height)}, scale ${number(display.scale)}`] : []),
    ...part('Last errors, with unknown words taken out', errors.map((e) => `  ${ago(now - e.at)}: ${clean(e.text, secrets)}`)),
    ...part('From the log of the last days', problems.map((l) => `  ${l}`)),
    '',
  ].join('\r\n');
}

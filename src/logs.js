// The support log: one plain text file a day in the logs folder, so that what went wrong can still be read after a crash.
// console.error is where every part tells what went wrong. It still does, and it is also written here, with unknown words
// taken out (clean() in checkup-report.js). Writing it must never be the reason that something else stops.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { clean } from './checkup-report.js';

const NAME = /^star-glass-\d{4}-\d{2}-\d{2}\.txt$/;
const DAYS = 14; // files that are kept
const MOST = 1024 * 1024; // characters a day
/** The part of a day that each kind may fill. A flood of presses must not use up the room for the crash that comes after it. */
const SHARE = { PRESS: 0.5, PAGE: 0.5, GAME: 0.6, ERROR: 0.8 };
const A_MINUTE = { PRESS: 60, PAGE: 60 };
const SAME_MS = 60_000; // the same line again within this time is counted, not written
const KEPT = 10; // the last errors, in memory
const OURS = /(?:src|desktop|public|^|[/\\(])[/\\]?([\w.-]+\.c?js)(?:\?[^:]*)?:(\d{1,6}):\d+/;

let names = null;
/** Our own files. A page says itself where its error was, and could give any text as the name of a file. */
const ourFiles = () => (names ??= new Set(['src', 'desktop', 'public'].flatMap((d) => { try { return fs.readdirSync(fileURLToPath(new URL(`../${d}`, import.meta.url))).filter((n) => /\.c?js$/.test(n)); } catch { return []; } })));
const two = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const timeOf = (d) => `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
/** Where in our own files it happened: "server.js:160, setup.js:12". Nothing of the folders before it. */
export const placesIn = (stack) => [...new Set(String(stack ?? '').split('\n').filter((l) => !/node:|node_modules/.test(l)).map((l) => OURS.exec(l)).filter((m) => m && ourFiles().has(m[1])).map((m) => `${m[1]}:${m[2]}`))].slice(0, 4).join(', ');

// ---- listening to console.error, once for however many servers a test starts
const logs = new Set(); let original = null; let mine = null;
const crashed = (err, origin) => { for (const l of logs) l.error([err], origin === 'unhandledRejection' ? 'CRASH (promise)' : 'CRASH'); };
function listen(log) {
  if (!logs.size) {
    original = console.error; mine = (...args) => { for (const l of logs) l.error(args); original.apply(console, args); }; console.error = mine;
    process.on('uncaughtExceptionMonitor', crashed); // only looks: what happens next stays as it was
  }
  logs.add(log);
}
function unlisten(log) {
  logs.delete(log); if (logs.size) return;
  if (console.error === mine) console.error = original;
  process.off('uncaughtExceptionMonitor', crashed);
}

/** dir: the data folder, or null in the demo, which keeps the last errors in memory only. */
export function createLog(dir, { now = Date.now } = {}) {
  const folder = dir && path.join(dir, 'logs'); const errors = [];
  let secrets = () => []; let day = null; let size = 0; let last = null; let again = 0; let lastAt = 0; let full = new Set();
  const seen = new Map(); // errors of the last minute, as they came: { at, more }
  const minute = new Map(); // kind: { at, n }
  const files = () => { try { return fs.readdirSync(folder).filter((n) => NAME.test(n)).sort(); } catch { return []; } };
  const put = (line, at, kind) => {
    if (!folder) return;
    try {
      const d = new Date(at); const today = dayOf(d); const file = path.join(folder, `star-glass-${today}.txt`);
      if (today !== day) { fs.mkdirSync(folder, { recursive: true }); day = today; full = new Set(); size = fs.existsSync(file) ? fs.statSync(file).size : 0; for (const old of files().filter((n) => n !== path.basename(file)).slice(0, 1 - DAYS)) fs.rmSync(path.join(folder, old), { force: true }); }
      if (full.has(kind) || size >= MOST) return;
      let text = `${timeOf(d)}  ${line}\r\n`; if (size >= MOST * (SHARE[kind] ?? 1)) { full.add(kind); text = `${timeOf(d)}  Too many ${kind} lines for one day. The rest of today is not written.\r\n`; }
      size += text.length;
      fs.appendFileSync(file, text);
    } catch { /* a full disk or a file in use: the log is the first thing to do without */ }
  };
  const flush = () => { if (again) put(`       The line above came ${again === 1 ? 'once' : `${again} times`} more.`, lastAt, 'ERROR'); again = 0; };
  const log = {
    folder, errors,
    /** What else is private, for the words that are left in an error. */
    keepOut(list) { secrets = list; },
    /** Words of our own, or names that were checked. Never text from the game, a player or a device. */
    line(kind, text) {
      const at = now(); const line = `${kind.padEnd(6)} ${text}`;
      if (line === last && at - lastAt < SAME_MS) { again++; return; }
      if (A_MINUTE[kind]) { let m = minute.get(kind); if (!m || at - m.at >= SAME_MS || at < m.at) minute.set(kind, m = { at, n: 0 }); if (++m.n > A_MINUTE[kind]) return; }
      flush(); last = line; lastAt = at; put(line, at, kind);
    },
    /** args: what console.error was given, or [{ message, stack }]. */
    error(args, kind = 'ERROR') {
      const text = args.map((a) => (a?.message !== undefined ? `${a.name ?? 'Error'}: ${a.message}` : typeof a === 'string' ? a : '')).join(' ').slice(0, 2000);
      if (kind === 'ERROR') { errors.push({ at: now(), text }); errors.splice(0, errors.length - KEPT); }
      // Before any cleaning: a part that fails on every reading does so 20 times a second.
      const at = now(); const was = seen.get(text); if (was && at - was.at < SAME_MS && at >= was.at) { was.more++; return; }
      seen.delete(text); seen.set(text, { at, more: 0 }); if (seen.size > 50) seen.delete(seen.keys().next().value);
      let hide = []; try { hide = secrets(); } catch { /* the words that are not known go anyway */ }
      const where = placesIn(args.find((a) => a?.stack)?.stack);
      log.line(kind, `${clean(text, hide) || 'without words'}${where ? `  (${where})` : ''}${was?.more ? `  (and ${was.more} times before)` : ''}`);
    },
    /** The last files as one text, the oldest first. */
    text(days = DAYS) { flush(); return files().slice(-days).map((n) => { try { return `==== ${n.slice(11, 21)} ====\r\n${fs.readFileSync(path.join(folder, n), 'utf8')}`; } catch { return ''; } }).join('\r\n'); },
    /** What went wrong in the last days, for the report: up to `most` lines. */
    problems(most = 30, days = 3) { return files().slice(-days).flatMap((n) => { try { return fs.readFileSync(path.join(folder, n), 'utf8').split(/\r?\n/).filter((l) => /^[\d:]{8} {2}(ERROR|CRASH|PAGE|START|GAP)/.test(l)).map((l) => `${n.slice(16, 21)} ${l}`); } catch { return []; } }).slice(-most); },
    start(about) {
      let end = ''; try { end = fs.readFileSync(path.join(folder, files().at(-1)), 'utf8'); } catch { /* the first time */ }
      if (end && !/ {2}STOP /.test(end.slice(end.lastIndexOf('  START ')))) log.line('GAP', 'The time before, Star Glass did not close by itself: a crash, a power cut, or it was ended by hand.');
      log.line('START', about);
    },
    /** At once, before the closing itself: Windows does not wait for that when it shuts down. */
    stop() { flush(); if (last !== null) put('STOP   Star Glass closed.', now(), 'STOP'); last = null; },
    close() { log.stop(); unlisten(log); },
  };
  listen(log);
  return log;
}
const REASONS = new Set(['abnormal-exit', 'killed', 'crashed', 'oom', 'launch-failed', 'integrity-failure', 'memory-eviction']);
/** A window, or another process of the Windows app, that ended by itself. */
export function processGone(type, { reason, exitCode }) {
  if (reason === 'clean-exit') return;
  const line = `${/^[A-Za-z ]{1,30}$/.test(type) ? type : 'A process'} stopped: ${REASONS.has(reason) ? reason : 'no known reason'}, code ${Number.isInteger(exitCode) ? exitCode : 'unknown'}`;
  for (const l of logs) l.line('CRASH', line);
}
/** For the Windows app, when it could not even start. */
export function logFailedStart(dir, err) { const log = createLog(dir); log.error([err], 'CRASH'); unlisten(log); }

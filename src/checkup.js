// Finds out what is wrong when Star Glass does not work, and makes a report without private data. It only looks: nothing
// on this PC or in the game is changed, no command is sent, and nothing leaves the PC. What it finds is judged in checkup-judge.js.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { publicNetworks } from './network.js';
import { Download } from './api.js';
import { judge, KNOWN_RESULTS } from './checkup-judge.js';
import { browserName, clean, makeReport } from './checkup-report.js';
import { placesIn } from './logs.js';
import { PAGES } from '../public/pages.js';
import { DECK_CONTROLS } from '../public/mfd.js';

const HISTORY_MS = 15 * 60 * 1000;
const PRESSES = 10;
const PAGE_LINES = 20; // errors of pages that are written a minute, from each device
const ON_SCREENS = [...new Set([...Object.values(PAGES).flatMap((p) => p.keys), ...DECK_CONTROLS].map((k) => k.action).filter(Boolean))].sort();

// ---- looking around on this PC -------------------------------------------------------------------
/** The answer, or `spare` when it takes too long or fails: one slow part must not hold up the rest. */
export const within = (ms, ask, spare = null) => new Promise((done) => {
  const t = setTimeout(() => done(spare), ms);
  Promise.resolve().then(ask).catch(() => spare).then((v) => { clearTimeout(t); done(v); });
});

/** The names of the running programs, in small letters. Null when Windows does not say. */
function programs() {
  if (process.platform !== 'win32') return null;
  const exe = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tasklist.exe');
  return new Promise((done) => execFile(exe, ['/FO', 'CSV', '/NH'], { timeout: 4000, windowsHide: true, maxBuffer: 4e6 }, (err, out) => done(err ? null : new Set(String(out).split(/\r?\n/).map((l) => /^"([^"]+)"/.exec(l)?.[1].toLowerCase()).filter(Boolean)))));
}
const portAnswers = (port) => new Promise((done) => {
  const s = net.connect({ port, host: '127.0.0.1' }); const end = (v) => { s.destroy(); done(v); };
  s.once('connect', () => end(true)); s.once('error', () => end(false)); s.setTimeout(1000, () => end(false));
});
/** Whether Star Glass answers on a port of this PC. */
const starGlassOn = (port) => fetch(`http://127.0.0.1:${port}/api/network`, { signal: AbortSignal.timeout(1000) }).then((r) => r.json()).then((n) => 'addresses' in n, () => false);
/** Null when it cannot be asked. The script is that of the Windows app, and its check step changes nothing. */
const firewallState = async (port) => (process.platform === 'win32' ? (await import('../desktop/firewall.js')).checkFirewall(port, process.execPath, 8000) : null);

/** Opening a file for writing without writing shows whether that is allowed. Null: nothing was saved yet, so nothing can be tried. */
async function folderState(dir) {
  const free = await fs.promises.statfs(dir).then((s) => s.bavail * s.bsize, () => null);
  const files = await fs.promises.readdir(dir).catch((err) => (err.code === 'ENOENT' ? [] : null));
  if (!files) return { free, writable: false };
  let writable = null;
  for (const name of files.filter((n) => /\.json$/.test(n)).slice(0, 5)) {
    try { await (await fs.promises.open(path.join(dir, name), 'r+')).close(); writable = true; } catch (err) { if (['EACCES', 'EPERM', 'EROFS'].includes(err.code)) return { free, writable: false }; }
  }
  return { free, writable };
}
const PROBES = { programs, portAnswers, starGlassOn, firewallState, folderState, networks: publicNetworks };

// ---- the last errors ---------------------------------------------------------------------------------
// They are kept by logs.js, which also writes them down.

// ---- the part of the server ---------------------------------------------------------------------------
export function create(context) {
  const ask = { ...PROBES, ...context.checkupProbes };
  const { client, log } = context; const { errors } = log; const told = new Map(); // told: how much the pages of each device wrote this minute
  const history = []; const presses = [];
  let last = null; // { at, reading }: kept for the names of its fields after the game is gone
  let running = null; // one check at a time, however often the button is pressed
  /** What was private in the readings so far: an error can speak of a contract that is long done. */
  const seen = new Set();

  const onPress = ({ action, result }) => { log.line('PRESS', `${named(action)}: ${KNOWN_RESULTS.has(result) ? result : 'OTHER'}`); presses.push({ at: Date.now(), action, result }); presses.splice(0, presses.length - PRESSES); };
  client.on('press', onPress);

  const offered = () => new Set(client.actions.map((a) => a.action_name));
  const missing = () => { const has = offered(); return has.size ? ON_SCREENS.filter((a) => !has.has(a)) : []; };
  /** A command by its name, unless the name is not one of ours or the game's. A page can send any text. */
  const named = (action) => (ON_SCREENS.includes(action) || offered().has(action) ? action : 'other command');
  const recent = () => history.filter((h, i) => Date.now() - h.at < HISTORY_MS || i === history.length - 1);

  async function gather(ownPort) {
    const { state } = client.status; const connected = state === 'connected'; const { gamePort, remembered } = context.config();
    const network = context.network();
    const wantsDevices = network.on && !network.devices.some((d) => d.live); // one that is connected proves the way is open
    const [names, portOpen, copyThere, firewall, networks, folder] = await Promise.all([
      within(4500, ask.programs),
      connected ? true : within(1500, () => ask.portAnswers(gamePort)),
      ownPort === 4270 ? false : within(1500, () => ask.starGlassOn(4270), false),
      wantsDevices ? within(9000, () => ask.firewallState(network.port)) : null,
      wantsDevices ? within(6000, ask.networks) : null,
      context.dataDir ? within(2000, () => ask.folderState(context.dataDir)) : null,
    ]);
    const reading = context.latest();
    return {
      demo: context.demo, app: context.windowsApp, state, connected, problem: client.problem, remembered, gamePort, portOpen,
      gameRuns: names ? names.has('starcitizen.exe') : null,
      otherCopy: copyThere || (!context.windowsApp && Boolean(names?.has('star glass.exe'))),
      reading, commands: client.actions.length, commandsFailed: client.actionsFailed, missing: missing(), presses: presses.map((p) => ({ ...p, action: named(p.action) })),
      network, networks, firewall, waiting: context.screenWindows?.list().waiting?.length ?? 0,
      folder: folder && { ...folder, path: context.dataDir, saveFailed: errors.some((e) => /could not be saved/.test(e.text)) },
    };
  }
  const check = (ownPort) => (running ??= gather(ownPort).then((facts) => ({ at: Date.now(), facts, checks: judge(facts) })).finally(() => { running = null; }));

  log.keepOut(() => secrets()); log.start(`Star Glass ${/^[\w.+-]{1,30}$/.test(context.version ?? '') ? context.version : 'from its folder'}, ${context.windowsApp ? 'Windows app' : 'without the app'}, Windows ${os.release()}, Node ${process.versions.node}`);
  function secrets() {
    const user = () => { try { return os.userInfo().username; } catch { return null; } }; const { devices, addresses, pcName } = context.network();
    const own = context.setup.all();
    return [...context.secrets(), ...seen, user(), os.hostname(), pcName, os.homedir(), context.dataDir, ...devices.flatMap((d) => [d.name, d.id]), ...addresses.flatMap((a) => [a.address, a.name]),
      ...[...Object.values(own.own ?? {}), ...Object.values(own.cockpits ?? {})].map((v) => v?.name)];
  }

  return {
    api: {
      'GET /api/checkup': async (_body, _url, _device, req) => { const { at, checks } = await check(req.socket.localPort); return { at, checks, logs: log.folder }; },
      'GET /api/log': () => new Download('star-glass-log.txt', 'text/plain; charset=utf-8', log.text() || 'Nothing was written yet.'),
      /** An error on a page: { text, stack, screen }. Of the words only known ones are kept, as with every error. */
      'POST /api/log': (body, _url, device) => {
        const from = device?.id ?? null; const now = Date.now(); let t = told.get(from); if (!t || now - t.at > 60_000) told.set(from, t = { at: now, n: 0 });
        if (typeof body.text !== 'string' || ++t.n > PAGE_LINES) return {};
        const screen = Number.isInteger(body.screen) && body.screen >= 1 && body.screen <= 9 ? `Screen ${body.screen}` : 'A page';
        const where = placesIn(typeof body.stack === 'string' ? body.stack.slice(0, 4000) : '');
        log.line('PAGE', `${screen}${device ? ' on a device' : ''}: ${clean(body.text.slice(0, 1000), secrets()) || 'an error without words'}${where ? `  (${where})` : ''}`); return {};
      },
      /** Checks again, so that what is sent is how things are now. The page shows the text; it goes nowhere by itself. */
      'POST /api/checkup/report': async (body, _url, _device, req) => {
        const { facts, checks } = await check(req.socket.localPort); const now = Date.now(); const d = body?.display;
        const text = makeReport({
          now, version: context.version, app: context.windowsApp, demo: context.demo, system: { name: os.version(), release: os.release(), node: process.versions.node }, browser: browserName(req.headers['user-agent']), oldBrowser: body?.oldBrowser === true,
          display: d && typeof d === 'object' ? { width: Number(d.width), height: Number(d.height), scale: Number(d.scale) } : null,
          facts, checks, history: recent(), lastReading: last, monitors: context.screenWindows?.monitors?.() ?? null, missing: facts.missing, offered: facts.commands, errors, problems: log.problems(), secrets: secrets(),
        });
        return { name: 'star-glass-report.txt', text };
      },
    },
    remote: ['POST /api/log'], // a phone has no place of its own to look for errors
    status(s) { log.line('GAME', `${/^[a-z]{1,20}$/.test(s.state) ? s.state : 'unknown'}${s.state === 'retrying' || s.state === 'refused' ? ` (${/^[A-Z_]{1,40}$/.test(client.problem ?? '') ? client.problem : 'no reason given'})` : ''}`); history.push({ at: Date.now(), state: s.state, problem: ['retrying', 'refused'].includes(s.state) ? client.problem : null }); if (history.length > 40) history.shift(); },
    reading(r) {
      last = { at: Date.now(), reading: r };
      const c = r.contract; const texts = [r.me?.name, r.me?.law, r.debug?.shard, r.debug?.shardId, r.vehicle?.jump?.destination, c?.title, c?.giver, c?.objective, c?.id, ...(r.me?.places ?? []).flatMap((p) => [p.name, p.id])];
      for (const t of texts) if (t && !seen.has(t)) { seen.add(t); if (seen.size > 300) seen.delete(seen.values().next().value); }
    },
    close() { client.off('press', onPress); log.keepOut(() => []); },
  };
}

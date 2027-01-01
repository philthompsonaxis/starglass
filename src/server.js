// Local web server: serves the dashboard and relays telemetry to it.
import { SITUATIONS } from '../public/situations.js';
import { THEMES, themeFor } from '../public/themes.js';
import http from 'node:http';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TelemetryClient, checkPassphrase } from './telemetry.js';
import { Logbook, logbookApi } from './logbook.js';
import { MAX_VIEW } from '../public/board.js';
import { Setup, setupApi, setupRawApi, setupDeviceApi, whole } from './setup.js';
import { keep } from './keep.js';
import { createLog } from './logs.js';
import { Uploads, uploadsApi, uploadsRaw } from './uploads.js';
import { newCode, newKey, hashOf, newDevice, deviceName, tidyCode, same, isHome, addresses, pcName, publicNetworks, cookieOf, guessLimit, refreshDevices, CODE_MS, MAX_DEVICES } from './network.js';
import { dataFolder, moveData, watchClock } from './storage.js';
import { lockFolder } from './lock.js';
import { finishRestore } from './backup-restore.js';
import { bringOver } from './older-copy.js';
import { Download } from './api.js';
import { shortcutApi } from './shortcut.js';
import { createFeatures } from './features.js';
import { createReader, withoutWallet } from '../public/reading.js';
import { PAGES } from '../public/pages.js';
import { DECK_CONTROLS } from '../public/mfd.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4' };
const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'; object-src 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
};

function validPort(p) {
  const n = Number(p);
  if (!Number.isInteger(n) || n < 1024 || n > 65535) throw new Error('The port must be between 1024 and 65535.');
  return n;
}

// All a device on the home network can use. The passphrase, setup, logbook and network settings stay on this PC.
// Of the game's commands, a device may send only those that are on the screens.
const SCREEN_ACTIONS = new Set([...Object.values(PAGES).flatMap((p) => p.keys), ...DECK_CONTROLS].map((k) => k.action));
const FRESH_MS = 3000; // an older reading is not sent to a new screen, which would show it as live; as STALL_MS in public/shared.js
const STRANGER_CONNECTIONS = 12; // per address, before it has shown a device's key: enough for the page that asks for the code
const DEVICE_CONNECTIONS = 60;
const STREAMS_EACH = 8; // open screens per device
const LATE_MS = 3000; // a press must carry a stamp from the last seconds; a new one goes out every second
const MOST_QUEUED = 8 * 1024 * 1024; // bytes waiting for one page
const REMOTE_API = new Set(['POST /api/trigger', 'GET /api/art', 'GET /api/voice', 'GET /api/shortcut', 'GET /api/screen-setup', 'POST /api/screen-setup', 'POST /api/screen-setup/slots', 'POST /api/screen-setup/reset', 'POST /api/views', 'POST /api/look', 'POST /api/seen']);
const OPEN_FILES = new Set(['/join.js', '/style.css', '/icon.svg', '/touch-icon.png', '/logo.webp']); // for the page that asks for the code
const COOKIE = 'starglass';

/** What was saved about the windows, as far as it can be trusted. */
const seenIn = (s) => ({ sizes: Object.fromEntries(Object.entries(s?.sizes ?? {}).filter(([n, v]) => /^[1-9]$/.test(n) && Array.isArray(v) && v.length === 2 && v.every((x) => Number.isInteger(x) && x >= 200 && x <= 10000))), ship: Object.hasOwn(THEMES, s?.ship ?? '') ? s.ship : null });

/** Starts Star Glass. Fails with EADDRINUSE when the port is taken, and with EFOLDERINUSE when another copy uses the same data. */
export async function startServer(options = {}) {
  const { port = 4270, demo = false, dataDir = path.join(ROOT, 'data') } = options;
  const release = demo ? async () => {} : await lockFolder(dataDir); // the demo saves nothing
  if (!release) {
    // On the same port that copy can simply be opened, so say that first.
    await new Promise((resolve, reject) => { const probe = http.createServer(); probe.once('error', reject); probe.listen(port, '127.0.0.1', () => probe.close(resolve)); });
    throw Object.assign(new Error(`Another copy of Star Glass is running with the same data (${dataDir}). Two copies would overwrite each other's settings and logbook. Close that copy, then start Star Glass again.`), { code: 'EFOLDERINUSE' });
  }
  try {
    const log = createLog(demo ? null : dataDir);
    try {
      const put = demo ? null : await finishRestore(dataDir); // before anything reads the folder, and only while it is locked
      const app = await run({ ...options, log, restored: put?.ok ? Date.now() : null });
      return { ...app, close: () => { log.stop(); return app.close().finally(() => { log.close(); return release(); }); } };
    } catch (err) { log.error([err], 'CRASH'); log.close(); throw err; }
  } catch (err) { await release(); throw err; }
}

async function run({ log, restored = null, port = 4270, lanPort = port && port + 1, demo = false, demoStart = 0, scenario = null, dataDir = path.join(ROOT, 'data'), version = null, windowsApp = false, updater = null, screenWindows = null, onStatus = null, checkupProbes = {}, backupHooks = {} } = {}) {
  const configFile = path.join(dataDir, 'config.json');
  const client = new TelemetryClient();
  const logbook = new Logbook(demo ? null : dataDir);
  const viewers = new Set();
  let config = { gamePort: 2942, passphrase: null, setup: null, network: { on: false, devices: [] } };
  let adding = null; // { code, endsAt } while a device can be added
  let publicNets = {};
  let lan = null; // the home network server, while it is on
  let lanError = '';
  const guesses = guessLimit();
  const trusted = new Set(); // addresses that have shown the key of a device
  const showing = new Map(); // which numbered screen each device opened last; used while its streams do not say
  let read = createReader(); // one per game connection
  let last = null; // the latest reading
  let lastAt = 0; let lastTick = 0; // the second one does not change when the clock of the PC is set
  let mock = null;

  /** A page that does not take what it gets is cut off before it fills the memory. It connects again by itself. */
  const send = (res, event, data) => (res.writableLength > MOST_QUEUED ? res.destroy() : res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
  const broadcast = (event, data) => { for (const res of viewers) send(res, event, data); };
  /** sizes: how large the window of each numbered screen was last, { 1: [1280, 720] }. ship: the look of the craft the player was in last. So the page Screens can draw a screen as it really is, also without the game. */
  const seenNow = () => ({ sizes: config.seen?.sizes ?? {}, ship: config.seen?.ship ?? null });
  const see = (part) => { const before = seenNow(); const next = { ...before, ...part }; if (JSON.stringify(next) === JSON.stringify(before)) return; config.seen = next; trySave(); broadcast('seen', next); };
  /** The numbered screens that are open anywhere. The arrows of a screen pass over what the others show. */
  const openNow = () => [...new Set([...viewers].flatMap((v) => v.screens ?? []))].sort();
  let openWas = '';
  const tellOpen = () => { const open = openNow(); if (open.join() === openWas) return; openWas = open.join(); broadcast('open', open); };
  /** Sends the reading as a `frame`. A slow screen misses some instead of queueing them. */
  const sendReading = (to) => {
    const bare = withoutWallet(last);
    for (const v of to) if (!v.writableNeedDrain) send(v, 'frame', v.wallet ? last : bare);
  };
  /**
   * Sent every second, so only the end of the timeline goes along. A device gets the totals its screens show,
   * not the timeline or places, and the money only while its view shows it.
   */
  // A press can wait in a tablet that lost its Wi-Fi and arrive when nobody means it any more. So every page gets a stamp each
  // second and sends the newest one along. The clocks of the devices do not matter, and the stamp of another start is no good.
  const started = randomUUID().slice(0, 8);
  const stamp = () => `${started}.${Math.round(performance.now())}`;
  /** What is wrong with a press at this moment: [result for the check-up, words for the button], or null. */
  const untimely = (given) => {
    const [from, at] = typeof given === 'string' ? given.split('.') : [];
    if (!at) return ['LATE', 'Reload this page'];
    const age = performance.now() - Number(at);
    if (from !== started || !(age >= 0 && age <= LATE_MS)) return ['LATE', 'Too late, press again'];
    return client.status.state === 'connected' && !(last && performance.now() - lastTick < FRESH_MS) ? ['NO_DATA', 'No game data'] : null;
  };
  const sessionFor = (viewer) => ({ ...sessionOf(viewer), stamp: stamp() });
  const sessionOf = (viewer) => {
    if (!viewer.device) return { current: logbook.live() };
    const totals = logbook.totals();
    return { current: totals && !viewer.wallet ? { playedMs: totals.playedMs, deaths: totals.deaths } : totals };
  };
  const sendSession = () => { for (const v of viewers) send(v, 'session', sessionFor(v)); };
  const info = () => ({ demo, gamePort: config.gamePort, remembered: Boolean(config.passphrase), version, app: windowsApp, updates: Boolean(updater), restored }); // app: the Windows app, not a copy run from its folder

  const known = (req) => { const key = cookieOf(req, COOKIE); const hash = key && hashOf(key); return hash ? config.network.devices.find((d) => same(d.hash, hash)) : undefined; };
  const code = () => (adding && Date.now() < adding.endsAt ? adding : null);
  /** The numbered screens a device has open now, as a Set. Its streams name them: one stream can serve several windows. */
  const opens = (id) => {
    const streams = [...viewers].filter((v) => v.device === id);
    const screens = new Set(streams.flatMap((v) => v.screens ?? []));
    if (showing.has(id) && (!streams.length || streams.some((v) => !v.screens))) screens.add(showing.get(id));
    return screens;
  };
  const screensOf = (id) => { const all = [...opens(id)].sort(); return { screens: all, screen: all.includes(showing.get(id)) ? showing.get(id) : all[0] ?? null }; };
  const network = () => ({
    on: Boolean(lan), error: lanError, port: lan?.address().port ?? lanPort, adding: code(), pcName: pcName(),
    addresses: addresses().map((a) => ({ ...a, public: publicNets[a.name] === true })),
    here: [...new Set([...viewers].filter((v) => !v.device).flatMap((v) => v.screens ?? []))].sort(), // open on this PC, in any browser or in the app
    devices: config.network.devices.map(({ id, name, added, seen }) => ({ id, name, added, seen, live: [...viewers].some((v) => v.device === id), ...screensOf(id) })),
  });
  /** Drops devices that were not used for 90 days, unless the clock may have jumped. */
  const forgetDevices = (live) => {
    const { steady, ...clock } = watchClock(config.network.clock);
    Object.assign(config.network, { clock, devices: refreshDevices(Array.isArray(config.network.devices) ? config.network.devices : [], live, Date.now(), steady) });
  };
  const checkNetworks = () => publicNetworks().then((n) => { publicNets = n; });
  const startAdding = () => { adding = { code: newCode(), endsAt: Date.now() + CODE_MS }; };
  /** Ends a device's open screens at once; they then ask for a code. A sleeping device never takes the last data, so its connection is cut and nothing more is written to it. */
  const signOut = (id) => { trusted.clear(); for (const v of viewers) if (v.device && (!id || v.device === id)) { viewers.delete(v); v.destroy(); } };

  client.on('status', (s) => {
    if (s.state !== 'connected') {
      last = null; setup.follow(null);
      read = createReader();
      logbook.finish();
      sendSession();
    }
    broadcast('status', s);
    features.status(s);
    onStatus?.(s);
  });
  client.on('actions', (a) => broadcast('actions', a));
  client.on('frame', (frame) => {
    last = read(frame); lastAt = Date.now(); lastTick = performance.now();
    const added = logbook.absorb(last);
    sendReading(viewers);
    setup.follow(last); // each ship can have a cockpit of its own
    if (last.playing && last.craft) { const code = themeFor(last.craft); if (last.vehicle || code !== 'DEFAULT') see({ ship: code }); }
    features.reading(last);
    if (added.length) sendSession();
  });

  let unread = false; // there are saved settings that could not be read
  function saveConfig() {
    if (demo) return;
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(`${configFile}.tmp`, JSON.stringify(config, null, 2), { mode: 0o600, flush: true }); // neither a crash nor a power cut here can damage the saved settings
    if (unread && fs.existsSync(configFile)) {
      const backup = `${configFile}.unreadable-${Date.now()}`;
      fs.renameSync(configFile, backup);
      console.error(`The settings that could not be read were kept as ${backup}`);
    }
    unread = false;
    fs.renameSync(`${configFile}.tmp`, configFile);
  }
  /** Takes the passphrase out of settings that were kept because they could not be read. Those can be cut off anywhere. */
  function cleanKept(known) {
    if (demo || !fs.existsSync(dataDir)) return;
    for (const name of fs.readdirSync(dataDir).filter((n) => n.startsWith('config.json.unreadable-'))) {
      const file = path.join(dataDir, name); const text = fs.readFileSync(file, 'latin1'); // every byte stays as it is
      let clean = text.replace(/("passphrase"\s*:\s*)"(?:[^"\\]|\\.)*(?:"|\\?$)/g, '$1null');
      if (known?.length > 3) clean = clean.replaceAll(Buffer.from(JSON.stringify(known).slice(1, -1)).toString('latin1'), '');
      let whole = true; try { JSON.parse(clean); } catch { whole = false; }
      if (!whole && !/"passphrase"\s*:\s*null/.test(clean)) { fs.unlinkSync(file); continue; } // it may be in there under a damaged name
      if (clean === text) continue;
      fs.writeFileSync(`${file}.tmp`, clean, { mode: 0o600, encoding: 'latin1', flush: true });
      fs.renameSync(`${file}.tmp`, file);
    }
  }
  /** For saving that nobody asked for: a full disk must not stop what was going on. */
  const trySave = () => { try { saveConfig(); } catch (err) { console.error(`Settings could not be saved: ${err.message}`); } };

  // What each screen shows in each situation. Settings from before v1 are carried over by Setup.
  let saved = null;
  if (!demo && fs.existsSync(configFile)) {
    try { saved = JSON.parse(fs.readFileSync(configFile, 'utf8')); } catch (err) { unread = true; console.error(`Ignoring unreadable ${configFile}: ${err.message}`); }
  }
  const copy = keep(demo ? null : dataDir, 'setup.json', (raw) => raw ?? null); // see whole() in setup.js
  const setup = new Setup(whole(saved, copy.value), (data, { auto = false } = {}) => {
    const before = config.setup;
    config.setup = data;
    if (auto) trySave(); else try { saveConfig(); } catch (err) { config.setup = before; throw err; } // a full disk must not keep a ship from its cockpit
    try { copy.set(data); } catch (err) { console.error(`The copy of the setup could not be saved: ${err.message}`); }
    const bare = setup.forDevices();
    for (const v of viewers) send(v, 'setup', v.device ? bare : data);
    screenWindows?.desk?.(data.desk.map((d) => d.screen));
  });
  config.setup = setup.all();

  // The demo never writes to the player's own data: what is added there lasts until it closes.
  const uploadsDir = demo ? path.join(os.tmpdir(), `starglass-demo-${randomUUID()}`) : dataDir;
  const uploads = new Uploads(uploadsDir);
  if (!demo) for (const problem of uploads.copyOld(PUBLIC).problems) console.error(`Not copied: ${problem}`);
  uploads.onChange = () => broadcast('uploads', {});

  const features = createFeatures({
    log, dataDir: demo ? null : dataDir, demo, version, windowsApp, client, setup, uploads, broadcast,
    latest: () => (last && Date.now() - lastAt < FRESH_MS ? last : null), config: () => ({ gamePort: config.gamePort, remembered: Boolean(config.passphrase) }), network, screenWindows, backupHooks, saveLogbook: () => logbook.save(), checkupProbes, // tests put their own in, so that they do not ask a copy that is in use
    secrets: () => [config.passphrase, client.passphrase, code()?.code], // only for the check-up, which takes them out of its report
  });
  const api = {
    'POST /api/connect': (body) => {
      if (demo) throw new Error('Demo mode is running. Restart without --demo to connect to the game.');
      const gamePort = validPort(body.port ?? config.gamePort);
      const pass = body.passphrase ? checkPassphrase(body.passphrase) : checkPassphrase(config.passphrase);
      const remember = body.passphrase ? Boolean(body.remember) : true;
      config = { ...config, gamePort, passphrase: remember ? pass : null };
      saveConfig();
      if (!remember) cleanKept(pass);
      client.connect(gamePort, pass);
      return info();
    },
    'POST /api/disconnect': () => (client.disconnect(), info()),
    'POST /api/forget': () => {
      const known = config.passphrase;
      config.passphrase = null;
      saveConfig();
      cleanKept(known);
      return info();
    },
    'GET /api/network': () => network(),
    'POST /api/network': async (body) => {
      if (typeof body.on !== 'boolean') throw new Error('Choose on or off.');
      if (body.on) { await openLan(); startAdding(); checkNetworks(); } else { await closeLan(); adding = null; }
      config.network.on = body.on;
      saveConfig();
      return network();
    },
    'POST /api/network/add': (body) => {
      if (body.stop) adding = null; else { if (!lan) throw new Error('Turn on home network access first.'); startAdding(); checkNetworks(); }
      return network();
    },
    'POST /api/network/remove': (body) => {
      const all = body.id === 'all';
      if (!all && !config.network.devices.some((d) => d.id === body.id)) throw new Error('That device is no longer in the list.');
      config.network.devices = all ? [] : config.network.devices.filter((d) => d.id !== body.id);
      signOut(all ? null : body.id); // first: a full disk must not keep its screens open
      saveConfig();
      return network();
    },
    'POST /api/seen': ({ screen, width, height }) => {
      if (!/^[1-9]$/.test(String(screen)) || ![width, height].every((v) => Number.isInteger(v) && v >= 200 && v <= 10000)) throw new Error('That is not the size of a screen.');
      see({ sizes: { ...seenNow().sizes, [screen]: [width, height] } }); return {};
    },
    'POST /api/trigger': async (body) => {
      const wrong = untimely(body.stamp);
      if (wrong) { client.emit('press', { action: String(body.action), result: wrong[0] }); throw new Error(wrong[1]); }
      const r = await client.trigger(String(body.action), Number(body.holdMs) || 0);
      return { status: r.status.replace('TRIGGER_GAME_ACTION_STATUS_', ''), message: r.message };
    },
    // Only the Windows app has windows of its own for the screens (desktop/windows.js).
    ...(screenWindows && {
      'GET /api/my-screens': () => screenWindows.list(),
      'POST /api/my-screens': (body) => screenWindows.include(body.screen, body.on === true),
      'POST /api/my-screens/auto': (body) => screenWindows.setAuto(body),
      'POST /api/my-screens/open': (body) => screenWindows.open(body.screen, Object.hasOwn(SITUATIONS, body.at ?? '') ? body.at : undefined),
    }),
    ...shortcutApi,
    // Only the Windows app can update itself (desktop/updater.js).
    ...(updater && {
      'GET /api/updates': () => updater.state(), 'POST /api/updates': () => updater.check(), 'POST /api/updates/cancel': () => updater.cancel(),
      'POST /api/updates/install': (body) => { updater.start(String(body.version)); return updater.state(); },
    }),
    'POST /api/actions/refresh': () => (client.refreshActions(), {}),
    ...logbookApi(logbook), ...setupApi(setup, features.parts.checklists.lists), ...setupDeviceApi(setup, opens), ...uploadsApi(uploads), ...features.api,
  };
  // Handlers that read the request themselves, such as uploads: (req, url) => what to answer. Only on this PC.
  const rawApi = { ...setupRawApi(setup, features.parts.checklists.lists), ...uploadsRaw(uploads), ...features.raw };

  const sendFile = (res, file, code = 200, type = TYPES[path.extname(file).toLowerCase()]) => {
    res.writeHead(code, { ...HEADERS, 'Content-Type': type });
    pipeline(fs.createReadStream(file), res, () => {}); // also closes the file when the browser goes away halfway
  };
  const keyCookie = (key) => `${COOKIE}=${key}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`;

  /** One bad request must never stop the server: every screen would go down with it. */
  const answer = (remote) => (req, res) => reply(remote, req, res).catch((err) => {
    if (res.headersSent || res.destroyed) return res.destroy();
    if (err.code !== 'ERR_INVALID_URL' && err.code !== 'ECONNRESET') console.error(`A request failed: ${err.message}`);
    res.writeHead(400, { ...HEADERS, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Bad request' }));
  });
  async function reply(remote, req, res) {
    const json = (code, data) => {
      res.writeHead(code, { ...HEADERS, 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    // Other websites open in the browser can also reach localhost. The Host check stops DNS
    // rebinding; the custom header on POSTs cannot be sent cross-site without a CORS grant.
    const own = req.socket.localPort;
    const names = ['127.0.0.1', 'localhost', ...(remote ? [...addresses().map((a) => a.address), pcName()] : [])];
    if (!names.some((n) => n && req.headers.host?.toLowerCase() === `${n}:${own}`)) return json(403, { error: 'Forbidden' });
    if (remote && !isHome(req.socket.remoteAddress)) return json(403, { error: 'Forbidden' });
    if (req.method === 'POST' && req.headers['x-kneeboard'] !== '1') return json(403, { error: 'Forbidden' });

    const url = new URL(req.url, 'http://localhost');
    const { pathname } = url;

    const page = (name, code) => sendFile(res, path.join(PUBLIC, name), code);
    const device = remote ? known(req) : null;
    if (device) trusted.add(req.socket.remoteAddress);
    if (remote) {
      const link = req.method === 'GET' && /^\/join\/([^/]*)$/.exec(pathname);
      if (link || (req.method === 'POST' && pathname === '/api/join')) {
        if (link && device) { res.writeHead(303, { ...HEADERS, Location: '/' }); return res.end(); } // already joined
        let typed = link?.[1];
        if (!link) {
          let raw = '';
          for await (const chunk of req) { raw += chunk; if (raw.length > 1000) return json(413, { error: 'Request too large' }); }
          try { typed = JSON.parse(raw).code; } catch { typed = ''; }
        }
        if (guesses.blocked()) return link ? page('join.html', 429) : json(429, { error: 'Too many wrong codes. Wait a minute, then try again.' });
        if (!code()) return link ? page('join.html', 401) : json(401, { error: 'That code has run out. Press Add a device on the gaming PC.' });
        if (!same(tidyCode(typed), adding.code)) { guesses.miss(); return link ? page('join.html', 401) : json(401, { error: 'That code is not right. Check it on the gaming PC.' }); }
        if (!device) {
          if (config.network.devices.length >= MAX_DEVICES) return json(409, { error: 'Too many devices. Remove one on the gaming PC first.' });
          const key = newKey();
          const before = config.network.devices;
          config.network.devices = [...before, newDevice(hashOf(key), deviceName(req.headers['user-agent']))];
          try { saveConfig(); } catch (err) { config.network.devices = before; throw err; } // the device never got its key
          res.setHeader('Set-Cookie', keyCookie(key));
        }
        if (!link) return json(200, {});
        res.writeHead(303, { ...HEADERS, Location: '/' });
        return res.end();
      }
      if (!device && !(req.method === 'GET' && OPEN_FILES.has(pathname))) {
        return req.method === 'GET' && (pathname === '/' || pathname.startsWith('/screen/')) ? page('join.html', 401) : json(401, { error: 'This device needs the code from the gaming PC.' });
      }
      if (pathname.startsWith('/api/') && pathname !== '/api/stream' && !REMOTE_API.has(`${req.method} ${pathname}`) && !features.remote.has(`${req.method} ${pathname}`)) return json(403, { error: 'Only on the gaming PC' });
      if (pathname === '/') { showing.delete(device.id); return page('devices.html'); } // it left its screen for the list
    }

    if (pathname === '/api/stream') {
      if (remote) {
        if ([...viewers].filter((v) => v.device === device.id).length >= STREAMS_EACH) return json(429, { error: 'Too many screens are open on this device.' });
        res.device = device.id; device.seen = Date.now(); trySave();
        res.setHeader('Set-Cookie', keyCookie(cookieOf(req, COOKIE))); // renewed while in use
      }
      const named = url.searchParams.get('screens'); // 1,3 or nothing; not given at all when the page does not know
      res.screens = named === null ? null : [...new Set(named.split(',').filter((n) => /^[1-9]$/.test(n)).map(Number))];
      res.wallet = !remote || url.searchParams.get('wallet') === '1'; // a device asks for it while its view shows the balance
      res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/event-stream' });
      send(res, 'info', { ...info(), remote });
      send(res, 'status', client.status);
      send(res, 'actions', client.actions);
      send(res, 'session', sessionFor(res));
      send(res, 'setup', remote ? setup.forDevices() : setup.all());
      send(res, 'seen', seenNow());
      for (const [event, data] of features.events()) send(res, event, data);
      if (last && Date.now() - lastAt < FRESH_MS) sendReading([res]);
      viewers.add(res); send(res, 'open', openNow()); tellOpen();
      res.on('close', () => { viewers.delete(res); tellOpen(); });
      return;
    }

    const answerWith = (data) => {
      if (!(data instanceof Download)) return json(200, data);
      res.writeHead(200, { ...HEADERS, 'Content-Type': data.type, 'Content-Disposition': `attachment; filename="${data.name}"`, ...(data.size !== null && { 'Content-Length': data.size }) });
      if (data.body?.pipe) pipeline(data.body, res, () => {}); else res.end(data.body);
    };
    const takesRaw = !remote && rawApi[`${req.method} ${pathname}`];
    if (takesRaw) {
      try { return answerWith(await takesRaw(req, url)); } catch (err) { json(400, { error: err.message }); req.resume(); return; }
    }
    const handler = api[`${req.method} ${pathname}`];
    if (handler) {
      try {
        req.setEncoding('utf8'); // a letter can be split over two chunks
        let raw = '';
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > (pathname === '/api/views' ? MAX_VIEW : 10000)) return json(413, { error: 'Request too large' });
        }
        const body = raw ? JSON.parse(raw) : {};
        if (remote && pathname === '/api/trigger' && !SCREEN_ACTIONS.has(body?.action)) return json(403, { error: 'Not on the screens' });
        return answerWith(await handler(body, url, device, req));
      } catch (err) {
        return json(400, { error: err.message });
      }
    }

    if (req.method !== 'GET') return json(404, { error: 'Not found' });
    if (device && /^\/screen\/[a-z]*$/.test(pathname)) {
      const screen = url.searchParams.get('screen') ?? '';
      if (/^[1-9]$/.test(screen)) showing.set(device.id, Number(screen)); else showing.delete(device.id);
    }
    const added = uploads.fileFor(pathname) ?? features.file(pathname);
    if (added) return sendFile(res, added.file, 200, added.type);
    const file = path.join(PUBLIC, path.normalize(pathname === '/' ? 'index.html' : /^\/screen\/[a-z]*$/.test(pathname) ? 'screen.html' : pathname));
    if (!file.startsWith(PUBLIC + path.sep) || !TYPES[path.extname(file).toLowerCase()] || !fs.existsSync(file)) {
      return json(404, { error: 'Not found' });
    }
    // Checked on the file itself: Windows ignores case, and an address can be written many ways.
    if (remote && path.relative(PUBLIC, file).toLowerCase() === 'index.html') return json(403, { error: 'Only on the gaming PC' });
    sendFile(res, file);
  }
  const server = http.createServer(answer(false));

  async function openLan() {
    if (lan) return;
    lanError = '';
    const s = http.createServer({ requestTimeout: 15000, headersTimeout: 10000, connectionsCheckingInterval: 5000 }, answer(true));
    s.maxConnections = 300;
    s.timeout = 30000; // nothing sent or received; open screens get something every second
    // One address must not use up the connections of the others.
    const count = new Map();
    s.on('connection', (socket) => {
      const from = socket.remoteAddress; const n = (count.get(from) ?? 0) + 1;
      if (n > (trusted.has(from) ? DEVICE_CONNECTIONS : STRANGER_CONNECTIONS)) return socket.destroy();
      count.set(from, n);
      socket.once('close', () => { if (count.get(from) > 1) count.set(from, count.get(from) - 1); else count.delete(from); });
    });
    try {
      await new Promise((resolve, reject) => { s.once('error', reject); s.listen(lanPort, '0.0.0.0', resolve); });
      lan = s;
    } catch (err) {
      lanError = err.code === 'EADDRINUSE' ? `Port ${lanPort} is already in use by another program.` : err.message;
      throw new Error(lanError);
    }
  }
  async function closeLan() {
    const s = lan;
    if (!s) return;
    lan = null;
    s.closeAllConnections();
    await new Promise((r) => s.close(r));
  }

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });

  if (demo) {
    const { startMock, DEMO_PASSPHRASE } = await import('./mock.js');
    mock = await startMock({ start: demoStart, scenario });
    config.gamePort = mock.port;
    client.connect(mock.port, DEMO_PASSPHRASE);
  } else if (saved) {
    try {
      config = { gamePort: validPort(saved.gamePort), passphrase: saved.passphrase ?? null, setup: setup.all(), seen: seenIn(saved.seen), network: { on: saved.network?.on === true, clock: saved.network?.clock, devices: saved.network?.devices } };
      forgetDevices(new Set());
      if (config.network.devices.length) trySave(); // so that the clock is followed from start to start
      // Before, every device shared one key. Those devices stay joined, as one entry that can be removed.
      if (/^[0-9a-f]{64}$/.test(saved.network?.token ?? '')) config.network.devices.push(newDevice(hashOf(saved.network.token), 'Devices added earlier'));
      if (config.network.on) { await openLan().catch((err) => console.error(`Home network access is off: ${err.message}`)); checkNetworks(); }
      if (config.passphrase) client.connect(config.gamePort, checkPassphrase(config.passphrase));
    } catch (err) {
      unread = true;
      console.error(`Ignoring unreadable ${configFile}: ${err.message}`);
    }
  }

  // Only now: a copy that found its port taken has no settings loaded, and must never save.
  const tick = setInterval(sendSession, 1000);
  const autosave = setInterval(() => logbook.save(), 30000); // also with no session: the last one may still be waiting for the disk
  // A screen can stay open for months, so devices are also checked while running.
  const deviceCheck = setInterval(() => {
    forgetDevices(new Set([...viewers].map((v) => v.device).filter(Boolean)));
    trySave();
  }, 60 * 60 * 1000);

  /** Takes the settings of an older copy, unless some are saved here. Home network access stays off: that is asked for here. */
  function takeSettings(old) {
    if (fs.existsSync(configFile)) return false;
    const before = config;
    const gamePort = validPort(old.gamePort ?? config.gamePort);
    const passphrase = old.passphrase ? checkPassphrase(old.passphrase) : null;
    config = { ...config, gamePort, passphrase };
    try { setup.restore(old.setup ?? old); } catch (err) { config = before; throw err; } // also saves
    if (passphrase) client.connect(gamePort, passphrase);
    broadcast('info', info());
    return true;
  }

  return {
    url: `http://127.0.0.1:${server.address().port}`,
    playing: () => Boolean(last && Date.now() - lastAt < FRESH_MS),
    /** The numbers of the screens on the player's desk. */
    desk: () => setup.desk.map((d) => d.screen),
    backupForUpdate: () => features.parts.backup.forUpdate(),
    /** See older-copy.js. Not a route: only the program itself may read a folder. */
    bringOver(folder) {
      if (demo) throw new Error('This is the demo, which keeps nothing. Quit it, start Star Glass without the demo, then try again.');
      return bringOver(folder, { dataDir, logbook, uploads, takeSettings });
    },
    async close() {
      clearInterval(tick);
      clearInterval(autosave);
      clearInterval(deviceCheck);
      const parts = features.close();
      client.disconnect(); // also finishes and saves the session
      logbook.save(); // and whatever is left of an earlier one
      for (const v of viewers) v.end();
      await closeLan(); await parts;
      mock?.stop();
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
      if (demo) try { fs.rmSync(uploadsDir, { recursive: true, force: true }); } catch (err) { console.error(`The files of the demo could not be deleted: ${err.message}`); }
    },
  };
}

function openBrowser(url) {
  const [cmd, args] =
    process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin' ? ['open', [url]]
    : ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const asked = process.argv.find((a) => /^--demo(=|$)/.test(a)); const demo = Boolean(asked);
  const scenario = asked?.split('=')[1] ?? null; // --demo=ground: see SCENARIOS in mock.js
  const port = Number(process.env.KNEEBOARD_PORT) || 4270;
  const open = process.argv.includes('--open');
  if (Number(process.versions.node.split('.')[0]) < 20) { console.error(`Star Glass needs Node.js 20 or newer; this is ${process.versions.node}. Get the LTS version from https://nodejs.org`); process.exit(1); }
  const dataDir = dataFolder(ROOT);
  try {
    if (!demo && moveData(path.join(ROOT, 'data'), dataDir)) console.log(`Your settings and logbook were moved to ${dataDir}`);
  } catch (err) { console.error(`Settings could not be moved to ${dataDir}: ${err.message}`); }
  try {
    const app = await startServer({ port, demo, scenario, dataDir, version: JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version });
    console.log(`Star Glass is running at ${app.url}${demo ? ' (demo data)' : ''}`);
    console.log('Keep this window open while you play. Press Ctrl+C to stop.');
    if (open) openBrowser(app.url);
    for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => app.close().then(() => process.exit(0)));
  } catch (err) {
    const url = `http://127.0.0.1:${port}`;
    const mine = err.code === 'EADDRINUSE' && await fetch(`${url}/api/network`, { signal: AbortSignal.timeout(3000) }).then((r) => r.json()).then((n) => 'addresses' in n, () => false);
    if (mine) {
      console.log(`Star Glass is already running at ${url}. Opening it.`);
      if (open) openBrowser(url);
      process.exit(0);
    }
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} is in use by another program. Close it, then start Star Glass again.` : err.code === 'EFOLDERINUSE' ? err.message : err);
    process.exit(1);
  }
}

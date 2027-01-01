// Star Glass as a Windows app: the same server as `npm start`, with a tray icon instead of a black window.
// Flags: --updated (the installer started it after an update; also in the background), --demo or --demo=ground, --background (do not open the browser), --quit (close the running copy).
// STARGLASS_DATA uses another data folder, for tests.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BaseWindow, BrowserWindow, dialog, ipcMain, Menu, shell, Tray } from 'electron';
import { startServer } from '../src/server.js';
import { logFailedStart, processGone } from '../src/logs.js';
import { toldAs } from '../src/older-copy.js';
import { dataFolder } from '../src/storage.js';
import { loadAbout } from './about.js';
import { addDevice } from './devices.js';
import { allowDevices, checkFirewall } from './firewall.js';
import { loginItem, relaunchArgs, saveWelcomed, wasWelcomed, webPort } from './settings.js';
import { afterUpdate, createUpdater, isInstalled } from './updater.js';
import { createWindows } from './windows.js';
import { withGame } from './with-game.js';

const here = (name) => fileURLToPath(new URL(name, import.meta.url));
const about = loadAbout();
const dataDir = process.env.STARGLASS_DATA || dataFolder(here('..'));
const asked = process.argv.find((a) => /^--demo(=|$)/.test(a));
const updated = process.argv.includes('--updated');
const background = updated || process.argv.includes('--background');

let server = null;
let updater = null;
const screens = createWindows({ dataDir: asked ? null : dataDir, site: () => server.url, chosen: (n) => game.chosen(n), changed: () => { if (tray) drawMenu(); }, waiting: () => game.waiting() });
const game = withGame(screens);
let stopping = null;
let tray = null;
let guard = null; // see watchForShutdown
let aboutWindow = null;
let busy = false; // one tray question at a time

app.setAppUserModelId('StarGlass.Desktop');
app.setPath('userData', path.join(dataDir, 'window')); // also keeps a test copy apart from the real one

if (!app.requestSingleInstanceLock() || process.argv.includes('--quit')) app.exit(0);
else {
  app.on('second-instance', (_event, argv) => {
    if (argv.includes('--quit')) app.quit();
    else if (aboutWindow) aboutWindow.focus();
    else if (!argv.includes('--background')) openPage();
  });
  app.on('window-all-closed', () => {}); // the tray icon keeps it running
  app.on('before-quit', (event) => { event.preventDefault(); stop().then(() => app.exit(0)); });
  // These do not stop the app by themselves, so without this nobody would know.
  process.on('unhandledRejection', (err) => console.error(err));
  app.on('render-process-gone', (_event, _contents, how) => processGone('A window', how));
  app.on('child-process-gone', (_event, how) => processGone(how.type, how));
  app.whenReady().then(start).catch((err) => { if (!asked) logFailedStart(dataDir, err); dialog.showErrorBox('Star Glass could not start', err.message); app.exit(1); });
}

async function start() {
  Menu.setApplicationMenu(null);
  watchForShutdown();
  ipcMain.handle('about', () => ({ ...about, version: app.getVersion(), folder: dataDir, first: !server }));
  ipcMain.on('donate', () => shell.openExternal(about.donate));
  if (!wasWelcomed(dataDir, about.notice) && !await welcome()) return app.quit();

  const update = asked ? null : afterUpdate(dataDir, app.getVersion());
  updater = createUpdater({
    repository: about.repository, current: app.getVersion(), dataDir, installed: !asked && isInstalled(process.execPath, app.isPackaged),
    playing: () => server.playing(), backup: () => server.backupForUpdate(), close: async () => { await stop(); app.exit(0); }, changed: showUpdate,
  });
  const port = webPort();
  try {
    server = await startServer({ port, demo: Boolean(asked), scenario: asked?.split('=')[1] ?? null, dataDir, version: app.getVersion(), windowsApp: true, screenWindows: screens, onStatus: game.status, backupHooks: { chooseFolder, restart },
      updater });
  } catch (err) {
    if (err.code !== 'EADDRINUSE') throw err;
    return portTaken(port);
  }
  screens.reload(); screens.desk(server.desk());
  tray = new Tray(here('icon.ico'));
  tray.setToolTip(tip());
  tray.on('click', () => openPage());
  drawMenu();
  screens.watchMonitors(game.monitors);
  game.ready();
  if (!background) openPage();
  if (update && !update.ok) console.error('The last update did not finish. The old version still runs.');
  if (update) tray.displayBalloon({ iconType: update.ok ? 'info' : 'warning', title: update.ok ? `Star Glass is updated to ${update.to}` : 'The update did not finish', content: update.ok ? 'Everything of yours is still here.' : `You still have version ${app.getVersion()}. Nothing of yours is lost.` });
}

const tip = () => (asked ? 'Star Glass (demo data)' : 'Star Glass');
/** The state of an update, beside the clock. */
function showUpdate({ step, got, size }) {
  tray?.setToolTip(!step ? tip() : step === 'download' ? `${tip()}: downloading the update, ${Math.floor((got / size) * 100)}%` : `${tip()}: updating`);
}

/** Closes the server, which also saves the logbook. The saving is done before this returns. */
function stop() {
  game.close();
  stopping ??= Promise.race([Promise.resolve(server?.close()).catch((err) => console.error(err.message)), new Promise((r) => setTimeout(r, 5000))]);
  return stopping;
}

/** Closes and starts again, for a backup that is to be put back. In the background: the page that asked for it is still open. The new copy waits until this one is gone, so it finds the ports and the folder free. */
async function restart() {
  await stop();
  app.relaunch({ args: relaunchArgs(process.argv) });
  app.exit(0);
}

/** Windows tells only windows that it is shutting down, so one hidden window listens for it. */
function watchForShutdown() {
  guard = new BaseWindow({ show: false, title: 'Star Glass' });
  guard.on('session-end', stop);
  guard.on('close', () => app.quit());
}

function openPage(page = '') {
  if (server) shell.openExternal(server.url + page);
}

async function portTaken(port) {
  const url = `http://127.0.0.1:${port}`;
  const mine = await fetch(`${url}/api/network`, { signal: AbortSignal.timeout(3000) }).then((r) => r.json()).then((n) => 'addresses' in n, () => false);
  if (!mine) await tell({ title: `Port ${port} is in use by another program.`, detail: 'Close that program, then start Star Glass again.' });
  else if (await ask({ title: 'Star Glass is already running.', yes: 'Open it', no: 'Close', detail: 'That copy was started with start.bat or npm. To use this app instead, close its black window, then start Star Glass again.' })) await shell.openExternal(url);
  app.quit();
}

// ---- windows and questions ----------------------------------------------------------------------
async function ask({ title, detail, yes, no = 'Cancel' }) {
  const { response } = await dialog.showMessageBox({ type: 'info', title: 'Star Glass', message: title, detail, buttons: [yes, no], defaultId: 0, cancelId: 1, noLink: true });
  return response === 0;
}
const tell = ({ title, detail }) => dialog.showMessageBox({ type: 'info', title: 'Star Glass', message: title, detail, buttons: ['OK'], noLink: true });

function showAbout() {
  if (aboutWindow) return aboutWindow.focus();
  aboutWindow = new BrowserWindow({
    width: 760, height: 780, title: 'Star Glass', icon: here('icon.ico'), backgroundColor: '#121311', maximizable: false, fullscreenable: false,
    webPreferences: { preload: here('preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  aboutWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  aboutWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  aboutWindow.on('closed', () => { aboutWindow = null; });
  aboutWindow.loadFile(here('about.html'));
}

/** The first window. True when the user starts the app from it, false when they close it. */
function welcome() {
  return new Promise((done) => {
    showAbout();
    ipcMain.once('accept', () => {
      try { saveWelcomed(dataDir, about.notice); } catch (err) { console.error(`This choice could not be saved: ${err.message}`); }
      done(true);
      aboutWindow?.close();
    });
    aboutWindow.on('closed', () => done(false));
  });
}

// ---- tray ---------------------------------------------------------------------------------------
function drawMenu() {
  // Start with Windows needs a fixed program, which a copy run from source does not have.
  const item = loginItem(process.execPath);
  const startsItself = app.isPackaged && app.getLoginItemSettings(item).executableWillLaunchAtLogin;
  const { mine, auto } = screens.list();
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open', click: () => openPage() },
    { label: 'Open my screens', click: once(async () => screens.open()) },
    { label: 'Open my screens with the game', type: 'checkbox', checked: mine.length > 0 && auto.open, enabled: mine.length > 0, click: once(async () => screens.setAuto({ open: !auto.open })) },
    { label: 'Close my screens after the game', type: 'checkbox', checked: mine.length > 0 && auto.close, enabled: mine.length > 0, click: once(async () => screens.setAuto({ close: !auto.close })) },
    { label: 'Add a device', click: once(add) },
    { type: 'separator' },
    { label: 'Start with Windows', type: 'checkbox', checked: startsItself, enabled: app.isPackaged, click: () => { app.setLoginItemSettings({ ...item, openAtLogin: !startsItself }); drawMenu(); } },
    { label: 'Bring over an older copy...', click: once(older) },
    { label: 'Check for updates', click: once(update) },
    { label: 'About and privacy', click: showAbout },
    { label: "Something's wrong", click: () => openPage('/#checkup') },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]));
}

const once = (step) => async () => {
  if (busy) return drawMenu(); // Windows has already turned the tick over
  busy = true;
  try { await step(); } catch (err) { drawMenu(); await tell({ title: 'That did not work.', detail: err.message }); } finally { busy = false; }
};

async function add() {
  const call = async (where, body) => {
    const r = await fetch(server.url + where, body ? { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify(body) } : {});
    const answer = await r.json();
    if (!r.ok) throw new Error(answer.error);
    return answer;
  };
  const program = process.execPath;
  if (await addDevice({ call, ask, tell, check: (port) => checkFirewall(port, program), allow: (port, blocks) => allowDevices(port, program, blocks) })) openPage('/#screens');
}

async function older() {
  const { canceled, filePaths } = await dialog.showOpenDialog({ title: 'Choose the folder of the older copy', buttonLabel: 'Bring over', properties: ['openDirectory'] });
  if (!canceled && filePaths[0]) await tell(toldAs(server.bringOver(filePaths[0])));
}

/** For the Backup page. Resolves with null when the player closes the window. */
async function chooseFolder(from) {
  const { canceled, filePaths } = await dialog.showOpenDialog({ title: 'Choose a folder for the automatic backups', buttonLabel: 'Use this folder', defaultPath: from, properties: ['openDirectory', 'createDirectory'] });
  return canceled ? null : filePaths[0] ?? null;
}

async function update() {
  const { title, detail, page, install, playing } = await updater.check();
  if (install) {
    const text = `${detail}\n\n${playing ? 'The game is running. Your screens and buttons will not work during the update, so wait for a safe moment.\n\n' : ''}Update now makes a backup, downloads ${Math.round(install.size / 1e6)} MB from GitHub, installs it and opens Star Glass again.`;
    if (!await ask({ title, detail: text, yes: 'Update now', no: 'Not now' }) || await updater.start(install.version).done) return;
    const { problem } = updater.state(); if (problem) await tell({ title: 'The update did not work.', detail: problem });
  } else if (!page) await tell({ title, detail });
  else if (await ask({ title, detail, yes: 'Open releases page', no: 'Close' })) await shell.openExternal(page);
}

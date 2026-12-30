// The one-press update: makes a backup, downloads the new installer, checks it and runs it. Only after a press, and only
// for the release that the player was shown. Knows nothing of Electron, so that tests can run all of it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { words } from '../src/backup-files.js';
import { checkForUpdates, compareVersions } from './updates.js';

const QUIET_MS = 30_000; // a download that stands still for this long has failed
const SEEN_MS = 1500; // the page asks each half second, and must hear "install" before the server goes
const folderOf = (dataDir) => path.join(dataDir, 'update');
const noteOf = (dataDir) => path.join(folderOf(dataDir), 'update.json');
const LOST = 'The download stopped. Check your internet connection, then try again.';
const said = (text) => new Error(text);

/** Whether this is a copy that the installer put there, and not one that was only unpacked or runs from source. */
export const isInstalled = (exe, packaged) => Boolean(packaged) && fs.existsSync(path.join(path.dirname(exe), `Uninstall ${path.basename(exe)}`));

/** Starts the installer on its own, so that it lives on when Star Glass closes. Fails when Windows does not let it start. */
export const runInstaller = (file) => new Promise((ok, no) => {
  const child = spawn(file, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore', cwd: os.tmpdir() });
  child.once('error', no); child.once('spawn', () => { child.unref(); ok(); });
});

/** Downloads to `file` only when size and SHA-256 are those of the release. */
export async function download(url, file, { size, sha256 }, { ask = fetch, quiet = QUIET_MS, signal, got = () => {} } = {}) {
  const stop = new AbortController(); const cancel = () => stop.abort(); let timer = null;
  const awake = () => { clearTimeout(timer); timer = setTimeout(cancel, quiet); };
  signal?.addEventListener('abort', cancel); if (signal?.aborted) cancel();
  const part = `${file}.part`; let out = null; let done = 0; const sum = createHash('sha256');
  const net = async (work) => { try { return await work; } catch { throw said(LOST); } };
  try {
    awake();
    const res = await net(ask(url, { headers: { 'User-Agent': 'Star-Glass' }, signal: stop.signal }));
    if (res.status !== 200 || !res.body) throw said(`GitHub did not give the file (${res.status}).`);
    out = await fs.promises.open(part, 'w');
    const parts = res.body[Symbol.asyncIterator]();
    for (;;) {
      const { done: end, value } = await net(parts.next()); if (end) break;
      awake(); done += value.length;
      if (done > size) { cancel(); throw said('The downloaded file is not the right one. Nothing was installed.'); }
      sum.update(value); await out.writeFile(value); got(done);
    }
    clearTimeout(timer);
    if (done < size) throw said(LOST);
    if (sum.digest('hex') !== sha256) throw said('The downloaded file is damaged or not the right one. Nothing was installed.');
    await out.sync(); await out.close(); out = null;
    await fs.promises.rename(part, file);
  } finally {
    clearTimeout(timer); signal?.removeEventListener('abort', cancel);
    await out?.close().catch(() => {}); await fs.promises.rm(part, { force: true }).catch(() => {});
  }
}

/**
 * Called at each start. After an update: { ok, from, to }. Else null. The installer is deleted once its version runs;
 * after a failed one it stays until the next start, so that the player can run it by hand.
 */
export function afterUpdate(dataDir, version) {
  const dir = folderOf(dataDir); let note = null;
  try { note = JSON.parse(fs.readFileSync(noteOf(dataDir), 'utf8')); } catch { /* no update, or one that was cut off */ }
  const ok = note && compareVersions(version, note.to) === 0;
  try { fs.rmSync(noteOf(dataDir), { force: true }); } catch { /* then it is told once more */ }
  // The installer that started this copy may still be closing, so this keeps trying for a while.
  if (!note || ok) try { fs.rmSync(dir, { recursive: true, force: true }); } catch { fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 1000 }).catch(() => {}); }
  return note && { ok, from: String(note.from), to: String(note.to) };
}

/**
 * installed: see isInstalled. playing(): readings are coming in. backup(): makes one, or throws. close(): leaves Star Glass.
 * changed(state): for the icon beside the clock.
 */
export function createUpdater({ repository, current, dataDir, installed, playing = () => false, backup, close, changed = () => {}, ask = fetch, run = runInstaller, quiet, seen = SEEN_MS }) {
  let offer = null; let stop = null;
  let state = { step: null, version: null, got: 0, size: 0, problem: '', file: '' };
  const set = (next) => { state = { ...state, ...next }; changed(state); };

  async function check() {
    const { install, ...told } = await checkForUpdates(repository, current, { ask });
    if (!state.step) offer = installed ? install ?? null : null;
    return { ...told, playing: playing(), install: offer && { version: offer.version, size: offer.size } };
  }

  async function work(it, signal) {
    const dir = folderOf(dataDir); const file = path.join(dir, it.name); const cancelled = () => { if (signal.aborted) throw said(''); };
    try {
      await backup(); cancelled();
      set({ step: 'download' });
      await fs.promises.rm(dir, { recursive: true, force: true }); await fs.promises.mkdir(dir, { recursive: true });
      await download(it.url, file, it, { ask, quiet, signal, got: (got) => set({ got }) });
      cancelled(); stop = null; // from here on it goes through
      set({ step: 'install', file });
      await fs.promises.writeFile(noteOf(dataDir), JSON.stringify({ from: current, to: it.version }));
      await new Promise((r) => setTimeout(r, seen));
      try { await run(file); } catch { await fs.promises.rm(noteOf(dataDir), { force: true }).catch(() => {}); throw said(`Windows did not let the installer start. You can run it yourself: ${file}`); }
    } catch (err) {
      const problem = signal.aborted ? '' : words(err);
      if (problem) console.error(`The update did not work: ${err.code ?? err.message}`);
      set({ step: null, problem }); stop = null; return false;
    }
    await close(); return true;
  }

  return {
    check, state: () => ({ ...state, current }),
    /** version: the one the player agreed to. The promise in `done` is false when nothing was installed. */
    start(version) {
      if (state.step) throw said('The update is already on its way.');
      if (!offer || offer.version !== version) throw said('Press Check for updates again.');
      stop = new AbortController(); set({ step: 'backup', version, got: 0, size: offer.size, problem: '', file: '' });
      return { done: work(offer, stop.signal) };
    },
    cancel() { stop?.abort(); return { ...state, current }; },
  };
}

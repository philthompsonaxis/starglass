// Backup and restore, for the "Backup" page: one file to keep, one made by itself each day, and putting one back. What is
// in a backup is in backup-files.js; how it is put back, at the next start, in backup-restore.js. Only on the gaming PC.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Download } from './api.js';
import { keep } from './keep.js';
import { MOST_TOTAL, dayOf, makeBackup, momentOf, stateOf, words } from './backup-files.js';
import { clearStage, confirm, forgetResult, resultOf, stage } from './backup-restore.js';

const KEPT = 5; // automatic ones
const DAY_MS = 20 * 60 * 60 * 1000; // someone who plays every evening does not start at the same minute
const FIRST_MS = 30_000; const EVERY_MS = 30 * 60_000;
const WAIT_MS = 10 * 60_000; // how long a file that was made to be downloaded waits for that
const CLOSE_MS = 1500; // a drive on the network may never answer
const AUTO = /^star-glass-auto-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})(-\d+)?\.zip$/;
const BEFORE = /^star-glass-before-update-\d{4}-\d{2}-\d{2}-\d{6}\.zip$/;
const LOOSE = /^star-glass-[0-9a-f]{16}\.zip\.tmp(\.part)?$/;
const DEMO = 'This is the demo, which keeps nothing. Quit it and start Star Glass without the demo.';
const BUSY = 'Star Glass is still working on another backup. Try again in a moment.';

/** The settings of this part. made: the automatic backups that this copy of Star Glass wrote, and so may delete. */
const clean = (raw) => ({
  version: 1, on: raw?.on !== false, folder: typeof raw?.folder === 'string' && path.isAbsolute(raw.folder) ? raw.folder : null, id: /^[0-9a-f]{8}$/.test(raw?.id) ? raw.id : randomBytes(4).toString('hex'),
  made: (Array.isArray(raw?.made) ? raw.made : []).filter((m) => typeof m?.folder === 'string' && AUTO.test(m.name) && Number.isFinite(m.at)).map(({ folder, name, at, state, left }) => ({ folder, name, at, state: String(state ?? ''), left: Array.isArray(left) ? left.filter((n) => typeof n === 'string').slice(0, 10) : [] })).slice(-100),
});
const real = async (dir) => { try { return await fs.promises.realpath(dir); } catch { return path.resolve(dir); } };
const within = (dir, parent) => { const r = path.relative(parent.toLowerCase(), dir.toLowerCase()); return !r || (!r.startsWith('..') && !path.isAbsolute(r)); };

/** backupHooks: { chooseFolder(from), restart() } from the Windows app; firstMs, everyMs and now for tests. */
export function create({ dataDir, version, setup, config, saveLogbook, backupHooks = {} }) {
  const { chooseFolder = null, restart = null, firstMs = FIRST_MS, everyMs = EVERY_MS, now = Date.now } = backupHooks;
  const run = randomBytes(8).toString('hex'); // another one after a restart
  const demo = !dataDir; const kept = keep(dataDir, 'backup.json', clean); const usual = demo ? null : path.join(dataDir, 'backups');
  const folder = () => kept.value.folder ?? usual; const mine = () => kept.value.made.filter((m) => m.folder === folder());
  let closed = false; let making = null; let again = false; let problem = ''; let failed = null; let choosing = false;
  let ready = null; let wait = null; // { id, file }: made and not downloaded yet
  let staged = null; let working = null; // { id, ready, made, starGlass, counts, files }
  const all = () => ({ dataDir, setup, version, gamePort: () => config().gamePort, save: saveLogbook, now: now(), stopped: () => closed });
  const notDemo = () => { if (demo) throw new Error(DEMO); };
  const save = (next) => { try { kept.set({ ...kept.value, ...next }); } catch (err) { throw new Error(`This could not be saved. ${words(err)}`); } };

  // ---- by itself ----
  /** Makes one when it is time. asked: the player just turned it on or picked a folder, so it shows at once whether that works. Never throws. */
  function auto(asked = false) {
    if (demo || closed || !kept.value.on) return Promise.resolve();
    if (making) { again ||= asked; return making; }
    return making = (async () => {
      const dir = folder();
      try {
        const last = mine().at(-1); const t = now(); const early = last && t >= last.at && t - last.at < DAY_MS;
        if (early && !asked) return;
        const state = await stateOf(all()); if (!state) return;
        const there = last && await fs.promises.stat(path.join(dir, last.name)).then(() => true, () => false);
        if (there && (early || last.state === state)) { problem = ''; failed = null; return; }
        if (kept.value.folder) await fs.promises.access(dir); else await fs.promises.mkdir(dir, { recursive: true }); // a folder of the player's is not made: its drive may be unplugged
        save({}); // when this cannot be saved, each try would make another file that nobody knows of
        let name = `star-glass-auto-${momentOf(t)}.zip`; for (let n = 2; await fs.promises.stat(path.join(dir, name)).then(() => true, () => false); n++) name = `star-glass-auto-${momentOf(t)}-${n}.zip`;
        const { left } = await makeBackup(path.join(dir, name), { ...all(), part: path.join(dir, `star-glass-auto-${kept.value.id}.part`) }); // one name, so that a power cut leaves one at most
        try { save({ made: [...kept.value.made, { folder: dir, name, at: t, state, left }] }); } catch (err) { await fs.promises.rm(path.join(dir, name), { force: true }).catch(() => {}); throw err; }
        problem = ''; failed = null;
        await tidy(dir);
      } catch (err) {
        if (closed) return;
        const why = words(err); if (why !== problem) console.error(`The automatic backup could not be made: ${why}`); // once, not every half hour
        problem = why; failed = now();
      }
    })().finally(() => { making = null; if (again) { again = false; auto(true); } });
  }
  /** Deletes the oldest ones, and only those this copy of Star Glass made: two PCs can use one folder in the cloud. */
  async function tidy(dir) {
    const here = kept.value.made.filter((m) => m.folder === dir); const gone = new Set();
    const whole = here.filter((m) => !m.left.length).at(-1); // the last one with nothing left out stays, however old
    for (const m of here.slice(0, Math.max(0, here.length - KEPT)).filter((m) => m !== whole)) try { await fs.promises.rm(path.join(dir, m.name), { force: true }); gone.add(m); } catch (err) { console.error(`An old automatic backup could not be deleted: ${words(err)}`); }
    if (gone.size) save({ made: kept.value.made.filter((m) => !gone.has(m)) });
  }
  /** The automatic ones in the folder of now, newest first. */
  async function list() {
    const names = (await fs.promises.readdir(folder()).catch(() => [])).filter((n) => AUTO.test(n)).sort().reverse().slice(0, 20); const out = [];
    for (const name of names) { const s = await fs.promises.stat(path.join(folder(), name)).catch(() => null); const [, y, m, d, h, i, s2] = AUTO.exec(name); if (s?.isFile()) out.push({ name, at: new Date(y, m - 1, d, h, i, s2).getTime(), size: s.size }); }
    return out;
  }

  // ---- for the page ----
  async function status() {
    if (demo) return { demo, run };
    const here = await list(); const last = mine().at(-1);
    return {
      demo, run, can: { choose: Boolean(chooseFolder), restart: Boolean(restart) }, folder: dataDir,
      auto: { on: kept.value.on, folder: folder(), own: Boolean(kept.value.folder), making: Boolean(making), problem, failed, last: last ? { at: last.at, left: last.left, there: here.some((f) => f.name === last.name) } : null },
      list: here, waiting: staged && shown(), result: resultOf(dataDir),
    };
  }
  const shown = () => { const { files, ...s } = staged; return s; };
  /** Checks and unpacks a file. Nothing of the player's is touched. */
  async function look(file) { const s = await stage(file, dataDir); staged = { id: randomBytes(8).toString('hex'), ready: false, ...s }; return shown(); }
  /** One thing at a time with the files of this part. */
  const alone = async (work) => {
    notDemo(); if (working) throw new Error(BUSY);
    const mineNow = working = (async () => work())(); mineNow.catch(() => {});
    try { return await mineNow; } catch (err) { throw new Error(words(err)); } finally { working = null; }
  };
  const the = (id) => { if (!staged || staged.id !== id) throw new Error('This backup is not open any more. Choose it again.'); return staged; };
  const loose = () => path.join(dataDir, `star-glass-${randomBytes(8).toString('hex')}.zip.tmp`);
  const drop = async () => { clearTimeout(wait); const was = ready; ready = null; if (was) await fs.promises.rm(was.file, { force: true }).catch(() => {}); };

  let first = null; let every = null; let opened = Promise.resolve();
  if (!demo) {
    opened = fs.promises.readdir(dataDir).then((n) => Promise.all(n.filter((f) => LOOSE.test(f)).map((f) => fs.promises.rm(path.join(dataDir, f), { force: true })))).catch(() => {}); // from a run that was cut off
    first = setTimeout(auto, firstMs); every = setInterval(auto, everyMs); first.unref(); every.unref();
  }

  return {
    auto, // for tests
    /** One more before an update, also when the automatic ones are off. Only the last of these is kept. */
    forUpdate: () => alone(async () => {
      await opened; await fs.promises.mkdir(usual, { recursive: true }); const name = `star-glass-before-update-${momentOf(now())}.zip`;
      await makeBackup(path.join(usual, name), all());
      for (const n of await fs.promises.readdir(usual)) if (BEFORE.test(n) && n !== name) await fs.promises.rm(path.join(usual, n), { force: true }).catch(() => {});
      return name;
    }),
    api: {
      'GET /api/backup': status,
      'POST /api/backup/auto': async (body) => {
        notDemo(); if (typeof body.on !== 'boolean') throw new Error('Choose on or off.');
        save({ on: body.on }); problem = ''; failed = null; if (body.on) auto(true); return status();
      },
      /** Without { usual: true } a window of Windows asks for the folder. A page cannot name one: it must not be able to write anywhere. */
      'POST /api/backup/folder': async (body) => {
        notDemo(); let to = null;
        if (body.usual !== true) {
          if (!chooseFolder) throw new Error('Only the Windows app can use another folder.');
          if (choosing) throw new Error('The window to choose a folder is open already. It may be behind this one.');
          choosing = true; try { to = await chooseFolder(folder()); } finally { choosing = false; }
          if (!to) return status();
          to = path.resolve(to); if (within(await real(to), await real(usual))) to = null; else if (within(await real(to), await real(dataDir))) throw new Error('Choose a folder outside the data folder of Star Glass.');
        }
        save({ folder: to }); problem = ''; failed = null; auto(true); return status();
      },
      /** Makes the file. The page then fetches it, so a failure is told in words and a download is never half a backup. */
      'POST /api/backup/make': () => alone(async () => {
        await opened; await drop(); const file = loose(); const { size, counts, left } = await makeBackup(file, all());
        ready = { id: randomBytes(8).toString('hex'), file, size, name: `star-glass-backup-${dayOf(now())}.zip` }; wait = setTimeout(drop, WAIT_MS); wait.unref();
        return { id: ready.id, name: ready.name, size, counts, left };
      }),
      'POST /api/backup/look': (body) => alone(async () => {
        const one = (await list()).find((f) => f.name === body.name); if (!one) throw new Error('That backup is not there any more.');
        staged = null; return look(path.join(folder(), one.name));
      }),
      'POST /api/backup/restore': (body) => alone(async () => { const s = the(body.id); if (!s.ready) { confirm(dataDir, s, now()); s.ready = true; } return status(); }),
      'POST /api/backup/cancel': () => alone(async () => { staged = null; await clearStage(dataDir); return status(); }),
      'POST /api/backup/seen': () => { notDemo(); forgetResult(dataDir); return status(); },
      'POST /api/backup/restart': () => { notDemo(); if (!restart) throw new Error('Close Star Glass and start it again.'); setTimeout(() => Promise.resolve().then(restart).catch((err) => console.error(`Star Glass could not restart: ${words(err)}`)), 300); return {}; }, // first the answer
    },
    raw: {
      'GET /api/backup/file': async (_req, url) => {
        if (!ready || url.searchParams.get('id') !== ready.id) throw new Error('This file is not there any more. Press Save a backup again.');
        const { file, name, size } = ready; const f = await fs.promises.open(file, 'r'); clearTimeout(wait); ready = null;
        const body = f.createReadStream(); body.on('close', () => fs.promises.rm(file, { force: true }).catch(() => {}));
        return new Download(name, 'application/zip', body, size);
      },
      'POST /api/backup/open': (req) => alone(async () => {
        if (Number(req.headers['content-length']) > MOST_TOTAL) throw new Error('This file is too large to be a backup of Star Glass.');
        await opened; const file = loose(); let size = 0; staged = null;
        try {
          await pipeline(req, async function* (parts) { for await (const p of parts) { size += p.length; if (size > MOST_TOTAL) throw new Error('This file is too large to be a backup of Star Glass.'); yield p; } }, fs.createWriteStream(file, { mode: 0o600 }), { end: true });
          return await look(file);
        } finally { await fs.promises.rm(file, { force: true }).catch(() => {}); }
      }),
    },
    async close() {
      closed = true; clearTimeout(first); clearInterval(every); await Promise.race([Promise.allSettled([making, working, opened]).then(drop), new Promise((r) => { setTimeout(r, CLOSE_MS).unref(); })]);
    },
  };
}

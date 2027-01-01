// What is in a backup, and making one. The list is here by name: a file that is not on it never gets in, so that a new
// file in the data folder cannot take something private along by accident.
//
// In the zip: star-glass-backup.json (what it is), and the files of the data folder under their own names. config.json
// holds only the setup and the game port; the passphrase, the home network and its devices are never in it.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createZip, openZip } from './zip.js';

export const MARK = { app: 'Star Glass', kind: 'backup', version: 2 }; // raise version when an older Star Glass would lose something of it
export const ABOUT = 'star-glass-backup.json';
const MB = 1024 * 1024;
/** Settings that stand in the data folder as they are. config.json and setup.json are written from memory instead. */
const KEPT = ['checklists.json', 'alerts.json', 'living.json', 'screens.json', 'logbook.json', 'logbook-view.json'];
/** Files that a Star Glass of version 1 refuses. A backup without them can still go back into it. */
const SINCE_2 = ['logbook-view.json'];
const JSONS = ['config.json', 'setup.json', 'uploads.json', ...KEPT];
/** Everything of the data folder that a restore replaces. */
export const REPLACED = [...JSONS, 'logbook', 'art', 'voice'];
const SESSION = /^(\d{8}-\d{6}-[0-9a-f]{6})\.jsonl$/; const TRASHED = /^(\d{8}-\d{6}-[0-9a-f]{6})\.\d{1,16}\.jsonl$/;
const PICTURE = /^[0-9a-f]{32}\.(png|jpg|webp)$/; const CLIP = /^[0-9a-f]{32}\.(mp3|wav|ogg|m4a)$/;
export const FOLDERS = ['logbook/', 'logbook/sessions/', 'logbook/trash/', 'art/', 'voice/'];
export const MOST_TOTAL = 2048 * MB;

const MOST_SETTINGS = { 'config.json': 8, 'setup.json': 8, 'uploads.json': 4, 'logbook.json': 16 }; // MB. Reading one keeps the game waiting
/** How large a file of a backup may be. 0: this name does not belong in one. */
export function mostFor(name) {
  if (name === ABOUT) return MB;
  if (JSONS.includes(name)) return (MOST_SETTINGS[name] ?? 2) * MB;
  const cut = name.lastIndexOf('/'); const rule = { 'logbook/sessions/': SESSION, 'logbook/trash/': TRASHED, 'art/': PICTURE, 'voice/': CLIP }[name.slice(0, cut + 1)];
  return rule?.test(name.slice(cut + 1)) ? 64 * MB : 0;
}
export const isSession = (name) => name.startsWith('logbook/sessions/');
export const isTrash = (name) => name.startsWith('logbook/trash/');

const two = (n) => String(n).padStart(2, '0');
/** 2026-12-29 by the clock of this PC, and with the time 2026-12-29-141502. */
export const dayOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
export const momentOf = (t) => { const d = new Date(t); return `${dayOf(t)}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`; };

/** What went wrong, for the player. Never the message of the system: it can hold a folder or a piece of a file. */
export function words(err) {
  if (!err?.code) return err?.message ?? 'It did not work.';
  return { ENOSPC: 'There is not enough room on the drive.', EDQUOT: 'There is not enough room on the drive.', ENOENT: 'The folder is not there. Is the drive connected?', EPERM: 'Windows did not allow it. Another program may be using a file there.', EACCES: 'Windows did not allow it. Another program may be using a file there.', EBUSY: 'A file is in use by another program.', EROFS: 'Nothing can be written there.', EIO: 'The drive reported a fault.' }[err.code] ?? `It did not work (${String(err.code).slice(0, 40)}).`;
}
/** Words that are the player's own to read, so they are passed on as they are. */
const told = (text) => new Error(text);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const names = async (dir) => { try { return await fs.promises.readdir(dir); } catch (err) { if (err.code === 'ENOENT') return []; throw err; } };

/** The files of the logbook as they are now: { name: id }. One that is in both places is only taken as a session. */
async function logbookFiles(dir) {
  const found = new Map(); const ids = new Set();
  for (const [folder, rule] of [['sessions', SESSION], ['trash', TRASHED]]) for (const n of (await names(path.join(dir, 'logbook', folder))).sort()) { const id = rule.exec(n)?.[1]; if (id && !ids.has(id)) { ids.add(id); found.set(`logbook/${folder}/${n}`, id); } }
  return found;
}
/** A settings file, or null when it is not there or cannot be read as one: such a file would only spoil the backup. Read in one go: these are small, and nothing can be saved in between. */
function settings(dir, name) {
  let text; try { text = fs.readFileSync(path.join(dir, name), 'utf8'); } catch (err) { if (err.code === 'ENOENT') return null; throw err; }
  try { const value = JSON.parse(text); if (value && typeof value === 'object' && (!Array.isArray(value) || name === 'logbook.json')) return { text, value }; } catch { /* as below */ }
  return { damaged: true };
}
const uploaded = (index) => [['pictures', 'art/', PICTURE], ['voice', 'voice/', CLIP]].flatMap(([part, folder, rule]) => (Array.isArray(index?.[part]) ? index[part] : []).filter((e) => typeof e?.file === 'string' && rule.test(e.file)).map((e) => folder + e.file));

/** One file as it is now. A session that is running only grows, and always by whole lines. Null when it is gone. */
async function contents(file, most, name) {
  for (let tries = 1; ; tries++) {
    try {
      const f = await fs.promises.open(file, 'r');
      try {
        const { size, mtimeMs } = await f.stat(); if (size > most) throw told(`${name} is too large for a backup.`);
        const data = Buffer.alloc(size); let got = 0;
        while (got < size) { const { bytesRead } = await f.read(data, got, size - got, got); if (!bytesRead) break; got += bytesRead; }
        return { data: data.subarray(0, got), at: mtimeMs };
      } finally { await f.close(); }
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      if (tries >= 4 || !['EBUSY', 'EPERM', 'EACCES'].includes(err.code)) throw err; // a virus scanner holds new files for a moment
      await wait(150 * tries);
    }
  }
}

/** Short text that is another one as soon as anything in a backup would be. Null when there is nothing to save yet. */
export async function stateOf({ dataDir, setup }) {
  const hash = crypto.createHash('sha256'); let any = fs.existsSync(path.join(dataDir, 'config.json')) || fs.existsSync(path.join(dataDir, 'setup.json')); hash.update(JSON.stringify(setup.all()));
  for (const n of ['uploads.json', ...KEPT]) { const s = settings(dataDir, n); if (s) { any = true; hash.update(`\n${n}\n${s.text ?? 'damaged'}`); } }
  for (const n of (await logbookFiles(dataDir)).keys()) { const s = await fs.promises.stat(path.join(dataDir, n)).catch(() => null); if (s) { any = true; hash.update(`\n${n} ${s.size} ${s.mtimeMs}`); } }
  return any ? hash.digest('hex') : null;
}

const count = (o) => (o && typeof o === 'object' ? Object.keys(o).length : 0);
/** What is in it, for the player. files: the names; json(name): a settings file. Counted from the contents, for the page and the file alike. */
export function countUp(files, json) {
  const [setup, index] = [json('setup.json') ?? json('config.json')?.setup, json('uploads.json')]; const there = new Set(files); const lists = json('checklists.json');
  const list = (part, folder) => (Array.isArray(index?.[part]) ? index[part] : []).filter((e) => there.has(folder + e?.file)).length;
  return { sessions: files.filter(isSession).length, trash: files.filter(isTrash).length, cockpits: count(setup?.cockpits), views: count(setup?.own), checklists: count(lists?.own), pictures: list('pictures', 'art/'), clips: list('voice', 'voice/') };
}

/**
 * Makes a backup in a new file, which is there completely or not at all. save(): writes what is still waiting in memory.
 * stopped(): Star Glass is closing. Returns { size, counts, left }; left: settings files that were damaged and are not in it.
 */
export async function makeBackup(target, { dataDir, setup, gamePort, version = null, save = () => {}, stopped = () => false, now = Date.now(), part = `${target}.part` }) {
  save();
  const zip = await createZip(part); const done = new Set(); const jsons = {}; const left = []; let total = 0;
  const go = () => { if (stopped()) throw told('Star Glass was closed.'); };
  const add = async (name, data, about) => { go(); total += data.length; if (total > MOST_TOTAL || data.length > mostFor(name)) throw told('Your data is too large for one backup.'); await zip.add(name, data, about); done.add(name); };
  const addJson = async (name, value, text = JSON.stringify(value, null, 2)) => { jsons[name] = value; await add(name, Buffer.from(text), { at: now }); };
  try {
    const all = setup.all(); const port = gamePort();
    await addJson('config.json', { gamePort: port, setup: all }); await addJson('setup.json', all);
    for (const name of KEPT) { const s = settings(dataDir, name); if (s?.damaged) left.push(name); else if (s) await addJson(name, s.value, s.text); }
    // Sessions can go to the trash and come back while this reads. Going round until there is nothing new leaves none out.
    const ids = new Set();
    for (let round = 0, more = true; more && round < 20; round++) {
      more = false;
      for (const [name, id] of await logbookFiles(dataDir)) { if (ids.has(id)) continue; const c = await contents(path.join(dataDir, name), mostFor(name), 'A session'); more = true; if (c) { ids.add(id); await add(name, c.data, { at: c.at }); } }
    }
    // The list of pictures goes in last, so that every file it names is in there already.
    for (const gone = new Set(); ;) {
      const s = settings(dataDir, 'uploads.json'); if (s?.damaged) left.push('uploads.json'); if (!s || s.damaged) break;
      const missing = uploaded(s.value).filter((n) => !done.has(n) && !gone.has(n)); if (!missing.length) { await addJson('uploads.json', s.value, s.text); break; }
      for (const name of missing) { const c = await contents(path.join(dataDir, name), mostFor(name), 'A picture or voice clip'); if (c) await add(name, c.data, { pack: false, at: c.at }); else gone.add(name); }
    }
    const counts = countUp([...done], (n) => jsons[n]);
    await add(ABOUT, Buffer.from(JSON.stringify({ ...MARK, version: SINCE_2.some((n) => done.has(n)) ? 2 : 1, starGlass: version, made: new Date(now).toISOString(), counts }, null, 2)), { at: now });
    await zip.finish(); go();
    const back = await openZip(part); await back.close(); if (back.entries.length !== done.size) throw told('The file could not be written completely.');
    for (let tries = 1; ; tries++) try { await fs.promises.rename(part, target); break; } catch (err) { if (tries >= 6 || !['EBUSY', 'EPERM', 'EACCES'].includes(err.code)) throw err; await wait(200 * tries); } // scanned, or taken to the cloud, just now
    return { size: zip.size, counts, left };
  } catch (err) {
    await zip.drop().catch(() => {}); await fs.promises.rm(part, { force: true }).catch(() => {});
    throw err;
  }
}

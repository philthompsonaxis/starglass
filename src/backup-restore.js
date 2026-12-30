// Puts a backup back. The running server holds its files and what is in them, so nothing is changed under it:
//   1. stage(): the whole zip is checked and unpacked to <data folder>/restore-waiting/new.
//   2. confirm(): the player agreed. ready.json is written last; without it a stage counts for nothing.
//   3. finishRestore(): at the next start, before anything reads the data folder and while it is locked.
// Step 3 only renames, and restore-waiting/step says how far it was, so it can be cut off anywhere: the next start goes on or goes
// back. Steps: (none) nothing was touched; "out" the old data is moving away; "in" the new data is moving in; "undo"; "done".
// A file that cannot be read is never taken for one that is not there: that could end with half of each.
import fs from 'node:fs';
import path from 'node:path';
import { pictureType } from '../public/art.js';
import { ABOUT, FOLDERS, MARK, MOST_TOTAL, REPLACED, countUp, mostFor, momentOf, words } from './backup-files.js';
import { BadZip, DAMAGED, openZip } from './zip.js';
import { Setup, whole } from './setup.js';
import { soundType } from './uploads.js';

const NOT_OURS = 'This is not a backup of Star Glass.';
const SPARE = 100 * 1024 * 1024; // room on the drive that stays free
const RESULT = 'restore-result.json'; // for the page, until the player has seen it
const isObject = (o) => Boolean(o) && typeof o === 'object' && !Array.isArray(o);
const need = (ok, why = DAMAGED) => { if (!ok) throw new BadZip(why); };
const at = (dir, ...parts) => path.join(dir, 'restore-waiting', ...parts);

const COUNTED = [ABOUT, 'config.json', 'setup.json', 'uploads.json', 'checklists.json'];
/** Someone who packs the unpacked folder again gets that folder in the zip as well. */
function outer(entries) {
  if (entries.some((e) => e.name === ABOUT)) return '';
  const top = /^[^/]+\//.exec(entries[0]?.name ?? '')?.[0] ?? '';
  return top && entries.every((e) => e.name.startsWith(top)) && entries.some((e) => e.name === top + ABOUT) ? top : '';
}

/** Checks a zip completely and unpacks it. Returns { files: [[name, size]], made, starGlass, counts }. Throws words for the player, and leaves nothing behind. */
export async function stage(zipFile, dataDir) {
  let zip = null;
  try {
    await clearStage(dataDir); await fs.promises.mkdir(at(dataDir, 'new'), { recursive: true });
    zip = await openZip(zipFile); const top = outer(zip.entries); const all = []; let total = 0;
    for (const e of zip.entries) {
      const name = e.name.slice(top.length); if (e.folder && (name === '' || FOLDERS.includes(name))) continue;
      // The list of names lets nothing else through. These say it once more, because a name becomes a file here.
      need(!/[\\:\x00-\x1f]|^\/|(^|\/)\.{0,2}(\/|$)/.test(name) && !e.folder && mostFor(name) > 0, zip.entries.some((x) => x.name === top + ABOUT) ? 'There is something in this file that does not belong in a backup of Star Glass.' : NOT_OURS);
      need(e.size <= mostFor(name) && (total += e.size) <= MOST_TOTAL, 'This file is too large to be a backup of Star Glass.'); all.push([name, e]);
    }
    const first = all.findIndex(([name]) => name === ABOUT); need(first >= 0, NOT_OURS); all.unshift(...all.splice(first, 1));
    const { bavail, bsize } = await fs.promises.statfs(dataDir); need(bavail * bsize > total + SPARE, 'There is not enough room on the drive to unpack this backup.');
    for (const f of FOLDERS) await fs.promises.mkdir(at(dataDir, 'new', f), { recursive: true });
    const jsons = {}; const odd = new Set();
    for (const [name, entry] of all) {
      const parts = []; const json = name.endsWith('.json'); const out = await fs.promises.open(at(dataDir, 'new', name), 'w', 0o600);
      try { for await (const part of zip.read(entry)) { await out.write(part); if (json) parts.push(part); } await out.sync(); } finally { await out.close(); }
      if (!json) {
        // One bad picture or sound is left out. It must not cost the player the rest of the backup.
        const part = name.split('/')[0]; if (part !== 'art' && part !== 'voice') continue;
        const b = await fs.promises.readFile(at(dataDir, 'new', name)); const type = path.extname(name).slice(1);
        if ((part === 'art' ? pictureType(b) : soundType(b)) !== type) { odd.add(name); await fs.promises.rm(at(dataDir, 'new', name)); }
        continue;
      }
      try { jsons[name] = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { throw new BadZip(DAMAGED); }
      if (name === ABOUT) {
        const m = jsons[name]; need(isObject(m) && m.app === MARK.app && m.kind === MARK.kind && Number.isInteger(m.version) && m.version > 0, NOT_OURS);
        need(m.version <= MARK.version, 'This backup was made by a newer Star Glass. Update Star Glass first.');
      } else need(isObject(jsons[name]) || (name === 'logbook.json' && Array.isArray(jsons[name])));
      if (!COUNTED.includes(name)) delete jsons[name]; // looked at, and not needed any more
    }
    need(jsons['config.json']);
    try { new Setup(whole(pickSetup(jsons['config.json']), jsons['setup.json'] ?? null)); } catch { throw new BadZip(DAMAGED); } // what would keep Star Glass from starting
    const about = jsons[ABOUT]; const files = all.filter(([name]) => name !== ABOUT && !odd.has(name)).map(([name, e]) => [name, e.size]); fs.unlinkSync(at(dataDir, 'new', ABOUT));
    const made = Date.parse(about.made); const starGlass = /^[\w.+-]{1,30}$/.test(about.starGlass) ? about.starGlass : null;
    return { files, made: Number.isFinite(made) ? made : null, starGlass, counts: countUp(files.map(([n]) => n), (n) => jsons[n]) };
  } catch (err) { await zip?.close(); zip = null; await clearStage(dataDir).catch(() => {}); throw err; } finally { await zip?.close(); }
}
/** Of a config.json in a backup only this counts, whatever else someone wrote into it. */
const pickSetup = (raw) => Object.fromEntries(['setup', 'footScreen', 'jobScreen'].filter((k) => raw?.[k] !== undefined).map((k) => [k, raw[k]]));

export const clearStage = (dataDir) => fs.promises.rm(at(dataDir), { recursive: true, force: true, maxRetries: 3 });
function write(disk, file, value) { disk.writeFileSync(`${file}.tmp`, typeof value === 'string' ? value : JSON.stringify(value, null, 2), { mode: 0o600, flush: true }); disk.renameSync(`${file}.tmp`, file); }

/** The player agreed: it is put back at the next start. */
export function confirm(dataDir, { files, made }, now = Date.now()) {
  let before = `before-restore-${momentOf(now)}`; for (let n = 2; fs.existsSync(path.join(dataDir, before)); n++) before = `before-restore-${momentOf(now)}-${n}`;
  write(fs, at(dataDir, 'ready.json'), { version: 1, before, made, files });
}

/** How the last restore went: { ok, before, made, at, why }, or null. */
export function resultOf(dataDir) { try { const r = JSON.parse(fs.readFileSync(path.join(dataDir, RESULT), 'utf8')); return isObject(r) ? r : null; } catch { return null; } }
export const forgetResult = (dataDir) => fs.rmSync(path.join(dataDir, RESULT), { force: true });

const there = (file) => { try { fs.lstatSync(file); return true; } catch (err) { return !['ENOENT', 'ENOTDIR'].includes(err.code); } };
const HELD = ['EPERM', 'EACCES', 'EBUSY'];

/**
 * Finishes what confirm() asked for. Returns how it went, or null when there was nothing to do. It throws only when the
 * data is neither all old nor all new, because a file is held by another program: Star Glass must not start then, and the
 * next start tries again. disk: for tests, which pull the plug at every step.
 */
export async function finishRestore(dataDir, { disk = fs, now = Date.now(), pause = 200 } = {}) {
  if (!there(at(dataDir))) return null;
  const live = (...p) => path.join(dataDir, ...p); const fresh = (...p) => at(dataDir, 'new', ...p);
  const clean = () => { try { disk.rmSync(at(dataDir), { recursive: true, force: true, maxRetries: 3 }); } catch (err) { console.error(`What was unpacked of a backup could not be deleted: ${words(err)}`); } };
  /** Windows lets nobody touch what another program has open. A virus scanner is done in a moment. */
  const patient = async (work) => { for (let tries = 1; ; tries++) try { return work(); } catch (err) { if (tries >= 5 || !HELD.includes(err.code)) throw err; await new Promise((r) => setTimeout(r, pause * tries)); } };
  /** Null only when it is not there. */
  const text = (file) => patient(() => { try { return (disk.readFileSync ?? fs.readFileSync)(file, 'utf8'); } catch (err) { if (err.code === 'ENOENT') return null; throw err; } });
  const readJson = async (file) => { const t = await text(file); try { const v = JSON.parse(t); return isObject(v) ? v : null; } catch { return null; } };
  /** From here on nothing of it is done again. A full drive must not keep Star Glass from starting, so one of the two marks is enough. */
  const end = async (result) => {
    try { write(disk, live(RESULT), { ...result, at: now }); } catch (err) { console.error(`How the restore went could not be saved: ${words(err)}`); }
    let marked = false; let why = null;
    for (const mark of [() => write(disk, at(dataDir, 'step'), 'done'), () => disk.rmSync(at(dataDir, 'ready.json'), { force: true })]) try { await patient(mark); marked = true; } catch (err) { why = err; }
    if (!marked) throw new Error(stuck(words(why)));
    clean(); return result;
  };
  if (!there(at(dataDir, 'ready.json'))) { clean(); return null; } // never confirmed, or all done
  let ready; let step; const to = (next) => { write(disk, at(dataDir, 'step'), next); step = next; };
  try { ready = await readJson(at(dataDir, 'ready.json')); step = await text(at(dataDir, 'step')) ?? ''; } catch (err) { throw new Error(stuck(words(err))); }
  if (step === 'done') { clean(); return null; }
  const good = /^before-restore-[\d-]+$/.test(ready?.before) && Array.isArray(ready.files) && ready.files.every((f) => Array.isArray(f) && mostFor(String(f[0])) > 0);
  const no = (why) => { const r = { ok: false, made: ready?.made ?? null, why }; console.error(`The backup was not put back: ${why}`); return end(r); };
  if (!good) return no('What was unpacked of it is damaged.'); // it is written in one go, before anything moves
  const old = (...p) => live(ready.before, ...p); const has = new Set(ready.files.map(([n]) => n.split('/')[0]));
  const move = (from, place) => patient(() => disk.renameSync(from, place));
  if (!['', 'out', 'in', 'undo'].includes(step) || (!step && there(old()))) step = 'undo'; // the word was lost, but something was moved
  /** Moves away what is in the place of name, never over anything. */
  const aside = async (name) => { disk.mkdirSync(old(), { recursive: true }); let to = old(name); for (let n = 2; there(to); n++) to = old(`${name}.${n}`); await move(live(name), to); };

  try {
    if (!step) {
      const lost = ready.files.find(([name, size]) => { try { return fs.statSync(fresh(name)).size !== size; } catch { return true; } });
      if (lost) return no('A part of what was unpacked is missing.');
      // This PC keeps its passphrase, its game port, and its home network with the devices.
      const mine = await readJson(live('config.json')); const theirs = await readJson(fresh('config.json'));
      if (!theirs) return no('What was unpacked of it is damaged.');
      write(disk, at(dataDir, 'config.json'), { gamePort: mine?.gamePort ?? theirs.gamePort ?? 2942, passphrase: mine?.passphrase ?? null, network: isObject(mine?.network) ? mine.network : { on: false, devices: [] }, ...pickSetup(theirs) });
      to('out');
    }
    if (step === 'out') {
      for (const name of REPLACED) if (there(live(name))) await aside(name);
      if (there(at(dataDir, 'config.json'))) await move(at(dataDir, 'config.json'), fresh('config.json'));
      to('in');
    }
    if (step === 'in') {
      for (const name of REPLACED) if (!has.has(name) && there(live(name))) await aside(name); // from going back that was cut off
      for (const name of REPLACED) if (has.has(name) && there(fresh(name))) { if (there(live(name))) await aside(name); await move(fresh(name), live(name)); }
    }
  } catch (err) {
    if (!step) return no(words(err));
    try { to('undo'); } catch { /* the same is done from any step; without the word the next start tries to go on */ }
    return undo(words(err));
  }
  if (step === 'undo') return undo('Star Glass was stopped while it was being put back.');

  // The passphrase and the devices go on in the new settings. A second copy of them is not kept lying around.
  try {
    const was = await readJson(old('config.json')); const away = () => move(old('config.json'), live(`config.json.unreadable-${now}`)); // server.js takes the passphrase out of these
    if (was) {
      const { passphrase, network, ...rest } = was; const is = await readJson(live('config.json')); const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
      if ((passphrase !== undefined || network !== undefined) && same(is?.passphrase, passphrase) && (!isObject(network) || same(is?.network, network))) try { write(disk, old('config.json'), rest); } catch (err) { if (err.code !== 'ENOSPC') throw err; await away(); }
    } else if (there(old('config.json'))) await away();
  } catch (err) { throw new Error(stuck(words(err))); }
  return end({ ok: true, before: there(old()) ? ready.before : null, made: ready.made });

  async function undo(why) {
    try {
      for (const name of REPLACED) {
        if (has.has(name) && !there(fresh(name)) && there(live(name))) await move(live(name), fresh(name)); // this one is of the backup
        if (there(old(name))) { if (there(live(name))) await aside(name); await move(old(name), live(name)); }
      }
      try { disk.rmdirSync(old()); } catch { /* not made, or something is in it */ }
    } catch (err) { throw new Error(stuck(words(err))); }
    return no(why);
  }
}
const stuck = (why) => `Star Glass was putting a backup back and could not finish. ${why} Nothing is lost. Close other programs that use its data folder, or restart Windows, then start Star Glass again.`;

// Where settings and the logbook live. On Windows that is the user's own app data folder: it is not copied
// to OneDrive like the Desktop can be, and it survives replacing the Star Glass folder.
import fs from 'node:fs';
import path from 'node:path';

export function dataFolder(root, platform = process.platform, env = process.env) {
  return platform === 'win32' && env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Star Glass') : path.join(root, 'data');
}

const STEADY_MS = 7 * 24 * 60 * 60 * 1000;
const GAP_MS = 14 * 24 * 60 * 60 * 1000;
/**
 * Whether the clock can be trusted to throw old things away. After a jump, or after weeks without Star Glass, which looks
 * the same, it must first run on for a week. saved is what this returned last time: { since, last }. Returns that, and `steady`.
 */
export function watchClock(saved, now = Date.now()) {
  const known = Number.isFinite(saved?.since) && Number.isFinite(saved?.last) && saved.since <= saved.last;
  const since = known && now >= saved.last - 60 * 60 * 1000 && now - saved.last <= GAP_MS ? saved.since : now;
  return { since, last: Math.max(now, since), steady: now - since >= STEADY_MS };
}

/** Moves the files of the old data folder once. Each is removed only after its copy has been checked. */
export function moveData(from, to) {
  if (path.resolve(from) === path.resolve(to) || !fs.existsSync(from)) return 0;
  let moved = 0;
  for (const f of fs.readdirSync(from, { withFileTypes: true })) {
    if (!f.isFile()) continue;
    const a = path.join(from, f.name); const b = path.join(to, f.name);
    if (fs.existsSync(b)) continue; // never replace newer settings
    fs.mkdirSync(to, { recursive: true });
    fs.copyFileSync(a, `${b}.tmp`); // under its own name only when whole, or a copy cut short would count as newer settings
    if (!fs.readFileSync(a).equals(fs.readFileSync(`${b}.tmp`))) throw new Error(`Could not copy ${f.name}`);
    const copy = fs.openSync(`${b}.tmp`, 'r+'); try { fs.fsyncSync(copy); } finally { fs.closeSync(copy); } // on the disk before the original goes
    fs.renameSync(`${b}.tmp`, b);
    fs.unlinkSync(a); moved++;
  }
  return moved;
}

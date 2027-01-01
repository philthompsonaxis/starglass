// Which screens belong to "Open my screens" (those on the desk, and any other that was opened here), and where each window was. Kept in screens.json beside the other settings.
import fs from 'node:fs';
import path from 'node:path';

const SCREENS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const whole = (v) => Number.isInteger(v) && Math.abs(v) < 100000;
const place = (p) => (p && ['x', 'y', 'width', 'height'].every((k) => whole(p[k])) && p.width >= 200 && p.height >= 150 ? { x: p.x, y: p.y, width: p.width, height: p.height, full: p.full === true, max: p.max === true } : null);

/** True when enough of the window would be on a monitor to see and drag it. areas: the work area of each monitor. */
export const reachable = (p, areas) => areas.some((a) => Math.min(p.x + p.width, a.x + a.width) - Math.max(p.x, a.x) >= 100 && p.y >= a.y - 20 && p.y < a.y + a.height - 40);

/** Where a screen without a usable place starts: on a monitor other than the game's when there is one, each a step from the last. */
export function firstPlace(n, areas, main) {
  const a = areas.find((x) => x !== main) ?? main; const by = 40 * n;
  const width = Math.min(1024, a.width); const height = Math.min(640, a.height);
  return { x: a.x + Math.min(by, a.width - width), y: a.y + Math.min(by, a.height - height), width, height, full: false, max: false };
}

export class Places {
  #file;
  /** dataDir: null keeps everything in memory, for the demo. */
  constructor(dataDir) {
    this.#file = dataDir && path.join(dataDir, 'screens.json');
    this.load();
  }
  /** Again after the server has started: that may have put a backup back. */
  load() {
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(this.#file, 'utf8')) ?? {}; } catch { /* none yet, or damaged: windows are only placed again */ }
    this.mine = SCREENS.filter((n) => Array.isArray(saved.mine) && saved.mine.includes(n));
    /** Taken out by the player: being on the desk does not bring these back. */
    this.off = SCREENS.filter((n) => Array.isArray(saved.off) && saved.off.includes(n) && !this.mine.includes(n));
    /** Whether my screens open when the game starts, and close when it is gone. */
    this.auto = { open: saved.auto?.open !== false, close: saved.auto?.close === true };
    this.at = Object.fromEntries(SCREENS.map((n) => [n, place(saved.at?.[n])]).filter(([, p]) => p));
  }
  include(n, on) {
    if (!SCREENS.includes(n)) throw new Error('Pick a screen from the list.');
    if (this.mine.includes(n) === on && this.off.includes(n) === !on) return;
    this.mine = SCREENS.filter((s) => (s === n ? on : this.mine.includes(s))); this.off = SCREENS.filter((s) => (s === n ? !on : this.off.includes(s)));
    this.save();
  }
  /** The numbers on the player's desk now. New ones join, and one that left the desk is no longer one of them. True when that changed the list. */
  setDesk(numbers) {
    const left = (this.desk ?? []).filter((n) => !numbers.includes(n)); this.desk = numbers;
    const next = SCREENS.filter((n) => (numbers.includes(n) ? !this.off.includes(n) : this.mine.includes(n) && !left.includes(n)));
    if (next.join() === this.mine.join()) return false;
    this.mine = next; this.save(); return true;
  }
  /** A choice that cannot be saved is not taken: the switch would show something that is gone after a restart. */
  setAuto({ open, close } = {}) {
    const before = this.auto;
    this.auto = { open: typeof open === 'boolean' ? open : before.open, close: typeof close === 'boolean' ? close : before.close };
    try { this.save(); } catch (err) { this.auto = before; throw err; }
  }
  put(n, p) { const next = place(p); if (next && JSON.stringify(next) !== JSON.stringify(this.at[n])) { this.at[n] = next; this.save(); } }
  save() {
    if (!this.#file) return;
    fs.mkdirSync(path.dirname(this.#file), { recursive: true });
    fs.writeFileSync(`${this.#file}.tmp`, JSON.stringify({ mine: this.mine, off: this.off, auto: this.auto, at: this.at }, null, 2));
    fs.renameSync(`${this.#file}.tmp`, this.#file);
  }
}

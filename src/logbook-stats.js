// The numbers of a session that change with every reading: highest speed, lowest hull, average frame rate, fuel used.
// Only sums and extremes are kept, never the readings themselves, so a long session stays a small file.
//
// Its shape: { sum: {name: n}, max: {}, min: {}, avg: {name: [ms, total]}, first: {}, last: {} }. Every name is one of
// ours, never a name from the game. The same function adds a reading and a line of the file, so both give the same.

const GROUPS = ['sum', 'max', 'min', 'avg', 'first', 'last'];
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const right = { avg: (v) => Array.isArray(v) && v.length === 2 && v.every(isNum) };

export const noStats = () => Object.fromEntries(GROUPS.map((g) => [g, {}]));
export const isStats = (v) => isObject(v) && GROUPS.every((g) => v[g] === undefined || (isObject(v[g]) && Object.values(v[g]).every(right[g] ?? isNum)));

/** Adds one value. Returns whether anything changed. */
function put(all, group, name, v) {
  const to = all[group]; const was = Object.hasOwn(to, name) ? to[name] : undefined;
  switch (group) {
    case 'sum': if (!v) return false; to[name] = (was ?? 0) + v; return true;
    case 'max': if (was >= v) return false; to[name] = v; return true;
    case 'min': if (was <= v) return false; to[name] = v; return true;
    case 'avg': if (!v[0]) return false; to[name] = [(was?.[0] ?? 0) + v[0], (was?.[1] ?? 0) + v[1]]; return true;
    case 'first': if (was !== undefined) return false; to[name] = v; return true;
    default: to[name] = v; return was !== v;
  }
}
/** Adds one set of numbers to another. */
export function addStats(all, more) {
  for (const g of GROUPS) for (const [name, v] of Object.entries(more[g] ?? {})) put(all, g, name, v);
}

const short = (v) => (Array.isArray(v) ? v.map(short) : Math.round(v * 1000) / 1000);
/** The numbers of the running session, and apart from them what is not in the file yet. */
export class Stats {
  #all; #new = noStats();
  constructor(all) { this.#all = all; }
  put(group, name, v) { if (put(this.#all, group, name, v)) put(this.#new, group, name, v); }
  has(group, name) { return Object.hasOwn(this.#all[group], name); }
  /** What to write, without empty groups; null when there is nothing. */
  take() {
    const some = GROUPS.map((g) => [g, Object.entries(this.#new[g]).map(([k, v]) => [k, short(v)])]).filter(([, all]) => all.length);
    this.#new = noStats();
    return some.length ? Object.fromEntries(some.map(([g, all]) => [g, Object.fromEntries(all)])) : null;
  }
}

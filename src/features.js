// The parts of the server that stand on their own. Each file exports create(context) and returns what it adds; see
// "Features of the server" in docs/CONTRACTS.md. server.js knows none of them by name.
import { create as alerts } from './alerts.js';
import { create as backup } from './backup.js';
import { create as checklists } from './checklists.js';
import { create as checkup } from './checkup.js';
import { create as living } from './living.js';

const PARTS = { alerts, backup, checklists, checkup, living };

export function createFeatures(context) {
  const all = Object.entries(PARTS).map(([name, create]) => [name, create(context)]);
  /** One part that fails must not stop the others, nor the readings. */
  const each = (what, ...given) => { for (const [name, f] of all) try { f[what]?.(...given); } catch (err) { console.error(`${name}: ${err.message}`); } };
  const merged = (what) => Object.assign({}, ...all.map(([, f]) => f[what] ?? {}));
  return {
    /** What each part returned, for the few places where one works with another. */
    parts: Object.fromEntries(all),
    api: merged('api'), raw: merged('raw'), remote: new Set(all.flatMap(([, f]) => f.remote ?? [])),
    /** What a page gets when it connects: [event, data]. */
    events: () => all.flatMap(([, f]) => Object.entries(f.events?.() ?? {})),
    reading: (r) => each('reading', r), status: (s) => each('status', s),
    /** Every part closes at once; the promise is for those that still have a file open. */
    close: () => Promise.all(all.map(async ([name, f]) => { try { await f.close?.(); } catch (err) { console.error(`${name}: ${err.message}`); } })),
    file(pathname) { for (const [, f] of all) { const found = f.file?.(pathname); if (found) return found; } return null; },
  };
}

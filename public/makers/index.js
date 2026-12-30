// Every ship maker, one file each. Building a maker's cockpit changes only its own two files: docs/COCKPITS.md
import { report } from '../guard.js';

const FILES = ['origin', 'rsi', 'drake', 'misc', 'argo', 'outland', 'aopoa', 'mirai', 'kruger', 'aegis',
  'anvil', 'crusader', 'banu', 'gatac', 'vanduul', 'esperia', 'tumbril', 'greys-market', 'greycat'];
const usable = (m) => ['code', 'file', 'name'].every((k) => typeof m?.[k] === 'string') && Array.isArray(m.makers) && Array.isArray(m.arrow);
const loaded = await Promise.allSettled(FILES.map((f) => import(`./${f}.js`)));

/** The makers in that order. A file that cannot be used is left out, and its ships get the standard look. */
export const MAKERS = loaded.flatMap((r, i) => { const m = r.value?.default; if (usable(m)) return [m]; report(`makers/${FILES[i]}.js`, r.reason ?? 'not a maker'); return []; });

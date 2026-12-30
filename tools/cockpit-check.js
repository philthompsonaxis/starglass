// Says what a maker's cockpit still lacks. test/cockpits.test.js runs it for every maker marked as finished.
// For a cockpit that is being built: node tools/cockpit-check.js rsi
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MAKERS } from '../public/makers/index.js';
import { PIECES } from '../public/pieces.js';
import { SCENES } from '../public/scenes.js';

const read = (f) => { try { return fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8'); } catch { return null; } };
const FONTS = new Set([...read('fonts.css').matchAll(/font-family:"([^"]+)"/g)].map((m) => m[1]));
const BASE = /#deck\{([^}]*)\}/.exec(read('deck.css'))[1];
/** The values every cockpit sets for itself: the list is the one in deck.css. */
export const VALUES = [...new Set([...BASE.matchAll(/(?:^|;)(--[\w]+):/g)].map((m) => m[1]))];
const LOOK = ['code', 'file', 'name', 'title', 'makers', 'surround', 'shape', 'frame', 'rail', 'tex', 'sides', 'dial', 'scene', 'boot', 'tone', 'font', 'display', 'style', 'scale', 'bg', 'glass', 'line', 'ink', 'dim', 'accent', 'onAccent', 'glow', 'glow2', 'hull', 'arrow'];

/** The selectors of a style sheet, without comments, keyframes and @media lines. */
export function selectors(css) {
  const out = [];
  css = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  for (const [, head] of css.matchAll(/([^{}]+)\{/g)) {
    if (head.trim().startsWith('@')) continue;
    let depth = 0; let one = '';
    for (const c of `${head},`) { if (c === '(') depth++; if (c === ')') depth--; if (c === ',' && !depth) { if (one.trim()) out.push(one.trim()); one = ''; } else one += c; }
  }
  return out;
}

/** A line of plain text for each thing that is missing or wrong. css is the text of the maker's style sheet, or null. */
export function lacks(maker, css) {
  const out = []; const need = (ok, text) => { if (!ok) out.push(text); };
  for (const k of LOOK) need(maker[k] !== undefined && maker[k] !== '', `the look has no ${k}`);
  for (const k of ['font', 'display']) { const name = /"([^"]+)"/.exec(maker[k] ?? '')?.[1]; need(FONTS.has(name), `${k}: ${name} is not in fonts.css`); }
  need(SCENES[maker.scene], `scene: there is no ${maker.scene} in scenes.js`);
  need(read(`frames/${maker.surround?.[0]}.webp`) !== null, `there is no picture frame in public/frames/${maker.surround?.[0]}.webp`);
  const c = maker.cockpit;
  if (!c) return [...out, 'there is no cockpit yet (cockpit: null)'];
  for (const k of ['craft', 'ship', 'ground', 'hover', 'signature']) need(c[k], `the cockpit has no ${k}`);
  need(c.craft?.plates?.length === 4 && c.craft?.at?.length === 4, 'craft needs four shield plates and four places for their numbers: front, back, left, right');
  need(c.craft?.body?.length === 2, 'craft needs a body of two outlines: the shape and its details');
  const known = (name) => Object.hasOwn(PIECES, name) || Object.hasOwn(c.pieces ?? {}, name);
  for (const kind of ['ship', 'ground', 'hover']) for (const name of [[c[kind]?.middle ?? []].flat()[0], ...(c[kind]?.extras ?? [])].filter(Boolean)) need(known(name), `${kind}: there is no piece called ${name}`);
  for (const p of Object.values(c.ship?.compass ?? {}).filter(Boolean)) need(known([p].flat()[0]), `ship.compass: there is no piece called ${[p].flat()[0]}`);
  const [middle, options] = [c.ship?.middle ?? []].flat();
  need(middle, 'ship has no middle: the compass goes there');
  need(typeof c.ship?.dash === 'string', "ship has no dash: '' when the style sheet draws it all");
  need(middle === 'dial' || options?.sides || c.ship?.extras?.includes('lampRow') || c.pieces?.[middle], 'ship shows no warning lights: use the dial, a ring with sides, or lampRow in extras');
  need(c.signature?.name && c.signature?.css, 'signature needs a name and the css class or selector that draws it');
  if (css === null) return [...out, `there is no style sheet in public/makers/${maker.file}.css`];
  const own = `[data-deck=${maker.file}]`; const all = selectors(css);
  for (const s of all) need(s.includes(own), `style sheet: "${s.slice(0, 80)}" would change other makers, start it with ${own}`);
  for (const v of VALUES) need(new RegExp(`${v}\\s*:`).test(css), `style sheet: ${v} is not set`);
  need(/orientation:\s*portrait/.test(css), 'style sheet: nothing for upright screens');
  need(css.includes('[data-compact]'), 'style sheet: nothing for small screens and single views ([data-compact])');
  need(c.signature?.css && all.some((s) => s.includes(c.signature.css)), `style sheet: the signature ${c.signature?.css} is not drawn`);
  need(!/url\(\s*["']?(?:https?:)?\/\//.test(css) && !/@import/.test(css), 'style sheet: it must not load anything from elsewhere');
  return out;
}
export const sheetOf = (maker) => read(`makers/${maker.file}.css`);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const asked = process.argv.slice(2).map((a) => a.toLowerCase());
  const list = MAKERS.filter((m) => (asked.length ? asked.some((a) => [m.code, m.file, m.name].some((n) => n.toLowerCase() === a)) : true));
  if (!list.length) { console.error(`There is no maker called ${asked.join(', ')}.`); process.exitCode = 1; }
  for (const m of list) { const l = lacks(m, sheetOf(m)); console.log(`${m.name}: ${l.length ? `\n  ${l.join('\n  ')}` : 'complete'}`); if (l.length && asked.length) process.exitCode = 1; }
}

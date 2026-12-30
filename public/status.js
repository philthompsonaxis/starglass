// The Self Status view on its own screen: your ship from above, a shield bar on each side, readings and buttons.
import { el, set, svg, clamp } from './shared.js';
import { DASH, num, pct } from './format.js';
import { icon } from './icons.js';
import { shieldFaces } from './systems.js';
import { tiles, HULL, SHIELDS } from './compass.js';
import { FEW, level } from './limits.js';
import { outline, shipFor } from './ships.js';

const R = 104;
const polar = (a) => { const t = (a - 90) * Math.PI / 180; return `${(R * Math.cos(t)).toFixed(1)} ${(R * Math.sin(t)).toFixed(1)}`; };
const arc = (from, to) => `M${polar(from)}A${R} ${R} 0 0 1 ${polar(to)}`;

/**
 * The outline of the ship you are in, as an SVG group that redraws when the ship changes.
 * spare: [solid, detail] paths about 100 across, used for ships without a drawing. Without a reading it is the spare again.
 */
export function shipShape(size, spare, cls = 'craft') {
  const node = svg('g', { class: cls }); let shown = '';
  const draw = (solid, detail, k = 1) => node.replaceChildren(...solid.map((d) => svg('path', { d, class: 'solid', transform: `scale(${k})` })), svg('path', { d: detail, class: 'detail', transform: `scale(${k})` }));
  draw([spare[0]], spare[1], size / 100);
  return { node, update(f) {
    const v = f?.vehicle; const s = v ? shipFor(v) : null; const name = s?.name ?? ''; if (name === shown) return; shown = name; node.dataset.ship = name;
    if (s) { const o = outline(s, size, size); draw(o.solid, o.detail); } else draw([spare[0]], spare[1], size / 100);
  } };
}

/** In the order the game sends them: from, to (degrees), text x and y, label for the sides. */
const SIDES = [[-37, 37, 0, -88], [143, 217, 0, 95], [233, 307, -130, 8, 'Left'], [53, 127, 130, 8, 'Right']];
export function shields(spare) {
  const craft = shipShape(150, spare, 'shape');
  const sides = SIDES.map(([from, to, x, y, label]) => {
    const fill = svg('path', { d: arc(from, to), class: 'sf', pathLength: 100 }); const text = svg('text', { x, y, class: 'sn' });
    const g = svg('g', { class: 'side' }, svg('path', { d: arc(from, to), class: 'st' }), fill, text); if (label) g.append(svg('text', { x, y: y - 12, class: 'sl' }, label));
    return { g, set(v) {
      // The bar shrinks towards its middle as that side weakens.
      const n = clamp(v) * 100; fill.style.strokeDasharray = `0 ${(100 - n) / 2} ${n} 200`;
      g.setAttribute('class', `side ${v == null ? 'none' : level('shields', v)}`); set(text, v == null ? '' : `${pct(v)}%`);
    } };
  });
  const node = svg('svg', { viewBox: '-150 -110 300 220', class: 'compass around', role: 'img', 'aria-label': 'Your ship from above with the shield on each side' }, ...sides.map((s) => s.g), craft.node);
  return { node, update(f) { craft.update(f); shieldFaces(f?.vehicle?.shields).forEach((v, i) => sides[i].set(v)); } };
}

/** What is left in all pods of one kind: 'decoys' or 'noise'. */
export const left = (kind) => (f) => {
  const n = f.weapons?.[kind];
  return n == null ? [DASH, ''] : [num(n), 'left', n <= FEW[kind]];
};
export const DECOYS = ['Decoys', left('decoys')];
export const NOISE = ['Noise', left('noise')];
const READINGS = [HULL, SHIELDS, DECOYS, NOISE];

/** keys: ready-made buttons, each { node, update, action }. spare: the maker's general ship shape. */
export function statusView(keys, spare, reads = (r) => r) {
  const node = el('div', 'fly own'); const pad = el('div', 'pad'); const parts = [tiles(reads(READINGS)), shields(spare)];
  for (const k of keys) { k.node.prepend(icon(k.action)); pad.append(k.node); }
  node.append(...parts.map((p) => p.node), pad);
  return { node, update(f) { parts.forEach((p) => p.update(f)); keys.forEach((k) => k.update(f)); } };
}

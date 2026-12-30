// Small drawings of what a view holds, for the Cockpit builder: a block for each piece, in its own squares, and the same in words.
// They say what is in a view, not how the maker of the ship draws it.
import * as board from './board.js';
import { svg } from './shared.js';

/** The pieces of a view as they would lie on a shape: { cols, rows, pieces }. own: the player's own views. kind: ship, ground or hover. */
export function layoutOf(view, { own = {}, kind = 'ship', shape = null, chosen = {} } = {}) {
  const mine = Object.hasOwn(own, view) ? own[view] : null;
  const from = mine ?? { shape: 'wide', pieces: board.recipe(view, { kind, chosen }) };
  const to = [shape, from.shape].find((s) => typeof s === 'string' && Object.hasOwn(board.SHAPES, s)) ?? 'wide';
  const { cols, rows, pieces } = board.layoutOf(from, to); return { cols, rows, pieces };
}
const many = (n, one) => (n ? [`${n} ${one}${n === 1 ? '' : 's'}`] : []);
/** "Compass, Warning lights, 4 readings and 8 buttons". */
export function tells(pieces) {
  const type = (t) => pieces.filter((one) => board.CATALOGUE.get(one.p)?.type === t);
  const parts = [...type('feature').map((one) => board.CATALOGUE.get(one.p).label), ...many(type('list').length, 'checklist'), ...many(type('read').length, 'reading'), ...many(type('key').length, 'button')];
  if (!parts.length) return 'Empty';
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
}

const U = 20; // one square
const rect = (x, y, w, h, cls) => svg('rect', { x, y, width: w, height: h, rx: 1.5, class: cls });
const ring = (cx, cy, r, cls = 'pen') => svg('circle', { cx, cy, r, class: cls });
const line = (d, cls = 'pen') => svg('path', { d, class: cls });
const times = (n, make) => Array.from({ length: n }, (_, i) => make(i));
/** A mark for each feature, inside a box of w by h that starts at 0,0. */
const MARKS = {
  ship: (w, h) => { const [x, y] = [w / 2, h / 2]; return [line(`M${x} ${y - 20}L${x + 6} ${y}L${x + 18} ${y + 12}L${x + 5} ${y + 10}L${x} ${y + 18}L${x - 5} ${y + 10}L${x - 18} ${y + 12}L${x - 6} ${y}Z`), line(`M${x - 16} 8H${x + 16}M${x - 16} ${h - 8}H${x + 16}M8 ${y - 14}V${y + 14}M${w - 8} ${y - 14}V${y + 14}`)]; },
  compass: (w, h) => [ring(w / 2, h / 2, h / 2 - 7), line(`M${w / 2} ${h / 2 - 9}L${w / 2 + 5} ${h / 2 + 7}H${w / 2 - 5}Z`)],
  lights: (w, h) => times(8, (i) => rect(4 + i * (w - 8) / 8, 6, (w - 8) / 8 - 2, h - 12, 'fill')),
  power: (w, h) => times(3, (i) => rect(12 + i * (w - 24) / 3 + 2, 10 + i * 7, (w - 24) / 3 - 4, h - 20 - i * 7, 'fill')),
  guns: (w, h) => times(4, (i) => line(`M10 ${16 + i * (h - 26) / 3}H${w * .55}M${w * .68} ${16 + i * (h - 26) / 3}H${w - 10}`)),
  trip: (w, h) => [line(`M14 ${h - 16}Q${w * .3} 14 ${w - 24} 24`), ring(14, h - 16, 3, 'fill'), ring(w - 18, 24, 7)],
  scanner: (w, h) => [9, 18, 27].map((r) => ring(w / 2, h / 2, r)),
  hover: (w, h) => [line(`M16 10V${h - 10}M16 14H24M16 ${h / 2}H24M16 ${h - 14}H24`), ring(w * .62, h / 2, 16), ring(w * .62 + 4, h / 2 - 3, 3, 'fill')],
  tools: (w, h) => times(6, (i) => rect(9 + i % 2 * (w - 16) / 2, 9 + (i >> 1) * (h - 16) / 3, (w - 16) / 2 - 3, (h - 16) / 3 - 4, 'fill')),
  drive: (w, h) => [line(`M${w / 2 - 24} ${h * .62}A24 24 0 0 1 ${w / 2 + 24} ${h * .62}`), line(`M${w / 2} ${h * .62}L${w / 2 + 12} ${h * .4}M${w * .25} ${h - 12}H${w * .75}`)],
  list: (w, h) => { const n = h > 50 ? 4 : 2; return times(n, (i) => [rect(8, 8 + i * (h - 12) / n, 8, 8, i ? 'pen' : 'fill'), line(`M22 ${12 + i * (h - 12) / n}H${w * [.8, .65, .9, .55][i]}`)]).flat(); },
  vitals: (w, h) => times(4, (i) => rect(8, 6 + i * (h - 10) / 4, (w - 16) * [.95, .8, .55, .7][i], (h - 10) / 4 - 3, 'fill')),
  contract: (w, h) => [line(`M8 10H${w * .7}`, 'pen bold'), line(`M8 20H${w - 10}M8 ${h - 10}H${w * .55}`)],
  where: (w, h) => [line(`M8 ${h / 2}H${w * .75}`, 'pen bold')],
  wallet: (w, h) => [line(`M8 14H${w * .4}`), line(`M8 26H${w * .8}`, 'pen bold')],
};
/** The drawing. The words beside it say the same, so screen readers skip it. */
export function drawing({ cols, rows, pieces }) {
  const pic = svg('svg', { viewBox: `0 0 ${cols * U} ${rows * U}`, class: 'dk-pic', 'aria-hidden': 'true' });
  for (const one of pieces) {
    const [w, h] = board.sizeOf(one).map((n) => n * U - 2); const { type } = board.CATALOGUE.get(one.p); const name = one.p.slice(5);
    const g = svg('g', { transform: `translate(${one.x * U + 1} ${one.y * U + 1})`, class: type });
    if (type === 'read') g.append(line(`M3 ${h / 2 - 3}H${w * .5}`), line(`M3 ${h / 2 + 4}H${w * .75}`, 'pen bold'));
    else g.append(rect(0, 0, w, h, 'box'), ...(type === 'key' ? [line(`M${w * .3} ${h / 2}H${w * .7}`)] : type === 'list' ? MARKS.list(w, h) : Object.hasOwn(MARKS, name) ? MARKS[name](w, h) : []));
    pic.append(g);
  }
  return pic;
}

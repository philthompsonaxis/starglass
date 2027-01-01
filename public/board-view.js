// Draws a view the player made (board.js): each piece in its own squares. The features are the same ones the ready-made
// views show, so they stand in the same classes and take the maker's style from the same sheets.
import { el } from './shared.js';
import { icon, hasIcon } from './icons.js';
import { button } from './pieces.js';
import { CATALOGUE, SHAPES, sizeOf, layoutOf } from './board.js';
import { warnings, tappable, dial, tiles } from './compass.js';
import { shields } from './status.js';
import { circuit, guns, trajectory, needs } from './panels.js';
import { scanner, hover, tools } from './jobs.js';
import { vitals, contract, wallet, where } from './mobi.js';
import { checklist } from './checklists.js';
import { attempt, guarded } from './guard.js';

/** The makers' own warning strips that have room in four squares. The others are made for a whole width. */
const FITS = new Set(['lampRow', 'workbar']);
/** [classes the style sheets know it by, make({ kit, layout, craft, open })] */
const FEATURES = {
  ship: ['fly own', ({ craft }) => shields(craft.body)],
  compass: ['fly', ({ kit, layout }) => { const [name, options] = layout.compass?.middle ?? []; return name ? Object.assign(kit.piece(name, { ...options, keys: [] }), { mine: true }) : dial(); }],
  lights: ['fly', ({ kit, layout, open }) => { const [name, options] = layout.compass?.top ?? []; return FITS.has(name) ? tappable(kit.piece(name, { ...options, keys: [] }), open) : warnings(open); }],
  power: ['fly own six vpower', () => circuit()], guns: ['fly own six vguns', () => guns()], trip: ['fly own six vquantum', () => trajectory()], needs: ['fly own six vquantum', () => needs()],
  scanner: ['fly own six vscan', ({ kit }) => scanner(kit.wire)], hover: ['fly own six vmine', () => hover()], tools: ['fly own six vsalv', ({ kit }) => tools(kit.wire)],
  drive: ['', ({ kit }) => kit.piece('drive', { height: kit.layout === 'hover', keys: [] })],
  vitals: ['mobi', () => vitals(false)], contract: ['mobi', () => contract()], where: ['mobi', () => where()], wallet: ['mobi', () => wallet()],
};

/** One piece on its own: { node, update(reading, alert, session) }. */
function make({ p, s }, context) {
  const piece = CATALOGUE.get(p); const node = el('div', 'bp'); let part;
  if (piece.type === 'key') {
    node.classList.add('pad'); part = button(piece.def, context.kit.wire); node.dataset.key = piece.def.action;
    const picture = piece.def.icon ?? piece.def.action; if (hasIcon(picture)) part.node.prepend(icon(picture)); else part.node.classList.add('plain');
    part.node.setAttribute('aria-label', piece.label);
  } else if (piece.type === 'read') { const t = tiles([[piece.label, piece.read]]); part = { node: t.node, update: (f, alert, session) => t.update(f, session) }; } else if (piece.type === 'list') part = checklist(p.slice(10), s); else {
    const [cls, build] = FEATURES[p.slice(5)]; const made = build(context); const box = el('div', `${cls} lone${made.mine ? ' mine' : ''}`); box.append(made.node);
    const pays = p === 'view.wallet'; part = { node: box, update: (f, alert, session) => (pays ? made.update(f, session) : made.update(f, alert)) };
  }
  if (context.slot?.(p)) node.dataset.slot = context.slot(p); node.dataset.type = piece.type; node.dataset.size = s; node.append(part.node);
  return { node, update: part.update };
}

/** "Guns, Eject and 3 more" */
export const namesOf = (pieces, most = 3) => { const names = pieces.map(({ p }) => CATALOGUE.get(p).label); const more = names.length - most; return more > 1 ? `${names.slice(0, most).join(', ')} and ${more} more` : names.join(', '); };

/** view: as it is saved, with on: the shape of this screen (without it, the one the view was made on), and editing: true while builder.js has it. */
export function boardView(view, context) {
  const shape = view.on ?? (Object.hasOwn(SHAPES, view.shape) ? view.shape : 'wide'); const { pieces: list, left, cols, rows } = layoutOf(view, shape);
  const node = el('div', 'board');
  node.dataset.shape = shape; node.style.setProperty('--cols', cols); node.style.setProperty('--rows', rows);
  const parts = list.flatMap((one) => attempt(`piece ${one.p}`, () => {
    const made = guarded(`piece ${one.p}`, make(one, context)); const [w, h] = sizeOf(one);
    Object.assign(made.node.style, { gridArea: `${one.y + 1} / ${one.x + 1} / span ${h} / span ${w}` }); node.append(made.node); return [made];
  }, () => []));
  if (!list.length && !view.coming) node.append(el('p', 'bempty', 'This view is empty. Open the menu and press Edit this view.'));
  let whole = node;
  if (left.length && !view.editing) { whole = el('div', 'boardbox'); whole.append(node, el('p', 'bleft', `No room on this screen: ${namesOf(left)}`)); }
  return { node: whole, update: (f, alert, session) => parts.forEach((x) => x.update(f, alert, session)) };
}

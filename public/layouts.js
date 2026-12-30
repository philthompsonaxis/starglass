// The three layouts: how the pieces are placed in a ship, a ground vehicle and a hover vehicle. The maker of the craft
// gives a layout its style, and may change its middle, its extras and its dash (docs/COCKPITS.md).
//
// strip: the piece along the top. middle: the piece between the two displays, with its options. keys: the four keys there.
// extras: pieces between the strip and the displays. overview: the view that fills a screen of its own, with its title.
// presets: the two displays each page opens with. small: what a page opens with on a small panel, where one display fits.
// slots: the places whose contents the player can change. A view goes in left and right; a to d are inside a view (slots.js).
import { PRESETS, CENTRE, PILOT, DRIVE_KEYS, HOVER_KEYS } from './mfd.js';

const SLOTS = { left: 'view', right: 'view', a: 'reading', b: 'reading', c: 'key', d: 'key' };
/** Vehicles seen from above, drawn for this app: outline, then detail. The pictures of the makers are ships. */
const ROVER = ['M-15 -42 H15 L20 -32 V36 L16 43 H-16 L-20 36 V-32 Z M23 -34 H33 V-14 H23 Z M23 -4 H33 V14 H23 Z M23 22 H33 V40 H23 Z M-23 -34 H-33 V-14 H-23 Z M-23 -4 H-33 V14 H-23 Z M-23 22 H-33 V40 H-23 Z', 'M-14 -18 L-10 -30 H10 L14 -18 Z M-14 -12 H14 V12 H-14 Z M-14 18 H14 V36 H-14 Z'];
const BIKE = ['M0 -50 L6 -38 L8 -10 L13 4 L9 24 L6 46 H-6 L-9 24 L-13 4 L-8 -10 L-6 -38 Z M12 -20 L25 -13 L28 14 L20 28 L17 8 Z M-12 -20 L-25 -13 L-28 14 L-20 28 L-17 8 Z', 'M-6 -30 H6 M-10 -6 L-20 -14 M10 -6 L20 -14 M0 -2 L6 8 L4 24 H-4 L-6 8 Z'];
const four = (keys) => keys.slice(0, 4);

export const LAYOUTS = {
  ship: {
    title: 'Ship', strip: 'strip', middle: ['dial'], extras: [], keys: CENTRE, overview: { title: 'Compass', piece: null, keys: PILOT }, presets: PRESETS, small: {}, slots: SLOTS,
  },
  ground: {
    title: 'Ground vehicle', body: ROVER, strip: 'driveStrip', middle: ['driveMiddle'], extras: ['lampRow'], keys: four(DRIVE_KEYS), overview: { title: 'Driving', piece: 'drive', keys: DRIVE_KEYS },
    presets: { ...PRESETS, flight: ['weapons', 'status'] }, small: { flight: 'overview' }, slots: SLOTS,
  },
  hover: {
    title: 'Hover vehicle', body: BIKE, strip: 'driveStrip', middle: ['driveMiddle', { height: true }], extras: ['lampRow'], keys: four(HOVER_KEYS), overview: { title: 'Hover', piece: 'drive', options: { height: true }, keys: HOVER_KEYS },
    presets: { ...PRESETS, flight: ['weapons', 'status'] }, small: { flight: 'overview' }, slots: SLOTS,
  },
};
/** A layout with the parts a maker gives it. craft is the drawing with its shield plates; spare is for makers without one. A ground or hover vehicle keeps the maker's dash. */
export function layoutFor(kind, maker, spare) {
  const one = (piece) => (piece ? [piece].flat() : null);
  const layout = LAYOUTS[kind]; const ship = maker?.cockpit?.ship ?? {}; const own = maker?.cockpit?.[kind] ?? {}; const craft = maker?.cockpit?.craft ?? spare;
  return {
    ...layout,
    middle: one(own.middle) ?? layout.middle,
    // the Compass view on a screen of its own: the maker's middle goes there too, unless it is the shared dial or the maker says otherwise
    compass: kind !== 'ship' ? {} : { middle: one(own.compass?.middle === undefined ? (own.middle === 'dial' ? null : own.middle) : own.compass.middle), top: one(own.compass?.top), pad: one(own.compass?.pad) },
    extras: own.extras ?? layout.extras,
    craft: own.craft ?? (layout.body ? { ...craft, body: layout.body } : craft),
    dash: own.dash ?? ship.dash ?? '',
  };
}

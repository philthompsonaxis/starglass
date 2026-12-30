// The places inside a view whose contents the player can swap on a numbered screen, and what fits there.
// No page code: deck.js uses swapper() when it builds a view, edit.js shows the lists.
// Saved in the screen's setup as { view: { a: 'read.speed', c: 'key.doors' } }. A saved piece this version does not
// know, or that does not fit this kind of vehicle, is left alone and the view shows its own piece.
import { controlFor } from './mfd.js';
import { isDangerous, DASH, num, pct, distance } from './format.js';
import { HULL, SHIELDS, HYDROGEN, BOOST, QUANTUM_FUEL, G_FORCE, CLIMB, GROUND } from './compass.js';
import { DECOYS, NOISE } from './status.js';
import { low } from './limits.js';

/** Which places a view has: two readings and two keys, always the last ones of their kind. */
export const PLACES = { a: 'read', b: 'read', c: 'key', d: 'key' };
const TAIL = { read: ['a', 'b'], key: ['c', 'd'] };

const share = (label, note, limit, read) => [label, (f) => { const v = read(f); return v == null ? [DASH, ''] : [`${pct(v)}%`, note, limit ? low(limit, v) : false]; }];
const SHIP = ['ship']; const FLIES = ['ship', 'hover']; const ANY = ['ship', 'ground', 'hover'];
const read = (id, kinds, [label, get]) => [`read.${id}`, { type: 'read', label, read: get, kinds }];
const key = (id, kinds, label, action) => { const { state } = controlFor(action); return [`key.${id}`, { type: 'key', label, action, state, confirm: isDangerous(action), kinds }]; };

/** Everything on offer, by the name it is saved under. Do not rename these: saved setups hold them. */
export const PIECES = Object.fromEntries([
  read('speed', ANY, ['Speed', (f) => { const v = f.vehicle?.speed; if (v == null) return [DASH, '']; if (v < 1e4) return [num(v), 'm/s']; const [n, u] = distance(v).split(' '); return [n, `${u}/s`]; }]),
  read('heading', ANY, ['Heading', (f) => { const h = f.vehicle?.heading; return h == null ? [DASH, ''] : [`${String(Math.round(h) % 360).padStart(3, '0')}°`, '']; }]),
  read('hull', ANY, HULL), read('shields', ANY, SHIELDS), read('hydrogen', ANY, HYDROGEN), read('boost', ANY, BOOST), read('quantum', SHIP, QUANTUM_FUEL),
  read('g', ANY, G_FORCE), read('climb', FLIES, CLIMB), read('ground', FLIES, GROUND), read('decoys', SHIP, DECOYS), read('noise', SHIP, NOISE),
  read('health', ANY, share('Health', 'you', 'health', (f) => f.vitals?.health)), read('oxygen', ANY, share('Oxygen', 'suit', 'oxygen', (f) => f.vitals?.oxygen)),
  read('outside', ANY, ['Outside', (f) => { const o = f.outside; return o?.temperature == null ? [DASH, ''] : [`${num(o.temperature)} °C`, o.breathable == null ? '' : o.breathable ? 'air is safe' : 'helmet on']; }]),
  key('lights', ANY, 'Lights', 'v_lights'), key('gear', FLIES, 'Gear', 'v_toggle_landing_system'), key('vtol', SHIP, 'VTOL', 'v_vtol_toggle'),
  key('coupled', SHIP, 'Coupled', 'v_ifcs_vector_decoupling_toggle'), key('cruise', FLIES, 'Cruise', 'v_ifcs_throttle_swap_mode'), key('limiter', FLIES, 'Limiter', 'v_ifcs_speed_limiter_toggle'),
  key('gsafe', SHIP, 'G-Safe', 'v_ifcs_toggle_gforce_safety'), key('esp', SHIP, 'ESP', 'v_ifcs_toggle_esp'), key('proximity', SHIP, 'Proximity', 'v_ifcs_proximity_assist_toggle'),
  key('scm', SHIP, 'SCM', 'v_master_mode_set_scm'), key('nav', SHIP, 'NAV', 'v_master_mode_set_nav'), key('atc', SHIP, 'Call ATC', 'v_atc_request'), key('docking', SHIP, 'Docking', 'v_toggle_docking_request'),
  key('doors', ANY, 'Doors', 'v_toggle_all_doors'), key('locks', ANY, 'Door locks', 'v_toggle_all_doorlocks'), key('night', ANY, 'Night vision', 'v_light_amplification_toggle'),
  key('ping', ANY, 'Ping', 'v_invoke_ping'), key('map', ANY, 'Star map', 'v_starmap'), key('hail', SHIP, 'Hail', 'v_target_hail'),
].filter(([, p]) => !p.confirm)); // a key that waits for a second press belongs where its view puts it

/** The piece saved for a place, or null when it cannot go there. */
function saved(id, type, kind) {
  const p = typeof id === 'string' && Object.hasOwn(PIECES, id) ? PIECES[id] : null;
  return p?.type === type && p.kinds.includes(kind) ? p : null;
}
const same = { read: ([label], p) => label === p.label, key: (def, p) => def.action === p.action };
const made = { read: (p, slot) => [p.label, p.read, slot], key: ({ label, action, state, confirm }, slot) => ({ label, action, state, confirm, slot }) };

/**
 * For one view: reads(defs) and keys(defs) give the view's own lists with the player's pieces in place.
 * places fills up as they are called: { slot, type, label, own, now, offer }. own: the view's own piece there.
 * now: the saved piece on show, or null. offer: the names of the pieces that fit and are not in the view already.
 */
export function swapper(kind, chosen = {}) {
  const places = [];
  const swap = (type) => (defs) => {
    if (defs.length < 4) return defs; // too few to give one away
    const from = defs.length - 2; const spots = TAIL[type].map((slot, i) => ({ slot, at: from + i, now: null }));
    const own = ({ at, slot }) => (type === 'read' ? [...defs[at].slice(0, 2), slot] : { ...defs[at], slot });
    const out = [...defs]; const twice = (at, p) => out.some((d, n) => n !== at && same[type](d, p));
    for (const x of spots) { const p = saved(chosen?.[x.slot], type, kind); x.now = p && chosen[x.slot]; out[x.at] = p ? made[type](p, x.slot) : own(x); }
    for (const x of [...spots, ...spots].reverse()) if (x.now && twice(x.at, PIECES[x.now])) { x.now = null; out[x.at] = own(x); } // never the same one twice
    const name = (d) => (type === 'read' ? d[0] : d.label);
    for (const { slot, at, now } of spots) {
      const offer = Object.entries(PIECES).filter(([, p]) => p.type === type && p.kinds.includes(kind) && !same[type](defs[at], p) && !twice(at, p)).map(([id]) => id);
      places.push({ slot, type, label: name(out[at]), own: name(defs[at]), now, offer });
    }
    return out;
  };
  return { reads: swap('read'), keys: swap('key'), places };
}

/** All slots of a screen after one change to one view. piece null: back to the view's own. slot null: the whole view. */
export function changed(all, view, slot, piece) {
  const { [view]: was = {}, ...rest } = all ?? {};
  if (slot == null) return rest;
  const { [slot]: _, ...kept } = was; const next = piece == null ? kept : { ...kept, [slot]: piece };
  return Object.keys(next).length ? { ...rest, [view]: next } : rest;
}

// Rows of a list that the player puts in order: the items of a checklist, and the views on the arrows.
import { el } from './shared.js';

/** Rows that change places: by dragging the handle, or with the two buttons. done(from, to) is called once, at the end. */
export function mover(row, label, index, total, done) {
  const handle = el('span', 'cl-grip', '⠿'); handle.setAttribute('aria-hidden', 'true'); handle.title = 'Drag to move';
  let to = null; const all = () => [...row.parentNode.children].filter((n) => n.classList.contains('cl-row'));
  handle.onpointerdown = (e) => { if (!e.isPrimary || e.button) return; e.preventDefault(); handle.setPointerCapture(e.pointerId); to = index; row.classList.add('moving'); };
  handle.onpointermove = (e) => {
    if (to === null) return; const rows = all(); const over = rows.findIndex((n) => { const r = n.getBoundingClientRect(); return e.clientY < r.bottom; }); const at = over < 0 ? rows.length - 1 : over; const from = rows.indexOf(row); if (at === from) return;
    const target = rows[at].getBoundingClientRect(); // past its middle, so that rows of unequal height do not jump back and forth
    if (at > from ? e.clientY < target.top + target.height / 2 : e.clientY > target.top + target.height / 2) return;
    // The others move around this row: a row that leaves the page, even for a moment, loses the finger.
    if (at > from) row.before(...rows.slice(from + 1, at + 1)); else row.after(...rows.slice(at, from)); to = at;
  };
  const end = (keep) => { if (to === null) return; const at = to; to = null; row.classList.remove('moving'); done(index, keep ? at : index); };
  handle.onpointerup = () => end(true); handle.onpointercancel = () => end(false);
  const arrow = (sign, by, word) => { const b = el('button', 'ui-quiet cl-arrow', sign); b.type = 'button'; b.onclick = () => done(index, index + by); b.setAttribute('aria-label', `Move ${label} ${word}`); b.dataset.move = by; b.disabled = index + by < 0 || index + by >= total; return b; };
  return [handle, arrow('↑', -1, 'up'), arrow('↓', 1, 'down')];
}
/** The list with one thing in another place. */
export const shifted = (all, from, to) => { const out = [...all]; out.splice(to, 0, ...out.splice(from, 1)); return out; };

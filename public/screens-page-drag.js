// Dragging on the Screens page: a mouse drags after a few pixels. A finger has to rest first, so that a list still scrolls.
const HOLD_MS = 280;
const FAR = 6;

/**
 * start(event) returns false to refuse; move and end get the pointer, cancel() is for Escape. touch: 'hold', or 'now' to drag at once.
 * scrolls(): the node that scrolls along when the pointer is near its upper or lower edge.
 */
export function drags(node, { touch = 'hold', start, move, end, cancel = () => {}, scrolls = () => null }) {
  let from = null; let on = false; let timer = null; let last = null; let roll = null;
  const begin = () => {
    if (on || !from || start(from) === false) return stop();
    on = true; document.documentElement.classList.add('sp-dragging'); move(last);
    roll = setInterval(() => { const box = scrolls(); if (!box) return; const r = box.getBoundingClientRect(); const by = last.clientY < r.top + 40 ? -12 : last.clientY > r.bottom - 40 ? 12 : 0; if (by && last.clientX > r.left && last.clientX < r.right) { box.scrollBy(0, by); move(last); } }, 16);
  };
  const moving = (e) => {
    if (e.pointerId !== from?.pointerId) return;
    last = e; if (on) { move(e); return; } if (Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) <= FAR) return;
    if (from.pointerType === 'touch' && touch === 'hold') stop(); else begin();
  };
  const eat = (e) => { e.preventDefault(); e.stopPropagation(); }; // letting go is not a press
  const up = (e) => { if (e.pointerId !== from?.pointerId) return; const was = on; stop(); if (was) { addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 60); end(e); } };
  const off = (e) => { if (e.type === 'keydown' && e.key !== 'Escape') return; if (e.pointerId !== undefined && e.pointerId !== from?.pointerId) return; const was = on; stop(); if (was) { e.stopPropagation(); cancel(); } };
  const still = (e) => { if (on) e.preventDefault(); };
  const LISTEN = [['pointermove', moving], ['pointerup', up], ['pointercancel', off], ['keydown', off]];
  function stop() {
    clearTimeout(timer); clearInterval(roll); from = null; on = false; document.documentElement.classList.remove('sp-dragging');
    for (const [type, fn] of LISTEN) removeEventListener(type, fn, true); removeEventListener('touchmove', still);
  }
  node.addEventListener('pointerdown', (e) => {
    if (e.button || from) return;
    from = last = e; for (const [type, fn] of LISTEN) addEventListener(type, fn, true);
    if (e.pointerType === 'touch') { addEventListener('touchmove', still, { passive: false }); if (touch === 'hold') timer = setTimeout(begin, HOLD_MS); }
  });
  node.addEventListener('contextmenu', (e) => { if (from?.pointerType === 'touch' || on) e.preventDefault(); });
  node.addEventListener('dragstart', (e) => e.preventDefault());
}

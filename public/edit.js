// "Edit gauges": swapping a reading or a key inside a view of a numbered screen.
// While it is on, a sheet of glass lies over the whole page: only the marked places and the bar can be touched,
// and everything under it is inert, so nothing can reach the game.
import { el, set } from './shared.js';
import { PIECES } from './slots.js';
import { kindOf, KIND_NAMES } from './kinds.js';

/**
 * title() names the open view, as the setup does. places() gives its places with their nodes; bar() the node the bar goes over. ask(build) opens the panel.
 * change(slot, piece) saves one place, or the whole view with slot null, and returns a promise.
 */
export function createEditor({ title, places, bar, ask, shut, change, onChange }) {
  let glass = null; let note = ''; let alert = null; let spots = []; let foot = null; let words = null; let watch = null; let resting = []; let busy = false;
  const say = () => { set(words, alert ?? (note || `${title()}: tap a marked reading or key`)); foot.dataset.level = alert ? 'alert' : ''; };
  const put = (node, q) => { for (const [k, v] of Object.entries({ left: q.left, top: q.top, width: q.width, height: q.height })) node.style[k] = `${v}px`; };
  /** Puts the marks over the places as they are now. */
  function lay() {
    if (!glass) return;
    const now = places(); const same = now.length === spots.length && now.every((p, i) => p.slot === spots[i].slot);
    const held = same ? null : document.activeElement?.dataset?.place;
    if (!same) {
      spots.forEach((s) => s.mark.remove());
      spots = now.map((p) => { const mark = el('button', 'edit-place'); mark.type = 'button'; mark.dataset.place = p.slot; mark.append(el('i')); mark.onclick = () => choose(p.slot); return { slot: p.slot, mark }; });
      glass.prepend(...spots.map((s) => s.mark));
    }
    spots.forEach((s, i) => { put(s.mark, now[i].node.getBoundingClientRect()); s.mark.setAttribute('aria-label', `Change ${now[i].label}`); s.mark.classList.toggle('mine', Boolean(now[i].now)); if (held === s.slot) s.mark.focus(); });
    const under = bar().getBoundingClientRect(); put(foot, { left: under.left, width: under.width, top: Math.min(under.top, innerHeight - 48), height: Math.max(44, under.height) });
    reset.disabled = busy || !now.some((p) => p.now);
  }
  const reset = el('button', '', 'Reset'); const done = el('button', '', 'Done'); reset.type = done.type = 'button';
  reset.setAttribute('aria-label', 'Reset this view'); reset.onclick = () => save(null, null, 'As it was made'); done.onclick = () => api.stop();
  async function save(slot, piece, what) {
    if (busy) return;
    busy = true; note = 'Saving'; if (glass) { say(); lay(); }
    try { await change(slot, piece); note = what; } catch (err) { note = `Not saved. ${err.message}`; }
    busy = false; if (glass) { say(); lay(); spots.find((s) => s.slot === slot)?.mark.focus(); }
  }
  function choose(slot) {
    const p = places().find((x) => x.slot === slot);
    if (!p || busy) return;
    ask((card) => {
      card.classList.add('edit-card'); const list = el('div', 'edit-list');
      const option = (piece, label, small) => {
        const b = el('button', 'edit-choice'); b.type = 'button'; b.append(el('span', '', label)); if (small) b.append(el('small', '', small));
        b.setAttribute('aria-pressed', piece === p.now); b.onclick = () => { shut(); if (piece !== p.now) save(slot, piece, `${label} is in its place`); }; list.append(b);
      };
      option(null, p.own, 'The view’s own'); for (const id of p.offer) option(id, PIECES[id].label, p.type === 'key' ? KIND_NAMES[kindOf(PIECES[id])] : '');
      card.append(el('h2', '', p.type === 'key' ? 'Choose a key' : 'Choose a reading'), list); (list.querySelector('[aria-pressed=true]') ?? list.firstChild).focus();
    });
  }
  const api = {
    get on() { return Boolean(glass); },
    start() {
      if (glass || !places().length) return;
      note = ''; glass = el('div'); glass.id = 'edit-glass'; glass.setAttribute('role', 'dialog'); glass.setAttribute('aria-label', 'Edit gauges');
      foot = el('div', 'edit-bar'); words = el('p'); words.setAttribute('role', 'status'); foot.append(reset, words, done); glass.append(foot);
      resting = [...document.body.children].filter((n) => n.id !== 'screen-panel' && !n.inert && n.tagName !== 'SCRIPT'); resting.forEach((n) => { n.inert = true; });
      document.body.append(glass); document.documentElement.toggleAttribute('data-editing', true); onChange(true);
      watch = new ResizeObserver(lay); watch.observe(document.body); watch.observe(bar()); say(); lay(); done.focus({ preventScroll: true });
    },
    stop() {
      if (!glass) return;
      watch.disconnect(); glass.remove(); glass = foot = words = null; spots = []; resting.forEach((n) => { n.inert = false; }); resting = [];
      document.documentElement.toggleAttribute('data-editing', false); shut(); onChange(false);
    },
    /** After the view was built again: the marks move to the new nodes. */
    lay,
    /** The bar lies over the title, which is where a small screen shows its warnings. */
    alert(text) { if (text === alert) return; alert = text; if (glass) say(); },
  };
  return api;
}

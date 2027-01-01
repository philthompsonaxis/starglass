// Small things every part of the Screens page uses.
import { el } from './shared.js';
import { kindOfPiece, wordsOf } from './kinds.js';

export const KEEPS = 'Keeps its view'; // what a screen does in a situation without a view of its own
export const button = (text, press, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = press; return b; };
export const named = (node, name) => { node.setAttribute('aria-label', name); return node; };
export const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
export const and = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0] ?? '');
/** The situations in one word, as the tabs show them. */
export const SHORT = { foot: 'On foot', ship: 'Ship', ground: 'Ground', hover: 'Hover', mining: 'Mining', salvage: 'Salvage', scanning: 'Scanning' };

/** What a piece is to the player, in one word, as the three tabs of the list name it. */
export const GROUP = { read: 'Reading', feature: 'Feature', switch: 'Action', mode: 'Action', action: 'Action', list: 'Checklist' };
const MORE = { switch: 'on or off', mode: 'picks a mode' };
/** The words beside the pointer: what is under it, and whether it is an action, a feature or a reading. */
let card = null;
export const tip = {
  show(piece, e) {
    if (!piece) return tip.hide(); if (!card) { card = el('div', 'sp-tip'); card.append(el('b'), el('i'), el('span')); document.body.append(card); }
    const kind = kindOfPiece(piece); const [name, what, words] = card.children; name.textContent = piece.label; what.textContent = MORE[kind] ? `${GROUP[kind]}, ${MORE[kind]}` : GROUP[kind]; words.textContent = wordsOf(piece); card.dataset.kind = GROUP[kind].toLowerCase(); card.hidden = false;
    const { offsetWidth: w, offsetHeight: h } = card; card.style.transform = `translate(${Math.max(4, Math.min(innerWidth - w - 8, e.clientX + 16))}px,${e.clientY + 22 + h > innerHeight ? e.clientY - h - 12 : e.clientY + 22}px)`;
  },
  hide() { if (card) card.hidden = true; },
};

/** What moves with the pointer while something is dragged. */
let ghost = null;
export const carry = {
  show(words) { if (!ghost) { ghost = el('div', 'sp-ghost'); document.body.append(ghost); } ghost.textContent = words; ghost.hidden = false; },
  at(e) { ghost.style.transform = `translate(${e.clientX > innerWidth - 190 ? e.clientX - 180 : e.clientX + 14}px,${e.clientY + 14}px)`; },
  /** Letting go here takes it away. */ bad(on) { ghost?.classList.toggle('bad', on); },
  hide() { if (ghost) ghost.hidden = true; },
};

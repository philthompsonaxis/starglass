// The name of the checklist in use, which opens a list of all of them with a search. Only for the "Checklists" page.
import { el, set, show, svg } from './shared.js';

const chevron = () => svg('svg', { viewBox: '0 0 24 24', class: 'ui-icon', 'aria-hidden': 'true' }, svg('path', { d: 'M6 9l6 6 6-6' }));
/** Those whose name holds every word that was typed. */
export const matching = (all, typed) => { const words = typed.toLowerCase().split(/\s+/).filter(Boolean); return all.filter((one) => words.every((w) => one.name.toLowerCase().includes(w))); };

/** pick(id) is called with another list than the one in use. draw({ id, name, groups: [[title, [{ id, name, notes }]]] }) shows what there is. */
export function picker(pick) {
  const node = el('div', 'cl-pick'); const title = el('h2'); const open = el('button', 'cl-title'); const name = el('span'); open.type = 'button'; open.append(name, el('span', 'unseen', ', pick another checklist'), chevron()); title.append(open);
  const box = el('div', 'cl-menu cl-choose'); const input = el('input', 'ui-field'); const rows = el('div', 'cl-options'); const none = el('p', 'cl-hint', 'No checklist has that name.');
  input.type = 'text'; input.placeholder = 'Search checklists'; input.maxLength = 60; input.autocomplete = 'off'; input.spellcheck = false; rows.id = 'cl-options'; none.setAttribute('role', 'status');
  for (const [k, v] of Object.entries({ role: 'combobox', 'aria-label': 'Search checklists', 'aria-expanded': 'false', 'aria-controls': rows.id, 'aria-autocomplete': 'list' })) input.setAttribute(k, v);
  rows.setAttribute('role', 'listbox'); rows.setAttribute('aria-label', 'Checklists'); open.setAttribute('aria-haspopup', 'dialog'); open.setAttribute('aria-expanded', 'false');
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Pick a checklist'); box.append(input, rows, none); box.hidden = true; node.append(title, box);
  let now = { id: null, name: '', groups: [] }; let shown = []; let at = 0;

  function mark(scroll = true) {
    shown.forEach((o, i) => o.node.setAttribute('aria-selected', String(i === at))); const one = shown[at];
    if (one) { input.setAttribute('aria-activedescendant', one.node.id); if (scroll) one.node.scrollIntoView?.({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  }
  function fill() {
    const before = shown[at]?.id; shown = [];
    rows.replaceChildren(...now.groups.map(([label, all]) => [label, matching(all, input.value)]).filter(([, all]) => all.length).map(([label, all], g) => {
      const group = el('div', 'cl-group'); const head = el('b', '', label); head.id = `cl-group-${g}`; group.setAttribute('role', 'group'); group.setAttribute('aria-labelledby', head.id);
      group.append(head, ...all.map((one) => {
        const row = el('div', 'cl-option'); row.id = `cl-option-${one.id}`; row.setAttribute('role', 'option'); row.append(el('span', '', one.name), ...one.notes.map((n) => el('span', 'ui-chip', n))); if (one.id === now.id) row.setAttribute('aria-current', 'true');
        const i = shown.push({ id: one.id, node: row }) - 1; row.onclick = () => take(i); row.onpointermove = () => { if (at !== i) { at = i; mark(false); } }; return row;
      })); return group;
    }));
    show(none, !shown.length); return before;
  }
  const place = (id) => { at = Math.max(0, shown.findIndex((o) => o.id === id)); mark(); };
  function toggle(on, back = true) {
    if (on === !box.hidden) return; box.hidden = !on; for (const n of [open, input]) n.setAttribute('aria-expanded', String(on));
    if (on) { input.value = ''; fill(); place(now.id); input.focus(); } else if (back) open.focus();
  }
  function take(i) { const one = shown[i]; if (!one) return; toggle(false); if (one.id !== now.id) pick(one.id); }
  open.onclick = () => toggle(box.hidden); open.onkeydown = (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); toggle(true); } };
  input.oninput = () => { fill(); at = 0; mark(); };
  input.onkeydown = (e) => {
    if (e.isComposing) return; const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (by) { e.preventDefault(); if (shown.length) { at = (at + by + shown.length) % shown.length; mark(); } } else if (e.key === 'Enter') { e.preventDefault(); take(at); } else if (e.key === 'Escape') { e.preventDefault(); toggle(false); }
  };
  rows.onpointerdown = (e) => { if (e.pointerType === 'mouse') e.preventDefault(); }; // the search keeps the keyboard
  node.addEventListener('focusout', (e) => { if (!box.hidden && !node.contains(e.relatedTarget)) toggle(false, false); });
  globalThis.document?.addEventListener?.('pointerdown', (e) => { if (!box.hidden && !node.contains(e.target)) toggle(false, false); });
  return {
    node, focus: () => open.focus(),
    draw(next) { now = next; set(name, next.name); if (!box.hidden) place(fill()); },
  };
}

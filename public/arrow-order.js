// The part "Arrows" behind More on the Screens page: the order in which the arrows of a screen go through the views.
// One order for every screen. The rules are in cockpits.js, and the server has the last word (src/setup.js).
import { el, list, post, set, show } from './shared.js';
import { ARROWS, viewOrder } from './cockpits.js';
import { SECTIONS } from './mfd.js';
import { mover, shifted } from './mover.js';

/** failed(words) says what went wrong; without words it takes that away. */
export function mountArrows(host, failed) {
  let setup = null; let names = {}; let busy = false; let drawn = 0;
  const top = el('header'); top.append(el('h2', '', 'Arrows'), el('p', '', 'What the arrows at the bottom of a screen go through.'));
  const tick = (words) => { const l = el('label', 'arrows-tick'); const i = el('input'); i.type = 'checkbox'; l.append(i, el('span', '', words)); return [l, i]; };
  const [skipRow, skip] = tick('Skip views that your other open screens already show');
  const more = el('details', 'app-more'); const rows = el('ol', 'ui-rows arrows-rows'); const usual = el('button', '', 'Back to the usual order'); usual.type = 'button';
  const end = el('div', 'app-end'); end.append(usual); const told = el('p', 'app-told'); told.setAttribute('role', 'status');
  more.append(el('summary', '', 'Change the order'), el('p', 'app-text', 'Drag a view, or use its buttons. Without its tick, a view is not on the arrows. You always find it by tapping the title of a screen.'), rows, end);
  host.className = 'ui-panel arrows'; host.append(top, skipRow, more, told);

  const now = () => setup?.arrows ?? ARROWS; const every = () => viewOrder([...Object.keys(SECTIONS), ...Object.keys(setup?.own ?? {})], now().order);
  async function save(change, words, focus) {
    if (busy || !setup) return draw(true); busy = true; failed();
    try { setup = await post('/api/arrows', { arrows: { ...now(), ...change }, was: now() }); set(told, words); } catch (err) { set(told, ''); failed(err.message); } finally { busy = false; }
    draw(true); focus?.();
  }
  skip.onchange = () => save({ skip: skip.checked }, skip.checked ? 'The arrows skip what other screens show.' : 'The arrows go through every view.');
  usual.onclick = () => save({ order: [], hidden: [] }, 'The usual order is back.');
  function draw(again = false) {
    if (again) drawn++; const { hidden, order } = now(); const all = every(); skip.checked = now().skip; usual.disabled = !order.length && !hidden.length;
    list(rows, JSON.stringify([drawn, all, hidden, names]), () => all.map((id, i) => {
      const li = el('li', 'cl-row'); const name = names[id] ?? SECTIONS[id]?.title ?? id; const [label, on] = tick(name); label.classList.add('ui-grow'); on.checked = !hidden.includes(id);
      const at = (n, sel) => () => rows.children[n]?.querySelector(sel)?.focus();
      on.onchange = () => save({ hidden: on.checked ? hidden.filter((v) => v !== id) : [...hidden, id] }, on.checked ? `${name} is on the arrows.` : `${name} is only in the menu.`, at(i, 'input'));
      const [grip, up, down] = mover(li, name, i, all.length, (from, to) => (from === to ? draw(true) : save({ order: shifted(all, from, to) }, `${name} is now number ${to + 1}.`, at(to, `[data-move="${to < from ? -1 : 1}"]:not(:disabled), .cl-arrow:not(:disabled)`))));
      li.append(grip, label, up, down); return li;
    }));
  }
  return { draw(data, viewNames) { if (!data || busy) return; setup = data; names = viewNames ?? {}; show(host, true); draw(); } };
}

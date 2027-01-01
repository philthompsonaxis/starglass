// The "Customize" window of the Logbook: what a session shows in the list, when it is opened, and in its timeline.
// The choices themselves are in logbook-fields.js.
import { el } from './shared.js';
import { PARTS, choose, shows } from './logbook-fields.js';

const button = (text, run, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = run; return b; };
let ids = 0;

/** view(): the choice as it is. save(next): draws it, and gives false when it could not be kept. Returns { node, open(part) }. */
export function customWindow({ view, save }) {
  const node = el('dialog', 'ui-panel log-custom'); let part = 'list';
  const title = el('h2', '', 'Customize the logbook'); title.id = 'log-custom'; node.setAttribute('aria-labelledby', title.id);
  const tabs = el('div', 'ui-pick'); tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', 'What to customize');
  const picks = Object.entries(PARTS).map(([key, { name }]) => { const b = button(name, () => { part = key; draw(); body.scrollTop = 0; }); b.dataset.key = key; return b; }); tabs.append(...picks);
  const about = el('p', 'ui-sub'); const body = el('div', 'log-custom-body'); const said = el('span', 'ui-sub'); said.setAttribute('role', 'status');
  const all = button('Show everything', () => change(true, undefined, 'Everything is on.')); const usual = button('Back to usual', () => change(null, undefined, 'Back to usual.'), 'ui-quiet');
  const keys = el('div', 'ui-tools'); keys.append(all, usual, said, button('Done', () => node.close(), 'ui-main'));
  const head = el('header'); head.append(title, tabs, about); node.append(head, body, keys);

  async function change(on, only, words = '') {
    said.textContent = '';
    const ok = await save(choose(view(), part, on, only)); update();
    said.textContent = ok ? words : 'Not saved. Is Star Glass still running?';
  }
  function update() { for (const box of body.querySelectorAll('input')) box.checked = shows(view(), part, box.dataset.id); }
  function draw() {
    for (const b of picks) b.setAttribute('aria-pressed', b.dataset.key === part);
    about.textContent = PARTS[part].about; said.textContent = '';
    body.replaceChildren(...PARTS[part].groups.map(({ group, items }) => {
      const set = el('fieldset'); set.append(el('legend', '', group));
      for (const { id, name } of items) {
        const label = el('label'); const box = el('input'); box.type = 'checkbox'; box.dataset.id = id; box.id = `log-custom-${++ids}`;
        box.onchange = () => change(box.checked, [id]); label.append(box, el('span', '', name)); set.append(label);
      }
      if (group === 'Server and clocks' || group === 'Performance') set.append(el('p', 'ui-sub', group === 'Performance' ? 'The game sends these only while its debug information is on.' : 'The game sends the shard and the universe clock only while its debug information is on.'));
      return set;
    }));
    update();
  }
  return { node, open(which = part) { part = which; draw(); node.showModal(); picks.find((b) => b.dataset.key === part).focus(); } };
}

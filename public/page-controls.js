// The Controls page: every command the game offers, as a list. A command is sent only when its button is pressed.
import { actionLabel, isDangerous } from './format.js';
import { el, set, show, fire, post } from './shared.js';
import { pressOf } from './press.js';

const button = (text, press, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = press; return b; };
const byName = (a, b) => a.label.localeCompare(b.label);

/** The commands that fit a search, in groups by name: [{ key, label, items: [{ name, label, holdable }] }]. */
export function groupsOf(actions, search = '') {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const groups = new Map();
  for (const a of actions) {
    const key = a.category || 'other'; const item = { name: a.action_name, label: actionLabel(a.action_name), holdable: a.holdable && !isDangerous(a.action_name) };
    const text = `${a.action_name} ${item.label} ${key} ${actionLabel(key)}`.toLowerCase();
    if (!words.every((w) => text.includes(w))) continue;
    if (!groups.has(key)) groups.set(key, { key, label: actionLabel(key), items: [] });
    groups.get(key).items.push(item);
  }
  return [...groups.values()].map((g) => ({ ...g, items: g.items.sort(byName) })).sort(byName);
}

export function mountControls(host) {
  let actions = null; let state = null; let picked = ''; // '' is every group
  host.classList.add('ui-page', 'controls');
  const save = button('Save list', saveList); const reload = button('Reload list', async () => {
    reload.disabled = true; set(told, 'Asking the game again...');
    try { await post('/api/actions/refresh'); set(told, 'The list was asked for again.'); } catch (err) { set(told, err.message); }
    reload.disabled = false;
  });
  const head = el('div', 'ui-head');
  head.append(el('h1', '', 'Controls'), save, reload, el('p', '', 'Each press sends one command to the game. Those that could cost you your ship ask for a second press.'));
  const told = el('p', 'app-told'); told.setAttribute('role', 'status');

  const search = el('input', 'ui-field'); search.type = 'search'; search.placeholder = 'Filter commands'; search.setAttribute('aria-label', 'Filter commands');
  const menu = el('select', 'ui-field controls-menu'); menu.setAttribute('aria-label', 'Group'); // in place of the list of groups in a narrow window
  const groups = el('div', 'controls-groups'); groups.setAttribute('role', 'group'); groups.setAttribute('aria-label', 'Groups');
  const side = el('div', 'controls-side'); side.append(search, menu, groups);
  const rows = el('div', 'ui-panel controls-rows');
  const split = el('div', 'controls-split'); split.append(side, rows);
  const none = el('div', 'ui-panel ui-empty'); const noneTitle = el('b'); const noneText = el('span'); const noneGo = el('a', 'ui-button', 'Open Connection'); noneGo.href = '#connection'; const noneWhy = el('a', '', 'Find out what is wrong'); noneWhy.href = '#checkup'; none.append(noneTitle, noneText, noneGo, noneWhy);
  host.append(head, told, split, none);

  function choose(key) { picked = key; draw(); }
  menu.onchange = () => choose(menu.value);
  search.oninput = () => draw();

  /** One button that sends. Its words say what happened, and its place never changes. */
  function sender(item, text, hold) {
    const b = button(text, null, 'controls-send'); const name = `${text}: ${item.label}`;
    b.setAttribute('aria-label', name);
    b.onclick = pressOf(item.name, () => fire(item.name, hold), (step, answer) => {
      const words = { ready: text, armed: 'Press again', busy: '…', done: answer }[step];
      b.classList.toggle('armed', step === 'armed'); set(b, words);
      b.setAttribute('aria-label', step === 'ready' ? name : `${words}: ${item.label}`);
      if (step === 'armed') set(told, `Press again within 3 seconds to send ${item.label}.`); else if (step === 'done') set(told, `${item.label}: ${answer}`);
    });
    return b;
  }
  function row(item) {
    const li = el('li'); const text = el('div', 'ui-grow', item.label); const raw = el('span', 'ui-sub'); item.name.split(/(?<=_)/).forEach((part) => raw.append(part, el('wbr'))); text.append(raw); // breaks after an underscore, not inside a word
    if (isDangerous(item.name)) text.append(el('span', 'ui-sub', 'Asks for a second press'));
    const keys = el('div', 'controls-keys');
    if (item.holdable) keys.append(sender(item, 'Hold 1 s', 1000));
    keys.append(sender(item, 'Press', 0)); li.append(text, keys);
    return li;
  }
  function draw() {
    const connected = state?.status.state === 'connected'; const any = actions?.length > 0;
    save.disabled = !any; reload.disabled = !connected;
    show(split, any); show(none, !any); show(noneGo, !connected || !any);
    if (!any) {
      set(noneTitle, connected ? 'The game offers no commands' : 'Not connected to the game');
      set(noneText, connected ? 'In the game options, set Game Telemetry Actions to Yes, then press Reload list.' : 'The commands appear here once Star Citizen is running and connected.');
      return;
    }
    const all = groupsOf(actions, search.value);
    if (picked && !groupsOf(actions).some((g) => g.key === picked)) picked = '';
    const found = all.reduce((n, g) => n + g.items.length, 0);
    const options = [['', 'All commands', found], ...groupsOf(actions).map((g) => [g.key, g.label, all.find((x) => x.key === g.key)?.items.length ?? 0])];
    const focused = groups.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    groups.replaceChildren(...options.map(([key, label, n]) => {
      const b = button('', () => choose(key)); b.dataset.key = key; b.setAttribute('aria-pressed', key === picked);
      b.append(el('span', '', label), el('span', 'ui-sub', String(n))); return b;
    }));
    if (focused != null) [...groups.children].find((b) => b.dataset.key === focused)?.focus();
    menu.replaceChildren(...options.map(([key, label, n]) => new Option(`${label} (${n})`, key))); menu.value = picked;

    const shown = all.filter((g) => !picked || g.key === picked);
    if (shown.length) {
      rows.replaceChildren(...shown.map((g) => { const box = el('section'); const ul = el('ul', 'ui-rows'); ul.append(...g.items.map(row)); box.append(el('h2', 'ui-day', g.label), ul); return box; }));
      return;
    }
    const empty = el('div', 'ui-empty'); empty.append(el('b', '', 'No matches'), el('span', '', `No command${picked ? ' in this group' : ''} fits "${search.value.trim()}".`), button('Clear the filter', () => { search.value = ''; picked = ''; draw(); search.focus(); }));
    rows.replaceChildren(empty);
  }
  /** The names of the commands only: nothing about the player. */
  function saveList() {
    const lines = groupsOf(actions).flatMap((g) => g.items.map((a) => [g.key, a.name, a.holdable ? 'can be held' : ''].join('\t').trimEnd()));
    const link = el('a'); link.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/plain' })); link.download = 'star-glass-commands.txt'; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }

  return {
    draw(s) { const same = state && s.actions === actions && s.status.state === state.status.state; state = { ...s }; actions = s.actions; if (!same) draw(); }, // a redraw would take away a waiting second press
  };
}

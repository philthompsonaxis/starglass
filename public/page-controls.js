// The Controls page: every command the game offers, as a list. A command is sent only when its button is pressed.
import { isDangerous } from './format.js';
import { GROUPS, groupIcon, groupOf, plainName } from './controls-groups.js';
import { el, set, show, fire, post } from './shared.js';
import { pressOf } from './press.js';

const button = (text, press, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = press; return b; };
const byName = (a, b) => a.label.localeCompare(b.label, 'en', { numeric: true });
const CODES = 'controls-codes'; // in localStorage: '1' when the game's names are shown
const kept = () => { try { return localStorage.getItem(CODES) === '1'; } catch { return false; } };

/**
 * The commands that fit a search, in the groups of controls-groups.js: [{ key, label, items: [{ name, label, holdable }] }].
 * The game's own names and categories are searched too. coded: show the game's name, as the search or another command with the same label needs it.
 */
export function groupsOf(actions, search = '') {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const labels = new Map(); for (const a of actions) { const l = plainName(a.action_name); labels.set(l, (labels.get(l) ?? 0) + 1); }
  const groups = new Map(GROUPS.map(([key, label]) => [key, { key, label, items: [] }]));
  for (const a of actions) {
    const group = groups.get(groupOf(a.action_name, a.category)); const label = plainName(a.action_name);
    const seen = `${label} ${group.label}`.toLowerCase(); const text = `${seen} ${a.action_name} ${a.action_name.replaceAll('_', ' ')} ${a.category ?? ''}`.toLowerCase();
    if (!words.every((w) => text.includes(w))) continue;
    const item = { name: a.action_name, label, holdable: a.holdable && !isDangerous(a.action_name) };
    if (labels.get(label) > 1 || words.some((w) => !seen.includes(w))) item.coded = true;
    group.items.push(item);
  }
  return [...groups.values()].filter((g) => g.items.length).map((g) => ({ ...g, items: g.items.sort(byName) }));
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

  const search = el('input', 'ui-field'); search.type = 'search'; search.placeholder = 'Find a command'; search.setAttribute('aria-label', 'Find a command');
  const menu = el('select', 'ui-field controls-menu'); menu.setAttribute('aria-label', 'Group'); // in place of the list of groups in a narrow window
  const groups = el('div', 'controls-groups'); groups.setAttribute('role', 'group'); groups.setAttribute('aria-label', 'Groups');
  const codes = el('input'); codes.type = 'checkbox'; codes.checked = kept(); const asked = el('label', 'controls-codes'); asked.append("Show the game's names", codes);
  const showCodes = () => host.classList.toggle('coded', codes.checked); showCodes(); // by style alone: a redraw would take away a waiting second press
  codes.onchange = () => { showCodes(); try { localStorage.setItem(CODES, codes.checked ? '1' : '0'); } catch { /* then it lasts until the page is closed */ } };
  const side = el('div', 'controls-side'); side.append(search, menu, groups, asked);
  const rows = el('div', 'ui-panel controls-rows');
  const split = el('div', 'controls-split'); split.append(side, rows);
  const none = el('div', 'ui-panel ui-empty'); const noneTitle = el('b'); const noneText = el('span'); const noneGo = el('a', 'ui-button', 'Open Connection'); noneGo.href = '#connection'; const noneWhy = el('a', '', 'Find out what is wrong'); noneWhy.href = '#checkup'; none.append(noneTitle, noneText, noneGo, noneWhy);
  host.append(head, told, split, none);

  function choose(key) { picked = key; draw(); if (split.getBoundingClientRect().top < 0) split.scrollIntoView(); } // else a long list leaves you halfway down the next one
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
    const li = el('li'); const text = el('div', 'ui-grow', item.label); const raw = el('span', `ui-sub controls-code${item.coded ? ' always' : ''}`); item.name.split(/(?<=_)/).forEach((part) => raw.append(part, el('wbr'))); text.append(raw); // breaks after an underscore, not inside a word
    if (isDangerous(item.name)) text.append(el('span', 'ui-state warn controls-risky', 'Asks for a second press'));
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
      b.append(groupIcon(key), el('span', 'ui-grow', label), el('span', 'ui-sub', String(n))); return b;
    }));
    if (focused != null) [...groups.children].find((b) => b.dataset.key === focused)?.focus();
    menu.replaceChildren(...options.map(([key, label, n]) => new Option(`${label} (${n})`, key))); menu.value = picked;

    const shown = all.filter((g) => !picked || g.key === picked);
    if (shown.length) {
      rows.replaceChildren(...shown.map((g) => { const box = el('section'); const ul = el('ul', 'ui-rows'); ul.append(...g.items.map(row)); const top = el('h2', 'ui-day'); top.append(groupIcon(g.key), g.label); box.append(top, ul); return box; }));
      return;
    }
    const empty = el('div', 'ui-empty'); empty.append(el('b', '', 'No matches'), el('span', '', `No command${picked ? ' in this group' : ''} fits "${search.value.trim()}".`), button('Clear the filter', () => { search.value = ''; picked = ''; draw(); search.focus(); }));
    rows.replaceChildren(empty);
  }
  /** The names of the commands only, in the game's own words: nothing about the player. */
  function saveList() {
    const lines = actions.map((a) => [a.category || 'other', a.action_name, a.holdable && !isDangerous(a.action_name) ? 'can be held' : ''].join('\t').trimEnd()).sort();
    const link = el('a'); link.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/plain' })); link.download = 'star-glass-commands.txt'; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }

  return {
    draw(s) { const same = state && s.actions === actions && s.status.state === state.status.state; state = { ...s }; actions = s.actions; if (!same) draw(); }, // a redraw would take away a waiting second press
  };
}

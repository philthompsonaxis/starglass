// Search, with Ctrl+K: every page, screen, view and setting of this window by its name. It only opens things. Game commands are not in it.
import { el, show } from './shared.js';
import { ROUTES } from './routes.js';
import { SCREENS } from './situations.js';
import { openScreen } from './open-screens.js';
import { pageIcon } from './page-icons.js';

/** [words, page, tab, other words that find it] */
const SETTINGS = [
  ['Add a phone, tablet or computer', 'devices', '', 'device web address qr code connect'], ['One look for every screen', 'look', '', 'theme maker manufacturer style colour color'],
  ['Living cockpit effects', 'look', '', 'shake flicker damage'], ['What each screen shows', 'screens', '', 'situations views my views on foot ship mining'], ['Order of the arrows', 'screens', '', 'arrows skip'], ['Open a single view or a whole cockpit', 'screens', '', 'window'],
  ['Customize the logbook', 'logbook', '', 'shard server time universe clock columns show hide'], ['Speak alerts', 'alerts', '', 'voice volume sound'], ['Telemetry passphrase', 'connection', '', 'password connect'], ['Save or put back a backup', 'backup', '', 'restore'], ['Earnings', 'logbook', '', 'money auec income'],
  ['Backgrounds and frames', 'artwork', '', 'picture upload'], ['Order of your screens on the desk', 'screens', '', 'monitor layout desk cockpit builder'],
];
/** The entries that have every word that was typed, those that begin with it first. */
export function found(items, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return items;
  const rank = (i) => (i.name.toLowerCase().startsWith(words[0]) ? 0 : i.name.toLowerCase().includes(words[0]) ? 1 : 2);
  return items.filter((i) => { const all = `${i.name} ${i.sub} ${i.more ?? ''}`.toLowerCase(); return words.every((w) => all.includes(w)); }).sort((a, b) => rank(a) - rank(b));
}

/** button: opens it too. state(): what pages draw from. to(page, tab): opens a page and gives it. */
export function mountJump({ button, state, to, theme }) {
  button.prepend(pageIcon('search')); let box = null;
  const every = () => {
    const s = state(); const own = Object.entries(s.setup?.own ?? {});
    return [
      ...Object.entries(ROUTES).map(([page, name]) => ({ name, sub: 'Page', icon: page, go: () => to(page) })),
      ...SCREENS.map((n) => ({ name: `Open Screen ${n}`, sub: 'Touch screen', icon: 'screens', go: () => openScreen(n, s.info?.app).catch(() => to('screens')) })),
      ...own.map(([id, v]) => ({ name: `Edit ${v.name}`, sub: 'My view', icon: 'views', go: () => to('screens').edit?.(id) })),
      { name: 'Theme of the app', sub: 'Theme', more: 'look colour color maker manufacturer style', icon: 'look', go: theme },
      { name: 'New view', sub: 'Screens', more: 'make create', icon: 'views', go: () => to('screens').fresh?.() },
      ...SETTINGS.map(([name, page, tab, more]) => ({ name, sub: ROUTES[page], more, icon: page, go: () => to(page, tab) })),
    ];
  };
  function open() {
    if (box || document.querySelector('dialog[open]')) return;
    const all = every(); let list = []; let at = 0; const back = document.activeElement;
    box = el('dialog', 'ui-panel jump'); box.setAttribute('aria-label', 'Search');
    const input = el('input'); input.type = 'text'; input.placeholder = 'Search pages, screens and settings'; input.maxLength = 60;
    for (const [k, v] of Object.entries({ role: 'combobox', 'aria-label': 'Search pages, screens and settings', 'aria-expanded': 'true', 'aria-controls': 'jump-list', 'aria-autocomplete': 'list' })) input.setAttribute(k, v);
    const top = el('div', 'jump-top'); top.append(pageIcon('search'), input); const rows = el('ul', 'jump-rows'); rows.id = 'jump-list'; rows.setAttribute('role', 'listbox'); rows.setAttribute('aria-label', 'Found');
    const none = el('p', 'app-text', 'Nothing has that name.'); none.setAttribute('role', 'status');
    const mark = () => { [...rows.children].forEach((li, i) => li.setAttribute('aria-selected', i === at)); const li = rows.children[at]; if (li) { input.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant'); };
    const take = (i) => { if (!i) return; box.returnValue = 'go'; box.close('go'); i.go(); };
    const draw = () => { list = found(all, input.value); at = 0; rows.replaceChildren(...list.map((i, k) => { const li = el('li'); li.id = `jump-${k}`; li.setAttribute('role', 'option'); li.append(pageIcon(i.icon), el('span', 'jump-name', i.name), el('span', 'ui-sub', i.sub)); li.onclick = () => take(i); li.onpointermove = () => { if (at !== k) { at = k; mark(); } }; return li; })); show(none, !list.length); mark(); };
    input.oninput = draw;
    input.onkeydown = (e) => { const by = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (by && list.length) { e.preventDefault(); at = (at + by + list.length) % list.length; mark(); } else if (e.key === 'Enter') { e.preventDefault(); take(list[at]); } };
    box.append(top, rows, none); document.body.append(box); const mine = box;
    box.onclick = (e) => { if (e.target === mine) mine.close(''); };
    box.onclose = () => { mine.remove(); box = null; if (mine.returnValue !== 'go') back?.focus?.(); };
    box.showModal(); draw(); input.focus();
  }
  button.onclick = open;
  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); if (box) box.close(''); else open(); } });
}

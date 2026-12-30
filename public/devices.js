// The first page of a paired device: every screen and view as a link.
import { $, el, set, show } from './shared.js';
import { PAGES } from './pages.js';
import { SECTIONS } from './mfd.js';
import { SCREENS, SITUATIONS } from './situations.js';

const link = (text, href) => { const a = el('a'); a.href = href; a.append(el('span', '', text)); return a; };
const screens = SCREENS.map((n) => link(`Screen ${n}`, `/screen/flight?screen=${n}`));
$('screens').append(...screens.slice(0, 4));
$('more').append(...screens.slice(4));
$('views').append(...Object.entries(SECTIONS).map(([name, v]) => link(v.title, `/screen/flight?only=${name}`)));
$('cockpits').append(...Object.entries(PAGES).map(([name, p]) => link(p.title, `/screen/${name}`)));

// The file for a Windows computer. Only Edge and Chrome can open a window without bars; see src/shortcut.js.
const agent = navigator.userAgent;
show('shortcut', /Windows/.test(agent) && /Chrome\//.test(agent) && !/OPR\//.test(agent));
$('ticks').append(...SCREENS.map((n) => { const l = el('label'); const i = el('input'); i.type = 'checkbox'; i.value = n; i.checked = n <= 4; l.append(i, `${n}`); i.setAttribute('aria-label', `Screen ${n}`); return l; }));
$('pick').onsubmit = (e) => {
  e.preventDefault();
  const picked = [...$('ticks').querySelectorAll('input:checked')].map((i) => i.value);
  set('told', picked.length ? '' : 'Tick at least one screen.');
  if (picked.length) location.href = `/api/shortcut?screens=${picked.join()}`; // a download, so this page stays
};

// The live feed starts with whether this is the demo, and the views the player made. The rest of it is not needed here.
let own = {}; const titleOf = (view) => own[view]?.name ?? SECTIONS[view]?.title;
const feed = new EventSource('/api/stream');
feed.addEventListener('info', (e) => { show('demo', JSON.parse(e.data).demo); });

// What each screen is set to show, to tell them apart. Without an answer the names are enough.
feed.addEventListener('setup', (e) => {
  feed.close(); own = JSON.parse(e.data).own ?? {};
  $('views').prepend(...Object.entries(own).map(([id, v]) => link(v.name, `/screen/flight?only=${id}`)));
  tell();
});
const tell = () => screens.forEach(async (a, i) => {
  try {
    const res = await fetch(`/api/screen-setup?screen=${SCREENS[i]}`);
    if (!res.ok) return;
    const { views } = await res.json();
    a.firstChild.append(el('span', '', titleOf(views.ship) ? `${SITUATIONS.ship}: ${titleOf(views.ship)}` : 'Keeps the view you pick'));
  } catch { /* the link works without it */ }
});

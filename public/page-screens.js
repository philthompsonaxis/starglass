// The Touch screens page: open a screen here, and let phones, tablets and other computers show one.
import { el, set, show, list, svg, post } from './shared.js';
import { qrPath } from './qr.js';
import { PAGES } from './pages.js';
import { SECTIONS } from './mfd.js';
import { SCREENS, SITUATIONS } from './situations.js';
import { namesIn } from './setup.js';
import { askFirst } from './ask.js';
import { recipe, piecesOf } from './board.js';
import { watchNetwork, publicNet } from './network.js';
import { firewallHelp } from './connection-steps.js';
import { mountAuto } from './auto-screens.js';
import { openScreen, openHere, whereOpen } from './open-screens.js';
import { mountLiving } from './living-setup.js';

const BLOCKED = 'The browser blocked the new window. Allow pop-ups for this address, then press it again.';
const day = (ms) => new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });
const button = (text, press, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = press; return b; };
const named = (node, name) => { node.setAttribute('aria-label', name); return node; };

/** What a numbered screen is set to show now, in words: the situation the player is in, or flying when there is none. */
export function showsNow(n, { setup, situation, viewNames }) {
  const s = situation ?? 'ship'; const view = setup?.screens?.[n]?.views[s];
  if (!setup) return '';
  return `${SITUATIONS[s]}: ${view ? namesIn(s, viewNames)[view] : 'keeps the view it has'}`;
}

/** How to let devices through the firewall: the Windows app asks for it itself, a copy run from its folder has a file for it. */
export const helpFor = (info, port, agent = navigator.userAgent) => firewallHelp({ app: info?.app === true, port, windows: /Windows/.test(agent) });

export function mountScreens(host) {
  let net = null; let here = new Set(); let state = null;
  let mine = null; // the screens "Open my screens" opens; null without the Windows app
  let asking = false; // the step before home network access is on
  host.classList.add('ui-page', 'screens');

  // ---- head ----
  const add = button('Add a device', startAdding, 'ui-main');
  const head = el('div', 'ui-head');
  const openMine = button('Open my screens', async () => { fail(); try { await post('/api/my-screens/open'); } catch (err) { fail(err.message); } look(); }); openMine.hidden = true;
  head.append(el('h1', '', 'Touch screens'), openMine, add, el('p', '', 'Open a screen in a window and drag it to a monitor, or show it on a phone or tablet.'));
  const problem = el('p', 'app-note bad'); problem.setAttribute('role', 'alert'); problem.hidden = true;
  const fail = (text = '') => { set(problem, text); show(problem, text); };

  // ---- your screens ----
  const rows = SCREENS.map((n) => {
    const li = el('li'); const sub = el('span', 'ui-sub'); const where = el('span', 'ui-state good');
    const name = el('div', 'ui-grow', `Screen ${n}`); name.append(sub);
    const open = named(button('Open', async () => { fail(); try { await openScreen(n, state?.info?.app); } catch (err) { fail(err.message); } look(); }), `Open Screen ${n}`);
    const tick = el('input'); tick.type = 'checkbox'; tick.onchange = async () => { fail(); try { mine = (await post('/api/my-screens', { screen: n, on: tick.checked })).mine; look(); } catch (err) { fail(err.message); } drawScreens(); };
    const keep = el('label', 'screens-mine'); keep.append(tick, 'My screens'); named(tick, `Screen ${n} is one of my screens`); keep.hidden = true;
    li.append(name, where, keep, open);
    return { n, li, sub, where, keep, tick };
  });
  const first = el('ul', 'ui-rows'); first.append(...rows.slice(0, 4).map((r) => r.li));
  const rest = el('ul', 'ui-rows'); rest.append(...rows.slice(4).map((r) => r.li));
  const more = el('details', 'app-more'); more.append(el('summary', '', 'Screens 5 to 9'), rest);
  const yours = panel('Your screens', 'Each one changes by itself with your situation.'); const setUp = el('a', 'ui-button', 'Set up what they show'); setUp.href = '#situations'; yours.title.after(setUp);
  const placed = el('p', 'app-text', 'Open my screens opens the ticked ones, each on the monitor and at the size it had last. Opening a screen ticks it.'); placed.hidden = true;
  const auto = mountAuto((list) => { mine = list.mine; drawScreens(); }, fail);
  yours.node.append(first, more, placed, auto.node);
  function panel(title, text) {
    const node = el('section', 'ui-panel'); const top = el('header'); const h = el('h2', '', title); h.tabIndex = -1;
    top.append(h); if (text) top.append(el('p', '', text)); node.append(top);
    return { node, head: top, title: h };
  }

  // ---- devices ----
  const devices = panel('Phones, tablets and other computers'); devices.node.id = 'devices';
  const onState = el('span', 'ui-state'); const toggle = button('', () => (net?.on ? turnOff() : startAdding()));
  devices.head.append(onState, toggle);
  const about = el('p', 'app-text');
  const warning = el('p', 'app-note'); warning.setAttribute('role', 'alert');
  // The first device needs the firewall opened, or it finds nothing. So it is said before and beside the code, not only once it fails.
  const before = el('p', 'app-note'); const wall = el('li'); const helpWall = el('p');
  const allow = el('div', 'app-step'); const allowKeys = el('div', 'ui-tools');
  const yes = button('Turn on', turnOn, 'ui-main'); allowKeys.append(yes, button('Cancel', () => { asking = false; draw(); add.focus(); }, 'ui-quiet'));
  allow.append(el('p', '', 'Let devices on your home network use Star Glass? Each one needs a code from this page first. The connection is not encrypted, so turn it on only on a network you trust.'), before, allowKeys);
  const adding = el('div', 'screens-add');
  const code = svg('svg', { role: 'img', 'aria-label': 'QR code to add a device' });
  const steps = el('div'); const ol = el('ol', 'app-steps');
  const url = el('b'); const typed = el('b'); const pick = el('select'); const left = el('p', 'ui-sub');
  const line = (...parts) => { const li = el('li'); li.append(...parts); return li; };
  ol.append(wall, line('Put the device on the same home network as this PC.'), line('Scan the picture with its camera, or open ', url, ' in its browser and type the code ', typed, '.'), line('Pick a screen on the device.'));
  const other = el('label', 'screens-other', 'If it does not open, try another address'); other.append(pick); pick.className = 'ui-field';
  const help = el('details', 'app-more'); help.append(el('summary', '', 'The device cannot connect'), helpWall, el('p', '', 'Check that it uses the same home network: a guest network or a VPN gets in the way.'));
  steps.append(ol, left, other, help, button('Done adding', () => step(() => watch.change('/api/network/add', { stop: true }), 'Adding is finished.').then(() => add.focus())));
  adding.append(code, steps);
  const known = el('ul', 'ui-rows');
  const removeAll = button('Remove every device', () => remove({ id: 'all', name: 'every device' }), 'ui-danger');
  const end = el('div', 'app-end'); end.append(removeAll);
  const told = el('p', 'app-told'); told.setAttribute('role', 'status');
  devices.node.append(about, warning, allow, adding, known, end);

  // ---- the player's own views ----
  const own = panel('My views', 'Views you made. Any screen can show them.'); const views = el('ul', 'ui-rows'); const none = el('p', 'app-text', 'None yet. Start from a ready-made view here, or open the menu on a touch screen and press Make my own view.');
  const base = el('select', 'ui-field'); base.append(new Option('Empty', ''), ...Object.entries(SECTIONS).map(([k, v]) => new Option(v.title, k))); base.value = 'overview';
  const start = el('label', 'screens-other', 'Start from'); start.append(base); const make = button('Make a view', newView, 'ui-main'); const makeRow = el('div', 'ui-tools screens-make'); makeRow.append(start, make); own.node.append(views, none, makeRow);
  /** Opens a view, or brings its window to the front. A window where something is being edited is never loaded again. */
  function openOwn(id, edit) {
    const w = window.open('', `kneeboard-only-${id}`, 'popup,width=1280,height=800'); if (!w) return fail(BLOCKED);
    let busy = false; try { busy = w.document.documentElement.hasAttribute('data-building'); } catch { /* it shows something else now */ }
    if (!busy) w.location = `/screen/flight?only=${id}${edit ? '&edit=1' : ''}`;
    w.focus(); fail(busy ? 'This view is already being edited in its own window.' : '');
  }
  /** The screens and situations that show a view. */
  const usesOf = (id) => { const all = Object.values(state?.setup?.cockpits ?? {}); return all.flatMap((c) => SCREENS.flatMap((n) => Object.entries(c.screens[n]?.views ?? {}).filter(([, v]) => v === id).map(([s]) => `${all.length > 1 ? `${c.name}: ` : ''}Screen ${n}, ${SITUATIONS[s]}`))); };
  async function newView() {
    const names = new Set(Object.values(state?.viewNames ?? {}).map((x) => x.toLowerCase())); const first = base.value ? `My ${SECTIONS[base.value].title}` : 'My view'; let name = first; for (let n = 2; names.has(name.toLowerCase()); n++) name = `${first} ${n}`;
    const tab = window.open('', '_blank', 'popup,width=1280,height=800'); // asked for at once: a browser blocks a window that comes later
    make.disabled = true;
    const ok = await step(async () => { const r = await post('/api/views', { view: { name, shape: 'wide', pieces: base.value ? recipe(base.value) : [] } }); if (tab) { tab.name = `kneeboard-only-${r.id}`; tab.location = `/screen/flight?only=${r.id}&edit=1`; } }, `${name} was made. You can change its name while editing.`);
    make.disabled = false; if (!ok) tab?.close(); else if (!tab) fail(BLOCKED);
  }
  async function dropView(id, name) {
    const uses = usesOf(id);
    if (!await askFirst(`Delete ${name}?`, `${uses.length ? `It is shown on ${uses.join('; ')}. A ready-made view comes in its place. ` : ''}This cannot be undone.`, 'Delete')) return;
    if (await step(() => post('/api/views/delete', { id }), `${name} was deleted.`)) own.title.focus();
  }
  function drawOwn() {
    const all = Object.entries(state?.setup?.own ?? {}).sort(([, a], [, b]) => a.name.localeCompare(b.name)); show(none, !all.length);
    list(views, JSON.stringify([all, state?.setup?.cockpits]), () => all.map(([id, v]) => {
      const li = el('li'); const text = el('div', 'ui-grow'); const uses = usesOf(id).length; text.append(v.name, el('span', 'ui-sub', `${piecesOf(v).length} ${piecesOf(v).length === 1 ? 'piece' : 'pieces'}, ${v.shape}. ${uses ? `Used in ${uses} ${uses === 1 ? 'place' : 'places'}` : 'Not on a screen yet: pick it under Situations'}`));
      li.append(text, named(button('Open', () => openOwn(id)), `Open ${v.name}`), named(button('Edit', () => openOwn(id, true)), `Edit ${v.name}`), named(button('Delete', () => dropView(id, v.name), 'ui-quiet'), `Delete ${v.name}`)); return li;
    }));
  }

  // ---- single views and whole cockpits ----
  const direct = panel('Open one view', 'It starts on the view you pick.');
  const tiles = (entries, address, name) => { const box = el('div', 'screens-tiles'); box.append(...entries.map(([key, v]) => button(v.title, () => fail(window.open(address(key), name(key), 'popup,width=1280,height=800') ? '' : BLOCKED)))); return box; };
  direct.node.append(tiles(Object.entries(SECTIONS), (k) => `/screen/flight?only=${k}`, (k) => `kneeboard-only-${k}`));
  const cockpits = panel('Open a whole cockpit', 'Several displays in one window, for a large screen.');
  cockpits.node.append(tiles(Object.entries(PAGES), (k) => `/screen/${k}`, (k) => `kneeboard-${k}`));

  host.append(head, problem, yours.node, own.node, devices.node, told, direct.node, cockpits.node);

  // ---- changes ----
  const watch = watchNetwork((n) => { net = n; draw(); look(); });
  async function step(change, done = '') {
    fail();
    try { await change(); set(told, done); return true; } catch (err) { set(told, ''); fail(err.message); return false; }
  }
  const showDevices = () => { devices.node.scrollIntoView({ block: 'nearest' }); };
  async function startAdding() {
    if (!net) return fail('Star Glass did not answer. Check that it is still running.');
    if (!net?.on) { asking = true; draw(); showDevices(); return yes.focus({ preventScroll: true }); }
    if (await step(() => watch.change('/api/network/add', {}))) { showDevices(); devices.title.focus({ preventScroll: true }); }
  }
  async function turnOn() {
    yes.disabled = true;
    if (await step(() => watch.change('/api/network', { on: true }), 'Devices can now connect with the code.')) { asking = false; draw(); showDevices(); devices.title.focus({ preventScroll: true }); }
    yes.disabled = false;
  }
  const turnOff = () => step(() => watch.change('/api/network', { on: false }), 'Off. Devices can no longer connect. They keep their place in the list.').then(() => toggle.focus());
  async function remove({ id, name }) {
    const all = id === 'all';
    if (!await askFirst(`Remove ${name}?`, all ? 'Every device stops working at once, and each needs a new code to come back.' : 'It stops working at once and needs a new code to come back.', all ? 'Remove all' : 'Remove')) return;
    if (await step(() => watch.change('/api/network/remove', { id }), all ? 'Every device was removed.' : `${name} was removed.`)) devices.title.focus();
  }

  // ---- drawing ----
  async function look() {
    here = await openHere();
    if (state?.info?.app) try { const res = await fetch('/api/my-screens'); if (res.ok) { const all = await res.json(); mine = all.mine; auto.draw(all); } } catch { /* the sidebar says that Star Glass stopped */ }
    drawScreens();
  }
  function drawScreens() {
    const all = new Set([...here, ...(net?.here ?? [])]);
    show(openMine, mine?.length); show(placed, mine);
    for (const { n, sub, where, keep, tick } of rows) {
      show(keep, mine); tick.checked = Boolean(mine?.includes(n));
      const text = state ? showsNow(n, state) : ''; set(sub, text); show(sub, text);
      const at = whereOpen(n, all, net?.devices); set(where, at); show(where, at);
    }
    const used = SCREENS.slice(4).some((n) => mine?.includes(n) || whereOpen(n, all, net?.devices));
    if (used) more.open = true;
  }
  function draw() {
    drawScreens();
    const n = net;
    show(devices.node, n); if (!n) return;
    const places = [...n.addresses.map((a) => a.address), ...(n.addresses.length && n.pcName ? [n.pcName] : [])];
    const busy = n.on && n.adding && places.length > 0;
    if (n.on) asking = false;
    show(add, !busy && !asking);
    onState.className = `ui-state ${n.on ? 'good' : ''}`; set(onState, n.on ? 'On' : 'Off');
    set(toggle, n.on ? 'Turn off' : 'Turn on'); show(toggle, !asking);
    show(allow, asking); show(adding, busy);
    const how = helpFor(state?.info, n.port); const fresh = how && !n.devices.length;
    set(before, `First device on this PC? Windows Firewall has to let devices in, once. ${how}`); show(before, fresh);
    set(wall, `Only for the first device: let devices through Windows Firewall. ${how}`); show(wall, fresh);
    set(helpWall, `Windows Firewall may be blocking it. ${how}`); show(helpWall, how);
    const pub = publicNet(n);
    const wrong = n.error || (n.on && !places.length ? 'This PC is not on a home network. Connect it to your router first.' : pub ? `Windows treats "${pub.name}" as a public network, so it blocks your devices. If this is your home network, open Windows Settings, Network & internet, ${pub.name} properties, and choose Private network.` : '');
    set(warning, wrong); show(warning, wrong);
    const text = n.on ? (n.devices.length || busy ? '' : 'No devices yet. Press Add a device and scan the picture with a phone or tablet.') : n.devices.length ? 'While this is off, the devices below cannot connect.' : 'Use any phone, tablet or computer on your home network as a touch screen. It is off until you turn it on.';
    set(about, text); show(about, text && !asking);
    drawDevices(n.devices); show(end, n.devices.length > 1);
    if (busy) drawCode(n, places);
  }
  function drawCode(n, places) {
    if ([...pick.options].map((o) => o.value).join() !== places.join()) pick.replaceChildren(...n.addresses.map((a) => new Option(`${a.address} (${a.name})`, a.address)), ...(n.pcName ? [new Option(`${n.pcName} (stays the same)`, n.pcName)] : []));
    show(other, places.length > 1);
    const at = `http://${pick.value}:${n.port}`; const { code: digits, endsAt } = n.adding;
    set(url, at); set(typed, `${digits.slice(0, 4)}-${digits.slice(4)}`);
    const minutes = Math.max(1, Math.ceil((endsAt - Date.now()) / 60000));
    set(left, `The code works for ${minutes} more ${minutes === 1 ? 'minute' : 'minutes'}. Devices you have added stay connected after that.`);
    const link = `${at}/join/${digits}`;
    if (code.dataset.link === link) return;
    const { size, d } = qrPath(link);
    code.dataset.link = link; code.setAttribute('viewBox', `0 0 ${size} ${size}`); code.replaceChildren(svg('path', { d }));
  }
  pick.onchange = () => draw();
  function drawDevices(all) {
    const focused = known.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    list(known, JSON.stringify(all.map((d) => [d, d.live && d.screens])), () => all.map((d) => {
      const li = el('li'); const name = el('div', 'ui-grow', d.name); name.append(el('span', 'ui-sub', `Added ${day(d.added)}`));
      const b = named(button('Remove', () => remove(d), 'ui-quiet'), `Remove ${d.name}`); b.dataset.id = d.id;
      li.append(name, el('span', `ui-state ${d.live ? 'good' : ''}`, d.live ? 'Connected now' : `Last used ${day(d.seen)}`), b);
      return li;
    }));
    show(known, all.length);
    if (focused) [...known.querySelectorAll('button')].find((b) => b.dataset.id === focused)?.focus();
  }

  const living = mountLiving(host.appendChild(el('section')));
  return {
    opened() { watch.follow(host); look(); living.opened(); },
    draw(s) { const before = state; state = { ...s }; if (before?.setup !== s.setup || before?.situation !== s.situation) { drawScreens(); drawOwn(); } if (before?.info !== s.info) look(); },
  };
}

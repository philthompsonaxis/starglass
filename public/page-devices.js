// The page Phones and tablets: let phones, tablets and other computers on the home network show a screen.
import { el, set, show, list, svg, post } from './shared.js';
import { qrPath } from './qr.js';
import { SITUATIONS } from './situations.js';
import { namesIn } from './setup.js';
import { askFirst } from './ask.js';
import { watchNetwork, publicNet } from './network.js';
import { firewallHelp } from './connection-steps.js';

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

/** The web addresses a device can open, the plainest first: by number, then by the name of the PC, which stays the same. None while devices are not let in. */
export const addressesOf = (net) => (net?.on && !net.error && net.addresses.length ? [net.addresses[0].address, net.pcName].filter(Boolean).map((at) => `http://${at}:${net.port}`) : []);

export function mountDevices(host) {
  let net = null; let state = null;
  let asking = false; // the step before home network access is on
  host.classList.add('ui-page', 'screens', 'devices');

  // ---- head ----
  const add = button('Add a device', startAdding, 'ui-main');
  const head = el('div', 'ui-head');
  head.append(el('h1', '', 'Phones and tablets'), add, el('p', '', 'Show a screen on a phone, a tablet or another computer in your home.'));
  const problem = el('p', 'app-note bad'); problem.setAttribute('role', 'alert'); problem.hidden = true;
  const fail = (text = '') => { set(problem, text); show(problem, text); };

  function panel(title, text) {
    const node = el('section', 'ui-panel'); const top = el('header'); const h = el('h2', '', title); h.tabIndex = -1;
    top.append(h); if (text) top.append(el('p', '', text)); node.append(top);
    return { node, head: top, title: h };
  }

  // ---- devices ----
  const devices = panel('Let devices connect'); devices.node.id = 'devices';
  const onState = el('span', 'ui-state'); const toggle = button('', () => (net?.on ? turnOff() : startAdding()));
  const web = el('div', 'screens-web'); const webAt = el('b'); const webToo = el('span', 'ui-sub'); const copied = el('span', 'ui-sub'); copied.setAttribute('role', 'status');
  const copy = named(button('Copy', async () => {
    try { await navigator.clipboard.writeText(webAt.textContent); set(copied, 'Copied'); } catch { getSelection().selectAllChildren(webAt); set(copied, 'Press Ctrl+C to copy it'); }
    setTimeout(() => set(copied, ''), 4000);
  }), 'Copy the web address');
  web.append(el('span', '', 'On the device, open'), webAt, copy, copied, webToo);
  devices.head.append(onState, toggle, web);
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

  host.append(head, problem, devices.node, told);

  // ---- changes ----
  const watch = watchNetwork((n) => { net = n; draw(); });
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
  function draw() {
    const n = net;
    show(devices.node, n); if (!n) return;
    const places = [...n.addresses.map((a) => a.address), ...(n.addresses.length && n.pcName ? [n.pcName] : [])];
    const busy = n.on && n.adding && places.length > 0;
    if (n.on) asking = false;
    show(add, !busy && !asking);
    onState.className = `ui-state ${n.on ? 'good' : ''}`; set(onState, n.on ? 'On' : 'Off');
    const [at, too] = addressesOf(n); show(web, at); set(webAt, at ?? ''); set(webToo, too ? `Or ${too}, which stays the same when the number changes.` : '');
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

  return { opened() { watch.follow(host); }, draw(s) { const before = state; state = { ...s }; if (before?.info !== s.info) draw(); } };
}

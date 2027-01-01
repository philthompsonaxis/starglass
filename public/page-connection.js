// The Connection page: a checklist of which only the next step is open. What is done is decided in connection-steps.js.
import { el, set, show, post } from './shared.js';
import { askFirst } from './ask.js';
import { watchNetwork } from './network.js';
import { mountCheckup } from './checkup-panel.js';
import { CHECKUP } from './routes.js';
import { stepsOf, devicesLine } from './connection-steps.js';

const button = (text, press, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = press; return b; };
const rich = (html) => { const li = el('li'); li.innerHTML = html; return li; }; // fixed words only

export function mountConnection(host) {
  let state = null; let net = null; let step = null; let info = null;
  let changing = false; // the first step was opened by hand
  host.classList.add('ui-page', 'connection');
  const count = el('span', 'ui-state');
  const checkup = mountCheckup(); const wrong = button("Something's wrong", () => checkup.run());
  const head = el('div', 'ui-head'); head.append(el('h1', '', 'Connection'), count, wrong, el('p', '', 'Star Glass reads the telemetry Star Citizen offers on this PC.'));

  // ---- the first step: the only one with something to fill in ----
  const how = el('ol', 'app-steps');
  how.append(
    rich('In Star Citizen, open <b>Options</b>, then <b>Comms, FOIP, VR &amp; Head Tracking</b>, and scroll to the end.'),
    rich('Set <b>Game Telemetry</b> to Yes, and <b>Game Telemetry Actions</b> to Yes so that buttons work. For performance figures, also set <b>Game Telemetry Debug Info</b> to Yes.'),
    rich('Leave <b>Local Services Access</b> on Local Only.'),
    rich('Click <b>Game Telemetry Passphrase</b> to copy it, then paste it here.'),
  );
  const field = (label, input, cls = '') => { const l = el('label', cls, label); l.append(input); return l; };
  const pass = el('input', 'ui-field'); Object.assign(pass, { type: 'password', autocomplete: 'off', spellcheck: false, maxLength: 200 });
  pass.id = 'connection-pass';
  const reveal = button('Reveal', () => hidden(pass.type === 'text')); reveal.setAttribute('aria-controls', pass.id);
  /** Shows or hides what is typed. The saved passphrase is never sent to this page, so it cannot be shown. */
  function hidden(yes) { pass.type = yes ? 'password' : 'text'; set(reveal, yes ? 'Reveal' : 'Hide'); reveal.setAttribute('aria-label', `${yes ? 'Reveal' : 'Hide'} the passphrase`); }
  hidden(true);
  const port = el('input', 'ui-field'); Object.assign(port, { type: 'number', min: 1024, max: 65535, value: 2942 });
  const remember = el('input'); Object.assign(remember, { type: 'checkbox', checked: true });
  const keep = el('label', 'connection-keep'); const keepText = el('span', '', 'Remember it on this PC'); keepText.append(el('span', 'ui-sub', 'Saved as plain text in your Windows user folder.')); keep.append(remember, keepText);
  const form = el('form', 'connection-form'); const keys = el('div', 'ui-tools');
  const go = el('button', 'ui-main', 'Connect'); const stop = button('Disconnect', async () => { await attempt(() => post('/api/disconnect'), 'Disconnected.'); pass.focus(); });
  const forget = button('Forget the saved passphrase', async () => {
    if (!await askFirst('Forget the saved passphrase?', 'Star Glass then asks for it the next time it starts. You can copy it again from the game options.', 'Forget it')) return;
    await attempt(async () => took(await post('/api/forget')), 'The saved passphrase was deleted.');
    if (forget.hidden) pass.focus(); // the button is gone
  }, 'ui-danger');
  keys.append(go, stop, forget);
  const message = el('p', 'app-told'); message.setAttribute('role', 'status');
  const fields = el('div', 'connection-fields'); const passLabel = el('label', '', 'Telemetry passphrase'); passLabel.htmlFor = pass.id;
  const passRow = el('div', 'connection-pass'); passRow.append(pass, reveal); const passField = el('div'); passField.append(passLabel, passRow);
  fields.append(passField, field('Port', port));
  form.append(fields, keep, keys, message, el('p', 'ui-sub', 'This is not your RSI account password. Never enter that here.'));
  const entry = el('div', 'connection-entry'); entry.append(how, form);
  async function attempt(run, done) { try { await run(); set(message, done); } catch (err) { set(message, err.message); } }
  form.onsubmit = async (e) => {
    e.preventDefault();
    go.disabled = true; set(message, 'Connecting...');
    try {
      took(await post('/api/connect', { passphrase: pass.value, port: Number(port.value), remember: remember.checked }));
      pass.value = ''; hidden(true); changing = false; set(message, ''); // what the game made of it comes with the next status
      draw();
    } catch (err) { set(message, err.message); pass.focus(); }
    go.disabled = false;
  };
  function took(i) { show(forget, i.remembered); pass.placeholder = i.remembered ? 'Using the saved one' : ''; if (document.activeElement !== port) port.value = i.gamePort; }

  // ---- the steps ----
  const change = button('Change', () => { changing = !changing; draw(); if (changing) pass.focus(); });
  const again = button('Check again', async () => { again.disabled = true; try { await post('/api/actions/refresh'); } catch { /* the step stays open */ } again.disabled = false; });
  const items = {};
  const ol = el('ol', 'ui-panel connection-steps');
  for (const id of ['key', 'game', 'buttons', 'play']) {
    const li = el('li'); const mark = el('i', 'connection-mark'); mark.setAttribute('aria-hidden', 'true'); const name = el('h2'); const word = el('span', 'connection-word'); const text = el('p');
    const top = el('div', 'connection-top'); top.append(mark, name, word); li.append(top, text);
    items[id] = { li, mark, name, word, text };
  }
  items.key.li.firstChild.append(change); items.key.li.append(entry); items.buttons.li.append(again);
  ol.append(...Object.values(items).map((x) => x.li));

  // The demo connects itself to a made-up game, so a finished checklist would say something that is not true.
  const demo = el('p', 'app-text ui-panel', 'The demo is running, so Star Glass is not connected to your game. To connect it, stop Star Glass and start it again without the demo. This page then shows the steps.');

  // ---- optional ----
  const extra = el('section', 'ui-panel'); const line = el('ul', 'ui-rows'); const li = el('li'); const devices = el('span', 'ui-state'); const link = el('a', 'ui-button', 'Open Phones and tablets'); link.href = '#devices';
  const what = el('div', 'ui-grow', 'Phones and tablets'); what.append(el('span', 'ui-sub', 'Optional: use one as a touch screen.')); li.append(what, devices, link); line.append(li); extra.append(line);
  const told = el('p', 'app-told'); told.setAttribute('role', 'status');
  host.append(head, checkup.node, demo, ol, extra, told, el('p', 'ui-sub', 'Star Glass is unofficial and independent. It is neither endorsed nor supported by Roberts Space Industries or Cloud Imperium Games.'));

  /** Another page or the tray icon asked for the check-up. The address goes back, so that a reload does not check again. */
  function asked() { if (location.hash !== CHECKUP) return; history.replaceState(null, '', '#connection'); checkup.run(); }
  addEventListener('hashchange', () => { if (!host.hidden) asked(); });
  const watch = watchNetwork((n) => { net = n; draw(); });
  function draw() {
    if (!state) return;
    show(demo, state.info.demo); show(ol, !state.info.demo); show(count, !state.info.demo);
    const { steps, done, next } = stepsOf(state);
    count.className = `ui-state ${next ? '' : 'good'}`; set(count, next ? `${done} of ${steps.length} done` : `All ${steps.length} done`);
    steps.forEach((s, i) => {
      const x = items[s.id]; const cls = `${s.state}${s.bad ? ' bad' : ''}`; if (x.li.className !== cls) x.li.className = cls;
      set(x.mark, s.state === 'done' ? '✓' : s.bad ? '!' : i + 1); set(x.name, s.name); set(x.word, s.state === 'done' ? 'Done' : s.bad ? 'Needs attention' : s.state === 'next' ? 'Next' : '');
      set(x.text, s.text); show(x.text, s.state === 'next' || (s.id === 'key' && changing));
    });
    const [first, , third] = steps;
    const inside = entry.contains(document.activeElement); const onChange = document.activeElement === change;
    show(change, first.state === 'done'); set(change, changing ? 'Close' : 'Change'); change.setAttribute('aria-expanded', changing);
    show(entry, first.state === 'next' || changing); show(stop, first.state === 'done'); show(again, third.state === 'next');
    if (inside && entry.hidden) change.focus(); else if (onChange && change.hidden) pass.focus(); // never leave the keyboard nowhere
    if (step && step !== next && !changing && !state.info.demo) set(told, next ? `Next: ${steps.find((s) => s.id === next).name}.` : 'Everything is connected.');
    step = next;
    const [mark, words] = devicesLine(net); devices.className = `ui-state ${mark}`; set(devices, words);
  }
  return {
    opened() { changing = false; hidden(true); watch.follow(host); draw(); asked(); },
    draw(s) { const old = state; state = { ...s }; if (s.info !== info && s.info.gamePort) { info = s.info; took(info); draw(); } if (!old || old.status !== s.status || old.quiet !== s.quiet || old.actions !== s.actions || old.reading?.playing !== s.reading?.playing) draw(); },
  };
}

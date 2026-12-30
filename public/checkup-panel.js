// "Something's wrong" on the Connection page: what is right, what is wrong and what to do, and a report to send to
// whoever helps. The server looks and decides (src/checkup.js); this shows it. It never presses anything in the game.
import { el, set, show, post, request } from './shared.js';

const button = (text, press, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = press; return b; };
const WORD = { bad: 'Wrong', warn: 'Maybe', note: 'Good to know' }; const MARK = { bad: 'bad', warn: 'warn', note: '' };

/** What the screens need of a browser. Edge and Chrome have it all since 2023. */
export const tooOld = (page = globalThis) => !(page.CSS?.supports?.('selector(:has(a))') && page.CSS.supports('container-type:size') && page.CSS.supports('color:color-mix(in srgb,red,blue)') && page.Element?.prototype.checkVisibility && page.navigator?.locks && page.SharedWorker);

/** The line above the results: how many things are wrong. */
export function summary(checks) {
  const n = (s) => checks.filter((c) => c.state === s).length; const bad = n('bad'); const warn = n('warn');
  if (bad) return bad === 1 ? '1 thing is wrong.' : `${bad} things are wrong. Start with the first.`;
  return warn ? `Nothing is surely wrong, but look at ${warn === 1 ? 'this' : 'these'} first.` : 'Nothing wrong was found.';
}

export function mountCheckup() {
  const node = el('section', 'ui-panel checkup'); node.hidden = true;
  const head = el('header'); const title = el('h2', '', 'What is wrong?'); title.tabIndex = -1;
  const again = button('Check again', () => run()); const close = button('Close', () => { show(node, false); }, 'ui-quiet');
  const told = el('p'); told.setAttribute('role', 'status'); head.append(title, again, close, told);
  const found = el('ul', 'checkup-list');
  const right = el('details', 'app-more'); const rightName = el('summary'); const rightList = el('ul', 'checkup-list'); right.append(rightName, rightList);

  // ---- the report ----
  const help = el('div', 'checkup-report'); const make = button('Make a report', report); const words = el('p', '', 'Still stuck? Make a report for whoever helps you. You read it first, and Star Glass sends it nowhere.');
  const text = el('textarea', 'ui-field'); Object.assign(text, { readOnly: true, rows: 16, spellcheck: false }); text.setAttribute('aria-label', 'The report');
  const keys = el('div', 'ui-tools'); const done = el('p', 'app-told'); done.setAttribute('role', 'status');
  let name = 'star-glass-report.txt';
  keys.append(button('Copy', copy), button('Save as a file', save)); help.append(words, make, text, keys, done);
  const more = el('div', 'checkup-report'); const kept = el('p'); const get = el('a', 'ui-button', 'Save the support log'); get.href = '/api/log'; get.download = 'star-glass-log.txt'; more.append(kept, get);
  const shown = (on) => { show(text, on); show(keys, on); set(make, on ? 'Make it again' : 'Make a report'); };
  node.append(head, found, right, help, more); show(more, false);

  async function run() {
    show(node, true); again.disabled = true; set(told, 'Checking. This takes a few seconds.'); set(done, ''); shown(false);
    title.focus({ preventScroll: true }); node.scrollIntoView({ block: 'nearest' });
    try {
      const res = await request('/api/checkup'); const data = await res.json(); if (!res.ok) throw new Error(data.error);
      show(more, Boolean(data.logs)); set(kept, `Star Glass also keeps a plain text log of the last 14 days: starts, connections, presses and errors, without names, places or your passphrase. It is in ${data.logs}.`);
      const checks = [...(tooOld() ? [{ state: 'bad', title: 'This browser is too old', text: 'Parts of the screens can stay empty in it.', steps: ['Update the browser, or open this page in a new version of Edge or Chrome.'] }] : []), ...data.checks];
      const good = checks.filter((c) => c.state === 'good');
      found.replaceChildren(...checks.filter((c) => c.state !== 'good').map(row)); show(found, checks.length > good.length);
      rightList.replaceChildren(...good.map(row)); set(rightName, `${good.length} ${good.length === 1 ? 'thing is' : 'things are'} right`); show(right, good.length); right.open = checks.length === good.length;
      set(told, `${summary(checks)} Checked at ${new Date(data.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`);
    } catch (err) {
      found.replaceChildren(row({ state: 'bad', title: 'Star Glass does not answer', text: err.message, steps: ['Look for the Star Glass icon beside the Windows clock; it may be behind the small arrow.', 'If it is not there, start Star Glass again.'] })); show(found, true); show(right, false); set(told, '');
    }
    again.disabled = false;
  }
  function row({ state, title: what, text: why, steps = [] }) {
    const li = el('li'); const top = el('div', 'checkup-top'); top.append(el('h3', '', what), ...(WORD[state] ? [el('span', `ui-state ${MARK[state]}`, WORD[state])] : []));
    li.append(top, ...(why ? [el('p', '', why)] : []));
    if (steps.length) { const ol = el(steps.length > 1 ? 'ol' : 'ul', 'app-steps'); if (steps.length === 1) ol.classList.add('checkup-one'); ol.append(...steps.map((s) => el('li', '', s))); li.append(ol); }
    return li;
  }
  async function report() {
    make.disabled = true; set(done, 'Making the report...');
    try { const r = await post('/api/checkup/report', { oldBrowser: tooOld(), display: { width: Math.round(screen.width * devicePixelRatio), height: Math.round(screen.height * devicePixelRatio), scale: devicePixelRatio } }); name = r.name; text.value = r.text; shown(true); set(done, 'Read it first. Then copy it or save it.'); text.scrollTop = 0; } catch (err) { set(done, err.message); }
    make.disabled = false;
  }
  async function copy() {
    try { await navigator.clipboard.writeText(text.value); set(done, 'Copied. Paste it in a message to whoever helps you.'); } catch { text.focus(); text.select(); set(done, 'It is selected. Press Ctrl+C to copy it.'); }
  }
  /** What is saved is what was read, not a new report. */
  function save() {
    const a = el('a'); a.href = URL.createObjectURL(new Blob([text.value], { type: 'text/plain' })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000); set(done, `Saved as ${name} where your browser puts downloads.`);
  }
  return { node, run };
}

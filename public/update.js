// "Check for updates" of the Windows app: one question to GitHub, only when pressed. When the player agrees, the app
// downloads and installs the new version (desktop/updater.js), and this window shows how far it is.
import { el, post, request, set, show } from './shared.js';
import { askFirst } from './ask.js';
import { sizeText } from './backup-page.js';

const ASK_MS = 500;
const BACK_MS = 4 * 60_000; // installing takes under a minute on most PCs
const KEY = 'star-glass-update';
/** The version that an update from before this page was loaded went to. Read once: later there may be one on its way. */
let expected = globalThis.sessionStorage?.getItem(KEY) ?? null; globalThis.sessionStorage?.removeItem(KEY);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (title, text) => askFirst(title, text, null, { no: 'Close' });

export const stepText = (s) => ({
  backup: 'Making a backup first.',
  download: s.got < s.size ? `Downloading: ${sizeText(s.got)} of ${sizeText(s.size)}.` : 'Checking the file.',
  install: 'Installing. Star Glass closes now and comes back by itself, usually within a minute. Your screens are empty until then.',
}[s.step] ?? '');
export const agreeText = (a) => `${a.detail}\n\n${a.playing ? 'The game is running. Your screens and buttons will not work during the update, so wait for a safe moment.\n\n' : ''}Update now makes a backup, downloads ${sizeText(a.install.size)} from GitHub, installs it and opens Star Glass again.`;

/** Shows the steps. Resolves with what went wrong, '' after Cancel, or never: the page loads again with the new version. */
function follow(version) {
  const box = el('dialog', 'ui-panel ui-ask'); const title = el('h2', '', `Updating to ${version}`); title.id = 'update-title'; box.setAttribute('aria-labelledby', title.id);
  const text = el('p', '', 'Making a backup first.'); text.setAttribute('role', 'status'); const bar = el('progress', 'ui-progress'); bar.setAttribute('aria-label', 'Downloaded');
  const no = el('button', '', 'Cancel'); no.type = 'button'; const keys = el('div', 'ui-tools'); keys.append(no); box.append(title, text, bar, keys);
  no.onclick = () => { no.disabled = true; post('/api/updates/cancel').catch(() => {}); };
  box.oncancel = (e) => e.preventDefault(); // Escape must not hide it while it goes on
  document.body.append(box); box.showModal();
  return (async () => {
    let gone = 0; let file = '';
    for (;;) {
      await wait(ASK_MS);
      let s; try { s = await (await request('/api/updates')).json(); } catch { s = null; }
      if (s?.current === version) { location.reload(); return new Promise(() => {}); }
      if (s && !s.step && gone) s.problem = `Star Glass came back as version ${s.current}. Nothing of yours is lost. Try again, or run this file: ${file}`;
      if (s && !s.step) { box.close(); box.remove(); return s.problem; }
      if (s) { file = s.file || file; set(text, stepText(s)); bar.max = s.size || 1; if (s.step === 'download') bar.value = s.got; else bar.removeAttribute('value'); show(no, s.step !== 'install'); }
      else { gone ||= Date.now(); if (Date.now() - gone > BACK_MS) { box.close(); box.remove(); return `Star Glass did not come back. Start it yourself. If it is not there any more, run this file: ${file}`; } }
    }
  })();
}

/** After the page has loaded again: says whether it worked. version: of the Star Glass that runs now. */
export function tellUpdated(version) {
  const to = expected; if (!to || !version) return;
  expected = null;
  if (to === version) say('Star Glass is up to date.', `You now have version ${version}. Screens that were open on other devices load it by themselves.`);
  else say('The update did not finish.', `You still have version ${version}. Nothing of yours is lost. Try again, or download the installer from the releases page.`);
}

export async function checkForUpdate() {
  let a;
  try { a = await post('/api/updates'); } catch (err) { a = { title: 'The update check did not work.', detail: err.message }; }
  const page = /^https:\/\/github\.com\//.test(a.page ?? '') ? a.page : null;
  if (!a.install) { if (await askFirst(a.title, a.detail, page && 'Open releases page', { no: 'Close', risky: false })) window.open(page, '_blank', 'noopener'); return; }
  if (!await askFirst(a.title, agreeText(a), 'Update now', { no: 'Not now', risky: false })) return;
  const { version } = a.install;
  try { await post('/api/updates/install', { version }); } catch (err) { await say('The update did not start.', err.message); return; }
  sessionStorage.setItem(KEY, version);
  const problem = await follow(version);
  sessionStorage.removeItem(KEY);
  if (problem) await say('The update did not work.', problem);
}

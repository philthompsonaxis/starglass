// The "Backup" page: saves one file with everything of the player, keeps one of each day, and puts one back. The work is
// done in src/backup.js; a backup is only put back at the next start of Star Glass.
import { el, list, post, request, set, show } from './shared.js';
import { askFirst } from './ask.js';
import { send } from './uploads.js';

const ASK_MS = 2000; // while something is going on
const REST_MS = 20_000; // else
const SLOW_MS = 60_000; // a restart takes seconds
const button = (text, press, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = press; return b; };
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const when = (t) => (t ? new Date(t).toLocaleString([], { dateStyle: 'long', timeStyle: 'short' }) : 'an unknown date');
export const sizeText = (bytes) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`);
/** What a backup holds, as [name, number]. */
export const holds = (c) => [['Sessions', c.sessions], ['Cockpits', c.cockpits], ['Your views', c.views], ['Checklists', c.checklists], ['Pictures', c.pictures], ['Voice clips', c.clips]];

/** The state of the automatic backup in words: [mark, text]. */
export function autoText({ on, making, problem, last }) {
  if (!on) return ['', last ? `Off. The last one was made on ${when(last.at)}.` : 'Off.'];
  if (making) return ['', 'Making one now.'];
  const parts = last?.left ?? [];
  if (!problem && parts.length) return ['bad', `Made on ${when(last.at)}, but without ${parts.join(', ')}: ${parts.length === 1 ? 'that file is' : 'those files are'} damaged. The last complete backup is kept.`];
  if (problem) return ['bad', `The last try did not work. ${problem} ${last ? `The last good one is of ${when(last.at)}.` : 'There is none yet.'} Star Glass tries again by itself.`];
  if (!last) return ['', 'None yet. The first one is made soon after there is something to save.'];
  return last.there ? ['good', `Last made on ${when(last.at)}.`] : ['warn', `The last one, of ${when(last.at)}, is not in the folder any more.`];
}

const drive = (dir) => dir.slice(0, 3).toLowerCase();
/** Whether the folder is any help when a drive breaks. The same letter is the same drive. */
export function placeText({ own, folder }, dataFolder, canChoose) {
  if (own) return `${drive(folder) === drive(dataFolder) ? 'This folder is on the same drive as Star Glass. Unless it is also copied to the cloud, it does not help when that drive breaks. ' : ''}Ones made before in another folder stay there.`;
  return `This folder is on the same drive as Star Glass, so it does not help when that drive breaks. ${canChoose ? 'Choose a folder on another drive or in the cloud, or save a file there yourself.' : 'Save a file on another drive now and then.'}`;
}

export function mountBackup(host) {
  let s = null; let busy = false; let timer = null; let restarting = 0; let run = null; let open = false;
  host.classList.add('ui-page', 'bu-page');
  const panel = (title, about) => { const p = el('section', 'ui-panel'); const h = el('header'); h.append(el('h2', '', title)); if (about) h.append(el('p', '', about)); const body = el('div', 'ui-body'); p.append(h, body); return { p, body }; };
  const path = (text) => el('span', 'bu-path', text);

  const save = button('Save a backup', () => work('Making the backup.', async () => {
    const r = await post('/api/backup/make'); const a = el('a'); a.href = `/api/backup/file?id=${r.id}`; a.download = r.name; a.click();
    return `${r.name} (${sizeText(r.size)}) is in your browser's downloads. Copy it to another drive to be safe.${r.left.length ? ' Some settings could not be read and are not in it.' : ''}`;
  }), 'ui-main');
  const head = el('div', 'ui-head'); head.append(el('h1', '', 'Backup'), save, el('p', '', 'One file with everything you made in Star Glass, to keep or to move to another PC.'));
  const live = el('p', 'ui-state bu-state'); live.setAttribute('role', 'status'); live.hidden = true;
  const demo = el('p', 'bu-dim', 'This is the demo, which keeps nothing, so there is nothing to back up or to put back.');

  const note = el('section', 'ui-panel bu-note'); note.setAttribute('aria-label', 'The backup that was put back');

  const what = panel('What is in it'); const dl = el('dl', 'bu-in');
  for (const [k, v] of [['In the file', 'Your logbook with what was deleted lately, cockpits, views, Situations, checklists, alerts, the living cockpit, your pictures and voice clips, and where your screens were.'],
    ['Not in it', 'The telemetry passphrase and your paired devices, as they belong to this PC. Also not: spoken lines, which are made again, support logs, and what a browser remembers, such as the look you picked for a screen.'],
    ['Good to know', 'The file is not locked. Whoever has it can read your logbook.']]) dl.append(el('dt', '', k), el('dd', '', v));
  what.body.append(dl);

  const day = panel('Automatic backup'); const box = el('input'); box.type = 'checkbox'; const on = el('label', 'bu-on'); on.append(box, ' Make one each day, when something changed');
  box.onchange = () => work('', async () => { await take(await post('/api/backup/auto', { on: box.checked })); return ''; });
  const state = el('p', 'ui-state bu-state'); const where = el('p'); const keys = el('div', 'ui-tools');
  const other = button('Choose another folder', () => work('A window to choose the folder is open. It may be behind this one.', async () => { await take(await post('/api/backup/folder')); return ''; }));
  const usual = button('Use the usual folder', () => work('', async () => { await take(await post('/api/backup/folder', { usual: true })); return ''; }), 'ui-quiet'); keys.append(other, usual);
  const warn = el('p', 'bu-dim'); day.body.append(on, state, where, keys, warn);

  const back = panel('Put a backup back', 'First you see what is in it. Nothing changes until you agree.'); const file = el('input'); file.type = 'file'; file.accept = '.zip,application/zip'; file.hidden = true;
  const pick = button('Choose a file', () => file.click()); const rows = el('ul', 'ui-rows'); back.body.append(pick, file); back.p.append(rows);
  file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) work('Checking the backup.', async () => { await look(await send('/api/backup/open', {}, f)); return ''; }, `${f.name} was not opened, and nothing was changed.`); };

  const found = panel(''); const foundTitle = found.p.querySelector('h2'); foundTitle.tabIndex = -1;
  host.append(head, live, note, demo, found.p, day.p, back.p, what.p);

  // ---- doing things ----
  function tell(text, mark = '') { live.className = `ui-state bu-state ${mark}`; set(live, text); show(live, text); }
  /** One thing at a time. text: said meanwhile. run() gives what to say afterwards. */
  async function work(text, act, before = '') {
    if (busy) return; busy = true; states(); tell(text);
    try { const done = await act(); tell(done, done ? 'good' : ''); } catch (err) { tell(`${before} ${err.message}`.trim(), 'bad'); } finally { busy = false; draw(); next(); }
  }
  const take = async (answer) => { s = answer; draw(); };
  const look = async (waiting) => { s = { ...s, waiting }; draw(); foundTitle.focus(); found.p.scrollIntoView({ block: 'nearest' }); };

  async function refresh() {
    let now; try { now = await (await request('/api/backup')).json(); } catch { now = null; }
    if (!now) { if (restarting && Date.now() - restarting > SLOW_MS) tell('Star Glass did not come back. Start it from the Start menu, then reload this page.', 'bad'); return next(); }
    run ??= now.run;
    if (run !== now.run) { if (restarting || s?.waiting?.ready) return location.reload(); run = now.run; } // it was started again, so every page is out of date
    if (!busy) { s = now; draw(); }
    next();
  }
  function next() { clearTimeout(timer); const soon = restarting || s?.waiting?.ready || s?.auto?.making; if (open && !s?.demo) timer = setTimeout(() => (document.hidden && !soon ? next() : host.hidden && !soon ? next() : refresh()), soon ? ASK_MS : REST_MS); }

  // ---- drawing ----
  function states() { for (const b of host.querySelectorAll('button')) b.disabled = busy || Boolean(restarting) || Boolean(s?.demo); box.disabled = busy; }
  function draw() {
    if (!s) return;
    show(demo, s.demo); for (const n of [day.p, back.p]) show(n, !s.demo); show(found.p, s.waiting); show(note, s.result);
    if (s.demo) return states();
    const { auto, waiting, result, folder } = s;
    box.checked = auto.on; const [mark, text] = autoText(auto); state.className = `ui-state bu-state ${mark}`; set(state, text);
    list(where, auto.folder, () => ['Folder: ', path(auto.folder)]);
    show(keys, s.can.choose || auto.own); show(other, s.can.choose); show(usual, auto.own);
    set(warn, `The newest 5 are kept. ${placeText(auto, folder, s.can.choose)}`);
    show(back.p, !waiting); show(rows, s.list.length);
    list(rows, JSON.stringify([s.list, auto.folder]), () => s.list.map((f) => {
      const li = el('li'); const words = el('span', 'ui-grow', when(f.at)); words.append(el('small', 'ui-sub', `Automatic, ${sizeText(f.size)}`)); const b = button('Look inside', () => work('Checking the backup.', async () => { await look(await post('/api/backup/look', { name: f.name })); return ''; }, 'This backup was not opened, and nothing was changed.'));
      b.setAttribute('aria-label', `Look inside the backup of ${when(f.at)}`); li.append(words, b); return li;
    }));
    if (result) list(note, JSON.stringify(result), () => {
      const body = el('div', 'ui-body'); const ok = button('OK', () => work('', async () => { await take(await post('/api/backup/seen')); return ''; }));
      if (result.ok) {
        const p = el('p', 'bu-dim'); if (result.before) p.append('What was here before is kept in ', path(`${folder}\\${result.before}`), '. Delete that folder yourself when you are sure you do not need it.'); else p.append('There was nothing here before.');
        body.append(el('p', 'ui-state good bu-state', `The backup of ${when(result.made)} was put back.`), p, ok);
      } else body.append(el('p', 'ui-state bad bu-state', `The backup of ${when(result.made)} was not put back.`), el('p', 'bu-dim', `${result.why} Your data is as it was.`), ok);
      return [body];
    });
    if (waiting) list(found.body, JSON.stringify([waiting, s.can.restart]), () => drawFound(waiting));
    states();
  }
  function drawFound(w) {
    set(foundTitle, w.ready ? 'Ready to put back' : 'This is in the backup');
    const totals = el('dl', 'ui-totals'); const cell = (k, v, cls = '') => { const d = el('div', cls); d.append(el('dt', '', k), el('dd', '', String(v))); return d; };
    totals.append(cell('Made', w.made ? new Date(w.made).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Not known', 'bu-made'), ...holds(w.counts).map(([k, v]) => cell(k, v)));
    const cancel = button(w.ready ? 'Do not put it back' : 'Cancel', () => work('', async () => { await take(await post('/api/backup/cancel')); return 'Nothing was changed.'; }), 'ui-quiet'); const tools = el('div', 'ui-tools');
    if (w.ready) {
      const go = s.can.restart ? button('Restart Star Glass', restart, 'ui-main') : null; tools.append(...(go ? [go] : []), cancel);
      return [totals, el('p', '', go ? 'It is put back when Star Glass restarts. That takes a few seconds, and your screens stop meanwhile.' : 'It is put back at the next start. Close the black window of Star Glass, then start it again. This page follows by itself.'), tools];
    }
    const steps = el('ul', 'bu-steps'); for (const t of ['Your logbook, settings, cockpits, views, checklists, alerts, pictures and voice clips are replaced by those in the backup.', 'What you have now is not deleted. It is moved to a folder of its own beside your data.', 'The passphrase, the game port and your paired devices stay as they are on this PC.', 'It happens when Star Glass starts again.']) steps.append(el('li', '', t));
    tools.append(button('Put this backup back', () => agree(w), 'ui-main'), cancel);
    return [totals, steps, tools];
  }
  async function agree(w) {
    if (busy || !await askFirst('Replace what you have now?', `Star Glass goes back to ${when(w.made)}, with ${plural(w.counts.sessions, 'session')} in the logbook. What you have now, and what is added until the restart, moves to a folder called before-restore with the date.`, 'Replace it')) return;
    await work('', async () => { await take(await post('/api/backup/restore', { id: w.id })); return ''; }); foundTitle.focus();
  }
  async function restart() {
    if (busy) return;
    try { await post('/api/backup/restart'); restarting = Date.now(); tell('Star Glass is restarting. This page comes back by itself.'); } catch (err) { tell(err.message, 'bad'); }
    states(); next();
  }
  return { opened() { open = true; refresh(); } };
}

// What the Screens page keeps out of the way: everything about whole cockpits, files, the arrows, single views, and the windows of the
// Windows app. All of this is saved at once, unlike the rest of the page; only a reset waits for Save all.
import { el, set, show, list, post, request } from './shared.js';
import { SECTIONS } from './mfd.js';
import { PAGES } from './pages.js';
import { SCREENS } from './situations.js';
import { READY, KNOWN_SHIPS, NAME_MOST, matchFor, shipName, screensOf, readyFor, filled } from './cockpits.js';
import { layoutOf, drawing } from './cockpit-preview.js';
import { mountArrows } from './arrow-order.js';
import { mountAuto } from './auto-screens.js';
import { askFirst } from './ask.js';
import { button, named, count, and } from './screens-page-parts.js';
import { dialog } from './screens-page-ask.js';

const MAX_FILE = 8000000; // as MAX_IMPORT in src/setup.js
const BLOCKED = 'The browser blocked the new window. Allow pop-ups for this address, then press it again.';
const FIRST = 'Save or drop your changes first: this replaces what they are about.';

export function mountMore(page) {
  const { model } = page; let mine = null; let asked = null; let ships = []; let box = null; let reading = null; let known = false;
  const cockpit = () => model.base.cockpits[page.at]; const fail = (err) => page.say(err.message, { bad: true });
  const free = (name) => { const used = new Set(Object.values(model.base.cockpits).map((c) => c.name.toLowerCase())); let out = name; for (let n = 2; used.has(out.toLowerCase()); n++) out = `${name.replace(/ \d+$/, '').slice(0, NAME_MOST - 4)} ${n}`; return out; };
  const at = async (path, body, words) => { try { const r = await page.now(path, body); page.say(words); return r; } catch (err) { fail(err); return null; } };
  const saved = () => (Object.keys(model.draft.cells).some((k) => k.startsWith(`${page.at}|`)) ? ', as it was last saved' : '');

  // ---- files ----
  /** Lets the player choose a file, and gives what is in it. */
  function choose(what, take) {
    const file = el('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true; page.host.append(file); file.oncancel = () => file.remove();
    file.onchange = async () => {
      const f = file.files[0]; file.remove(); if (!f) return;
      try { if (f.size > MAX_FILE) throw new Error(`It is too large to be a Star Glass ${what}.`); let json; try { json = JSON.parse(await f.text()); } catch { throw new Error(`This file is not a Star Glass ${what}.`); } await take(json, f.name); } catch (err) { page.say(`${f.name} was not loaded. ${err.message}`, { bad: true }); }
    }; file.click();
  }
  const download = (href) => { const a = el('a'); a.href = href; a.download = ''; a.click(); }; const left = (r) => (r.ignored ? ` ${count(r.ignored, 'part')} this version does not know ${r.ignored === 1 ? 'was' : 'were'} left out.` : '');
  const loadCockpit = () => choose('cockpit', async (json) => { const r = await page.now('/api/cockpits/import', json); page.use(r.id); page.say(`${cockpit().name} was added. Nothing else changed.${left(r)}`); });
  function loadSetup() {
    if (model.dirty) return page.say(FIRST, { bad: true });
    choose('setup', async (json, name) => {
      const cp = model.base.active; if (!await askFirst(`Load ${name}?`, `It replaces what every screen of ${model.base.cockpits[cp].name} shows. The views in it are added to yours. It is saved at once.`, 'Load', { risky: false })) return;
      const before = structuredClone(model.base.cockpits[cp].screens); const r = await page.now(`/api/setup/import?cockpit=${cp}`, json); model.replaced(cp, before, `${name} was loaded`); page.use(cp); page.say(`The setup from ${name} is in use.${left(r)} Undo brings the screens of before back.`);
    });
  }

  // ---- cockpits ----
  const nameField = (value) => { const i = el('input', 'ui-field'); i.value = value; i.maxLength = NAME_MOST; i.required = true; const l = el('label', 'sp-field', 'Name'); l.append(i); return { node: l, input: i }; };
  const about = () => el('p', '', 'Saved at once.');
  function askName() {
    const n = nameField(cockpit().name); const cp = page.at; const d = dialog('Rename this cockpit', n.node, about()); const go = d.keys('Rename'); n.input.select();
    d.form.onsubmit = async (e) => { e.preventDefault(); go.disabled = true; try { const r = await page.now('/api/cockpits/rename', { cockpit: cp, name: n.input.value }); d.box.close(); page.say(`Now called ${r.cockpits[cp].name}.`); } catch (err) { go.disabled = false; d.fail(err.message); } };
  }
  async function copy() { const from = cockpit().name; const words = saved(); try { const r = await page.now('/api/cockpits/new', { name: free(from), from: page.at }); page.use(r.id); page.say(`${cockpit().name} was made from ${from}${words}.`); } catch (err) { fail(err); } }
  async function remove() {
    const { name, ships: own } = cockpit(); const cp = page.at;
    if (!await askFirst(`Delete ${name}?`, `${own.length ? `${and(own.map(shipName))} will use the normal cockpit. ` : ''}The views you made yourself stay. It is deleted at once, and this cannot be undone.`, 'Delete')) return;
    page.at = model.base.base; if (!await at('/api/cockpits/delete', { cockpit: cp }, `${name} was deleted.`)) page.use(cp);
  }
  /** Small pictures of the screens of a ready-made cockpit, in a ship. */
  const sketch = (of) => { const node = el('span', 'sp-sketch'); for (const n of SCREENS.slice(0, filled(of))) { const v = of[n].views.ship; const one = el('i'); if (v) one.append(drawing(layoutOf(v, { own: model.base.own }))); node.append(one); } return node; };
  function askNew(pick = readyFor(page.desk().length || 4)) {
    const n = nameField(''); let typed = false; n.input.oninput = () => { typed = true; }; const choicesBox = el('div', 'sp-choices'); choicesBox.setAttribute('role', 'radiogroup'); named(choicesBox, 'Start from'); const suggest = (name) => { if (!typed) n.input.value = free(name); };
    const add = (group, key, title, words, of) => { const l = el('label', 'sp-choice'); const r = el('input'); r.type = 'radio'; r.name = 'from'; r.value = key; r.checked = key === pick; r.onchange = () => suggest(title); const text = el('span', '', title); text.append(el('small', '', words)); l.append(r, text, ...(of ? [sketch(of)] : [])); group.append(l); if (r.checked) suggest(title); };
    const group = (title) => { const g = el('div', 'sp-choicegroup'); g.append(el('h3', '', title)); choicesBox.append(g); return g; }; const [size, use, other] = [group('By number of screens'), group('By what you do'), group('Something else')];
    for (const [key, r] of Object.entries(READY)) add(r.purpose ? use : size, key, r.name, r.about, screensOf(key)); add(other, 'copy', cockpit().name, `A copy of the cockpit in view${saved()}.`, cockpit().screens); add(other, 'empty', 'Empty', 'Every screen keeps the view it has until you put one there.');
    const from = page.at; const d = dialog('New cockpit', choicesBox, n.node, about()); d.box.classList.add('sp-new-ask'); const go = d.keys('Make it'); choicesBox.querySelector(':checked')?.focus();
    d.form.onsubmit = async (e) => { e.preventDefault(); go.disabled = true; const key = new FormData(d.form).get('from'); try { const r = await page.now('/api/cockpits/new', { name: n.input.value, ...(key === 'copy' ? { from } : key === 'empty' ? {} : { ready: key }) }); d.box.close(); page.use(r.id); page.say(`${cockpit().name} was made. Your other cockpits are as they were.`); } catch (err) { go.disabled = false; d.fail(err.message); } };
  }
  const holderOf = (ship) => Object.entries(model.base.cockpits).find(([, c]) => c.ships.some((s) => s.toLowerCase() === ship.toLowerCase()))?.[0] ?? null;
  function askShips() {
    const cp = page.at; const words = el('p'); const now = el('div', 'sp-now'); const nowWords = el('p'); const nowKey = button('', () => nowKey.act?.()); now.append(nowWords, nowKey); const rows = el('ul', 'sp-shiplist'); const field = el('input', 'ui-field'); field.maxLength = 60; field.setAttribute('list', 'sp-ships'); field.autocomplete = 'off'; const known = el('datalist'); known.id = 'sp-ships';
    const l = el('label', 'sp-field', 'Add a ship'); const go = el('button', '', 'Add'); l.append(field, go); const d = dialog(`Ships that use ${cockpit().name}`, words, now, rows, known, l, el('p', '', 'Cutlass covers every ship with Cutlass in its name. Cutlass Black goes before it for that model. Saved at once.'));
    const give = async (ship, id) => { try { await page.now('/api/cockpits/ship', { ship, cockpit: id }); d.fail(''); d.form.querySelector('.bad').hidden = true; field.value = ''; drawIt(); } catch (err) { d.fail(err.message); } field.focus(); };
    function drawIt() {
      const { name, ships: own } = model.base.cockpits[cp]; const base = cp === model.base.base; const craft = reading?.craft; const sure = craft && (craft.className ?? craft.name); set(words, base ? `${name} is the normal cockpit: every ship without one of its own uses it.` : own.length ? `${name} comes up when you take the controls of one of these.` : `No ship uses ${name} yet.`); show(now, sure);
      if (sure) { const uses = matchFor(model.base.cockpits, craft)?.id ?? model.base.base; set(nowWords, `You are in ${craft.name ?? shipName(craft.className)}. It uses ${model.base.cockpits[uses].name}.`); set(nowKey, `Use ${name} for it`); show(nowKey, uses !== cp); nowKey.act = () => give(sure, cp); }
      rows.replaceChildren(...own.map((s) => { const li = el('li', '', shipName(s)); li.append(named(button('Remove', () => give(s, null), 'sp-link'), `Remove ${shipName(s)}`)); return li; })); known.replaceChildren(...[...new Map([...ships, ...KNOWN_SHIPS].map((s) => [s.toLowerCase(), s])).values()].filter((s) => !holderOf(s)).map((s) => new Option(s, s)));
    }
    d.form.onsubmit = (e) => { e.preventDefault(); const v = field.value.trim(); if (v) give(v, cp); }; drawIt(); d.keys('', 'Close'); field.focus();
  }

  // ---- the window behind More ----
  const arrowsHost = el('section'); arrowsHost.hidden = true; const problem = el('p', 'app-note bad'); problem.setAttribute('role', 'alert'); problem.hidden = true; const failed = (words = '') => { set(problem, words); show(problem, words); }; const arrows = mountArrows(arrowsHost, failed);
  const auto = mountAuto((all) => { mine = all.mine; page.draw(); drawMine(); }, failed); const ticks = el('ul', 'sp-shiplist');
  function drawMine() {
    list(ticks, JSON.stringify([mine, page.desk().map((d) => d.screen)]), () => SCREENS.filter((n) => page.on(n) || mine?.includes(n)).map((n) => {
      const li = el('li'); const l = el('label', 'sp-tick'); const i = el('input'); i.type = 'checkbox'; i.checked = Boolean(mine?.includes(n)); l.append(i, `Screen ${n}`); li.append(l);
      i.onchange = async () => { failed(); try { mine = (await post('/api/my-screens', { screen: n, on: i.checked })).mine; await askMine(); } catch (err) { i.checked = !i.checked; failed(err.message); } page.draw(); }; return li;
    }));
  }
  async function askMine() { if (!page.app) return; try { const res = await fetch('/api/my-screens'); if (res.ok) { const all = await res.json(); mine = all.mine; auto.draw(all); page.draw(); drawMine(); } } catch { /* the line on top says that Star Glass stopped */ } }
  const window_ = (href, name) => { failed(window.open(href, name, 'popup,width=1280,height=800') ? '' : BLOCKED); };
  function open() {
    if (box) return; failed(); const part = (title, words, ...nodes) => { const node = el('details', 'sp-part'); node.append(el('summary', '', title), ...(words ? [el('p', '', words)] : []), ...nodes); return node; }; const tiles = (all) => { const node = el('div', 'sp-tiles'); node.append(...all); return node; };
    const own = Object.entries(model.base.own).sort(([, a], [, b]) => a.name.localeCompare(b.name)); const view = (key, title) => button(title, () => window_(`/screen/flight?only=${key}`, `kneeboard-only-${key}`)); const resets = page.desk().map(({ screen: n }) => named(button(`Screen ${n}`, () => { model.reset(page.at, n, `Screen ${n} has its ready-made setup again`); d.box.close(); page.sel = n; page.held = null; page.say(`${model.canUndo && model.lastText.startsWith(`Screen ${n} `) ? `Screen ${n} has its ready-made setup again. Undo brings yours back` : `Screen ${n} has its ready-made setup already`}.`); page.draw(); }), `Reset Screen ${n}`));
    drawMine();
    const d = dialog('More', problem, ...(page.app ? [part('My screens and automatic opening', 'Open my screens opens the ticked ones, each on the monitor and at the size it had last. Every screen on your desk is ticked. Untick one that is on a tablet or another computer. Saved at once.', ticks, auto.node)] : []),
      arrowsHost, part('Reset a screen', `Every situation of the screen goes back to how ${cockpit().name} began, and swapped gauges too. It waits for Save all, and Undo takes it back.`, tiles(resets)),
      part('Open one view in a window', 'A window that stays on one view, whatever you do.', tiles([...own.map(([id, v]) => view(id, v.name)), ...Object.entries(SECTIONS).map(([k, s]) => view(k, s.title))])),
      part('Open a whole cockpit in a window', 'Several displays in one window, for a large screen.', tiles(Object.entries(PAGES).map(([k, p]) => button(p.title, () => window_(`/screen/${k}`, `kneeboard-${k}`))))),
      part('Setup file', 'The file holds what every screen of the cockpit in use shows, as it was last saved, and the views you made. Your passphrase, devices, pictures and logbook are never in it.', tiles([button('Save to a file', () => download('/api/setup/export')), button('Load from a file', () => { d.box.close(); loadSetup(); })])));
    d.box.classList.add('sp-more-ask'); box = d.box; box.addEventListener('close', () => { box = null; }); d.form.onsubmit = (e) => e.preventDefault(); d.keys('', 'Close'); askMine();
  }
  return {
    open, askNew, askName, askShips, copy, remove, loadCockpit, get mine() { return mine; }, saveCockpit: () => download(`/api/cockpits/export?id=${page.at}`),
    use: () => at('/api/cockpits/use', { cockpit: page.at }, `Your screens use ${cockpit().name} until you take another ship.`), base: () => at('/api/cockpits/base', { cockpit: page.at }, `${cockpit().name} is for every ship without its own.`),
    openMine: () => page.openWindow(),
    draw() { arrows.draw(model.base, page.names()); const desk = model.base.desk.map((d) => d.screen).join(); if (desk !== asked) { const first = asked === null; asked = desk; if (!first) askMine(); } }, live(s) { reading = s.reading; if (page.app && !known) { known = true; askMine(); } },
    async opened() { askMine(); try { const res = await request('/api/logbook'); const r = await res.json(); if (res.ok) ships = r.choices?.ships ?? []; } catch { /* the list that is built in is enough */ } },
  };
}

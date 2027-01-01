// The questions of the Screens page: a small window with a form, and the one about what another device changed in the meantime.
import { el, set } from './shared.js';
import { SCREENS, SITUATIONS } from './situations.js';
import { button } from './screens-page-parts.js';

let ids = 0;
/** { box, form, fail(words), keys(label) }: keys() adds the buttons and opens it. */
export function dialog(title, ...nodes) {
  const box = el('dialog', 'ui-panel ui-ask sp-ask'); const h = el('h2', '', title); h.id = `sp-ask-${ids += 1}`; box.setAttribute('aria-labelledby', h.id);
  const form = el('form'); const bad = el('p', 'app-note bad'); bad.setAttribute('role', 'alert'); bad.hidden = true; form.append(h, ...nodes, bad); box.append(form); document.body.append(box); box.addEventListener('close', () => box.remove());
  return { box, form, fail(why) { set(bad, why); bad.hidden = false; }, keys(label, no = 'Cancel') { const k = el('div', 'ui-tools'); const go = el('button', 'ui-main', label); k.append(button(no, () => box.close()), ...(label ? [go] : [])); form.append(k); box.showModal(); return go; } };
}

/** A window shows what is saved. Resolves with 'save', 'open' (without the changes) or null. */
export function askUnsaved(n) {
  return new Promise((done) => {
    const d = dialog('Save your changes first?', el('p', '', `A window shows what is saved, and ${n} ${n === 1 ? 'change is' : 'changes are'} not.`)); let said = null; const say = (what) => { said = what; d.box.close(); };
    d.form.onsubmit = (e) => { e.preventDefault(); say('save'); }; d.box.addEventListener('close', () => done(said)); const go = d.keys('Save and open'); go.before(button('Open without them', () => say('open')));
  });
}

/** Asks, for everything that was changed here and somewhere else, which one stays. Resolves with false when the player wants to look first. */
export function askClashes(page, clashes) {
  const { model } = page; const rows = clashes.map((c, i) => {
    const set_ = el('fieldset'); const { base } = model; const cp = c.cp && c.cp !== page.at ? `${base.cockpits[c.cp].name}, ` : ''; let what; let mine; let theirs;
    if (c.kind === 'view') { const { name } = model.view(c.key); what = `${name} was also changed on another device`; mine = `Keep both: mine becomes ${page.free(name)}`; theirs = 'Use the other one, and drop my changes to it'; }
    else if (c.kind === 'cell') { what = `${cp}Screen ${c.n}, ${SITUATIONS[c.s].toLowerCase()}, was also changed on another device`; mine = `Mine: ${page.nameOf(model.cell(c.cp, c.s, c.n))}`; theirs = `The other: ${page.nameOf(c.theirs)}`; }
    else if (c.kind === 'slots') { what = `${cp}The swapped gauges of Screen ${c.n} were also changed on another device`; mine = 'Mine'; theirs = 'The other'; } else { what = 'The desk was also changed on another device'; mine = 'Mine'; theirs = 'The other'; }
    set_.append(el('legend', '', what)); for (const [value, words] of [['mine', mine], ['theirs', theirs]]) { const l = el('label'); const r = el('input'); r.type = 'radio'; r.name = `c${i}`; r.value = value; r.checked = value === 'mine'; l.append(r, el('span', '', words)); set_.append(l); } return set_;
  });
  const d = dialog('Which one should stay?', el('p', '', 'Nothing is saved until you have chosen.'), ...rows);
  return new Promise((done) => {
    let go = false; d.box.addEventListener('close', () => done(go)); d.keys('Save');
    d.form.onsubmit = (e) => {
      e.preventDefault(); const said = new FormData(d.form);
      clashes.forEach((c, i) => {
        const mine = said.get(`c${i}`) === 'mine'; if (c.kind !== 'view' || !mine) return model.decide(c, mine);
        const cells = SCREENS.filter((n) => model.cell(page.at, page.situation, n) === c.key).map((n) => `${page.at}|${page.situation}|${n}`); const to = model.decide(c, true, { name: page.free(model.view(c.key).name), cells }); if (page.solo?.view === c.key) page.solo = { ...page.solo, view: to };
      });
      go = true; d.box.close();
    };
  });
}

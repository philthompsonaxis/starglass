// The panel "Living cockpit" on the Touch screens page: how strongly every screen reacts to the ship, and a try of each effect.
import { el, set, show, post, request } from './shared.js';
import { STRENGTHS, KINDS, showLasts } from './living-rules.js';

const TEXT = {
  off: 'The screens only show readings and warnings.', calm: 'Softer light, no shaking and no faults.', full: 'Everything, as strong as it is meant to be.',
};
const button = (text, press) => { const b = el('button', '', text); b.type = 'button'; b.onclick = press; return b; };

/** Builds everything inside host, an empty element. */
export function mountLiving(host) {
  host.classList.add('ui-panel', 'living'); let now = null; let turn = null;
  const head = el('header'); const about = el('p', '', 'All screens react together to what happens to your ship. Nothing is sent to the game.');
  const pick = el('div', 'ui-pick'); pick.setAttribute('role', 'group'); pick.setAttribute('aria-label', 'Strength of the effects');
  const picks = Object.entries(STRENGTHS).map(([key, name]) => { const b = button(name, () => change({ strength: key })); b.dataset.strength = key; return b; }); pick.append(...picks);
  head.append(el('h2', '', 'Living cockpit'), pick, about);
  const note = el('p', 'living-note'); note.setAttribute('role', 'status'); const wrong = el('p', 'app-note bad'); wrong.setAttribute('role', 'alert'); wrong.hidden = true;
  const all = button('Try them all', () => (turn ? stop() : tryAll())); const tools = el('div', 'ui-tools living-tools'); tools.append(note, all);
  const rows = Object.entries(KINDS).map(([kind, [name, text]]) => {
    const li = el('li'); const label = el('label', 'ui-grow'); const tick = el('input'); tick.type = 'checkbox'; tick.onchange = () => change({ effects: { [kind]: tick.checked } });
    const words = el('span', '', name); words.append(el('span', 'ui-sub', text)); label.append(tick, words);
    const go = button('Try it', () => { stop(); play(kind); }); go.setAttribute('aria-label', `Try ${name}`); li.append(label, go);
    return { kind, li, tick, go };
  });
  const list = el('ul', 'ui-rows'); list.append(...rows.map((r) => r.li));
  host.append(head, wrong, tools, list);

  const fail = (text = '') => { set(wrong, text); show(wrong, text); };
  function draw() {
    const off = !now || now.strength === 'off';
    for (const b of picks) { b.disabled = !now; b.setAttribute('aria-pressed', b.dataset.strength === now?.strength); }
    for (const r of rows) { r.tick.disabled = off; r.tick.checked = Boolean(now?.effects[r.kind]); r.go.disabled = off || !r.tick.checked; }
    all.disabled = off || !rows.some((r) => r.tick.checked); set(all, turn ? 'Stop' : 'Try them all');
    if (!turn) set(note, now ? TEXT[now.strength] : '');
  }
  async function change(what) { fail(); if (what.strength === 'off') stop(); try { now = await post('/api/living', what); } catch (err) { fail(err.message); } draw(); }
  async function play(kind) { fail(); try { await post('/api/living/play', { kind }); set(note, `${KINDS[kind][0]}: playing on every open screen.`); return true; } catch (err) { fail(err.message); return false; } }
  function stop() { clearTimeout(turn); turn = null; draw(); }
  function tryAll(left = rows.filter((r) => r.tick.checked).map((r) => r.kind)) {
    if (!left.length) return stop();
    const [kind, ...rest] = left; turn = setTimeout(() => tryAll(rest), showLasts(kind) + 600); draw();
    play(kind).then((ok) => { if (!ok) stop(); });
  }
  async function load() { try { const res = await request('/api/living'); const data = await res.json(); if (!res.ok) throw new Error(data.error); now = data; fail(); } catch (err) { fail(err.message); } draw(); }
  draw(); load();
  return { opened: load };
}

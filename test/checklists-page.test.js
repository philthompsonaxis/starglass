import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from './lib/page.js';
import '../public/shared.js'; // before there is a page, or it listens for keys

openPage(); globalThis.Option = function Option(text, value) { const o = document.createElement('option'); o.textContent = text; o.value = value; return o; };
Object.getPrototypeOf(document.createElement('p')).contains = () => false; // the small page has no focus
const { mountChecklists } = await import('../public/checklists-page.js');
const list = { name: 'Mine', fresh: 'hand', rev: 1, items: [{ id: 'a', text: 'One' }, { id: 'b', text: '', when: 'doors.closed' }, { id: 'c', text: '', when: 'hydrogen', level: 50 }] };
const keyed = (row, name) => row.querySelectorAll('button').find((b) => (b.textContent ?? '').startsWith(name));
function page(reading = null, editing = true) {
  const host = document.createElement('div'); const it = mountChecklists(host); it.draw({ checklists: { own: { c12345678: list }, ticks: {}, now: 'c12345678' }, reading }); if (editing) keyed(host, 'Edit').onclick();
  const rows = () => host.querySelectorAll('.cl-item'); return { host, rows, words: () => rows().map((r) => r.querySelector('.cl-text').value), draw: it.draw, undo: () => host.querySelector('.ui-toast').querySelectorAll('button')[0] };
}
const press = (row, name) => row.querySelectorAll('button').find((b) => b.getAttribute('aria-label').startsWith(name)).onclick();

test('an item is one row with everything on it, and every control has a name', () => {
  const p = page(); assert.equal(p.rows().length, 3);
  for (const row of p.rows()) { assert.equal(row.querySelectorAll('.cl-when').length, 1); assert.deepEqual(row.querySelectorAll('button').map((b) => b.getAttribute('aria-label').split(' ')[0]), ['Move', 'Move', 'Remove']); for (const c of row.querySelectorAll('input,select')) assert.ok(c.getAttribute('aria-label')); }
});
test('what the game says is a word and a mark, only while playing and only where it can say', () => {
  const p = page(); assert.ok(p.rows().every((r) => r.querySelector('.cl-state').hidden));
  p.draw({ checklists: { own: { c12345678: list }, ticks: {}, now: 'c12345678' }, reading: { playing: true, vehicle: { doors: 'closed', hydrogen: 0.2 } } }); const [hand, doors, fuel] = p.rows().map((r) => r.querySelector('.cl-state'));
  assert.ok(hand.hidden); assert.equal(doors.textContent, 'True now'); assert.ok(doors.classList.contains('good')); assert.equal(fuel.textContent, 'Now 20%'); assert.ok(!fuel.classList.contains('good'));
});
test('moving and removing work, and Undo brings back only what was removed', () => {
  const p = page(); press(p.rows()[0], 'Move item 1 down'); assert.deepEqual(p.words(), ['', 'One', '']);
  press(p.rows()[1], 'Remove'); assert.equal(p.rows().length, 2); const kept = p.rows()[0].querySelector('.cl-text'); kept.value = 'Typed since'; kept.oninput();
  p.undo().onclick(); assert.deepEqual(p.words(), ['Typed since', 'One', '']);
});
test('the page opens on the list for now, as it reads, and shows no fields until Edit', () => {
  const p = page(null, false); assert.equal(p.rows().length, 0); assert.ok(p.host.querySelector('.cl-form').hidden); assert.ok(!p.host.querySelector('.cl-lines').hidden);
  assert.deepEqual(p.host.querySelector('.cl-lines').querySelectorAll('li').map((li) => li.children.map((c) => c.textContent)), [['One', 'You tap it'], ['Doors closed', 'Ticks itself'], ['Hydrogen fuel at least 50%', 'Ticks itself']]);
  assert.match(p.host.querySelector('.cl-title').textContent, /^Mine/); keyed(p.host, 'Edit').onclick(); assert.ok(!p.host.querySelector('.cl-form').hidden); assert.ok(p.host.querySelector('.cl-pick').hidden);
});
test('the drop-down has the player\'s own lists first, marks the one for now, and is searched and used by keyboard', () => {
  const p = page(null, false); const open = p.host.querySelector('.cl-title'); const input = p.host.querySelector('.cl-choose').querySelector('input'); const options = () => p.host.querySelectorAll('.cl-option'); const key = (k) => input.onkeydown({ key: k, preventDefault() {} });
  assert.ok(p.host.querySelector('.cl-choose').hidden); open.onclick(); assert.equal(open.getAttribute('aria-expanded'), 'true'); assert.deepEqual(p.host.querySelectorAll('.cl-group').map((g) => g.children[0].textContent), ['Yours', 'Ready-made']);
  assert.equal(options().length, 10); assert.equal(options()[0].textContent, 'MineNow'); assert.equal(input.getAttribute('aria-activedescendant'), options()[0].id);
  input.value = 'RUN'; input.oninput(); assert.deepEqual(options().map((o) => o.textContent), ['Mining run', 'Salvage run']); key('ArrowDown'); assert.equal(options()[1].getAttribute('aria-selected'), 'true'); key('Enter'); assert.ok(p.host.querySelector('.cl-choose').hidden); assert.match(open.textContent, /^Salvage run/);
  open.onclick(); input.value = 'zzz'; input.oninput(); assert.equal(options().length, 0); key('Enter'); key('Escape'); assert.match(open.textContent, /^Salvage run/);
});

// Checklists: what ticks an item, what happens without a reading, when a list starts over, sharing, saving and files.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { CONDITIONS, READY, FRESH, MOST, allLists, checkList, listFor, listOf, look, valueOf, wordsOf } from '../public/checklist-rules.js';
import { Checklists } from '../src/checklists.js';
import { CATALOGUE, checkView, onFoot, setLists, sizeOf, usable } from '../public/board.js';
import { createReader } from '../public/reading.js';
import { demoFrame, startMock } from '../src/mock.js';
import { startServer } from '../src/server.js';
import { openPage } from './lib/page.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'starglass-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SW = { core: true, coupled: true, gsafe: true, cruise: false, engines: true, weapons: true, shields: true, lights: true, doors: false, locks: true, gear: false, mode: 'FLIGHT' };
const full = (over = {}) => createReader()(demoFrame(30, { ...SW, ...over }, 1));
const ship = (vehicle = {}, more = {}) => { const f = full(); return { ...f, ...more, vehicle: { ...f.vehicle, ...vehicle } }; };
const emptied = (o) => (Array.isArray(o) ? [] : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, emptied(v)])) : null);
/** A store with a clock and a reading of its own. show() lets a reading last long enough to count. */
function store(options = {}) {
  let at = 1e6; let now = null; let news = 0; const s = new Checklists({ now: () => at, latest: () => now, changed: () => { news++; }, ...options });
  return { s, get news() { return news; }, silent() { now = null; }, pass(ms) { at += ms; }, once(r) { now = r; at += 50; s.reading(r); }, show(r, ms = 4000) { now = r; for (let t = 0; t <= ms; t += 500) { at += 500; s.reading(r); } },
    rows: (id) => Object.fromEntries(look(listOf(id, s.own), s.state().ticks[id], now).rows.map((x) => [x.id, x.state])) };
}
const idOf = (list, when) => READY[list].items.find((i) => i.when === when).id;
const mine = (over = {}) => ({ name: 'Mine', fresh: 'landing', items: [{ text: 'Coffee' }, { text: '', when: 'gear.up' }], ...over });

test('every condition is true, false or unknown, and unknown when the game sends nothing', () => {
  const some = full(); const nothing = { ...emptied(some), playing: true, vehicle: { ...emptied(some.vehicle), lamps: { pwr: null }, shields: { level: null, faces: [] } }, weapons: { guns: [], decoys: null, noise: null }, contract: null };
  for (const [name, c] of Object.entries(CONDITIONS)) {
    const item = { id: 'a', text: '', when: name, level: c.level?.from };
    assert.ok([true, false, null].includes(valueOf(item, some)), name); assert.ok(wordsOf(item) && !/undefined|null/.test(wordsOf(item)), name); assert.ok(c.pick && c.group, name);
    for (const r of [null, nothing, { ...nothing, me: null, vehicle: null, weapons: null, vitals: null, outside: null }, { playing: true }, { ...some, playing: false }]) assert.equal(valueOf(item, r), null, name);
  }
  const is = (when, r, level) => valueOf({ when, level }, r);
  assert.equal(is('doors.closed', full()), true); assert.equal(is('doors.closed', full({ doors: true })), false); assert.equal(is('gear.up', ship({ gear: 'retracting' })), false, 'still moving is not up');
  assert.equal(is('hydrogen', ship({ hydrogen: 0.5 }), 50), true); assert.equal(is('hydrogen', ship({ hydrogen: 0.3 }), 50), false); assert.equal(is('mode.scm', ship({ master: { mode: 'scm', ready: false } })), false, 'changing over');
  assert.equal(is('warnings', ship({ lamps: { pwr: 'nominal', cool: null } })), null, 'one light is unknown'); assert.equal(is('warnings', ship({ lamps: { pwr: 'minor_on', cool: null } })), false); assert.equal(is('warnings', ship({ lamps: { pwr: 'nominal', cool: 'off' } })), true);
  assert.equal(is('decoys', { ...full(), weapons: { decoys: 0 } }, 6), false, 'none left is known'); assert.equal(is('air', { ...full(), outside: { breathable: false } }), false);
});
test('an item is never shown as done or failed without a reading, and can then be tapped', () => {
  const list = READY.takeoff; const doors = idOf('takeoff', 'doors.closed'); const state = (r, ticks) => look(list, ticks, r).rows.find((x) => x.id === doors);
  assert.deepEqual([state(null), state(null, { by: {}, seen: [doors] })].map((x) => [x.state, x.done]), [['unsent', false], ['unsent', false]], 'also when it was ticked before');
  assert.equal(state(null, { by: { [doors]: 'hand' }, seen: [] }).state, 'hand'); assert.equal(state(full()).state, 'game');
  assert.equal(state(full({ doors: true })).state, 'wait'); assert.equal(state(full({ doors: true }), { by: {}, seen: [doors] }).state, 'lost'); assert.equal(state(full({ doors: true }), { by: { [doors]: 'hand' }, seen: [] }).done, false, 'the game knows better than an older tap');
  assert.equal(look({ items: [{ id: '__proto__', text: 'x' }] }, { by: {}, seen: [] }, null).rows[0].state, 'tap');
});
test('a tick by hand gives way when the game says something', () => {
  const t = store(); const doors = idOf('takeoff', 'doors.closed'); const crew = 'r1'; const tick = (item, on = true) => t.s.tick({ id: 'takeoff', item, on });
  tick(doors); tick(crew); assert.equal(t.rows('takeoff')[doors], 'hand');
  t.show(full({ doors: true })); assert.equal(t.rows('takeoff')[doors], 'wait'); assert.equal(t.rows('takeoff')[crew], 'hand', 'the game says nothing about this one');
  tick(doors); assert.equal(t.rows('takeoff')[doors], 'over', 'the player may overrule it, and it shows'); t.show(full()); assert.equal(t.rows('takeoff')[doors], 'game');
  t.show(full({ doors: true })); assert.equal(t.rows('takeoff')[doors], 'lost', 'not over: that was before it came true'); tick(crew, false); assert.equal(t.rows('takeoff')[crew], 'tap');
  t.show(full()); tick(doors); assert.deepEqual(t.s.state().ticks.takeoff.by, {}, 'what the game says needs no tick');
});
test('lists start over at their moment and not at another', () => {
  const t = store(); const hand = { takeoff: 'r1', landing: 'r2', quantum: 'r6', combat: 'r10', foot: 'r7', ground: 'r6', hauling: 'r2' };
  const all = () => { for (const [id, item] of Object.entries(hand)) t.s.tick({ id, item, on: true }); }; const kept = () => Object.keys(hand).filter((id) => t.s.state().ticks[id]?.by[hand[id]]).sort();
  const everything = Object.keys(hand).sort(); const but = (...out) => everything.filter((id) => !out.includes(id)); const jump = (state) => ({ jump: { state, spool: 0, calibration: 0, destination: null } });
  t.show(ship({ landed: true })); all(); assert.deepEqual(kept(), everything);
  t.once(ship({ landed: false })); t.once(ship({ landed: true })); t.show(ship({ landed: true })); assert.deepEqual(kept(), everything, 'a bounce is no takeoff');
  t.show(ship({ landed: false })); assert.deepEqual(kept(), but('landing')); all();
  t.show(ship({ landed: false, ...jump('traveling') })); assert.deepEqual(kept(), everything); t.show(ship({ landed: false, ...jump('cooldown') })); assert.deepEqual(kept(), but('quantum')); all();
  t.show(ship({ landed: true })); assert.deepEqual(kept(), but('takeoff', 'combat')); all();
  t.show({ ...full(), craft: null, vehicle: null, me: { ...full().me, on: 'foot' } }); assert.deepEqual(kept(), everything, 'getting out changes nothing yet');
  t.show(ship({ landed: true })); assert.deepEqual(kept(), but('foot'), 'back in the same ship'); all();
  const other = ship({ landed: true }); other.craft = { ...other.craft, className: 'OTHER_Ship' }; t.show(other); assert.deepEqual(kept(), but('takeoff', 'landing', 'quantum', 'combat', 'ground')); all();
  other.contract = { id: 'one', done: 0, total: 1 }; t.show(other); assert.deepEqual(kept(), everything, 'the first contract is not another one'); other.contract = { ...other.contract, id: 'two' }; t.show(other); assert.deepEqual(kept(), but('hauling')); all();
  t.silent(); t.pass(3.6e6); assert.deepEqual(kept(), everything, 'losing the game keeps them'); t.show(other); assert.deepEqual(kept(), everything);
  t.show({ state: 'menu', playing: false }); assert.deepEqual(kept(), [], 'back to the main menu ends the flight');
});
test('a tap made while a change was still settling is kept', () => {
  const t = store(); t.show(ship({ landed: false })); t.s.tick({ id: 'takeoff', item: 'r9', on: true }); t.once(ship({ landed: true })); t.s.tick({ id: 'takeoff', item: 'r1', on: true }); t.show(ship({ landed: true }));
  assert.deepEqual(Object.keys(t.s.state().ticks.takeoff.by), ['r1']);
});
test('starting over by hand clears the taps, and leaves what is so', () => {
  const t = store(); t.show(full()); t.s.tick({ id: 'takeoff', item: 'r1', on: true }); t.show(full({ doors: true })); const doors = idOf('takeoff', 'doors.closed'); assert.equal(t.rows('takeoff')[doors], 'lost');
  t.s.restart({ id: 'takeoff' }); const rows = t.rows('takeoff'); assert.equal(rows.r1, 'tap'); assert.equal(rows[doors], 'wait'); assert.equal(rows[idOf('takeoff', 'engines.on')], 'game');
});
test('the list that belongs to the moment', () => {
  const at = (r, before) => listFor(r, before); const foot = { ...full(), craft: null, vehicle: null, me: { ...full().me, on: 'foot' } }; const doing = (mode, v = {}) => { const r = ship({ landed: false, ...v }); r.me = { ...r.me, mode }; return r; };
  assert.equal(at(null, 'combat'), 'combat'); assert.equal(at(foot), 'foot'); assert.equal(at(ship({ landed: true })), 'takeoff'); assert.equal(at(ship({ landed: false, gear: 'deployed' }), 'takeoff'), 'takeoff', 'the gear is still down'); assert.equal(at(ship({ landed: false, gear: 'deployed' }), 'combat'), 'landing');
  for (const [m, want] of [['mining', 'mining'], ['salvage', 'salvage'], ['combat', 'combat'], ['quantum_navigation', 'quantum']]) assert.equal(at(doing(m)), want); assert.equal(at({ ...full(), craft: { kind: 'ground' }, vehicle: null }), 'ground');
  const t = store(); t.show(ship({ landed: false, gear: 'deployed' })); t.show(ship({ landed: true, gear: 'deployed' })); assert.equal(t.s.state().now, 'landing', 'its last items are for the ground'); t.pass(130000); t.show(ship({ landed: true, gear: 'deployed' })); assert.equal(t.s.state().now, 'takeoff');
  t.once(doing('combat')); assert.equal(t.s.state().now, 'takeoff', 'passing a mode changes nothing'); t.show(doing('combat')); assert.equal(t.s.state().now, 'combat');
});
test('the screens hear about a change, and not about every reading', () => {
  const t = store(); t.show(full()); const { news } = t; t.show(full(), 20000); assert.equal(t.news, news); t.show(full({ doors: true })); assert.equal(t.news, news, 'each screen sees that in the reading itself');
});
test('ready-made lists are sound, and a hostile list is refused or cleaned', () => {
  for (const [id, l] of Object.entries(READY)) { const { name, fresh, items } = l; assert.deepEqual(checkList(l), { name, fresh, items }, id); assert.ok(Object.hasOwn(FRESH, fresh)); for (const i of items) if (i.when) assert.ok(CONDITIONS[i.when], i.when); }
  for (const bad of [null, [], 'x', {}, mine({ name: ' ' }), mine({ name: 'x'.repeat(31) }), mine({ items: [] }), mine({ items: {} }), mine({ items: [null] }), mine({ items: [{ text: ' ' }] }), mine({ items: [{ text: 'x'.repeat(61) }] }), mine({ items: [{ text: 'x', when: '__proto__' }] }), mine({ items: [{ text: 'x', when: { a: 1 } }] }), mine({ items: Array(25).fill({ text: 'x' }) })]) assert.throws(() => checkList(bad));
  const c = checkList(JSON.parse('{"__proto__":{"a":1},"name":" A\\u202e\\n b ","fresh":"constructor","evil":1,"items":[{"id":"__proto__","text":"<b>x</b>\\u0000"},{"id":"a","text":5,"when":"hull","level":1e999},{"id":"a","text":"y","when":"hull","level":-4},{"text":"z","when":"warp.core","level":3}]}'));
  assert.deepEqual(c, { name: 'A b', fresh: 'hand', items: [{ id: 'i1', text: '<b>x</b>' }, { id: 'a', text: '5', when: 'hull', level: 75 }, { id: 'i2', text: 'y', when: 'hull', level: 5 }, { id: 'i3', text: 'z', when: 'warp.core', level: 3 }] });
  assert.equal(look(c, null, full()).rows[3].state, 'unsent', 'a condition from a newer version is ticked by hand');
});
test('lists are saved, changed, put in order, deleted and put back', () => {
  const dir = tmp(); const { s } = store({ dir }); const again = () => new Checklists({ dir }).state().own; const one = s.save({ list: mine() }); assert.match(one.id, /^c[0-9a-f]{8}$/); assert.equal(one.rev, 1); assert.deepEqual(again()[one.id].items, one.items);
  assert.throws(() => s.save({ list: mine({ name: 'mine' }) }), /already/); assert.throws(() => s.save({ list: mine({ name: 'Combat' }) }), /already/); assert.throws(() => s.save({ id: one.id, rev: 7, list: mine() }), /another window/); for (const id of ['c00000000', '__proto__', 'constructor', 5, {}]) assert.throws(() => s.save({ id, rev: 1, list: mine() }), /deleted/);
  const two = s.save({ list: mine({ name: 'Two' }) }); s.order({ ids: [two.id, one.id] }); assert.deepEqual(Object.keys(again()), [two.id, one.id]); for (const ids of [null, [one.id], [one.id, one.id], [one.id, 'takeoff']]) assert.throws(() => s.order({ ids }));
  s.tick({ id: one.id, item: one.items[0].id, on: true }); s.save({ id: one.id, rev: 1, list: { ...one, name: 'Better', items: [...one.items, { text: 'More' }] } }); assert.equal(s.state().ticks[one.id].by[one.items[0].id], 'hand', 'an edit keeps the ticks'); s.save({ id: one.id, rev: 2, list: { ...one, items: [{ ...one.items[0], text: 'Tea' }] } }); assert.equal(s.state().ticks[one.id], undefined, 'but not for other words');
  s.remove({ id: two.id }); assert.throws(() => s.tick({ id: two.id, item: 'i1', on: true }), /deleted/); assert.throws(() => s.remove({ id: two.id })); s.restore({ id: two.id }); assert.deepEqual(Object.keys(again()), [two.id, one.id], 'in its old place'); assert.throws(() => s.restore({ id: two.id }));
  const ready = s.save({ id: 'combat', rev: 0, list: { ...READY.combat, name: 'Fight' } }); assert.equal(ready.id, 'combat'); assert.equal(allLists(again()).combat.name, 'Fight'); assert.throws(() => s.save({ id: 'combat', rev: 0, list: READY.combat }), /another window/); s.remove({ id: 'combat' }); assert.equal(listOf('combat', again()).name, 'Combat'); assert.throws(() => s.remove({ id: 'combat' }), /as it came/);
  for (let n = 3; n <= MOST.own; n++) s.save({ list: mine({ name: `List ${n}` }) }); assert.throws(() => s.save({ list: mine({ name: 'Too many' }) }), /Delete one/);
  for (const bad of [{ id: 'takeoff', item: 'r1' }, { id: 'takeoff', item: '__proto__', on: true }, { id: '__proto__', item: 'r1', on: true }, {}]) assert.throws(() => s.tick(bad)); assert.throws(() => s.restart({ id: 'nope' }));
});
test('a damaged file costs only what is damaged, and a change that cannot be saved is not kept', () => {
  const dir = tmp(); const file = path.join(dir, 'checklists.json'); fs.writeFileSync(file, JSON.stringify({ own: { c00000001: { ...mine(), rev: 4 }, c00000002: { name: 'No items' }, 'bad id': mine({ name: 'B' }), landing: { ...READY.landing, name: 'Down', rev: 2 } } }));
  assert.deepEqual(Object.keys(new Checklists({ dir }).own).sort(), ['c00000001', 'landing']); assert.equal(new Checklists({ dir }).own.c00000001.rev, 4);
  fs.writeFileSync(file, '{"own":'); const { error } = console; console.error = () => {}; try { const s = new Checklists({ dir }); assert.deepEqual(s.own, {}); s.save({ list: mine() }); } finally { console.error = error; } assert.ok(fs.readdirSync(dir).some((n) => n.includes('unreadable')));
  const { s } = store({ dir: path.join(file, 'not-a-folder') }); assert.throws(() => s.save({ list: mine() })); assert.deepEqual(s.own, {});
  assert.deepEqual(new Checklists({ dir: null }).own, {});
});
test('a file adds lists and never replaces one', () => {
  const a = store().s; const one = a.save({ list: mine() }); a.save({ id: 'combat', rev: 0, list: { ...READY.combat, items: [{ id: 'r1', text: 'Shoot first' }] } }); const file = JSON.parse(JSON.stringify(a.export(null))); assert.equal(file.lists.length, 2); assert.equal(a.export('takeoff').lists[0].name, 'Before takeoff');
  assert.deepEqual(a.import(a.export(one.id)), { added: [], had: 1, ignored: 0 }); const b = store().s; const own = b.save({ list: mine({ items: [{ text: 'Other' }] }) });
  const r = b.import({ ...file, lists: [...file.lists, { name: 'broken' }, null] }); assert.equal(r.added.length, 2); assert.equal(r.ignored, 2); assert.equal(b.own[own.id].items[0].text, 'Other'); assert.deepEqual(Object.values(b.own).map((l) => l.name), ['Mine', 'Mine 2', 'Combat 2']); assert.equal(b.own.combat, undefined, 'the ready-made one is not touched'); assert.equal(b.import(file).had, 2, 'loading it twice adds it once');
  for (const bad of [null, [], {}, { ...file, kind: 'setup' }, { ...file, lists: {} }, { ...file, lists: [] }, { ...file, lists: [null] }, { ...file, version: '1' }, { ...file, lists: Array(30).fill(mine()) }]) assert.throws(() => b.import(bad)); assert.throws(() => b.import({ ...file, lists: Array.from({ length: 19 }, (_, n) => mine({ name: `L${n}`, items: [{ text: `x${n}` }] })) }), /more than/); assert.equal(Object.keys(b.own).length, 3);
});
test('lists are pieces of the board, also one of the player or one that is gone', () => {
  const at = (p, s = 'full', x = 0) => ({ p, s, x, y: 0 }); assert.deepEqual(sizeOf(at('view.list.c12345678')), [4, 4]); assert.deepEqual(sizeOf(at('view.list.takeoff', 'compact')), [4, 2]); assert.equal(sizeOf(at('view.list.__proto__')), null); assert.equal(sizeOf(at('view.list.takeoff', 'fixed')), null);
  const pieces = [at('view.list.c12345678'), at('view.list.now', 'compact', 4)]; assert.deepEqual(checkView({ name: 'V', shape: 'wide', pieces }).pieces, pieces); assert.equal(usable({ shape: 'wide', pieces }).length, 2); assert.throws(() => checkView({ name: 'V', shape: 'wide', pieces: [pieces[0], at('view.list.takeoff', 'full', 2)] }), /same place/); assert.ok(onFoot(pieces));
  setLists(allLists({ c12345678: { name: 'Mine' } })); assert.equal(CATALOGUE.get('view.list.c12345678').label, 'Mine'); assert.ok([...CATALOGUE.values()].some((p) => p.label === 'Mine')); setLists(READY); assert.ok(![...CATALOGUE.keys()].includes('view.list.c12345678')); assert.equal(CATALOGUE.get('view.list.c12345678').label, 'Deleted checklist');
});
test('the piece shows each state in words and says when its list is gone', async () => {
  openPage(); const { checklist, takeLists } = await import('../public/checklists.js'); const text = (id, size, f) => { const p = checklist(id, size); p.update(f); return p.node.querySelectorAll('.ck-none')[0].hidden ? p.node.querySelectorAll('.ck-head')[0].textContent + p.node.querySelectorAll('.ck-list')[0].textContent : p.node.querySelectorAll('.ck-none')[0].textContent; };
  assert.equal(text('c12345678', 'full', null), '', 'not called deleted before the server has said anything'); const doors = idOf('takeoff', 'doors.closed');
  takeLists({ own: {}, ticks: { takeoff: { by: { r1: 'hand' }, seen: [doors] } }, now: 'takeoff' }); assert.equal(text('c12345678', 'full', null), 'This checklist is not on this PC. It was deleted, or the view came from another PC.');
  assert.match(text('takeoff', 'full', null), /1 of 11.*Everyone on boardBy you.*Doors closedNot reported, tap/); assert.match(text('takeoff', 'full', full({ doors: true })), /Doors closedNot any more/); assert.match(text('now', 'view', full()), /Before takeoff/); assert.match(text('takeoff', 'compact', full({ doors: true })), /Doors closedNot any moreThen: /);
});
test('two screens and a paired device share the ticks; a device cannot change a list', async (t) => {
  const mock = await startMock({ start: 30 }); t.after(() => mock.stop()); const app = await startServer({ port: 0, dataDir: tmp() }); t.after(() => app.close());
  const post = async (p, body) => { const r = await fetch(app.url + p, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify(body) }); return { code: r.status, ...await r.json() }; };
  const net = await post('/api/network', { on: true });
  const far = (p, { cookie = '', body } = {}) => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port: net.port, path: p, method: body ? 'POST' : 'GET', headers: { cookie, 'X-Kneeboard': '1' } }, (res) => { let text = ''; const done = () => ok({ code: res.statusCode, text, cookie: res.headers['set-cookie']?.[0].split(';')[0] }); res.on('data', (c) => { text += c; if (/event: checklists\n.*\n\n/.test(text)) { r.destroy(); done(); } }); res.on('end', done); res.on('error', () => {}); }); r.on('error', no); r.end(body && JSON.stringify(body)); });
  const { cookie } = await far(`/join/${net.adding.code}`); const seen = async () => JSON.parse(/event: checklists\ndata: (.*)\n/.exec((await far('/api/stream', { cookie })).text)[1]);
  assert.equal((await far('/api/checklists/tick', { cookie, body: { id: 'takeoff', item: 'r1', on: true } })).code, 200); assert.equal((await seen()).ticks.takeoff.by.r1, 'hand'); assert.equal((await far('/api/checklists/tick', { body: { id: 'takeoff', item: 'r2', on: true } })).code, 401);
  const { id } = await post('/api/checklists', { list: mine() }); assert.equal((await seen()).own[id].name, 'Mine');
  for (const p of ['/api/checklists', '/api/checklists/delete', '/api/checklists/restore', '/api/checklists/order', '/api/checklists/import']) assert.equal((await far(p, { cookie, body: { id } })).code, 403, p); assert.equal((await far(`/api/checklists/export?id=${id}`, { cookie })).code, 403);
  const file = await (await fetch(`${app.url}/api/checklists/export?id=${id}`)).json(); assert.equal(file.lists[0].name, 'Mine'); assert.equal((await post('/api/checklists/import', file)).had, 1); assert.equal((await post('/api/checklists/import', 'x'.repeat(200001))).code, 400); assert.equal((await post('/api/checklists/tick', null)).code, 400);
  await post('/api/connect', { port: mock.port, passphrase: 'demo', remember: false }); for (let i = 0; i < 40 && !(await seen()).now; i++) await wait(100); const s = await seen(); assert.ok(s.ticks.takeoff.seen.includes(idOf('takeoff', 'doors.closed')), 'the game ticks items'); assert.equal((await far('/api/checklists/restart', { cookie, body: { id: 'takeoff' } })).code, 200); assert.deepEqual((await seen()).ticks.takeoff.by, {}); assert.deepEqual(mock.triggered, [], 'nothing was pressed in the game');
});

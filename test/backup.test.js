// Backup and restore: what is in the file, what is refused, and that a restore cut off anywhere leaves whole data.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createZip, openZip } from '../src/zip.js';
import { ABOUT, REPLACED, dayOf, mostFor } from '../src/backup-files.js';
import { confirm, finishRestore, stage } from '../src/backup-restore.js';
import { create } from '../src/backup.js';
import { Setup } from '../src/setup.js';
import { startServer } from '../src/server.js';
import { autoText, placeText } from '../public/backup-page.js';
import { Places } from '../desktop/places.js';
import { relaunchArgs } from '../desktop/settings.js';

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sg-backup-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (is, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(20)) if (await is()) return true; return false; };
const SECRET = 'very-secret-passphrase-42'; const HASH = 'ab'.repeat(32);
const ID = (n) => `20261201-1200${String(n).padStart(2, '0')}-abcdef`;
const session = (n, note = '') => [{ k: 'start', id: ID(n), t: 1764590400000 + n * 1000 }, { k: 'time', t: 1764590401000 + n * 1000, ms: 1000, craft: 'Cutlass Black', contract: null, activity: null }, ...(note ? [{ k: 'note', t: 1, text: note }] : [])].map((r) => `${JSON.stringify(r)}\n`).join('');
const PIC = `${'1'.repeat(32)}.png`; const CLIP = `${'2'.repeat(32)}.mp3`; const picture = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), crypto.randomBytes(300000)]);
const put = (dir, name, data) => { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data)); };
const read = (dir, name) => fs.readFileSync(path.join(dir, name), 'utf8');
const json = (dir, name) => JSON.parse(read(dir, name));
const quiet = async (run) => { const said = []; const was = console.error; console.error = (...a) => said.push(a.join(' ')); try { await run(said); } finally { console.error = was; } return said; };

/** A data folder with something of everything, and with everything that must not get out of it. */
function fill(dir, tag = 'A') {
  const setup = new Setup({}); setup.addCockpit({ name: `Cockpit ${tag}` });
  put(dir, 'config.json', { gamePort: 47113, passphrase: SECRET, setup: setup.all(), network: { on: false, devices: [{ id: 'ab12ab12ab12', name: 'Tablet', hash: HASH, added: Date.now(), seen: Date.now() }] } }); put(dir, 'setup.json', setup.all());
  put(dir, 'checklists.json', { version: 1, own: { c0000000a: { name: `List ${tag}`, fresh: 'craft', items: [{ id: 'i1', text: 'Look out' }], rev: 1 } } });
  put(dir, 'living.json', { strength: 'calm', effects: {} }); put(dir, 'screens.json', { mine: [2, 3], auto: { open: true, close: false }, at: {} });
  put(dir, `logbook/sessions/${ID(1)}.jsonl`, session(1, `Note ${tag}`)); put(dir, `logbook/sessions/${ID(2)}.jsonl`, session(2)); put(dir, `logbook/trash/${ID(3)}.${Date.now()}.jsonl`, session(3));
  put(dir, `art/${PIC}`, picture); put(dir, `voice/${CLIP}`, Buffer.from([0xff, 0xfb, 0x90, 0x00, tag.charCodeAt(0)]));
  put(dir, 'uploads.json', { pictures: [{ file: PIC, kind: 'background', maker: 'all', label: `Mine ${tag}`, width: 1, height: 1, size: 5, added: 1 }], voice: [{ file: CLIP, clip: 'missile', size: 5, added: 1 }], copied: [] });
  for (const n of ['speech/x.wav', 'logs/today.log', 'window/Cookies', 'app.json', 'config.json.unreadable-1', 'config.json.tmp', `art/${PIC}.tmp`, `art/${'3'.repeat(32)}.png`, 'logbook/damaged/x.jsonl', 'logbook/index.json', 'secret.txt']) put(dir, n, `{"passphrase":"${SECRET}"}`);
}
const start = (dataDir, backupHooks = {}, more = {}) => startServer({ port: 0, lanPort: 0, dataDir, version: '0.2.0', backupHooks, ...more });
async function call(app, where, body) {
  const raw = Buffer.isBuffer(body); const r = await fetch(app.url + where, body === undefined ? {} : { method: 'POST', headers: { 'x-kneeboard': '1' }, body: raw ? body : JSON.stringify(body) });
  const data = await r.json(); if (!r.ok) throw Object.assign(new Error(data.error), { status: r.status }); return data;
}
async function saveFrom(app) { const made = await call(app, '/api/backup/make', {}); const r = await fetch(`${app.url}/api/backup/file?id=${made.id}`); assert.equal(r.status, 200); assert.match(r.headers.get('content-disposition'), /star-glass-backup-\d{4}-\d\d-\d\d\.zip/); return Buffer.from(await r.arrayBuffer()); }
async function inside(file) { const z = await openZip(file); const out = {}; try { for (const e of z.entries) { const parts = []; for await (const p of z.read(e)) parts.push(p); out[e.name] = Buffer.concat(parts); } } finally { await z.close(); } return out; }
async function zipOf(files) { const f = path.join(temp(), 'x.zip'); const z = await createZip(f); for (const [name, data] of files) await z.add(name, typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data)); await z.finish(); return f; }
const about = { app: 'Star Glass', kind: 'backup', version: 1, starGlass: '0.2.0', made: '2026-12-28T10:00:00.000Z', counts: {} };
const smallest = [[ABOUT, about], ['config.json', { setup: new Setup({}).all() }]];
/** Everything in a folder as one value: { name: contents }. */
const tree = (dir, only = () => true) => Object.fromEntries(fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.relative(dir, path.join(f.parentPath, f.name)).replaceAll('\\', '/')).filter(only).sort().map((n) => [n, fs.readFileSync(path.join(dir, n), 'latin1')]) : []);

test('a zip holds what was put in it, and other programs can read its check numbers', async () => {
  const big = crypto.randomBytes(3_000_000); const f = await zipOf([['a.txt', 'hello '.repeat(1000)], ['b/c.bin', big], ['empty', '']]);
  const got = await inside(f); assert.equal(got['a.txt'].toString(), 'hello '.repeat(1000)); assert.ok(got['b/c.bin'].equals(big)); assert.equal(got.empty.length, 0); assert.ok(fs.statSync(f).size < 3_010_000);
});

test('a backup has everything of the player and nothing that is private to this PC', async () => {
  const dir = temp(); fill(dir); const app = await start(dir); const bytes = await saveFrom(app);
  const lan = await call(app, '/api/backup'); assert.ok(!JSON.stringify(lan).includes(SECRET)); await app.close();
  const f = path.join(temp(), 'b.zip'); fs.writeFileSync(f, bytes); const got = await inside(f);
  assert.deepEqual(Object.keys(got).filter((n) => !n.includes('trash/')).sort(), [ABOUT, 'art/' + PIC, 'checklists.json', 'config.json', 'living.json', `logbook/sessions/${ID(1)}.jsonl`, `logbook/sessions/${ID(2)}.jsonl`, 'screens.json', 'setup.json', 'uploads.json', 'voice/' + CLIP].sort());
  for (const [name, data] of Object.entries(got)) { assert.ok(mostFor(name) > 0); for (const no of [SECRET, HASH, 'Tablet', 'passphrase', 'network']) assert.ok(!data.includes(no), `${no} in ${name}`); }
  assert.ok(!bytes.includes(SECRET)); assert.ok(got['art/' + PIC].equals(picture)); assert.equal(JSON.parse(got['config.json']).gamePort, 47113);
  const m = JSON.parse(got[ABOUT]); assert.equal(m.app, 'Star Glass'); assert.equal(m.kind, 'backup'); assert.equal(m.version, 1); assert.equal(m.starGlass, '0.2.0'); assert.ok(Date.parse(m.made)); assert.deepEqual(m.counts, { sessions: 2, trash: 1, cockpits: 2, views: 0, checklists: 1, pictures: 1, clips: 1 });
  assert.deepEqual(fs.readdirSync(dir).filter((n) => /\.zip/.test(n)), [], 'the file made for the download is gone');
});

test('a round trip: from one data folder to an empty one, through a restart', async () => {
  const a = temp(); fill(a); let app = await start(a); const want = { setup: await call(app, '/api/setup'), log: await call(app, '/api/logbook'), trash: await call(app, '/api/logbook/trash'), art: await call(app, '/api/uploads'), living: await call(app, '/api/living') }; const bytes = await saveFrom(app); await app.close();
  const b = temp(); let asked = 0; app = await start(b, { restart: () => { asked++; } }); const w = (await call(app, '/api/backup/open', bytes));
  assert.equal(w.counts.sessions, 2); assert.equal(w.ready, false); assert.ok(!fs.existsSync(path.join(b, 'config.json')), 'looking changes nothing');
  await assert.rejects(call(app, '/api/backup/restore', { id: 'other' }), /not open any more/);
  assert.equal((await call(app, '/api/backup/restore', { id: w.id })).waiting.ready, true); assert.equal((await call(app, '/api/logbook')).all, 0, 'not before the restart');
  await call(app, '/api/backup/restart', {}); assert.ok(await until(() => asked === 1)); await app.close();
  app = await start(b); const s = await call(app, '/api/backup'); assert.deepEqual([s.result.ok, s.result.before, s.waiting], [true, null, null]);
  const { setup, log, trash, art, living } = want; assert.deepEqual(await call(app, '/api/setup'), setup); assert.deepEqual(await call(app, '/api/logbook'), { ...log, damaged: 0 }); assert.deepEqual(await call(app, '/api/logbook/trash'), trash); assert.deepEqual(await call(app, '/api/uploads'), art); assert.deepEqual(await call(app, '/api/living'), living);
  assert.ok(Buffer.from(await (await fetch(app.url + art.pictures[0].url)).arrayBuffer()).equals(picture)); assert.deepEqual(new Places(b).mine, [2, 3]);
  assert.equal((await call(app, '/api/backup/seen', {})).result, null); await app.close();
  const c = json(b, 'config.json'); assert.equal(c.gamePort, 47113); assert.equal(c.passphrase, null); assert.deepEqual(c.network.devices, []); assert.ok(!fs.existsSync(path.join(b, 'restore-waiting')));
});

test('what the player chose to see in the logbook goes along, and marks the backup for newer versions only', async () => {
  const a = temp(); fill(a); let app = await start(a); await call(app, '/api/logbook/view', { timeline: { shard: true } }); const want = (await call(app, '/api/logbook')).view; assert.ok(want.timeline.shard);
  const bytes = await saveFrom(app); await app.close(); const f = path.join(temp(), 'b.zip'); fs.writeFileSync(f, bytes); assert.equal(JSON.parse((await inside(f))[ABOUT]).version, 2);
  const b = temp(); app = await start(b); const w = await call(app, '/api/backup/open', bytes); await call(app, '/api/backup/restore', { id: w.id }); await app.close();
  app = await start(b); assert.deepEqual((await call(app, '/api/logbook')).view, want); await app.close();
});

test('a restore keeps the passphrase, the game port and the devices of this PC, and moves the rest aside', async () => {
  const a = temp(); fill(a, 'A'); let app = await start(a); const bytes = await saveFrom(app); await app.close();
  const b = temp(); fill(b, 'B'); const c = json(b, 'config.json'); c.gamePort = 47114; c.passphrase = 'mine-here'; c.network.devices[0].name = 'Phone'; put(b, 'config.json', c); put(b, `logbook/sessions/${ID(9)}.jsonl`, session(9)); put(b, 'alerts.json', { on: true });
  // Connecting to nothing is fine: the port is a made-up one.
  app = await start(b); const w = await call(app, '/api/backup/open', bytes); const s = await call(app, '/api/backup/restore', { id: w.id }); assert.ok(!JSON.stringify(s).includes('mine-here')); await app.close(); app = await start(b); const { result } = await call(app, '/api/backup'); await app.close();
  const now = json(b, 'config.json'); assert.deepEqual([now.gamePort, now.passphrase, now.network.devices[0].name], [47114, 'mine-here', 'Phone']); assert.ok(JSON.stringify(now.setup).includes('Cockpit A')); assert.ok(!JSON.stringify(now).includes('Cockpit B'));
  assert.deepEqual(fs.readdirSync(path.join(b, 'logbook/sessions')).sort(), [`${ID(1)}.jsonl`, `${ID(2)}.jsonl`]); assert.ok(!fs.existsSync(path.join(b, 'alerts.json')), 'what the backup does not have goes back to how it came');
  assert.match(result.before, /^before-restore-\d{4}-\d\d-\d\d-\d{6}$/); const old = path.join(b, result.before);
  assert.match(read(old, `logbook/sessions/${ID(1)}.jsonl`), /Note B/); assert.ok(fs.existsSync(path.join(old, `logbook/sessions/${ID(9)}.jsonl`))); assert.match(read(old, 'config.json'), /Cockpit B/); assert.ok(fs.existsSync(path.join(old, 'alerts.json')));
  assert.ok(!Object.values(tree(old)).some((t) => t.includes('mine-here')), 'no second copy of the passphrase'); assert.equal(read(b, 'secret.txt').length > 0, true); assert.ok(fs.existsSync(path.join(b, 'app.json')));
});

// ---- cut off anywhere --------------------------------------------------------------------------------
class Cut extends Error {}
/** The disk, on which only `n` more changes work. */
const diskWith = (n) => { let left = n; const f = (name) => (...a) => { if (left-- <= 0) throw new Cut('power'); return fs[name](...a); }; return Object.fromEntries(['renameSync', 'writeFileSync', 'rmSync', 'rmdirSync', 'mkdirSync'].map((k) => [k, f(k)])); };
const data = (n) => REPLACED.includes(n.split('/')[0]);
async function prepared() {
  const a = temp(); fill(a, 'A'); const app = await start(a); const bytes = await saveFrom(app); await app.close(); const zip = path.join(temp(), 'a.zip'); fs.writeFileSync(zip, bytes);
  const b = temp(); fill(b, 'B'); put(b, 'alerts.json', { on: true }); const s = await stage(zip, b); confirm(b, s, 1767000000000); return b;
}
const whichOne = (dir) => { const all = tree(dir, data); const t = JSON.stringify([all['config.json'], all['checklists.json'], all['uploads.json'], all[`logbook/sessions/${ID(1)}.jsonl`]]); return (t.match(/(Cockpit|List|Mine|Note) ./g) ?? []).map((x) => x.at(-1)).filter((c) => 'AB'.includes(c)); };

test('a restore that is cut off after any step ends whole at the next start', async () => {
  const from = await prepared(); const good = temp(); fs.cpSync(from, good, { recursive: true }); assert.equal((await finishRestore(good)).ok, true); const want = tree(good, data); const old = fs.readdirSync(good).find((n) => n.startsWith('before-')); const wantOld = tree(path.join(good, old));
  assert.ok(want['config.json'].includes(SECRET)); assert.ok(!want['alerts.json']); assert.ok(wantOld['alerts.json']); let steps = 0;
  for (let n = 0; ; n++) {
    const dir = temp(); fs.cpSync(from, dir, { recursive: true }); let done = true;
    await quiet(async () => { try { await finishRestore(dir, { disk: diskWith(n), pause: 0 }); } catch { done = false; } });
    if (n % 3 === 1 && !done) await quiet(async () => { await finishRestore(dir, { disk: diskWith(2), pause: 0 }).catch(() => {}); }); // and once more during the next start
    await quiet(() => finishRestore(dir)); assert.deepEqual(tree(dir, data), want, `after ${n} steps`); assert.deepEqual(tree(path.join(dir, old)), wantOld, `the old data after ${n} steps`); assert.ok(!fs.existsSync(path.join(dir, 'restore-waiting'))); assert.equal(await finishRestore(dir), null);
    fs.rmSync(dir, { recursive: true }); if (done) { steps = n; break; }
  }
  assert.ok(steps > 25, `${steps} steps were tried`);
});

/** A disk on which one file is held by another program. After `cut` more changes the power goes. */
const heldDisk = (is, cut = Infinity) => { let left = cut; let hit = false; const d = {}; for (const k of ['renameSync', 'writeFileSync', 'rmSync', 'rmdirSync', 'mkdirSync']) d[k] = (...a) => { if (k === 'renameSync' && is(a)) { hit = true; throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); } if (hit && left-- <= 0) throw new Cut('power'); return fs[k](...a); }; return d; };
test('a restore that cannot be finished puts everything back as it was and says why', async () => {
  const from = await prepared(); const before = tree(from, data);
  for (const [what, is] of [['the logbook cannot be moved away', ([a]) => /B|logbook$/.test(path.basename(a)) && !a.includes('restore')], ['the new pictures cannot be moved in', ([a]) => a.endsWith(path.join('new', 'art'))]]) {
    let dir = temp(); fs.cpSync(from, dir, { recursive: true }); let r; const said = await quiet(async () => { r = await finishRestore(dir, { disk: heldDisk(is), pause: 0 }); });
    assert.equal(r.ok, false, what); assert.match(r.why, /Another program/); assert.deepEqual(tree(dir, data), before, what); assert.match(said.join(), /was not put back/); assert.ok(!said.join().includes(dir)); assert.ok(!fs.existsSync(path.join(dir, 'restore-waiting'))); assert.deepEqual(fs.readdirSync(dir).filter((n) => n.startsWith('before-')), []);
    const app = await start(dir); assert.equal((await call(app, '/api/backup')).result.ok, false); await app.close();
    for (let cut = 0; cut < 40; cut++) { // the power also goes while it is going back
      dir = temp(); fs.cpSync(from, dir, { recursive: true }); let ended = true; await quiet(async () => { try { await finishRestore(dir, { disk: heldDisk(is, cut), pause: 0 }); } catch { ended = false; } await finishRestore(dir); });
      const which = whichOne(dir); assert.equal(new Set(which).size, 1, `${what}, ${cut}: ${which}`); assert.equal(which.length >= 4, true); assert.equal(Boolean(tree(dir, data)['alerts.json']), which[0] === 'B', `${what}, ${cut}`); fs.rmSync(dir, { recursive: true }); if (ended) break;
    }
  }
  const dir = temp(); fs.cpSync(from, dir, { recursive: true }); let moved = 0; // nothing can be renamed any more after the third
  await quiet(async () => { await assert.rejects(finishRestore(dir, { disk: { ...fs, renameSync: (a, b) => { if (REPLACED.includes(path.basename(a)) && ++moved > 3) throw Object.assign(new Error('x'), { code: 'EBUSY' }); return fs.renameSync(a, b); } }, pause: 0 }), /Nothing is lost/); await finishRestore(dir); });
  assert.deepEqual(tree(dir, data), before);
});

const oops = (code) => { throw Object.assign(new Error(code), { code }); };
test('a file that is held for a moment is never taken for one that is not there', async () => {
  const from = await prepared(); const before = tree(from, data); const copy = () => { const d = temp(); fs.cpSync(from, d, { recursive: true }); return d; };
  const held = (name, times) => ({ ...fs, readFileSync: (f, ...a) => (path.basename(f) === name && times-- > 0 ? oops('EBUSY') : fs.readFileSync(f, ...a)) });
  // The power goes while the new data moves in, and at the next start something holds the note of how far it was.
  const cutAt = async (dir, name) => { let off = false; const f = (k) => (...a) => { if (k === 'renameSync' && a[1] === path.join(dir, name)) off = true; if (off) throw new Cut('power'); return fs[k](...a); }; await assert.rejects(finishRestore(dir, { pause: 0, disk: Object.fromEntries(['renameSync', 'writeFileSync', 'rmSync', 'rmdirSync', 'mkdirSync'].map((k) => [k, f(k)])) })); };
  for (const name of ['config.json', 'art']) for (const file of ['step', 'ready.json']) {
    const dir = copy(); await quiet(() => cutAt(dir, name)); await assert.rejects(finishRestore(dir, { disk: held(file, 99), pause: 0 }), /Nothing is lost/); assert.ok(fs.existsSync(path.join(dir, 'restore-waiting/ready.json')));
    assert.equal((await finishRestore(dir, { disk: held(file, 2), pause: 0 })).ok, true, `${name}, ${file}`); assert.deepEqual(new Set(whichOne(dir)), new Set('A')); assert.ok(fs.existsSync(path.join(dir, 'art', PIC)));
  }
  let dir = copy(); assert.equal((await finishRestore(dir, { disk: held('config.json', 3), pause: 0 })).ok, true); assert.equal(json(dir, 'config.json').passphrase, SECRET); assert.equal(json(dir, 'config.json').network.devices.length, 1);
  dir = copy(); let r; await quiet(async () => { r = await finishRestore(dir, { disk: held('config.json', 99), pause: 0 }); }); assert.equal(r.ok, false); assert.deepEqual(tree(dir, data), before, 'nothing was touched');
});

test('a full drive does not keep Star Glass from starting', async () => {
  const from = await prepared(); const before = tree(from, data);
  for (let n = 0; n < 6; n++) { const dir = temp(); fs.cpSync(from, dir, { recursive: true }); let left = n; let r; await quiet(async () => { r = await finishRestore(dir, { pause: 0, disk: { ...fs, writeFileSync: (...a) => (left-- > 0 ? fs.writeFileSync(...a) : oops('ENOSPC')) } }); }); assert.ok(r);
    if (!r.ok) assert.deepEqual(tree(dir, data), before, String(n)); else { assert.equal(json(dir, 'config.json').passphrase, SECRET); const old = fs.readdirSync(dir).find((x) => x.startsWith('before-')); const kept = path.join(dir, old, 'config.json'); assert.ok(!fs.existsSync(kept) || !fs.readFileSync(kept, 'utf8').includes(SECRET)); }
    assert.equal(await finishRestore(dir), null); }
});

test('odd contents cannot stop Star Glass or its logbook', async () => {
  const dir = temp(); fill(dir); const odd = (more) => [{ k: 'start', id: ID(7), t: 1764590400000 }, more];
  const s = await stage(await zipOf([...smallest, ['living.json', { strength: { toString: 1 } }], [`art/${PIC}`, '<html>'], [`logbook/sessions/${ID(1)}.jsonl`, session(1)], [`logbook/sessions/${ID(7)}.jsonl`, odd({ k: 'event', t: 1764590400001, text: 'x', what: 'place', name: 5 })]]), dir);
  assert.ok(!s.files.some(([n]) => n.startsWith('art/')), 'what is not a picture is left out'); confirm(dir, s); await quiet(async () => { await finishRestore(dir); const app = await start(dir); const l = await call(app, '/api/logbook'); assert.equal(l.all, 1); assert.equal((await call(app, '/api/living')).strength, 'full'); await app.close(); });
  await assert.rejects(stage(await zipOf([...smallest, ['alerts.json', JSON.stringify({ a: 'x'.repeat(3e6) })]]), dir), /too large/);
});

test('a stage without the word of the player, or that lost a part, changes nothing', async () => {
  const from = await prepared(); const before = tree(from, data); fs.rmSync(path.join(from, 'restore-waiting/new/art', PIC)); let r; await quiet(async () => { r = await finishRestore(from); }); assert.equal(r.ok, false); assert.match(r.why, /missing/); assert.deepEqual(tree(from, data), before);
  const b = await prepared(); const was = tree(b, data); fs.rmSync(path.join(b, 'restore-waiting/ready.json')); assert.equal(await finishRestore(b), null); assert.deepEqual(tree(b, data), was); assert.ok(!fs.existsSync(path.join(b, 'restore-waiting')));
});

test('settings here that cannot be read do not stop a restore, and stay where their passphrase is taken out', async () => {
  const b = await prepared(); put(b, 'config.json', `{"passphrase":"${SECRET}","setup":{`); assert.equal((await finishRestore(b)).ok, true); const c = json(b, 'config.json'); assert.equal(c.passphrase, null); assert.equal(c.gamePort, 47113);
  const old = fs.readdirSync(b).find((n) => n.startsWith('before-')); assert.ok(!Object.values(tree(path.join(b, old))).some((t) => t.includes(SECRET) && t.startsWith('{"passphrase"') && t.endsWith('{'))); assert.equal(fs.readdirSync(b).filter((n) => /^config\.json\.unreadable-\d{5,}/.test(n)).length, 1);
});

test('a backup from an older version goes through the normal upgrade', async () => {
  const put1 = async (files) => { const dir = temp(); fill(dir, 'B'); const s = await stage(await zipOf([[ABOUT, about], ...files]), dir); confirm(dir, s); await finishRestore(dir); const app = await start(dir); const setup = await call(app, '/api/setup'); await app.close(); return setup; };
  const full = new Setup({}); full.addCockpit({ name: 'Miner' }); const all = full.all(); const { screens } = all;
  const older = await put1([['config.json', { footScreen: 3, jobScreen: 4 }]]); assert.equal(older.screens[3].views.foot, 'pilot'); assert.equal(Object.keys(older.cockpits).length, 1); assert.ok(!JSON.stringify(older).includes('Cockpit B'), 'the setup.json from here does not come through');
  const both = await put1([['config.json', { setup: { app: 'Star Glass', kind: 'setup', version: 1, screens, own: {} } }], ['setup.json', all]]); assert.deepEqual(both.cockpits, all.cockpits, 'the copy brings the cockpits back');
  const mine = await put1([['config.json', { setup: all }], ['setup.json', new Setup({}).all()]]); assert.deepEqual(mine.cockpits, all.cockpits, 'the settings themselves go first');
  const first = temp(); const s = await stage(await zipOf([...smallest, ['logbook.json', [{ startedAt: 1700000000000, endedAt: 1700000100000, playedMs: 5000, deaths: 1, ships: {}, places: [], events: [] }]]]), first); confirm(first, s); await finishRestore(first); const app = await start(first); assert.equal((await call(app, '/api/logbook')).all, 1); await app.close();
});

// ---- files that are not right -------------------------------------------------------------------------
/** A zip with whatever is asked for, right or wrong. */
function rawZip(entries, { comment = '', zip64 = false } = {}) {
  const local = []; const central = []; let at = 0;
  for (const e of entries) {
    const plain = Buffer.isBuffer(e.data) ? e.data : Buffer.from(typeof e.data === 'string' ? e.data : JSON.stringify(e.data ?? '')); const body = e.store ? plain : zlib.deflateRawSync(plain); const name = Buffer.from(e.name);
    const h = Buffer.alloc(26); h.writeUInt16LE(20, 0); h.writeUInt16LE(e.flags ?? 0, 2); h.writeUInt16LE(e.method ?? (e.store ? 0 : 8), 4); h.writeUInt32LE(e.crc ?? zlib.crc32(plain), 10); h.writeUInt32LE(body.length, 14); h.writeUInt32LE(e.size ?? plain.length, 18); h.writeUInt16LE(name.length, 22);
    const l = Buffer.alloc(4); l.writeUInt32LE(0x04034b50); const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); h.copy(c, 6); c.writeUInt32LE(e.from ?? at, 42); local.push(l, h, name, body); central.push(c, name); at += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(central); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(zip64 ? 0xffff : entries.length, 8); end.writeUInt16LE(zip64 ? 0xffff : entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(at, 16); end.writeUInt16LE(comment.length, 20);
  return Buffer.concat([...local, cd, end, Buffer.from(comment)]);
}
const ok = smallest.map(([name, d]) => ({ name, data: d }));

test('a file that is not a sound backup is refused in words, and nothing is left of it', async () => {
  const dir = temp(); put(dir, 'config.json', { gamePort: 47113 }); const before = tree(dir); const zeros = Buffer.alloc(30_000_000); const good = rawZip(ok);
  const bad = {
    'not a zip': [Buffer.from('hello'), /not a zip/], empty: [Buffer.alloc(0), /not a zip/], 'cut short': [good.subarray(0, good.length - 40), /not a zip/], 'another zip': [rawZip([{ name: 'photo.jpg', data: 'x' }]), /not a backup/],
    'no settings': [rawZip(ok.slice(0, 1)), /damaged/], 'another kind': [rawZip([{ name: ABOUT, data: { ...about, kind: 'setup' } }, ok[1]]), /not a backup/], later: [rawZip([{ name: ABOUT, data: { ...about, version: 3 } }, ok[1]]), /newer Star Glass/],
    'damaged settings': [rawZip([...ok, { name: 'alerts.json', data: '{"on":' }]), /damaged/], 'settings that are a list': [rawZip([...ok, { name: 'alerts.json', data: '[]' }]), /damaged/], 'wrong check number': [rawZip([...ok, { name: 'living.json', data: '{}', crc: 5 }]), /damaged/],
    encrypted: [rawZip([...ok, { name: 'living.json', data: '{}', flags: 1 }]), /password/], zip64: [rawZip(ok, { zip64: true }), /kind of zip/], 'another way of packing': [rawZip([...ok, { name: 'living.json', data: '{}', method: 12 }]), /kind of zip/],
    'the same name twice': [rawZip([...ok, { name: 'CONFIG.json', data: '{}' }]), /same name/], 'more than was said': [rawZip([...ok, { name: `art/${PIC}`, data: zeros, size: 10 }]), /damaged/], 'less than was said': [rawZip([...ok, { name: 'living.json', data: '{}', size: 500 }]), /damaged/],
    'too large': [rawZip([...ok, { name: `art/${PIC}`, data: zeros, size: 70_000_000 }]), /too large/], 'too large together': [rawZip([...ok, ...Array.from({ length: 40 }, (_, i) => ({ name: `logbook/sessions/${ID(i)}.jsonl`, data: 'x', size: 60_000_000 }))]), /too large/],
    'one lying over another': [rawZip([...ok, { name: 'living.json', data: '{}', from: 0 }]), /damaged/],
  };
  for (const name of ['../evil.json', 'art/../../evil.png', '/etc/passwd', 'C:/evil.json', 'c:evil.json', 'art\\evil.png', `art\\${PIC}`, '..', 'art/evil.png', `art/${PIC}.exe`, 'logbook/index.json', 'app.json', 'window/x', 'config.json ', 'config.json:x', `ART/${PIC}`, 'art/\u0000.png', 'new/', 'evil/']) bad[`the name ${JSON.stringify(name)}`] = [rawZip([...ok, { name, data: '', store: true }]), /does not belong|kind of zip/];
  for (const [what, [bytes, why]] of Object.entries(bad)) { const f = path.join(temp(), 'bad.zip'); fs.writeFileSync(f, bytes); await assert.rejects(stage(f, dir), why, what); assert.deepEqual(tree(dir), before, what); assert.ok(!fs.existsSync(path.join(dir, 'restore-waiting')), what); }
  const app = await start(dir); await quiet(async () => { await assert.rejects(call(app, '/api/backup/open', bad['not a zip'][0]), /not a zip/); await assert.rejects(call(app, '/api/backup/open', bad.later[0]), /newer/); }); assert.deepEqual(fs.readdirSync(dir).filter((n) => /zip|restore/.test(n)), []); await app.close();
});

test('a backup that was packed again by hand works, also with its folder and a comment', async () => {
  const dir = temp(); const again = (top) => rawZip([...(top ? [{ name: top, data: '', store: true }] : []), { name: `${top}logbook/`, data: '', store: true }, { name: `${top}logbook/sessions/`, data: '', store: true }, { name: `${top}logbook/sessions/${ID(1)}.jsonl`, data: session(1) }, ...ok.map((e) => ({ ...e, name: top + e.name })).reverse()], { comment: 'mine' });
  for (const top of ['', 'star-glass-backup-2026-12-29 (1)/']) { const f = path.join(temp(), 'x.zip'); fs.writeFileSync(f, again(top)); const s = await stage(f, dir); assert.equal(s.counts.sessions, 1); assert.ok(s.files.every(([n]) => mostFor(n) > 0)); }
});

// ---- by itself ----------------------------------------------------------------------------------------
/** The part on its own, with a clock. */
function part(dir, more = {}) { let t = new Date(2026, 11, 1, 20).getTime(); const setup = new Setup({}); const f = create({ dataDir: dir, version: '1', setup, config: () => ({ gamePort: 2942 }), saveLogbook: () => {}, backupHooks: { firstMs: 1e8, everyMs: 1e8, now: () => t, ...more } }); return { f, setup, go: (hours) => { t += hours * 3600000; }, api: (name, body = {}) => f.api[name](body) }; }
const DAY = 24;

test('one each day, only after a change, and the newest five are kept', async () => {
  const dir = temp(); const p = part(dir); const here = () => fs.readdirSync(path.join(dir, 'backups')).sort();
  await p.f.auto(); assert.ok(!fs.existsSync(path.join(dir, 'backups')), 'nothing to save yet'); fill(dir); await p.f.auto(); assert.equal(here().length, 1); assert.match(here()[0], /^star-glass-auto-2026-12-01-200000\.zip$/);
  put(dir, `logbook/sessions/${ID(5)}.jsonl`, session(5)); p.go(3); await p.f.auto(); assert.equal(here().length, 1, 'not twice in a day'); p.go(DAY); await p.f.auto(); assert.equal(here().length, 2);
  p.go(DAY); await p.f.auto(); assert.equal(here().length, 2, 'nothing changed'); put(dir, 'backups/star-glass-auto-2020-01-01-000000.zip', 'of another PC'); put(dir, 'backups/holiday.zip', 'x');
  for (let n = 0; n < 6; n++) { p.setup.addCockpit({ name: `C${n}` }); p.go(DAY); await p.f.auto(); }
  const now = here(); assert.ok(now.includes('holiday.zip') && now.includes('star-glass-auto-2020-01-01-000000.zip'), 'only its own are deleted'); assert.equal(now.length, 7); assert.ok(!now.some((n) => n.includes('2026-12-01')));
  const s = await p.api('GET /api/backup'); assert.equal(s.auto.problem, ''); assert.equal(s.auto.last.there, true); assert.equal(s.list.length, 6);
  const w = await p.api('POST /api/backup/look', { name: s.list[0].name }); assert.equal(w.counts.cockpits, 7); assert.equal(w.counts.sessions, 3); await assert.rejects(p.api('POST /api/backup/look', { name: '../config.json' }), /not there/); await p.api('POST /api/backup/cancel');
  await p.f.close(); const q = part(dir); q.go(DAY * 10); assert.equal((await q.api('GET /api/backup')).auto.last.at, s.auto.last.at, 'known after a restart'); await q.f.close();
});

test('without a place to note it no backup is made, and one with a part left out does not push out the last whole one', async () => {
  const dir = temp(); fill(dir); const p = part(dir); const here = () => fs.readdirSync(path.join(dir, 'backups')).sort(); await p.f.auto(); const [first] = here();
  for (let n = 0; n < 7; n++) { put(dir, 'checklists.json', `{"own": ${n}`); p.setup.addCockpit({ name: `D${n}` }); p.go(DAY); await p.f.auto(); }
  assert.equal(here().length, 6); assert.ok(here().includes(first)); const { auto } = await p.api('GET /api/backup'); assert.deepEqual(auto.last.left, ['checklists.json']); assert.match(autoText(auto)[1], /without checklists\.json/);
  const q = part(dir); fs.rmSync(path.join(dir, 'backup.json')); fs.mkdirSync(path.join(dir, 'backup.json')); const n = here().length; await quiet(async () => { for (let i = 0; i < 4; i++) { p.setup.addCockpit({ name: `N${i}` }); p.go(DAY); await p.f.auto(); } }); assert.equal(here().length, n); assert.ok((await p.api('GET /api/backup')).auto.problem); await q.f.close(); await p.f.close();
});

test('off means off, and turning it on shows at once whether it works', async () => {
  const dir = temp(); fill(dir); const p = part(dir); await p.api('POST /api/backup/auto', { on: false }); await p.f.auto(); assert.ok(!fs.existsSync(path.join(dir, 'backups')));
  await p.api('POST /api/backup/auto', { on: true }); assert.ok(await until(async () => { const { auto } = await p.api('GET /api/backup'); return auto.last && !auto.making; })); await assert.rejects(p.api('POST /api/backup/auto', { on: 'yes' }), /on or off/); await p.f.close();
});

test('another folder: a drive that is away is told in words and tried again', async () => {
  const dir = temp(); fill(dir); const drive = path.join(temp(), 'stick'); let pick = drive; const p = part(dir, { chooseFolder: async () => pick }); const state = async () => { await until(async () => !(await p.api('GET /api/backup')).auto.making); return (await p.api('GET /api/backup')).auto; };
  fs.mkdirSync(drive); await p.api('POST /api/backup/folder'); let a = await state(); assert.equal(a.folder, drive); assert.equal(a.own, true); assert.equal(fs.readdirSync(drive).length, 1);
  pick = null; await p.api('POST /api/backup/folder'); assert.equal((await state()).folder, drive, 'closing the window changes nothing'); pick = path.join(dir, 'logbook'); await assert.rejects(p.api('POST /api/backup/folder'), /outside/); pick = dir; await assert.rejects(p.api('POST /api/backup/folder'), /outside/);
  fs.renameSync(drive, `${drive}-away`); p.setup.addCockpit({ name: 'New' }); p.go(DAY);
  const said = await quiet(async () => { await p.f.auto(); await p.f.auto(); }); assert.equal(said.length, 1, 'told once'); assert.match(said[0], /drive/); assert.ok(!said[0].includes(drive)); a = await state(); assert.match(a.problem, /Is the drive connected/); assert.equal(autoText(a)[0], 'bad'); assert.ok(!fs.existsSync(drive));
  fs.renameSync(`${drive}-away`, drive); await p.f.auto(); a = await state(); assert.equal(a.problem, ''); assert.equal(fs.readdirSync(drive).length, 2); await p.api('POST /api/backup/folder', { usual: true }); a = await state(); assert.equal(a.own, false); assert.equal(fs.readdirSync(drive).length, 2, 'what is there stays'); assert.equal(fs.readdirSync(path.join(dir, 'backups')).length, 1); await p.f.close();
  const alone = part(temp()); await assert.rejects(alone.api('POST /api/backup/folder'), /Windows app/); await assert.rejects(async () => alone.api('POST /api/backup/restart'), /start it again/); await alone.f.close();
});

test('what changes or goes away while a backup is made does not spoil it', async () => {
  const dir = temp(); fill(dir); for (let n = 10; n < 50; n++) put(dir, `logbook/sessions/${ID(n)}.jsonl`, session(n)); const file = path.join(dir, 'logbook/sessions', `${ID(49)}.jsonl`);
  const p = part(dir); let going = true; const grow = (async () => { for (let n = 0; going; n++) { fs.appendFileSync(file, `${JSON.stringify({ k: 'event', t: 1764590500000 + n, text: 'Spawned' })}\n`); if (n === 5) fs.renameSync(path.join(dir, 'logbook/sessions', `${ID(40)}.jsonl`), path.join(dir, 'logbook/trash', `${ID(40)}.5.jsonl`)); if (n === 6) fs.unlinkSync(path.join(dir, 'logbook/sessions', `${ID(41)}.jsonl`)); if (n === 7) fs.renameSync(path.join(dir, 'art', PIC), path.join(dir, 'art', `${'9'.repeat(32)}.png`)); if (n === 7) put(dir, 'uploads.json', read(dir, 'uploads.json').replace('1'.repeat(32), '9'.repeat(32))); await new Promise(setImmediate); } })();
  await p.f.auto(); going = false; await grow; const name = fs.readdirSync(path.join(dir, 'backups'))[0]; const got = await inside(path.join(dir, 'backups', name)); const ids = Object.keys(got).filter((n) => n.startsWith('logbook/')).map((n) => n.split('/')[2].slice(0, 22));
  assert.equal(new Set(ids).size, ids.length, 'no session twice'); assert.ok(ids.includes(ID(40))); for (const n of Object.keys(got).filter((x) => x.endsWith('.jsonl'))) assert.ok(got[n].toString().endsWith('}\n'), 'only whole lines');
  for (const e of JSON.parse(got['uploads.json']).pictures) assert.ok(got[`art/${e.file}`], 'every picture in the list is there'); await p.f.close();
});

test('the running session is in the backup up to this moment, and a damaged settings file is left out', async () => {
  const dir = temp(); fill(dir); put(dir, 'alerts.json', '{"on":'); let saved = 0; const f = create({ dataDir: dir, version: '1', setup: new Setup({}), config: () => ({ gamePort: 2942 }), saveLogbook: () => { saved++; fs.appendFileSync(path.join(dir, 'logbook/sessions', `${ID(2)}.jsonl`), '{"k":"note","t":2,"text":"just now"}\n'); }, backupHooks: { firstMs: 1e8 } });
  const made = await f.api['POST /api/backup/make']({}); assert.equal(saved, 1); assert.deepEqual(made.left, ['alerts.json']); const got = await inside(path.join(dir, fs.readdirSync(dir).find((n) => n.endsWith('.zip.tmp')))); assert.match(got[`logbook/sessions/${ID(2)}.jsonl`].toString(), /just now/); assert.ok(!got['alerts.json']);
  await f.close(); assert.deepEqual(fs.readdirSync(dir).filter((n) => n.endsWith('.tmp') && n.startsWith('star')), []);
});

// ---- who may ------------------------------------------------------------------------------------------
test('a paired device can do nothing here, and the demo writes nothing', async () => {
  const dir = temp(); fill(dir); const c = json(dir, 'config.json'); const key = 'k'.repeat(43); c.passphrase = null; c.network.devices[0].hash = crypto.createHash('sha256').update(key).digest('hex'); put(dir, 'config.json', c);
  const app = await start(dir); const net = await call(app, '/api/network', { on: true }); const ask = (method, where) => new Promise((done, fail) => { const r = http.request({ host: '127.0.0.1', port: net.port, path: where, method, headers: { host: `127.0.0.1:${net.port}`, cookie: `starglass=${key}`, 'x-kneeboard': '1' } }, (res) => { res.resume(); done(res.statusCode); }); r.on('error', fail); r.end(method === 'POST' ? '{}' : undefined); });
  assert.equal(await ask('GET', '/api/art'), 200, 'it is a known device'); for (const [m, w] of [['GET', ''], ['GET', '/file?id=1'], ['POST', '/make'], ['POST', '/open'], ['POST', '/auto'], ['POST', '/folder'], ['POST', '/look'], ['POST', '/restore'], ['POST', '/cancel'], ['POST', '/seen'], ['POST', '/restart']]) assert.equal(await ask(m, `/api/backup${w}`), 403, w);
  await app.close();
  const none = temp(); const demo = await startServer({ port: 0, lanPort: 0, demo: true, dataDir: none }); assert.equal((await call(demo, '/api/backup')).demo, true); for (const w of ['make', 'auto', 'folder', 'restore', 'restart', 'seen']) await assert.rejects(call(demo, `/api/backup/${w}`, {}), /demo/); await assert.rejects(call(demo, '/api/backup/open', rawZip(ok)), /demo/); await demo.close(); assert.deepEqual(fs.readdirSync(none), []);
});

test('the page says when a backup would go down with the drive', () => {
  assert.match(placeText({ own: false, folder: 'C:\\x\\backups' }, 'C:\\x', true), /does not help when that drive breaks/); assert.match(placeText({ own: true, folder: 'c:\\OneDrive' }, 'C:\\x', true), /cloud/); assert.doesNotMatch(placeText({ own: true, folder: 'E:\\' }, 'C:\\x', true), /same drive/);
});

test('the Windows app reads the window places again and restarts in the background', () => {
  const dir = temp(); const places = new Places(dir); assert.deepEqual(places.mine, []); put(dir, 'screens.json', { mine: [4] }); places.load(); assert.deepEqual(places.mine, [4]);
  assert.deepEqual(relaunchArgs(['app.exe', '.', '--demo', '--background']), ['.', '--demo', '--background']); assert.match(dayOf(new Date(2026, 0, 2).getTime()), /^2026-01-02$/);
});

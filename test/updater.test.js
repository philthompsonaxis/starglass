// The one-press update, with a made-up GitHub and a made-up installer. Nothing is downloaded or installed here.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterUpdate, createUpdater, download, isInstalled, runInstaller } from '../desktop/updater.js';
import { installerOf } from '../desktop/updates.js';
import { relaunchArgs } from '../desktop/settings.js';
import { startServer } from '../src/server.js';
import { agreeText, stepText } from '../public/update.js';

const BODY = Buffer.alloc(300_000, 'star'); const HASH = createHash('sha256').update(BODY).digest('hex');
const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-update-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const release = (over = {}, tag = 'v2.0.0') => ({ tag_name: tag, body: 'New dials', assets: [{ name: 'other.zip' }, { name: 'Star-Glass-Setup-2.0.0.exe', state: 'uploaded', size: BODY.length, digest: `sha256:${HASH}`, ...over }] });
/** body(signal): the stream of the file. */
const github = (asked = [], { body = () => new Blob([BODY]).stream(), status = 200, told = release() } = {}) => async (url, { signal }) => {
  asked.push(url); return url.startsWith('https://api.github.com/') ? { status: 200, json: async () => told } : { status, body: body(signal) };
};
const make = (t, over = {}) => {
  const dataDir = tmp(t); const log = [];
  const u = createUpdater({ repository: 'a/b', current: '1.0.0', dataDir, installed: true, seen: 5, ask: github(), backup: async () => { log.push('backup'); }, close: async () => { log.push('close'); }, run: async (f) => { log.push(`run ${path.basename(f)} ${fs.readFileSync(f).equals(BODY)}`); }, ...over });
  return { u, dataDir, log, file: path.join(dataDir, 'update', 'Star-Glass-Setup-2.0.0.exe') };
};

test('an installer is offered only with the fingerprint of GitHub, and its address is our own', () => {
  assert.deepEqual(installerOf({ ...release({ browser_download_url: 'https://evil.example/x.exe' }) }, 'a/b'), { version: '2.0.0', name: 'Star-Glass-Setup-2.0.0.exe', size: BODY.length, sha256: HASH, url: 'https://github.com/a/b/releases/download/v2.0.0/Star-Glass-Setup-2.0.0.exe' });
  for (const over of [{ digest: null }, { digest: 'sha256:12' }, { digest: `md5:${HASH}` }, { state: 'starter' }, { size: 0 }, { size: 9e9 }, { size: '5' }, { name: 'Star-Glass-Setup-1.9.0.exe' }]) assert.equal(installerOf(release(over), 'a/b'), null, JSON.stringify(over));
  assert.equal(installerOf({ tag_name: 'v2.0.0' }, 'a/b'), null);
});

test('backup, download, check, install, close: in that order, and only what was offered', async (t) => {
  const asked = []; const { u, dataDir, log } = make(t, { ask: github(asked) });
  assert.throws(() => u.start('2.0.0'), /Check for updates again/);
  const told = await u.check(); assert.deepEqual(told.install, { version: '2.0.0', size: BODY.length }); assert.match(told.detail, /New dials/); assert.equal(asked.length, 1, 'nothing is downloaded yet');
  assert.throws(() => u.start('3.0.0'), /Check for updates again/);
  const { done } = u.start('2.0.0'); assert.throws(() => u.start('2.0.0'), /already/); assert.equal(await done, true);
  assert.deepEqual(log, ['backup', 'run Star-Glass-Setup-2.0.0.exe true', 'close']); assert.equal(asked[1], 'https://github.com/a/b/releases/download/v2.0.0/Star-Glass-Setup-2.0.0.exe');
  assert.deepEqual(afterUpdate(dataDir, '2.0.0'), { ok: true, from: '1.0.0', to: '2.0.0' }); assert.equal(fs.existsSync(path.join(dataDir, 'update')), false); assert.equal(afterUpdate(dataDir, '2.0.0'), null);
});

test('no offer when it is not newer, or this copy was not installed', async (t) => {
  assert.equal((await make(t, { current: '2.0.0' }).u.check()).install, null);
  const bare = await make(t, { installed: false }).u.check(); assert.equal(bare.install, null); assert.equal(bare.page, 'https://github.com/a/b/releases');
  const dir = tmp(t); const exe = path.join(dir, 'Star Glass.exe'); assert.equal(isInstalled(exe, true), false);
  fs.writeFileSync(path.join(dir, 'Uninstall Star Glass.exe'), ''); assert.equal(isInstalled(exe, true), true); assert.equal(isInstalled(exe, false), false);
});

test('a wrong, short, long or broken download is never run', async (t) => {
  t.mock.method(console, 'error', () => {});
  const other = Buffer.from(BODY); other[5] ^= 1; const stream = (b) => () => new Blob([b]).stream();
  const broken = () => new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(10)); c.error(new Error('reset')); } });
  for (const [how, why] of [[{ body: stream(other) }, /damaged or not the right one/], [{ body: stream(BODY.subarray(9)) }, /stopped/], [{ body: stream(Buffer.concat([BODY, BODY])) }, /not the right one/], [{ body: broken }, /stopped/], [{ status: 404 }, /did not give the file/]]) {
    const { u, dataDir, log } = make(t, { ask: github([], how) }); await u.check(); assert.equal(await u.start('2.0.0').done, false);
    assert.match(u.state().problem, why); assert.equal(u.state().step, null); assert.deepEqual(log, ['backup']); assert.deepEqual(fs.readdirSync(path.join(dataDir, 'update')), []);
  }
});

test('a download that stands still ends, and Cancel stops it without a complaint', async (t) => {
  t.mock.method(console, 'error', () => {});
  const never = (signal) => new ReadableStream({ start(c) { c.enqueue(new Uint8Array(10)); signal.addEventListener('abort', () => c.error(signal.reason)); } });
  const slow = make(t, { ask: github([], { body: never }), quiet: 60 }); await slow.u.check(); assert.equal(await slow.u.start('2.0.0').done, false); assert.match(slow.u.state().problem, /stopped/);
  const { u, log } = make(t, { ask: github([], { body: never }) }); await u.check(); const { done } = u.start('2.0.0'); while (!u.state().got) await wait(5);
  u.cancel(); assert.equal(await done, false); assert.equal(u.state().problem, ''); assert.deepEqual(log, ['backup']);
  assert.throws(() => u.start('9.9.9'), /again/); assert.ok(u.start('2.0.0').done, 'it can be tried again'); u.cancel();
});

test('without a backup nothing is downloaded; an installer that Windows stops leaves Star Glass running', async (t) => {
  t.mock.method(console, 'error', () => {}); const asked = [];
  const a = make(t, { ask: github(asked), backup: async () => { throw Object.assign(new Error('x'), { code: 'ENOSPC' }); } }); await a.u.check(); assert.equal(await a.u.start('2.0.0').done, false); assert.match(a.u.state().problem, /not enough room/); assert.equal(asked.length, 1);
  const b = make(t, { run: async () => { throw new Error('blocked'); } }); await b.u.check(); assert.equal(await b.u.start('2.0.0').done, false);
  assert.match(b.u.state().problem, /did not let the installer start/); assert.ok(b.u.state().problem.includes(b.file)); assert.ok(fs.existsSync(b.file)); assert.deepEqual(b.log, ['backup']);
});

test('after an update that did not finish the installer stays for one more start', async (t) => {
  const { u, dataDir, file } = make(t); await u.check(); await u.start('2.0.0').done;
  assert.deepEqual(afterUpdate(dataDir, '1.0.0'), { ok: false, from: '1.0.0', to: '2.0.0' }); assert.ok(fs.existsSync(file)); assert.equal(afterUpdate(dataDir, '1.0.0'), null); assert.equal(fs.existsSync(file), false);
});

test('a file that is no program is refused by Windows, not left hanging', async (t) => {
  const f = path.join(tmp(t), 'x.exe'); fs.writeFileSync(f, 'no program'); await assert.rejects(runInstaller(f));
  assert.deepEqual(relaunchArgs(['a.exe', '--updated', '--demo']), ['--demo', '--background']);
});

test('the server passes it on, and the backup before an update replaces only the last such one', async (t) => {
  const dataDir = tmp(t); let clock = Date.parse('2026-12-29T10:00:00'); const { u } = make(t);
  const app = await startServer({ port: 0, dataDir, updater: u, backupHooks: { now: () => clock } }); t.after(() => app.close());
  const call = async (where, body) => { const r = await fetch(app.url + where, body ? { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify(body) } : {}); return [r.status, await r.json()]; };
  assert.match((await call('/api/updates/install', { version: '2.0.0' }))[1].error, /again/); assert.equal((await call('/api/updates', {}))[1].install.version, '2.0.0');
  assert.equal((await call('/api/updates/install', { version: '2.0.0' }))[1].step, 'backup'); assert.equal((await call('/api/updates'))[1].current, '1.0.0'); assert.equal(app.playing(), false);
  const other = path.join(dataDir, 'backups', 'star-glass-auto-2026-01-01-000000.zip'); fs.mkdirSync(path.dirname(other), { recursive: true }); fs.writeFileSync(other, 'x');
  const one = await app.backupForUpdate(); clock += 60_000; const two = await app.backupForUpdate(); assert.notEqual(one, two);
  assert.deepEqual(fs.readdirSync(path.join(dataDir, 'backups')).sort(), [path.basename(other), two].sort());
});

test('what the player reads', () => {
  const a = { detail: 'Notes', playing: false, install: { size: 105_600_000 } }; assert.match(agreeText(a), /106 MB from GitHub/); assert.doesNotMatch(agreeText(a), /game is running/); assert.match(agreeText({ ...a, playing: true }), /wait for a safe moment/);
  assert.match(stepText({ step: 'download', got: 53e6, size: 106e6 }), /53 MB of 106 MB/); assert.match(stepText({ step: 'download', got: 5, size: 5 }), /Checking/); assert.match(stepText({ step: 'install' }), /comes back by itself/);
});

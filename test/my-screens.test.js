// "Open my screens": the windows of the app, and the file for another Windows computer.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Places, firstPlace, reachable } from '../desktop/places.js';
import { browserOf, screensIn, shortcut } from '../src/shortcut.js';
import { startServer } from '../src/server.js';
import { startDesk } from '../public/cockpits.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'starglass-'));
const EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0';

test('places are kept, and a damaged file only means placing the windows again', () => {
  const dir = path.join(tmp(), 'new'); const p = new Places(dir);
  p.include(3, true); p.include(1, true); p.put(3, { x: -1920, y: 0, width: 1920, height: 1080, full: true });
  p.put(1, { x: 0.5, y: 0, width: 10, height: 10 }); // not a place
  const again = new Places(dir);
  assert.deepEqual(again.mine, [1, 3]);
  assert.deepEqual(again.at, { 3: { x: -1920, y: 0, width: 1920, height: 1080, full: true, max: false } });
  again.include(3, false); assert.deepEqual(new Places(dir).mine, [1]);
  assert.throws(() => p.include(10, true), /list/);
  fs.writeFileSync(path.join(dir, 'screens.json'), '{"mine":[1,');
  assert.deepEqual(new Places(dir).mine, []);
  fs.writeFileSync(path.join(dir, 'screens.json'), 'null');
  assert.deepEqual(new Places(dir).at, {});
  new Places(null).include(1, true); // the demo writes nothing
});

test('the screens on the desk are the ones that open, until the player says no', () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, 'screens.json'), '{"mine":[1,2,3]}'); const p = new Places(dir); // from before the desk counted
  assert.equal(p.setDesk([1, 2, 3, 4]), true); assert.deepEqual(new Places(dir).mine, [1, 2, 3, 4]); assert.equal(p.setDesk([1, 2, 3, 4]), false);
  p.include(4, false); const again = new Places(dir); assert.equal(again.setDesk([1, 2, 3, 4]), false); assert.deepEqual(again.mine, [1, 2, 3], 'unticked stays unticked');
  again.include(7, true); again.setDesk([1, 2, 4]); assert.deepEqual(again.mine, [1, 2, 7], 'off the desk, and one that was opened without being on it');
  again.include(4, true); assert.deepEqual(new Places(dir).mine, [1, 2, 4, 7]);
});

test('the server tells the windows which screens are on the desk', async (t) => {
  const told = []; const app = await startServer({ port: 0, dataDir: tmp(), windowsApp: true, screenWindows: { list: () => ({ mine: [] }), desk: (n) => told.push(n) } }); t.after(() => app.close());
  const res = await fetch(`${app.url}/api/desk`, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify({ desk: startDesk(4) }) });
  assert.equal(res.status, 200, await res.text()); assert.deepEqual(told.at(-1), [1, 2, 3, 4]); assert.deepEqual(app.desk(), [1, 2, 3, 4]);
});

test('a window whose monitor is gone starts on one that is there', () => {
  const main = { x: 0, y: 0, width: 1920, height: 1040 }; const side = { x: 1920, y: -200, width: 800, height: 480 };
  assert.equal(reachable({ x: 1950, y: -190, width: 700, height: 400 }, [main, side]), true);
  assert.equal(reachable({ x: 1950, y: -190, width: 700, height: 400 }, [main]), false);
  for (let n = 1; n <= 9; n++) for (const areas of [[main], [main, side]]) {
    const p = firstPlace(n, areas, main); const a = areas.at(-1);
    assert.ok(p.x >= a.x && p.y >= a.y && p.x + p.width <= a.x + a.width && p.y + p.height <= a.y + a.height, `Screen ${n}`);
  }
});

test('the file holds only what was checked', () => {
  assert.deepEqual(screensIn('3,1,3'), [1, 3]);
  for (const bad of ['', '0', '10', '1;calc', null]) assert.throws(() => screensIn(bad), /Pick/);
  assert.equal(browserOf(EDGE), 'edge'); assert.equal(browserOf(EDGE.replace(/ Edg.*/, '')), 'chrome');
  assert.equal(browserOf('Mozilla/5.0 (Windows NT 10.0) Gecko/20100101 Firefox/140.0'), null); assert.equal(browserOf('Mozilla/5.0 (iPad) Safari'), null);
  assert.throws(() => shortcut({ host: "x'; calc", screens: [1], browser: 'edge' }), /address/);
  const { name, body } = shortcut({ host: '192.168.1.5:4271', screens: [1, 3], browser: 'edge' });
  assert.equal(name, 'star-glass-screens.cmd');
  assert.match(body, /\$site = 'http:\/\/192\.168\.1\.5:4271'\r\n\$screens = @\(1,3\)\r\n\$browser = 'msedge'/);
  assert.doesNotMatch(body, /[^\r]\n|[^\x00-\x7f]/);
});

test('Windows PowerShell can read the file', { skip: process.platform !== 'win32' && 'Windows only' }, () => {
  const file = path.join(tmp(), 'a.cmd'); fs.writeFileSync(file, shortcut({ host: '127.0.0.1:1', screens: [1], browser: 'edge' }).body);
  const { PSModulePath, ...env } = process.env;
  const r = spawnSync('powershell', ['-NoProfile', '-Command', '$e = $null; [void][System.Management.Automation.Language.Parser]::ParseFile($env:SG_FILE, [ref]$null, [ref]$e); $e.Count'], { env: { ...env, SG_FILE: file }, encoding: 'utf8' });
  assert.equal(r.stdout.trim(), '0', r.stdout + r.stderr);
});

test('the server hands out the file, and only the Windows app opens windows', async (t) => {
  const asked = []; const list = () => ({ mine: [2] });
  const app = await startServer({ port: 0, dataDir: tmp(), windowsApp: true, screenWindows: { list, include: (...a) => (asked.push(a), list()), open: (n) => (asked.push(n), list()) } }); t.after(() => app.close());
  const plain = await startServer({ port: 0, dataDir: tmp() }); t.after(() => plain.close());
  const post = (site, where, body) => fetch(site.url + where, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify(body) });
  assert.deepEqual(await (await fetch(`${app.url}/api/my-screens`)).json(), { mine: [2] });
  await post(app, '/api/my-screens', { screen: 2, on: false }); await post(app, '/api/my-screens/open', { screen: 2 }); await post(app, '/api/my-screens/open', {});
  assert.deepEqual(asked, [[2, false], 2, undefined]);
  assert.equal((await post(plain, '/api/my-screens/open', {})).status, 404);
  const file = await fetch(`${plain.url}/api/shortcut?screens=1,2`, { headers: { 'User-Agent': EDGE } });
  assert.match(file.headers.get('content-disposition'), /star-glass-screens\.cmd/); assert.ok((await file.text()).includes(plain.url));
  assert.equal((await fetch(`${plain.url}/api/shortcut?screens=x`, { headers: { 'User-Agent': EDGE } })).status, 400);
});

test('the server remembers how large each window is, and tells every page', async (t) => {
  const dir = tmp(); let app = await startServer({ port: 0, dataDir: dir }); t.after(() => app.close()); const at = app.url;
  const say = (body) => fetch(`${at}/api/seen`, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify(body) }).then((r) => r.status);
  assert.equal(await say({ screen: 2, width: 1024, height: 768 }), 200);
  for (const bad of [{ screen: 0, width: 800, height: 600 }, { screen: 1, width: 1, height: 600 }, { screen: '__proto__', width: 800, height: 600 }, { screen: 1, width: '800', height: 600 }]) assert.equal(await say(bad), 400);
  const first = async (url) => { const stop = new AbortController(); const r = await fetch(`${url}/api/stream`, { signal: stop.signal }); const from = r.body.getReader(); let text = ''; let m; while (!(m = /event: seen\ndata: (.*)\n/.exec(text))) text += Buffer.from((await from.read()).value).toString(); stop.abort(); return JSON.parse(m[1]); };
  assert.deepEqual(await first(at), { sizes: { 2: [1024, 768] }, ship: null }); await app.close();
  app = await startServer({ port: 0, dataDir: dir }); assert.deepEqual(await first(app.url), { sizes: { 2: [1024, 768] }, ship: null }, 'also after a restart');
});

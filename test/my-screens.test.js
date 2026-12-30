// "Open my screens": the windows of the app, and the file for another Windows computer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Places, firstPlace, reachable } from '../desktop/places.js';
import { browserOf, screensIn, shortcut } from '../src/shortcut.js';
import { startServer } from '../src/server.js';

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

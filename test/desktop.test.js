// The parts of the Windows app that need no Electron. Nothing here changes Windows settings.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { checkAbout, contactMissing, installText, loadAbout, UNDECIDED } from '../desktop/about.js';
import { addDevice } from '../desktop/devices.js';
import { commandLine, elevation, isAllowed, readCheck, scriptArgs, scriptFile } from '../desktop/firewall.js';
import { loginItem, saveWelcomed, wasWelcomed, webPort } from '../desktop/settings.js';
import { checkForUpdates, compareVersions, parseVersion, readAnswer, releasesPage } from '../desktop/updates.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = path.join(ROOT, 'tools', 'allow-devices.ps1');
const windows = { skip: process.platform !== 'win32' && 'Windows only' };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'starglass-'));

test('versions are compared by number, and odd tags are not guessed at', () => {
  const order = ['v0.9.9', '1.0.0-alpha', '1.0.0-beta.2', 'v1.0.0-beta.11', '1.0', '1.0.1', 'V1.2', '1.10.0'];
  for (let i = 1; i < order.length; i++) {
    assert.ok(compareVersions(order[i], order[i - 1]) > 0, `${order[i]} > ${order[i - 1]}`);
    assert.ok(compareVersions(order[i - 1], order[i]) < 0);
  }
  assert.equal(compareVersions('v1.0', '1.0.0+build5'), 0);
  for (const odd of ['latest', 'release-1.2.0', '1', '1.2.3.4', '', null, undefined]) assert.equal(parseVersion(odd), null, String(odd));
  assert.equal(compareVersions('nightly', '1.0.0'), null);
});

test('each answer from GitHub has its own message', () => {
  const say = (status, release) => { const { title, detail } = readAnswer(status, release, '1.0.0'); return `${title} ${detail}`; };
  assert.match(say(200, { tag_name: 'v1.1.0', body: 'New dials' }), /Version 1\.1\.0 is available.*New dials/s);
  assert.match(say(200, { tag_name: 'v1.1.0', body: null }), /no notes/);
  assert.match(say(200, { tag_name: 'v1.0.0' }), /latest version/);
  assert.match(say(200, { tag_name: 'v0.9.0' }), /latest version/);
  assert.match(say(200, { tag_name: 'nightly' }), /cannot tell/);
  assert.match(say(404), /not been released.*private/);
  assert.match(say(403), /in an hour/);
  assert.match(say(500), /did not work/);
  assert.match(say(200, null), /did not work/);
  assert.ok(say(200, { tag_name: 'v2.0.0', body: 'x'.repeat(9000) }).length < 1400, 'long notes are cut');
});

test('the update check sends one plain request and survives being offline', async () => {
  const sent = [];
  const ask = async (url, options) => { sent.push([url, options.headers]); return { status: 200, json: async () => ({ tag_name: 'v2.0.0', body: 'Notes' }) }; };
  assert.match((await checkForUpdates('a/b', '1.0.0', { ask })).title, /2\.0\.0/);
  assert.deepEqual(sent, [['https://api.github.com/repos/a/b/releases/latest', { 'User-Agent': 'Star-Glass', Accept: 'application/vnd.github+json' }]]);
  assert.match((await checkForUpdates('a/b', '1.0.0', { ask: async () => { throw new TypeError('fetch failed'); } })).title, /could not be reached/);
  // AbortSignal.timeout alone does not keep Node running, so something else has to.
  const awake = setInterval(() => {}, 1000);
  const never = (_url, { signal }) => new Promise((_ok, no) => signal.addEventListener('abort', () => no(signal.reason)));
  assert.match((await checkForUpdates('a/b', '1.0.0', { ask: never, timeout: 20 })).title, /could not be reached/);
  clearInterval(awake);
  assert.match((await checkForUpdates('a/b', '1.0.0', { ask: async () => ({ status: 200, json: async () => { throw new Error('not JSON'); } }) })).title, /did not work/);
  assert.equal(releasesPage('a/b'), 'https://github.com/a/b/releases');
});

test('about.json is complete, and an unset contact is noticed', () => {
  const about = loadAbout();
  assert.equal(contactMissing({ ...about, contact: UNDECIDED }), true);
  assert.equal(contactMissing({ ...about, contact: 'help@example.org' }), false);
  const text = installText(about);
  for (const part of [about.contact, about.license, about.unofficial, ...about.does, ...about.limits, ...about.data, 'Uninstalling leaves that folder alone']) assert.ok(text.includes(part), part);
  assert.throws(() => checkAbout({ ...about, contact: ' ' }), /contact/);
  assert.throws(() => checkAbout({ ...about, repository: 'https://example.org' }), /owner\/name/);
  assert.throws(() => checkAbout({ ...about, limits: [] }), /limits/);
  for (const donate of ['https://example.org/x', 'file:///C:/x.exe', undefined]) assert.throws(() => checkAbout({ ...about, donate }), /donation/);
  for (const must of [/voluntary/, /Phil Thompson/, /neither collects nor endorses/, /no benefits/]) assert.match(about.donations, must, 'the terms of the game ask for this');
});

test('the license is the unchanged GNU GPL version 3, with the exception the telemetry files need', () => {
  const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8').replaceAll('\r\n', '\n');
  assert.equal(createHash('sha256').update(read('LICENSE')).digest('hex'), '3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986');
  assert.match(read('LICENSE-EXCEPTION.md'), /Additional permission under GNU GPL version 3 section 7/);
  assert.equal(JSON.parse(read('package.json')).license, 'GPL-3.0-only');
});

test('ports, the sign-in entry and the first window', () => {
  assert.equal(webPort({}), 4270);
  assert.equal(webPort({ KNEEBOARD_PORT: '5000' }), 5000);
  for (const bad of ['80', '65535', '5000.5', 'x']) assert.throws(() => webPort({ KNEEBOARD_PORT: bad }), /between/);
  assert.deepEqual(loginItem('C:\\Apps\\Star Glass.exe'), { name: 'Star Glass', path: 'C:\\Apps\\Star Glass.exe', args: ['--background'] });
  const dir = path.join(tmp(), 'new');
  assert.equal(wasWelcomed(dir, 1), false);
  saveWelcomed(dir, 1);
  assert.equal(wasWelcomed(dir, 1), true);
  assert.equal(wasWelcomed(dir, 2), false, 'a new text is shown again');
});

test('the firewall script gets only checked values', () => {
  const good = { mode: 'add', port: 5001, program: 'C:\\My Apps\\Star Glass.exe', script: 'C:\\My Apps\\tools\\allow-devices.ps1' };
  assert.equal(commandLine(scriptArgs(good)), '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "C:\\My Apps\\tools\\allow-devices.ps1" -Mode add -Port 5001 -Program "C:\\My Apps\\Star Glass.exe" -Unattended');
  assert.equal(scriptArgs({ ...good, turnOffBlocks: true }).at(-1), '-TurnOffBlocks');
  for (const port of [80, 70000, '5001', NaN, 5001.5]) assert.throws(() => scriptArgs({ ...good, port }), /port/);
  assert.throws(() => scriptArgs({ ...good, mode: 'add; calc' }), /Unknown/);
  assert.throws(() => scriptArgs({ ...good, program: 'C:\\a" -Mode remove "' }), /path/);
  const { args, env } = elevation(good);
  assert.ok(!args.join(' ').includes('My Apps') && env.SG_ARGS.includes('My Apps'), 'paths are passed as data, not as code');
  assert.equal(scriptFile('C:\\x\\resources\\app.asar\\tools\\a.ps1'), 'C:\\x\\resources\\app.asar.unpacked\\tools\\a.ps1');
  assert.deepEqual(readCheck('{"port":4271,"blocked":["node"]}\r\n'), { port: 4271, blocked: ['node'] });
  assert.equal(readCheck('an error'), null);
  assert.equal(isAllowed({ port: 4271, blocked: [] }, 4271), true);
  assert.equal(isAllowed({ port: 4271, blocked: [] }, 5001), false, 'a rule for another port does not help');
  assert.equal(isAllowed({ port: 4271, blocked: ['x'] }, 4271), false);
});

/** Runs the script with every firewall command replaced, so no real rule is read or changed. */
function dryRun(options, { rule = null, blocked = false } = {}) {
  const stubs = `
    $global:rule = ${rule ? `@{ Kind = 'rule'; Enabled = 'True'; Action = 'Allow'; Port = ${rule} }` : '$null'}
    $global:block = @{ Kind = 'block'; DisplayName = 'Star Glass block'; Enabled = 'True'; Action = 'Block'; Direction = 'Inbound'; Profile = 'Private' }
    function global:Get-NetFirewallRule { param($DisplayName, [Parameter(ValueFromPipeline)]$In) process { if ($DisplayName) { if ($global:rule) { [pscustomobject]$global:rule } } elseif ($In) { [pscustomobject]$global:block } } }
    function global:Get-NetFirewallApplicationFilter { param($Program, $ErrorAction) Write-Host "looked for $Program"; if (${blocked ? '$true' : '$false'}) { 'filter' } }
    function global:Get-NetFirewallPortFilter { param([Parameter(ValueFromPipeline)]$In) process { @{ LocalPort = "$($In.Port)" } } }
    function global:New-NetFirewallRule { param($DisplayName, $Direction, $Action, $Protocol, $LocalPort, $Profile, $RemoteAddress) Write-Host "NEW $Direction $Action $Protocol $LocalPort $Profile $RemoteAddress" }
    function global:Remove-NetFirewallRule { param([Parameter(ValueFromPipeline)]$In) process { Write-Host "REMOVE $($In.Kind)" } }
    function global:Disable-NetFirewallRule { param([Parameter(ValueFromPipeline)]$In) process { Write-Host "DISABLE $($In.DisplayName)" } }
    function global:Get-NetConnectionProfile { }
    $ErrorActionPreference = 'Stop'; & $env:SG_SCRIPT ${options}; exit $LASTEXITCODE`;
  const { PSModulePath, ...env } = process.env;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', stubs], { env: { ...env, SG_SCRIPT: SCRIPT }, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
}

test('the firewall script adds, checks and removes the right rule', windows, () => {
  const exe = "-Program 'C:\\x\\Star Glass.exe' -Unattended";
  const add = dryRun(`-Mode add -Port 5001 ${exe}`, { rule: 4271, blocked: true });
  assert.equal(add.code, 0, add.out);
  assert.match(add.out, /REMOVE rule[\s\S]*NEW Inbound Allow TCP 5001 Private LocalSubnet/);
  assert.match(add.out, /looked for C:\\x\\Star Glass\.exe/);
  assert.doesNotMatch(add.out, /DISABLE/, 'a block rule is turned off only when asked');
  assert.match(dryRun(`-Mode add -Port 5001 ${exe} -TurnOffBlocks`, { blocked: true }).out, /DISABLE Star Glass block/);

  const check = dryRun(`-Mode check ${exe}`, { rule: 4271, blocked: true });
  assert.deepEqual(readCheck(check.out.trim().split(/\r?\n/).at(-1)), { port: 4271, blocked: ['Star Glass block'] });
  assert.doesNotMatch(check.out, /NEW|REMOVE|DISABLE/, 'checking changes nothing');

  const remove = dryRun('remove', { rule: 4271 });
  assert.match(remove.out, /REMOVE rule/); assert.doesNotMatch(remove.out, /NEW/);
  assert.match(dryRun('').out, /NEW Inbound Allow TCP 4271[\s\S]*Programs\\Star Glass\\Star Glass\.exe/, 'started by hand, it looks for the installed app too');
  for (const bad of ['-Port 80', '-Port 70000', '-Port x', '-Mode open']) { const r = dryRun(bad); assert.doesNotMatch(r.out, /NEW|REMOVE/, bad); assert.notEqual(r.code, 0, bad); }
});

test('Add a device: firewall before the network opens, and nothing happens without a yes', async () => {
  const run = async ({ on = false, found = { port: 0, blocked: [] }, answers, home = true, allowed = true }) => {
    const did = [];
    const state = { on, port: 5001, adding: { code: 'ABCD2345' }, addresses: home ? [{ address: '192.168.1.5', name: 'Wi-Fi', public: false }] : [] };
    const opens = await addDevice({
      call: async (where, body) => { if (body) did.push(where); return state; },
      ask: async (q) => { did.push(q.title); return answers.shift(); },
      tell: async (m) => { did.push(m.title); },
      check: async (port) => { did.push(`check ${port}`); return found; },
      allow: async (port, blocks) => { did.push(`allow ${port} ${blocks}`); return allowed; },
    });
    return { did: did.join(' | '), opens };
  };
  assert.deepEqual(await run({ answers: [false] }), { did: 'Let devices on your home network use Star Glass?', opens: false });
  assert.match((await run({ answers: [true, true, true] })).did, /check 5001 \| Allow devices.* \| allow 5001 false \| \/api\/network \| Code: ABCD-2345/);
  assert.doesNotMatch((await run({ answers: [true, false, true] })).did, /allow 5001/);
  assert.match((await run({ on: true, found: { port: 5001, blocked: ['x'] }, answers: [true, false] })).did, /allow 5001 true \| \/api\/network\/add/);
  assert.equal((await run({ on: true, found: { port: 5001, blocked: [] }, answers: [false] })).did, 'check 5001 | /api/network/add | Code: ABCD-2345');
  assert.equal((await run({ on: true, found: null, answers: [true] })).opens, true, 'an unreadable firewall does not stop it');
  assert.match((await run({ answers: [true, true, true], allowed: false })).did, /was not changed/);
  assert.match((await run({ on: true, home: false, found: null, answers: [] })).did, /not on a home network/);
});

test('start.bat installs libraries again only when they changed', windows, () => {
  const dir = tmp();
  const write = (name, text) => fs.writeFileSync(path.join(dir, name), text);
  fs.copyFileSync(path.join(ROOT, 'start.bat'), path.join(dir, 'start.bat'));
  write('node.cmd', '@echo RUN\r\n');
  write('npm.cmd', '@echo INSTALL %*\r\n@if not exist node_modules mkdir node_modules\r\n@exit /b 0\r\n');
  write('package-lock.json', '{"v":1}');
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== 'path'));
  const start = () => spawnSync('cmd.exe', ['/d', '/c', 'start.bat'], { cwd: dir, encoding: 'utf8', input: '\r\n', env: { ...env, Path: `${dir};${process.env.SystemRoot}\\System32` } }).stdout;
  fs.mkdirSync(path.join(dir, 'node_modules')); // left by a version that kept no copy
  assert.match(start(), /INSTALL ci --omit=dev[\s\S]*RUN/);
  assert.doesNotMatch(start(), /INSTALL/);
  write('package-lock.json', '{"v":2}');
  assert.match(start(), /INSTALL[\s\S]*RUN/);
  write('npm.cmd', '@exit /b 1\r\n');
  write('package-lock.json', '{"v":3}');
  const failed = start();
  assert.match(failed, /did not finish/); assert.doesNotMatch(failed, /RUN/);
  assert.equal(fs.existsSync(path.join(dir, 'node_modules')), false, 'the next start tries again');
});

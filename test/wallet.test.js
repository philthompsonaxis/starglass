// A paired device holds the balance and the player's name only while its view shows the balance.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../src/server.js';

/** Reads the event stream until it holds this many frames. Resolves with its events as [name, data]. */
const stream = (port, address, cookie = '', frames = 3) => new Promise((ok, no) => {
  const r = http.get({ host: '127.0.0.1', port, path: address, headers: { cookie } }, (res) => {
    let text = '';
    res.on('error', () => {});
    res.on('data', (c) => {
      text += c;
      const events = [...text.matchAll(/event: (\w+)\ndata: (.*)\n\n/g)].map((m) => [m[1], JSON.parse(m[2])]);
      if (events.filter(([name]) => name === 'frame').length >= frames && events.filter(([name]) => name === 'session').length > 1) { r.destroy(); ok(events); }
    });
  });
  r.on('error', no);
});

test('balance and name reach a device only on request, and the PC always has them', async (t) => {
  const app = await startServer({ port: 0, demo: true, demoStart: 30, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'starglass-')) });
  t.after(() => app.close());
  const n = await (await fetch(`${app.url}/api/network`, { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: '{"on":true}' })).json();
  const joined = await fetch(`http://127.0.0.1:${n.port}/join/${n.adding.code}`, { redirect: 'manual' });
  const cookie = joined.headers.get('set-cookie').split(';')[0];
  const frames = (events) => events.filter(([name]) => name === 'frame').map(([, r]) => r);
  const [power, wallet, own] = await Promise.all([stream(n.port, '/api/stream', cookie), stream(n.port, '/api/stream?wallet=1', cookie), stream(new URL(app.url).port, '/api/stream')]);
  const text = JSON.stringify(power);
  assert.ok(!text.includes('DemoPilot') && !text.includes('1284500'), 'nowhere in any event');
  for (const r of frames(power)) { assert.equal(r.me.balance, null); assert.equal(r.me.name, null); assert.ok(r.vehicle.speed != null && r.contract.title); }
  for (const r of [...frames(wallet), ...frames(own)]) { assert.equal(r.me.balance, 1284500); assert.equal(r.me.name, 'DemoPilot'); }
  assert.equal(wallet.filter(([name]) => name === 'session').at(-1)[1].current.uecEnd, 1284500);
});

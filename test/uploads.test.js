// Uploaded pictures and voice clips: src/uploads.js and public/art.js. All pictures here are made by the test.
import './lib/tidy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { Uploads, uploadsApi, uploadsRaw, readPicture, soundType } from '../src/uploads.js';
import { KINDS, CLIPS, PICTURE_MAX, CLIP_MAX, artFor, customFrame, builtInFrame, frameLayout, sizeProblem } from '../public/art.js';
import { inUse, otherWay } from '../public/uploads.js';
import { THEMES } from '../public/themes.js';

const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'starglass-uploads-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const le32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };

// ---- test pictures ----
const chunk = (type, data = Buffer.alloc(0)) => Buffer.concat([u32(data.length), Buffer.from(type), data, u32(0)]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const png = (w, h, extra = []) => Buffer.concat([PNG, chunk('IHDR', Buffer.concat([u32(w), u32(h), Buffer.from([1, 0, 0, 0, 0])])), ...extra, chunk('IDAT', zlib.deflateSync(Buffer.alloc(64))), chunk('IEND')]);
const segment = (marker, data) => Buffer.concat([Buffer.from([0xff, marker]), u16(data.length + 2), data]);
const exif = (turn) => segment(0xe1, Buffer.concat([Buffer.from('Exif\0\0MM\0*'), u32(8), u16(1), u16(0x112), u16(3), u32(1), u16(turn), u16(0)]));
const jpg = (w, h, { sof = 0xc0, before = [], end = [0xff, 0xd9] } = {}) => Buffer.concat([Buffer.from([0xff, 0xd8]), ...before, segment(sof, Buffer.concat([Buffer.from([8]), u16(h), u16(w), Buffer.from([1, 1, 0x11, 0])])), segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([1, 2, 3, ...end])]);
const riff = (...parts) => { const body = Buffer.concat([Buffer.from('WEBP'), ...parts]); return Buffer.concat([Buffer.from('RIFF'), le32(body.length), body]); };
const part = (type, data) => Buffer.concat([Buffer.from(type), le32(data.length), data, Buffer.alloc(data.length % 2)]);
const vp8 = (w, h) => part('VP8 ', Buffer.from([0x90, 1, 0, 0x9d, 1, 0x2a, w & 255, w >> 8, h & 255, h >> 8, 0, 0]));
const vp8l = (w, h) => part('VP8L', Buffer.concat([Buffer.from([0x2f]), le32((w - 1) | (h - 1) << 14)]));
const vp8x = (w, h, flags = 0) => part('VP8X', Buffer.from([flags, 0, 0, 0, (w - 1) & 255, (w - 1) >> 8, 0, (h - 1) & 255, (h - 1) >> 8, 0]));

const MP3 = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x00]), Buffer.alloc(413)]);
const tagged = Buffer.concat([Buffer.from('ID3\x04\0\0\0\0\0\x05hello'), MP3]);
const WAV = Buffer.concat([Buffer.from('RIFF'), le32(36), Buffer.from('WAVEfmt '), Buffer.alloc(28)]);
const M4A = Buffer.concat([u32(20), Buffer.from('ftypM4A '), Buffer.alloc(8)]);
const OGG = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(24)]);
const BG = { kind: 'background', maker: 'all', label: 'Sky' };

test('sizes are read from every kind of picture', () => {
  const cases = { png: png(2560, 1600), 'baseline jpg': jpg(2560, 1600), 'progressive jpg': jpg(2560, 1600, { sof: 0xc2 }), 'lossy webp': riff(vp8(2560, 1600)), 'lossless webp': riff(vp8l(2560, 1600)), 'webp with extras': riff(vp8x(2560, 1600), part('ICCP', Buffer.alloc(3)), vp8(2560, 1600)) };
  for (const [name, file] of Object.entries(cases)) { const { width, height } = readPicture(file); assert.deepEqual([width, height], [2560, 1600], name); }
  const real = readPicture(fs.readFileSync(new URL('../public/frames/drake.webp', import.meta.url)));
  assert.deepEqual([real.width, real.height, real.type], [1536, 1006, 'webp']);
  assert.equal(readPicture(fs.readFileSync(new URL('../public/touch-icon.png', import.meta.url))).type, 'png');
  // a camera picture that is turned when shown has the turned size
  assert.equal(readPicture(jpg(2560, 1600, { before: [exif(6)] })).width, 1600);
  assert.equal(readPicture(jpg(2560, 1600, { before: [exif(3)] })).width, 2560);
});

test('cut short and hostile files give a clean message at every length', () => {
  const files = [png(2560, 1600), jpg(2560, 1600, { before: [exif(6)] }), riff(vp8(2560, 1600)), riff(vp8l(2560, 1600)), riff(vp8x(2560, 1600), vp8(2560, 1600))];
  for (const file of files) for (let n = 0; n < file.length; n++) {
    assert.throws(() => readPicture(file.subarray(0, n)), (err) => err.constructor.name !== 'RangeError' && /damaged or incomplete|not a PNG/.test(err.message), `${n} of ${file.length}`);
  }
  // every byte damaged in turn: any answer is fine except a crash of the reader itself
  for (const file of files) for (let i = 0; i < file.length; i++) for (const v of [0, 0x7f, 0xff]) {
    const bad = Buffer.from(file); bad[i] = v;
    try { readPicture(bad); } catch (err) { assert.match(err.message, /damaged or incomplete|not a PNG|Browsers cannot show/); }
  }
  const start = Date.now();
  const long = [
    Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(PICTURE_MAX - 2, 0xff)]),
    Buffer.concat([PNG, chunk('IHDR', Buffer.concat([u32(1), u32(1), Buffer.alloc(5)])), Buffer.alloc(PICTURE_MAX - 33)]),
    riff(Buffer.alloc(PICTURE_MAX - 12)),
  ];
  for (const file of long) assert.throws(() => readPicture(file), /damaged or incomplete/);
  assert.ok(Date.now() - start < 3000, 'no hang');
  assert.throws(() => readPicture(png(0, 1600)), /damaged/);
  assert.throws(() => readPicture(jpg(2560, 1600, { sof: 0xc3 })), /Browsers cannot show/);
  assert.throws(() => readPicture(riff(vp8x(2560, 1600), vp8(16, 16))), /damaged/); // two different sizes
});

test('only pictures that follow the standard are saved, and the message says what is wrong', (t) => {
  const dir = tmp(t); const up = new Uploads(dir);
  const refuse = (body, about, text) => assert.throws(() => up.addPicture(body, { ...BG, ...about }), text);
  refuse(png(1920, 1080), {}, /1920 x 1080.*exactly 2560 x 1600/);
  refuse(png(1600, 2560), {}, /right size for: Upright background/);
  refuse(png(3072, 2011), { kind: 'frame' }, /3072 x 2011.*3072 x 2012/);
  refuse(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2560" height="1600"/>'), {}, /not a PNG, JPG or WebP/);
  refuse(Buffer.from('GIF89a'), {}, /not a PNG/);
  refuse(Buffer.alloc(0), {}, /not a PNG/);
  refuse(Buffer.concat([png(2560, 1600), Buffer.alloc(PICTURE_MAX)]), {}, /10\.1 MB.*10 MB/);
  refuse(png(2560, 1600, [chunk('acTL', Buffer.alloc(8))]), {}, /Moving/);
  refuse(riff(vp8x(2560, 1600, 2)), {}, /Moving/);
  for (const kind of ['legacy', '__proto__', 'constructor', undefined]) refuse(png(2560, 1600), { kind }, /Choose what/);
  for (const maker of ['__proto__', 'toString', '', '../x', undefined]) refuse(png(2560, 1600), { maker }, /Choose a maker/);
  assert.deepEqual(fs.readdirSync(dir), [], 'nothing written for a refused file');

  for (const [kind, k] of Object.entries(KINDS)) up.addPicture(jpg(k.width, k.height), { kind, maker: 'DRAK', label: '../../<b>a</b>\0\n' });
  assert.equal(up.list().pictures.length, 3);
  assert.equal(up.list().pictures[0].label, '../../<b>a</b>');
  for (const f of fs.readdirSync(path.join(dir, 'art'))) assert.match(f, /^[0-9a-f]{32}\.jpg$/);
});

test('list, replace and delete, also after a restart', (t) => {
  const dir = tmp(t); const up = new Uploads(dir); let changes = 0; up.onChange = () => { changes++; };
  const first = up.addPicture(png(2560, 1600), BG);
  const second = up.addPicture(jpg(2560, 1600), { ...BG, label: '' });
  assert.equal(up.list().pictures.length, 1); assert.equal(second.label, 'Background');
  assert.equal(up.fileFor(first.url), null); assert.equal(fs.readdirSync(path.join(dir, 'art')).length, 1);
  const clip = up.addVoice(MP3, { clip: 'missile' });
  assert.deepEqual(up.voiceList(), ['missile.mp3']);
  up.addVoice(WAV, { clip: 'missile' }); assert.deepEqual(up.voiceList(), ['missile.wav']);

  const again = new Uploads(dir);
  assert.deepEqual(again.list(), up.list());
  assert.deepEqual(again.publicList(), [{ kind: 'background', maker: 'all', url: second.url }]);
  assert.throws(() => again.remove(clip.id), /no longer in the list/);
  for (const id of [undefined, '', '../uploads.json', {}]) assert.throws(() => again.remove(id), /no longer/);
  again.remove(second.id); again.remove(again.list().voice[0].id);
  assert.deepEqual(new Uploads(dir).list(), { pictures: [], voice: [] });
  assert.deepEqual([...fs.readdirSync(path.join(dir, 'art')), ...fs.readdirSync(path.join(dir, 'voice'))], []);
  assert.equal(changes, 4);
});

test('a failed save keeps the picture that was there', (t) => {
  const dir = tmp(t); const up = new Uploads(dir); const first = up.addPicture(png(2560, 1600), BG);
  fs.mkdirSync(path.join(dir, 'uploads.json.tmp')); // the list can no longer be written
  assert.throws(() => up.addPicture(jpg(2560, 1600), BG));
  assert.throws(() => up.remove(first.id));
  assert.ok(up.fileFor(first.url)); assert.equal(fs.readdirSync(path.join(dir, 'art')).length, 1);
});

test('only files in the list can be reached', (t) => {
  const dir = tmp(t); fs.writeFileSync(path.join(dir, 'config.json'), '{"passphrase":"secret"}');
  const up = new Uploads(dir); const { url } = up.addPicture(png(2560, 1600), BG); up.addVoice(M4A, { clip: 'temperature-low' });
  assert.deepEqual(up.fileFor(url), { file: path.join(dir, url), type: 'image/png' });
  assert.equal(up.fileFor('/voice/temperature-low.m4a').type, 'audio/mp4');
  fs.writeFileSync(path.join(dir, 'art', 'stray.png'), 'x');
  for (const p of ['/art/', '/art', '/art/stray.png', '/art/../config.json', '/art/..%2fconfig.json', '/art/..\\config.json', '/voice/../art/stray.png', '/uploads.json', '/art//config.json', `${url}/`, `${url}\0`, `${url}.tmp`, `/voice/${url.slice(5)}`, '/voice/missile.mp3', '/voice/temperature-low.mp3', '/art/constructor', '//art/x', '']) assert.equal(up.fileFor(p), null, p);
  fs.rmSync(path.join(dir, url)); assert.equal(up.fileFor(url), null, 'deleted by hand');
  // a list edited by hand cannot point elsewhere
  fs.writeFileSync(path.join(dir, 'uploads.json'), JSON.stringify({ pictures: [{ file: '../config.json', kind: 'frame', maker: 'all' }, null, 5], voice: [{ file: '../../x.mp3', clip: 'hull' }] }));
  assert.deepEqual(new Uploads(dir).list(), { pictures: [], voice: [] });
});

test('an unreadable list is kept aside', (t) => {
  const dir = tmp(t); fs.writeFileSync(path.join(dir, 'uploads.json'), '{"pic'); t.mock.method(console, 'error', () => {});
  assert.deepEqual(new Uploads(dir).publicList(), []);
  assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('uploads.json.unreadable-')));
});

test('voice clips are judged by content', (t) => {
  const up = new Uploads(tmp(t));
  assert.deepEqual([MP3, tagged, WAV, OGG, M4A].map(soundType), ['mp3', 'mp3', 'wav', 'ogg', 'm4a']);
  const heic = Buffer.concat([u32(20), Buffer.from('ftypheic'), Buffer.alloc(8)]);
  for (const b of [Buffer.alloc(0), Buffer.from('ID3'), Buffer.from('MZ program'), png(1, 1), heic, Buffer.from([0xff, 0xf1, 0x50, 0x80]), Buffer.concat([tagged.subarray(0, 15), Buffer.from('fLaC')])]) assert.throws(() => up.addVoice(b, { clip: 'hull' }), /not an MP3/);
  assert.throws(() => up.addVoice(MP3, { clip: 'constructor' }), /Choose which line/);
  assert.throws(() => up.addVoice(Buffer.concat([MP3, Buffer.alloc(CLIP_MAX)]), { clip: 'hull' }), /5 MB/);
  for (const id of ['missile', 'hull', 'health', 'oxygen', 'shields', 'hydrogen', 'quantum', 'temperature-low', 'temperature-high', 'radiation', 'hunger', 'thirst', 'crime', 'ready', 'on']) assert.ok(CLIPS[id], `players have recordings under ${id}`);
});

test('files from the app folder are copied once and left where they are', (t) => {
  const dir = tmp(t); const app = tmp(t);
  const put = (name, body) => { fs.mkdirSync(path.dirname(path.join(app, name)), { recursive: true }); fs.writeFileSync(path.join(app, name), body); };
  assert.deepEqual(new Uploads(dir).copyOld(app), { copied: [], problems: [] });
  put('art/Origin.PNG', jpg(1920, 1080)); put('art/drake.jpg', jpg(800, 600)); put('art/drake.png', png(900, 600)); put('art/misc.png', Buffer.from('broken')); put('art/notes.txt', 'x'); put('art/holiday.png', png(5, 5));
  put('voice/missile.mp3', tagged); put('voice/hull.wav', Buffer.concat([WAV, Buffer.alloc(CLIP_MAX)])); put('voice/other.mp3', MP3);
  const up = new Uploads(dir); up.addVoice(OGG, { clip: 'ready' }); put('voice/ready.mp3', MP3);
  const first = up.copyOld(app);
  assert.deepEqual(first.copied, ['art/drake.jpg', 'art/origin.png', 'voice/hull.wav', 'voice/missile.mp3']);
  assert.equal(first.problems.length, 1); assert.match(first.problems[0], /^art\/misc\.png: This file is not a PNG/);
  assert.deepEqual(up.publicList().map((e) => [e.kind, e.maker]), [['legacy', 'DRAK'], ['legacy', 'ORIG']]);
  assert.equal(up.fileFor(artFor(up.publicList(), 'ORIG').background.url).type, 'image/jpeg');
  assert.ok(up.voiceList().includes('ready.ogg'), 'a clip added in the app is not replaced');
  assert.ok(fs.existsSync(path.join(app, 'art/Origin.PNG')) && fs.existsSync(path.join(app, 'voice/missile.mp3')));

  for (const e of [...up.list().pictures, ...up.list().voice]) up.remove(e.id);
  put('art/misc.png', png(700, 500)); // repaired since
  const later = new Uploads(dir);
  assert.deepEqual(later.copyOld(app), { copied: ['art/misc.png'], problems: [] });
  assert.deepEqual(later.publicList().map((e) => e.maker), ['MISC'], 'what was deleted stays deleted');
});

test('the routes: limits while reading, clean errors, and what screens may see', async (t) => {
  const up = new Uploads(tmp(t)); const api = uploadsApi(up); const raw = uploadsRaw(up);
  // the same steps as rawApi in server.js
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost'); const answer = (code, data) => { if (!res.destroyed) { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); } };
    try { answer(200, await raw[`${req.method} ${url.pathname}`](req, url)); } catch (err) { answer(400, { error: err.message }); req.resume(); }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); t.after(() => { server.closeAllConnections(); server.close(); });
  const at = `http://127.0.0.1:${server.address().port}/api/uploads/`;
  const send = async (p, body, extra = {}) => { const r = await fetch(at + p, { method: 'POST', body, ...extra }); return { code: r.status, ...(await r.json()) }; };
  const where = `picture?${new URLSearchParams({ kind: 'background', maker: 'MISC', label: 'Sea & sky <i>' })}`;
  const ok = await send(where, png(2560, 1600));
  assert.equal(ok.code, 200); assert.equal(ok.label, 'Sea & sky <i>');
  assert.match((await send(where, png(100, 100))).error, /100 x 100/);
  assert.match((await send(where, Buffer.alloc(PICTURE_MAX + 1))).error, /most allowed is 10 MB/);
  assert.match((await send('voice?clip=hull', Buffer.alloc(CLIP_MAX + 1))).error, /most allowed is 5 MB/);
  // no length given: stopped while reading
  let sent = 0;
  const stream = new ReadableStream({ pull(c) { if (sent >= 12) return c.close(); sent++; c.enqueue(new Uint8Array(1024 * 1024)); } });
  assert.match((await send(where, stream, { duplex: 'half' })).error, /most allowed is 10 MB/);
  assert.equal((await send('voice?clip=hull', MP3)).code, 200);
  // a sender that hangs up half way
  await new Promise((done) => { const r = http.request(at + where, { method: 'POST', headers: { 'Content-Length': 5000 } }); r.on('error', () => {}); r.on('close', done); r.write('abc'); setTimeout(() => r.destroy(), 50); });
  assert.equal(up.list().pictures.length, 1);
  assert.deepEqual(Object.keys(api['GET /api/art']()[0]).sort(), ['kind', 'maker', 'url']);
  assert.deepEqual(api['GET /api/voice'](), ['hull.mp3']);
  assert.equal(api['GET /api/uploads']().pictures[0].id, ok.id);
  assert.deepEqual(api['POST /api/uploads/remove']({ id: ok.id }).pictures, []);
});

test('the right picture is chosen for a maker', () => {
  const pic = (kind, maker) => ({ kind, maker, url: `/art/${kind}-${maker}` });
  const list = [pic('background', 'all'), pic('background-upright', 'all'), pic('frame', 'all'), pic('legacy', 'DRAK'), pic('background', 'MISC'), pic('frame', 'MISC')];
  const got = (maker, upright) => { const a = artFor(list, maker, upright); return [a.background?.url ?? null, a.frame?.url ?? null]; };
  assert.deepEqual(got('RSI', false), ['/art/background-all', '/art/frame-all']);
  assert.deepEqual(got('RSI', true), ['/art/background-upright-all', '/art/frame-all']);
  assert.deepEqual(got('MISC', true), ['/art/background-MISC', '/art/frame-MISC']);
  assert.deepEqual(got('DRAK', false), ['/art/legacy-DRAK', '/art/frame-all']);
  assert.equal(artFor([...list, pic('background', 'DRAK')], 'DRAK').background.kind, 'background', 'a new one wins over the old kind');
  assert.deepEqual(artFor([pic('background-upright', 'all')], 'RSI'), { background: null, frame: null });
});

test('a custom frame lands where a built-in one with the same shape would', () => {
  const custom = customFrame('/art/a.png'); const twin = builtInFrame(['a', 496, 496, 84, 60, 128]);
  assert.deepEqual(Object.keys(custom), Object.keys(twin));
  const unit = (v) => 1 / Number(/100vw\/(\d+)/.exec(v['--u'])[1]);
  for (const n of ['--fa', '--fb', '--ft', '--fs', '--fu']) assert.equal(custom[n] * unit(custom), twin[n] * unit(twin), n);
  assert.equal(Number(custom['--fa']), 992, 'the cut is in the pixels of the picture itself');
  assert.deepEqual(builtInFrame(THEMES.DRAK.surround), { '--fimg': 'url("/frames/drake.webp")', '--u': 'calc(100vw/1536)', '--fa': '422', '--fb': '570', '--ft': '84', '--fs': '64', '--fu': '132' });
  for (const [w, h] of [[1280, 720], [1280, 800], [1024, 768], [1024, 600], [720, 1280]]) { const f = frameLayout(w, h); assert.ok(f.top + f.bottom < h, `${w} x ${h} leaves room for the strip`); }
  assert.equal(sizeProblem('frame', 3072, 2012), '');
});

test('each row of the page says whose picture the screens use', () => {
  const pic = (kind, maker) => ({ kind, maker });
  const see = (list, maker, kind) => { const { own, shown, note } = inUse(list, maker, kind); return [Boolean(own), Boolean(shown), note]; };
  assert.deepEqual(see([], 'RSI', 'background'), [false, false, '']);
  assert.deepEqual(see([pic('frame', 'RSI')], 'RSI', 'frame'), [true, true, '']);
  assert.deepEqual(see([pic('frame', 'all')], 'RSI', 'frame'), [false, true, 'Uses the one for all makers']);
  assert.deepEqual(see([pic('frame', 'all')], 'all', 'frame'), [true, true, '']);
  assert.deepEqual(see([pic('background', 'RSI'), pic('background-upright', 'all')], 'RSI', 'background-upright'), [false, true, 'Uses the wide picture']);
  assert.deepEqual(see([pic('background', 'all')], 'all', 'background-upright'), [false, true, 'Uses the wide picture']);
  assert.deepEqual(see([pic('legacy', 'DRAK')], 'DRAK', 'background'), [true, true, '']);
  assert.deepEqual(see([pic('legacy', 'DRAK')], 'DRAK', 'background-upright'), [false, true, 'Uses the wide picture']);
  assert.equal(inUse([pic('legacy', 'DRAK'), pic('background', 'DRAK')], 'DRAK', 'background').own.kind, 'background');
  assert.equal(otherWay('background', 1600, 2560), 'background-upright'); assert.equal(otherWay('background-upright', 2560, 1600), 'background');
  for (const args of [['background', 2560, 1600], ['frame', 1600, 2560], ['background', 100, 100], ['voice', 1600, 2560]]) assert.equal(otherWay(...args), null);
});

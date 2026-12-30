// Writes and reads ordinary zip files, as Windows opens them: no encryption, no zip64, one entry in memory at most.
// The reader trusts nothing in the file. What the names may be is for the caller to say.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { promisify } from 'node:util';

const LOCAL = 0x04034b50; const CENTRAL = 0x02014b50; const END = 0x06054b50; const END64 = 0x07064b50;
const UTF8 = 0x0800; const ENCRYPTED = 0x2041; // three bits: the old way, the strong way, and hidden names
const MOST_BYTES = 0xfffffffe; const MOST_ENTRIES = 65534; const MOST_NAMES = 32 * 1024 * 1024;
const PART = 256 * 1024;
const deflate = promisify(zlib.deflateRaw);

/** A file that cannot be used, in words for the player. */
export class BadZip extends Error {}
export const DAMAGED = 'This file is damaged or not complete.';
const need = (ok, why = DAMAGED) => { if (!ok) throw new BadZip(why); };

const TABLE = zlib.crc32 ? null : Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; }); // Node before 22.2
/** The check number of zip files, going on from an earlier part. */
export const crc32 = zlib.crc32 ?? ((data, before = 0) => { let c = ~before; for (const b of data) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; });
/** In parts, because a game is running: 64 MB in one go would be felt. */
async function crcOf(data) { let c = 0; for (let at = 0; at < data.length; at += 4 * PART) { c = crc32(data.subarray(at, at + 4 * PART), c); if (at + 4 * PART < data.length) await new Promise(setImmediate); } return c; }

const dosTime = (t) => { const d = new Date(t); return [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), (Math.min(127, Math.max(0, d.getFullYear() - 1980)) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()]; };

/** Starts a zip in a new file: { size, add(name, data, { pack, at }), finish(), drop() }. pack: false for what is small already, such as pictures. */
export async function createZip(file) {
  const out = await fs.promises.open(file, 'w', 0o600); const list = []; let at = 0; let open = true;
  const put = async (...parts) => { for (const p of parts) for (let done = 0; done < p.length;) { const { bytesWritten } = await out.write(p, done, p.length - done, at); done += bytesWritten; at += bytesWritten; } };
  const close = async () => { if (open) { open = false; await out.close(); } };
  return {
    get size() { return at; },
    async add(name, data, { pack = true, at: when = Date.now() } = {}) {
      const plain = Buffer.isBuffer(data) ? data : Buffer.from(data); const title = Buffer.from(name);
      const crc = await crcOf(plain); let body = pack && plain.length ? await deflate(plain) : plain; const packed = body.length < plain.length; if (!packed) body = plain;
      if (list.length >= MOST_ENTRIES || at + body.length + MOST_NAMES > MOST_BYTES) throw new Error('This is too much for one file.');
      const [time, day] = dosTime(when);
      const h = Buffer.alloc(26); h.writeUInt16LE(20, 0); h.writeUInt16LE(UTF8, 2); h.writeUInt16LE(packed ? 8 : 0, 4); h.writeUInt16LE(time, 6); h.writeUInt16LE(day, 8); h.writeUInt32LE(crc, 10); h.writeUInt32LE(body.length, 14); h.writeUInt32LE(plain.length, 18); h.writeUInt16LE(title.length, 22);
      list.push({ h, title, at }); const sign = Buffer.alloc(4); sign.writeUInt32LE(LOCAL);
      await put(Buffer.concat([sign, h, title]), body);
    },
    /** The list of names at the end, then everything onto the disk. */
    async finish() {
      const start = at;
      const rows = list.map((e) => { const r = Buffer.alloc(46); r.writeUInt32LE(CENTRAL, 0); r.writeUInt16LE(20, 4); e.h.copy(r, 6); r.writeUInt32LE(e.at, 42); return Buffer.concat([r, e.title]); });
      await put(...(rows.length ? [Buffer.concat(rows)] : []));
      const end = Buffer.alloc(22); end.writeUInt32LE(END, 0); end.writeUInt16LE(list.length, 8); end.writeUInt16LE(list.length, 10); end.writeUInt32LE(at - start, 12); end.writeUInt32LE(start, 16);
      await put(end); await out.sync(); await close();
    },
    drop: close,
  };
}

/** Opens a zip: { entries: [{ name, folder, size }], read(entry), close() }. read() gives the contents in parts, and fails when they are not exactly what the list says. */
export async function openZip(file) {
  const src = await fs.promises.open(file, 'r');
  try {
    const { size } = await src.stat();
    const take = async (from, length) => { const b = Buffer.alloc(length); let done = 0; while (done < length) { const { bytesRead } = await src.read(b, done, length - done, from + done); need(bytesRead > 0); done += bytesRead; } return b; };
    const tail = await take(Math.max(0, size - 65557), Math.min(size, 65557));
    let e = tail.length - 22; while (e >= 0 && !(tail.readUInt32LE(e) === END && e + 22 + tail.readUInt16LE(e + 20) === tail.length)) e--;
    need(e >= 0, 'This is not a zip file, or a part of it is missing.');
    const count = tail.readUInt16LE(e + 10); const length = tail.readUInt32LE(e + 12); const start = tail.readUInt32LE(e + 16); const endAt = size - tail.length + e;
    need(count !== 0xffff && length !== 0xffffffff && start !== 0xffffffff && !(e >= 20 && tail.readUInt32LE(e - 20) === END64), 'This is a kind of zip that Star Glass does not read.');
    need(tail.readUInt16LE(e + 4) === 0 && tail.readUInt16LE(e + 6) === 0 && tail.readUInt16LE(e + 8) === count && length <= MOST_NAMES && start + length <= endAt);
    const names = await take(start, length); const entries = []; const seen = new Set();
    for (let at = 0, n = 0; n < count; n++) {
      need(at + 46 <= length && names.readUInt32LE(at) === CENTRAL);
      const [flags, method] = [names.readUInt16LE(at + 8), names.readUInt16LE(at + 10)]; const [crc, packed, plain] = [16, 20, 24].map((o) => names.readUInt32LE(at + o)); const [a, b, c] = [28, 30, 32].map((o) => names.readUInt16LE(at + o)); const from = names.readUInt32LE(at + 42);
      need(at + 46 + a + b + c <= length && names.readUInt16LE(at + 34) === 0);
      need(!(flags & ENCRYPTED), 'This file is locked with a password. Star Glass cannot open that.');
      need([packed, plain, from].every((v) => v !== 0xffffffff) && [0, 8].includes(method), 'This is a kind of zip that Star Glass does not read.');
      const name = names.toString('latin1', at + 46, at + 46 + a); const key = name.toLowerCase();
      need(!seen.has(key), 'This file holds two things with the same name.'); seen.add(key);
      const folder = name.endsWith('/'); need(folder ? plain === 0 : method === 8 || packed === plain);
      entries.push({ name, folder, size: plain, method, crc, packed, from, title: a }); at += 46 + a + b + c;
    }
    // Entries that lie over each other are how a small file becomes a huge one.
    let free = start; for (const x of [...entries].sort((x, y) => y.from - x.from)) { need(x.from + 30 + x.title + x.packed <= free); free = x.from; }

    async function* packedParts(x) {
      const head = await take(x.from, 30); need(head.readUInt32LE(0) === LOCAL);
      let at = x.from + 30 + head.readUInt16LE(26) + head.readUInt16LE(28); const end = at + x.packed; need(end <= start);
      for (; at < end; at += PART) yield take(at, Math.min(PART, end - at));
    }
    async function* unpacked(x) {
      if (x.method === 0) { yield* packedParts(x); return; }
      const inflate = zlib.createInflateRaw({ chunkSize: PART }); let gone = false;
      const feed = (async () => { for await (const part of packedParts(x)) { if (gone || inflate.destroyed) return; if (!inflate.write(part) && !inflate.destroyed) await new Promise((go) => { inflate.once('drain', go); inflate.once('close', go); }); } inflate.end(); })().catch((err) => inflate.destroy(err));
      try { yield* inflate; } catch (err) { throw err.code?.startsWith?.('Z_') || err.code === 'ERR_STREAM_PREMATURE_CLOSE' ? new BadZip(DAMAGED) : err; } finally { gone = true; inflate.destroy(); await feed; }
    }
    return {
      entries,
      async* read(x) {
        let got = 0; let crc = 0;
        for await (const part of unpacked(x)) { got += part.length; need(got <= x.size); crc = crc32(part, crc); yield part; } // never more than was announced
        need(got === x.size && crc === x.crc);
      },
      close: () => src.close(),
    };
  } catch (err) { await src.close(); throw err; }
}

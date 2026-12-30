// Pictures and voice clips people add. They live in the data folder (art, voice and uploads.json), so replacing
// the app folder keeps them. Files are judged by what is in them and stored under names made here, never the user's.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { THEMES } from '../public/themes.js';
import { KINDS, CLIPS, PICTURE_MAX, CLIP_MAX, WRONG_TYPE, pictureType, sizeProblem, tooBig } from '../public/art.js';

const TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4' };
const PICTURES = ['png', 'jpg', 'webp'];
const SOUNDS = ['mp3', 'wav', 'ogg', 'm4a'];
const OLD_MAX = 64 * 1024 * 1024; // files from before the standard had no limit; this only stops a mistake
const NAME = /^[0-9a-f]{32}\.[a-z0-9]{3,4}$/;
const isMaker = (m) => m === 'all' || Object.hasOwn(THEMES, m);
const cleanLabel = (text) => String(text ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 60).trim();

// ---- reading pictures: every read is checked against the length, and every loop moves forward ----
class CutShort extends Error { constructor() { super('This picture is damaged or incomplete. Save it again and retry.'); } }
const need = (b, end) => { if (end > b.length) throw new CutShort(); };

function readPng(b) {
  let size = null; let animated = false; let data = false;
  for (let at = 8; ;) {
    need(b, at + 12);
    const length = b.readUInt32BE(at); const type = b.toString('latin1', at + 4, at + 8);
    need(b, at + 12 + length);
    if (!size) {
      if (type !== 'IHDR' || length !== 13) throw new CutShort();
      size = { width: b.readUInt32BE(at + 8), height: b.readUInt32BE(at + 12) };
    }
    if (type === 'acTL') animated = true;
    if (type === 'IDAT' && length) data = true;
    if (type === 'IEND') { if (!data) throw new CutShort(); return { ...size, animated }; }
    at += 12 + length;
  }
}

/** How a camera says a picture is to be turned: 5 to 8 swap width and height. */
function exifTurn(b) {
  if (b.length < 14 || b.toString('latin1', 0, 6) !== 'Exif\0\0') return 1;
  const t = b.subarray(6); const little = t.toString('latin1', 0, 2) === 'II';
  const u16 = (at) => (at + 2 > t.length ? 0 : little ? t.readUInt16LE(at) : t.readUInt16BE(at));
  const first = little ? t.readUInt32LE(4) : t.readUInt32BE(4);
  for (let i = 0; i < u16(first); i++) if (u16(first + 2 + i * 12) === 0x112) return u16(first + 10 + i * 12);
  return 1;
}

function readJpeg(b) {
  let turn = 1;
  for (let at = 2; ;) {
    need(b, at + 4);
    if (b[at] !== 0xff) throw new CutShort();
    const marker = b[at + 1];
    if (marker === 0xff) { at++; continue; } // padding
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { at += 2; continue; } // these have no length
    const length = b.readUInt16BE(at + 2);
    if (length < 2 || marker === 0xd9 || marker === 0xda) throw new CutShort(); // the picture began or ended before its size
    need(b, at + 2 + length);
    if (marker === 0xe1) turn = exifTurn(b.subarray(at + 4, at + 2 + length));
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (marker > 0xc2) throw new Error('Browsers cannot show this kind of JPG. Save it as a normal JPG or a PNG.');
      if (length < 8 || b.lastIndexOf(Buffer.from([0xff, 0xd9])) < at + 2 + length) throw new CutShort(); // no end mark
      const height = b.readUInt16BE(at + 5); const width = b.readUInt16BE(at + 7);
      return turn >= 5 && turn <= 8 ? { width: height, height: width } : { width, height };
    }
    at += 2 + length;
  }
}

function readWebp(b) {
  need(b, 20);
  const end = b.readUInt32LE(4) + 8;
  need(b, end);
  const u24 = (at) => b.readUIntLE(at, 3);
  let canvas = null;
  for (let at = 12; at + 8 <= end;) {
    const type = b.toString('latin1', at, at + 4); const length = b.readUInt32LE(at + 4); const data = at + 8;
    if (data + length > end) throw new CutShort();
    let size = null;
    if (type === 'VP8X' && length >= 10) {
      canvas = { width: u24(data + 4) + 1, height: u24(data + 7) + 1 };
      if (b[data] & 2) return { ...canvas, animated: true };
    } else if (type === 'VP8 ' && length >= 10 && u24(data + 3) === 0x2a019d) {
      size = { width: b.readUInt16LE(data + 6) & 0x3fff, height: b.readUInt16LE(data + 8) & 0x3fff };
    } else if (type === 'VP8L' && length >= 5 && b[data] === 0x2f) {
      const bits = b.readUInt32LE(data + 1);
      size = { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    if (size) {
      if (canvas && (canvas.width !== size.width || canvas.height !== size.height)) throw new CutShort();
      return size;
    }
    at = data + length + (length % 2);
  }
  throw new CutShort();
}

/** { type, width, height, animated } of a PNG, JPG or WebP. Throws an Error written for the user for anything else. */
export function readPicture(b) {
  const type = pictureType(b);
  if (!type) throw new Error(WRONG_TYPE);
  const size = { png: readPng, jpg: readJpeg, webp: readWebp }[type](b);
  if (!size.width || !size.height) throw new CutShort();
  return { type, animated: false, ...size };
}

// ---- reading sounds ----
/** Whether the header of an MPEG layer 3 frame starts here. */
const mp3Frame = (b, at) => at + 4 <= b.length && b[at] === 0xff && (b[at + 1] & 0xe6) === 0xe2 && (b[at + 1] & 0x18) !== 0x08 && (b[at + 2] & 0xf0) !== 0xf0 && (b[at + 2] & 0x0c) !== 0x0c;
/** mp3, wav, ogg, m4a or null, from the contents. */
export function soundType(b) {
  const text = (at, n) => b.toString('latin1', at, at + n);
  if (text(0, 4) === 'RIFF' && text(8, 4) === 'WAVE') return 'wav';
  if (text(0, 4) === 'OggS') return 'ogg';
  if (text(4, 4) === 'ftyp') return ['M4A ', 'M4B ', 'mp41', 'mp42', 'isom', 'iso2', 'iso4', 'iso5', 'iso6', 'dash'].includes(text(8, 4)) ? 'm4a' : null;
  if (text(0, 3) !== 'ID3') return mp3Frame(b, 0) ? 'mp3' : null;
  if (b.length < 10) return null;
  const tag = 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127)); // song details come first
  for (let at = tag; at < tag + 4096 && at < b.length; at++) if (mp3Frame(b, at)) return 'mp3';
  return null;
}

/** Reads the raw body of a request, up to a limit. The request itself stays open, so the answer can still be sent. */
export function readBody(req, max) {
  return new Promise((done, fail) => {
    const chunks = []; let size = 0;
    const stop = (err) => { req.off('data', add); req.off('end', end); req.off('close', gone); fail(err); };
    const add = (chunk) => {
      size += chunk.length;
      if (size > max) stop(new Error(`This file is too big. The most allowed is ${max / 1024 / 1024} MB.`)); else chunks.push(chunk);
    };
    const end = () => { req.off('close', gone); done(Buffer.concat(chunks)); };
    const gone = () => stop(new Error('The upload was cut off. Try again.'));
    req.on('error', gone);
    const said = Number(req.headers?.['content-length']);
    if (said > max) return fail(new Error(tooBig(said, max)));
    req.on('data', add); req.on('end', end); req.on('close', gone);
  });
}

export class Uploads {
  /** Called after any change, so that open screens can be told. */
  onChange = () => {};
  #dir;
  #index;
  #data = { pictures: [], voice: [], copied: [] };

  /** @param dir the data folder. Nothing is written there until something is added. */
  constructor(dir) {
    this.#dir = dir;
    this.#index = path.join(dir, 'uploads.json');
    if (!fs.existsSync(this.#index)) return;
    try {
      const saved = JSON.parse(fs.readFileSync(this.#index, 'utf8'));
      const rows = (list, types, ok) => (Array.isArray(list) ? list.filter((e) => e && NAME.test(e.file) && types.includes(path.extname(e.file).slice(1)) && ok(e)) : []);
      this.#data = {
        pictures: rows(saved.pictures, PICTURES, (e) => isMaker(e.maker) && (e.kind === 'legacy' || Object.hasOwn(KINDS, e.kind))),
        voice: rows(saved.voice, SOUNDS, (e) => Object.hasOwn(CLIPS, e.clip)),
        copied: Array.isArray(saved.copied) ? saved.copied.map(String) : [],
      };
    } catch (err) {
      const backup = `${this.#index}.unreadable-${Date.now()}`;
      fs.renameSync(this.#index, backup);
      console.error(`The list of uploads could not be read (${err.message}). Kept as ${backup}; starting a new one.`);
    }
  }

  /** Everything, for the page on this PC. */
  list() {
    const view = ({ file, ...e }) => ({ ...e, id: file.slice(0, 32) });
    return {
      pictures: this.#data.pictures.map((e) => ({ ...view(e), url: `/art/${e.file}` })),
      voice: this.#data.voice.map((e) => ({ ...view(e), url: `/voice/${clipFile(e)}` })),
    };
  }
  /** What a screen needs to show the pictures. Paired devices read this. */
  publicList() { return this.#data.pictures.map(({ kind, maker, file }) => ({ kind, maker, url: `/art/${file}` })); }
  /** The clips as file names (missile.mp3), which is what voice.js looks for. */
  voiceList() { return this.#data.voice.map(clipFile); }

  /** Saves a picture. There is one for each kind and maker, so a new one takes the place of the last. */
  addPicture(body, { kind, maker, label } = {}) {
    if (!Object.hasOwn(KINDS, kind)) throw new Error('Choose what the picture is for: a background, an upright background or a frame.');
    if (!isMaker(maker)) throw new Error('Choose a maker from the list, or all makers.');
    if (body.length > PICTURE_MAX) throw new Error(tooBig(body.length, PICTURE_MAX));
    const { type, width, height, animated } = readPicture(body);
    const problem = sizeProblem(kind, width, height);
    if (problem) throw new Error(problem);
    if (animated) throw new Error('Moving pictures cannot be used. Save it as a still picture.');
    return this.#add('pictures', body, type, { kind, maker, label: cleanLabel(label) || KINDS[kind].name, width, height }, (e) => e.kind === kind && e.maker === maker);
  }

  /** Saves the voice clip for one line. */
  addVoice(body, { clip } = {}) {
    if (!Object.hasOwn(CLIPS, clip)) throw new Error('Choose which line the clip is for.');
    if (body.length > CLIP_MAX) throw new Error(tooBig(body.length, CLIP_MAX));
    const type = soundType(body);
    if (!type) throw new Error('This file is not an MP3, WAV, OGG or M4A sound. Save it as one of those and try again.');
    return this.#add('voice', body, type, { clip }, (e) => e.clip === clip);
  }

  remove(id) {
    for (const part of ['pictures', 'voice']) {
      const entry = this.#data[part].find((e) => e.file.slice(0, 32) === id);
      if (!entry) continue;
      this.#save({ ...this.#data, [part]: this.#data[part].filter((e) => e !== entry) });
      this.#discard(part, entry);
      this.onChange();
      return;
    }
    throw new Error('That file is no longer in the list.');
  }

  /**
   * Copies the files people put in the app folder before (public/art and public/voice). Each is copied once, so removing
   * it later is final, and the original stays where it is. Returns how many were copied and what could not be.
   */
  copyOld(publicDir) { const { copied, problems } = this.#copyFrom(publicDir, true); return { copied, problems }; }
  /** The same for the folder of another copy, when the user asks: also what was brought over before and removed since. Also returns what was left. */
  bringOver(publicDir) { return this.#copyFrom(publicDir, false); }

  #copyFrom(publicDir, onlyOnce) {
    const copied = []; const problems = []; const left = []; const unknown = [];
    const each = (folder, find, take) => {
      const dir = path.join(publicDir, folder);
      if (!fs.existsSync(dir)) return;
      for (const name of fs.readdirSync(dir).sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1))) {
        const mark = `${folder}/${name.toLowerCase()}`;
        const target = find(path.parse(name.toLowerCase()).name);
        if (!/\.(png|jpe?g|webp|mp3|wav|ogg|m4a)$/i.test(name)) continue;
        if (!target) { unknown.push(mark); continue; }
        if (onlyOnce && this.#data.copied.includes(mark)) continue;
        try {
          const file = path.join(dir, name);
          if (fs.statSync(file).size > OLD_MAX) throw new Error(tooBig(fs.statSync(file).size, OLD_MAX));
          (take(fs.readFileSync(file), target, onlyOnce ? mark : null) ? copied : left).push(mark);
        } catch (err) { problems.push(`${folder}/${name}: ${err.message}`); }
      }
    };
    const skip = (mark) => { if (mark) this.#save({ ...this.#data, copied: [...this.#data.copied, mark] }); return false; };
    const makerOf = (name) => Object.entries(THEMES).find(([, t]) => t.deck === name)?.[0];
    each('art', makerOf, (body, maker, mark) => {
      const old = (e) => e.kind === 'legacy' && e.maker === maker;
      if (this.#data.pictures.some(old)) return skip(mark); // origin.png and origin.jpg: the first was the one shown
      const { type, width, height } = readPicture(body); // any size: these came before the standard
      return this.#add('pictures', body, type, { kind: 'legacy', maker, label: 'Your earlier dash picture', width, height }, old, mark);
    });
    each('voice', (name) => (Object.hasOwn(CLIPS, name) ? name : null), (body, clip, mark) => {
      if (this.#data.voice.some((e) => e.clip === clip)) return skip(mark);
      const type = soundType(body);
      if (!type) throw new Error('This is not an MP3, WAV, OGG or M4A sound.');
      return this.#add('voice', body, type, { clip }, (e) => e.clip === clip, mark);
    });
    return { copied, problems, left, unknown };
  }

  /** The file behind GET /art/... or /voice/..., as { file, type }, or null. Only files in the list can be reached. */
  fileFor(pathname) {
    const [, folder, name] = /^\/(art|voice)\/([\w.-]+)$/.exec(pathname) ?? [];
    if (!folder) return null;
    const entry = folder === 'art' ? this.#data.pictures.find((e) => e.file === name) : this.#data.voice.find((e) => clipFile(e) === name);
    if (!entry) return null;
    const file = this.#path(folder === 'art' ? 'pictures' : 'voice', entry.file);
    return fs.existsSync(file) ? { file, type: TYPES[path.extname(file).slice(1)] } : null;
  }

  #path(part, file) { return path.join(this.#dir, part === 'pictures' ? 'art' : 'voice', file); }

  /** Order matters: the new file is on disk and checked before the list names it, and the old one goes last. */
  #add(part, body, type, about, replaces, mark = null) {
    const entry = { file: `${crypto.randomBytes(16).toString('hex')}.${type}`, ...about, size: body.length, added: Date.now() };
    const file = this.#path(part, entry.file);
    const before = this.#data[part].filter(replaces);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(`${file}.tmp`, body, { flush: true });
      if (!fs.readFileSync(`${file}.tmp`).equals(body)) throw new Error('The file could not be saved. Check that the disk is not full.');
      fs.renameSync(`${file}.tmp`, file);
      this.#save({ ...this.#data, [part]: [...this.#data[part].filter((e) => !before.includes(e)), entry], copied: mark ? [...this.#data.copied, mark] : this.#data.copied });
    } catch (err) {
      for (const f of [file, `${file}.tmp`]) fs.rmSync(f, { force: true });
      throw err;
    }
    for (const e of before) this.#discard(part, e);
    this.onChange();
    return this.list()[part].find((e) => e.id === entry.file.slice(0, 32));
  }

  /** Deletes a file that is no longer in the list. The change is saved by then, so a file that is locked is only left behind. */
  #discard(part, entry) {
    try { fs.rmSync(this.#path(part, entry.file), { force: true }); } catch (err) { console.error(`An old upload could not be deleted: ${err.message}`); }
  }

  #save(data) {
    fs.writeFileSync(`${this.#index}.tmp`, JSON.stringify(data, null, 2), { flush: true });
    fs.renameSync(`${this.#index}.tmp`, this.#index);
    this.#data = data;
  }
}
const clipFile = (e) => `${e.clip}${path.extname(e.file)}`;

/** JSON routes. Paired devices may use only the two that screens need: GET /api/art and GET /api/voice. */
export const uploadsApi = (uploads) => ({
  'GET /api/art': () => uploads.publicList(),
  'GET /api/voice': () => uploads.voiceList(),
  'GET /api/uploads': () => uploads.list(),
  'POST /api/uploads/remove': (body) => (uploads.remove(body.id), uploads.list()),
});

/** Routes whose body is the file itself. Only for the PC. */
export const uploadsRaw = (uploads) => ({
  'POST /api/uploads/picture': async (req, url) => {
    const about = Object.fromEntries(['kind', 'maker', 'label'].map((k) => [k, url.searchParams.get(k)]));
    return uploads.addPicture(await readBody(req, PICTURE_MAX), about);
  },
  'POST /api/uploads/voice': async (req, url) => uploads.addVoice(await readBody(req, CLIP_MAX), { clip: url.searchParams.get('clip') }),
});

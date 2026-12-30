// Which alerts there are for this player, what is said, in which voice, and which open page says it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Download } from './api.js';
import { keep } from './keep.js';
import { readBody } from './uploads.js';
import { createSpeech, pickVoice } from './speech.js';
import { alertOf, around, cleanSettings, cleanText, exampleValue, fill, lineFor, linesAhead, moveLimits, saidValue } from '../public/alerts.js';

const GONE_MS = 6000; // a page says every two seconds that it is there
const MOST_PAGES = 60;
const MOST_WAITING = 20;
const DEVICE = { pages: 8, waiting: 3 }; // what one paired device can take of these, so that there is always room for the gaming PC
const MOST_VALUE = { '%': 1, n: 200, min: 600 }; // nothing real is above it, and each number is a file
const IMPORT_MAX = 64 * 1024;
const PAGE = /^[a-z0-9]{8,32}$/;

/** The page that is to speak: { id, ... } or null. pages: [{ id, main, screen, sound, here }]; here: on the gaming PC. now: the id of the one that speaks. */
export function chooseSpeaker(pages, wanted, now) {
  const here = pages.filter((p) => p.here); const able = here.filter((p) => p.sound);
  const group = [wanted === 'pc' ? [] : pages.filter((p) => p.sound && p.screen === wanted), able, here].find((g) => g.length) ?? [];
  return group.find((p) => p.id === now) ?? [...group].sort((a, b) => Number(b.main) - Number(a.main) || (a.screen ?? 99) - (b.screen ?? 99))[0] ?? null;
}

export function create({ dataDir, broadcast, latest }, { speech: made = null } = {}) {
  const kept = keep(dataDir, 'alerts.json', cleanSettings);
  const folder = dataDir ? path.join(dataDir, 'speech') : path.join(os.tmpdir(), `starglass-speech-${randomUUID()}`);
  const speech = made ?? createSpeech(folder);
  const asLine = (text) => ({ text, voice: kept.value.voice.name, effect: kept.value.voice.effect, rate: kept.value.voice.speed });
  const url = (name) => (name ? `/speech/${name}` : null);

  // ---- the sounds that are ready
  let said = {}; // text -> address
  let turn = 0; let telling = null; moveLimits(kept.value); const asked = new Map(); // asked: how many lines the pages of each device wait for now; null: this PC
  const event = () => ({ settings: kept.value, said });
  const tell = () => { clearTimeout(telling); telling = null; broadcast('alerts', event()); };
  /** Makes every line that can be known now, the missile warning first. Nothing is made, and no helper started, while alerts are not spoken. */
  function prepare() {
    const mine = ++turn; speech.drop(); said = {};
    if (!kept.value.on) return;
    for (const text of linesAhead(kept.value)) {
      const ready = speech.ready(asLine(text)); if (ready) { said[text] = url(ready); continue; }
      speech.say(asLine(text)).then((name) => {
        if (mine !== turn || !name) return;
        said[text] = url(name); telling ??= setTimeout(tell, 500); telling.unref?.(); // several at once
      });
    }
  }
  function save(next) { const { on } = kept.value; const value = kept.set(cleanSettings(next)); moveLimits(value); prepare(); tell(); elect(); return { settings: value, turnedOn: !on && value.on }; }

  // ---- who speaks
  const pages = new Map(); let speaker = null;
  const who = () => ({ page: speaker?.id ?? null, screen: speaker?.screen ?? null, main: Boolean(speaker?.main), here: Boolean(speaker?.here), sound: Boolean(speaker?.sound) });
  function elect() {
    for (const [id, p] of pages) if (Date.now() - p.at > GONE_MS) pages.delete(id);
    const next = chooseSpeaker([...pages.values()], kept.value.speaker, speaker?.id); const before = JSON.stringify(who()); speaker = next;
    if (JSON.stringify(who()) !== before) broadcast('speaker', who());
  }
  const watch = setInterval(elect, 1000); watch.unref();
  const first = setTimeout(prepare, 1000); first.unref();

  return {
    api: {
      'GET /api/alerts': async () => {
        const voices = await speech.voices();
        return { settings: kept.value, voices, voice: pickVoice(voices, kept.value.voice.name)?.name ?? null, problem: voices.length ? '' : speech.problem || 'No voice was found.', speaker: who(), pages: [...pages.values()].map(({ screen, main, sound, here }) => ({ screen, main, sound, here })) };
      },
      /** Only what is sent changes. each: { id: the player's choices for that alert, or null for the usual ones }; reset: all alerts back to the usual. */
      'POST /api/alerts': (body) => {
        const old = kept.value; const each = body.reset === true ? {} : { ...old.each, ...(body.each && typeof body.each === 'object' ? body.each : {}) };
        return save({ ...old, ...body, voice: { ...old.voice, ...(body.voice && typeof body.voice === 'object' ? body.voice : {}) }, each });
      },
      'POST /api/alerts/preview': async (body) => {
        const a = alertOf(body.id); if (!a) throw new Error('That alert is not in the list.');
        const text = fill(cleanText(body.text) || a.say, { ship: 'your ship', place: 'this place', ...Object.fromEntries(Object.entries(around(latest())).filter(([, v]) => v)), value: saidValue(a.id, exampleValue(a.id)) }) || a.label;
        return { text, url: url(await speech.say(asLine(text), true)) };
      },
      /** The sound of one alert that could not be made ahead of time. Its words come from the settings here: a device cannot have just anything said. */
      'POST /api/alerts/line': async (body, address, device) => {
        const a = alertOf(body.id); if (!a) throw new Error('That alert is not in the list.');
        const from = device?.id ?? null; const now = asked.get(from) ?? 0;
        if (!kept.value.on || now >= (from ? DEVICE.waiting : MOST_WAITING)) return { url: null };
        const value = a.unit && Number.isFinite(body.value) ? Math.min(MOST_VALUE[a.unit], Math.max(0, body.value)) : null;
        asked.set(from, now + 1);
        try { return { url: url(await speech.say(asLine(lineFor(kept.value, body.id, value, around(latest())).text), true)) }; } finally { const rest = asked.get(from) - 1; if (rest) asked.set(from, rest); else asked.delete(from); }
      },
      'GET /api/alerts/export': () => new Download('star-glass-alerts.json', 'application/json', JSON.stringify({ kind: 'star-glass-alerts', ...kept.value }, null, 2)),
      /** An open page says that it is there, and whether its browser lets it make sound. The answer is who speaks now. */
      'POST /api/speaker': (body, address, device) => {
        if (typeof body.page !== 'string' || !PAGE.test(body.page)) throw new Error('This page has no name.');
        const from = device?.id ?? null; const old = pages.get(body.page);
        if (old && old.from !== from) return who();
        if (body.bye === true) pages.delete(body.page);
        else if (old || [...pages.values()].filter((p) => p.from === from).length < (from ? DEVICE.pages : MOST_PAGES)) {
          pages.set(body.page, { id: body.page, from, here: !from, main: !from && body.main === true, screen: Number.isInteger(body.screen) && body.screen >= 1 && body.screen <= 9 ? body.screen : null, sound: body.sound === true, at: Date.now() });
        }
        elect(); return who();
      },
    },
    raw: {
      'POST /api/alerts/import': async (req) => {
        let file; try { file = JSON.parse((await readBody(req, IMPORT_MAX)).toString('utf8')); } catch (err) { throw err instanceof SyntaxError ? new Error('This file could not be read.') : err; }
        if (file?.kind !== 'star-glass-alerts') throw new Error('This is not a file with Star Glass alert settings.');
        return save({ ...file, on: kept.value.on }); // a file does not turn the voice on
      },
    },
    remote: ['POST /api/alerts/line', 'POST /api/speaker'],
    events: () => ({ alerts: event(), speaker: who() }),
    file(pathname) { const name = /^\/speech\/([\w.]+)$/.exec(pathname)?.[1]; const file = name && speech.file(name); return file ? { file, type: 'audio/wav' } : null; },
    close() {
      clearInterval(watch); clearTimeout(first); clearTimeout(telling); turn++; speech.close();
      if (!dataDir) try { fs.rmSync(folder, { recursive: true, force: true }); } catch { /* the folder for temporary files is emptied by Windows */ }
    },
  };
}

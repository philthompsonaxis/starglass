// The sound of the alerts. One open page speaks for all of them; the server says which (src/alerts.js). For each line it plays, in
// this order: the player's recording, the voice the server made, a voice of this browser that works without the internet, or nothing.
// Speech only: nothing here sends a game action.

let settings = null; // from the server: see cleanSettings in alerts.js
let ready = {}; // text -> address of a sound that is made already
const me = Array.from({ length: 16 }, () => Math.floor(Math.random() * 36).toString(36)).join(''); // the name of this page, for the server
let about = null; // { main, screen } once this page takes part
let speaks = false;
const OLD_MS = 10_000; // a line that waited this long is no longer news
const SLOW_MS = 2500; // how long a calm line may wait for its sound

const load = () => fetch('/api/voice').then((r) => r.json()).then((files) => new Map(files.map((n) => [n.replace(/\.[^.]+$/, '').toLowerCase(), n]))).catch(() => new Map());
let clips = null;
const recordings = () => { clips ??= load(); return clips; };
/** Call when the uploads changed. */
export const reloadClips = () => { clips = null; kept.clear(); };

// ---- a voice of this browser
// Browsers fill the list of voices a moment after it is first asked for.
const voicesReady = new Promise((done) => {
  const speech = globalThis.speechSynthesis;
  if (!speech || speech.getVoices().length) { done(); return; }
  speech.addEventListener('voiceschanged', () => done(), { once: true });
  setTimeout(done, 2000);
});
/** A voice that is installed on this device. Some browsers also offer online voices, which would send the text away. */
export function localVoice(voices) {
  const here = voices.filter((v) => v.localService);
  const english = here.filter((v) => /^en\b/i.test(v.lang));
  return english.find((v) => /\b(zira|hazel|susan|samantha|catherine|female)\b/i.test(v.name)) ?? english.find((v) => v.default) ?? english[0] ?? here.find((v) => v.default) ?? here[0] ?? null;
}
const read = async (text) => {
  const speech = globalThis.speechSynthesis; if (!speech) return;
  await voicesReady;
  await new Promise((done) => {
    const voice = localVoice(speechSynthesis.getVoices());
    if (!voice) { done(); return; } // better silent than spoken online
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice; u.lang = voice.lang; u.volume = volume(); u.rate = { slow: 0.85, fast: 1.2 }[settings?.voice.speed] ?? 1;
    u.onend = u.onerror = done;
    setTimeout(done, 8000); // some browsers never report the end
    speechSynthesis.speak(u);
  });
};

// ---- sound files. Web Audio: a tablet lets a page that was touched once play these at any later time, and the volume works there too
let audio = null; let playing = null; const kept = new Map(); // address -> decoded sound
const volume = () => (settings?.volume ?? 80) / 100;
const context = () => { if (!audio && globalThis.AudioContext) { audio = new AudioContext(); audio.onstatechange = () => beat(); } return audio; };
async function soundAt(address) {
  if (!kept.has(address)) {
    const sound = fetch(address).then((r) => { if (!r.ok) throw new Error('gone'); return r.arrayBuffer(); }).then((b) => context().decodeAudioData(b));
    kept.set(address, sound); sound.catch(() => kept.delete(address));
    if (kept.size > 120) kept.delete(kept.keys().next().value);
  }
  return kept.get(address);
}
/** Plays a file to its end. Fails when it cannot be played here. */
async function play(address, current = () => true) {
  const ctx = context(); if (!ctx) throw new Error('no sound');
  const sound = await soundAt(address);
  if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((done) => { setTimeout(done, 300); })]);
  if (ctx.state !== 'running') { refused = true; beat(); throw new Error('not allowed yet'); }
  if (!current()) return;
  await new Promise((done) => {
    const from = ctx.createBufferSource(); const gain = ctx.createGain(); gain.gain.value = volume(); from.buffer = sound; from.connect(gain).connect(ctx.destination);
    playing = from; from.onended = () => { if (playing === from) playing = null; done(); }; setTimeout(done, sound.duration * 1000 + 1000); from.start();
  });
}
const quiet = () => { try { playing?.stop(); } catch { /* it had not started */ } playing = null; globalThis.speechSynthesis?.cancel(); };

/** Says lines one at a time. An urgent one cuts off the line being said; the lines still waiting follow it. */
export function lineQueue(speak, stop) {
  let waiting = [];
  let turn = 0; // goes up whenever a line is cut off, so its late ending is ignored
  let busy = false;
  async function next(mine) {
    busy = true;
    while (mine === turn && waiting.length) await speak(waiting.shift(), () => mine === turn);
    if (mine === turn) busy = false;
  }
  return {
    add(line, urgent = false) {
      if (!urgent) waiting.push(line);
      else { waiting.unshift(line); if (busy) { turn++; busy = false; stop(); } }
      if (!busy) next(turn);
    },
    clear() { waiting = []; turn++; busy = false; stop(); },
  };
}

const post = (path, body, more = {}) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kneeboard': '1' }, body: JSON.stringify(body), ...more }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('refused'))));
const canRead = () => Boolean(globalThis.speechSynthesis && localVoice(speechSynthesis.getVoices()));
/** The address of the sound the server makes for a line, or null. */
async function made(line) {
  if (ready[line.text]) return ready[line.text];
  if (line.urgent && canRead()) return null; // no waiting: the voice of the browser says it at once
  const asked = post('/api/alerts/line', { id: line.id, value: line.value ?? null }).then((r) => r.url, () => null);
  return Promise.race([asked, new Promise((done) => { setTimeout(() => done(null), SLOW_MS); })]);
}
const lines = lineQueue(async (line, current) => {
  if (Date.now() - line.at > OLD_MS) return;
  const recording = line.clip && (await recordings()).get(line.clip); if (!current()) return;
  if (recording) try { return await play(`/voice/${encodeURIComponent(recording)}`, current); } catch { /* the voice says it */ }
  const address = current() && await made(line); if (!current()) return;
  if (address) try { return await play(address, current); } catch { /* the browser's own voice says it */ }
  if (current()) await read(line.text).catch(() => {});
}, quiet);

/** Says a line from alerts.js, on the page that speaks and only when the player wants to hear alerts. */
export function say(line) { if (speaks && settings?.on) lines.add({ ...line, at: Date.now() }, line.urgent); }
export const hush = () => lines.clear();
/** Plays something the player asked to hear, whatever page speaks. False when it could not be heard. */
export async function listen({ address = null, text = '' }) {
  hush();
  if (address) { kept.delete(address); try { await play(address); return true; } catch { if (!text) return false; } }
  await voicesReady; if (!canRead()) return false;
  await read(text); return true;
}

/** The settings and sounds from the server. */
export function takeAlerts(data) {
  const was = settings; settings = data.settings; ready = data.said ?? {};
  if (!settings.on) { hush(); if (audio?.state === 'running') audio.suspend().catch(() => {}); } else if (speaks || !was?.on) beat();
  if (speaks) prime();
  if (was && !was.on && settings.on) say({ id: 'on', clip: 'on', text: settings.each.on?.text ?? 'Alerts on.' });
}
/** Has the most urgent lines in memory, so that they start at once. */
function prime() { if (settings?.on && context()) for (const address of Object.values(ready).slice(0, 12)) soundAt(address).catch(() => {}); }

// ---- who speaks
let speaker = null; let told = 0; let allowed = false; let refused = false; // refused: the browser did not play a line after all; the next touch may change that
export const speakerNow = () => speaker;
export function takeSpeaker(s) {
  speaker = s; const mine = s.page === me;
  if (!mine && audio?.state === 'running' && !playing) { allowed = true; audio.suspend().catch(() => {}); } // it now knows that it may, which is all it needs
  if (mine === speaks) return;
  speaks = mine;
  if (mine) prime(); else hush(); // never two at once
}
/** True when this browser lets the page make sound: after a touch or click, or always in the windows of the app. */
const hearable = () => { if (audio?.state === 'running' || globalThis.navigator?.userActivation?.hasBeenActive) allowed = true; return allowed && !refused; };
/** Tells the server that this page is there. Called with everything the server sends, as browsers slow down the timers of a page out of sight. */
export function beat(now = true) {
  if (!about || (!now && Date.now() - told < 2000)) return;
  told = Date.now();
  if (settings?.on) context(); // shows whether sound is allowed
  post('/api/speaker', { page: me, ...about, sound: hearable() }).then(takeSpeaker, () => {});
}
/** Lets this page take part. main: the main window; screen: the number of a touch screen, or null. */
export function joinSpeakers({ main = false, screen = null }) {
  about = { main, screen };
  const touched = () => { if (settings?.on) context()?.resume().catch(() => {}); if (!hearable() || refused) { refused = false; beat(); } };
  for (const type of ['pointerup', 'click', 'keydown']) addEventListener(type, touched, true); // a touch counts for the browser only when it ends
  addEventListener('pagehide', () => { post('/api/speaker', { page: me, bye: true }, { keepalive: true }).catch(() => {}); if (speaks) { speaks = false; hush(); } });
  beat();
}

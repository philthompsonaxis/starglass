// Turns text into sound files with the voices of Windows itself, so nothing leaves this PC. Files are kept, so a line is made once.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { robot } from './robot.js';

/**
 * The helper that stays open between lines, as starting it takes most of the time. It is given one line of JSON for each text,
 * through its input: what the player typed is never part of a command. All single quotes, so nothing needs escaping on the way.
 */
const HELPER = `
$ErrorActionPreference = 'Stop'
function Send($o) { [Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $o -Compress -Depth 4)))); [Console]::Out.Flush() }
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
Send @{ voices = @($s.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { @{ name = $_.VoiceInfo.Name; gender = [string]$_.VoiceInfo.Gender; lang = $_.VoiceInfo.Culture.Name } }) }
while ($null -ne ($line = [Console]::In.ReadLine())) {
  try {
    $q = ConvertFrom-Json $line
    $m = New-Object IO.MemoryStream
    $s.SelectVoice($q.voice); $s.Rate = [int]$q.rate
    $s.SetOutputToAudioStream($m, $f)
    $s.Speak([string]$q.text)
    $s.SetOutputToNull()
    Send @{ id = $q.id; sound = [Convert]::ToBase64String($m.ToArray()) }
  } catch { Send @{ id = $q.id; error = [string]$_.Exception.Message } }
}
`;
const SOUND = 22050;
const START_MS = 20_000; const LINE_MS = 10_000; // a first start can be slow while Windows checks the program
const IDLE_MS = 3 * 60_000; // the helper closes by itself when nothing new was said for this long
const AGAIN_MS = 60_000; // after a failure
const MOST_BYTES = 30 * 1024 * 1024;
export const RATES = { slow: -2, normal: 0, fast: 2 };
const MADE = /^[0-9a-f]{32}\.wav$/;

/** The voice when the player has picked none, or one that is gone: a female one in English, else any in English, else any. */
export function pickVoice(voices, wanted) {
  const english = voices.filter((v) => /^en\b/i.test(v.lang));
  return voices.find((v) => v.name === wanted) ?? english.find((v) => v.gender === 'Female') ?? english[0] ?? voices[0] ?? null;
}

function startHelper() {
  if (process.platform !== 'win32') throw new Error('Not on Windows');
  const exe = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  const { PSModulePath, ...env } = process.env; // one from PowerShell 7 breaks this older version
  return spawn(exe, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', HELPER], { env, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
}

/**
 * dir: where the files are kept. start: how the helper is started, so that tests need no PowerShell.
 * Everything here ends in a file name or null: a voice that does not work must never stop anything else.
 */
export function createSpeech(dir, { start = startHelper, most = MOST_BYTES } = {}) {
  let helper = null; let voices = null; let problem = ''; let failedAt = 0; let idle = null; let count = 0; let closed = false; let opening = null;
  const urgent = []; const calm = []; const waiting = new Map(); // file name -> promise of it, so the same line is never made twice
  let busy = false; let left = null;

  function stop(why = '') {
    clearTimeout(idle); const was = helper; helper = null; opening = null;
    if (why) { problem = why; failedAt = Date.now(); }
    was?.answer?.(null); was?.child.kill();
  }
  function open() {
    if (helper) return opening;
    if (closed || (problem && Date.now() - failedAt < AGAIN_MS)) return Promise.resolve(false);
    let child; try { child = start(); } catch (err) { stop(err.message); return Promise.resolve(false); }
    const mine = helper = { child, answer: null }; let text = '';
    child.on('error', (err) => { if (helper === mine) stop(err.message); });
    child.on('exit', () => { if (helper === mine) stop('The Windows voice stopped.'); });
    child.stdin.on('error', () => {}); // it ended; exit says so
    child.stdout.setEncoding('latin1');
    child.stdout.on('data', (chunk) => {
      text += chunk; const lines = text.split(/\r?\n/); text = lines.pop();
      for (const line of lines) { let said = null; try { said = JSON.parse(Buffer.from(line, 'base64').toString('utf8')); } catch { continue; } mine.answer?.(said); }
    });
    const listen = (ms) => new Promise((done) => { const timer = setTimeout(() => mine.answer(null), ms); mine.answer = (said) => { clearTimeout(timer); mine.answer = null; done(said); }; });
    mine.ask = (question) => { const said = listen(LINE_MS); child.stdin.write(`${JSON.stringify(question).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)}\n`); return said; }; // plain characters only: the helper reads an old code page
    opening = listen(START_MS).then((said) => {
      if (helper !== mine) return false;
      if (!said?.voices) { stop('Windows did not start its voice.'); return false; }
      voices = (Array.isArray(said.voices) ? said.voices : [said.voices]).filter((v) => typeof v?.name === 'string'); problem = voices.length ? '' : 'No voice is installed.';
      return voices.length > 0;
    });
    return opening;
  }
  const rest = () => { clearTimeout(idle); idle = setTimeout(() => stop(), IDLE_MS); idle.unref?.(); };

  async function make({ name, text, voice, rate, effect }) {
    if (!await open()) return null;
    const mine = helper; const picked = pickVoice(voices, voice); if (!mine || !picked) return null;
    const said = await mine.ask({ id: ++count, text, voice: picked.name, rate: RATES[rate] ?? 0 });
    if (!said) { if (helper === mine) stop('The Windows voice did not answer.'); return null; }
    if (typeof said.sound !== 'string') { problem = said.error ?? 'The Windows voice could not say this.'; return null; }
    problem = '';
    const raw = Buffer.from(said.sound, 'base64'); if (raw.length < 200) return null;
    const file = path.join(dir, name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${file}.tmp`, robot(Buffer.concat([wavHead(raw.length), raw]), effect)); fs.renameSync(`${file}.tmp`, file);
    return name;
  }
  async function next() {
    if (busy) return; busy = true;
    let made10 = 0;
    for (let job; !closed && (job = urgent.shift() ?? calm.shift());) {
      let made = null; try { made = await make(job); } catch (err) { problem = err.message; }
      job.done(made); if (made && ++made10 % 10 === 0) room(); // also while there is always more to make
    }
    busy = false; if (helper) rest(); room();
  }
  /** Takes the files away that were not used for the longest time, once there are too many. */
  function room() {
    try {
      const all = fs.readdirSync(dir).filter((n) => MADE.test(n)).map((n) => ({ n, ...stat(path.join(dir, n)) })).sort((a, b) => b.at - a.at);
      let sum = 0; for (const f of all) { sum += f.size; if (sum > most) fs.rmSync(path.join(dir, f.n), { force: true }); }
      left = null;
    } catch { /* no folder yet, or a file in use: next time */ }
  }
  const stat = (file) => { const s = fs.statSync(file); return { size: s.size, at: s.mtimeMs }; };
  const renew = (name) => { try { const now = new Date(); fs.utimesSync(path.join(dir, name), now, now); } catch { /* only its age */ } };
  const has = (name) => { left ??= new Set(fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => MADE.test(n)) : []); return left.has(name) && fs.existsSync(path.join(dir, name)); };

  return {
    /** The name of the file for a line, whether or not it is there yet. The voice is part of it, so another voice makes new files. */
    nameOf: ({ text, voice, rate, effect }) => `${crypto.createHash('sha256').update(JSON.stringify([1, text, voice ?? '', rate, effect])).digest('hex').slice(0, 32)}.wav`,
    ready(line) { const name = this.nameOf(line); if (!has(name)) return null; renew(name); return name; },
    /** Makes a line, or finds it. soon: before those that are made ahead of time. Resolves with the file name or null. */
    say(line, soon = false) {
      const name = this.nameOf(line);
      if (has(name)) { renew(name); return Promise.resolve(name); }
      const same = waiting.get(name);
      if (same) { const i = soon ? calm.findIndex((j) => j.name === name) : -1; if (i >= 0) urgent.push(...calm.splice(i, 1)); return same; }
      if (closed) return Promise.resolve(null);
      const made = new Promise((done) => { (soon ? urgent : calm).push({ ...line, name, done }); }).then((n) => { if (waiting.get(name) === made) waiting.delete(name); if (n) left?.add(n); return n; });
      waiting.set(name, made); next();
      return made;
    },
    /** Forgets the lines that were still to be made ahead of time, as the player chose another voice. */
    drop() { for (const job of calm.splice(0)) { waiting.delete(job.name); job.done(null); } }, // at once, so that it can be asked for again
    file(name) { const file = path.join(dir, name); return MADE.test(name) && fs.existsSync(file) ? file : null; },
    /** Asks Windows which voices there are. */
    async voices() { if (!voices && await open()) { if (!busy) rest(); } return voices ?? []; },
    get problem() { return problem; },
    close() { closed = true; for (const job of [...urgent.splice(0), ...calm.splice(0)]) job.done(null); stop(); },
  };
}
/** The helper sends the sound alone, without the head of a file. */
function wavHead(size) {
  const b = Buffer.alloc(44); b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(size + 36, 4); b.write('WAVEfmt ', 8, 'latin1'); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SOUND, 24); b.writeUInt32LE(SOUND * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36, 'latin1'); b.writeUInt32LE(size, 40);
  return b;
}

// Gives a spoken line the sound of a ship's computer. Plain arithmetic on the samples: clearly understandable first, robotic second.

/** How strong each choice is. ring: how deep the buzz goes, and its pitch in Hz. comb: an echo of a few milliseconds, which makes a hollow, even tone. */
const EFFECTS = {
  off: null,
  light: { pitch: 1.03, ring: 0.22, hz: 62, comb: 0.32, back: 0.12, ms: 8.5, chorus: 0.3 },
  strong: { pitch: 1.05, ring: 0.3, hz: 68, comb: 0.4, back: 0.28, ms: 9, chorus: 0.34 },
};
const LOUD = 0.13; // the average level of speech that lines are brought to: about -18 dB
const TOP = 0.89; // no peak goes above this: -1 dB

/** The samples (-1 to 1) of a WAV with one channel of 16 bits. Throws for anything else. */
export function readWav(b) {
  if (b.length < 44 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') throw new Error('Not a WAV');
  let rate = 0;
  for (let at = 12; at + 8 <= b.length;) {
    const type = b.toString('latin1', at, at + 4); const size = b.readUInt32LE(at + 4); at += 8;
    if (type === 'fmt ') {
      if (b.readUInt16LE(at) !== 1 || b.readUInt16LE(at + 2) !== 1 || b.readUInt16LE(at + 14) !== 16) throw new Error('Not a WAV with one channel of 16 bits');
      rate = b.readUInt32LE(at + 4);
    } else if (type === 'data') {
      const n = Math.floor(Math.min(size, b.length - at) / 2); const samples = new Float32Array(n);
      for (let i = 0; i < n; i++) samples[i] = b.readInt16LE(at + i * 2) / 32768;
      if (!rate) throw new Error('A WAV without a format');
      return { rate, samples };
    }
    at += size + (size % 2);
  }
  throw new Error('A WAV without sound');
}
export function writeWav({ rate, samples }) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8, 'latin1'); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36, 'latin1'); b.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return b;
}

/** Without the silence before and after the words, so that a line starts at once and the next need not wait. */
function trim(x, rate) {
  const quiet = 0.008; let from = 0; let to = x.length;
  while (from < to && Math.abs(x[from]) < quiet) from++;
  while (to > from && Math.abs(x[to - 1]) < quiet) to--;
  return x.slice(Math.max(0, from - Math.round(rate * 0.01)), Math.min(x.length, to + Math.round(rate * 0.04)));
}
/** One-pole filters: takes away the rumble below `low` Hz and the hiss above `high` Hz. */
function band(x, rate, low, high) {
  const a = Math.exp(-2 * Math.PI * low / rate); const c = 1 - Math.exp(-2 * Math.PI * high / rate); let was = 0; let up = 0; let down = 0;
  return x.map((v) => { up = a * (up + v - was); was = v; down += c * (up - down); return down; });
}
const at = (x, i) => { const n = Math.floor(i); return n < 0 || n + 1 >= x.length ? 0 : x[n] + (x[n + 1] - x[n]) * (i - n); };

/** Level of the loud parts, leaving out the pauses between words. */
export function loudness(x, rate) {
  const step = Math.round(rate * 0.02); const parts = [];
  for (let i = 0; i + step <= x.length; i += step) { let sum = 0; for (let k = i; k < i + step; k++) sum += x[k] * x[k]; parts.push(sum / step); }
  const loud = parts.filter((v) => v > 1e-5);
  return loud.length ? Math.sqrt(loud.reduce((a, b) => a + b, 0) / loud.length) : 0;
}
/** Brings every line to the same loudness. Peaks are rounded off and never cut. */
function level(x, rate) {
  const now = loudness(x, rate); if (!now) return x;
  const gain = LOUD / now; const knee = 0.6;
  return x.map((v) => { const y = v * gain; const size = Math.abs(y); return size <= knee ? y : Math.sign(y) * (knee + (TOP - knee) * Math.tanh((size - knee) / (TOP - knee))); });
}

export function robot(wav, effect = 'light') {
  const { rate, samples } = readWav(wav); const e = EFFECTS[effect]; let x = trim(samples, rate);
  if (e) {
    x = Float32Array.from({ length: Math.floor(x.length / e.pitch) }, (_, i) => at(x, i * e.pitch));
    const gap = Math.round(rate * e.ms / 1000); const dry = x; const tail = gap * 6; const kept = new Float32Array(dry.length + tail); // room for the echo to die out
    for (let i = 0; i < kept.length; i++) {
      const voice = dry[i] ?? 0; const wave = Math.sin(2 * Math.PI * 0.9 * i / rate);
      const second = at(dry, i - rate * (0.017 + 0.0022 * wave)); // a second voice that drifts a little out of tune
      const hollow = (voice + e.chorus * second + e.comb * (dry[i - gap] ?? 0)) + e.back * (kept[i - gap] ?? 0);
      kept[i] = hollow;
    }
    x = kept.map((v, i) => v * (1 - e.ring + e.ring * Math.sin(2 * Math.PI * e.hz * i / rate)));
    x = band(x, rate, 170, 6200);
  }
  x = level(x, rate);
  const fade = Math.min(x.length, Math.round(rate * 0.004)); for (let i = 0; i < fade; i++) { x[i] *= i / fade; x[x.length - 1 - i] *= i / fade; } // no click at either end
  return writeWav({ rate, samples: x });
}

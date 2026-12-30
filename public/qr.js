// Draws a QR code for a short link (up to 53 characters). One fixed size: version 3, correction level L.
const N = 29; const DATA = 55; const CHECK = 15;
const EXP = []; const LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = x & 128 ? (x << 1) ^ 0x11d : x << 1; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function codewords(text) {
  const bytes = [...new TextEncoder().encode(text)];
  if (bytes.length > DATA - 2) throw new Error('Too long for this QR code');
  let bits = '0100' + bytes.length.toString(2).padStart(8, '0') + bytes.map((b) => b.toString(2).padStart(8, '0')).join('') + '0000';
  bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0');
  const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let i = 0; data.length < DATA; i++) data.push(i % 2 ? 0x11 : 0xec);
  let gen = [1];
  for (let i = 0; i < CHECK; i++) { const next = [...gen, 0]; gen.forEach((g, j) => { next[j + 1] ^= mul(g, EXP[i]); }); gen = next; }
  const rest = [...data, ...Array(CHECK).fill(0)];
  for (let i = 0; i < DATA; i++) { const f = rest[i]; gen.forEach((g, j) => { rest[i + j] ^= mul(g, f); }); }
  return [...data, ...rest.slice(DATA)];
}
const MASKS = [(y, x) => (y + x) % 2, (y) => y % 2, (y, x) => x % 3, (y, x) => (y + x) % 3, (y, x) => ((y >> 1) + Math.floor(x / 3)) % 2, (y, x) => ((y * x) % 2) + ((y * x) % 3), (y, x) => (((y * x) % 2) + ((y * x) % 3)) % 2, (y, x) => (((y + x) % 2) + ((y * x) % 3)) % 2];

/** Rows of true (dark) and false (light). */
export function qr(text) {
  const base = Array.from({ length: N }, () => Array(N).fill(null));
  const put = (g, y, x, v) => { if (y >= 0 && x >= 0 && y < N && x < N) g[y][x] = v; };
  for (const [cy, cx] of [[3, 3], [3, N - 4], [N - 4, 3]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(y), Math.abs(x)); put(base, cy + y, cx + x, d !== 2 && d !== 4); }
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) base[22 + y][22 + x] = Math.max(Math.abs(y), Math.abs(x)) !== 1;
  for (let i = 8; i < N - 8; i++) base[6][i] = base[i][6] = i % 2 === 0;
  const format = (g, mask) => {
    const v = (1 << 3) | mask; let r = v << 10; // level L
    for (let i = 14; i >= 10; i--) if ((r >> i) & 1) r ^= 0x537 << (i - 10);
    const f = ((v << 10) | r) ^ 0x5412; const bit = (i) => Boolean((f >> i) & 1);
    for (let i = 0; i < 6; i++) g[i][8] = bit(i);
    g[7][8] = bit(6); g[8][8] = bit(7); g[8][7] = bit(8);
    for (let i = 9; i < 15; i++) g[8][14 - i] = bit(i);
    for (let i = 0; i < 8; i++) g[8][N - 1 - i] = bit(i);
    for (let i = 8; i < 15; i++) g[N - 15 + i][8] = bit(i);
    g[N - 8][8] = true;
  };
  format(base, 0);
  const bits = codewords(text).map((b) => b.toString(2).padStart(8, '0')).join('');
  let best = null;
  MASKS.forEach((m, n) => {
    const g = base.map((r) => [...r]); format(g, n);
    let i = 0;
    for (let right = N - 1; right > 0; right -= 2) {
      if (right === 6) right = 5;
      for (let k = 0; k < N; k++) for (const x of [right, right - 1]) {
        const y = ((right + 1) & 2) === 0 ? N - 1 - k : k;
        if (base[y][x] === null) g[y][x] = (bits[i++] === '1') !== (m(y, x) === 0);
      }
    }
    // The easiest pattern to scan has few long runs, few blocks and an even mix.
    let bad = 0; const lines = [...g, ...g.map((_, x) => g.map((r) => r[x]))].map((l) => l.map(Number).join(''));
    for (const l of lines) { for (const r of l.match(/0{5,}|1{5,}/g) ?? []) bad += r.length - 2; bad += 40 * (l.match(/(?=00001011101|10111010000)/g) ?? []).length; }
    for (let y = 1; y < N; y++) for (let x = 1; x < N; x++) if (g[y][x] === g[y - 1][x] && g[y][x] === g[y][x - 1] && g[y][x] === g[y - 1][x - 1]) bad += 3;
    bad += 10 * Math.floor(Math.abs(g.flat().filter(Boolean).length / (N * N) - 0.5) * 20);
    if (!best || bad < best.bad) best = { bad, g };
  });
  return best.g;
}

/** The same as an SVG path, with the light border scanners need. */
export function qrPath(text) {
  return { size: N + 8, d: qr(text).flatMap((r, y) => r.map((v, x) => (v ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('') };
}

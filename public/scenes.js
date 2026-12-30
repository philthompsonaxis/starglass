// Moving backdrops for the main screen. Each entry returns draw(g, w, h, t, c, s):
//   t seconds, c theme colours, s = { speed: 0..1, warp: true in quantum travel }.
// They are decoration only: anything that matters is shown by the instruments.
// Kept cheap on purpose (no blur, few strokes), because the game needs the graphics card.
const TAU = Math.PI * 2;
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const rnd = Math.random;
const line = (g, ...p) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
const neon = (g, col, a, w, path) => { g.strokeStyle = col; g.beginPath(); path(); g.globalAlpha = a * 0.28; g.lineWidth = w * 4; g.stroke(); g.globalAlpha = a; g.lineWidth = w; g.stroke(); };
const wash = (g, w, h, x, y, r, col, a) => { const f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, col); f.addColorStop(1, 'transparent'); g.globalAlpha = a; g.fillStyle = f; g.fillRect(0, 0, w, h); };
const poly = (g, x, y, r, n, a = 0) => { for (let i = 0; i <= n; i++) g[i ? 'lineTo' : 'moveTo'](x + r * Math.cos(a + (i / n) * TAU), y + r * Math.sin(a + (i / n) * TAU)); };

function starfield(count, wide) {
  const st = many(count, () => [rnd() * 2 - 1, rnd() * 2 - 1, rnd()]);
  let last = 0;
  return (g, w, h, t, c, s) => {
    const dt = Math.min(0.1, t - last); last = t;
    const v = 0.03 + s.speed * 0.25 + (s.warp ? 1.4 : 0); const m = Math.max(w, h) * 0.6;
    for (const p of st) {
      p[2] -= dt * v; if (p[2] <= 0.03) { p[0] = rnd() * 2 - 1; p[1] = rnd() * 2 - 1; p[2] = 1; }
      const z2 = p[2] + 0.012 + v * wide; const x = w / 2 + (p[0] / p[2]) * m * 0.5; const y = h / 2 + (p[1] / p[2]) * m * 0.5;
      if (x < 0 || x > w || y < 0 || y > h) continue;
      g.strokeStyle = p[0] > 0.7 ? c.glow2 : p[1] > 0 ? c.accent : c.glow; g.globalAlpha = (1 - p[2]) * 0.8; g.lineWidth = 1 + (1 - p[2]) * 1.6;
      line(g, [x, y], [w / 2 + (p[0] / z2) * m * 0.5, h / 2 + (p[1] / z2) * m * 0.5]);
    }
  };
}

export const SCENES = {
  stars: () => { const f = starfield(70, 0.02); return (g, w, h, t, c, s) => { wash(g, w, h, w * 0.8, 0, w * 0.7, c.glow, 0.25); f(g, w, h, t, c, s); }; },
  warp: () => {
    const f = starfield(130, 0.09);
    return (g, w, h, t, c, s) => {
      wash(g, w, h, w, 0, w * 0.95, c.glow, 0.6); wash(g, w, h, 0, h, w * 0.5, c.glow, 0.25); f(g, w, h, t, c, s);
      for (let i = 0; i < 4; i++) { const u = (t * 0.07 + i / 4) % 1; neon(g, c.glow, 0.45 * (1 - u), 1.2, () => { const x = w * (1.1 - u * 1.3); g.moveTo(x, 0); g.lineTo(x - h * 0.35, h); }); }
    };
  },
  orbit: () => (g, w, h, t, c) => {
    const x = w * 0.5; const y = h * 1.75; const r = h * 1.15;
    const f = g.createRadialGradient(x, y, r * 0.9, x, y, r * 1.18); f.addColorStop(0, 'transparent'); f.addColorStop(0.32, c.glow); f.addColorStop(1, 'transparent');
    g.globalAlpha = 0.75; g.fillStyle = f; g.fillRect(0, 0, w, h);
    neon(g, c.line, 0.7, 1.5, () => g.arc(x, y, r, 0, TAU));
    for (let i = 0; i < 4; i++) { const R = h * (0.3 + i * 0.17); const a = t * (0.35 - i * 0.06) + i * 2; g.save(); g.translate(w / 2, h * 0.42); g.rotate(-0.35 + i * 0.22); neon(g, i % 2 ? c.glow2 : c.glow, 0.32, 1, () => g.ellipse(0, 0, R * 1.5, R * 0.5, 0, 0, TAU)); g.fillStyle = c.ink; g.globalAlpha = 0.9; g.beginPath(); g.arc(R * 1.5 * Math.cos(a), R * 0.5 * Math.sin(a), 3, 0, TAU); g.fill(); g.restore(); }
  },
  crt: () => (g, w, h, t, c) => {
    wash(g, w, h, w / 2, h / 2, w * 0.7, c.glow, 0.22);
    g.fillStyle = c.line; g.globalAlpha = 0.1; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1.5);
    const y = ((t * 0.16) % 1.3) * h; const f = g.createLinearGradient(0, y - h * 0.22, 0, y); f.addColorStop(0, 'transparent'); f.addColorStop(1, c.glow); g.fillStyle = f; g.globalAlpha = 0.22; g.fillRect(0, y - h * 0.22, w, h * 0.22);
    for (let i = 0; i < 2; i++) neon(g, i ? c.glow2 : c.glow, 0.3, 1.4, () => { for (let x = 0; x <= w; x += 8) { const v = h * (0.72 + i * 0.1) + Math.sin(x * 0.025 + t * (2 + i)) * Math.sin(x * 0.006 + t * 0.7) * h * 0.09; g[x ? 'lineTo' : 'moveTo'](x, v); } });
  },
  aurora: () => (g, w, h, t, c) => {
    for (let k = 0; k < 3; k++) { const col = [c.glow, c.glow2, c.glow][k]; for (let x = 0; x < w; x += 4) { const u = x / w; const y = h * (0.28 + k * 0.13 + 0.12 * Math.sin(u * 5 + t * 0.4 + k) + 0.05 * Math.sin(u * 13 - t * 0.6)); const len = h * (0.2 + 0.14 * Math.sin(u * 9 + t * 0.8 + k * 2)); const f = g.createLinearGradient(0, y - len, 0, y); f.addColorStop(0, 'transparent'); f.addColorStop(0.7, col); f.addColorStop(1, 'transparent'); g.fillStyle = f; g.globalAlpha = 0.34 - k * 0.05; g.fillRect(x, y - len, 4, len); } }
    wash(g, w, h, w / 2, h * 1.2, w * 0.7, c.glow2, 0.22);
  },
  sparks: () => {
    const ps = many(46, () => [0, 0, 0, 0, 2]); let last = 0;
    return (g, w, h, t, c) => {
      const dt = Math.min(0.1, t - last); last = t; const sx = w * (0.5 + 0.36 * Math.sin(t * 0.5)); const sy = h * 0.9;
      wash(g, w, h, sx, sy, h * 0.75, c.glow, 0.5 + 0.12 * Math.sin(t * 31));
      g.strokeStyle = c.glow; g.lineWidth = 1; g.globalAlpha = 0.16; for (let x = -h; x < w; x += 46) line(g, [x, h], [x + h, 0]);
      for (const p of ps) { p[4] += dt; if (p[4] > 1.3) { p[0] = sx; p[1] = sy; p[2] = (rnd() - 0.5) * w * 0.9; p[3] = -rnd() * h * 1.1; p[4] = rnd() * 0.3; } p[3] += h * 1.3 * dt; const x = p[0]; const y = p[1]; p[0] += p[2] * dt; p[1] += p[3] * dt; g.strokeStyle = p[4] < 0.4 ? c.ink : c.glow2; g.globalAlpha = Math.max(0, 1 - p[4] / 1.3); g.lineWidth = 2; line(g, [x, y], [p[0], p[1]]); }
    };
  },
  grid: () => (g, w, h, t, c, s) => {
    const y0 = h * 0.52; wash(g, w, h, w / 2, y0, w * 0.55, c.glow2, 0.4);
    const r = h * 0.24; g.fillStyle = c.glow2; for (let i = 0; i < 9; i++) { const a = i / 9; const y = y0 - r * (1 - a); const x = Math.sqrt(Math.max(0, r * r - (y0 - y) ** 2)); g.globalAlpha = 0.5 - a * 0.3; g.fillRect(w / 2 - x, y, x * 2, (r / 9) * (0.85 - a * 0.5)); }
    neon(g, c.glow, 0.8, 1.5, () => { g.moveTo(0, y0); g.lineTo(w, y0); });
    for (let i = 0; i < 12; i++) { const z = (i + ((t * (0.35 + s.speed * 2 + (s.warp ? 5 : 0))) % 1)) / 12; const y = y0 + (h - y0) * z ** 2.4; neon(g, c.glow, 0.55 * z, 1.1, () => { g.moveTo(0, y); g.lineTo(w, y); }); }
    neon(g, c.glow, 0.35, 1, () => { for (let i = -14; i <= 14; i++) { g.moveTo(w / 2 + i * w * 0.035, y0); g.lineTo(w / 2 + i * w * 0.22, h); } });
  },
  ripple: () => (g, w, h, t, c) => {
    wash(g, w, h, w / 2, h * 0.42, w * 0.6, c.glow, 0.42);
    for (let i = 0; i < 7; i++) { const u = (t * 0.09 + i / 7) % 1; neon(g, i % 3 ? c.glow : c.glow2, 0.5 * (1 - u), 1.3, () => g.arc(w / 2, h * 0.42, u * w * 0.75, i + t * 0.2, i + t * 0.2 + 4.4)); }
    for (let i = 0; i < 22; i++) { const a = i * 2.4 + t * 0.12; const r = w * (0.12 + ((i * 0.618) % 1) * 0.42); const x = w / 2 + r * Math.cos(a); const y = h * 0.42 + r * 0.7 * Math.sin(a); g.strokeStyle = c.accent; g.globalAlpha = 0.25 + 0.25 * Math.sin(t * 1.5 + i); g.lineWidth = 1; g.beginPath(); poly(g, x, y, 5 + (i % 4) * 2, 3, a); g.stroke(); }
  },
  hex: () => (g, w, h, t, c) => {
    wash(g, w, h, 0, h / 2, w * 0.45, c.glow, 0.5); wash(g, w, h, w, h / 2, w * 0.45, c.glow, 0.5); wash(g, w, h, w / 2, h, w * 0.5, c.glow2, 0.25);
    const r = Math.max(20, w / 24); const dx = r * 1.5; const dy = r * Math.sqrt(3);
    for (let i = 0; i * dx < w + r; i++) for (let j = 0; j * dy < h + dy; j++) { const x = i * dx; const y = j * dy + (i % 2 ? dy / 2 : 0); const d = Math.hypot(x - w / 2, y - h / 2) / w; const p = Math.max(0, Math.sin(d * 14 - t * 1.6)) ** 6; const k = Math.sin(i * 12.9 + j * 78.2) > 0.93 ? 0.35 : 0; g.beginPath(); poly(g, x, y, r * 0.92, 6); g.strokeStyle = p > 0.3 ? c.glow : c.glow2; g.globalAlpha = 0.12 + p * 0.45; g.lineWidth = 1.2; g.stroke(); if (k) { g.fillStyle = c.glow; g.globalAlpha = k * (0.5 + 0.5 * Math.sin(t * 2 + i)); g.fill(); } }
  },
  speed: () => {
    const ls = many(34, () => [rnd(), rnd(), 0.3 + rnd()]);
    return (g, w, h, t, c, s) => {
      wash(g, w, h, w / 2, h, w * 0.7, c.glow, 0.3);
      const v = 0.12 + s.speed * 0.9 + (s.warp ? 2 : 0);
      for (const [a, y, k] of ls) { const x = ((a + t * v * k) % 1.4) - 0.2; const len = 0.06 + v * 0.12 * k; g.strokeStyle = k > 1.1 ? c.glow2 : c.glow; g.globalAlpha = 0.45 * k; g.lineWidth = k * 1.6; const Y = y * h; line(g, [x * w, Y], [(x - len) * w, Y]); }
      for (let i = 0; i < 3; i++) neon(g, c.glow, 0.28, 1, () => g.arc(w / 2, h * 1.5, h * (0.9 + i * 0.14), 0, TAU));
    };
  },
  reticle: () => (g, w, h, t, c) => {
    wash(g, w, h, w / 2, h * 0.3, w * 0.6, c.glow, 0.35);
    const d = Math.max(24, w / 22); g.strokeStyle = c.line; g.lineWidth = 1; g.globalAlpha = 0.13; for (let x = d / 2; x < w; x += d) line(g, [x, 0], [x, h]); for (let y = d / 2; y < h; y += d) line(g, [0, y], [w, y]);
    const x = w * (0.5 + 0.3 * Math.sin(t * 0.23)); const y = h * (0.45 + 0.25 * Math.sin(t * 0.31)); const r = h * 0.13;
    neon(g, c.glow2, 0.6, 1.4, () => { for (let i = 0; i < 4; i++) { const a = i * (Math.PI / 2) + t * 0.4; g.moveTo(x + r * Math.cos(a + 0.35), y + r * Math.sin(a + 0.35)); g.arc(x, y, r, a + 0.35, a + 1.2); } });
    neon(g, c.glow, 0.35, 1, () => { g.moveTo(x, 0); g.lineTo(x, y - r * 1.4); g.moveTo(x, y + r * 1.4); g.lineTo(x, h); g.moveTo(0, y); g.lineTo(x - r * 1.4, y); g.moveTo(x + r * 1.4, y); g.lineTo(w, y); });
    neon(g, c.glow, 0.3, 1.2, () => { for (let i = 0; i < 8; i++) { const a = i * (Math.PI / 4) - t * 0.1; g.moveTo(w / 2 + h * 0.4 * Math.cos(a), h / 2 + h * 0.4 * Math.sin(a)); g.lineTo(w / 2 + h * 0.75 * Math.cos(a), h / 2 + h * 0.75 * Math.sin(a)); } });
  },
  radar: () => (g, w, h, t, c) => {
    const x = w / 2; const y = h * 0.5; const R = Math.hypot(w, h) / 2; const a = t * 0.9;
    for (let i = 0; i < 26; i++) { g.fillStyle = c.glow; g.globalAlpha = 0.24 * (1 - i / 26) ** 1.6; g.beginPath(); g.moveTo(x, y); g.arc(x, y, R, a - (i + 1) * 0.045, a - i * 0.045); g.fill(); }
    neon(g, c.glow, 0.7, 1.4, () => { g.moveTo(x, y); g.lineTo(x + R * Math.cos(a), y + R * Math.sin(a)); });
    for (let i = 1; i < 6; i++) neon(g, c.line, 0.22, 1, () => g.arc(x, y, (R * i) / 5.5, 0, TAU));
    g.strokeStyle = c.line; g.globalAlpha = 0.2; g.lineWidth = 1; line(g, [x, 0], [x, h]); line(g, [0, y], [w, y]);
  },
  clouds: () => (g, w, h, t, c) => {
    for (let k = 0; k < 6; k++) { const y0 = h * (0.3 + k * 0.13); g.fillStyle = k % 2 ? c.glow2 : c.glow; g.globalAlpha = 0.15; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 14) g.lineTo(x, y0 + Math.sin(x * 0.006 * (1 + k * 0.2) + t * (0.12 + k * 0.05) + k) * h * 0.06 + Math.sin(x * 0.017 - t * 0.2 + k * 3) * h * 0.02); g.lineTo(w, h); g.fill(); }
    wash(g, w, h, w * 0.75, h * 0.16, h * 0.6, c.ink, 0.22);
    for (const m of [0, 1]) for (let i = 0; i < 3; i++) neon(g, c.ink, 0.36 - i * 0.1, 1.6, () => { const x = m ? w - 14 - i * 22 : 14 + i * 22; const q = m ? -1 : 1; g.moveTo(x + q * h * 0.1, 0); g.lineTo(x, h * 0.16); g.lineTo(x, h * 0.84); g.lineTo(x + q * h * 0.1, h); });
  },
  mandala: () => (g, w, h, t, c) => {
    wash(g, w, h, w / 2, h / 2, w * 0.6, c.glow, 0.45);
    for (let k = 0; k < 5; k++) { const n = 6 + k * 4; const R = h * (0.14 + k * 0.13); for (let i = 0; i < n; i++) { const a = (i / n) * TAU + t * (k % 2 ? -0.07 : 0.09); const x = w / 2 + R * 1.25 * Math.cos(a); const y = h / 2 + R * Math.sin(a); g.strokeStyle = k % 2 ? c.glow2 : c.glow; g.globalAlpha = 0.42 - k * 0.04; g.lineWidth = 1.3; g.beginPath(); g.ellipse(x, y, h * 0.075, h * 0.034, a, 0, TAU); g.stroke(); } }
  },
  ribbons: () => (g, w, h, t, c) => {
    wash(g, w, h, w / 2, 0, w * 0.7, c.glow, 0.5); wash(g, w, h, w / 2, h, w * 0.5, c.glow2, 0.22);
    for (let i = 0; i < 16; i++) { g.strokeStyle = i % 5 === 0 ? c.glow2 : c.glow; g.globalAlpha = 0.14 + 0.025 * i; g.lineWidth = 1.4; g.beginPath(); for (let y = 0; y <= h; y += 12) { const u = y / h; g[y ? 'lineTo' : 'moveTo'](w / 2 + Math.sin(u * 4 + t * 0.5 + i * 0.16) * w * (0.08 + i * 0.026) * (i % 2 ? 1 : -1), y); } g.stroke(); }
  },
  embers: () => {
    const ps = many(60, () => [rnd(), rnd(), 0.3 + rnd()]);
    const roots = many(9, (i) => many(8, (j) => [i / 8 + (rnd() - 0.5) * 0.1 * j * 0.6, j / 7]));
    return (g, w, h, t, c, s) => {
      wash(g, w, h, w / 2, h * 1.1, w * 0.75, c.glow, 0.55 + 0.1 * Math.sin(t * 1.3));
      roots.forEach((r, i) => neon(g, c.glow, 0.16 + 0.26 * Math.max(0, Math.sin(t * 1.1 + i * 1.7)), 1.5, () => r.forEach(([x, y], j) => g[j ? 'lineTo' : 'moveTo'](x * w, h - y * h * 0.8))));
      for (const [x, y, k] of ps) { const u = (y + t * (0.05 + s.speed * 0.2) * k) % 1; g.fillStyle = k > 0.9 ? c.glow2 : c.glow; g.globalAlpha = 0.9 * (1 - u); const z = 1 + k * 2; g.fillRect((x + 0.02 * Math.sin(t * k * 2 + y * 9)) * w, h * (1 - u), z, z); }
    };
  },
  shards: () => {
    const ps = many(20, () => [rnd(), rnd(), rnd() * TAU, 0.4 + rnd(), 3 + Math.floor(rnd() * 3)]);
    return (g, w, h, t, c) => {
      wash(g, w, h, w * 0.2, 0, w * 0.7, c.glow, 0.5); wash(g, w, h, w, h, w * 0.35, c.glow2, 0.3);
      for (const [x, y, a, k, n] of ps) { const X = ((x + t * 0.008 * k) % 1.1) * w; const Y = (y + 0.02 * Math.sin(t * 0.4 + a)) * h; const r = h * 0.07 * k; g.beginPath(); poly(g, X, Y, r, n, a + t * 0.14 * k); g.fillStyle = c.glow; g.globalAlpha = 0.14; g.fill(); g.strokeStyle = k > 1.1 ? c.glow2 : c.line; g.globalAlpha = 0.42; g.lineWidth = 1.1; g.stroke(); g.beginPath(); poly(g, X, Y, r * 0.5, n, a - t * 0.2); g.globalAlpha = 0.25; g.stroke(); }
    };
  },
  terrain: () => (g, w, h, t, c, s) => {
    wash(g, w, h, w / 2, h * 0.45, w * 0.55, c.glow, 0.32); const adv = t * (0.5 + s.speed * 3); const f = adv % 1; const base = Math.floor(adv);
    for (let i = 13; i >= 0; i--) { const z = (i + 1 - f) / 14; const y0 = h * (0.46 + 0.56 * (1 - z) ** 2); const amp = h * 0.6 * (1 - z * 0.75); neon(g, i % 5 === 0 ? c.glow2 : c.glow, 0.1 + 0.5 * (1 - z), 1.1, () => { for (let j = 0; j <= 22; j++) { const q = i + base; const n = (Math.sin(j * 1.7 + q * 0.6) + Math.sin(j * 0.6 - q * 0.9)) * 0.5; const edge = Math.abs(j / 11 - 1); g[j ? 'lineTo' : 'moveTo'](w / 2 + ((j - 11) * w * 0.12) / (0.35 + z), y0 - Math.max(0, n) * amp * edge); } }); }
  },
  glitch: () => (g, w, h, t, c) => {
    wash(g, w, h, w * 0.3, h * 0.6, w * 0.6, c.glow, 0.25); g.fillStyle = c.line; g.globalAlpha = 0.1; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1.5);
    const k = Math.floor(t * 7); const r = (n) => { const v = Math.sin((k + n) * 91.7) * 43758.5; return v - Math.floor(v); };
    for (let i = 0; i < 7; i++) if (r(i) > 0.45) { g.fillStyle = i % 3 ? c.glow : c.glow2; g.globalAlpha = 0.22; g.fillRect(r(i + 9) * w * 0.8, r(i + 5) * h, (0.05 + r(i + 2) * 0.3) * w, 2 + r(i + 1) * 12); }
    for (let i = 0; i < 26; i++) { const x = ((i + 0.5) / 26) * w; const y = (t * (0.08 + ((i * 7) % 5) * 0.03) + ((i * 37) % 10) / 10) % 1.2; for (let j = 0; j < 7; j++) { g.fillStyle = j ? c.glow : c.ink; g.globalAlpha = 0.38 * (1 - j / 7); g.fillRect(x, (y - j * 0.035) * h, 5 + ((i * j) % 3) * 4, 5); } }
  },
  contour: () => (g, w, h, t, c) => {
    wash(g, w, h, w, h, w * 0.5, c.glow2, 0.35); wash(g, w, h, 0, 0, w * 0.5, c.glow, 0.18);
    for (const [x, y, n, q] of [[0.25, 0.4, 8, 0], [0.78, 0.62, 9, 2]]) for (let i = 1; i <= n; i++) { g.strokeStyle = i % 4 ? c.glow : c.glow2; g.globalAlpha = 0.34 - i * 0.02; g.lineWidth = 1.2; g.beginPath(); for (let k = 0; k <= 40; k++) { const a = (k / 40) * TAU; const r = h * 0.075 * i * (1 + 0.16 * Math.sin(a * 3 + q + i * 0.3) + 0.1 * Math.sin(a * 5 - t * 0.35 + q)); g[k ? 'lineTo' : 'moveTo'](x * w + r * 1.4 * Math.cos(a), y * h + r * Math.sin(a)); } g.stroke(); }
    const u = (t * 0.14) % 1; neon(g, c.glow2, 0.55 * (1 - u), 1.6, () => g.arc(w * 0.25, h * 0.4, u * w * 0.8, 0, TAU));
  },
};

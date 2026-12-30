// A turning wireframe of a generic craft in the maker's style (not a model of a real ship).
// Hull health sets its colour, shield level the bubble, engine power the exhaust.
import { level } from './limits.js';

const TAU = Math.PI * 2;

function mesh({ n, body, wings, pods }) {
  const v = []; const e = [];
  const tube = (rings, sides, ox = 0, oy = 0) => {
    const start = v.length;
    rings.forEach(([z, rx, ry], r) => {
      for (let i = 0; i < sides; i++) {
        const a = ((i + 0.5) / sides) * TAU;
        v.push([ox + rx * Math.cos(a), oy + ry * Math.sin(a), z]);
        e.push([start + r * sides + i, start + r * sides + ((i + 1) % sides)]);
        if (r) e.push([start + (r - 1) * sides + i, start + r * sides + i]);
      }
    });
  };
  tube(body, n);
  const jets = [];
  for (const m of [1, -1]) {
    for (const w of wings) {
      const s = v.length;
      w.forEach(([x, y, z], i) => { v.push([x * m, y, z], [x * m, y - 0.03, z]); e.push([s + i * 2, s + ((i + 1) % w.length) * 2], [s + i * 2 + 1, s + ((i + 1) % w.length) * 2 + 1], [s + i * 2, s + i * 2 + 1]); });
    }
    for (const [x, y, z, r, len] of pods) { tube([[z - len / 2, r * 0.7, r * 0.7], [z - len / 4, r, r], [z + len / 2, r * 0.8, r * 0.8]], 6, x * m, y); jets.push([x * m, y, z + len / 2, r]); }
  }
  return { v, e, jets };
}

export function hologram(hull) {
  const { v, e, jets } = mesh(hull);
  return (g, w, h, t, c, s) => {
    g.clearRect(0, 0, w, h);
    const yaw = t * 0.45; const tilt = 0.42 + 0.06 * Math.sin(t * 0.5);
    const [sy, cy, sx, cx] = [Math.sin(yaw), Math.cos(yaw), Math.sin(tilt), Math.cos(tilt)];
    const k = Math.min(w * 0.36, h * 0.52); const ox = w / 2; const oy = h * 0.46;
    const P = ([x, y, z]) => { const X = x * cy + z * sy; const Z = z * cy - x * sy; const Y = -y * cx + Z * sx; const d = 3.4 / (3.4 - (y * sx + Z * cx) * 0.55); return [ox + X * k * d, oy + Y * k * d, d]; };
    g.lineJoin = 'round'; g.globalCompositeOperation = 'lighter';
    // projector base
    g.strokeStyle = c.glow;
    for (let i = 1; i < 4; i++) { g.globalAlpha = 0.4 / i; g.lineWidth = 1.5; g.beginPath(); g.ellipse(ox, h * 0.9, k * (0.35 + i * 0.25), k * (0.05 + i * 0.045), 0, t * (i % 2 ? 0.6 : -0.5), t * (i % 2 ? 0.6 : -0.5) + 4.6); g.stroke(); }
    const beam = g.createLinearGradient(0, h * 0.92, 0, h * 0.15); beam.addColorStop(0, c.glow); beam.addColorStop(1, 'transparent');
    g.globalAlpha = 0.13; g.fillStyle = beam; g.beginPath(); g.moveTo(ox - k * 0.5, h * 0.9); g.lineTo(ox - k * 1.25, h * 0.1); g.lineTo(ox + k * 1.25, h * 0.1); g.lineTo(ox + k * 0.5, h * 0.9); g.fill();
    // hull
    const p = v.map(P);
    const col = { crit: c.crit, warn: c.warn }[level('hull', s.hull)] ?? c.line;
    g.beginPath(); for (const [a, b] of e) { g.moveTo(p[a][0], p[a][1]); g.lineTo(p[b][0], p[b][1]); }
    g.strokeStyle = c.glow; g.globalAlpha = 0.22; g.lineWidth = Math.max(3, k / 45); g.stroke();
    g.strokeStyle = col; g.globalAlpha = 0.85; g.lineWidth = 1.2; g.stroke();
    g.fillStyle = c.ink; g.globalAlpha = 0.9; for (const [x, y, d] of p) if (d > 1.05) g.fillRect(x - 1, y - 1, 2, 2);
    if (s.engines) for (const [x, y, z, r] of jets) {
      const a = P([x, y, z]); const len = 0.18 + 0.3 * s.speed + 0.03 * Math.sin(t * 40 + x); const b = P([x, y, z + len]);
      g.strokeStyle = c.glow2; g.lineCap = 'round'; g.globalAlpha = 0.35; g.lineWidth = r * k * 1.3; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.globalAlpha = 0.9; g.lineWidth = r * k * 0.4; g.stroke();
    }
    // shield bubble
    if (s.shield > 0.02) { g.strokeStyle = c.accent; g.lineWidth = 1; for (let i = 0; i < 5; i++) { g.globalAlpha = 0.34 * s.shield; g.beginPath(); g.ellipse(ox, oy, k * 1.32 * Math.abs(Math.sin(yaw + (i * Math.PI) / 5)), k * 0.8, 0, 0, TAU); g.stroke(); } g.globalAlpha = 0.6 * s.shield; g.lineWidth = 2; g.beginPath(); g.ellipse(ox, oy, k * 1.32, k * 0.8, 0, 0, TAU); g.stroke(); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  };
}

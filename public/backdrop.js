// Draws the moving scene and the hologram. Capped at 30 pictures a second at reduced size, stopped
// while the window is hidden, and drawn once per theme or size change when motion is off.
import { SCENES } from './scenes.js';
import { report } from './guard.js';

/** Draws, and says whether that worked. What fails is wiped, and its caller stops drawing it. */
function paint(where, g, draw) { try { draw(); return true; } catch (e) { report(where, e); g.reset?.(); g.clearRect(0, 0, g.canvas.width, g.canvas.height); return false; } }

export function createBackdrop(canvas) {
  const g = canvas.getContext('2d');
  let theme = null; let draw = null; let extras = []; let moving = true; let last = 0; let stale = true; let speed = 0;
  const fit = (c, k) => { const r = [Math.round(c.clientWidth * k), Math.round(c.clientHeight * k)]; if (c.width === r[0] && c.height === r[1]) return false; [c.width, c.height] = r; return true; };
  return {
    theme(t) { theme = { ...t, warn: '#ffc21a', crit: t.crit ?? '#ff4d55' }; draw = null; paint(`scene ${t.scene}`, g, () => { draw = SCENES[t.scene](); }); stale = true; },
    extras(list) { extras = list.map((e) => ({ canvas: e.canvas, draw: e.draw, g: e.canvas.getContext('2d') })); stale = true; },
    moving(on) { moving = on; stale = true; },
    tick(now, vehicle) {
      if (!theme || (moving ? now - last < 32 : now - last < 1000 && !stale)) return;
      last = now;
      speed += (Math.min(1, Math.abs(vehicle?.speed ?? 0) / 400) - speed) * 0.08;
      const s = { speed, warp: vehicle?.jump?.state === 'traveling', hull: vehicle?.hull, shield: vehicle?.shields?.level ?? 0, engines: Boolean(vehicle?.power?.engines) };
      const t = moving ? now / 1000 : 4;
      const resized = fit(canvas, Math.min(1, 900 / Math.max(1, canvas.clientWidth)));
      if (draw && (moving || stale || resized) && canvas.width) {
        g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, canvas.width, canvas.height); g.globalCompositeOperation = 'lighter';
        if (!paint(`scene ${theme.scene}`, g, () => draw(g, canvas.width, canvas.height, t, theme, s))) draw = null;
      }
      for (const e of extras) { if (!e.canvas.clientWidth) continue; fit(e.canvas, Math.min(1.5, devicePixelRatio)); if (!paint('a gauge', e.g, () => e.draw(e.g, e.canvas.width, e.canvas.height, t, theme, s))) extras = extras.filter((x) => x !== e); }
      stale = false;
    },
  };
}

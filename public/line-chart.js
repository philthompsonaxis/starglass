// A line of the last 60 seconds. A gap in the readings is a gap in the line.
import { set, show } from './shared.js';

const WINDOW_MS = 60000;
const GAP_MS = 2000;

export function lineChart(fig, name, fmt, floor) {
  fig.innerHTML = '<svg viewBox="0 0 600 100" preserveAspectRatio="none" role="img"><line class="base" x1="0" x2="600" y1="99" y2="99"/><path class="area"/><path class="line"/></svg><div class="hair" hidden></div><div class="tip" hidden><b></b> <span></span></div>';
  fig.firstChild.setAttribute('aria-label', `${name}, last 60 seconds`);
  const [line, area, hair, tip] = ['.line', '.area', '.hair', '.tip'].map((s) => fig.querySelector(s));
  let points = [];
  let mouse = null;
  fig.onpointermove = (e) => { const r = fig.getBoundingClientRect(); mouse = (e.clientX - r.left) / r.width; };
  fig.onpointerleave = () => { mouse = null; show(hair, false); show(tip, false); };
  return {
    clear() { points = []; },
    push(t, v) {
      if (points.length && t - points.at(-1)[0] < 200) return;
      if (points.length && t - points.at(-1)[0] > GAP_MS) points.push([t - 1, null]);
      points.push([t, Number.isFinite(v) ? v : null]);
      while (points[0][0] < t - WINDOW_MS - 500) points.shift();
    },
    draw(now) {
      const known = points.filter((p) => p[1] != null);
      const lo = Math.min(0, ...known.map((p) => p[1]));
      const hi = Math.max(floor, ...known.map((p) => p[1]));
      const x = (t) => 1 - (now - t) / WINDOW_MS;
      line.setAttribute('d', points.map(([t, v], i) => (v == null ? '' : `${points[i - 1]?.[1] == null ? 'M' : 'L'}${(x(t) * 600).toFixed(1)} ${(99 - ((v - lo) / (hi - lo)) * 95).toFixed(1)}`)).join(''));
      area.setAttribute('d', line.getAttribute('d').replace(/M([\d.-]+) [^M]*? ?([\d.-]+) [\d.-]+(?=M|$)/g, (run, a, b) => `${run}L${b} 99L${a} 99Z`));
      if (mouse == null || !known.length) return;
      const near = known.reduce((a, b) => (Math.abs(x(b[0]) - mouse) < Math.abs(x(a[0]) - mouse) ? b : a));
      const at = Math.min(1, Math.max(0, x(near[0])));
      show(hair, true); show(tip, true);
      hair.style.left = tip.style.left = `${at * 100}%`;
      tip.style.transform = `translateX(${at > 0.5 ? 'calc(-100% - 8px)' : '8px'})`;
      set(tip.children[0], fmt(near[1]));
      set(tip.children[1], `${Math.round((now - near[0]) / 1000)} s ago`);
    },
  };
}

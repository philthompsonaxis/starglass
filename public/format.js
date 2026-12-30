export const DASH = '–';
const ok = (v) => typeof v === 'number' && Number.isFinite(v);
export const num = (v, d = 0) => (ok(v) ? v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/^-(?=[0.]+$)/, '') : DASH); // a tiny negative number is 0, not -0
export const pct = (v) => (ok(v) ? `${Math.round(v * 100)}` : DASH);

/** Metres, stepped like the in-game HUD. A height beyond any world shows nothing. */
export function altitude(m) {
  if (!ok(m) || Math.abs(m) >= 1e6) return [DASH, ''];
  return Math.abs(m) >= 10000 ? [num(m / 1000, 1), 'km'] : [num(m), 'm'];
}
/** The game sends a height only near a planet or moon. Without any flight readings nothing is known, so that is not space. */
export const inSpace = (v) => v != null && v.altitude == null && (v.speed != null || v.heading != null);
export function distance(m) {
  if (!ok(m)) return DASH;
  m = Math.max(0, m);
  if (m < 1e3) return `${num(m)} m`;
  if (m < 1e6) return `${num(m / 1e3, 1)} km`;
  if (m < 1e9) return `${num(m / 1e6, 2)} Mm`;
  return `${num(m / 1e9, 2)} Gm`;
}
/** Metres per second to km/h, shortened during quantum travel. */
export function speed(ms) {
  if (!ok(ms)) return DASH;
  const k = ms * 3.6;
  if (k >= 1e9) return `${num(k / 1e9, 2)}B`;
  if (k >= 1e6) return `${num(k / 1e6, 1)}M`;
  return num(k);
}
export function clock(seconds) {
  if (!ok(seconds)) return DASH;
  const s = Math.max(0, Math.ceil(seconds));
  const p = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return h ? `${h}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`;
}
export const signed = (v) => (ok(v) ? `${v > 0 ? '+' : v < 0 ? '−' : ''}${num(Math.abs(v))}` : DASH);
/** some_value -> "Some value" */
export function word(value) {
  if (!value) return DASH;
  const w = value.replaceAll('_', ' ');
  return w[0].toUpperCase() + w.slice(1);
}
export function actionLabel(name) {
  const w = name.replace(/^(v|pl|ui)_/, '').replaceAll('_', ' ');
  return (w[0].toUpperCase() + w.slice(1)).replace(/\b(ifcs|vtol|esp|scm|nav|atc|hud|ui)\b/gi, (m) => m.toUpperCase());
}
/** Commands that need a second press, on every screen and page. This is the only list. */
const RISKY = new Set(['v_emergency_exit', 'v_power_set_off', 'v_power_toggle', 'v_ifcs_core_toggle']);
export const isDangerous = (name) => RISKY.has(name) || /destruct|eject|jettison|detonat|scuttle|suicide/i.test(name);

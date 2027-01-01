// The look of the pages: the colours, the font of the titles and the corners of who made the ship you are in, or of the one look
// the player picked for these pages. The screens have a look of their own. The makers are in makers/, the same ones the touch screens use.
import { THEMES, themeFor } from './themes.js';

/** Star Glass's own, until a maker is known. */
const OWN = { shape: 'oct', display: '"Jost"', ds: 0.95, style: 'normal', bg: '#070b10', line: '#5aa9d6', ink: '#eef6fb', dim: '#9db4c4', accent: '#6fd0ff', onAccent: '#04182a', glow: '#1c6fb0', hull: THEMES.ORIG.hull };
const slant = 'polygon(0 0,100% 0,calc(100% - 10px) 100%,0 100%)'; const plate = 'polygon(0 0,calc(100% - 9px) 0,100% 9px,100% 100%,9px 100%,0 calc(100% - 9px))';
const oct = 'polygon(8px 0,calc(100% - 8px) 0,100% 8px,100% calc(100% - 8px),calc(100% - 8px) 100%,8px 100%,0 calc(100% - 8px),0 8px)'; const notch = 'polygon(0 0,calc(100% - 11px) 0,100% 11px,100% 100%,0 100%)';
const CUTS = { slant, shard: slant, blade: slant, plate, patch: plate, oct, chamfer: oct, chunky: oct, bracket: notch, leaf: notch };
const LAST = 'last-maker';

/** The code of the look for the pages: the picked one, else that of the craft, else that of the last craft, else null for Star Glass's own. */
export function lookFor(picked, craft, last = null) {
  if (Object.hasOwn(THEMES, picked ?? '')) return picked === 'DEFAULT' ? null : picked;
  const now = craft ? themeFor(craft) : 'DEFAULT'; if (now !== 'DEFAULT') return now;
  return !craft && last !== 'DEFAULT' && Object.hasOwn(THEMES, last ?? '') ? last : null;
}
export const themeOfPages = (code) => (code ? THEMES[code] : OWN);
/** What the style sheets ask for. */
export function varsOf(t) {
  const mix = (n) => `color-mix(in srgb,${t.line} ${n}%,${t.bg})`;
  return {
    '--ui-bg': t.bg, '--ui-panel': mix(6), '--ui-raise': mix(20), '--ui-line': mix(28), '--ui-line-strong': mix(68), '--ui-ink': t.ink, '--ui-dim': t.dim, '--ui-pick': t.accent, '--ui-on-pick': t.onAccent,
    '--ui-theme': t.line, '--ui-glow': t.glow, '--ui-display': t.display, '--ui-ds': String(t.ds ?? 1), '--ui-style': t.style ?? 'normal', '--ui-cut': CUTS[t.shape] ?? 'none', '--ui-radius': CUTS[t.shape] ? '0px' : '7px',
  };
}
let shown; // the code in use; undefined before the first
/** Dresses the page. Returns the theme. */
export function dress(state) {
  const craft = state.reading?.playing ? state.reading.craft : null; const code = lookFor(state.setup?.uiLook, craft, localStorage.getItem(LAST));
  if (craft && themeFor(craft) !== 'DEFAULT') { const maker = themeFor(craft); if (localStorage.getItem(LAST) !== maker) localStorage.setItem(LAST, maker); }
  if (code !== shown) { shown = code; for (const [k, v] of Object.entries(varsOf(themeOfPages(code)))) document.documentElement.style.setProperty(k, v); }
  return themeOfPages(code);
}

// The arrow each maker uses to change display. Drawn pointing right in a 32 by 24 box; the left one is its mirror.
// A part is [path, line width, strength, filled]. Without a line width it is filled.
import { svg } from './shared.js';
import { THEMES } from './themes.js';

export function arrow(theme, left) {
  const pic = svg('svg', { viewBox: '0 0 32 24', class: left ? 'arrow left' : 'arrow', 'aria-hidden': 'true' });
  const look = THEMES[theme] ?? THEMES.DEFAULT; const round = Boolean(look.arrowRound);
  for (const [d, line, strength = 1, filled = false] of look.arrow) {
    pic.append(svg('path', { d, opacity: strength, fill: !line || filled ? 'currentColor' : 'none', ...(line ? { stroke: 'currentColor', 'stroke-width': line, 'stroke-linejoin': round ? 'round' : 'miter', 'stroke-linecap': round ? 'round' : 'butt' } : {}) }));
  }
  return pic;
}

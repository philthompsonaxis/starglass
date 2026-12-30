// The look of the touch screens, chosen by who made what you are in. Each maker has its own file in makers/, and what
// every value means is in docs/COCKPITS.md. Every look is an original design that only borrows the general feel of a
// maker's cockpits: no game artwork, logos or fonts (see licenses/).
import { MAKERS } from './makers/index.js';

const DEFAULT = {
  name: 'Standard', title: 'Star Glass', makers: [], match: null, shape: 'round', frame: 'round', rail: 'right', tex: 'smooth', sides: 0, dial: 'ring', dash: '', scene: 'stars', boot: 'sweep', tone: 660,
  font: '"Barlow Condensed"', display: '"Barlow Condensed"', style: 'normal', scale: 1, bg: '#0b0c0e', glass: '#121418', line: '#7d8794', ink: '#f0f2f5', dim: '#a5adb8', accent: '#dce4ee', onAccent: '#12161c', glow: '#5d7fa8', glow2: '#8f9bb0',
  hull: { n: 6, body: [[-1, .04, .04], [-.4, .16, .12], [.5, .22, .16], [.9, .14, .12]], wings: [[[.2, 0, 0], [.8, 0, .6], [.8, 0, .8], [.2, 0, .7]]], pods: [[.3, 0, .7, .09, .4]] },
  arrow: [['M12 3L21 12L12 21', 3]],
};
/** By theme code. deck is the name of a maker's full cockpit, and of its style sheet, once it has one. */
export const THEMES = { DEFAULT, ...Object.fromEntries(MAKERS.map((m) => [m.code, { ...m, deck: m.cockpit ? m.file : undefined }])) };

/** The theme code for a ship, from its class name ("ORIG_325a") or, failing that, its maker's name. */
export function themeFor(vehicle) {
  const prefix = (vehicle?.className ?? '').split('_')[0].toUpperCase();
  const entries = Object.entries(THEMES);
  const hit = entries.find(([, t]) => t.makers.includes(prefix)) ?? entries.find(([, t]) => t.match?.test(vehicle?.maker ?? ''));
  return hit ? hit[0] : 'DEFAULT';
}

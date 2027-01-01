// The colour and the name of who made the ship you are in, for the Live page. Plain blue when the maker is not known.
import { THEMES, themeFor } from './themes.js';
/** look: the one the player picked for everything, if any. The name stays that of who made the ship. */
export function themeOf({ craft }, look) {
  const maker = THEMES[craft ? themeFor(craft) : 'DEFAULT']; const theme = Object.hasOwn(THEMES, look ?? '') ? THEMES[look] : maker;
  return { colour: theme === THEMES.DEFAULT ? 'var(--ui-pick)' : theme.line, name: maker === THEMES.DEFAULT ? '' : maker.title };
}

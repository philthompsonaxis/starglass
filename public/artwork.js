// The player's own background and frame on a touch screen (docs/RULES.md). The look of it is in surround.css.
import { artFor, customFrame, builtInFrame, VEIL } from './art.js';

const FRAME = ['--fimg', '--u', '--fa', '--fb', '--ft', '--fs', '--fu'];

/** Call theme(code, theme) when the look changes and load() when the uploads did. Rotating the screen is noticed here. */
export function createArtwork(root = document.documentElement) {
  const upright = matchMedia('(orientation:portrait)');
  let list = []; let code = null; let look = null; let asked = 0;
  function draw() {
    if (!look) return;
    const { background, frame } = artFor(list, code, upright.matches);
    const around = frame ? customFrame(frame.url) : look.surround ? builtInFrame(look.surround) : {};
    for (const name of FRAME) if (around[name]) root.style.setProperty(name, around[name]); else root.style.removeProperty(name);
    root.toggleAttribute('data-surround', Boolean(around['--fimg']));
    if (background) { root.style.setProperty('--back', `url("${background.url}")`); root.style.setProperty('--veil', VEIL); } else { root.style.removeProperty('--back'); root.style.removeProperty('--veil'); }
    root.toggleAttribute('data-back', Boolean(background));
  }
  upright.addEventListener('change', draw);
  return {
    theme(name, theme) { code = name; look = theme; draw(); },
    async load() {
      const mine = asked += 1;
      try {
        const res = await fetch('/api/art');
        const next = res.ok ? await res.json() : null;
        if (next && mine === asked) { list = next; draw(); } // an older answer must not undo a newer one
      } catch { /* not reachable: keep what is showing, and ask again when it is back */ }
    },
  };
}

// The standard for pictures people add (docs/RULES.md) and how screens use them.
// Shared by the server, the upload page and the screens, so all three agree on the numbers.
import { ALERTS } from './alerts.js';

/** What each kind of picture must be, in picture pixels. safe: [top, sides, bottom] kept clear or kept to. */
export const KINDS = {
  background: { name: 'Background', width: 2560, height: 1600, safe: [160, 256, 160] },
  'background-upright': { name: 'Upright background', width: 1600, height: 2560, safe: [256, 160, 256] },
  // Rows 992 to 1020 stretch to fit the screen; everything above and below keeps its shape.
  frame: { name: 'Frame', width: 3072, height: 2012, safe: [168, 120, 256], strip: [992, 1020] },
};
/** How dark the veil over a background is on a touch screen: enough for every maker's text on a white picture. */
export const VEIL = 0.82;
export const PICTURE_MAX = 10 * 1024 * 1024;
export const CLIP_MAX = 5 * 1024 * 1024;

/** The lines a recording can replace: every alert, by its id. */
export const CLIPS = Object.fromEntries(ALERTS.map((a) => [a.id, a.label]));

/** png, jpg, webp or null, from the first bytes of a file. The name of a file says nothing. */
export function pictureType(b) {
  const at = (from, ...bytes) => bytes.every((v, i) => b[from + i] === v);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
  if (at(0, 0xff, 0xd8, 0xff)) return 'jpg';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'webp';
  return null;
}
export const WRONG_TYPE = 'This file is not a PNG, JPG or WebP picture. Save it as one of those and try again.';

const mb = (bytes) => `${(Math.ceil(bytes / 1024 / 1024 * 10) / 10).toFixed(1)} MB`; // rounded up, so 10.01 never reads as 10.0
export const tooBig = (bytes, max) => `This file is ${mb(bytes)}. The most allowed is ${max / 1024 / 1024} MB.`;

/** What is wrong with a picture's size, in words for the user, or '' when it is right. */
export function sizeProblem(kind, width, height) {
  const k = KINDS[kind];
  if (width === k.width && height === k.height) return '';
  const fits = Object.values(KINDS).find((o) => o.width === width && o.height === height);
  return `This picture is ${width} x ${height}. ${k.name} pictures must be exactly ${k.width} x ${k.height}.${fits ? ` It is the right size for: ${fits.name}.` : ''}`;
}

/**
 * The pictures to show for a maker: { background, frame }, each an entry of the list or null.
 * The maker's own picture wins over one for all makers, even when only the other one is upright.
 */
export function artFor(list, maker, upright = false) {
  const find = (...kinds) => {
    for (const m of [maker, 'all']) for (const kind of kinds) {
      const hit = list.find((a) => a.maker === m && a.kind === kind);
      if (hit) return hit;
    }
    return null;
  };
  // 'legacy' is a dash picture from before there was a standard
  return { background: upright ? find('background-upright', 'background', 'legacy') : find('background', 'legacy'), frame: find('frame') };
}

// ---- frames, as public/surround.css draws them ----
// Its numbers are in the picture's own pixels, for the cut (border-image-slice) as well as for the drawn size, and --u is
// what one of those pixels measures on screen. So a picture twice as wide keeps its own numbers and gets half the --u.
const values = (url, width, numbers) => ({ '--fimg': `url("${url}")`, '--u': `calc(100vw/${width})`, ...Object.fromEntries(['--fa', '--fb', '--ft', '--fs', '--fu'].map((n, i) => [n, String(numbers[i])])) });
/** The CSS values for a frame the user added. Set every one of them on the root element. */
export function customFrame(url) {
  const { width, height, safe, strip } = KINDS.frame;
  return values(url, width, [strip[0], height - strip[1], ...safe]);
}
/** The same for a maker's own frame (`surround` in themes.js), so that going from one to the other leaves nothing behind. */
export const builtInFrame = ([name, ...numbers]) => values(`/frames/${name}.webp`, 1536, numbers);

/** Where surround.css puts a custom frame on a screen, for the preview: heights of the two ends, and the clear space inside. */
export function frameLayout(width, height) {
  const { safe, strip, width: wide, height: high } = KINDS.frame;
  const u = width / wide;
  const k = u * (height >= width ? 1 : width / height <= 33 / 20 ? 0.9 : width / height < 2 ? 0.8 : width / height < 3 ? 0.6 : 0.38);
  return { top: strip[0] * k, bottom: (high - strip[1]) * k, clear: { top: safe[0] * k, side: safe[1] * u, bottom: safe[2] * k } };
}

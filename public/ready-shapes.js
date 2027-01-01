// How the ready-made views are laid out on screens that are not wide, drawn as maps. No page code and no catalogue here: board.js
// says which piece each letter is. One letter is one piece, a dot is a free square, and a map smaller than the screen stands in its middle.
//   1 to 4  the four readings on the left     F  the picture (4 by 4; for the Compass its warning lights are the first row)
//   a to i  the buttons, in their order       n  what a quantum jump needs
//   W where you are   V vitals   C contract   r to w the readings beside them   X Y Z the checklists
const rows = (text) => text.trim().split(/\s+/);
/** Puts blocks next to each other. */
const beside = (...blocks) => blocks[0].map((_, y) => blocks.map((b) => b[y]).join(''));
const LEFT = rows('11FFFF 22FFFF 33FFFF 44FFFF'); const RIGHT = rows('FFFF11 FFFF22 FFFF33 FFFF44'); const TOP = rows('FFFF FFFF FFFF FFFF 1122 3344'); const ALONE = rows('FFFF FFFF FFFF FFFF');
const SIX = rows('aabbcc aabbcc ddeeff ddeeff'); const EIGHT = rows('aaccdd bbccdd eeffgg eeffhh'); const EIGHT_LARGE = rows('aabbccdd aabbccdd eeffgghh eeffgghh');
const COMMS = rows('aabb aabb ccdd ccdd WWWW CCCC CCCC 1122'); const CREW = rows('aadd aadd bbee bbee ccff ccff 1122 3344'); const LISTS = rows('XXXX XXXX XXXX XXXX YYYY YYYY ZZZZ ZZZZ');
const NINE = rows('aabbccddee aabbccddee .ffgghhii. .ffgghhii.'); const NINE_UP = rows('aabb aabb ccdd ccdd eeff eeff gghh gghh .ii. .ii.');
const ABOUT_YOU = rows('VVVVWWWW VVVVrrss CCCCttuu CCCCvvww'); const ABOUT_YOU_UP = rows('WWWW VVVV VVVV CCCC CCCC rrss ttuu vvww');
const PAIRS = (words) => rows(words.replace(/\b(\w)(\w)\b/g, '$1$1$2$2')); const LARGE = (words) => rows(words).flatMap((w) => { const line = w.replace(/./g, '$&$&'); return [line, line]; });

/** By kind of view: { shape: map }. A shape that is not here is arranged by itself. */
const MAPS = {
  eight: {
    classic: [...beside(LEFT, rows('aa bb cc cc')), ...rows('ddeeffgg ddeeffhh')], classicTall: [...RIGHT, ...EIGHT], square: [...RIGHT, ...rows('abccdd efgghh')],
    ultra: beside(LEFT, EIGHT), bar: beside(LEFT, EIGHT_LARGE), ultraTall: [...TOP, ...rows('aabb ccdd ccdd eeff eeff gghh')], barTall: [...TOP, ...LARGE('ab cd ef gh')],
  },
  six: {
    classic: [...beside(LEFT, LARGE('a b')), ...LARGE('cdef')], classicTall: [...RIGHT, ...SIX], square: [...RIGHT, ...rows('aabbcc ddeeff')],
    ultra: beside(LEFT, SIX), bar: beside(LEFT, SIX), ultraTall: [...TOP, ...LARGE('ab cd ef')], barTall: [...TOP, ...LARGE('ab cd ef')],
  },
  status: {
    classic: rows('11....cc 22FFFFdd 33FFFFee 44FFFFff aaFFFFgg bb....hh'), classicTall: [...RIGHT, ...rows('aabbcc ddeeff gghh..')], square: [...RIGHT, ...rows('aabbcd eeffgh')],
    ultra: beside(LEFT, PAIRS('ab cd ef gh')), bar: beside(LEFT, PAIRS('ab cd ef gh')), ultraTall: [...TOP, ...PAIRS('ab cd ef gh')], barTall: [...TOP, ...PAIRS('ab cd ef gh')],
  },
  quantum: {
    classic: beside(LEFT, rows('nn nn aa bb')), classicTall: [...RIGHT, ...rows('nnaabb nnaabb')], square: [...RIGHT, ...rows('nnaabb nnaabb')],
    ultra: beside(LEFT, rows('...... nnaabb nnaabb ......')), bar: beside(LEFT, rows('...... nnaabb nnaabb ......')), ultraTall: [...TOP, ...rows('nnaa nnbb')], barTall: [...TOP, ...rows('nnaa nnbb')],
  },
  driving: {
    classic: [...beside(ALONE, LARGE('ab cd')), ...LARGE('efgh')], classicTall: [...beside(ALONE, LARGE('a b')), ...LARGE('cde fgh')], square: [...beside(ALONE, LARGE('a b')), ...rows('ccddee ffgghh')],
    ultra: beside(ALONE, EIGHT_LARGE), bar: beside(ALONE, EIGHT_LARGE), ultraTall: [...ALONE, ...LARGE('ab cd ef gh')], barTall: [...ALONE, ...LARGE('ab cd ef gh')],
  },
  comms: { classicTall: COMMS, square: rows('aabbcc aabbcc WWWWdd CCCCdd CCCC.. 1122..'), ultraTall: COMMS, barTall: COMMS },
  crew: { classicTall: CREW, square: rows('aabbcc aabbcc ddeeff ddeeff .1122. .3344.'), ultraTall: CREW, barTall: CREW },
  checklists: { classicTall: LISTS, ultraTall: LISTS, barTall: LISTS },
  systems: { classicTall: LARGE('abc def ghi'), square: LARGE('abc def ghi'), ultra: NINE, bar: NINE, ultraTall: NINE_UP, barTall: NINE_UP },
  pilot: {
    classic: [...ABOUT_YOU, ...rows('aabbccdd aabbeeff')], classicTall: rows('VVVVrr VVVVss WWWWtt CCCCuu CCCCvv aabbww ccddee ccddff'),
    ultra: beside(ABOUT_YOU, rows('aabb aabb ccdd eeff')), bar: beside(ABOUT_YOU, SIX), ultraTall: [...ABOUT_YOU_UP, ...rows('aabb aabb ccdd eeff')], barTall: [...ABOUT_YOU_UP, ...LARGE('ab cd ef')],
  },
};

/** The boxes of a map in the middle of its screen: a Map from letter to { x, y, w, h }, or null when there is no map. */
export function boxesOf(kind, shape, [cols, height]) {
  const map = MAPS[kind]?.[shape]; if (!map) return null; const dx = (cols - map[0].length) >> 1; const dy = (height - map.length) >> 1; const out = new Map();
  map.forEach((line, y) => [...line].forEach((c, x) => { if (c === '.') return; const b = out.get(c); if (!b) out.set(c, { x: x + dx, y: y + dy, w: 1, h: 1 }); else { b.w = Math.max(b.w, x + dx - b.x + 1); b.h = y + dy - b.y + 1; } }));
  return out;
}
/** A view that is as wide as the others but lower than the screen, in the middle of it. */
export const centred = (pieces, [cols, height]) => pieces.map((one) => ({ ...one, x: one.x + ((cols - 8) >> 1), y: one.y + ((height - 4) >> 1) }));

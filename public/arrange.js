// Puts the pieces of a view on a grid of another shape. No page code and no catalogue here: board.js uses it, and gives sizeOf.
// It tries several ways to fill the grid and keeps the one that looks most like the arrangement it came from:
// few holes, squares that stay square, the same neighbours, the same order.
const LESS = { large: 'medium', medium: 'small', full: 'compact' }; // full and compact: a checklist
const byRow = (a, b) => a.y - b.y || a.x - b.x; const byColumn = (a, b) => a.x - b.x || a.y - b.y;

/** Each piece of list in the first free place, along the rows or down the columns. null for one without room. */
function pack(list, cols, rows, down) {
  const taken = new Uint8Array(cols * rows); const long = down ? cols : rows; const short = down ? rows : cols;
  return list.map(({ w, h, i }) => {
    for (let a = 0; a < long; a++) next: for (let b = 0; b < short; b++) {
      const x = down ? a : b; const y = down ? b : a; if (x + w > cols || y + h > rows) continue;
      for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) if (taken[v * cols + u]) continue next;
      for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) taken[v * cols + u] = 1;
      return { i, x, y, w, h };
    }
    return null;
  });
}
const touch = (a, b) => { const x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x); const y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return (x === 0 && y > 0) || (y === 0 && x > 0); };
/** The ways to go through the pieces: as they are read, by column, large ones first, and those with pictures first. */
const orders = (all) => { const area = (o) => o.w * o.h; const rows = [...all].sort(byRow); const columns = [...all].sort(byColumn); const big = (list) => [...list].sort((a, b) => area(b) - area(a)); const tall = (list) => [...list].sort((a, b) => (b.h > 2) - (a.h > 2)); return [rows, columns, big(rows), big(columns), tall(rows), tall(columns)]; };

/** How far a complete arrangement is from what it came from: lower is better. whole: free squares outside it count too. */
function judge(put, from, pairs, [cols, rows], whole) {
  const at = []; for (const one of put) at[one.i] = one;
  let w = 0; let h = 0; let used = 0; for (const o of put) { w = Math.max(w, o.x + o.w); h = Math.max(h, o.y + o.h); used += o.w * o.h; }
  const W = whole ? cols : Math.max(w, Math.ceil(cols / 2)); const H = whole ? rows : Math.max(h, Math.ceil(rows / 2));
  const parted = pairs.length ? pairs.filter(([a, b]) => !touch(at[a], at[b])).length / pairs.length : 0;
  let mixed = 0; let n = 0; for (let a = 0; a < from.length; a++) for (let b = a + 1; b < from.length; b++) { n++; if (byRow(from[a], from[b]) * byRow(at[a], at[b]) < 0) mixed++; }
  return { score: 5 * (1 - used / (W * H)) + 1.2 * Math.abs(Math.log((cols / W) / (rows / H))) + 1.5 * parted + (n ? mixed / n : 0), cols: W, rows: H };
}
/** The best complete arrangement of pieces with sizes, or null. from: the same pieces with the size they had where they came from. */
function best(sized, from, grid, whole) {
  const [cols, rows] = grid; const need = sized.reduce((n, o) => n + o.w * o.h, 0); if (need > cols * rows) return null;
  const pairs = []; for (let a = 0; a < from.length; a++) for (let b = a + 1; b < from.length; b++) if (touch(from[a], from[b])) pairs.push([a, b]);
  let top = null; const seen = new Set(); const lists = orders(sized);
  const look = (put) => {
    if (put.some((o) => !o)) return; const key = put.map((o) => `${o.i}:${o.x}:${o.y}`).sort().join(); if (seen.has(key)) return; seen.add(key);
    const now = judge(put, from, pairs, grid, whole); if (!top || now.score < top.score - 1e-9) top = { ...now, put };
  };
  const apart = (o, i) => o.x + o.w <= cols && o.y + o.h <= rows && !sized.some((b, n) => n < i && o.x < b.x + b.w && b.x < o.x + o.w && o.y < b.y + b.h && b.y < o.y + o.h);
  if (sized.every(apart)) look(sized); // just as it is
  for (let w = Math.ceil(cols / 2); w <= cols; w++) for (let h = Math.ceil(rows / 2); h <= rows; h++) {
    if (w * h < need || sized.some((o) => o.w > w || o.h > h)) continue;
    for (const list of lists) for (const down of [false, true]) look(pack(list, w, h, down));
  }
  return top;
}
const withSize = (pieces, sizeOf) => pieces.map((one, i) => { const [w, h] = sizeOf(one); return { ...one, w, h, i }; });
const finish = (pieces, put) => [...put].sort(byRow).map(({ i, x, y }) => ({ p: pieces[i].p, s: pieces[i].s, x, y }));

/**
 * { pieces, left, cols, rows }: the pieces on the grid, those without room, and how many columns and rows are in use (at least half of them).
 * Buttons, readings and, last of all, checklists get smaller only when they do not all fit as they are.
 */
export function arrange(pieces, grid, sizeOf) {
  const less = (list, sizes) => list.map((one) => { let { s } = one; while (sizes.includes(s) && sizeOf({ p: one.p, s: LESS[s] })) s = LESS[s]; return { ...one, s }; });
  const levels = [pieces, less(pieces, ['large']), less(pieces, ['large', 'medium']), less(pieces, ['large', 'medium', 'full'])];
  const from = withSize(pieces, sizeOf);
  for (const list of levels) { const found = best(withSize(list, sizeOf), from, grid, false); if (found) return { pieces: finish(list, found.put), left: [], cols: found.cols, rows: found.rows }; }
  let top = null; const [cols, rows] = grid; // too much for this grid: as many as there is room for
  for (const list of levels) for (const order of orders(withSize(list, sizeOf))) for (const down of [false, true]) { const put = pack(order, cols, rows, down).filter(Boolean); if (!top || put.length > top.put.length) top = { list, put }; }
  const has = new Set(top.put.map((o) => o.i)); return { pieces: finish(top.list, top.put), left: pieces.filter((_, i) => !has.has(i)), cols, rows };
}

/** The pieces on a larger grid with the buttons and readings as large as there is room for, the first ones first. sizesOf(piece): the sizes it can have. */
export function enlarge(pieces, grid, sizeOf, sizesOf) {
  const [cols, rows] = grid; const order = [...pieces].sort(byRow); const total = (list) => list.reduce((n, o) => { const [w, h] = sizeOf(o); return n + w * h; }, 0);
  const reads = order.map((o) => (sizesOf(o).includes('medium') && !sizesOf(o).includes('large') ? { ...o, s: 'medium' } : o));
  const tries = []; const RANK = ['small', 'medium', 'large'];
  for (const list of [order, reads]) {
    const keys = list.flatMap((o, i) => (sizesOf(o).includes('large') ? [i] : [])); const n = keys.length;
    for (let big = 0; big <= n; big++) for (let mid = 0; mid + big <= n; mid++) {
      const want = list.map((o) => o); keys.forEach((i, k) => { want[i] = { ...list[i], s: k < big ? 'large' : k < big + mid ? 'medium' : 'small' }; });
      if (want.some((o, i) => RANK.indexOf(o.s) < RANK.indexOf(list[i].s))) continue; // never smaller than it was
      const free = cols * rows - total(want); if (free >= 0) tries.push({ want, free, kinds: (big > 0) + (mid > 0) + (n - big - mid > 0) });
    }
  }
  let top = null; const from = withSize(order, sizeOf);
  for (const { want, kinds } of tries.sort((a, b) => a.free - b.free || a.kinds - b.kinds).slice(0, 30)) {
    const found = best(withSize(want, sizeOf), from, grid, true); if (found && (!top || found.score + kinds * 0.25 < top.score)) top = { score: found.score + kinds * 0.25, pieces: finish(want, found.put) };
  }
  return top?.pieces ?? arrange(pieces, grid, sizeOf).pieces;
}

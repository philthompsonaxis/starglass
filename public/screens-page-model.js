// What the Screens page has changed and not saved yet: views, which view is on which screen, and the desk. No page code here.
// Every change waits here until Save all. One Undo goes back over all of them, whatever they were about, also after they were saved.
// Each keeps what was there before (was, rev), so that what another device saved in the meantime is never overwritten without a word.
import { sameView, checkView, OWN_ID, GONE, STALE } from './board.js';
import { SITUATIONS } from './situations.js';
import { startOf, checkDesk } from './cockpits.js';

const UNDO_MOST = 200;
const NEW_ID = /^new-\d{1,6}$/; // a view that was never saved: it gets its own id with the first save
export const isNew = (key) => NEW_ID.test(key ?? '');
/** cells: { 'cockpit|situation|screen': { to, was } }. slots: { 'cockpit|screen': { to, was } }. views: { key: { id, rev, view, from? } }. desk: { to, was }. */
const NOTHING = { views: {}, cells: {}, slots: {}, desk: null };
const text = (v) => JSON.stringify(v ?? null);
const same = (a, b) => text(a) === text(b);
const plain = ({ id, rev, ...view }) => view;
const equal = (a, b) => a.name === b.name && sameView(a, b);
const without = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const mapped = (o, to) => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => { const next = to(v, k); return next ? [[k, next]] : []; }));

export function createModel() {
  let base = null; // the setup as the server has it
  let now = NOTHING; let past = []; let grouping = null; let made = 0; // past: [{ now, text }]
  const cellBase = (cp, s, n) => base?.cockpits[cp]?.screens[n]?.views[s] ?? null;
  const cut = (key) => key.split('|');
  const baseOf = (key) => cellBase(...cut(key));
  /** Without what is as the server has it already. */
  const tidy = (d) => ({
    views: mapped(d.views, (v) => (v.id && base.own[v.id] && equal(v.view, base.own[v.id]) ? null : v)),
    cells: mapped(d.cells, (c, k) => (c.to === baseOf(k) ? null : c)),
    slots: mapped(d.slots, (c, k) => { const [cp, n] = cut(k); return same(c.to, base.cockpits[cp]?.screens[n]?.slots) ? null : c; }),
    desk: d.desk && !same(d.desk.to, base.desk) ? d.desk : null,
  });
  const everywhere = (change) => { now = change(now); past = past.map((p) => ({ ...p, now: change(p.now) })); };
  const known = (view) => view === null || !(OWN_ID.test(view) || isNew(view)) || Object.hasOwn(base.own, view) || Object.hasOwn(now.views, view);

  /** One change that Undo takes back. */
  function step(words, change) {
    const next = tidy(change(now)); if (same(next, now)) return false;
    if (grouping) { if (!grouping.done) { past.push({ now, text: grouping.text }); grouping.done = true; } } else past.push({ now, text: words });
    if (past.length > UNDO_MOST) past.shift(); now = next; return true;
  }
  const cellsWith = (cells, changes) => { const out = { ...cells }; for (const [k, to] of changes) out[k] = { to, was: cells[k] ? cells[k].was : baseOf(k) }; return out; };

  const model = {
    get base() { return base; }, get draft() { return now; }, get canUndo() { return past.length > 0; }, get lastText() { return past.at(-1)?.text ?? ''; },
    get dirty() { return Boolean(now.desk) || [now.views, now.cells, now.slots].some((o) => Object.keys(o).length); },
    get count() { return Object.keys(now.views).length + Object.keys(now.cells).length + Object.keys(now.slots).length + (now.desk ? 1 : 0); },
    /** Every view of the player's own as it is here now, by key: its id, or new-1 while it was never saved. */
    own: () => ({ ...base.own, ...Object.fromEntries(Object.entries(now.views).map(([k, v]) => [k, v.view])) }),
    view: (key) => now.views[key]?.view ?? base.own[key] ?? null,
    unsaved: (key) => Object.hasOwn(now.views, key), /** It was never saved, or it was deleted elsewhere. */ never: (key) => Object.hasOwn(now.views, key) && !now.views[key].id, from: (key) => now.views[key]?.from ?? null,
    cell: (cp, s, n) => now.cells[`${cp}|${s}|${n}`]?.to ?? (Object.hasOwn(now.cells, `${cp}|${s}|${n}`) ? null : cellBase(cp, s, n)),
    cellChanged: (cp, s, n) => Object.hasOwn(now.cells, `${cp}|${s}|${n}`),
    slots: (cp, n) => now.slots[`${cp}|${n}`]?.to ?? base.cockpits[cp].screens[n].slots,
    desk: () => now.desk?.to ?? base.desk,
    /** The screens of a cockpit with what is not saved yet, as the setup writes them. */
    screens: (cp) => Object.fromEntries(Object.entries(base.cockpits[cp].screens).map(([n]) => [n, { views: Object.fromEntries(Object.keys(SITUATIONS).map((s) => [s, model.cell(cp, s, n)])), slots: model.slots(cp, n) }])),

    // ---- changes ----
    /** Several changes that one Undo takes back together. */
    group(words, run) { grouping = { text: words, done: false }; try { return run(); } finally { grouping = null; } },
    /** views: { screen: view or null } in one situation of one cockpit. */
    put: (cp, s, views, words) => step(words, (d) => ({ ...d, cells: cellsWith(d.cells, Object.entries(views).map(([n, v]) => [`${cp}|${s}|${n}`, v])) })),
    /** Another content for one of the player's own views, on every screen that shows it. */
    change: (key, view, words) => step(words, (d) => { const old = d.views[key]; const saved = base.own[key]; if (!old && !saved) return d; return { ...d, views: { ...d.views, [key]: old ? { ...old, view: plain(view) } : { id: key, rev: saved.rev, view: plain(view) } } }; }),
    /** A new view; with cell { cp, s, n } it takes that place. from: the ready-made one it began as. */
    add(view, words, { cell = null, from = null } = {}) {
      const key = `new-${++made}`;
      step(words, (d) => ({ ...d, views: { ...d.views, [key]: { id: null, rev: null, view: plain(view), ...(from && { from }) } }, cells: cell ? cellsWith(d.cells, [[`${cell.cp}|${cell.s}|${cell.n}`, key]]) : d.cells }));
      return key;
    },
    /** Throws away a view that was never saved. Where it was put, the one before comes back. */
    discard: (key, words) => step(words, (d) => ({ ...d, views: without(d.views, key), cells: mapped(d.cells, (c) => (c.to === key ? null : c)) })),
    /** One screen as its cockpit began: every situation, and the swapped gauges. */
    reset: (cp, n, words) => step(words, (d) => ({ ...d, cells: cellsWith(d.cells, Object.entries(startOf(base.cockpits[cp].from, n)).map(([s, v]) => [`${cp}|${s}|${n}`, v])), slots: { ...d.slots, [`${cp}|${n}`]: { to: {}, was: d.slots[`${cp}|${n}`]?.was ?? base.cockpits[cp].screens[n].slots } } })),
    /** Everything that is not saved. */
    drop: (words) => step(words, () => NOTHING),
    setDesk: (desk, words) => step(words, (d) => ({ ...d, desk: { to: desk, was: d.desk?.was ?? base.desk } })),
    /** Goes one change back and gives its words, or null. */
    undo() { for (let last = past.pop(); last; last = past.pop()) { const next = tidy(last.now); if (!same(next, now)) { now = next; return last.text; } } return null; },
    /** Something was replaced on the server at once. Undo brings the screens of before back, as changes to save. */
    replaced(cp, before, words) {
      const cells = {}; const slots = {};
      for (const [n, one] of Object.entries(before)) { for (const [s, v] of Object.entries(one.views)) if (cellBase(cp, s, n) !== v) cells[`${cp}|${s}|${n}`] = { to: v, was: cellBase(cp, s, n) }; if (!same(one.slots, base.cockpits[cp].screens[n].slots)) slots[`${cp}|${n}`] = { to: one.slots, was: base.cockpits[cp].screens[n].slots }; }
      past.push({ now: { ...now, cells: { ...now.cells, ...cells }, slots: { ...now.slots, ...slots } }, text: words });
    },

    // ---- what the server says ----
    /** The setup as it is now, from this page or any other device. Gives words about what is not there any more. */
    take(data) {
      const old = base; base = data; const told = []; if (!old) { now = tidy(now); return told; }
      const lost = Object.keys(now.cells).some((k) => !base.cockpits[cut(k)[0]]) || Object.keys(now.slots).some((k) => !base.cockpits[cut(k)[0]]);
      if (lost) told.push('A cockpit you had changed here was deleted on another device.');
      // A view that is being changed here was deleted somewhere else: what was made here stays, as a new view in the same places.
      const gone = Object.keys(old.own).filter((id) => !base.own[id]); const mine = gone.filter((id) => now.views[id]?.id);
      for (const id of mine) told.push(`${now.views[id].view.name} was deleted on another device. Yours is kept, as a new view.`);
      const places = Object.entries(old.cockpits).flatMap(([cp, c]) => (base.cockpits[cp] ? Object.entries(c.screens).flatMap(([n, one]) => Object.entries(one.views).filter(([, v]) => mine.includes(v)).map(([s, v]) => [`${cp}|${s}|${n}`, v])) : []));
      everywhere((d) => {
        const views = mapped(d.views, (v) => (v.id && !base.own[v.id] ? (mine.includes(v.id) ? { ...v, id: null, rev: null } : null) : v));
        for (const id of mine) views[id] ??= { id: null, rev: null, view: plain(old.own[id]) }; // also further back in Undo
        const cells = mapped(d.cells, (c, k) => (base.cockpits[cut(k)[0]] && (c.to === null || !(OWN_ID.test(c.to) || isNew(c.to)) || base.own[c.to] || views[c.to]) ? c : null));
        for (const [k, v] of places) cells[k] ??= { to: v, was: baseOf(k) };
        return { ...d, views, cells, slots: mapped(d.slots, (c, k) => (base.cockpits[cut(k)[0]] ? c : null)) };
      });
      now = tidy(now); return told;
    },
    /** What was changed here and, differently, on another device too: [{ kind, key, theirs }]. */
    clashes() {
      return [
        ...Object.entries(now.views).filter(([, v]) => v.id && v.rev !== base.own[v.id]?.rev).map(([key]) => ({ kind: 'view', key })),
        ...Object.entries(now.cells).filter(([k, c]) => c.was !== baseOf(k)).map(([key]) => { const [cp, s, n] = cut(key); return { kind: 'cell', key, cp, s, n: Number(n), theirs: baseOf(key) }; }),
        ...Object.entries(now.slots).filter(([k, c]) => { const [cp, n] = cut(k); return !same(c.was, base.cockpits[cp].screens[n].slots); }).map(([key]) => { const [cp, n] = cut(key); return { kind: 'slots', key, cp, n: Number(n) }; }),
        ...(now.desk && !same(now.desk.was, base.desk) ? [{ kind: 'desk', key: 'desk' }] : []),
      ];
    },
    /** The player has decided. mine: keep what was made here; a view then becomes a new one, beside the other. */
    decide({ kind, key, cp, s, n }, mine, { name = null, cells = [] } = {}) {
      const list = { view: 'views', cell: 'cells', slots: 'slots' }[kind];
      if (!mine) { now = tidy(kind === 'desk' ? { ...now, desk: null } : { ...now, [list]: without(now[list], key) }); return; }
      if (kind === 'desk') now = { ...now, desk: { ...now.desk, was: base.desk } };
      else if (kind === 'cell') now = { ...now, cells: { ...now.cells, [key]: { ...now.cells[key], was: cellBase(cp, s, n) } } };
      else if (kind === 'slots') now = { ...now, slots: { ...now.slots, [key]: { ...now.slots[key], was: base.cockpits[cp].screens[n].slots } } };
      else { // cells: the places that get the new one
        const to = `new-${++made}`; const old = now.views[key];
        now = { ...now, views: { ...without(now.views, key), [to]: { id: null, rev: null, view: { ...old.view, name: name ?? old.view.name } } }, cells: cellsWith(now.cells, [...new Set([...cells, ...Object.keys(now.cells).filter((k) => now.cells[k].to === key)])].map((k) => [k, to])) }; return to;
      }
    },

    // ---- saving ----
    /** Saves all, one part after the other, and gives the words of what did not work. That stays here, with everything that needs it. */
    async save(post, describe = (k) => k) {
      const failed = [];
      for (const [key, v] of Object.entries(now.views)) {
        const before = v.id ? base.own[v.id] : null; const { name, shape, pieces, layouts, spare } = v.view;
        try { savedView(key, await post('/api/views', { ...(v.id && { id: v.id, rev: v.rev }), view: { name, shape, pieces, layouts, spare } }), before); } catch (err) { failed.push({ what: name, why: err.message, again: [GONE, STALE].includes(err.message) }); if (err.unreachable) return failed; }
      }
      const groups = new Map(); let waits = 0;
      for (const [k, c] of Object.entries(now.cells)) { if (!known(c.to) || (Object.hasOwn(now.views, c.to) && !now.views[c.to].id)) { waits++; continue; } const [cp, s] = cut(k); const g = `${cp}|${s}`; groups.set(g, [...groups.get(g) ?? [], k]); }
      const send = async (keys) => {
        const [cockpit, situation] = cut(keys[0]); const part = (of) => Object.fromEntries(keys.map((k) => [cut(k)[2], now.cells[k][of]])); const was = Object.fromEntries(keys.map((k) => [k, now.cells[k]]));
        const r = await post('/api/cockpits/cells', { cockpit, situation, views: part('to'), was: part('was') }); saved('cells', was); model.take(r);
      };
      for (const keys of groups.values()) {
        try { await send(keys); } catch (err) {
          if (err.unreachable) { failed.push({ what: describe(keys[0]), why: err.message }); return failed; }
          for (const k of keys) try { if (keys.length < 2) throw err; await send([k]); } catch (e) { failed.push({ what: describe(k), why: e.message }); } // one that is refused must not hold the others back
        }
      }
      for (const [k, c] of Object.entries(now.slots)) {
        const [cockpit, screen] = cut(k);
        try { const r = await post('/api/setup/screen', { cockpit, screen: Number(screen), slots: c.to, was: c.was }); saved('slots', { [k]: c }); const old = base.cockpits[cockpit]; model.take({ ...base, cockpits: { ...base.cockpits, [cockpit]: { ...old, screens: { ...old.screens, [screen]: { views: r.views, slots: r.slots } } } } }); } catch (err) { failed.push({ what: `Screen ${screen}`, why: err.message }); }
      }
      if (now.desk) {
        const { to, was } = now.desk;
        try { const r = await post('/api/desk', { desk: to, was }); everywhere((d) => ({ ...d, desk: d.desk ? { ...d.desk, was: to } : { to: was, was: to } })); model.take(r); } catch (err) { failed.push({ what: 'The desk', why: err.message }); }
      }
      if (waits && !failed.length) failed.push({ what: 'Some screens', why: 'The view they get is not saved yet.' });
      return failed;
    },

    // ---- kept for the next time ----
    dump: () => (model.dirty ? { v: 1, ...now } : null),
    /** Takes back what dump() gave, before the first take(). Anything that cannot be read is left out. */
    restore(raw) {
      if (raw?.v !== 1) return false; const views = {}; const cells = {}; const slots = {}; const viewOk = (v) => v === null || (typeof v === 'string' && /^[a-z][\w-]{0,39}$/i.test(v));
      for (const [k, v] of Object.entries(raw.views ?? {})) try { if (!OWN_ID.test(k) && !isNew(k)) throw new Error(); views[k] = { id: v.id ?? null, rev: v.rev ?? null, view: checkView(v.view, { saved: true }), ...(typeof v.from === 'string' && { from: v.from }) }; made = Math.max(made, Number(k.slice(4)) || 0); } catch { /* not a view */ }
      for (const [k, c] of Object.entries(raw.cells ?? {})) if (/^cp-[a-z0-9]{4,12}\|[a-z]+\|[1-9]$/.test(k) && Object.hasOwn(SITUATIONS, cut(k)[1]) && viewOk(c?.to) && viewOk(c?.was) && (!isNew(c.to) || views[c.to])) cells[k] = { to: c.to, was: c.was };
      for (const [k, c] of Object.entries(raw.slots ?? {})) if (/^cp-[a-z0-9]{4,12}\|[1-9]$/.test(k) && c?.to && typeof c.to === 'object') slots[k] = { to: c.to, was: c.was };
      let desk = null; try { if (raw.desk) desk = { to: checkDesk(raw.desk.to), was: checkDesk(raw.desk.was, false) }; } catch { /* not a desk */ }
      now = { views, cells, slots, desk }; past = [];
      return model.dirty;
    },
    /** After restore() and the first take(): what refers to something that is gone goes too. A view stays, as a new one. */
    settle() {
      now = tidy({ ...now, views: mapped(now.views, (v) => (v.id && !base.own[v.id] ? { ...v, id: null, rev: null } : v)), cells: mapped(now.cells, (c, k) => (base.cockpits[cut(k)[0]] && known(c.to) ? c : null)), slots: mapped(now.slots, (c, k) => (base.cockpits[cut(k)[0]] ? c : null)) });
    },
  };
  /** Changes that are on the server now. What Undo goes back to becomes a change of its own again. */
  function saved(list, entries) {
    const keys = Object.keys(entries);
    past = past.map((p) => { const out = { ...p.now[list] }; for (const k of keys) out[k] = { to: out[k] ? out[k].to : entries[k].was, was: entries[k].to }; return { ...p, now: { ...p.now, [list]: out } }; });
    now = { ...now, [list]: without(now[list], ...keys) };
  }
  function savedView(key, r, before) {
    const { id, rev } = r; if ((base.own[id]?.rev ?? 0) <= rev) base = { ...base, own: { ...base.own, [id]: plain(r).pieces ? { ...plain(r), rev } : base.own[id] } };
    const rekey = (cells) => mapped(cells, (c) => ({ to: c.to === key ? id : c.to, was: c.was === key ? id : c.was }));
    past = past.map((p) => {
      const old = p.now.views[key]; const views = without(p.now.views, key);
      if (old) views[id] = { ...old, id, rev }; else if (before) views[id] = { id, rev, view: plain(before) };
      return { ...p, now: { ...p.now, views, cells: rekey(p.now.cells) } };
    });
    now = { ...now, views: without(now.views, key), cells: rekey(now.cells) }; model.renamed?.(key, id);
  }
  return model;
}

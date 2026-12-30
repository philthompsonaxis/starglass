// Takes pictures of the touch screens and looks for faults: npm run screens
//
//   npm run screens -- drake                     one maker (code, name or file name; several with commas)
//   npm run screens -- drake --view=power,flight  some views: pages of the whole cockpit, or only:name for one view on its own
//   npm run screens -- drake --kind=ground        one kind (default: all):
//     ship                  the demo ship
//     alert                 a missile coming in, lamps lit, one lamp not sent, low levels, and a key that waits for its second press
//     silent                the game has stopped sending, after readings
//     ground, ground-data   a ground vehicle, as the game sends it today and with readings
//     unknown               a driving seat that says nothing about its vehicle
//     hover                 a hover vehicle
//   npm run screens -- drake --size=1024x600      one size (default: all four)
//   --out=folder       where the pictures go (default: a folder in the system's temporary folder)
//   --compare=folder   also compares every picture with an earlier run, pixel by pixel
//   --root=folder      takes the pictures of another copy of Star Glass, such as an older one
//   --art=file.png     shows this picture as the player's own background
//
// The game, the clock and chance are frozen, and moving pictures are hidden, so the same code gives the same picture.
// Needs Edge and playwright-core, which is not one of the app's libraries: install it anywhere and set PLAYWRIGHT_CORE.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HOME = fileURLToPath(new URL('..', import.meta.url));
const T0 = 1_800_000_000_000;
export const SIZES = ['1920x1080', '1024x600', '1280x800', '800x1280'];
/** What the player is in. ship is the demo ship; the others are scenarios of the demo game (src/mock.js). */
export const KINDS = { ship: null, alert: null, silent: null, ground: 'ground', 'ground-data': 'ground-data', unknown: 'unknown-seat', hover: 'hover' };
/** Views where the other kinds differ from a ship. */
const SOME = { alert: ['flight', 'power', 'ship', 'only:overview', 'only:config', 'only:status', 'only:power', 'only:pilot'], silent: ['flight', 'power', 'quantum', 'only:overview', 'only:config', 'only:status', 'only:power', 'only:weapons', 'only:quantum', 'only:mining', 'only:pilot'], unknown: ['flight', 'power', 'only:overview', 'only:config'] };
const DRIVEN = ['only:overview', 'only:weapons', 'only:comms', 'only:power', 'only:pilot']; // and every page
const SW = { core: true, coupled: true, gsafe: true, esp: true, gravcomp: true, prox: true, limiter: false, gear: true, vtol: false, engines: true, weapons: true, shields: true, lights: true, doors: false, locks: true, gimbal: true, stagger: false, cruise: false, stability: true, night: false, lines: true, lag: false, fade: true, single: false, zoom: false, mode: 'FLIGHT' };

async function playwright() {
  const from = process.env.PLAYWRIGHT_CORE;
  const help = `Pictures need playwright-core, which Star Glass itself does not use. Install it in a folder of its own, for example:
  npm install --prefix C:\\Temp\\pw playwright-core
Then set PLAYWRIGHT_CORE to C:\\Temp\\pw\\node_modules\\playwright-core and run this again.`;
  if (!from) throw new Error(help);
  const entry = [from, path.join(from, 'playwright-core')].map((d) => path.join(d, 'index.mjs')).find((f) => fs.existsSync(f));
  if (!entry) throw new Error(`There is no playwright-core in ${from}.\n${help}`);
  return import(pathToFileURL(entry));
}

/** Runs in the page: text that is cut off, or that lies on top of other text. */
/* c8 ignore start */
function findFaults() {
  const out = []; const seen = [];
  const name = (e) => `${e.closest('section,.hud,.centre,.rack,footer,header,aside,#screen-panel')?.className || ''} "${e.textContent.trim().slice(0, 40)}"`.trim();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.data.trim()) continue;
    const e = n.parentElement;
    if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('#boot,option,select,script,style')) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    let r = range.getBoundingClientRect();
    if (e instanceof SVGElement) r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    let box = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }; let scrolls = false;
    for (let p = e; p && p !== document.body; p = p.parentElement) {
      if (p instanceof SVGElement && p.tagName !== 'svg') continue;
      const s = getComputedStyle(p);
      if (/auto|scroll/.test(s.overflowY)) { scrolls = true; continue; }
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      if (p.tagName === 'svg') { if (s.overflowX !== 'visible') { const q = p.getBoundingClientRect(); box = { left: Math.max(box.left, q.left), top: Math.max(box.top, q.top), right: Math.min(box.right, q.right), bottom: Math.min(box.bottom, q.bottom) }; } continue; }
      const q = p.getBoundingClientRect();
      box = { left: Math.max(box.left, q.left), top: Math.max(box.top, q.top), right: Math.min(box.right, q.right), bottom: Math.min(box.bottom, q.bottom) };
    }
    const slack = Math.max(2, r.height * (e instanceof SVGElement ? .3 : .2)); // letters are smaller than their line
    const over = [box.left - r.left > 2 && 'left', r.right - box.right > 2 && 'right', !scrolls && box.top - r.top > slack && 'top', !scrolls && r.bottom - box.bottom > slack && 'bottom'].filter(Boolean);
    if (over.length && !e.closest('.dial svg')) out.push(`cut off (${over.join(', ')}): ${name(e)}`);
    if (!scrolls) seen.push({ e, l: r.left + 1, r: r.right - 1, t: r.top + r.height * .22, b: r.bottom - r.height * .22 });
  }
  // text sticking out of its own button or box
  for (const b of document.querySelectorAll('button,.lamp,.wlamp,.tl,.line,.mtitle h2')) {
    if (!b.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    if (b.scrollWidth > b.clientWidth + 2 && b.clientWidth) out.push(`too wide by ${b.scrollWidth - b.clientWidth}px: ${name(b)}`);
    else if (b.tagName === 'BUTTON') { const words = document.createRange(); words.selectNodeContents(b); const w = words.getBoundingClientRect(); const q = b.getBoundingClientRect(); const by = Math.round(Math.max(q.top - w.top, w.bottom - q.bottom)); if (by > Math.max(4, w.height * .2)) out.push(`too tall by ${by}px: ${name(b)}`); }
  }
  // too small: text for the eye, keys for the finger
  const lines = new Map();
  for (const { e } of seen) {
    const m = e instanceof SVGElement ? e.getScreenCTM() : null; const px = parseFloat(getComputedStyle(e).fontSize) * (m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 1); if (px >= 10.95) continue;
    const where = `text of ${px.toFixed(1)}px: ${e.closest('section,.hud,.centre,.rack,header')?.className ?? ''}`; lines.set(where, [...(lines.get(where) ?? []), `"${e.textContent.trim().slice(0, 20)}"`]);
  }
  for (const [where, words] of lines) out.push(`${where} ${words.slice(0, 3).join(', ')}${words.length > 3 ? ` and ${words.length - 3} more` : ''}`);
  const see = (n) => n.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const solid = (n) => { const s = getComputedStyle(n); const c = /rgba?\(([^)]*)\)/.exec(s.backgroundColor)?.[1].split(',') ?? []; return Number(s.opacity) > 0.9 && c.length > 0 && (c.length < 4 || Number(c[3]) > 0.9); };
  const pointers = document.createElement('style'); pointers.textContent = '*{pointer-events:auto!important}';
  for (const b of document.querySelectorAll('button,select')) {
    if (!see(b) || b.closest('footer,#screen-panel')) continue;
    const q = b.getBoundingClientRect(); if (q.width < 1) continue;
    const reach = getComputedStyle(b, '::after').position === 'absolute' && b.matches('.wlamp') ? b.getBoundingClientRect().height + 16 : q.height; // a lamp can be touched past its edges
    if (Math.round(reach) < 38) out.push(`key of ${q.height.toFixed(0)}px: ${name(b)}`);
    const list = b.closest('.rows,ul,.gunrows,.panel-card')?.getBoundingClientRect(); const [x, y] = [q.x + q.width / 2, q.y + q.height / 2];
    if (list && (y < list.top || y > list.bottom)) continue; // scrolled out of its list
    const hit = document.elementFromPoint(x, y);
    if (!hit || !(b.contains(hit))) out.push(`key that cannot be pressed: ${name(b)}`);
    document.head.append(pointers); const over = document.elementsFromPoint(x, y); pointers.remove();
    const cover = over.slice(0, Math.max(0, over.findIndex((n) => b.contains(n)))).find(solid);
    if (cover) out.push(`key behind ${cover.className || cover.tagName}: ${name(b)}`);
  }
  // spilling out of its display
  for (const box of document.querySelectorAll('#deck .mfd,#deck .decks>.centre')) {
    if (!see(box)) continue;
    const q = box.getBoundingClientRect();
    for (const e of box.querySelectorAll('button,svg,b,small,h2,h3,strong,.line,.tl,.lamp,.mbar')) {
      if (!see(e) || e.closest('.rows,ul,.gunrows,[aria-hidden]') || (e.ownerSVGElement)) continue;
      const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
      const by = Math.round(Math.max(q.left - r.left, q.top - r.top, r.right - q.right, r.bottom - q.bottom)); if (by > 3) out.push(`spills ${by}px out of its display: ${name(e)}`);
    }
  }
  for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length; j++) {
    const a = seen[i]; const b = seen[j];
    if (a.e === b.e || a.e.matches('.doff') || b.e.matches('.doff') || a.e.closest('#deck .card') || b.e.closest('#deck .card')) continue; // the compass card turns under its readings, and "No data" lies over everything
    const w = Math.min(a.r, b.r) - Math.max(a.l, b.l); const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    if (w > 2 && h > 2) out.push(`overlap: ${name(a.e)} and ${name(b.e)}`);
  }
  return [...new Set(out)];
}
/** Runs in the page before anything else: the same moment, the same chance, and one frozen message of each kind. */
function freeze([events, now, store]) {
  globalThis.later = (ms) => { now += ms; };
  try { for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v); } catch { /* a page without storage */ }
  delete globalThis.SharedWorker;
  let r = 1; Math.random = () => (r = (r * 16807) % 2147483647) / 2147483647;
  Date.now = () => now;
  const wait = setTimeout; globalThis.setTimeout = (f, ms, ...a) => (ms === 3000 ? 0 : wait(f, ms, ...a)); // a key that waits for its second press keeps waiting
  globalThis.EventSource = class {
    h = {};
    constructor() { setTimeout(() => events.forEach(([n, d]) => this.h[n]?.({ data: JSON.stringify(d) })), 30); }
    addEventListener(n, f) { this.h[n] = f; }
    close() {}
  };
}
/* c8 ignore stop */

export function readArgs(argv) {
  const o = { makers: null, views: null, kinds: Object.keys(KINDS), sizes: SIZES, out: path.join(os.tmpdir(), 'star-glass-screens'), compare: null, root: HOME, art: null, second: 118 };
  for (const a of argv) {
    const [, key, value] = /^--(\w+)=(.+)$/.exec(a) ?? [];
    const items = (value ?? a).split(',').filter(Boolean);
    if (!key) { if (a.startsWith('-')) throw new Error(`Unknown option ${a}. The options are at the top of tools/screens.js.`); o.makers = [...(o.makers ?? []), ...items]; } else if (key === 'view') o.views = items; else if (key === 'kind') o.kinds = items; else if (key === 'size') o.sizes = items;
    else if (['out', 'compare', 'root', 'art'].includes(key)) o[key] = path.resolve(value); else if (key === 'second') o.second = Number(value); else throw new Error(`Unknown option --${key}. The options are at the top of tools/screens.js.`);
  }
  for (const k of o.kinds) if (!Object.hasOwn(KINDS, k)) throw new Error(`Unknown kind ${k}. Use ${Object.keys(KINDS).join(', ')}.`);
  for (const s of o.sizes) if (!/^\d{3,4}x\d{3,4}$/.test(s)) throw new Error(`${s} is not a size such as 1024x600.`);
  return o;
}
/** The maker codes asked for, by code, name or file name. */
export function pickMakers(asked, themes) {
  const plain = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
  if (!asked) return Object.keys(themes);
  return asked.map((a) => {
    const hit = Object.entries(themes).find(([code, t]) => [code, t.name, t.file ?? '', t.deck ?? ''].some((n) => plain(n) === plain(a)));
    if (!hit) throw new Error(`There is no maker called ${a}. Use one of: ${Object.keys(themes).join(', ')}.`);
    return hit[0];
  });
}

async function main() {
  const o = readArgs(process.argv.slice(2));
  const { chromium } = await playwright();
  const from = (f) => import(pathToFileURL(path.join(o.root, f)));
  const [{ THEMES }, { PAGES }, { SECTIONS, DECK_CONTROLS }, { demoFrame, SCENARIOS }, { createReader }, { startServer }, { DEFAULTS }] = await Promise.all(['public/themes.js', 'public/pages.js', 'public/mfd.js', 'src/mock.js', 'public/reading.js', 'src/server.js', 'public/situations.js'].map(from));
  const makers = pickMakers(o.makers, THEMES);
  const all = [...Object.keys(PAGES), ...Object.keys(SECTIONS).map((s) => `only:${s}`)];
  const views = o.views ?? all;
  for (const v of views) if (!all.includes(v)) throw new Error(`Unknown view ${v}. Use one of: ${all.join(', ')}.`);

  const actions = [...new Set([...Object.values(PAGES).flatMap((p) => p.keys), ...DECK_CONTROLS].map((k) => k.action))].map((action_name) => ({ action_name, category: '', holdable: false }));
  const reading = (code, kind) => {
    const now = Date.now; Date.now = () => T0;
    try {
      let f = Object.assign(demoFrame(o.second, SW, 7), { sw: SW });
      if (KINDS[kind]) f = SCENARIOS[KINDS[kind]](f);
      const maker = THEMES[code].makers[0];
      if (kind === 'alert') {
        const v = f.vehicle.state; const { instruments: i } = v.flight; const lamp = (s) => `ANNUNCIATOR_STATE_${s}`;
        Object.assign(v.annunciators, { misl: lamp('MAJOR_FLASHING'), shld: lamp('MAJOR_ON'), pwr: lamp('MINOR_ON'), hit: lamp('MINOR_FLASHING'), cool: lamp('OFF') }); delete v.annunciators.radr;
        i.hydrogen_fuel = .12; i.quantum_fuel = .4; i.boost.reserves = .1; v.health = .41; v.shields = { level: .2, faces: [.4, .05, .22, .13] }; f.actor.vitals.oxygen.current = 30;
        f.weapons.weapons[1].is_powered = false; f.weapons.countermeasures[0].amount = 2;
      }
      if (f.vehicle && maker) f.vehicle.state.class_name = `${maker}_${!KINDS[kind] ? 'Demo' : f.vehicle.state.class_name.split('_').slice(1).join('_')}`;
      if (kind === 'ground' && maker) f.actor.state.seat_name = `${maker}_DEMO_ROVER_SCITEM_SEAT_PILOT_12345678`;
      if (kind === 'ground' && !maker) f.actor.state.seat_name = 'Seat_Driver_42';
      f.header.game_time_unix_ms = T0;
      f.actor.state.tracked_contract.details = { contract_id: 'd', title: 'Escort: Relay Station Resupply', giver_name: 'Example Logistics', current_objective: { text: 'Defend the convoy (2/3 waves)' }, objectives_completed: 2, objectives_total: 4, ends_at_unix_ms: T0 + 2520000 };
      return createReader()(f);
    } finally { Date.now = now; }
  };
  const store = (code, kind) => ({ theme: kind === 'unknown' ? code : 'auto', motion: 'off' });
  const events = (code, kind) => [['info', { demo: true, remote: false }], ['status', { state: 'connected', message: '' }], ['actions', actions],
    ['session', { current: { startedAt: T0 - 1e6, endedAt: T0, playedMs: 1e6, uecStart: 1284000, uecEnd: 1284500, deaths: 1, ships: {}, places: [], events: [] } }],
    ['setup', { screens: Object.fromEntries(Object.entries(DEFAULTS).map(([n, v]) => [n, { views: v, slots: {} }])) }], ['frame', reading(code, kind)]];

  const jobs = [];
  for (const code of makers) for (const kind of o.kinds) for (const view of views) {
    if (kind !== 'ship' && !o.views && !(SOME[kind] ? SOME[kind].includes(view) : !view.startsWith('only:') || DRIVEN.includes(view))) continue;
    for (const size of o.sizes) jobs.push({ code, kind, view, size });
  }
  fs.mkdirSync(o.out, { recursive: true });
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'star-glass-screens-data-'));
  const app = await startServer({ port: 0, dataDir: data });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const judge = await browser.newPage(); // an empty page to compare pictures in: the app allows no such thing
  const began = Date.now(); const faults = new Map(); let different = 0; let errors = 0; let missing = 0;
  const note = (job, text) => { const id = `${job.code} ${job.kind}: ${text}`; faults.set(id, [...(faults.get(id) ?? []), `${job.view} ${job.size}`]); };

  async function take(job) {
    const [width, height] = job.size.split('x').map(Number);
    const context = await browser.newContext({ viewport: { width, height } });
    try {
      await context.addInitScript(freeze, [events(job.code, job.kind), T0, store(job.code, job.kind)]);
      if (o.art) {
        await context.route('**/api/art', (r) => r.fulfill({ json: [{ kind: 'background', maker: 'all', url: '/art/test' }] }));
        await context.route('**/art/test', (r) => r.fulfill({ path: o.art }));
      }
      const page = await context.newPage();
      page.on('pageerror', (e) => { errors++; note(job, `PAGE ERROR ${e.message}`); });
      page.on('console', (m) => { if (m.type() === 'error') { errors++; note(job, `PAGE ERROR ${m.text()} ${m.location().url}`); } });
      const [one, name] = job.view.startsWith('only:') ? [true, job.view.slice(5)] : [false, job.view];
      await page.goto(`${app.url}/screen/${one ? `flight?only=${name}` : name}`);
      await page.waitForFunction(() => document.documentElement.dataset.theme && document.getElementById('off') && [...document.styleSheets].every((s) => { try { return s.cssRules; } catch { return true; } }) && !document.documentElement.hasAttribute('data-loading'));
      await page.addStyleTag({ content: 'canvas{visibility:hidden!important}*,*::before,*::after{animation:none!important;transition:none!important}#boot{display:none!important}' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(180);
      if (job.kind === 'alert') await page.evaluate(() => [...document.querySelectorAll('.risk')].find((b) => !b.disabled && b.checkVisibility())?.click()); // the first press of a risky key sends nothing
      if (job.kind === 'silent') await page.evaluate(() => globalThis.later(5000)); // longer than the screens wait for a reading, shorter than the feed waits before it connects again
      if (['alert', 'silent'].includes(job.kind)) await page.waitForTimeout(job.kind === 'silent' ? 700 : 120);
      const file = `${job.code}-${job.kind}-${job.view.replace(':', '-')}-${job.size}.png`;
      const picture = await page.screenshot({ path: path.join(o.out, file) });
      for (const f of await page.evaluate(findFaults)) note(job, f);
      if (o.compare) {
        const old = path.join(o.compare, file);
        if (!fs.existsSync(old)) missing++;
        else { const b = fs.readFileSync(old); if (!b.equals(picture)) { const d = await difference(judge, b, picture); if (d) { different++; console.log(`DIFFERENT ${file}: ${d}`); } } }
      }
    } finally { await context.close(); }
  }
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(jobs.length, Math.max(4, os.availableParallelism())) }, async () => {
    while (next < jobs.length) { const job = jobs[next++]; try { await take(job); } catch (e) { errors++; note(job, `NO PICTURE ${e.message.split('\n')[0]}`); } }
  }));
  await browser.close(); await app.close(); fs.rmSync(data, { recursive: true, force: true });

  for (const [text, where] of [...faults].sort()) console.log(`${text}\n    ${where.length > 6 ? `${where.slice(0, 6).join(', ')} and ${where.length - 6} more` : where.join(', ')}`);
  console.log(`\n${jobs.length} pictures in ${((Date.now() - began) / 1000).toFixed(0)} s, in ${o.out}\n${errors} page errors, ${faults.size} faults listed${o.compare ? `, ${different} different from ${o.compare}${missing ? `, ${missing} not there before` : ''}` : ''}`);
  process.exitCode = errors || different ? 1 : 0;
}
/** How two pictures differ, or an empty text. The same page drawn twice can differ by 1 in 255 in places, so that is not counted. */
async function difference(page, a, b) {
  return page.evaluate(async (both) => {
    const [x, y] = await Promise.all(both.map(async (s) => { const i = await createImageBitmap(new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))])); const c = new OffscreenCanvas(i.width, i.height); const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); }));
    if (x.width !== y.width || x.height !== y.height) return 'another size';
    let n = 0; let most = 0; let [l, t, r, d] = [1e9, 1e9, 0, 0];
    for (let k = 0; k < x.data.length; k += 4) { const by = Math.max(...[0, 1, 2].map((j) => Math.abs(x.data[k + j] - y.data[k + j]))); if (by < 3) continue; const q = k / 4; const [X, Y] = [q % x.width, Math.floor(q / x.width)]; n++; most = Math.max(most, by); l = Math.min(l, X); r = Math.max(r, X); t = Math.min(t, Y); d = Math.max(d, Y); }
    return n ? `${n} pixels, by up to ${most}, in ${l},${t} to ${r},${d}` : '';
  }, [a.toString('base64'), b.toString('base64')]);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(() => process.exit(), (err) => { console.error(err.message); process.exit(1); });
}

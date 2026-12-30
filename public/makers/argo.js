// Argo: the cab of a dock crane. Graphite boxes with orange corner guards, white readings, and a mast with the load on its hook.
// What each part means: docs/COCKPITS.md

const TOP = 8;
/** The figures of a scale are drawn by the style sheet, from data-t: they pass under the window and out of sight, and only the window is read out.
 * Marks on each side of the window of a tape: enough to fill the tallest one. */
const SPAN = 8;

/**
 * A scale that runs behind a fixed window. gap: rem between two marks. across: it runs sideways.
 * update(value, step, words, label): words is what the window says, label writes a mark. No value stops the scale and blanks it.
 */
function tape(kit, cls, name, { gap, across = false }) {
  const node = kit.el('div', `tape ${cls}`); const reel = kit.el('div', 'reel'); const run = kit.el('div', 'run'); const win = kit.el('b', 'win'); const text = kit.el('span'); const unit = kit.el('small');
  const marks = Array.from({ length: SPAN * 2 + 1 }, (_, i) => { const m = kit.el('i'); m.style.setProperty('--at', `${(i - SPAN) * gap * (across ? 1 : -1)}rem`); return m; });
  run.append(...marks); reel.append(run); win.append(text, unit); node.append(kit.el('span', 'cap', name), reel, win); node.style.setProperty('--gap', `${gap}rem`);
  let shown = '';
  return { node, update(value, step, [words, small = ''], label) {
    kit.set(text, words); kit.set(unit, small); node.classList.toggle('idle', value == null); reel.style.visibility = value == null ? 'hidden' : ''; if (value == null) return;
    const base = Math.round(value / step); const id = `${base} ${step}`;
    if (id !== shown) { shown = id; marks.forEach((m, i) => { const at = (base + i - SPAN) * step; const t = label(at); m.dataset.t = t ?? ''; m.classList.toggle('none', t == null); }); }
    run.style.transform = `translate${across ? 'X' : 'Y'}(${((value / step - base) * gap * (across ? -1 : 1)).toFixed(3)}rem)`;
  } };
}
/** Marks that suit the value: 50 up to 2,000, and a tenth of its size above that. */
const step = (v, small) => (Math.abs(v) < 2000 ? small : 10 ** (Math.floor(Math.log10(Math.abs(v))) - 1));

/** The load in G as a crate on a crane's hook. The heavier it is, the lower it hangs. The arrow stays at the highest load. */
function load(kit) {
  const node = kit.el('div', 'load'); const track = kit.el('div', 'track'); const crate = kit.el('div', 'crate'); const num = kit.el('b'); const peak = kit.el('i', 'peak'); const note = kit.el('small', 'max');
  crate.append(num, kit.el('small', '', 'G'));
  for (let g = 0; g <= TOP; g += 2) { const s = kit.el('span', g >= kit.HARD_G ? 'hot' : '', String(g)); s.style.setProperty('--y', g / TOP); track.append(s); }
  track.append(kit.el('i', 'red'), kit.el('i', 'cable'), peak, crate); track.style.setProperty('--red', kit.HARD_G / TOP); node.append(kit.el('span', 'cap', 'Load'), track, note);
  return { node, update(f) {
    const g = f?.vehicle?.g ?? null; const most = f?.vehicle?.gPeak ?? null; const at = (v) => String(kit.clamp(Math.abs(v ?? 0) / TOP));
    node.style.setProperty('--v', at(g)); node.style.setProperty('--p', at(most)); kit.set(num, kit.format.num(g, 1)); kit.set(note, most == null ? '' : `Peak ${kit.format.num(most, 1)}`);
    node.classList.toggle('idle', g == null); peak.hidden = most == null; node.classList.toggle('hard', Math.abs(g ?? 0) > kit.HARD_G);
  } };
}

export default {
  code: 'ARGO', file: 'argo', finished: true,
  name: 'Argo', surround: ['argo', 435, 557, 88, 58, 142], title: 'Argo Astronautics', makers: ['ARGO'], match: /\bargo\b/i, shape: 'chamfer', frame: 'chamfer', rail: 'bottom', tex: 'hazard', sides: 8, dial: 'tape', dash: '8 3', scene: 'sparks', boot: 'shutter', tone: 330,
  font: '"Saira Condensed"', display: '"Big Shoulders Display"', ds: 1.35, style: 'normal', caps: true, scale: 1, bg: '#0f1112', glass: '#14181a', line: '#8f999b', ink: '#ffffff', dim: '#c3cbcb', accent: '#ff9a2e', onAccent: '#1a0c00', glow: '#c8641a', glow2: '#ffc400',
  hull: { n: 4, body: [[-.8, .22, .2], [-.4, .3, .26], [.6, .3, .26], [.8, .26, .22]], wings: [[[.3, .15, -.2], [.55, .15, -.2], [.55, .15, .6], [.3, .15, .6]]], pods: [[.62, .15, -.15, .13, .4], [.62, .15, .6, .13, .4]] },
  arrow: [['M4 8H15V2L28 12L15 22V16H4Z', 0]],
  cockpit: {
    // A tug: a square cab in front, a spine of four containers behind it, and a thruster box on each corner.
    craft: {
      plates: ['M-58 -96 H58 L66 -88 V-76 H-66 V-88 Z', 'M-66 76 H66 V88 L58 96 H-58 L-66 88 Z', 'M-104 -58 L-96 -66 H-84 V66 H-96 L-104 58 Z', 'M104 -58 L96 -66 H84 V66 H96 L104 58 Z'],
      at: [[0, -81.5], [0, 90.5], [-94, 4], [94, 4]],
      body: ['M-13 -50 H13 L19 -43 V-26 H13 V-20 H26 V-30 H42 V-4 H26 V-10 H16 V30 H26 V20 H42 V46 H26 V38 H12 V46 H-12 V38 H-26 V46 H-42 V20 H-26 V30 H-16 V-10 H-26 V-4 H-42 V-30 H-26 V-20 H-13 V-26 H-19 V-43 Z', 'M-11 -45 H11 L14 -40 V-32 H-14 V-40 Z M-16 -10 H16 M-16 0 H16 M-16 10 H16 M-16 20 H16 M-16 30 H16 M0 -10 V30 M30 -17 H38 M-30 -17 H-38 M30 33 H38 M-30 33 H-38'],
    },
    ship: { middle: 'mast', extras: ['workbar'], compass: { top: 'workbar' }, dash: '<i class="gantry"></i>' },
    ground: { extras: ['workbar'] },
    hover: { extras: ['workbar'] },
    signature: { name: 'A crane mast with the load in G hanging from its hook', css: '.crate' },
    pieces: {
      /** The warning lights in one long housing. The work lights at its ends are lit while the lights of the vehicle are on. */
      workbar(kit) {
        const node = kit.el('div', 'workbar'); const row = kit.piece('lampRow'); const flood = () => { const n = kit.el('div', 'flood'); n.setAttribute('aria-hidden', 'true'); n.append(...Array.from({ length: 4 }, () => kit.el('i'))); return n; };
        node.append(flood(), row.node, flood());
        return { node, update(f) { row.update(f); node.classList.toggle('lit', f?.vehicle?.lights === true); } };
      },
      /** Heading across the top; speed, load and height side by side; the four keys below. */
      mast(kit, { keys = [] }) {
        const { num, altitude, distance } = kit.format;
        const node = kit.el('div', 'centre mast'); const msg = kit.el('p', 'message'); msg.setAttribute('role', 'status');
        const heading = tape(kit, 'heading', 'Heading', { gap: 4.4, across: true }); const speed = tape(kit, 'speed', 'Speed', { gap: 3.6 }); const height = tape(kit, 'height', 'Height', { gap: 3.6 }); const hook = load(kit);
        const pads = keys.map((d) => kit.key(d)); const row = kit.el('div', 'mkeys ckeys'); row.append(...pads.map((k) => k.node)); node.append(msg, heading.node, speed.node, hook.node, height.node, row);
        const big = (v) => { const [n, u] = distance(v).split(' '); return [n, u]; };
        return { node, update(f, alert) {
          const v = f?.vehicle; kit.set(msg, alert?.text ?? v?.name ?? ''); node.dataset.level = alert?.level ?? '';
          const h = v?.heading ?? null; const s = v?.speed == null ? null : Math.abs(v.speed); const ground = v?.groundHeight ?? null; const up = ground ?? v?.altitude ?? null;
          heading.update(h, 30, [h == null ? kit.format.DASH : `${String(Math.round(h) % 360).padStart(3, '0')}°`], (d) => { const a = ((d % 360) + 360) % 360; return { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[a] ?? String(a).padStart(3, '0'); });
          const fast = s != null && s >= 1e4; const [n, u] = fast ? big(s) : [num(s), s == null ? '' : 'm/s'];
          speed.update(s, s == null ? 1 : step(s, 50), [n, fast ? `${u}/s` : u], (x) => (x < 0 ? null : !fast ? num(x) : big(x)[1] === u ? big(x)[0] : distance(x)));
          const tall = altitude(up); height.update(up, up == null ? 1 : step(up, 50), kit.format.inSpace(v) ? ['Space'] : tall, (x) => (x < 0 ? null : altitude(x)[0])); height.node.dataset.of = ground == null ? '' : 'ground';
          hook.update(f); pads.forEach((k) => k.update(f));
        } };
      },
    },
  },
};

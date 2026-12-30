// Makes the screens of one cockpit react together to what happens to the ship. Looks only: nothing here can send anything to the game.
// living-rules.js says what is going on; this draws it. Every screen works it out alone from the same readings, a little later for
// each higher number, so that a change runs through the cockpit.
//
// Two sheets carry everything: one behind the instruments, over the picture frame, and one in front that only ever holds a thin
// veil or a passing light. Neither takes touches. Only transform and opacity move, and a part that does nothing is not drawn at all.
import { createRules, allowed, QUIET, SHOWS } from './living-rules.js';

const LATER = { start: 260, stop: 150, jump: 110, arrive: 60, hit: 25, land: 25, scan: 190, down: 60 }; // ms for each screen number
const PULSE_MS = 1300; // the missile light: well under three a second
const VEIL = 0.3; const NIGHT = 0.66; // a ship without power: in front of the text, and behind it
const part = (cls, ...kids) => { const n = document.createElement('i'); n.className = cls; n.append(...kids); return n; };

/** A part that fades between levels. It is off the page while it is at 0, and an animation lives only while it runs. */
function fader(node) {
  let goal = 0; let run = null; node.hidden = true;
  const at = () => (node.hidden ? 0 : Number(getComputedStyle(node).opacity));
  return {
    node,
    to(level, ms = 400, wait = 0) {
      if (level === goal) return;
      const from = at(); goal = level; run?.cancel(); node.hidden = false; node.style.opacity = level;
      run = node.animate([{ opacity: from }, { opacity: level }], { duration: ms, delay: wait, fill: 'backwards', easing: 'ease-out' });
      run.onfinish = () => { run = null; node.hidden = goal === 0; };
    },
    drop() { run?.cancel(); run = null; goal = 0; node.style.opacity = 0; node.hidden = true; },
  };
}

/** The streaks of a jump: light drawn out from the middle, in the maker's colours. Drawn once, and only made larger after that. */
function streaks(canvas, colours, blocky) {
  const w = canvas.width = 800; const h = canvas.height = 480; const g = canvas.getContext('2d'); g.lineCap = blocky ? 'butt' : 'round';
  for (let n = 0; n < 78; n++) {
    const a = Math.random() * Math.PI * 2; const r = 40 + Math.random() ** 0.7 * 330; const long = r * (0.12 + Math.random() * 0.34); const [x, y] = [Math.cos(a), Math.sin(a) * 0.8];
    const line = g.createLinearGradient(w / 2 + x * r, h / 2 + y * r, w / 2 + x * (r + long), h / 2 + y * (r + long)); const c = colours[n % colours.length]; line.addColorStop(0, 'transparent'); line.addColorStop(0.75, c); line.addColorStop(1, blocky ? c : '#ffffff');
    g.strokeStyle = line; g.globalAlpha = 0.35 + Math.random() * 0.65; g.lineWidth = (blocky ? 2.4 : 1) + (r / 330) * (blocky ? 3 : 2.2) * Math.random(); g.beginPath(); g.moveTo(w / 2 + x * r, h / 2 + y * r); g.lineTo(w / 2 + x * (r + long), h / 2 + y * (r + long)); g.stroke();
  }
}

/**
 * How a maker's screens come on: each piece of the veil leaves in its own way, and a light goes with it.
 * pieces: a class and where it is. off: how piece i of n leaves. beam: the light. Reversed, and slower, it is how they go off.
 */
const strips = (n) => Array.from({ length: n }, (_, i) => ({ top: `${(i * 100) / n}%`, height: `${100 / n}%` }));
const gone = (transform, origin = '50% 50%', from = 'none') => [{ transform: from, transformOrigin: origin }, { transform, transformOrigin: origin }];
const STYLES = {
  /** A line of light wipes across. */
  sweep: { pieces: [{}], off: () => [gone('translateX(100vw)'), 640, 0, 'linear'], beam: ['tall', [{ transform: 'none', opacity: 0 }, { transform: 'translateX(12vw)', opacity: 0.9, offset: 0.12 }, { transform: 'translateX(88vw)', opacity: 0.9, offset: 0.88 }, { transform: 'translateX(100vw)', opacity: 0 }], 640] },
  /** An old tube: a bright line in the middle, and the picture opens up and down from it. */
  crt: { pieces: strips(2), off: (i) => [gone('scaleY(0)', i ? '50% 100%' : '50% 0'), 420, 160], beam: ['wide', [{ transform: 'scale(.05,1)', opacity: 0 }, { transform: 'scale(1,1)', opacity: 0.95, offset: 0.3 }, { transform: 'scale(1.1,12)', opacity: 0.3, offset: 0.55 }, { transform: 'scale(1.4,60)', opacity: 0 }], 760] },
  /** Armoured slats turn open from the top down. */
  shutter: { pieces: strips(7), off: (i) => [gone('scaleY(0)', '50% 0'), 260, i * 70], beam: ['wide low', [{ transform: 'translateY(-52vh)', opacity: 0 }, { transform: 'translateY(-44vh)', opacity: 0.6, offset: 0.1 }, { transform: 'translateY(48vh)', opacity: 0.5, offset: 0.9 }, { transform: 'translateY(52vh)', opacity: 0 }], 700] },
  /** Blades draw back from the middle. */
  iris: { pieces: Array.from({ length: 6 }, (_, i) => ({ blade: i })), off: (i) => { const a = ((i + 0.5) * Math.PI) / 3; return [gone(`translate(${(Math.cos(a) * 82).toFixed(1)}%,${(Math.sin(a) * 82).toFixed(1)}%) rotate(18deg)`), 640, 0]; }, beam: ['ring', [{ transform: 'scale(.02)', opacity: 0 }, { transform: 'scale(.2)', opacity: 0.8, offset: 0.18 }, { transform: 'scale(1)', opacity: 0 }], 760] },
  /** Bands find their signal one after another. */
  glitch: { pieces: strips(9), off: (i) => [[{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${i % 2 ? 9 : -9}%)` }], 90, ((i * 5) % 9) * 62], beam: ['wide', [{ transform: 'translateY(-30vh) scaleY(3)', opacity: 0.5 }, { transform: 'translateY(22vh) scaleY(6)', opacity: 0.35, offset: 0.4 }, { transform: 'translateY(-8vh) scaleY(2)', opacity: 0.4, offset: 0.7 }, { transform: 'translateY(40vh)', opacity: 0 }], 600, 'steps(5,end)'] },
};

/** root: the page. screen: its number, or null. Call reading(f) for each reading (null when there is none) and settings(s) for the player's choice. */
export function createLiving({ root, screen = null }) {
  const rules = createRules(); const place = (screen ?? 1) - 1; const { body } = document; const panel = document.getElementById('screen-panel');
  let settings = null; let look = QUIET; let real = QUIET; let show = null; let played; let fault = null; let cruise = null; let away = false; let clock = 0;
  const back = part('living-back'); const front = part('living-front'); for (const n of [back, front]) n.setAttribute('aria-hidden', 'true');
  document.getElementById('surround').after(back); body.append(front);

  // ---- the parts ----
  const layer = (sheet, cls, ...kids) => { const n = part(cls, ...kids); sheet.append(n); return fader(n); };
  const tunnel = part('lv-glass'); const lines = [0, 1, 2].map(() => document.createElement('canvas')); tunnel.append(...lines);
  const L = {
    night: layer(back, 'lv-night'), squeeze: layer(back, 'lv-squeeze'), thrust: layer(back, 'lv-thrust'), ember: layer(back, 'lv-ember', part('lv-breath')),
    charge: layer(back, 'lv-charge', part('lv-ring'), part('lv-ring b')), travel: layer(back, 'lv-travel', tunnel, part('lv-run'), part('lv-run low')),
    alarm: layer(back, 'lv-alarm', part('lv-pulse'), part('lv-run'), part('lv-run low')), veil: layer(front, 'lv-veil'),
  };
  /** Things that play once. They are made for it and taken away after it. */
  const playing = new Set();
  function once(node, frames, options) {
    const run = node.animate(frames, { easing: 'ease-out', fill: 'backwards', ...options }); playing.add(run);
    run.onfinish = run.oncancel = () => { playing.delete(run); if (node.dataset.once != null) node.remove(); };
    return run;
  }
  function light(sheet, cls, frames, options, style = {}) { const n = part(cls); n.dataset.once = ''; for (const [k, v] of Object.entries(style)) n.style.setProperty(k, v); sheet.append(n); return once(n, frames, { fill: 'both', ...options }); }

  const still = () => root.dataset.motion === 'off';
  const calm = () => settings?.strength === 'calm';
  const amount = () => (calm() ? 0.6 : 1);
  const wait = (kind) => place * (LATER[kind] ?? 0);
  const style = () => STYLES[root.dataset.boot] ?? STYLES.sweep;

  // ---- how things are ----
  function draw(next) {
    const was = look; look = next; const k = amount(); const red = look.missile;
    const dim = look.standby && !red; // a warning comes before the dark
    L.night.to(dim ? NIGHT : 0, dim ? 1100 : 500, dim && was.standby !== look.standby ? wait('stop') : 0); L.veil.to(dim ? VEIL : 0, dim ? 1100 : 400, dim && was.standby !== look.standby ? wait('stop') : 0);
    L.squeeze.to(look.pull * 0.9 * k, look.pull > was.pull ? 250 : 900);
    L.thrust.to(look.boost && !red ? 0.75 * k : 0, look.boost ? 220 : 700, look.boost ? place * 40 : 0);
    L.ember.to(red ? 0 : look.heat * 0.9 * k, 1200, place * 90);
    L.charge.to(look.travel || red ? 0 : (0.1 + 0.9 * look.charge) * (look.charge ? k : 0), look.travel ? 200 : 500, place * 50);
    if (look.charge && !still() && look.charge !== was.charge) for (const a of L.charge.node.getAnimations({ subtree: true })) if (a.animationName) a.updatePlaybackRate(0.5 + look.charge * 1.3);
    if (look.travel !== was.travel) {
      clearTimeout(cruise); root.toggleAttribute('data-cruise', false);
      if (look.travel) {
        if (!still()) { const css = getComputedStyle(root); const c = ['--glow', '--accent', '--glow', '--glow2'].map((v) => css.getPropertyValue(v).trim() || '#8fb4ff'); for (const one of lines) streaks(one, c, root.dataset.boot === 'crt'); }
        cruise = setTimeout(() => { root.toggleAttribute('data-cruise', true); L.travel.to(0.6 * k, 3000); rush(); }, 9000);
      }
      L.travel.to(look.travel ? 0.95 * k : 0, look.travel ? 500 : 700, look.travel ? wait('jump') : wait('arrive'));
    }
    if (red !== was.missile) {
      root.toggleAttribute('data-red', red);
      if (red) back.style.setProperty('--phase', `${Math.round(place * 90 - (clock % PULSE_MS))}ms`); // the same beat on every screen, from the clock of the game
      L.alarm.to(red ? (calm() ? 0.7 : 1) : 0, red ? 160 : 900);
    }
    if (Boolean(look.worn) !== Boolean(was.worn)) { clearTimeout(fault); if (look.worn) nextFault(); }
  }
  /** A long journey: the streaks stop, which costs the PC next to nothing, and only now and then a few pass. */
  function rush() {
    if (!still() && !calm() && !document.hidden && !away) once(lines[0], [{ transform: 'scale(.35)', opacity: 0 }, { opacity: 0.8, offset: 0.35 }, { opacity: 0.8, offset: 0.7 }, { transform: 'scale(2.4)', opacity: 0 }], { duration: 2200, easing: 'linear' });
    cruise = setTimeout(rush, 7000);
  }
  /** A weak hull: now and then a short fault, at another moment on every screen. */
  function nextFault() { fault = setTimeout(() => { if (!look.worn) return; if (!look.missile) event({ kind: 'fault', power: look.worn / 2 }); nextFault(); }, (look.worn > 1 ? 7000 : 14000) + Math.random() * 12000); }

  // ---- what happens ----
  /** The picture frame and the instruments without buttons move; keys and everything a finger aims at stay where they are. */
  function jolt(px, ms, delay, side) {
    const [dx, dy] = { left: [1, 0.25], right: [-1, 0.25], front: [0.2, 1], back: [0.2, -1] }[side] ?? [0.8, -0.7]; const go = (a) => `${(dx * a * px).toFixed(1)}px ${(dy * a * px).toFixed(1)}px`;
    const frames = [0, 1, -0.7, 0.42, -0.22, 0.1, 0].map((a, i) => ({ translate: go(a), offset: [0, 0.1, 0.27, 0.45, 0.63, 0.82, 1][i] }));
    const frame = ['surround', 'backart'].map((id) => document.getElementById(id)).filter((n) => n && getComputedStyle(n).display !== 'none');
    for (const n of frame) once(n, frames.map((f) => ({ ...f, scale: 1.012 })), { duration: ms, delay });
    const dials = [...document.querySelectorAll('#deck svg,#instruments svg,#instruments canvas')].filter((n) => !n.closest('button,a,[role=button]') && !n.querySelector('button,a,[role=button]') && n.clientWidth > 90).slice(0, 4);
    for (const n of dials) once(n, frames.map((f) => ({ translate: f.translate, offset: f.offset })), { duration: ms * 0.9, delay: delay + 15 });
  }
  const EDGE = { left: ['0 50%', '18%', '100%', '0', '0'], right: ['100% 50%', '18%', '100%', 'auto', '0'], front: ['50% 0', '100%', '26%', '0', '0'], back: ['50% 100%', '100%', '26%', '0', 'auto'] };
  const HAPPENS = {
    start(_, delay) {
      L.night.to(0, 700, delay + 200); L.veil.drop();
      const s = style();
      s.pieces.forEach((at, i) => {
        const [frames, duration, later, ease = 'cubic-bezier(.6,0,.3,1)'] = s.off(i); const { blade, ...css } = at;
        light(front, `lv-piece${blade == null ? '' : ' blade'}`, frames.map((f) => ({ opacity: 1, ...f })), { duration, delay: delay + later, easing: ease }, { ...css, ...(blade == null ? {} : { '--turn': blade }) });
      });
      const [cls, frames, duration, easing = 'linear'] = s.beam; light(front, `lv-beam ${cls}`, frames, { duration, delay, easing });
      light(back, 'lv-surge', [{ opacity: 0 }, { opacity: 0.85 * amount(), offset: 0.3 }, { opacity: 0 }], { duration: 1500, delay: delay + 380 }); // the lights come up, and settle
    },
    stop(_, delay) {
      if (style() !== STYLES.crt && style() !== STYLES.glitch) return;
      light(front, 'lv-beam wide', [{ transform: 'scale(1,40)', opacity: 0 }, { transform: 'scale(1,3)', opacity: 0.4, offset: 0.4 }, { transform: 'scale(.02,1)', opacity: 0 }], { duration: 620, delay, easing: 'ease-in' });
    },
    jump(_, delay) {
      light(front, 'lv-beam tall fast', [{ transform: 'translateX(-30vw)', opacity: 0 }, { transform: 'translateX(20vw)', opacity: 0.8 * amount(), offset: 0.4 }, { transform: 'translateX(120vw)', opacity: 0 }], { duration: 460, delay, easing: 'linear' });
      light(back, 'lv-surge', [{ opacity: 0 }, { opacity: amount(), offset: 0.2 }, { opacity: 0 }], { duration: 900, delay: delay + 60 });
      if (!calm()) once(document.getElementById('surround'), [{ scale: 1 }, { scale: 1.05, offset: 0.35 }, { scale: 1 }], { duration: 1100, delay, easing: 'cubic-bezier(.2,.7,.2,1)' });
    },
    arrive(_, delay) {
      light(back, 'lv-surge', [{ opacity: 0 }, { opacity: 0.8 * amount(), offset: 0.12 }, { opacity: 0 }], { duration: 1500, delay });
      if (!calm()) once(document.getElementById('surround'), [{ scale: 1 }, { scale: 1.03, offset: 0.16 }, { scale: 1.006, offset: 0.5 }, { scale: 1.012, offset: 0.68 }, { scale: 1 }], { duration: 1000, delay });
    },
    hit({ power, side, hull }, delay) {
      const [origin, width, height, left, top] = EDGE[side] ?? ['50% 50%', '100%', '100%', '0', '0'];
      const css = { width, height, left, top, right: '0', bottom: '0', 'transform-origin': origin };
      light(back, `lv-hit ${side ?? 'all'}${hull ? ' hull' : ''}`, [{ opacity: 0, transform: 'scale(1)' }, { opacity: (0.45 + power * 0.55) * amount(), offset: 0.07 }, { opacity: 0, transform: side ? `scale(${side === 'front' || side === 'back' ? '1,1.9' : '2.6,1'})` : 'scale(1)' }], { duration: 480 + power * 420, delay }, css);
      if (hull) { // where it struck: a burst of sparks on the frame
        const spot = { left: [0, 30 + Math.random() * 40], right: [100, 30 + Math.random() * 40], front: [30 + Math.random() * 40, 0], back: [30 + Math.random() * 40, 100] }[side] ?? [Math.random() < 0.5 ? 0 : 100, 15 + Math.random() * 70];
        light(back, 'lv-burst', [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1 * amount(), transform: 'scale(.9)', offset: 0.12 }, { opacity: 0, transform: 'scale(1.25)' }], { duration: 420 + power * 380, delay }, { left: `${spot[0]}%`, top: `${spot[1]}%` });
      }
      if (side && !hull) light(back, `lv-ripple ${side}`, [{ opacity: 0, transform: 'scale(.35)' }, { opacity: 0.9 * amount(), offset: 0.15 }, { opacity: 0, transform: 'scale(1.25)' }], { duration: 850, delay: delay + 40 });
      if (calm()) return;
      jolt(2 + power * 5, 260 + power * 240, delay, side);
      if (hull || power > 0.6) light(front, 'lv-dip', [{ opacity: 0 }, { opacity: 0.12 + 0.26 * power, offset: 0.15 }, { opacity: 0 }], { duration: 260, delay }); // one dip, never a series
      if (hull) HAPPENS.fault({ power }, delay + 40);
    },
    fault({ power }, delay) {
      if (calm()) return;
      const y = () => `${Math.round(Math.random() * 88)}vh`; const n = 2 + Math.round(power * 2);
      for (let i = 0; i < n; i++) light(front, `lv-tear${i % 2 ? ' thin' : ''}`, [{ transform: `translate(-6vw,${y()})`, opacity: 0.55 }, { transform: `translate(4vw,${y()})`, opacity: 0.4 }, { transform: `translate(-2vw,${y()})`, opacity: 0.5 }, { transform: `translate(8vw,${y()})`, opacity: 0 }], { duration: 300 + Math.random() * 260, delay: delay + i * 45, easing: 'steps(1,end)' });
    },
    land({ power }, delay) { if (!calm()) jolt(1.5 + power * 4, 420, delay, 'back'); light(back, 'lv-hit back', [{ opacity: 0 }, { opacity: 0.55 * power, offset: 0.15 }, { opacity: 0 }], { duration: 700, delay }, { height: '26%', width: '100%', top: 'auto', left: '0', bottom: '0' }); },
    scan(_, delay) { light(front, 'lv-beam tall soft', [{ transform: 'translateX(-20vw)', opacity: 0 }, { transform: 'translateX(10vw)', opacity: 0.5 * amount(), offset: 0.2 }, { transform: 'translateX(90vw)', opacity: 0.5 * amount(), offset: 0.8 }, { transform: 'translateX(120vw)', opacity: 0 }], { duration: 1100, delay, easing: 'ease-in-out' }); },
    down(_, delay) { for (const [sheet, level] of [[back, 0.85], [front, 0.34]]) light(sheet, 'lv-out', [{ opacity: 0 }, { opacity: level * amount(), offset: 0.2 }, { opacity: level * amount(), offset: 0.6 }, { opacity: 0 }], { duration: 6000, delay, easing: 'ease-in-out' }); },
    up() { for (const n of document.querySelectorAll('.lv-out')) n.remove(); },
  };
  function event(e) {
    if (document.hidden || away) return;
    const delay = wait(e.kind);
    if (!still()) return HAPPENS[e.kind]?.({ power: 1, ...e }, delay);
    // without motion: one slow change of light, and nothing that moves
    if (e.kind === 'hit') light(back, `lv-hit ${e.side ?? 'all'}${e.hull ? ' hull' : ''}`, [{ opacity: 0 }, { opacity: 0.6 * amount(), offset: 0.3 }, { opacity: 0 }], { duration: 1200, delay }, { inset: '0' });
    else if (e.kind === 'down' || e.kind === 'up') HAPPENS[e.kind]({}, delay);
  }

  // ---- when ----
  function clean() { for (const run of [...playing]) run.cancel(); for (const n of document.querySelectorAll('[data-once]')) n.remove(); }
  function apply(now, events) {
    if (!away) { if (events.some((e) => e.kind === 'start')) event(events.find((e) => e.kind === 'start')); draw(now); }
    for (const e of events) if (e.kind !== 'start') event(e);
  }
  function stopShow() { for (const id of show ?? []) clearTimeout(id); show = null; }
  /** Plays one effect without the game. What the ship really does comes first. */
  function play(kind) {
    if (!SHOWS[kind]) return;
    stopShow(); clean(); const end = SHOWS[kind].at(-1)[0];
    show = SHOWS[kind].map(([at, now, happens]) => setTimeout(() => { if (at === end) { show = null; apply(real, []); } else apply({ ...QUIET, ...now }, happens ? [happens] : []); }, at));
  }
  /** While the player edits, reads a menu or is asked something, all of it is away. */
  function step() {
    const now = ['data-editing', 'data-building', 'data-menu'].some((a) => root.hasAttribute(a)) || panel?.hidden === false;
    if (now === away) return;
    away = now; if (now) { stopShow(); clean(); draw(QUIET); for (const l of Object.values(L)) l.drop(); } back.hidden = front.hidden = away; if (!now) draw(real);
  }
  const watch = new MutationObserver((all) => { if (all.some((m) => m.attributeName === 'data-motion')) clean(); step(); });
  watch.observe(root, { attributes: true, attributeFilter: ['data-editing', 'data-building', 'data-menu', 'data-motion'] }); if (panel) watch.observe(panel, { attributes: true, attributeFilter: ['hidden'] });
  let seen = QUIET; // before the switches
  return {
    reading(f) {
      if (f?.time) clock = f.time;
      const all = rules.read(f, performance.now()); seen = all.look; const { look: now, events } = allowed(all, settings); real = now;
      if (show && (events.length || now.missile)) stopShow();
      if (!show) apply(now, events); if (!f && !show) clean();
    },
    settings(s) {
      const { play: asked, ...rest } = s; const first = settings == null; settings = rest;
      root.dataset.living = settings.strength; real = allowed({ look: seen, events: [] }, settings).look; if (settings.strength === 'off') { stopShow(); clean(); }
      // an old "Try it" that comes with the first message is not for this window
      if (first) played = asked?.id; else if (asked && asked.id !== played) { played = asked.id; if (settings.strength !== 'off') play(asked.kind); return; }
      if (!show && !away) draw(real);
    },
  };
}

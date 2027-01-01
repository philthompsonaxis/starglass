// The Live page: everything the game sends right now. What it says is decided in live-view.js.
import { DASH, num, pct, altitude, distance, clock, signed, word } from './format.js';
import { el, set, show, list, clamp, fire } from './shared.js';
import { SYSTEMS, LAMPS, shieldFaces } from './systems.js';
import { pressOf } from './press.js';
import { pageIcon } from './page-icons.js';
import { themeOf } from './live-look.js';
import { lineChart } from './line-chart.js';
import { unit, speedOf, titleOf, gapOf, factsOf, levelsOf, bodyLevels, judge, moneyOf, emptyOf } from './live-view.js';

const stats = (...pairs) => `<dl class="live-stats">${pairs.map(([name, part]) => `<div><dt>${name}</dt><dd data-f="${part}"></dd></div>`).join('')}</dl>`;
// Fixed words only: everything from the game goes in with textContent.
const PAGE = `
<div class="live-empty" data-f="empty" hidden><h1 data-f="emptyTitle"></h1><p data-f="emptyText"></p><a class="ui-button ui-main" href="#connection" data-f="emptyGo">Open Connection</a><a href="#checkup">Find out what is wrong</a></div>
<div class="live" data-f="live" hidden>
  <div class="ui-head live-head"><span class="live-maker" data-f="maker"></span><h1 data-f="title"></h1><ul class="live-facts" data-f="facts"></ul><p data-f="place"></p></div>
  <p class="live-gap" data-f="gap"></p>
  <dl class="ui-totals live-levels" data-f="levels"></dl>
  <div class="live-columns" data-f="columns">
    <div data-f="colShip">
      <section>
        <h2>Flight</h2>
        <p class="live-speed"><b data-f="speed"></b> <span data-f="speedUnit"></span></p>
        <figure class="live-chart" data-f="speedChart"></figure>
        ${stats(['Altitude', 'alt'], ['Above ground', 'ground'], ['Vertical speed', 'climb'], ['Heading', 'heading'], ['G-force', 'g'], ['Peak G', 'gPeak'])}
        <h3>G-force, last 60 seconds</h3>
        <figure class="live-chart short" data-f="gChart"></figure>
      </section>
      <section data-f="jump"><h2>Quantum travel <span data-f="jumpState"></span></h2><p class="live-lead" data-f="jumpTo"></p>${stats(['Arrival in', 'eta'], ['Distance left', 'left'], ['Spool', 'spool'], ['Calibration', 'calibration'])}</section>
    </div>
    <div data-f="colArms">
      <section data-f="shields">
        <h2>Shield faces</h2>
        <div class="live-plan" role="img" data-f="plan">
          <svg viewBox="0 0 240 200" aria-hidden="true">
            <path class="face" d="M70 28 Q120 2 170 28"/><path class="face" d="M70 172 Q120 198 170 172"/><path class="face" d="M48 48 Q22 100 48 152"/><path class="face" d="M192 48 Q218 100 192 152"/>
            <path class="hull" d="M120 40 L136 92 L176 128 L174 142 L136 136 L130 158 L110 158 L104 136 L66 142 L64 128 L104 92 Z"/>
          </svg><b></b><b></b><b></b><b></b>
        </div>
      </section>
      <section data-f="arms"><h2>Weapons <span data-f="group"></span></h2><ul class="live-list" data-f="guns"></ul>${stats(['Decoys', 'decoys'], ['Noise', 'noise'])}</section>
    </div>
    <div data-f="colYou">
      <section>
        <h2>You <span data-f="name"></span></h2>
        <dl class="live-stats" data-f="body"></dl>
        ${stats(['Heart rate', 'heart'], ['Body', 'bodyTemp'], ['Outside', 'outside'], ['Air', 'air'], ['Radiation', 'radiation'], ['Intoxication', 'drink'])}
      </section>
      <section data-f="contract"><h2>Contract <span data-f="giver"></span></h2><p class="live-lead" data-f="job"></p><p data-f="goal"></p>${stats(['Objectives', 'done'], ['Time left', 'ends'])}</section>
      <section>
        <h2>This session <a href="#logbook">Open logbook</a></h2>
        ${stats(['Net aUEC', 'net'], ['Per hour', 'rate'], ['Balance', 'balance'], ['Played', 'played'])}
        <ol class="live-events" data-f="events"></ol>
      </section>
    </div>
  </div>
  <section data-f="systems"><h2>Ship systems <span data-f="systemsNote"></span></h2><div data-f="warnings"><h3 id="live-lights">Warning lights</h3><ul class="live-lamps" data-f="lamps" aria-labelledby="live-lights"></ul></div><div class="live-switches" data-f="switches"></div></section>
  <section data-f="game"><h2>Game performance <span data-f="shard"></span></h2>${stats(['Game FPS', 'fps'], ['Server FPS', 'serverFps'], ['GPU', 'gpu'], ['VRAM', 'vram'], ['Ping', 'ping'], ['Packet loss', 'loss'])}</section>
</div>`;

const COLOUR = { bad: 'var(--ui-bad)', warn: 'var(--ui-warn)' };
/** The icon of each part, by something in it. */
const HEADS = [['speed', 'speed'], ['jumpState', 'quantum'], ['plan', 'shields'], ['guns', 'weapons'], ['body', 'health'], ['job', 'contract'], ['net', 'money'], ['switches', 'systems'], ['fps', 'live']];
const LEVEL = { Shields: 'shields', Hull: 'hull', Hydrogen: 'hydrogen', 'Quantum fuel': 'quantum', Boost: 'boost', Health: 'health', Oxygen: 'hydrogen', Food: 'health', Water: 'hydrogen' };
const DRINK = ['Sober', 'Mild', 'Intoxicated', 'Overdosed'];
const hhmm = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

export function mountLive(host) {
  host.classList.add('ui-page');
  host.innerHTML = PAGE;
  const f = Object.fromEntries([...host.querySelectorAll('[data-f]')].map((n) => [n.dataset.f, n]));
  let kind = null; // of the vehicle being shown
  const speedChart = lineChart(f.speedChart, 'Speed', (v) => speedOf(v, kind).join(' ').trim(), 50);
  const gChart = lineChart(f.gChart, 'G-force', (v) => `${num(v, 1)} G`, 2);
  let jumping = false;
  for (const [part, name] of HEADS) { const h = f[part].closest('section').querySelector('h2'); h.prepend(pageIcon(name)); }
  const at = el('div', 'live-at'); f.place.replaceWith(at); at.append(pageIcon('place'), f.place);

  // ---- a strip of levels: name, number, and a word when it is low ----
  const strip = new Map(); // name: { node, bar, value, state }
  function drawLevels(all) {
    const names = all.map(([name]) => name);
    list(f.levels, names.join(), () => names.map((name) => {
      const node = el('div'); const dd = el('dd'); const value = el('span'); const state = el('span', 'ui-state'); const bar = el('i');
      const dt = el('dt', '', name); dt.prepend(pageIcon(LEVEL[name])); node.className = `lv-${LEVEL[name]}`;
      dd.append(value, state); node.append(dt, dd, bar); strip.set(name, { value, state, bar });
      return node;
    }));
    show(f.levels, all.length);
    for (const [name, v, limit] of all) {
      const part = strip.get(name); const [mark, text] = judge(limit, v);
      set(part.value, `${pct(v)}%`); show(part.state, text); set(part.state, text); part.state.className = `ui-state ${mark}`;
      part.bar.style.setProperty('--v', `${clamp(v) * 100}%`); part.bar.style.setProperty('--c', COLOUR[mark] ?? 'var(--hue)');
    }
  }

  // ---- ship systems: a press sends a command, so each is a button only when the game offers it ----
  const systems = SYSTEMS.map(([label, read, action]) => {
    const node = el(action ? 'button' : 'div', 'live-switch'); const value = el('b', 'ui-state');
    node.append(el('span', '', label), value); if (action) node.type = 'button';
    f.switches.append(node);
    let note = ''; let now = null;
    const put = () => { set(value, note || now?.[1] || ''); value.classList.toggle('on', !note && Boolean(now?.[0])); };
    if (action) {
      node.onclick = pressOf(action, () => fire(action), (step, answer) => {
        node.classList.toggle('armed', step === 'armed');
        note = { armed: 'Press again', busy: '…', done: answer === 'Sent' ? '' : answer }[step] ?? '';
        put();
      });
    }
    return (vehicle, offered) => { now = read(vehicle); show(node, now); if (!now) return; if (action) node.disabled = !offered.has(action); put(); };
  });

  function drawShip(v, state, now) {
    kind = state.reading.craft?.kind;
    const [pace, paceUnit] = speedOf(v.speed, kind); set(f.speed, pace); set(f.speedUnit, paceUnit);
    set(f.alt, altitude(v.altitude).join(' ').trim()); set(f.ground, altitude(v.groundHeight).join(' ').trim());
    set(f.climb, unit(v.climb, ' m/s')); set(f.heading, unit(v.heading, '°')); set(f.g, num(v.g, 1)); set(f.gPeak, num(v.gPeak, 1));
    speedChart.draw(now); gChart.draw(now);

    const faces = shieldFaces(v.shields); const one = v.shields?.faces?.length === 1;
    show(f.shields, faces.some((x) => x != null));
    const [paths, labels] = [f.plan.querySelectorAll('.face'), f.plan.querySelectorAll('b')];
    faces.forEach((x, k) => {
      paths[k].style.stroke = x == null ? 'transparent' : x < 0.02 ? 'var(--ui-line)' : COLOUR[judge('shields', x)[0]] ?? 'var(--ui-shields)';
      set(labels[k], x == null || (one && k) ? '' : `${pct(x)}%`);
    });
    const named = faces.map((x, k) => (x == null ? '' : `${['front', 'back', 'left', 'right'][k]} ${pct(x)}%`)).filter(Boolean);
    const words = one ? `One shield around the ship, ${pct(faces[0])}%` : `Shields: ${named.join(', ')}`;
    if (f.plan.getAttribute('aria-label') !== words) f.plan.setAttribute('aria-label', words);

    const q = v.jump;
    show(f.jump, q);
    if (q) {
      set(f.jumpState, q.state ? word(q.state) : ''); set(f.jumpTo, q.destination ?? 'No destination');
      set(f.eta, clock(q.eta)); set(f.left, distance(q.distance)); set(f.spool, unit(q.spool == null ? null : q.spool * 100, '%')); set(f.calibration, unit(q.calibration == null ? null : q.calibration * 100, '%'));
    }
    show(f.warnings, v.lamps);
    if (v.lamps) list(f.lamps, JSON.stringify(v.lamps), () => LAMPS.map(([key, , name]) => {
      const s = v.lamps[key] ?? ''; const mark = s.startsWith('major') ? 'bad' : s.startsWith('minor') ? 'warn' : '';
      const li = el('li', mark); li.append(el('span', '', name), mark ? el('span', `ui-state ${mark}`, mark === 'bad' ? 'Danger' : 'Warning') : el('b', '', { nominal: 'Clear', off: 'Off' }[s] ?? DASH));
      return li;
    }));
    const offered = new Set(state.actions.map((a) => a.action_name));
    for (const put of systems) put(v, offered);
    set(f.systemsNote, offered.size ? 'Press one with a border to switch it' : 'Shown only, because the game offers no buttons');
  }

  function drawYou({ me, vitals: b, outside: o, vehicle }) {
    set(f.name, me.name ?? '');
    const body = vehicle ? bodyLevels(b) : []; // on foot these are in the strip at the top
    list(f.body, JSON.stringify(body.map(([, v]) => pct(v))), () => body.map(([name, v, limit]) => {
      const row = el('div'); const [mark, text] = judge(limit, v); const dd = el('dd', '', `${pct(v)}%`);
      if (text) dd.prepend(el('span', `ui-state ${mark}`, text));
      row.append(el('dt', '', name), dd); return row;
    }));
    set(f.heart, unit(b?.heartRate, ' bpm')); set(f.bodyTemp, unit(b?.bodyTemperature, ' °C', 1)); set(f.outside, unit(o?.temperature, ' °C'));
    set(f.air, o?.breathable == null ? DASH : o.breathable ? 'Breathable' : 'Not breathable'); set(f.radiation, num(o?.radiation, 2)); set(f.drink, DRINK[b?.intoxication] ?? DASH);
  }

  function drawRest(r, session) {
    const w = r.weapons;
    show(f.arms, w);
    if (w) {
      set(f.group, w.groupName ?? '');
      list(f.guns, JSON.stringify(w.guns), () => w.guns.map((g) => { const li = el('li'); li.append(el('span', '', g.name), el('span', `ui-state ${g.ready ? 'good' : ''}`, !g.powered ? 'No power' : g.ready ? 'Ready' : 'Not ready')); return li; }));
      set(f.decoys, num(w.decoys)); set(f.noise, num(w.noise));
    }
    const c = r.contract;
    show(f.contract, c);
    if (c) {
      set(f.giver, c.giver ?? ''); set(f.job, c.title ?? 'Contract without a name'); set(f.goal, c.objective ?? '');
      set(f.done, c.total ? `${c.done} of ${c.total}` : DASH); set(f.ends, c.endsAt == null ? 'No limit' : clock((c.endsAt - (r.time ?? Date.now())) / 1000));
    }
    const m = moneyOf(session, r.me.balance);
    set(f.net, signed(m.net)); set(f.rate, signed(m.perHour)); set(f.balance, num(m.balance)); set(f.played, clock(m.playedMs == null ? null : m.playedMs / 1000));
    const recent = session?.events?.slice(-6).reverse() ?? [];
    list(f.events, JSON.stringify(recent), () => recent.map((e) => { const li = el('li'); li.append(el('time', '', hhmm.format(e.t)), el('span', '', e.text)); return li; }));

    const d = r.debug;
    show(f.game, d);
    if (d) {
      set(f.fps, num(d.fps)); set(f.serverFps, num(d.serverFps)); set(f.gpu, unit(d.gpuMs, ' ms', 1)); set(f.ping, unit(d.ping, ' ms')); set(f.loss, unit(d.loss, '%', 1));
      const gb = (mb) => num(mb == null ? null : mb / 1024, 1); set(f.vram, d.vramUsed == null ? DASH : `${gb(d.vramUsed)} of ${gb(d.vramBudget)} GB`);
      set(f.shard, d.shard ? `Shard ${d.shard}` : '');
    }
  }

  return {
    /** Every reading, also while another page is open, so that the last minute is there on return. */
    heard({ vehicle: v }) {
      // Quantum speeds would flatten normal flight on the same scale, so each gets a line of its own.
      const inJump = v?.jump?.state === 'traveling';
      if (inJump !== jumping) { jumping = inJump; speedChart.clear(); }
      if (!v) { speedChart.clear(); gChart.clear(); } else { const now = Date.now(); speedChart.push(now, v.speed); gChart.push(now, v.g); }
    },
    draw(state) {
      const now = Date.now(); const r = state.reading;
      const empty = emptyOf(state);
      show(f.empty, empty); show(f.live, !empty);
      if (empty) {
        set(f.emptyTitle, empty.title); set(f.emptyText, empty.text); show(f.emptyGo, empty.setup);
        speedChart.clear(); gChart.clear();
        return;
      }
      const v = r.vehicle;
      const look = themeOf(r, state.setup?.uiLook); set(f.maker, look.name); show(f.maker, look.name); set(f.title, titleOf(r)); set(f.place, r.me.places.map((p) => p.name).join(' / ') || 'Location not sent');
      const facts = factsOf(r);
      list(f.facts, JSON.stringify(facts), () => facts.map(([mark, text]) => el('li', mark ? `ui-chip ui-state ${mark}` : 'ui-chip', text)));
      const gap = gapOf(r); set(f.gap, gap); show(f.gap, gap);
      drawLevels(levelsOf(r));
      f.columns.classList.toggle('no-ship', !v);
      show(f.colShip, v); show(f.shields, false); show(f.systems, v);
      if (v) drawShip(v, state, now);
      show(f.colArms, v || r.weapons);
      drawYou(r); drawRest(r, state.session);
    },
  };
}

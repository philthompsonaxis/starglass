// Watches the readings of one session for what the first logbook left out: the shard, quantum travel, landings, warnings,
// the law, and the numbers behind them (logbook-stats.js). It only tells what the game sent. A value that flickers counts
// once it has lasted, and then with the moment it began. A field the game leaves out says nothing.
import { distance } from '../public/format.js';

const GAP_MS = 5000; // the same as in logbook.js: after this long without a reading, nothing is known about the time between
const JUMP_OVER_MS = 1000;
const AFTER_JUMP_MS = 3000; // a ship still slows down after a jump, and that is not its speed in flight
const STEP = 0.005; // a fuel level moves in the last digits by itself
const JOLT = 0.2; // a tank does not lose this much between two readings; then it is another reading of it, not use
const DRUGS = ['Sober again', 'Mildly intoxicated', 'Intoxicated', 'Overdosed'];
const SEATS = { gunner: ['Took a gunner seat', 'Left the gunner seat'], crew: ['Took a crew seat', 'Left the crew seat'], eva: ['Floating in zero-G', 'No longer floating in zero-G'] };

/** A value that counts once it has lasted. see(v, at) gives { was, since } when it has changed, else null. null as value says nothing. */
export function steady(ms, value = null) {
  let next = null; let since = null;
  return {
    get value() { return value; },
    see(v, at) {
      if (v == null || v === value) { if (v != null) next = null; return null; }
      if (v !== next || at.t < since.t) { next = v; since = at; }
      if (at.t - since.t < ms) return null;
      const was = value; value = v; next = null;
      return { was, since };
    },
  };
}
/** Says when a level falls below 75, 50 or 25 percent, once each until it has clearly risen again. The first level is not a fall. */
function falls(limits) {
  let known = null; const below = (v) => limits.filter((x) => v < x).length;
  return (v) => {
    if (v == null) return null;
    const now = below(v); const was = known;
    if (known === null || now > known) known = now; else known = Math.min(known, Math.max(now, below(v - 0.05)));
    return was !== null && now > was ? Math.round(limits[now - 1] * 100) : null;
  };
}
/** A warning that comes and goes is one warning until it has been quiet for a while. */
function warning(quiet) {
  let on = -Infinity;
  return (lamp, t) => { if (lamp == null || lamp === 'nominal' || lamp === 'off') return false; const first = !(t - on <= quiet && t >= on); on = t; return first; };
}
/** How much of a tank was used. Filling up does not count against it. */
function use() {
  let level = null;
  return (v) => {
    if (v == null) return 0;
    const was = level;
    if (was === null || Math.abs(was - v) >= STEP) level = v; else return 0;
    return was !== null && v < was && was - v <= JOLT ? was - v : 0;
  };
}

const plain = (w) => w.replaceAll('_', ' ');
const lasted = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };
/** One quantum travel in words. Without figures when its end was not seen. */
function jumpText(j, whole) {
  const way = `Quantum travel${j.from ? ` from ${j.from}` : ''}${j.to ? ` to ${j.to}` : ''}`;
  if (!whole) return way;
  const far = j.first != null && j.left != null ? j.first - j.left : 0;
  const early = far > 0 && j.left > j.first * 0.05 ? `. It ended ${distance(j.left)} before the destination` : '';
  return `${way}: ${far > 0 ? `${distance(far)} in ` : ''}${lasted(j.seen.t - j.at.t)}${early}`;
}

export class Watch {
  #log; #stats; #ship; #arms; #jump = null; #jumpedAt = -Infinity; #last = null;
  #missile = warning(10000); #hit = warning(30000); #health = falls([0.5, 0.25]);
  #crime = steady(3000); #zone = steady(3000); #seat = steady(2000); #mode = steady(3000); #drugs = steady(3000); #job = steady(1000); #task = steady(2000);
  #shard; #law; #rules; #title = null;

  /** s: the session, which may go on from before. log(at, text, what, name, more) adds to its timeline. */
  constructor(s, stats, log) {
    const before = (what) => { const e = s.events.findLast((x) => x.what === what); return e ? e.name ?? '' : null; };
    this.#stats = stats; this.#log = log;
    this.#shard = steady(2000, before('shard')); this.#law = steady(3000, before('law')); this.#rules = steady(2000, before('rules'));
  }

  /** at: { t, u }, the time here and the universe clock. ms: play time since the last reading, 0 after a gap. */
  see(r, at, ms) {
    const { me, vehicle: v, craft, debug: d } = r; const changed = (what, value, tell) => { const c = what.see(value, at); if (c) tell(c.since, value, c.was); };
    if (this.#last && at.t - this.#last.t > GAP_MS) { this.#ship = this.#arms = null; this.#endJump(false); }
    this.#last = at;

    changed(this.#shard, d?.shard ?? d?.shardId, (t, name) => this.#log(t, `On shard ${name}`, 'shard', name));
    changed(this.#rules, r.gameMode, (t, name) => this.#log(t, `Game mode: ${name}`, 'rules', name));
    // Without a jurisdiction there is no name, and the same goes for a missing location. The armistice tells the two apart.
    const known = me.armistice != null; const law = known ? me.law ?? '' : null;
    changed(this.#law, law, (t, name, was) => { if (name) this.#log(t, `${was === null ? 'In' : 'Entered'} the jurisdiction of ${name}`, 'law', name); else if (was) this.#log(t, `Left the jurisdiction of ${was}`, 'law'); });
    changed(this.#zone, me.armistice, (t, inside, was) => { if (inside || was) this.#log(t, inside ? `${was === null ? 'In' : 'Entered'} an armistice zone` : 'Left the armistice zone', 'zone'); });
    changed(this.#crime, me.crime, (t, n, was) => {
      if (was === null && !n) return;
      const where = me.law ? ` in ${me.law}` : ''; this.#log(t, n ? `CrimeStat ${was === null ? 'is' : n > was ? 'rose to' : 'fell to'} ${n}${where}` : `No CrimeStat${where || ' here'}`, 'crime');
    });
    const way = me.on === 'seat' ? me.role ?? 'seat' : me.on;
    changed(this.#seat, way, (t, now, was) => { if (!was) return; if (SEATS[now]) this.#log(t, SEATS[now][0], 'seat'); else if (SEATS[was]) this.#log(t, SEATS[was][1], 'seat'); });
    changed(this.#mode, me.mode === 'inactive' ? null : me.mode, (t, mode, was) => { if (was) this.#log(t, `Switched to ${plain(mode)} mode`, 'work'); });
    this.#contract(r.contract, changed);
    changed(this.#drugs, r.vitals?.intoxication, (t, n, was) => { if ((was !== null || n) && DRUGS[n]) this.#log(t, DRUGS[n], 'body'); });
    const weak = this.#health(r.vitals?.health || null); if (weak) this.#log(at, `Your health fell below ${weak}%`, 'body');

    this.#vehicle(v, craft, at, changed, me);
    this.#weapons(r.weapons, craft, changed);
    this.#count(r, at, ms, way);
  }

  #contract(c, changed) {
    const { title, giver } = c ?? {}; if (!title) { this.#job = steady(1000); this.#task = steady(2000); return; }
    const key = c.id ?? title; if (this.#title !== key) { this.#title = key; this.#job = steady(1000); this.#task = steady(2000); }
    const { done, total } = c;
    if (total > 0) changed(this.#job, done * 1000 + total, (t, _, was) => { if (was !== null) this.#log(t, `${done >= total ? `All ${total}` : `${done} of ${total}`} objectives done: ${title}`, 'progress', title, { giver, done, total }); });
    changed(this.#task, c.objective, (t, text) => this.#log(t, `Objective: ${text}`, 'task'));
  }

  #vehicle(v, craft, at, changed, me) {
    const key = craft && `${craft.className} ${craft.name}`;
    if (!v) { this.#ship = null; if (this.#jump && at.t - this.#jump.seen.t > GAP_MS) this.#endJump(false); return; } // what happens to a ship nobody controls is not sent
    if (this.#ship?.key !== key) { this.#ship = { key, landed: steady(3000), shields: steady(1000), hull: falls([0.75, 0.5, 0.25]), hydrogen: use(), quantum: use() }; if (this.#jump && this.#jump.key !== key) this.#endJump(false); }
    const ship = this.#ship;
    if (craft?.kind === 'ship') changed(ship.landed, v.landed, (t, down, was) => { if (was !== null) this.#log(t, down ? 'Landed' : 'Took off', down ? 'landed' : 'takeoff'); });
    const low = ship.hull(v.hull); if (low) this.#log(at, `Hull fell below ${low}%`, 'hull');
    // Shields that are switched off are not down. After switching on they start from nothing, which is not a loss either.
    const on = v.power?.plant !== false && v.power?.shields === true; const level = on ? v.shields?.level : null;
    if (v.power && !on) Object.assign(ship, { shields: steady(1000), charged: false });
    if (level >= 0.25) ship.charged = true;
    changed(ship.shields, level == null ? null : level <= 0.01 ? 'down' : level >= 0.25 ? 'up' : null, (t, now, was) => { if (now === 'down' && was) this.#log(t, 'Shields down', 'shields'); });
    if (level != null && ship.charged) this.#low('shields', level);
    if (this.#missile(v.lamps?.misl, at.t)) this.#log(at, 'Missile warning', 'missile');
    if (this.#hit(v.lamps?.hit, at.t)) this.#log(at, 'The ship is being hit', 'hit');
    this.#stats.put('sum', 'hydrogen', ship.hydrogen(v.hydrogen)); this.#stats.put('sum', 'quantumFuel', ship.quantum(v.quantumFuel));

    const j = v.jump;
    if (j?.state === 'traveling') {
      this.#jump ??= { key, at, from: me.place, first: j.distance };
      const now = this.#jump; now.seen = at; now.to ??= j.destination; now.first ??= j.distance; now.left = j.distance ?? now.left;
    } else if (this.#jump && j?.state && at.t - this.#jump.seen.t >= JUMP_OVER_MS) this.#endJump(at.t - this.#jump.seen.t < GAP_MS);
  }

  /** whole: its end was seen. */
  #endJump(whole) {
    const j = this.#jump; if (!j) return;
    this.#jump = null; this.#jumpedAt = j.seen.t;
    this.#log(j.at, jumpText(j, whole), 'jump', j.to);
    if (j.first != null && j.left != null) this.#stats.put('sum', 'jumpMetres', Math.max(0, j.first - j.left));
  }

  #weapons(w, craft, changed) {
    if (!w) return;
    const key = craft && `${craft.className} ${craft.name}`;
    if (!this.#arms || this.#arms.key !== key) this.#arms = { key, decoys: steady(1000), noise: steady(1000) };
    for (const k of ['decoys', 'noise']) changed(this.#arms[k], w[k], (_, now, was) => { if (was > now) this.#stats.put('sum', k, was - now); });
  }

  /** A gauge that has only ever read 0 has not been filled in yet. */
  #low(name, v) { if (v != null && (v > 0 || this.#stats.has('min', name))) this.#stats.put('min', name, v); }

  #count(r, at, ms, way) {
    const { me, vehicle: v, vitals, outside, debug: d } = r; const s = this.#stats;
    const time = (name, on) => { if (on) s.put('sum', name, ms); }; const high = (name, x) => { if (x != null) s.put('max', name, x); };
    if (way) time(`as-${way}`, true);
    time('armistice', me.armistice);
    if (me.crime) high('crime', me.crime);
    if (v) {
      const jumping = v.jump?.state === 'traveling';
      time('landed', v.landed); time('flying', v.landed === false && r.craft?.kind === 'ship'); time('jumping', jumping); time('boost', v.boost?.engaged);
      if (v.master?.mode) time(`master-${v.master.mode}`, true);
      if (jumping) high('jumpSpeed', v.speed); else if (!this.#jump && at.t - this.#jumpedAt > AFTER_JUMP_MS) high('speed', v.speed);
      high('g', v.g); high('altitude', v.altitude); this.#low('hull', v.hull);
    }
    if (vitals) { for (const k of ['health', 'oxygen', 'hunger', 'thirst']) this.#low(k, vitals[k]); if (vitals.heartRate > 0) high('heartRate', vitals.heartRate); if (vitals.intoxication) high('drugs', vitals.intoxication); }
    if (outside) { if (outside.temperature != null) { high('temperature', outside.temperature); s.put('min', 'temperature', outside.temperature); } if (outside.radiation) high('radiation', outside.radiation); }
    if (d) {
      for (const k of ['fps', 'serverFps', 'ping', 'loss', 'gpuMs']) if (d[k] != null) s.put('avg', k, [ms, d[k] * ms]);
      for (const k of ['fps', 'serverFps']) this.#low(k, d[k]);
      high('ping', d.ping); high('vram', d.vramUsed);
    }
    for (const [k, x] of [['universe', at.u], ['server', r.time]]) if (x) { s.put('first', k, x); s.put('last', k, x); }
  }

  /** The session ends: a jump that is still going on is told as far as it is known. */
  finish() { this.#endJump(false); }
}

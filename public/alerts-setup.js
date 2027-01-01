// The "Alerts and voice" page: a few choices for everyone first, and below them every alert on its own.
// The checks here only give a fast answer; the server decides (src/alerts.js and src/uploads.js).
import { el, post, request, set, show } from './shared.js';
import { ALERTS, AMOUNTS, FILLS, GROUPS, REPEATS, TEXT_MAX, cleanSettings, isHeard, isOn, textOf, unknownFills } from './alerts.js';
import { MOVABLE, LIMITS, usualLimit } from './limits.js';
import { CLIP_MAX, tooBig } from './art.js';
import { listen } from './voice.js';
import { send } from './uploads.js';

const AMOUNT_WORDS = { essential: ['Essential', 'Only what can cost you your ship or your life.'], normal: ['Normal', 'Also fuel, travel, contracts and what you may forget.'], everything: ['Everything', 'Also hits, landings, zones and other small events.'] };
const EFFECT = [['off', 'Off'], ['light', 'Light'], ['strong', 'Strong']];
const SPEED = [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']];
const SOUND = [['say', 'Voice'], ['clip', 'My recording'], ['off', 'Silent']];
const SHOW = [['all', 'All screens'], ['some', 'Some screens'], ['none', 'No screens']];
const TOAST_MS = 10_000;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const button = (text, onclick, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = onclick; return b; };
const withUnit = (v, unit) => (unit === '%' ? `${v}%` : `${v} ${unit}`);

/** When an alert starts, with its limit in words: "Shields drop below 25%". */
export function whenText(a, mine) {
  const m = MOVABLE[a.id]; if (!m) return a.when;
  const v = mine?.limit ?? usualLimit(a.id);
  return a.id === 'decoys' ? `You have ${v} decoys left or fewer` : `${a.when} ${withUnit(v, m.unit)}`;
}
/** What an alert does now, in a few words. has: there is a recording for it. */
export function doesText(settings, a, has) {
  if (!isOn(settings, a)) return 'Off';
  const { show: where = 'all' } = settings.each[a.id] ?? {}; const heard = isHeard(settings, a) && (settings.each[a.id]?.sound === 'say' || !has ? 'voice' : 'recording');
  const seen = a.only || where === 'none' ? '' : where === 'all' ? 'On screen' : `On screen ${where.join(', ')}`;
  return seen && heard ? `${seen} and ${heard}` : seen ? `${seen} only` : heard ? `${heard[0].toUpperCase()}${heard.slice(1)} only` : 'Nowhere';
}

/** A few buttons of which one is picked. */
function picker(label, choices, picked) {
  const box = el('div', 'ui-pick'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', label);
  box.append(...choices.map(([id, text]) => { const b = button(text, () => picked(id)); b.dataset.id = id; return b; }));
  return { box, mark: (id) => { for (const b of box.children) b.setAttribute('aria-pressed', b.dataset.id === String(id)); }, allow: (id, on) => { [...box.children].find((b) => b.dataset.id === id).disabled = !on; } };
}
let ids = 0;
/** One setting: its name, a line below it, and the control. field: the input in it, when the control is more than that. */
function setting(tag, name, control, sub = '', field = control) {
  const row = el(tag, 'al-set'); const text = el('div', 'ui-grow'); const id = `al-${++ids}`; const input = field.matches('input,select') ? field : null;
  const label = el(input ? 'label' : 'b', 'al-name', name); const note = el('span', 'ui-sub', sub); note.id = `${id}-note`;
  if (input) { input.id = id; label.htmlFor = id; input.setAttribute('aria-describedby', note.id); }
  text.append(label, note); row.append(text, control);
  return { row, tell: (words, bad = false) => { set(note, words); note.classList.toggle('al-bad', bad); } };
}
const select = (options) => { const s = el('select', 'ui-field'); s.append(...options.map(([v, t]) => new Option(t, v))); return s; };
const checkbox = () => { const c = el('input'); c.type = 'checkbox'; return c; };
/** Leaves a field alone while the player is typing in it. */
const put = (field, value) => { if (document.activeElement !== field && field.value !== String(value)) field.value = value; };

/** Fails when this browser cannot play the file. */
async function seconds(file) {
  const audio = new AudioContext();
  try { return (await audio.decodeAudioData(await file.arrayBuffer())).duration; } finally { audio.close(); }
}

export function mountAlerts(host) {
  let s = cleanSettings(); let voices = []; let voice = null; let problem = ''; let speaker = null; let recordings = new Map(); // alert id -> upload
  let open = null; let busy = false;

  // ---- the parts that stay
  const head = el('div', 'ui-head'); const sample = button('Hear a sample', () => hear('shields'), 'ui-main');
  head.append(el('h1', '', 'Alerts and voice'), sample, el('p', '', 'Star Glass can warn you on the screens and out loud. It never presses anything in the game.'));
  const wrong = el('p', 'app-note bad'); wrong.setAttribute('role', 'alert'); wrong.hidden = true;
  const toast = el('div'); toast.setAttribute('role', 'status');
  const fail = (text) => { set(wrong, text); show(wrong, text); if (text) wrong.scrollIntoView({ block: 'nearest' }); };
  let gone = 0;
  function tell(text, undo) {
    const box = el('div', 'ui-toast'); box.append(el('span', '', text));
    const later = () => { clearTimeout(gone); gone = setTimeout(() => (box.matches(':hover') || box.contains(document.activeElement) ? later() : box.remove()), TOAST_MS); };
    if (undo) box.append(button('Undo', async (e) => { e.currentTarget.disabled = true; try { await undo(); } catch (err) { fail(`That could not be undone: ${err.message}`); } box.remove(); }));
    toast.replaceChildren(box); later();
  }
  async function change(what) {
    try { s = (await post('/api/alerts', what)).settings; fail(''); } catch (err) { fail(err.message); }
    draw();
  }
  const changeOne = (id, what) => change({ each: { [id]: { ...s.each[id], ...what } } });
  async function hear(id, text) {
    fail('');
    try {
      const a = ALERTS.find((x) => x.id === id); const line = await post('/api/alerts/preview', { id, text: text ?? textOf(s, a) });
      if (!await listen({ address: line.url, text: line.text })) fail('No voice could be used on this PC, so alerts without a recording stay silent. You can still add recordings.');
    } catch (err) { fail(err.message); }
  }

  // ---- for everyone
  const on = checkbox(); on.onchange = () => change({ on: on.checked });
  const amount = picker('How much', AMOUNTS.map((id) => [id, AMOUNT_WORDS[id][0]]), (id) => change({ amount: id }));
  const volume = el('input'); Object.assign(volume, { type: 'range', min: 0, max: 100, step: 5 }); const loud = el('output', 'al-loud'); const volumeBox = el('span', 'al-volume'); volumeBox.append(volume, loud); volume.oninput = () => set(loud, `${volume.value}%`); volume.onchange = () => change({ volume: Number(volume.value) });
  const voicePick = select([]); voicePick.onchange = () => change({ voice: { name: voicePick.value || null } });
  const effect = picker('Robot sound', EFFECT, (id) => change({ voice: { effect: id } })); const speed = picker('Speed', SPEED, (id) => change({ voice: { speed: id } }));
  const leave = checkbox(); leave.onchange = () => change({ leaveOut: leave.checked });
  const where = select([['pc', 'The gaming PC'], ...Array.from({ length: 9 }, (_, i) => [i + 1, `Screen ${i + 1}`])]); where.onchange = () => change({ speaker: where.value === 'pc' ? 'pc' : Number(where.value) });
  const shared = ALERTS.filter((a) => a.ship).map((a) => a.label.toLowerCase()).join(' and ');
  const rows = {
    on: setting('li', 'Speak alerts', on, 'The screens show them either way.'),
    amount: setting('li', 'How much', amount.box),
    volume: setting('li', 'Volume', volumeBox, '', volume),
    voice: setting('li', 'Voice', voicePick), effect: setting('li', 'Robot sound', effect.box, 'Light is the easiest to understand of the two.'), speed: setting('li', 'Speed', speed.box),
    leave: setting('li', 'Leave out what my ship already says', leave, `Star Glass then does not say: ${shared}. Not every ship says these itself. They stay on the screens.`),
    where: setting('li', 'Speak on', where),
  };
  /** A small heading with one panel below it. */
  const part = (name, ...inside) => { const box = el('section', 'al-part'); const h = el('h2', '', name); h.id = `al-${++ids}`; box.setAttribute('aria-labelledby', h.id); const panel = el('div', 'ui-panel'); panel.append(...inside); box.append(h, panel); return box; };
  const together = (...some) => { const ul = el('ul', 'ui-rows'); ul.append(...some.map((r) => r.row)); return ul; };
  const basics = [part('Speaking', together(rows.on, rows.where, rows.volume)), part('Which alerts', together(rows.amount, rows.leave)), part('Voice', together(rows.voice, rows.effect, rows.speed))];

  // ---- every alert
  const search = el('input'); search.type = 'search'; search.placeholder = 'Search alerts'; search.setAttribute('aria-label', 'Search alerts'); search.oninput = () => draw();
  const group = select([['', 'All groups'], ...GROUPS.map((g) => [g, g])]); group.setAttribute('aria-label', 'Group'); group.onchange = () => draw();
  let only = 'all'; const which = picker('Which alerts', [['all', 'All'], ['on', 'On'], ['mine', 'Changed by me']], (id) => { only = id; draw(); });
  const tools = el('div', 'ui-tools al-tools'); tools.append(search, group, which.box);
  let all = false; // the long list is only for those who want it
  const more = button('Set each alert', () => { all = !all; draw(); }); const each = setting('div', 'Set them one by one', more);
  const list = el('ul', 'ui-rows al-list'); const none = el('div', 'ui-empty'); none.append(el('b', '', 'No alerts match'), button('Clear the filters', () => { search.value = ''; group.value = ''; only = 'all'; draw(); search.focus(); }));
  const file = el('input'); file.type = 'file'; file.accept = 'application/json,.json'; file.hidden = true; file.onchange = () => { if (file.files[0]) bring(file.files[0]); file.value = ''; };
  const reset = button('Reset every alert', async () => { const { each } = s; await change({ reset: true }); if (!Object.keys(s.each).length) tell('Every alert is back to its usual settings. Your recordings are kept.', () => change({ each })); });
  const out = el('a', 'ui-button', 'Export'); out.href = '/api/alerts/export';
  const files = el('div', 'al-tries'); files.append(out, button('Import', () => file.click()), file);
  const undoAll = setting('div', 'Changed by you', reset); undoAll.row.classList.add('al-foot');
  const every = part('Each alert', each.row, tools, list, none, undoAll.row); const moving = part('Settings file', setting('div', 'Keep or move these settings', files, 'Recordings are not in the file. A backup has both.').row);

  async function bring(f) {
    const before = s;
    try { s = (await send('/api/alerts/import', {}, f)).settings; fail(''); draw(); tell('The settings are in use. Recordings are not in the file.', () => change({ ...before, reset: true, each: before.each })); } catch (err) { fail(err.message); }
  }

  const items = ALERTS.map((a) => {
    const node = el('li'); node.dataset.id = a.id; const text = el('div', 'ui-grow'); const when = el('span', 'ui-sub'); const does = el('span', 'al-does'); const mine = el('span', 'ui-chip', 'Changed');
    text.append(el('b', '', a.label), when);
    const play = button('Play', () => { const r = recordings.get(a.id); if (r && s.each[a.id]?.sound !== 'say') playOwn(r); else hear(a.id); }); play.setAttribute('aria-label', `Play: ${a.label}`);
    const edit = button('Change', () => { open = open === a.id ? null : a.id; draw(); if (open) form.node.scrollIntoView({ block: 'nearest' }); }); edit.setAttribute('aria-label', `Change: ${a.label}`);
    let form = null; node.append(text, mine, does, play, edit);
    return {
      a, node,
      draw() {
        const one = s.each[a.id];
        set(when, whenText(a, one)); set(does, doesText(s, a, recordings.has(a.id))); does.classList.toggle('al-off', !isOn(s, a)); show(mine, one);
        edit.setAttribute('aria-expanded', open === a.id);
        if (open === a.id) { if (!form) { form = editor(a); node.append(form.node); } form.draw(); } else { form?.node.remove(); form = null; }
      },
    };
  });

  /** Everything about one alert. It is built when its row is opened. */
  function editor(a) {
    const box = el('div', 'al-edit'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', a.label); const draws = []; const add = (part, fn) => { box.append(part.row ?? part); draws.push(fn); };
    const mine = () => s.each[a.id] ?? {};
    if (!a.only) {
      const use = checkbox(); use.onchange = () => changeOne(a.id, { on: use.checked === (a.from <= AMOUNTS.indexOf(s.amount)) ? undefined : use.checked });
      const row = setting('div', 'Use this alert', use);
      add(row, () => { use.checked = isOn(s, a); const usual = a.from <= AMOUNTS.indexOf(s.amount); row.tell(mine().on == null ? `${usual ? 'On' : 'Off'} at the level ${AMOUNT_WORDS[s.amount][0]}.` : `Your choice. At the level ${AMOUNT_WORDS[s.amount][0]} it is ${usual ? 'on' : 'off'}.`); });
      const m = MOVABLE[a.id];
      if (m) {
        const n = el('input', 'ui-field al-number'); Object.assign(n, { type: 'number', min: m.min, max: m.max, step: m.step }); n.onchange = () => { const v = n.valueAsNumber; n.blur(); changeOne(a.id, { limit: Number.isFinite(v) ? v : undefined }); };
        const wrap = el('span', 'al-with'); wrap.append(n, el('span', '', m.unit)); n.setAttribute('aria-label', `Limit for ${a.label}, ${m.unit}`);
        const gauge = Object.hasOwn(LIMITS, a.id === 'quantum' ? 'quantumFuel' : a.id) || ['decoys', 'high-g', 'temperature-low', 'temperature-high'].includes(a.id);
        const row2 = setting('div', 'Limit', wrap); add(row2, () => { put(n, mine().limit ?? usualLimit(a.id)); row2.tell(`Usually ${withUnit(usualLimit(a.id), m.unit)}, from ${m.min} to ${m.max}.${gauge ? ' The screens turn red at the same point.' : ''}`); });
      }
      let some = false; const numbers = el('div', 'al-numbers'); numbers.setAttribute('role', 'group'); numbers.setAttribute('aria-label', 'Screens that show it');
      const pick = picker('Show on', SHOW, (id) => { some = id === 'some'; if (some) draw(); else changeOne(a.id, { show: id === 'none' ? 'none' : undefined }); });
      const chosen = () => (Array.isArray(mine().show) ? mine().show : []);
      numbers.append(...Array.from({ length: 9 }, (_, i) => { const b = button(String(i + 1), () => { some = true; const now = chosen(); const next = now.includes(i + 1) ? now.filter((n) => n !== i + 1) : [...now, i + 1]; changeOne(a.id, { show: next.length ? next : undefined }); }); b.setAttribute('aria-label', `Screen ${i + 1}`); return b; }));
      const wrap = el('div', 'al-stack'); wrap.append(pick.box, numbers); const row3 = setting('div', 'Show on', wrap);
      add(row3, () => { const list = chosen(); const kind = list.length || (some && mine().show !== 'none') ? 'some' : mine().show ?? 'all'; pick.mark(kind); show(numbers, kind === 'some'); [...numbers.children].forEach((b, i) => b.setAttribute('aria-pressed', list.includes(i + 1))); row3.tell(kind === 'some' && !list.length ? 'Pick one or more. Until then all screens show it.' : 'The numbers are those on the page Touch screens.'); });
    }
    const sound = picker('Sound', SOUND, (id) => changeOne(a.id, { sound: id === 'off' ? 'off' : id === (recordings.has(a.id) ? 'clip' : 'say') && !(s.leaveOut && a.ship) ? undefined : id }));
    const soundRow = setting('div', 'Sound', sound.box);
    add(soundRow, () => {
      const has = recordings.has(a.id); sound.allow('clip', has); sound.mark(!isHeard(s, a) ? 'off' : has && mine().sound !== 'say' ? 'clip' : 'say');
      soundRow.tell([a.ship && 'Your ship may say this too.', a.ship && s.leaveOut && !mine().sound && 'It is left out here, as you chose above. Pick Voice to hear it anyway.', !has && 'Add a recording below to use your own sound.'].filter(Boolean).join(' '));
    });
    const words = el('input', 'ui-field al-words'); words.maxLength = TEXT_MAX; words.type = 'text'; const spoken = setting('div', 'Spoken text', words); spoken.row.classList.add('wide');
    const check = () => {
      const odd = unknownFills(a.id, words.value); const names = Object.keys(FILLS).filter((n) => n !== 'value' || a.unit);
      spoken.tell(odd.length ? `{${odd[0]}} is not known here and will be left out.` : `The screens keep saying "${a.label}". You can use ${names.map((n) => `{${n}} for ${FILLS[n]}`).join(', ')}.`, odd.length > 0);
    };
    words.oninput = check; words.onchange = () => changeOne(a.id, { text: words.value });
    add(spoken, () => { put(words, textOf(s, a)); check(); });
    const tries = el('div', 'al-tries'); tries.append(button('Listen', () => hear(a.id, words.value)), button('Usual text', () => { words.value = a.say; changeOne(a.id, { text: undefined }); }, 'ui-quiet')); spoken.row.append(tries);

    const upload = el('input', 'al-file'); upload.type = 'file'; upload.accept = 'audio/*,.mp3,.wav,.ogg,.m4a'; upload.hidden = true; upload.onchange = () => { if (upload.files[0]) add1(upload.files[0]); upload.value = ''; };
    const choose = button('Upload', () => upload.click()); const playIt = button('Play', () => playOwn(recordings.get(a.id))); const drop = button('Remove', () => remove(a), 'ui-quiet'); const acts = el('div', 'al-tries'); acts.append(choose, playIt, drop, upload);
    const record = setting('div', 'Recording', acts); const add1 = (f) => keep(a, f, record);
    box.ondragover = (e) => e.preventDefault(); box.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer.files[0]) add1(e.dataTransfer.files[0]); };
    add(record, () => { const has = recordings.get(a.id); set(choose, has ? 'Replace' : 'Upload'); show(playIt, has); show(drop, has); record.tell(has ? 'Yours. It is played instead of the voice.' : `MP3, WAV, OGG or M4A of a few seconds, up to ${CLIP_MAX / 1024 / 1024} MB. Your own recording, not sounds from the game.`); });
    if (!a.only && !a.event) {
      const again = select(REPEATS.map((n) => [n, n ? `Every ${n} seconds` : 'Once'])); again.onchange = () => changeOne(a.id, { repeat: Number(again.value) || undefined });
      add(setting('div', 'Say it', again, 'Again for as long as it lasts.'), () => put(again, mine().repeat ?? 0));
    }
    const back = button('Back to the usual settings', async () => { const was = s.each[a.id]; words.blur(); await change({ each: { [a.id]: null } }); tell(`${a.label}: usual settings.`, () => change({ each: { [a.id]: was } })); }, 'ui-quiet');
    add(back, () => show(back, s.each[a.id]));
    return { node: box, draw: () => draws.forEach((fn) => fn()) };
  }

  // ---- recordings
  async function playOwn(r) { fail(''); if (!await listen({ address: `${r.url}?${r.id}` })) fail('This recording could not be played here. An MP3 is the safest choice.'); } // the id, so that a replaced one is not played from memory
  const saveClip = (id, body) => send('/api/uploads/voice', { clip: id }, body);
  const copyOf = async (r) => { if (r.size > CLIP_MAX) return null; const res = await request(r.url); return res.ok ? res.blob() : null; };
  async function keep(a, f, row) {
    if (busy) return; busy = true; row.tell('Checking the file...');
    try {
      if (f.size > CLIP_MAX) throw new Error(`${tooBig(f.size, CLIP_MAX)} Make it shorter, or save it as MP3.`);
      const length = await seconds(f).catch(() => null); if (length === null) throw new Error('This browser could not play the file. Save it as an MP3 and try again.');
      const old = recordings.get(a.id); const copy = old && await copyOf(old); const entry = await saveClip(a.id, f); await load();
      const { sound } = s.each[a.id] ?? {}; if (sound === 'say' || sound === 'off') await changeOne(a.id, { sound: 'clip' });
      tell(`${a.label}: recording saved, ${length.toFixed(1)} seconds.`, async () => { if (copy) await saveClip(a.id, copy); else await post('/api/uploads/remove', { id: entry.id }); await load(); });
    } catch (err) { row.tell(err.message, true); } finally { busy = false; }
  }
  async function remove(a) {
    const r = recordings.get(a.id); if (!r || busy) return; busy = true;
    try { const copy = await copyOf(r); await post('/api/uploads/remove', { id: r.id }); await load(); tell(`${a.label}: recording removed.`, copy && (async () => { await saveClip(a.id, copy); await load(); })); } catch (err) { fail(err.message); } finally { busy = false; }
  }
  async function load() {
    try { const res = await request('/api/uploads'); const data = await res.json(); if (res.ok) recordings = new Map(data.voice.map((r) => [r.clip, r])); } catch (err) { fail(err.message); }
    draw();
  }
  async function ask() {
    try { const res = await request('/api/alerts'); const data = await res.json(); if (!res.ok) throw new Error(data.error); ({ settings: s, voices, voice, problem, speaker } = data); asked = true; } catch (err) { fail(err.message); }
    draw();
  }
  let asked = false;

  // ---- drawing
  function whoText() {
    if (!s.on) return 'Alerts are not spoken now.';
    if (!speaker?.page) return 'No page is open that can speak.';
    const name = speaker.main ? 'The main window' : speaker.screen ? `Screen ${speaker.screen}` : 'A touch screen'; const now = speaker.here ? `${name} speaks now, even when it is behind another window.` : `${name} speaks now, on a paired device.`;
    if (s.speaker !== 'pc' && speaker.screen !== s.speaker) return `Open screen ${s.speaker} and touch it once, so that its browser allows sound. Until then: ${name.toLowerCase()} on the gaming PC.`;
    return speaker.sound ? now : `${name} would speak, but its browser is not allowed to make sound yet. Click in it once.`;
  }
  function draw() {
    on.checked = Boolean(s.on); amount.mark(s.amount); put(volume, s.volume); if (document.activeElement !== volume || volume.value === String(s.volume)) set(loud, `${s.volume}%`);
    const own = Object.keys(s.each).length;
    rows.amount.tell(`${AMOUNT_WORDS[s.amount][1]}${own ? ` ${count(own, 'alert')} you changed yourself ${own === 1 ? 'stays' : 'stay'} as you set ${own === 1 ? 'it' : 'them'}.` : ''}`);
    const auto = voice && !s.voice.name ? `Automatic: ${voice.replace(/ Desktop$/, '')}` : 'Automatic'; const options = [['', auto], ...voices.map((v) => [v.name, `${v.name.replace(/ Desktop$/, '')} (${v.lang})`])]; if (s.voice.name && !voices.some((v) => v.name === s.voice.name)) options.push([s.voice.name, `${s.voice.name}, not found`]);
    const key = JSON.stringify(options); if (voicePick.dataset.key !== key) { voicePick.dataset.key = key; voicePick.replaceChildren(...options.map(([v, t]) => new Option(t, v))); }
    voicePick.value = s.voice.name ?? ''; const silent = asked && !voices.length; voicePick.disabled = silent; for (const p of [effect, speed]) for (const b of p.box.children) b.disabled = silent && p === effect;
    rows.voice.tell(silent ? 'Windows gave no voice here, so your browser reads the alerts if it can do that without the internet.' : 'Made on this PC by Windows. Nothing goes over the internet.'); rows.voice.row.title = silent ? problem : '';
    effect.mark(s.voice.effect); speed.mark(s.voice.speed); leave.checked = s.leaveOut; put(where, s.speaker); rows.where.tell(whoText());
    which.mark(only); const find = search.value.trim().toLowerCase(); const shown = items.filter(({ a }) => (!find || `${a.label} ${a.when} ${textOf(s, a)}`.toLowerCase().includes(find)) && (!group.value || a.group === group.value) && (only === 'all' || (only === 'on' ? isOn(s, a) : s.each[a.id])));
    const nodes = []; for (const g of GROUPS) { const part = shown.filter((i) => i.a.group === g); if (part.length) nodes.push(heads.get(g), ...part.map((i) => i.node)); }
    if (nodes.length !== list.children.length || nodes.some((n, i) => n !== list.children[i])) { const at = document.activeElement; list.replaceChildren(...nodes); if (at?.isConnected && at !== document.activeElement) at.focus({ preventScroll: true }); }
    items.forEach((i) => i.draw()); show(list, all); show(tools, all); show(none, all && !shown.length); show(undoAll.row, own); undoAll.tell(`${count(own, 'alert')} ${own === 1 ? 'has' : 'have'} settings of ${own === 1 ? 'its' : 'their'} own.`); set(more, all ? 'Hide the list' : 'Set each alert'); more.setAttribute('aria-expanded', all);
    const active = ALERTS.filter((a) => !a.only); each.tell(`${active.filter((a) => isOn(s, a)).length} of ${active.length} are on. Change the limit, screens, words, sound or recording of any of them.${s.on ? '' : ' None is heard while Speak alerts is off.'}`);
  }
  const heads = new Map(GROUPS.map((g) => { const h = el('li', 'ui-day', g); h.setAttribute('role', 'presentation'); return [g, h]; }));

  host.classList.add('ui-page', 'al-page'); host.append(head, wrong, ...basics, every, moving, toast);
  host.ondragover = host.ondrop = (e) => e.preventDefault(); // a file dropped beside an open alert would open in place of the page
  draw();
  return { opened() { ask(); load(); }, settings(next) { s = next; draw(); }, speaker(next) { speaker = next; draw(); }, refresh: load };
}

// The game's own field names may appear only where a raw frame is read or made. See docs/READING.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ALLOWED = new Set(['public/reading.js', 'src/telemetry.js', 'src/mock.js']);
// Everything a frame can contain. The commands in api.proto (action_name, hold_ms) are not game data.
const proto = (name) => fs.readFileSync(path.join(ROOT, 'proto/sc/game/telemetry/v1', name), 'utf8').replace(/\/\/.*$/gm, '');
const PROTO = proto('types.proto') + /message TelemetryStreamResponse \{[^}]*\}/.exec(proto('api.proto'))[0];

/** Names that belong to the game alone: fields made of several words, and every value of a list such as GAME_STATE_LOADING. */
const fields = [...new Set([...PROTO.matchAll(/^\s*(?:optional |repeated )?[\w.]+ (\w+) = \d+;/gm)].map((m) => m[1]))];
const lists = [...new Set([...PROTO.matchAll(/^\s*([A-Z_]+)_UNSPECIFIED = 0;/gm)].map((m) => m[1]))];
// Fields of one word are often ordinary words too. These are not, or are read here under another name.
const SINGLE = ['actor', 'annunciators', 'countermeasures', 'hierarchy', 'jurisdiction', 'locomotion', 'manufacturer', 'powerplants', 'spooled', 'transformation'];

/** The lines of a file that use a raw name. */
function rawNames(text) {
  const several = new RegExp(`\\b(${fields.filter((f) => f.includes('_')).join('|')})\\b|\\b(${lists.join('|')})_|_ratio\\b|\\b[a-z]\\w*\\.game\\?*\\.|\\.vehicle\\?*\\.state\\b|\\bflight\\?*\\.(state|settings|instruments)\\b`);
  const single = new RegExp(`\\.(${SINGLE.join('|')})\\b`);
  return text.split('\n').flatMap((line, i) => { const hit = several.exec(line) ?? single.exec(line); return hit ? [`${i + 1}: ${hit[0]}`] : []; });
}

test('the list of raw names comes from the schema, and the check finds them', () => {
  assert.ok(fields.length > 100 && lists.length > 10);
  for (const f of ['hydrogen_fuel', 'class_name', 'force_feedback', 'spool_ratio', 'uec_balance', ...SINGLE]) assert.ok(fields.includes(f), f);
  for (const l of ['GAME_STATE', 'ACTOR_OPERATOR_MODE', 'VEHICLE_TYPE']) assert.ok(lists.includes(l), l);
  for (const bad of ["f.game?.state === 'x'", 'f.vehicle?.state', 'v.flight?.instruments', 'v.hydrogen_fuel', "'ANNUNCIATOR_STATE_OFF'", 'f.actor?.vitals', '`ACTOR_OPERATOR_MODE_${m}`']) assert.equal(rawNames(bad).length, 1, bad);
  assert.deepEqual(rawNames("f.vehicle?.hydrogen; k('Gimbal', 'v_weapon_gimbals_state_toggle')"), []);
});

test('only the reader, the connection and the stand-in game use raw field names', () => {
  const files = ['public', 'src'].flatMap((dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true })
    .map((f) => `${dir}/${f.replaceAll('\\', '/')}`)).filter((f) => /\.(m?js|html)$/.test(f) && !ALLOWED.has(f));
  assert.ok(files.includes('public/deck.js') && files.includes('src/server.js'));
  const found = files.flatMap((f) => rawNames(fs.readFileSync(path.join(ROOT, f), 'utf8')).map((hit) => `${f}:${hit}`));
  assert.deepEqual(found, [], 'use the names in docs/READING.md instead');
  for (const f of ALLOWED) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
});

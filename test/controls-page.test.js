// The groups and names on the Controls page (public/controls-groups.js) and what a search finds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupsOf } from '../public/page-controls.js';
import { GROUPS, groupOf, plainName } from '../public/controls-groups.js';
import { PAGES } from '../public/pages.js';
import { DECK_CONTROLS } from '../public/mfd.js';

const known = [...new Set([...Object.values(PAGES).flatMap((p) => p.keys), ...DECK_CONTROLS].map((k) => k.action))];
const asGame = (names) => names.map((action_name) => ({ action_name, category: action_name.split('_').slice(0, 2).join('_'), holdable: true }));

test('every command of the screens has a group and a name of its own', () => {
  const groups = groupsOf(asGame(known)); const items = groups.flatMap((g) => g.items);
  assert.deepEqual(items.map((i) => i.name).sort(), [...known].sort(), 'none is lost, and what is sent is the name of the game');
  assert.ok(!groups.some((g) => g.key === 'other'), 'all of them are known');
  assert.ok(!items.some((i) => i.coded), 'no two have the same name');
  for (const i of items) assert.doesNotMatch(i.label, /_|\b(dec|inc|invoke|qdrive)\b/i, i.name);
});

test('a command is grouped by what it is for', () => {
  const at = { v_dec_scan_focus_level: 'scan', v_lights: 'lights', v_ifcs_core_toggle: 'flight', v_capacitor_assignment_weapons_increase: 'power', v_shield_raise_level_forward: 'power', v_power_toggle_weapons: 'power',
    v_weapon_countermeasure_decoy_launch: 'missiles', v_weapon_cycle_missile_fwd: 'missiles', v_target_cycle_hostile_fwd: 'weapons', v_attack1_group1: 'weapons', v_salvage_toggle_gimbal_mode: 'mining', v_toggle_qdrive_engagement: 'quantum',
    v_enter_remote_turret_1: 'seats', v_eject: 'emergency', v_view_cycle_fwd: 'views', emote_wave: 'foot', toggleEquipHelmet: 'foot', constructor: 'other', v_brand_new_thing: 'other' };
  for (const [name, group] of Object.entries(at)) assert.equal(groupOf(name, ''), group, name);
  assert.equal(groupOf('v_brand_new_thing', 'spaceship_quantum'), 'quantum'); assert.equal(groupOf('reload', 'player'), 'foot'); assert.equal(groupOf('v_strange', undefined), 'other');
  assert.equal(new Set(GROUPS.map(([id]) => id)).size, GROUPS.length);
});

test('an unknown name keeps its words, without the code in front', () => {
  assert.equal(plainName('v_inc_thing_level'), 'Increase thing level'); assert.equal(plainName('v_ifcs_new_helper_toggle'), 'Toggle new helper');
  assert.equal(plainName('toggleNewThing'), 'Toggle new thing'); assert.equal(plainName('constructor'), 'Constructor'); assert.equal(plainName('v_'), 'v_');
});

test('a search finds a command by its code name and then shows it', () => {
  const list = asGame([...known, 'v_capacitor_assignment_weapons_increase']); const find = (q) => groupsOf(list, q).flatMap((g) => g.items);
  assert.deepEqual(find('qdrive').map((i) => [i.name, i.coded]), [['v_toggle_qdrive_engagement', true]]); assert.deepEqual(find('capacitor').map((i) => i.name), ['v_capacitor_assignment_weapons_increase']);
  assert.deepEqual(find('v_atc_request').map((i) => i.name), ['v_atc_request']); assert.deepEqual(find('atc request').map((i) => i.name).sort(), ['v_atc_loading_area_request', 'v_atc_request']);
  assert.equal(find('landing gear')[0].coded, undefined);
  assert.ok(groupsOf(asGame(['v_ping', 'v_invoke_ping'])).flatMap((g) => g.items).every((i) => i.coded), 'two with one name can be told apart');
});

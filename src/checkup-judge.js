// What the check-up makes of what it found: plain words for the player, the likeliest cause first. It asks nothing itself;
// checkup.js collects the facts. A title may go in the report, so it never holds anything private; `text` and `steps` stay on this PC.
import { firewallHelp } from '../public/connection-steps.js';
import { actionLabel } from '../public/format.js';
import { controlFor } from '../public/mfd.js';

const OPTIONS = 'In Star Citizen, open Options, then Comms, FOIP, VR & Head Tracking, and scroll to the end.';
const AGAIN = 'Come back here and press Check again.';
const LOW_SPACE = 200 * 1024 * 1024;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** The name a player knows a command by. */
export const labelOf = (action) => { try { return controlFor(action).label; } catch { return actionLabel(action); } };

/** What each answer to a press means: [what happened, what to do]. */
const ANSWERS = {
  NO_COMMANDS: ['The game offered no commands at that moment', 'Set Game Telemetry Actions to Yes in the game options.'],
  OFFLINE: ['Star Glass was not connected to the game', 'Wait until this page says that the game is connected.'],
  NOT_OFFERED: ['The game does not offer that command', 'Nothing in Star Glass can change this. Use the key in the game instead.'],
  UNKNOWN_ACTION: ['The game does not know that command', 'Nothing in Star Glass can change this. Use the key in the game instead.'],
  MAP_INACTIVE: ['It cannot be used at that moment', 'Take the seat, or switch to the mode, that the button is for. Then press it again.'],
  RATE_LIMITED: ['It was pressed again too soon', 'Wait a moment between presses.'],
  FILTERED: ['The game blocks that command for apps', 'Use the key in the game instead.'],
  HOLD_NOT_ALLOWED: ['The game does not let that button be held', 'Use the key in the game instead.'],
  FAILED: ['The game tried and it failed', 'Press it once more. If it keeps failing, use the key in the game.'],
  LATE: ['It arrived too late, so it was not sent to the game', 'The connection of that screen was slow or away for a moment. Press it again. If this keeps happening, move the device closer to the Wi-Fi, or reload its page.'],
  NO_DATA: ['The game had stopped sending readings, so nothing was pressed', 'Wait until the screens show readings again.'],
  NO_ANSWER: ['The game did not answer in time', 'It may be loading. Press it again in a moment.'],
};
export const KNOWN_RESULTS = new Set(['OK', ...Object.keys(ANSWERS)]);

/**
 * facts: see gather() in checkup.js; anything in it can be null, which means that it could not be found out.
 * Returns [{ id, state, title, text, steps }]. state: bad (this is wrong), warn (this may be it), note (good to know) or good.
 */
export function judge(facts) {
  const all = [];
  const add = (state, id, title, text = '', steps = []) => all.push({ id, state, title, text, steps });
  if (facts.demo) add('note', 'demo', 'This is the demo', 'What is below is about a made-up game, not yours. To check your own, stop Star Glass and start it without the demo.');
  if (facts.connected) connected(facts, add); else notConnected(facts, add);
  devices(facts, add);
  computer(facts, add);
  const order = ['bad', 'warn', 'note', 'good'];
  return all.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state)); // keeps the order within each
}

function notConnected({ state, problem, remembered, gameRuns, portOpen, gamePort }, add) {
  const off = gameRuns === false && !portOpen;
  if (state === 'refused') {
    add('bad', 'passphrase', 'The game refused the passphrase', 'The game makes a new one now and then, and the one saved here is another.', [OPTIONS, 'Click Game Telemetry Passphrase to copy it.', 'Paste it in the first step on this page and press Connect. It is not your RSI password.']);
  } else if (state === 'idle' && !remembered) {
    add('bad', 'passphrase', 'Star Glass has no passphrase yet', 'The game only talks to apps that know its telemetry passphrase.', [OPTIONS, 'Set Game Telemetry and Game Telemetry Actions to Yes.', 'Click Game Telemetry Passphrase to copy it.', 'Paste it in the first step on this page and press Connect.']);
  } else if (state === 'idle') add('bad', 'paused', 'Star Glass was disconnected by hand', 'It does not look for the game until you connect again.', ['Open the first step on this page and press Connect. The saved passphrase is used.']);

  if (off) add('bad', 'game', 'Star Citizen is not running', 'Star Glass finds it by itself once it runs.', ['Start Star Citizen.', 'Wait until you see its main menu.', AGAIN]);
  else if (portOpen === false) {
    add('bad', 'telemetry', gameRuns ? 'Star Citizen runs, but its telemetry does not answer' : 'The telemetry of the game does not answer', 'Most likely Game Telemetry is on No. If the game was started a moment ago, give it a minute first.',
      [OPTIONS, 'Set Game Telemetry to Yes, and Game Telemetry Actions to Yes so that buttons work.', `Check that the port there is ${gamePort}. If it is another number, put that number in the first step on this page.`, 'If it is Yes already, restart the game.']);
  } else if (problem === 'UNIMPLEMENTED') add('bad', 'version', 'The game speaks a newer telemetry than this Star Glass', 'A game patch can change it.', ['Get the newest version of Star Glass.']);
  else if (problem === 'RESOURCE_EXHAUSTED') add('bad', 'blocked', 'The game is ignoring Star Glass for a moment', 'It does that after several wrong passphrases.', ['Wait a minute without pressing Connect.', AGAIN]);
  else if (portOpen && !['idle', 'refused'].includes(state)) add('warn', 'silent', 'The game answers, but has sent no readings yet', 'This is normal while it is loading.', ['Wait a minute.', AGAIN, 'If it stays like this, restart the game.']);
}

function connected({ reading, commands, commandsFailed, missing, presses }, add) {
  if (!reading) add('bad', 'readings', 'The game is connected, but sends no readings', 'It has been silent for more than three seconds. A loading screen can do that.', ['Wait until the game has finished loading.', AGAIN, 'If it stays silent, restart the game.']);
  else add('good', 'readings', 'The game is connected and sends its readings');

  const loading = reading?.state === 'loading';
  if (!commands) {
    const text = 'So every button is dead, while the readings go on. The game keeps readings and buttons as two separate options.';
    const steps = [OPTIONS, 'Set Game Telemetry Actions to Yes. Game Telemetry alone is not enough.', 'The buttons start working within a few seconds. Star Glass does not need a restart.', 'If it says Yes already, wait until you are in the universe. If the buttons are still dead then, restart the game.'];
    if (loading) add('warn', 'commands', 'The game offers no commands while it is loading', 'If this is still so when you are in the universe, do this:', steps);
    else add('bad', 'commands', 'The game offers no commands at all', commandsFailed ? `${text} When asked for its commands, it gave an error.` : text, steps);
  } else {
    add('good', 'commands', `The game offers ${count(commands, 'command')}, so buttons can work`);
    if (missing.length) add('note', 'missing', `${count(missing.length, 'button')} on the screens ${missing.length === 1 ? 'is' : 'are'} not offered by the game now`, `${missing.length === 1 ? 'It says' : 'They say'} "Not offered". The others work. This can change with your seat or with a game patch: ${missing.map(labelOf).join(', ')}.`);
  }
  pressed(presses, commands, add);
  if (reading) place(reading, add);
}

/** What became of the last presses. Only refusals say something: one that was taken shows on the ship. */
function pressed(presses, commands, add) {
  if (!presses.length) return;
  const failed = presses.filter((p) => p.result !== 'OK'); const last = presses.at(-1);
  if (!failed.length) return add('good', 'presses', `The game accepted your last ${count(presses.length, 'press', 'presses')}`, 'If nothing happened on the ship, it could not do that at that moment.');
  const kinds = [...new Set(failed.map((p) => p.result))].filter((k) => commands || k !== 'NO_COMMANDS');
  if (!commands && !kinds.length) return; // said above, with what to do
  if (commands && kinds.every((k) => k === 'NO_COMMANDS' || k === 'OFFLINE')) return add('good', 'presses', 'Buttons that did nothing a while ago can work now', 'The game offers its commands again.');
  const lines = kinds.map((k) => { const names = [...new Set(failed.filter((p) => p.result === k).map((p) => labelOf(p.action)))]; return { names: names.slice(0, 5).join(', '), words: ANSWERS[k] ?? ['The game gave an answer that Star Glass does not know', 'Send the report below to whoever helps you.'] }; });
  add(last.result === 'OK' ? 'note' : 'warn', 'presses', `The game refused ${failed.length} of your last ${count(presses.length, 'press', 'presses')}`, 'Why, for each button:', lines.map(({ names, words: [why, what] }) => `${names}: ${why.charAt(0).toLowerCase()}${why.slice(1)}. ${what}`));
}

function place({ state, playing, menuOpen, me, craft, vehicle }, add) {
  if (!playing) return add('note', 'place', state === 'loading' ? 'The game is loading' : 'You are in the main menu of the game', 'Your ship and its readings appear once you are in the universe. Most buttons do nothing before that.');
  if (craft?.from === 'seat') return add('note', 'place', 'The game sends nothing about this vehicle', 'That is so for ground vehicles today. Speed, power and shields stay empty; it is not a fault in Star Glass. Buttons can still work.');
  if (me?.on === 'seat' && !vehicle) return add('note', 'place', 'You are in a seat, but the game sends nothing about the vehicle', 'It does that for passenger and some crew seats. Take the pilot seat to see the ship.');
  if (!vehicle) return add('note', 'place', 'You are not in a seat', 'Buttons and readings of a ship start working when you take its pilot seat.');
  if (menuOpen) return add('note', 'place', 'The menu of the game is open', 'The game may not take buttons while it is. Close it first.');
  add('good', 'place', 'You are in a vehicle, and the game sends its readings');
}

function devices({ network, networks, firewall, app }, add) {
  if (!network) return;
  const { on, error, port, addresses, devices: known } = network;
  const live = known.filter((d) => d.live).length;
  if (error) return add('bad', 'devices', 'Phones and tablets cannot connect: the port is taken', error, ['Close the program that uses that port. It may be an older copy of Star Glass.', 'Then open Touch screens and turn on access for devices.']);
  if (!on) { if (known.length) add('note', 'devices', 'Access for phones and tablets is off', 'So none of your devices can connect.', ['Open Touch screens and press Turn on under Phones, tablets and other computers.']); return; }
  if (!addresses.length) return add('bad', 'devices', 'This PC is not on a home network', 'So no phone or tablet can find it.', ['Connect this PC to your router, by cable or Wi-Fi.', AGAIN]);
  if (live) return add('good', 'devices', `${count(live, 'phone or tablet is', 'phones and tablets are')} connected`, 'If another one cannot connect: put it on the same home network, not on a guest network or a VPN, and press Add a device on Touch screens for a new code.');
  const open = networks && addresses.filter((a) => networks[a.name] === true);
  if (open?.length === addresses.length) return add('bad', 'devices', 'Windows treats your network as public, so it blocks phones and tablets', `This is about "${open[0].name}".`, [`Only if this is your own home network: open Windows Settings, Network & internet, ${open[0].name} properties, and choose Private network.`]);
  const help = firewallHelp({ app, port, windows: true });
  if (firewall?.blocked.length) return add('bad', 'devices', 'Windows Firewall blocks Star Glass', 'A phone or tablet then finds nothing at the address.', [help]);
  if (firewall && firewall.port !== port) return add('warn', 'devices', 'Windows Firewall has no rule that lets phones and tablets in', 'They probably cannot connect.', [help]);
  if (known.length) return add('note', 'devices', 'No phone or tablet is connected now', firewall ? 'This PC lets them in, so look at the device.' : 'Windows Firewall could not be checked.', ['Put the device on the same home network, not on a guest network or a VPN.', 'Open the address on it again. If it asks for a code, press Add a device on Touch screens.', 'If its page stays empty, update its browser.']);
  add('good', 'devices', firewall ? 'This PC is ready for phones and tablets' : 'Access for phones and tablets is on');
}

function computer({ folder, otherCopy, waiting }, add) {
  if (otherCopy) add('warn', 'copy', 'Another copy of Star Glass is running', 'Two copies show different settings, and your screens may belong to the other one.', ['Right-click every Star Glass icon beside the Windows clock and choose Quit. Close any black window of an older copy too.', 'Start only the one you want to use.']);
  if (folder) {
    if (folder.writable === false) add('bad', 'folder', 'Star Glass may not write in its own folder', 'Settings, screens and logbook are lost when it closes.', ['Check whether your virus protection blocks Star Glass from saving, and allow it there.', `The folder is ${folder.path}`]);
    if (folder.free !== null && folder.free < LOW_SPACE) add('bad', 'space', 'The disk is almost full', 'Settings and the logbook may not be saved.', ['Make room on the disk where Windows is.']);
    if (folder.writable !== false && !(folder.free !== null && folder.free < LOW_SPACE)) {
      if (folder.saveFailed) add('warn', 'folder', 'Something could not be saved earlier', 'There is room and the folder can be used now, so it may be over.', ['If a setting is lost after a restart, send the report below to whoever helps you.']);
      else if (folder.writable) add('good', 'folder', 'Settings and logbook can be saved');
    }
  }
  if (waiting) add('note', 'monitor', `${count(waiting, 'screen')} did not open with the game because ${waiting === 1 ? 'its monitor is' : 'their monitors are'} not there`, 'It opens when the monitor is turned on. To put it somewhere else, press Open my screens and drag it.');
}

// The checklist on the Connection page: what is done, and which step is next.
import { publicNet } from './network.js';

/**
 * Returns { steps, done, next }. Each step is { id, name, state, text }: state is 'done', 'next' or 'later'
 * (`bad` marks one that went wrong). next is the id of the one step to have open, or null when all is done.
 */
export function stepsOf({ status, quiet, reading, actions }) {
  const s = status.state; const on = s === 'connected';
  const list = [
    { id: 'key', name: 'Turn on telemetry and enter the passphrase', done: !['idle', 'refused'].includes(s), bad: s === 'refused', text: s === 'refused' ? 'The game refused this passphrase. Copy it again from the game options and enter it here.' : 'You do this once.' },
    { id: 'game', name: 'Star Citizen is connected', wait: s === 'stopped' ? 'Start Star Glass again' : 'Start Star Citizen', done: on && !quiet, bad: quiet || s === 'stopped',
      text: s === 'stopped' ? status.message : quiet ? 'It is connected but has sent nothing for a few seconds. If this lasts, restart the game.' : `Star Glass connects by itself. While the game is starting, this can take a minute.${s === 'retrying' && status.message ? ` ${status.message}` : ''}` },
    { id: 'buttons', name: 'Buttons can control the game', wait: 'Let buttons control the game', done: on && actions.length > 0, text: 'In the game options, set Game Telemetry Actions to Yes. Without it the screens only show readings.' },
    { id: 'play', name: 'You are in the universe', wait: 'Load into the universe', done: on && !quiet && Boolean(reading?.playing), text: 'Your ship and your readings appear as soon as you are in.' },
  ];
  const next = list.find((x) => !x.done)?.id ?? null;
  return { next, done: list.filter((x) => x.done).length, steps: list.map(({ id, name, wait, done, bad, text }) => ({ id, name: done ? name : wait ?? name, state: done ? 'done' : id === next ? 'next' : 'later', bad: Boolean(bad) && !done, text })) };
}

/**
 * How to let devices through Windows Firewall, which this page cannot do. app: the Windows app, not a copy started from
 * its folder. port: the one devices use. '' where there is no Windows Firewall.
 */
export function firewallHelp({ app, port, windows = true }) {
  if (!windows) return '';
  if (app) return 'Right-click the Star Glass icon beside the Windows clock (it may be behind the small arrow), choose Add a device, and press Allow devices. That also gives you a code.';
  return `In the Star Glass folder, run allow-devices.bat${port === 4271 ? '' : ` ${port}`} and say yes to Windows.`;
}

/** The optional line below the checklist: [mark, words]. */
export function devicesLine(net) {
  if (!net) return ['', 'Not checked yet'];
  if (!net.on) return ['', 'Off'];
  const pub = publicNet(net);
  if (pub) return ['warn', `Blocked: Windows treats "${pub.name}" as a public network`];
  const live = net.devices.filter((d) => d.live).length;
  return ['good', net.devices.length ? `On, ${live} of ${net.devices.length} connected now` : 'On, no devices yet'];
}

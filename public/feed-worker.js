// One connection to the server, shared by every open window. Browsers allow only about six
// connections per site, so a stream per window would block the buttons on a multi-screen setup.
import { openFeed } from './feed.js';

const ports = new Map(); // each window: { wallet: whether its view shows money, screen: its number, null for none, or undefined until it says }
const latest = new Map();
const FRESH_MS = 3000; // a new window would show an older reading as live; as STALL_MS in shared.js
let frameAt = 0;
const feed = openFeed((name, data) => {
  if (name === 'status' && data.state === 'stopped') latest.clear();
  else if (name === 'status' && data.state !== 'connected') latest.delete('frame');
  if (name === 'frame') frameAt = Date.now();
  if (name !== 'locked' && name !== 'uploads') latest.set(name, data);
  for (const p of ports.keys()) p.postMessage([name, data]);
});
/** The shared feed carries the wallet while any window needs it, and names every open screen once all windows have said theirs. */
function share() {
  const all = [...ports.values()]; const screens = all.map((w) => w.screen);
  feed.wallet(all.some((w) => w.wallet));
  feed.screens(screens.includes(undefined) ? null : [...new Set(screens.filter(Boolean))].sort());
}
setInterval(() => { for (const p of ports.keys()) p.postMessage(['alive']); }, 2000); // a window that stops hearing this finds another feed
self.onconnect = (e) => {
  const port = e.ports[0];
  ports.set(port, { wallet: false });
  port.onmessage = ({ data }) => {
    if (data === 'closing') ports.delete(port); else ports.set(port, { ...ports.get(port), ...data }); // { wallet } or { screen }
    share();
  };
  for (const [name, data] of latest) if (name !== 'frame' || Date.now() - frameAt < FRESH_MS) port.postMessage([name, data]);
};

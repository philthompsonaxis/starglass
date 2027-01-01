// The live feed from Star Glass. It reconnects by itself: phones cut connections when they sleep.
const NAMES = ['info', 'status', 'actions', 'session', 'setup', 'seen', 'open', 'uploads', 'alerts', 'speaker', 'checklists', 'living', 'frame'];
const QUIET_MS = 7000; // the server sends something every second

/** The numbered screens of this page: none or one. Null where it cannot be known: in the worker, which serves several windows. */
const ownScreens = ({ pathname = '', search = '' } = globalThis.location ?? {}) => (pathname === '/feed-worker.js' ? null : pathname.startsWith('/screen/') ? [new URLSearchParams(search).get('screen')].filter(Boolean) : []);

/**
 * Returns { wallet(on), screens(list) }. A paired device gets the balance only after asking, so views without it never hold it.
 * The screens are named so that the PC can say where each one is open, and a device can change the setup of those only.
 */
export function openFeed(send) {
  let feed; let heard; let wallet = false; let screens = ownScreens();
  const address = () => { const q = [wallet && 'wallet=1', screens && `screens=${screens.join()}`].filter(Boolean).join('&'); return `/api/stream${q && `?${q}`}`; };
  function open() {
    feed?.close();
    heard = Date.now();
    const mine = feed = new EventSource(address());
    for (const name of NAMES) mine.addEventListener(name, (e) => { if (mine !== feed) return; heard = Date.now(); send(name, JSON.parse(e.data)); });
    mine.onerror = async () => {
      if (mine !== feed) return;
      send('status', { state: 'stopped', message: 'Star Glass cannot be reached. Check that it is still running on the gaming PC.' });
      // Refused rather than unreachable: this device needs the new code.
      try { if ((await fetch('/api/voice')).status === 401) send('locked', true); } catch { /* not reachable; keep trying */ }
    };
  }
  open();
  setInterval(() => { if (Date.now() - heard > QUIET_MS) open(); }, 2000);
  const change = (run) => { const before = address(); run(); if (address() !== before) open(); };
  return { wallet(on) { change(() => { wallet = on; }); }, screens(list) { change(() => { screens = list; }); } };
}

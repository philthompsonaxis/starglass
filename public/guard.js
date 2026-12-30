// One broken piece or maker file must not stop the others. What fails is reported once, taken off the screen so that no
// old number stays on it, and comes back by itself when it works again.
const told = new Set(); const MOST = 20;
/** Also to the log on the gaming PC (src/logs.js): nobody looks in the console of a tablet. */
function write(line, error) {
  if (told.size > MOST || !globalThis.location || !globalThis.document) return;
  const screen = location.pathname.startsWith('/screen/') ? Number(new URLSearchParams(location.search).get('screen')) || null : null;
  fetch('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kneeboard': '1' }, body: JSON.stringify({ text: line.slice(0, 1000), stack: String(error?.stack ?? '').slice(0, 4000), screen }) }).catch(() => {}); // not reachable: the page says so itself
}
export function report(where, error) {
  const line = `${where}: ${error?.message ?? error}`; if (told.has(line)) return;
  told.add(line); console.error(line, error); write(line, error);
}
/** What nobody caught. */
export function watchErrors(page = globalThis) {
  const take = (e) => { const error = e.error ?? e.reason; const line = String(error?.message ?? e.message ?? error); if (told.has(line)) return; told.add(line); write(line, error); };
  page.addEventListener('error', (e) => { if (e.error || e.message) take(e); }); page.addEventListener('unhandledrejection', take);
}
if (globalThis.document) watchErrors();
/** The result of make(), or of spare() when that fails. */
export function attempt(where, make, spare = () => null) { try { return make(); } catch (e) { report(where, e); return spare(); } }
/** A part { node, update } that is out of sight and out of reach for as long as its update fails. */
export function guarded(where, part) {
  let broken = false;
  const hide = (on) => { broken = on; part.node?.style.setProperty('opacity', on ? '0' : '', on ? 'important' : ''); part.node?.toggleAttribute('inert', on); };
  return { ...part, update(...now) { try { part.update(...now); if (broken) hide(false); } catch (e) { report(where, e); if (!broken) hide(true); } } };
}

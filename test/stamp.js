// The stamp that a page sends along with a press: read from the live feed, as a page does.
export async function stampOf(app) {
  const stop = new AbortController(); const r = await fetch(`${app.url}/api/stream`, { signal: stop.signal }); let text = '';
  try { for await (const part of r.body) { text += Buffer.from(part).toString(); const m = /"stamp":"([^"]+)"/.exec(text); if (m) return m[1]; } } finally { stop.abort(); }
  throw new Error('no stamp');
}

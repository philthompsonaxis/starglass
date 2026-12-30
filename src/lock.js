// One running copy for each data folder. Two would overwrite each other's settings and write in the same logbook.
// The lock is a name the operating system holds for this process: a pipe on Windows, a socket elsewhere. It goes away
// with the process, also after a crash, so nothing left behind can keep the owner out.
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

export function lockName(dir, platform = process.platform) {
  let real = path.resolve(dir);
  try { real = fs.realpathSync.native(real); } catch { /* not made yet */ }
  const id = crypto.createHash('sha256').update(platform === 'win32' ? real.toLowerCase() : real).digest('hex').slice(0, 24);
  return platform === 'win32' ? `\\\\.\\pipe\\star-glass-${id}` : path.join(os.tmpdir(), `star-glass-${id}.sock`);
}

const listen = (name) => new Promise((done, fail) => {
  const s = net.createServer((c) => c.destroy());
  s.once('error', fail); s.listen(name, () => { s.unref(); done(s); });
});
const answers = (name) => new Promise((done) => { const c = net.connect(name); c.once('connect', () => { c.destroy(); done(true); }); c.once('error', () => done(false)); });

/** Returns release(), or null when another running copy has the folder. */
export async function lockFolder(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* saving will say so */ }
  const name = lockName(dir); let server = null;
  try { server = await listen(name); } catch (err) {
    if (err.code === 'EADDRINUSE') {
      if (process.platform === 'win32' || await answers(name)) return null;
      try { fs.unlinkSync(name); server = await listen(name); } catch { /* as below */ } // left by a crash: nobody answers
    }
    // A lock that cannot be made must not keep the owner out.
    if (!server) { console.error(`Star Glass could not check for another copy: ${err.message}`); return async () => {}; }
  }
  return () => new Promise((done) => server.close(done));
}

// Small choices the Windows app makes at start-up.
import fs from 'node:fs';
import path from 'node:path';

/** The web port. The port for devices is always the next one, so the last port cannot be used. */
export function webPort(env = process.env) {
  const asked = env.KNEEBOARD_PORT;
  if (asked === undefined || asked === '') return 4270;
  const n = Number(asked);
  if (!Number.isInteger(n) || n < 1024 || n > 65534) throw new Error('KNEEBOARD_PORT must be between 1024 and 65534.');
  return n;
}

/** What Windows is asked to run at sign-in. In the background: only the tray icon, no browser. */
export const loginItem = (exe) => ({ name: 'Star Glass', path: exe, args: ['--background'] });

/** What a restart passes on: everything this copy was started with, and no browser page of its own. */
export const relaunchArgs = (argv) => [...argv.slice(1).filter((a) => !['--background', '--quit', '--updated'].includes(a)), '--background'];

const file = (dataDir) => path.join(dataDir, 'app.json');
/** True once the first window was accepted for this version of its text. */
export function wasWelcomed(dataDir, notice) {
  try { return JSON.parse(fs.readFileSync(file(dataDir), 'utf8')).welcomed >= notice; } catch { return false; }
}
export function saveWelcomed(dataDir, notice) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(`${file(dataDir)}.tmp`, JSON.stringify({ welcomed: notice }));
  fs.renameSync(`${file(dataDir)}.tmp`, file(dataDir));
}

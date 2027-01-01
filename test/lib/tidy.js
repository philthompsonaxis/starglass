// Import this first in a test file that makes temporary folders. The file then gets one folder of its own as its
// temporary folder, for itself and the programs it starts, and the folder is deleted when the file is done.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PREFIX = 'starglass-tests-';
const DAY = 24 * 60 * 60 * 1000;
const { rmSync } = fs; // some tests replace it for a while
const remove = (dir) => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch { /* still in use: a later run removes it */ } };

const shared = os.tmpdir();
if (!path.basename(shared).startsWith(PREFIX)) {
  // What a stopped or crashed run left behind.
  for (const name of fs.readdirSync(shared)) {
    if (!name.startsWith(PREFIX)) continue;
    const old = path.join(shared, name);
    try { if (Date.now() - fs.statSync(old).mtimeMs > DAY) remove(old); } catch { /* another test file removed it */ }
  }
  const own = fs.mkdtempSync(path.join(shared, PREFIX));
  for (const k of ['TEMP', 'TMP', 'TMPDIR']) process.env[k] = own;
  process.on('exit', () => remove(own));
}

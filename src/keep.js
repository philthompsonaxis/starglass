// One small settings file in the data folder. Each feature has a file of its own, so one that is damaged takes nothing else with it.
import fs from 'node:fs';
import path from 'node:path';

/**
 * dir: the data folder, or null in the demo, which saves nothing. clean(raw) turns whatever was in the file into a value
 * that can be used; it gets undefined when there is no file. It calls its second argument when it left something out. Returns { value, set(next) }. set() throws when it cannot save,
 * and the old value then stays. A file that cannot be read, or not all of it, is kept beside the new one.
 */
export function keep(dir, name, clean) {
  const file = dir && path.join(dir, name); let raw; let unread = false;
  if (file && fs.existsSync(file)) {
    try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { unread = true; console.error(`${name} could not be read: ${err.message}`); }
  }
  let part = false;
  let value = clean(raw, () => { part = true; });
  return {
    get value() { return value; },
    set(next) {
      if (file) {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(`${file}.tmp`, JSON.stringify(next, null, 2), { flush: true });
        if (unread) { fs.renameSync(file, `${file}.unreadable-${Date.now()}`); unread = false; }
        if (part) { fs.copyFileSync(file, `${file}.before-${Date.now()}`); part = false; } // from a newer version, mostly
        fs.renameSync(`${file}.tmp`, file);
      }
      value = next;
      return value;
    },
  };
}

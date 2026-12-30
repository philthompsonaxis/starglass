// Brings over what an older copy of Star Glass, run from its own folder, left there. Nothing here is replaced, and
// nothing in the older folder is changed. Only the tray starts this: a web page must not be able to read folders.
import fs from 'node:fs';
import path from 'node:path';

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const isFolder = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const real = (p) => { try { return fs.realpathSync.native(p).toLowerCase(); } catch { return path.resolve(p).toLowerCase(); } };
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/**
 * folder: what the user picked, the older copy itself or its data folder.
 * here: { dataDir, logbook, uploads, takeSettings(saved) }, where takeSettings gives false when settings are saved already.
 * Returns { copied, left, problems }, each a list of lines for the user.
 */
export function bringOver(folder, { dataDir, logbook, uploads, takeSettings }) {
  const data = [path.join(folder, 'data'), folder].find((d) => ['logbook.json', 'config.json', 'logbook'].some((n) => fs.existsSync(path.join(d, n))));
  const pages = path.join(folder, 'public');
  const hasFiles = ['art', 'voice'].some((n) => isFolder(path.join(pages, n)));
  if (!data && !hasFiles) throw new Error('There is no older copy of Star Glass in that folder. Choose the folder that has start.bat in it.');
  if ([folder, data].some((d) => d && real(d) === real(dataDir))) throw new Error('That is the folder Star Glass uses now, so everything in it is here already.');
  const copied = []; const left = []; const problems = [];
  const part = (name, run) => { try { run(); } catch (err) { problems.push(`${name}: ${err.message}`); } };

  const old = data && path.join(data, 'logbook.json');
  if (old && fs.existsSync(old)) part('Logbook', () => {
    let all;
    try { all = readJson(old); } catch (err) { throw new Error(`logbook.json could not be read (${err.message})`); }
    const r = logbook.bringOver(all);
    if (r.added) copied.push(count(r.added, 'logbook session'));
    if (r.there) left.push(`${count(r.there, 'logbook session')} already here or in the trash`);
    if (r.odd) left.push(`${count(r.odd, 'logbook entry', 'logbook entries')} without a date`);
    if (r.error) problems.push(`Logbook: ${r.error}`);
  });
  if (data && isFolder(path.join(data, 'logbook'))) left.push('The newer logbook in its "logbook" folder, which this cannot bring over');

  if (hasFiles) part('Pictures and voice clips', () => {
    const r = uploads.bringOver(pages);
    if (r.copied.length) copied.push(`${count(r.copied.length, 'picture or voice clip', 'pictures and voice clips')}: ${r.copied.join(', ')}`);
    if (r.left.length) left.push(`${count(r.left.length, 'picture or voice clip', 'pictures and voice clips')} for which you have one here: ${r.left.join(', ')}`);
    if (r.unknown.length) left.push(`${count(r.unknown.length, 'file')} with a name Star Glass does not use: ${r.unknown.join(', ')}`);
    problems.push(...r.problems);
  });

  const settings = data && path.join(data, 'config.json');
  if (settings && fs.existsSync(settings)) part('Settings', () => {
    let saved;
    try { saved = readJson(settings); } catch { throw new Error('config.json could not be read'); } // its text can hold the passphrase, so it is not repeated
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('config.json holds no settings');
    if (takeSettings(saved)) {
      copied.push('Settings: the game connection and what each screen shows');
      if (saved.network) left.push('Home network access and its devices: turn it on and add them again');
    } else left.push('Settings: you have your own here');
  });
  return { copied, left, problems };
}

/** The result as a message: { title, detail }. */
export function toldAs({ copied, left, problems }) {
  const block = (title, lines) => (lines.length ? [`${title}\n${lines.map((l) => `- ${l}`).join('\n')}`] : []);
  return {
    title: copied.length ? 'The older copy was brought over.' : 'Nothing was brought over.',
    detail: [...block('Copied:', copied), ...block('Left alone:', left), ...block('Did not work:', problems), 'Nothing in the older folder was changed.'].join('\n\n'),
  };
}

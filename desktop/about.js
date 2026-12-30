// What the app says about itself. The text and the contact are in about.json; every window and the installer use it.
import fs from 'node:fs';

export const UNDECIDED = 'To be decided before public release';

export function checkAbout(about) {
  for (const k of ['contact', 'repository', 'license', 'donations', 'unofficial']) if (typeof about[k] !== 'string' || !about[k].trim()) throw new Error(`about.json needs "${k}".`);
  for (const k of ['does', 'limits', 'data']) if (!Array.isArray(about[k]) || !about[k].length) throw new Error(`about.json needs a list named "${k}".`);
  if (!/^[\w-]+\/[\w.-]+$/.test(about.repository)) throw new Error('The repository in about.json must look like owner/name.');
  if (!/^https:\/\/ko-fi\.com\/\w+$/.test(about.donate)) throw new Error('The donation page in about.json must be one on ko-fi.com.');
  if (!Number.isInteger(about.notice)) throw new Error('about.json needs a whole number named "notice". Raise it to show the first window again.');
  return about;
}
export const loadAbout = () => checkAbout(JSON.parse(fs.readFileSync(new URL('./about.json', import.meta.url), 'utf8')));
export const contactMissing = (about) => about.contact === UNDECIDED;

/** The page the installer shows before it installs anything, as CIG's terms (section 4) ask. */
export function installText(about) {
  const part = (title, lines) => [title, ...lines.map((l) => `- ${l}`), ''];
  return [
    ...part('What it does', about.does), ...part('Limits', about.limits), ...part('Your data', [...about.data, 'Everything is kept in %LOCALAPPDATA%\\Star Glass. Uninstalling leaves that folder alone.']),
    `Support and privacy: ${about.contact}`, '', about.license, '', about.unofficial, '',
  ].join('\r\n');
}

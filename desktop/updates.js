// "Check for updates": one question to GitHub, only when pressed. Downloading and installing is in updater.js.
const TIMEOUT_MS = 10000;
const NOTES_MAX = 1200;

/** Reads v1.2, 1.2.3 or v1.2.3-beta.1. Null for any other tag. */
export function parseVersion(tag) {
  const m = /^v?(\d{1,6})\.(\d{1,6})(?:\.(\d{1,6}))?(?:-([0-9a-z.-]+))?(?:\+[0-9a-z.-]+)?$/i.exec(String(tag ?? '').trim());
  return m && { numbers: [m[1], m[2], m[3] ?? 0].map(Number), pre: m[4]?.split('.') ?? [] };
}

/** Above 0 when a is newer than b, below 0 when older, 0 when equal, null when one cannot be read. */
export function compareVersions(a, b) {
  const [x, y] = [parseVersion(a), parseVersion(b)];
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) if (x.numbers[i] !== y.numbers[i]) return x.numbers[i] - y.numbers[i];
  if (!x.pre.length || !y.pre.length) return y.pre.length - x.pre.length; // 1.0.0 is newer than 1.0.0-beta
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const [p, q] = [x.pre[i], y.pre[i]];
    if (p === q) continue;
    if (p === undefined || q === undefined) return p === undefined ? -1 : 1;
    const [pn, qn] = [/^\d+$/.test(p), /^\d+$/.test(q)];
    if (pn && qn) { if (Number(p) !== Number(q)) return Number(p) - Number(q); continue; }
    if (pn !== qn) return pn ? -1 : 1;
    return p < q ? -1 : 1;
  }
  return 0;
}

const MOST = 400 * 1024 * 1024;
/** The installer of a release: { version, name, url, size, sha256 }. Null unless GitHub gives its fingerprint, for then it cannot be checked. */
export function installerOf(release, repository) {
  const version = String(release.tag_name).trim().replace(/^v/i, ''); const name = `Star-Glass-Setup-${version}.exe`;
  const file = Array.isArray(release.assets) ? release.assets.find((a) => a?.name === name && a.state === 'uploaded') : null;
  const sha256 = /^sha256:([0-9a-f]{64})$/i.exec(file?.digest ?? '')?.[1].toLowerCase();
  if (!sha256 || !Number.isInteger(file.size) || file.size < 1 || file.size > MOST) return null;
  // Built here, as releasesPage is: only a file of our own releases can be downloaded.
  return { version, name, size: file.size, sha256, url: `https://github.com/${repository}/releases/download/${encodeURIComponent(release.tag_name.trim())}/${encodeURIComponent(name)}` };
}

const notesOf = (text) => {
  const t = String(text ?? '').replace(/\r/g, '').trim();
  return t.length > NOTES_MAX ? `${t.slice(0, NOTES_MAX).trimEnd()}...` : t;
};

/** Turns GitHub's answer into the words to show: { title, detail, found, newer }. found: there is a release to look at. */
export function readAnswer(status, release, current) {
  if (status === 404) return { title: 'No public release was found.', detail: 'Star Glass has not been released there yet, or the project is private.' };
  if (status === 403 || status === 429) return { title: 'GitHub is not taking more questions right now.', detail: 'Try again in an hour.' };
  if (status !== 200 || typeof release?.tag_name !== 'string') return { title: 'The update check did not work.', detail: `GitHub gave an answer that Star Glass cannot read (${status}).` };
  const tag = release.tag_name.slice(0, 60);
  const newer = compareVersions(tag, current);
  if (newer === null) return { found: true, title: `The latest release is called "${tag}".`, detail: `You have ${current}. Star Glass cannot tell which is newer. Look at the releases page.` };
  if (newer <= 0) return { found: true, title: 'You have the latest version.', detail: `Version ${current}.` };
  return { found: true, newer: true, title: `Version ${tag.replace(/^v/i, '')} is available.`, detail: `You have ${current}.\n\n${notesOf(release.body) || 'This release has no notes.'}` };
}

/** { title, detail, page, install }. install: see installerOf, and only when it is newer. page is the address of the releases, or null when there is nothing to see there. */
export async function checkForUpdates(repository, current, { ask = fetch, timeout = TIMEOUT_MS } = {}) {
  try {
    const res = await ask(`https://api.github.com/repos/${repository}/releases/latest`, {
      headers: { 'User-Agent': 'Star-Glass', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(timeout),
    });
    const release = res.status === 200 ? await res.json().catch(() => null) : null;
    const { found = false, newer = false, ...words } = readAnswer(res.status, release, current);
    return { ...words, page: found ? releasesPage(repository) : null, install: newer ? installerOf(release, repository) : null };
  } catch {
    return { title: 'GitHub could not be reached.', detail: 'Check your internet connection, then try again.', page: null, install: null };
  }
}
/** Built here, not taken from the answer, so the button can open only this page. */
export const releasesPage = (repository) => `https://github.com/${repository}/releases`;

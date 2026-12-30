// Home network access: who may connect, and with what. Off until it is switched on at this PC.
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';

const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // none that look alike
const VIRTUAL = /vethernet|virtual|vmware|vbox|wsl|docker|hyper-v|tailscale|zerotier|vpn|tun|tap|loopback|br-/i;

/** A code for people to type. It works only while a device is being added. */
export const newCode = () => Array.from({ length: 8 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');
/** The long key one device keeps after joining. Only its hash is saved here. */
export const newKey = () => crypto.randomBytes(32).toString('hex');
export const hashOf = (key) => crypto.createHash('sha256').update(String(key ?? '')).digest('hex');
export const CODE_MS = 10 * 60 * 1000;
export const MAX_DEVICES = 20;
const UNUSED_MS = 90 * 24 * 60 * 60 * 1000;

/** The saved devices that are well formed and were used in the last 90 days. With forget off, also those that were not: the clock may be wrong. */
export function cleanDevices(list, now = Date.now(), forget = true) {
  return (Array.isArray(list) ? list : []).filter((d) => /^[0-9a-f]{12}$/.test(d?.id ?? '') && /^[0-9a-f]{64}$/.test(d.hash ?? '') && Number.isFinite(d.seen) && (!forget || now - d.seen < UNUSED_MS))
    .map((d) => ({ id: d.id, hash: d.hash, name: String(d.name).slice(0, 40), added: Number(d.added) || now, seen: Math.min(d.seen, now) })).slice(0, MAX_DEVICES);
}
/** The same list while running: devices with an open screen count as used now. */
export const refreshDevices = (list, live, now = Date.now(), forget = true) => cleanDevices(list.map((d) => (live.has(d.id) ? { ...d, seen: now } : d)), now, forget);
export const newDevice = (hash, name, now = Date.now()) => ({ id: crypto.randomBytes(6).toString('hex'), hash, name, added: now, seen: now });

/** A plain name for a device, from what its browser says about itself. */
export function deviceName(agent = '') {
  return /iPhone/.test(agent) ? 'iPhone' : /iPad/.test(agent) ? 'iPad' : /Android/.test(agent) ? (/Mobile/.test(agent) ? 'Android phone' : 'Android tablet')
    : /Windows/.test(agent) ? 'Windows PC' : /Macintosh/.test(agent) ? 'iPad or Mac' : /CrOS/.test(agent) ? 'Chromebook' : /Linux/.test(agent) ? 'Linux computer' : 'Device';
}

/** Names this PC answers to on a home network, besides its addresses. */
export const pcName = (name = os.hostname()) => (/^[a-z0-9-]{1,15}$/i.test(name) ? `${name.toLowerCase()}.local` : null);

/** Which of this PC's networks Windows treats as public: { "Wi-Fi": true }. Empty when unknown. */
export function publicNetworks() {
  if (process.platform !== 'win32') return Promise.resolve({});
  const ask = 'Get-NetConnectionProfile | ForEach-Object { "$($_.InterfaceAlias)=$($_.NetworkCategory)" }';
  return new Promise((done) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ask], { timeout: 15000, windowsHide: true }, (err, out) => done(err ? {} : readNetworks(out))));
}
export const readNetworks = (out) => Object.fromEntries(String(out).split(/\r?\n/).map((l) => /^(.+)=(\w+)\s*$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2] === 'Public']));

export const tidyCode = (s) => String(s ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 20);

export function same(a, b) {
  const h = (s) => crypto.createHash('sha256').update(String(s ?? '')).digest();
  return crypto.timingSafeEqual(h(a), h(b));
}

/** True for addresses on a home network (or this PC), false for anything from the internet. */
export function isHome(address) {
  const m = /^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(address ?? '');
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
}

/** This PC's addresses on the home network, the likeliest first. */
export function addresses(list = os.networkInterfaces()) {
  const rank = ({ name, address }) => (VIRTUAL.test(name) ? 4 : 0) + (address.startsWith('169.254.') ? 8 : 0) + (address.startsWith('192.168.') ? 0 : 1);
  return Object.entries(list)
    .flatMap(([name, all]) => (all ?? []).filter((i) => i.family === 'IPv4' && !i.internal && isHome(i.address)).map((i) => ({ name, address: i.address })))
    .sort((x, y) => rank(x) - rank(y));
}

export const cookieOf = (req, name) => (req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);

/** Allows ten wrong codes a minute, then refuses every code until the minute has passed. */
export function guessLimit(max = 10, windowMs = 60000) {
  let wrong = [];
  return {
    blocked: (now = Date.now()) => { wrong = wrong.filter((t) => now - t < windowMs); return wrong.length >= max; },
    miss: (now = Date.now()) => wrong.push(now),
  };
}

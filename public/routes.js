// The pages of the main window and their addresses, such as #logbook. The page name is in the address, so Back and reload work.
export const ROUTES = {
  home: 'Overview', live: 'Live readings',
  screens: 'Screens', devices: 'Phones and tablets', look: 'Look and effects', artwork: 'Artwork',
  logbook: 'Logbook', checklists: 'Checklists', alerts: 'Alerts and voice',
  controls: 'Controls', connection: 'Connection', backup: 'Backup',
};
/** The menu at the top. Each part opens its first page, or the one that was open last. */
export const PARTS = { Flight: ['home', 'live'], Screens: ['screens', 'devices', 'look', 'artwork'], Logbook: ['logbook'], Checklists: ['checklists'], Alerts: ['alerts'], Game: ['controls', 'connection', 'backup'] };
export const partOf = (page) => Object.keys(PARTS).find((part) => PARTS[part].includes(page));
export const FIRST = 'home';
/** The Connection page with its check-up already running, so that any page can link to it. */
export const CHECKUP = '#checkup';
const MOVED = { checkup: 'connection', cockpit: 'screens', views: 'screens', situations: 'screens' }; // addresses of before stay good
/** The page an address asks for. Anything unknown opens the first one. */
export const pageOf = (hash) => { const asked = String(hash ?? '').replace(/^#/, ''); const name = Object.hasOwn(MOVED, asked) ? MOVED[asked] : asked; return Object.hasOwn(ROUTES, name) ? name : FIRST; };

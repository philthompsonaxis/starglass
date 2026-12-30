// The pages of the main window and their addresses, such as #logbook. The page name is in the address, so Back and reload work.
export const ROUTES = {
  live: 'Live', logbook: 'Logbook',
  screens: 'Touch screens', cockpit: 'Cockpit builder', situations: 'Situations', checklists: 'Checklists', alerts: 'Alerts and voice', artwork: 'Artwork',
  controls: 'Controls', connection: 'Connection', backup: 'Backup',
};
export const FIRST = 'live';
/** The Connection page with its check-up already running, so that any page can link to it. */
export const CHECKUP = '#checkup';
/** The page an address asks for. Anything unknown opens the first one. */
export const pageOf = (hash) => { const name = hash === CHECKUP ? 'connection' : String(hash ?? '').replace(/^#/, ''); return Object.hasOwn(ROUTES, name) ? name : FIRST; };

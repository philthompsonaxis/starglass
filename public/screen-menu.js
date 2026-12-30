// The parts of a touch screen's menu beyond the list of views: the pin, this screen's setup, and what you are driving.
import { $, el, set, show } from './shared.js';
import { SECTIONS } from './mfd.js';
import { mountScreenSetup, pinControl } from './setup.js';
import { ownNames } from './board.js';
import { mountPicker, needsPicker, remember } from './picker.js';

const NAMES = Object.fromEntries(Object.entries(SECTIONS).map(([name, s]) => [name, s.title]));

/**
 * screen: the number of a numbered screen, or null. switcher: see situations.js; only for a numbered screen.
 * open(build) puts a card in the panel; it is given to edit.js too.
 * closed() is called when the panel is put away, picked() after the player said what they drive.
 */
export function createScreenMenu({ screen, onPin, onSetup, picked, close, closed = () => {} }) {
  const panel = $('screen-panel'); let craft = null; let setup = null; let pin = null; let back = null;
  const shut = () => { if (panel.hidden) return; show(panel, false); panel.replaceChildren(); setup = null; closed(); back?.focus?.(); };
  function open(build) {
    close(); back = document.activeElement;
    const card = el('div', 'panel-card'); const done = el('button', 'panel-close', 'Close'); done.type = 'button'; done.onclick = shut;
    panel.replaceChildren(card, done); show(panel, true); build(card, done);
  }
  panel.onclick = (e) => { if (e.target === panel) shut(); };
  addEventListener('keydown', (e) => { if (e.key === 'Escape') shut(); });

  let last = null; let now = null;
  if (screen) {
    pin = pinControl({ onChange: onPin });
    pin.node.classList.add('small');
    $('pin').replaceWith(pin.node);
    show('setup', true);
    $('setup').onclick = () => open((card) => {
      setup = mountScreenSetup(card, { screen, viewNames: () => ({ ...NAMES, ...ownNames(last?.own) }), onSetup });
      setup.situation(now);
    });
  }
  /** The picker. The answer is kept for this seat, so it is asked once. */
  const ask = () => { const about = craft; if (about) open((card, done) => { done.remove(); mountPicker(card, { craft: about, onPick: () => { shut(); picked(); }, onClose: shut }); }); };
  $('vehicle').onclick = () => {
    if (craft?.picked) { remember(craft, null); picked(); }
    ask();
  };
  return {
    ask, shut, show: open,
    get open() { return !panel.hidden; },
    pinned(on) { pin?.set(on); document.documentElement.toggleAttribute('data-pinned', on); },
    /** The setup of every screen, as the server sends it. */
    setup(data) { last = data; setup?.update(last); },
    /** The ship brought another cockpit while this is open: it waits, and the player is told. */
    another(name) { setup?.another(name); },
    situation(name) { if (name === now) return; now = name; setup?.situation(name); },
    /** reading as the game sent it, and the craft with the player's own answer. */
    craft(reading, next) {
      craft = next;
      const asks = needsPicker(reading);
      show('vehicle', asks || Boolean(next?.picked));
      set('vehicle', next?.picked ? 'Change vehicle' : 'What are you driving?');
      return asks;
    },
  };
}

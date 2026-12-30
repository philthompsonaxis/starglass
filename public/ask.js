// A question before something that cannot be undone. Styles: .ui-ask in ui.css.
import { el } from './shared.js';

/** Resolves with true only when the user agrees. `text` says what will be lost. Without `yes` there is only the button to close it. */
export function askFirst(question, text, yes, { no: stay = 'Cancel', risky = true } = {}) {
  const box = el('dialog', 'ui-panel ui-ask');
  const title = el('h2', '', question); title.id = 'ask-title'; box.setAttribute('aria-labelledby', title.id);
  const key = (label, answer, cls) => { const b = el('button', cls, label); b.type = 'button'; b.onclick = () => box.close(answer); return b; };
  const no = key(stay, '', ''); const keys = el('div', 'ui-tools'); keys.append(no, ...(yes ? [key(yes, 'yes', risky ? 'ui-danger' : 'ui-main')] : []));
  box.append(title, el('p', '', text), keys);
  document.body.append(box);
  return new Promise((done) => {
    box.onclose = () => { box.remove(); done(box.returnValue === 'yes'); }; // Escape closes it too, with no answer
    box.showModal(); no.focus();
  });
}

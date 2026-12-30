// A page small enough for tests: just the parts of the DOM the cockpit pieces use. It has no layout and no styles.
// picture(node) gives what a player could tell from it: names, classes, texts, levels. Hidden parts are left out.
const camel = (k) => k.replace(/-(\w)/g, (_, c) => c.toUpperCase());

class Style { setProperty(k, v) { this[k] = String(v); } }
class Node {
  constructor(tag) {
    this.tagName = tag; this.nodes = []; this.attrs = {}; this.dataset = {}; this.style = new Style(); this.parent = null; this.names = new Set();
    this.classList = {
      add: (...n) => n.forEach((x) => this.names.add(x)), remove: (...n) => n.forEach((x) => this.names.delete(x)), contains: (n) => this.names.has(n),
      toggle: (n, on = !this.names.has(n)) => { if (on) this.names.add(n); else this.names.delete(n); return on; },
    };
  }
  get className() { return [...this.names].join(' '); } set className(v) { this.names = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get hidden() { return Object.hasOwn(this.attrs, 'hidden'); } set hidden(v) { this.toggleAttribute('hidden', Boolean(v)); }
  get children() { return this.nodes.filter((n) => n instanceof Node); } get firstChild() { return this.nodes[0]; } get lastChild() { return this.nodes.at(-1); }
  get textContent() { return this.nodes.map((n) => (n instanceof Node ? n.textContent : n)).join(''); } set textContent(v) { this.replaceChildren(...(v === '' ? [] : [String(v)])); }
  set innerHTML(v) { this.replaceChildren(); }
  set id(v) { this.attrs.id = v; } get id() { return this.attrs.id ?? ''; }
  setAttribute(k, v) { if (k === 'class') this.className = v; else if (k.startsWith('data-')) this.dataset[camel(k.slice(5))] = String(v); else this.attrs[k] = String(v); }
  getAttribute(k) { return k === 'class' ? this.className : this.attrs[k] ?? null; }
  removeAttribute(k) { delete this.attrs[k]; } hasAttribute(k) { return Object.hasOwn(this.attrs, k); }
  toggleAttribute(k, on = !this.hasAttribute(k)) { if (on) this.attrs[k] = ''; else delete this.attrs[k]; return on; }
  #take(n) { if (n instanceof Node) { n.remove(); n.parent = this; } return n; }
  append(...n) { this.nodes.push(...n.map((x) => this.#take(x))); } prepend(...n) { this.nodes.unshift(...n.map((x) => this.#take(x))); }
  replaceChildren(...n) { for (const c of this.children) c.parent = null; this.nodes = []; this.append(...n); }
  before(...n) { for (const x of n) { this.parent.#take(x); this.parent.nodes.splice(this.parent.nodes.indexOf(this), 0, x); } }
  remove() { if (this.parent) this.parent.nodes = this.parent.nodes.filter((x) => x !== this); this.parent = null; }
  replaceWith(...n) { this.before(...n); this.remove(); }
  addEventListener() {} focus() {} getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 50 }; }
  /** Only what the pieces ask for: a class, a tag, one data attribute, or several of the first two in one string. */
  matches(s) { const at = /^\[data-(\w+)=(\w+)\]$/.exec(s); if (at) return this.dataset[at[1]] === at[2]; return s.split(',').some((one) => { const [, tag, rest] = /^([a-z]*)(.*)$/i.exec(one.trim()); return (!tag || tag === this.tagName) && rest.split('.').filter(Boolean).every((c) => this.names.has(c)); }); }
  querySelectorAll(s) { return this.children.flatMap((c) => [...(c.matches(s) ? [c] : []), ...c.querySelectorAll(s)]); }
  querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
}

export function openPage() {
  console.error = (line, error) => { throw error ?? new Error(line); }; // what guard.js would hide from a player must fail a test
  const document = { documentElement: new Node('html'), createElement: (t) => new Node(t), createElementNS: (_, t) => new Node(t), getElementById: () => null };
  const kept = new Map();
  Object.assign(globalThis, { document, localStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) } });
  return document;
}
const QUIET = new Set(['d', 'x', 'y', 'cx', 'cy', 'viewBox', 'pathLength', 'type']); // drawing: a hidden needle may point anywhere
export function picture(node, depth = 0) {
  if (!(node instanceof Node)) return node === '' ? '' : `${' '.repeat(depth)}"${node}"`;
  if (node.hidden || node.style.display === 'none' || node.attrs.visibility === 'hidden' || node.style.visibility === 'hidden') return '';
  const more = [...Object.entries(node.attrs).filter(([k]) => !QUIET.has(k)), ...Object.entries(node.dataset).filter(([k, v]) => v !== '' && k !== 'key').map(([k, v]) => [`data-${k}`, v]), ...Object.entries(node.style).filter(([k, v]) => v !== '' && k !== 'fontSize').map(([k, v]) => [`style:${k}`, v])].map(([k, v]) => `${k}=${v}`).sort();
  return [`${' '.repeat(depth)}<${node.tagName}.${[...node.names].sort().join('.')}${node.disabled ? ' disabled' : ''} ${more.join(' ')}>`, ...node.nodes.map((n) => picture(n, depth + 1)).filter(Boolean)].join('\n');
}

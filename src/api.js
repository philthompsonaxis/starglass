// What feature modules share with the server. See docs/CONTRACTS.md.

/** Return this from a handler to send a file instead of JSON. Name: plain letters, digits, dots and dashes. body: text, bytes or a stream, which then needs its size. */
export class Download {
  constructor(name, type, body, size = null) {
    if (!/^[\w.-]+$/.test(name)) throw new Error('Bad file name');
    Object.assign(this, { name, type, body, size });
  }
}

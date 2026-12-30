// The connection to the game in one word or two, with the mark that goes beside it.
/** Returns [mark, words]. The mark is a class of .ui-state in ui.css. */
export function gameState({ status, quiet, reading, info }) {
  if (info?.demo && status.state === 'connected' && !quiet) return ['warn', 'Demo'];
  if (status.state === 'connected') return quiet ? ['warn', 'No data from the game'] : ['good', reading?.playing ? 'Live' : 'Connected'];
  return {
    idle: ['', 'Not connected'], connecting: ['', 'Connecting'], retrying: ['warn', 'Waiting for the game'], refused: ['bad', 'Passphrase refused'],
  }[status.state] ?? ['bad', 'Star Glass stopped'];
}

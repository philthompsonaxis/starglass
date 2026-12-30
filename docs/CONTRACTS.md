# How the modules fit together

Plain JavaScript modules, no build step, no framework. Comments say why, in plain English. Text on screen is short and plain.

- **Reading:** see `READING.md`. The server streams it as the `frame` event. Warning limits are in `public/limits.js` only.
- **Money:** a paired device gets the balance, the player's name and the session's money only from `/api/stream?wallet=1`.
  A page asks for that with the function `subscribe()` returns, and only while the balance is on show.
- **Server routes:** a feature exports a factory such as `logbookApi(logbook)` returning `{ 'GET /api/x': (body, url, device, req) => data }` (device: null on the gaming PC).
  A thrown Error becomes a 400 with its message, so messages are written for the user. Return a `Download` (`src/api.js`) for files.
  Routes that read the request themselves go in a second object for `rawApi`: `(req, url) => data`.
  Paired devices can reach only what `REMOTE_API` in `server.js` lists.
- **Page sections:** a feature exports `mountX(host)` which builds everything inside an empty element, and has its own CSS file.
  Game and user text goes in with `textContent`, never as HTML. Reuse `$`, `el`, `set`, `show`, `list`, `post` from `public/shared.js`.
- **Own views:** `public/board.js` is the only list of pieces, sizes and rules, used by the page and the server. It touches no page.
  A saved view is `{ id: 'my-…', rev, name, shape: 'wide'|'tall', pieces: [{ p, s, x, y }] }` under `own` in the setup, and may add `layouts: { shape: pieces }` and `spare`. Use `piecesOf(view)` for what a view contains and `layoutOf(view, shape)` for where it goes. Never rename a piece id: saved views use them. Unknown ids are kept and not drawn.
  `board-view.js` draws one, `builder.js` edits one. `POST /api/views` saves (also from a paired device that has a screen open); `POST /api/views/delete` is for the gaming PC only.
- **Check-up:** link to it with `<a href="#checkup">`. Tests that call `/api/checkup` pass `startServer({ checkupProbes })`, or they ask the real ports. The titles of its checks go into the report, so they never hold private data. `secrets()` in the feature context is only for that report.
- **Checklists:** the rules are in `public/checklist-rules.js`, used by the pages and the server. Never rename a ready-made list, or a name in `CONDITIONS`: saved lists hold them. A list on a board is the piece `view.list.<id>`. Paired devices may only tick and start over.
- **Cockpits:** `setup.all()` gives `screens` (the cockpit in use), `own`, `desk`, `cockpits`, `base` and `active`. Matching, ready-made cockpits and the arrows are in `public/cockpits.js`. Devices get `setup.forDevices()`, without ships. A change may carry `was`, the value the page showed; it is refused when that is no longer so.
- **Backup:** `src/backup-files.js` names every file that goes in. A new file in the data folder that belongs to the player must be added there (`KEPT`, or `mostFor`, `FOLDERS` and `makeBackup` for a folder, and `REPLACED`), or it is lost when moving to another PC. Raise `MARK.version` when an older Star Glass would refuse it or lose something of it. Never put a secret in a listed file: of `config.json` only the setup and the game port go in.
  A restore is applied by `finishRestore()` in `startServer`, after the folder is locked and before anything reads it. Whatever the Windows app reads before that must be read again afterwards, as `screens.reload()` does. `startServer({ backupHooks: { chooseFolder(from), restart() } })` comes from `desktop/main.js`; tests add `firstMs`, `everyMs` and `now`. None of its routes is for paired devices, and nothing of it goes in an event.
- **Closing:** `close()` of a part may return a promise; the server waits for it before it lets go of the data folder.
- **Living cockpit:** the logic is `public/living-rules.js` (no page code) and `public/living.js` draws it. Event `living`: `{ strength, effects, play? }`. Effects stay away while the page has `data-editing`, `data-building` or `data-menu`, or `#screen-panel` is open.
- **Alerts:** `new Alerts(settings, screen)`; the table of alerts is in `public/alerts.js`. Never rename an id: recordings and settings hold them. A player's limit changes `LIMITS` while running, so read limits when they are needed and never copy them. The server picks the one page that speaks (event `speaker`). The words go to PowerShell on its input, never in its command.
- **Commands to the game** are only ever sent by `fire()` from a click handler. `isDangerous` in `format.js` is the only list of commands that need a second press.
  A press carries the newest `stamp` of the `session` event. The server refuses one that is older than three seconds, and every press while readings have stopped. Never send a press again by yourself. In tests: `stampOf(app)` in `test/stamp.js`.
- **Support log:** `console.error(words, error)` is also written to `logs/` (`src/logs.js`), with unknown words taken out. `context.log.line(kind, text)` writes text as it is, so only give it words of our own. Errors of pages go through `public/guard.js`.
- **Update:** `desktop/updater.js` (no Electron in it) and `public/update.js`. A release needs the tag `v<version>` and the file `Star-Glass-Setup-<version>.exe`; GitHub adds the SHA-256 itself, and without it only the releases page is offered. `startServer({ updater })` comes from `desktop/main.js`. Tests give `createUpdater` their own `ask` and `run`: never ask GitHub or run an installer.
- **Files** are written to a `.tmp` and renamed. User data lives in the data folder passed to `startServer`, never in the app folder.
- **Security headers** stay as they are: no inline scripts, no outside hosts.
- **Tests:** `node --test`, one file per feature in `test/`. Use temporary folders. Never touch `%LOCALAPPDATA%\Star Glass`.

// Connection to the game's local gRPC telemetry service.
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';

const PROTO_ROOT = fileURLToPath(new URL('../proto', import.meta.url));

export function loadService() {
  const def = protoLoader.loadSync('sc/game/telemetry/v1/api.proto', {
    includeDirs: [PROTO_ROOT],
    keepCase: true,
    longs: Number, // timestamps, credits and sequence numbers all fit in 2^53
    enums: String,
    defaults: true, // absent `optional` fields stay absent; everything else gets its zero value
    arrays: true,
  });
  return grpc.loadPackageDefinition(def).sc.game.telemetry.v1.GameTelemetryService;
}

const Service = loadService();
const RPC_TIMEOUT_MS = 5000;
const PRESS_TIMEOUT_MS = 2500; // a press that the game has not taken by then is taken back
const ACTIONS_RETRY_MS = 5000;
const RETRY_MIN_MS = 1000;
const RETRY_MAX_MS = 10000;

export function checkPassphrase(input) {
  const p = String(input ?? '').trim();
  if (!p) throw new Error('Enter the passphrase from the game options.');
  if (p.length > 128 || !/^[\x20-\x7e]+$/.test(p)) {
    throw new Error('That is not a valid passphrase. The game uses up to 128 plain characters.');
  }
  return p;
}

function explain(err) {
  switch (err.code) {
    case grpc.status.UNAUTHENTICATED:
      return 'The game refused the passphrase. Copy the current one from the game options.';
    case grpc.status.RESOURCE_EXHAUSTED:
      return 'The game is briefly blocking calls after wrong passphrases. Retrying.';
    case grpc.status.UNAVAILABLE:
    case grpc.status.DEADLINE_EXCEEDED:
      return 'Cannot reach the game. Check that it is running and Game Telemetry is set to Yes.';
    case grpc.status.UNIMPLEMENTED:
      return 'The game does not offer this telemetry version. The app may need an update for this patch.';
    default:
      return `Connection lost: ${err.details || err.message}`;
  }
}

/**
 * Emits:
 *   status  { state: idle|connecting|connected|retrying|refused, message }
 *   frame   TelemetryStreamResponse
 *   actions TriggerableAction[]
 *   press   { action, result }: what became of a press. A status of the game, or OFFLINE, NO_COMMANDS, NOT_OFFERED or NO_ANSWER
 */
export class TelemetryClient extends EventEmitter {
  status = { state: 'idle', message: '' };
  actions = [];
  /** Why the last connection ended, as a name such as UNAVAILABLE. For the check-up; the player reads status.message. */
  problem = null;
  /** The game did not answer when asked for its commands, which is not the same as having none. */
  actionsFailed = false;
  #client = null;
  #timer = null;
  #attempt = 0;
  #run = 0; // bumped by connect/disconnect so callbacks from older connections are ignored
  #auth = null;
  #actionsTimer = null;
  #actionsRetryMs;
  #port = 2942;

  constructor({ actionsRetryMs = ACTIONS_RETRY_MS } = {}) {
    super();
    this.#actionsRetryMs = actionsRetryMs;
  }

  connect(port, passphrase) {
    this.disconnect();
    this.#port = port;
    this.#auth = new grpc.Metadata();
    this.#auth.set('authorization', `Bearer ${passphrase}`);
    this.#attempt = 0;
    this.#dial();
  }

  /** The one in use, also when the player chose not to save it. Only so that the check-up can take it out of its report. */
  get passphrase() { return this.#auth?.get('authorization')[0]?.slice('Bearer '.length) ?? null; }

  disconnect() {
    this.#run++;
    clearTimeout(this.#timer);
    this.#close();
    this.#setStatus('idle', '');
  }

  #close() {
    clearTimeout(this.#actionsTimer);
    this.#client?.close();
    this.#client = null;
    if (this.actions.length) {
      this.actions = [];
      this.emit('actions', this.actions);
    }
  }

  #setStatus(state, message) {
    if (this.status.state === state && this.status.message === message) return;
    this.status = { state, message };
    this.emit('status', this.status);
  }

  #dial() {
    const run = ++this.#run;
    const current = () => run === this.#run;
    if (this.status.state !== 'retrying') this.#setStatus('connecting', '');

    // Loopback only: the service is unencrypted, and telemetry should stay on the player's PC.
    const client = new Service(`127.0.0.1:${this.#port}`, grpc.credentials.createInsecure(), {
      'grpc.enable_http_proxy': 0,
      'grpc.use_local_subchannel_pool': 1,
    });
    this.#client = client;

    let ended = false;
    const end = (err) => {
      if (ended || !current()) return;
      ended = true;
      this.#close();
      this.problem = err ? grpc.status[err.code] ?? 'UNKNOWN' : 'CLOSED';
      if (err?.code === grpc.status.UNAUTHENTICATED) {
        // Retrying a refused passphrase only trips the game's throttle.
        this.#setStatus('refused', explain(err));
        return;
      }
      const delay = Math.min(RETRY_MIN_MS * 2 ** this.#attempt++, RETRY_MAX_MS);
      this.#setStatus('retrying', err ? explain(err) : 'The game closed the connection.');
      this.#timer = setTimeout(() => current() && this.#dial(), delay);
    };

    const stream = client.TelemetryStream({}, this.#auth);
    stream.on('data', (frame) => {
      if (!current() || ended) return;
      if (this.status.state !== 'connected') {
        this.#attempt = 0; this.problem = null;
        this.#setStatus('connected', '');
        this.refreshActions();
      }
      this.emit('frame', frame);
    });
    stream.on('error', end);
    stream.on('end', () => end(null));
  }

  refreshActions() {
    const client = this.#client;
    if (!client) return;
    client.ListTriggerableActions({}, this.#auth, { deadline: Date.now() + RPC_TIMEOUT_MS }, (err, res) => {
      // Controls are optional: a failure here leaves the live feed running.
      if (client !== this.#client) return;
      const before = this.actions.length;
      this.actionsFailed = Boolean(err);
      if (!err) this.actions = res.actions;
      if (before || this.actions.length) this.emit('actions', this.actions);
      // Empty while the game is loading or Game Telemetry Actions is on No. Both can change without a new connection.
      clearTimeout(this.#actionsTimer);
      if (!this.actions.length) this.#actionsTimer = setTimeout(() => this.refreshActions(), this.#actionsRetryMs);
    });
  }

  trigger(actionName, holdMs = 0) {
    return new Promise((resolve, reject) => {
      const told = (result) => this.emit('press', { action: actionName, result });
      const refuse = (result, words) => { told(result); reject(new Error(words)); };
      if (!this.#client || this.status.state !== 'connected') return refuse('OFFLINE', 'Not connected to the game.');
      const known = this.actions.find((a) => a.action_name === actionName);
      if (!this.actions.length) return refuse('NO_COMMANDS', 'Set Game Telemetry Actions to Yes in the game options.');
      if (!known) return refuse('NOT_OFFERED', 'The game does not offer this action.');
      const req = { action_name: actionName };
      if (holdMs && known.holdable) req.hold_ms = Math.min(Math.max(holdMs, 0), 10000);
      this.#client.TriggerGameAction(req, this.#auth, { deadline: Date.now() + PRESS_TIMEOUT_MS }, (err, res) => {
        if (err) return refuse('NO_ANSWER', err.code === grpc.status.DEADLINE_EXCEEDED ? 'No answer from the game' : explain(err));
        told(res.status.replace('TRIGGER_GAME_ACTION_STATUS_', '')); resolve(res);
      });
    });
  }
}

// Everybody else in the city: finds a line to them, sends where we are, and keeps a smooth track of each.
import {Events} from '../core/events.js';
import {room, socket, windows} from './lines.js';
import {checkState, Track, VERSION} from './wire.js';

const BUSY = .11, CALM = 4; // seconds between two messages while moving and while nothing changes
export const MOST = 40; // others that are shown; the rest are too many for any computer

export class Party extends Events {
  constructor({clock, claude = globalThis.claude, server = null}) {
    super();
    Object.assign(this, {clock, claude, server});
    this.others = new Map(); // id -> {id, name, code, state, track, since}
    this.muted = new Set();
    this.kind = 'alone'; // or 'room', 'socket', 'windows'
    this.line = null;
    this.sent = {at: -Infinity, text: ''};
  }

  /** Looks for others. Resolves to the kind of line that was found. */
  async open() {
    const how = {onPeers: list => this.hear(list), onDown: () => { this.hear([]); this.tell('line', this.kind = 'alone'); }};
    this.line = (this.server && await socket(this.server, {...how, onDown: () => {}})) || await room(this.claude, how) || windows(how);
    this.kind = this.line?.kind ?? 'alone';
    this.tell('line', this.kind);
    return this.kind;
  }

  hear(list) {
    const now = this.clock.time, here = new Set();
    for (const {id, state: raw} of list.slice(0, 300)) {
      const state = checkState(raw);
      if (!state) continue;
      let one = this.others.get(id);
      if (!one) {
        if (this.others.size >= MOST) continue;
        this.others.set(id, one = {id, track: new Track(), since: now, said: state.y?.t ?? 0, raw: null});
        here.add(id);
        Object.assign(one, {state, name: state.n, code: state.c, raw});
        one.track.push(state, now);
        this.tell('join', one);
        continue;
      }
      here.add(id);
      if (one.raw === raw) continue;
      const before = one.state;
      Object.assign(one, {state, name: state.n, code: state.c, raw});
      one.track.push(state, now);
      if (before.c !== state.c) this.tell('look', one);
      if (state.y && state.y.t > one.said) { one.said = state.y.t; if (!this.muted.has(id)) this.tell('say', {who: one, text: state.y.x}); }
    }
    for (const [id, one] of this.others) if (!here.has(id)) { this.others.delete(id); this.tell('leave', one); }
  }

  /** Call every frame with our own state (without v and t); sends it when it is time. */
  send(state) {
    if (!this.line) return;
    const now = this.clock.time, text = JSON.stringify(state), since = now - this.sent.at;
    if (since < BUSY || text === this.sent.text && since < CALM) return;
    const checked = checkState({...state, v: VERSION, t: now});
    if (!checked) return;
    this.sent = {at: now, text};
    this.line.send(checked);
  }

  close() { this.line?.close(); this.line = null; this.hear([]); }
}

// Everybody else in the city: finds a line to them, sends where we are, and keeps a smooth track of each.
import {Events} from '../core/events.js';
import {address, room, socket, windows} from './lines.js';
import {checkState, glance, NOBODY, Track, VERSION} from './wire.js';

const BUSY = .11, CALM = 4; // seconds between two messages while moving and while nothing changes
export const MOST = 40; // others that are shown, the nearest ones; the rest are too many for any computer
const KNOWN = 300; // others that are listened to at all
const WORDS = {burst: 5, every: 1.5}, LOOKS = {burst: 2, every: 8}, NAMES = {burst: 2, every: 20}, DOOR = {burst: 4, every: 5}; // how many sayings, changes of clothes, new names, comings and goings at once, and seconds for each more
const SETTLED = 2; // seconds after which whoever turns up has just come, and was not there before us

/** A function that says whether something may happen once more now. */
const allowance = ({burst, every}, since) => { let left = burst; return now => { left = Math.min(burst, left + (now - since) / every); since = now; if (left < 1) return false; left--; return true; }; };

export class Party extends Events {
  /** server: address of a server of one's own; at: () => {x, z}, where we are. */
  constructor({clock, claude = globalThis.claude, server = null, at = () => ({x: 0, z: 0})}) {
    super();
    Object.assign(this, {clock, claude, server, at});
    this.others = new Map(); // id -> {id, name, code, state, track, since, words: {text, t} | null}
    this.known = new Map(); // id -> {raw, state} of everybody, also of those too far away to be shown
    this.guests = new Map(); // id -> {raw, state} of those who live on this page and are shown like players: agent/boss.js
    this.muted = new Set(); // whose words are not wanted
    this.hidden = new Set(); // who is not wanted at all
    this.unwanted = new Map(); // id -> what the name of a muted or hidden one looks like
    this.deaf = false; // true: nobody's words are wanted
    this.me = null; // our own id for the others, where the line knows it
    this.name = ''; // our own name
    this.kind = 'alone'; // or 'room', 'socket', 'windows'
    this.live = false; // whether the line works at this moment
    this.looking = false; // whether a line is still being looked for
    this.line = null;
    this.sent = {at: -Infinity, text: ''};
    this.since = Infinity; // when the line opened
    this.door = allowance(DOOR, clock.time);
  }

  /** Tells 'line' with the kind whenever something about the line changed. */
  change(state) { Object.assign(this, state); this.tell('line', this.kind); }

  /** Looks for others. Resolves to the kind of line that was found. */
  async open() {
    const {claude} = this, own = this.turn = {}, still = () => this.turn === own; // closed meanwhile
    const how = {onPeers: (list, me = null) => { if (still()) { this.me = me; this.hear(list); } }, onOpen: live => { if (still() && live !== this.live) { this.since = live ? this.clock.time : Infinity; this.change({live}); } }};
    const url = this.server && address(this.server);
    this.change({looking: true});
    let line = url ? socket(url, how) : null;
    // A room that is taken away for good: what is left are other windows here.
    if (!line && claude) line = await room(claude, {...how, onDown: () => { if (!still()) return; Object.assign(this, {live: false, since: Infinity}); this.hear([]); this.use(windows(how)); }});
    if (!still()) { line?.close(); return this.kind; }
    this.use(line ?? windows(how));
    return this.kind;
  }
  use(line) { this.sent = {at: -Infinity, text: ''}; this.change({line, kind: line?.kind ?? 'alone', looking: false}); }

  /** Host of the server that is in use, or null. */
  get where() { return this.line?.where ?? null; }

  hear(list) {
    const now = this.clock.time, here = new Set(), fresh = [], gone = [], {known, others, hidden} = this;
    for (const [id, entry] of this.guests) { here.add(id); known.set(id, entry); }
    for (const one of list.slice(0, KNOWN)) {
      const {id, state: raw} = one ?? {}; if (typeof id !== 'string' || here.has(id)) continue; // the same one twice
      const old = known.get(id), same = old && old.raw === raw, state = same ? old.state : checkState(raw);
      if (!state) continue;
      here.add(id);
      if (!same) known.set(id, {raw, state});
      if (!old) { fresh.push(id); if (this.unwanted.size) this.recall(id, state); }
    }
    for (const id of known.keys()) if (!here.has(id)) { const {name} = others.get(id) ?? {}; known.delete(id); if (name && !hidden.has(id)) gone.push({id, name}); }
    const shown = this.nearest(hidden);
    for (const [id, one] of others) if (!shown.has(id)) { others.delete(id); this.tell('leave', one); }
    for (const id of shown) this.follow(id, known.get(id), now);
    if (now - this.since < SETTLED) return; // these were there before us, or the line is gone (since: Infinity) and not they
    for (const id of fresh) if (others.has(id) && this.door(now)) this.tell('came', others.get(id));
    for (const one of gone) if (this.door(now)) this.tell('went', one);
  }

  /** Those who are shown and are real people: not who lives on this page. */
  get players() { return [...this.others.values()].filter(o => !o.guest); }

  /** Somebody who lives on this page, shown like a player, at once and without a line. state: as for send(); null: they are gone. Nobody else hears of them. */
  host(id, state) {
    const {guests, known, others, clock: {time: now}} = this, checked = state && checkState({...state, v: VERSION, t: now});
    if (!checked) { if (guests.delete(id)) { known.delete(id); const one = others.get(id); if (one) { others.delete(id); this.tell('leave', one); } } return; }
    const entry = {raw: checked, state: checked}; guests.set(id, entry); known.set(id, entry);
    if (!this.hidden.has(id)) this.follow(id, entry, now);
  }

  /** Ids of those to be shown. Whoever is shown already stays a little longer, so that nobody comes and goes on the border. */
  nearest(hidden) {
    const list = [...this.known.keys()].filter(id => !hidden.has(id));
    if (list.length <= MOST) return new Set(list);
    const {x, z} = this.at(), far = id => { const {p} = this.known.get(id).state; return Math.hypot(p[0] - x, p[2] - z) * (this.others.has(id) ? .8 : 1); };
    return new Set(list.map(id => ({id, far: far(id)})).sort((a, b) => a.far - b.far).slice(0, MOST).map(o => o.id));
  }

  follow(id, {raw, state}, now) {
    let one = this.others.get(id);
    if (one?.raw === raw) return;
    const fresh = !one;
    if (fresh) this.others.set(id, one = {id, guest: this.guests.has(id), track: new Track(this.guests.has(id) ? 0 : null), since: now, said: state.y?.t ?? 0, may: {talk: allowance(WORDS, now), dress: allowance(LOOKS, now), rename: allowance(NAMES, now)}, code: state.c, words: null});
    Object.assign(one, {raw, state, heard: now});
    if (state.n !== one.called && one.may.rename(now)) { one.called = state.n; this.call(one); }
    one.track.push(state, now);
    if (fresh) { this.tell('join', one); return; }
    if (state.c !== one.code && one.may.dress(now)) { one.code = state.c; this.tell('look', one); } // each new look is work for everybody
    if (state.y && state.y.t !== one.said) {
      one.said = state.y.t;
      if (!one.may.talk(now) || this.deaf || this.muted.has(id)) return;
      one.words = {text: state.y.x, t: now};
      this.tell('say', {who: one, text: state.y.x});
    }
  }

  /** Two people with names that look alike: whoever came later has a number behind it, so that nobody passes for somebody else, or for us. */
  call(one) {
    const key = glance(one.called), taken = new Set(this.name && glance(this.name) === key ? [1] : []);
    for (const o of this.others.values()) if (o !== one && o.number && glance(o.called) === key) taken.add(o.number);
    one.number = 1; while (taken.has(one.number)) one.number++;
    one.name = one.number > 1 ? `${one.called} (${one.number})` : one.called;
  }

  /** Whoever was muted or hidden, left and comes back under the same name has a new id but is still not wanted. */
  recall(id, {n}) {
    const like = glance(n);
    for (const [old, name] of [...this.unwanted]) if (old !== id && name === like && !this.known.has(old)) { for (const set of [this.muted, this.hidden]) if (set.has(old)) set.add(id); this.unwanted.set(id, like); }
  }
  remember(id) {
    const {n} = this.known.get(id)?.state ?? {};
    if (!this.muted.has(id) && !this.hidden.has(id)) this.unwanted.delete(id);
    else if (n && n !== NOBODY) this.unwanted.set(id, glance(n)); // whoever has no name is not like everybody else without one
  }

  /** Not hearing somebody, or neither hearing nor seeing them, until this page is closed. */
  mute(id, on = true) { if (on) this.muted.add(id); else this.muted.delete(id); this.remember(id); const one = this.others.get(id); if (on && one) one.words = null; this.tell('muted', id); }
  hide(id, on = true) {
    if (on) this.hidden.add(id); else this.hidden.delete(id);
    this.remember(id);
    const one = this.others.get(id);
    if (on && one) { this.others.delete(id); this.tell('leave', one); }
    if (!on && this.known.has(id)) this.follow(id, this.known.get(id), this.clock.time);
  }

  /** Call every frame with our own state (without v and t); sends it when it is time: less often when there are many. */
  send(state) {
    if (!this.line) return;
    const now = this.clock.time, text = JSON.stringify(state), since = now - this.sent.at, crowd = Math.max(0, this.known.size - 8);
    if (since >= 0 && (since < BUSY + Math.min(.14, crowd * .005) || text === this.sent.text && since < CALM)) return;
    const checked = checkState({...state, v: VERSION, t: now});
    if (!checked) return;
    if (checked.n !== this.name) { this.name = checked.n; for (const one of this.others.values()) this.call(one); }
    this.sent = {at: now, text};
    this.line.send(checked);
  }

  close() { this.turn = null; this.line?.close(); Object.assign(this, {line: null, since: Infinity}); this.known.clear(); this.hear([]); this.change({kind: 'alone', live: false, looking: false}); }
}

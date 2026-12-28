// The player: what they are doing now (one mode at a time), what is within reach, and what others are told about it.
import {Choose} from './modes/choose.js';
import {Walk} from './modes/walk.js';
import {GESTURES} from './gestures.js';
import {Input} from './input.js';
import {View} from './view.js';
import {Walker} from './walker.js';

const REACH = 2.1;

export class Play {
  constructor(city) {
    Object.assign(this, {city, input: new Input(city.canvas), view: new View(city), walker: new Walker(city.solids, {sea: city.plan.sea}), modes: {choose: Choose, walk: Walk}, mode: null, state: null, providers: new Set(), offer: null, doing: null, said: null, left: null, name: '', wait: 0});
  }

  init() {
    const {spawn, places} = this.city.plan, [x, z] = spawn, look = places.find(p => p.id === 'fountain').look;
    this.walker.put(x, z, Math.atan2(look[0] - x, look[1] - z));
    this.input.on('press', name => this.press(name));
    this.go('choose');
  }

  /** The player's own person (people/player.js), once there is one. */
  get body() { return this.city.people?.me ?? null; }
  /** Where the player is: {x, y, z}. */
  get at() { return this.mode?.at ?? this.walker.at; }
  get heading() { return this.mode?.heading ?? this.walker.heading; }

  /**
   * Changes what the player is doing: 'walk', 'sit', 'drive' ... A mode is a class: constructor(play, detail), enter(), update(dt, keys), leave(), press(name) -> true when used,
   * tell() -> what others need to know ({a: ...}), at, heading, reaches (whether offers are shown), busy (true while it cannot be left).
   */
  go(name, detail = {}) {
    const Mode = this.modes[name]; if (!Mode) return false;
    const before = this.state, next = new Mode(this, detail);
    if (next.may?.() === false) return false;
    this.mode?.leave?.(name);
    this.mode = next; this.state = name;
    next.enter?.(before);
    this.setOffer(null);
    this.city.tell('state', {state: name, before});
    return true;
  }

  press(name) {
    if (this.mode?.press?.(name)) return;
    if (name === 'act') { if (this.offer) this.take(this.offer); return; }
    const n = /^gesture(\d)$/.exec(name)?.[1];
    if (n) { const list = GESTURES.slice(0, 9); if (list[n - 1]) this.gesture(list[n - 1].id); return; }
    this.city.tell('key', name); // map, chat, menu, photo, places, gestures, view: for the interface
  }

  take(offer) { this.setOffer(null); this.wait = .4; offer.act(); this.city.tell('took', offer); }
  setOffer(offer) { if (offer?.id === this.offer?.id && offer?.verb === this.offer?.verb) return; this.offer = offer; this.city.tell('offer', offer); }

  /** One of gestures.js, on foot. */
  gesture(id) {
    const g = GESTURES.find(g => g.id === id), {body} = this;
    if (!g || !body?.mover || this.state !== 'walk') return false;
    const ok = g.over ? body.mover.gesture(g.over) : body.mover.act(g.clip, {once: !g.stay});
    if (!ok) { body.learn?.([g.clip]); return false; }
    this.doing = {i: id, t: this.city.clock.time};
    this.city.tell('gesture', g);
    return true;
  }
  say(text) { this.said = {x: text, t: this.city.clock.time}; this.city.tell('said', text); }

  /** To another place in the town, on foot. Resolves when everything there is built. */
  async travel([x, z], heading = 0) {
    this.city.tell('travel', true);
    try {
      if (this.state !== 'walk') this.go('walk');
      this.walker.put(x, z, heading);
      await this.city.world?.arrive?.({x, z});
      this.walker.put(x, z, heading); // houses stand now
      this.view.around = heading; this.view.up = .16; this.view.cut();
      this.city.tell('arrived', this.walker.at);
    } finally { this.city.tell('travel', false); }
  }

  update(dt) {
    const {input, view, mode, city} = this, keys = input.read(dt);
    this.keys = keys;
    if (!mode?.still) view.look(keys.look, keys.zoom);
    mode?.update(dt, keys);
    this.wait -= dt;
    if (this.wait <= 0) { this.wait = .12; this.setOffer(this.mode?.reaches ? this.best() : null); }
    if (this.doing && city.clock.time - this.doing.t > 20) this.doing = null;
    if (this.name && this.state !== 'choose') city.party?.send(this.report());
  }

  /** The nearest thing one can do something with, those in front first. */
  best() {
    const {at, heading} = this; let best = null, least = Infinity;
    for (const give of this.providers) for (const o of give(at, heading) ?? []) {
      const dx = o.at[0] - at.x, dz = o.at.at(-1) - at.z, far = Math.hypot(dx, dz), reach = o.reach ?? REACH; if (far > reach) continue;
      const ahead = far < .3 ? 1 : (dx * Math.sin(heading) + dz * Math.cos(heading)) / far, cost = far / reach - ahead * .5 - (o.first ? 1 : 0);
      if (cost < least) { least = cost; best = o; }
    }
    return best;
  }

  /** What others hear of us, see net/wire.js. */
  report() {
    const {x, y, z} = this.at, own = this.mode?.tell?.() ?? {};
    return {n: this.name, c: this.body?.code ?? null, p: [x, y, z], h: this.heading, m: 'walk', s: 0, ...(this.doing && {g: this.doing}), ...(this.said && {y: this.said}), ...(this.left && {w: this.left}), ...own};
  }

  dispose() { this.mode?.leave?.(null); this.input.dispose(); }
}

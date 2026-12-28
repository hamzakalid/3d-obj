// The player: what they are doing now (one mode at a time), what is within reach, and what others are told about it.
import {Choose} from './modes/choose.js';
import {Sit, seats} from './modes/sit.js';
import {Walk} from './modes/walk.js';
import {Wheel, boards} from './modes/wheel.js';
import {Balls} from './balls.js';
import {Company} from './company.js';
import {Fight} from './fight-player.js';
import {GESTURES, gestureOf} from './gestures.js';
import {Input} from './input.js';
import {recall, remember} from './memory.js';
import {Photos} from './photos.js';
import {Tasks} from './tasks/tasks.js';
import {View} from './view.js';
import {Walker} from './walker.js';

const REACH = 2.1, FIND = 15, DIP = .28; // metres: of offers, and from which a place counts as found; seconds in which the picture grows dark
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = d => Math.atan2(Math.sin(d), Math.cos(d)), soft = (k, dt) => 1 - Math.exp(-k * dt);

export class Play {
  constructor(city) {
    const {land, sea} = city.plan, water = (x, z) => (land.toLake(x, z) > -6 ? land.lakeLevel : sea);
    Object.assign(this, {city, input: new Input(city.canvas), view: new View(city), walker: new Walker(city.solids, {water}), modes: {choose: Choose, walk: Walk, sit: Sit, wheel: Wheel}, mode: null, state: null, providers: new Set(), gestures: GESTURES, offer: null, doing: null, said: null, left: null, name: '',
      pace: 'walk', around: [], eyes: null, regarded: null, dark: null, toCamera: false, found: new Set((recall().found ?? []).filter(id => city.plan.places.some(p => p.id === id))), wait: 0, look: 0});
    this.photo = new Photos(this);
    this.company = new Company(this);
    this.balls = new Balls(this);
    this.tasks = new Tasks(this);
    this.fight = new Fight(this);
  }

  init() {
    const {spawn, places} = this.city.plan, [x, z] = spawn, look = places.find(p => p.id === 'fountain').look;
    this.walker.put(x, z, Math.atan2(look[0] - x, look[1] - z));
    this.input.on('press', name => this.press(name));
    this.providers.add(seats(this)); this.providers.add(boards(this)); this.providers.add((at, heading) => this.company.offers(at, heading)); this.providers.add(at => this.tasks.offers(at)); this.providers.add(at => this.balls.offers(at));
    this.go('choose');
  }

  /** The player's own person (people/player.js), once there is one. */
  get body() { return this.city.people?.me ?? null; }
  /** Where the player is: {x, y, z}. */
  get at() { return this.mode?.at ?? this.walker.at; }
  get heading() { return this.mode?.heading ?? this.walker.heading; }
  get task() { return this.tasks.shown; }

  /** Speeds in metres a second at which the feet of this person stay where they are put down. */
  get paces() {
    const m = this.body?.mover, of = (id, least, most, much = 1) => clamp((m?.paceOf(id) ?? least) * much, least, most);
    return {walk: of(m?.walk ?? 'walk', 1.35, 1.6, 1.42), jog: of('jog', 3, 3.4), run: of('run', 4.3, 5, 1.08)};
  }

  /**
   * Changes what the player is doing: 'walk', 'sit', 'drive' ... A mode is a class: constructor(play, detail), enter(), update(dt, keys), leave(), press(name) -> true when used,
   * tell() -> what others need to know ({a: ...}), at, heading, reaches (whether offers are shown), out ({verb} for the button that ends it), still (turns the view itself).
   */
  go(name, detail = {}) {
    const Mode = this.modes[name]; if (!Mode) return false;
    const before = this.state, next = new Mode(this, detail);
    if (next.may?.() === false) return false;
    if (this.under) this.unlay();
    this.mode?.leave?.(name);
    this.mode = next; this.state = name; this.view.passing = true;
    next.enter?.(before);
    this.setOffer(null);
    this.city.tell('state', {state: name, before});
    return true;
  }
  /** A mode over another one, which goes on below it: for pictures. */
  lay(name, mode) { const before = this.state; this.under = {mode: this.mode, state: before}; this.mode = mode; this.state = name; this.setOffer(null); this.city.tell('state', {state: name, before}); }
  unlay() { const {mode, under, state} = this; if (!under) return; this.under = null; Object.assign(this, under); mode.leave?.(under.state); this.city.tell('state', {state: this.state, before: state}); }

  press(name) {
    if (name === 'close') { this.city.tell('key', name); return; } // a window is open, and there are only the buttons of a gamepad
    if (this.fight.press(name) || this.mode?.press?.(name)) return;
    if (name === 'act') { if (this.offer) this.take(this.offer); return; }
    if (name === 'photo') { this.photo.open(); return; }
    if (name === 'view') { this.view.cycle(); return; }
    if (name === 'pace') { this.pace = this.pace === 'walk' ? 'jog' : 'walk'; this.city.tell('pace', this.pace); return; }
    const n = /^gesture(\d)$/.exec(name)?.[1];
    if (n) { if (GESTURES[n - 1]) this.gesture(GESTURES[n - 1].id); return; }
    this.city.tell('key', name); // map, chat, menu, places, gestures: for the interface
  }

  take(offer) { this.setOffer(null); this.wait = .4; offer.act(); this.city.tell('took', offer); }
  setOffer(offer) { if (offer?.id === this.offer?.id && offer?.verb === this.offer?.verb) { this.offer = offer; return; } this.offer = offer; this.city.tell('offer', offer); }

  /** One of gestures.js, on foot, or with the arms while sitting. The same one again ends what would go on. The first time it may have to be fetched, and begins when it is there. */
  gesture(id, {late = false, since = null} = {}) {
    const g = gestureOf(id), {body, state, city: {clock}} = this, sits = state === 'sit' || state === 'wheel', {mover} = body ?? {};
    if (state === 'photo') { this.photo.set({gesture: this.photo.now.gesture === id ? null : id}); return true; }
    if (!g || !mover || state !== 'walk' && !(sits && g.over)) return false;
    if (g.stay && this.doing?.i === id) { this.rest(); return true; }
    const ok = g.over ? mover.gesture(g.over) : mover.act(g.clip, {once: !g.stay});
    if (!ok) { if (!late) { this.wish = id; body.learn([mover.name(g.clip)])?.then(() => { if (this.wish === id && !this.doing) this.gesture(id, {late: true, since}); }, () => {}); } return false; }
    this.wish = null;
    this.doing = {i: id, t: since ?? clock.time, until: g.stay ? Infinity : clock.time + (mover.clip(g.clip)?.duration ?? 2), whole: !g.over};
    this.city.tell('gesture', g);
    return true;
  }
  rest() { const {body, doing} = this; if (!doing) return; if (doing.whole) body.mover.stop(); else body.mover.quiet(); this.doing = null; }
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
  /** To a place of the plan that was found before. */
  async visit(id) { const place = this.city.plan.places.find(p => p.id === id); if (!place || !this.found.has(id)) return false; const {at, look} = place; await this.travel(at, Math.atan2(look[0] - at[0], look[1] - at[1])); return true; }
  /** For whoever is stuck. */
  free() { if (this.state !== 'walk') this.go('walk'); this.walker.free(); this.view.cut(); }

  /** Dark for a moment, and something else when it is light again: for what cannot be shown in one go. */
  dip(then) { this.dark ??= {time: 0, then}; }
  blink(dt) {
    const {dark, city: {canvas}} = this; if (!dark) return;
    dark.time += dt;
    if (dark.time >= DIP && dark.then) { dark.then(); dark.then = null; this.view.cut(); }
    const light = dark.time < DIP ? 1 - dark.time / DIP : Math.min(1, dark.time / DIP - 1.2); // a little longer dark than one frame
    canvas.style.filter = light < 1 ? `brightness(${Math.max(0, light).toFixed(3)})` : '';
    if (light >= 1) this.dark = null;
  }

  update(dt) {
    const {input, view, city} = this, keys = input.read(dt);
    this.keys = keys;
    this.blink(dt);
    this.photo.prepare();
    this.surround();
    this.see(dt);
    if (!this.mode?.still) view.look(keys.look, keys.zoom);
    this.mode?.update(dt, keys);
    view.clear();
    this.balls.update(dt); this.tasks.update(dt); this.company.update(dt);
    this.fight.update(dt);
    this.wait -= dt;
    if (this.wait <= 0) { this.wait = .12; this.setOffer(this.mode?.reaches ? this.best() : null); this.discover(); }
    const {doing, body} = this;
    if (doing && (city.clock.time > doing.until || doing.whole && body.mover.state !== 'act')) this.doing = null;
    if (this.name && this.state !== 'choose') city.party?.send(this.report());
  }

  /** Who and what moves close by: not to be walked through, and not to be in the picture. */
  surround() {
    const {city: {people, traffic}, at, around} = this, add = (p, r) => { if (p && !p.hidden && Math.abs(p.x - at.x) < 8 && Math.abs(p.z - at.z) < 8 && Math.abs((p.y ?? at.y) - at.y) < 2) around.push({x: p.x, y: p.y, z: p.z, r, person: p, still: Math.abs(p.mover?.speed ?? 0) < .3}); };
    around.length = 0;
    for (const p of people?.passers?.people ?? []) if (p.shown) add(p.shown, .2);
    for (const {like} of people?.seen?.values() ?? []) add(like.person, .2);
    for (const c of traffic?.moving ?? []) if (c.long && Math.abs(c.x - at.x) < 14 && Math.abs(c.z - at.z) < 14) around.push(c);
  }

  /** Where the player's own eyes are: with the head, but not with every nod of it. */
  see(dt) {
    const {body, at} = this, head = body?.human?.rig?.byName.get('head'); if (!head || !body.human.figure) { this.eyes = null; return; }
    const e = head.matrixWorld.elements, now = {x: e[12] - body.x, y: e[13] - body.y + .085, z: e[14] - body.z}, k = this.gaze && this.view.settled ? soft(9, dt) : 1, g = this.gaze ??= now;
    for (const n of ['x', 'y', 'z']) g[n] += (now[n] - g[n]) * k;
    this.eyes = {x: at.x + g.x + Math.sin(this.view.around) * .11, y: at.y + g.y, z: at.z + g.z + Math.cos(this.view.around) * .11};
  }

  /** Turns the head: to somebody one greets, else softly to where the camera looks, as far as a neck goes. */
  gazeTo(dt, heading, free = true) {
    const {body, view, regarded} = this; if (!body) return;
    if (this.toCamera) { this.gazeAt(dt, this.city.camera.position); return; } // for a picture
    if (regarded) { regarded.left -= dt; const {person} = regarded; if (regarded.left > 0 && free) { this.gazeAt(dt, {x: person.x, y: person.y + 1.5, z: person.z}); return; } this.regarded = null; }
    const d = wrap(view.around - heading), goal = free && Math.abs(d) < 1.9 ? clamp(d, -.9, .9) : 0;
    body.look += (goal - body.look) * soft(5, dt); body.tilt += (0 - body.tilt) * soft(5, dt);
  }
  /** Turns the head to a point in the world. */
  gazeAt(dt, {x, y, z}) {
    const {body} = this, d = wrap(Math.atan2(x - body.x, z - body.z) - body.heading), up = Math.atan2(y - body.y - 1.55, Math.max(.3, Math.hypot(x - body.x, z - body.z)));
    body.look += ((Math.abs(d) < 2.2 ? clamp(d, -1.15, 1.15) : 0) - body.look) * soft(7, dt); body.tilt += (clamp(-up, -.5, .4) - body.tilt) * soft(7, dt);
  }
  /** Looks at somebody for a moment. */
  regard(person, seconds) { this.regarded = {person, left: seconds}; }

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

  /** The place of the plan that one is at, or null. */
  placeHere(r = FIND) { const {x, z} = this.at; return this.city.plan.places.find(({at}) => Math.hypot(at[0] - x, at[1] - z) < r) ?? null; }
  discover() {
    if (this.state === 'choose') return;
    const place = this.placeHere(); if (!place || this.found.has(place.id)) return;
    this.found.add(place.id); remember({found: [...this.found]});
    this.city.tell('found', place);
  }

  /** What others hear of us, see net/wire.js. */
  report() {
    const {x, y, z} = this.at, own = this.mode?.tell?.() ?? {}, {doing} = this;
    return {n: this.name, c: this.body?.code ?? null, p: [x, y, z], h: this.heading, m: 'walk', s: 0, ...(doing && {g: {i: doing.i, t: doing.t}}), ...(this.said && {y: this.said}), ...(this.left && {w: this.left}), ...this.balls.tell(), ...own};
  }

  dispose() { this.mode?.leave?.(null); this.fight.dispose(); this.tasks.dispose(); this.balls.dispose(); this.input.dispose(); }
}

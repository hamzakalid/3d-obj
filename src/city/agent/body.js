// The body of the boss, without any picture: where he stands, how he walks, runs, drives and sits. He is told where to go by generators (deeds.js) that are asked once a frame;
// what comes out is a state as other players send it (net/wire.js), so that everything that shows players shows him too.
import {Walker} from '../play/walker.js';
import {Handling} from '../traffic/handling.js';
import {around, Follow, tidy} from './routes.js';

export const PACE = {walk: 1.55, brisk: 2.1, run: 4.7};
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const LINE = 140, READ = [1.6, .055]; // letters of one saying; seconds that it stays, and for each letter more
const SOFT = 6; // metres a second, a second, that he brakes with before a bend

/** Long words in pieces that fit over a head, cut where one breathes. */
export function pieces(text, most = LINE) {
  const out = []; let left = String(text).trim();
  while (left.length > most) { const part = left.slice(0, most), at = Math.max(part.lastIndexOf('. '), part.lastIndexOf('! '), part.lastIndexOf('? '), part.lastIndexOf('؟ '), part.lastIndexOf('، '), part.lastIndexOf(', ')), cut = at > most * .4 ? at + 1 : part.lastIndexOf(' ') > 20 ? part.lastIndexOf(' ') : most; out.push(left.slice(0, cut).trim()); left = left.slice(cut).trim(); }
  if (left) out.push(left);
  return out.slice(0, 5);
}

export class Body {
  /** ways: routes.js; name, code: how he is called and what he looks like. */
  constructor(city, {id, name, code, ways}) {
    const {land, sea} = city.plan;
    Object.assign(this, {city, id, name, code, ways, walker: new Walker(city.solids, {water: (x, z) => (land.toLake(x, z) > -6 ? land.lakeLevel : sea)}), mode: 'walk', way: null, fast: 0, face: null, show: null, said: null, words: [], quiet: 0, car: null, handling: null, since: 0, left: null, seat: null, hands: {gas: 0, brake: 0, x: 0, hand: false}, near: []});
  }
  put(x, z, heading) { this.walker.put(x, z, heading); }

  get at() { return this.mode === 'drive' ? this.handling : this.mode === 'sit' ? this.spot : this.walker.at; }
  get heading() { return this.mode === 'drive' ? this.handling.heading : this.mode === 'sit' ? this.seat.heading : this.walker.heading; }
  get speed() { return this.mode === 'drive' ? Math.abs(this.handling.speed) : this.mode === 'sit' ? 0 : Math.max(0, this.walker.pace); }
  get now() { return this.city.clock.time; }

  // ---- once a frame

  step(dt) {
    this.speak(dt);
    if (this.mode === 'drive') { this.roll(dt); return; }
    if (this.mode === 'sit') return;
    const {walker, city: {people, traffic, play}} = this, {at, among} = walker; among.length = 0;
    const add = (p, r) => { if (Math.abs(p.x - at.x) < 4 && Math.abs(p.z - at.z) < 4) among.push({x: p.x, z: p.z, r}); };
    for (const p of people?.passers?.people ?? []) if (p.doing !== 'down') add(p, .24);
    if (play && ['walk', 'sit', 'photo'].includes(play.state)) add(play.at, .26);
    for (const c of traffic?.moving ?? []) if (c.long && Math.abs(c.x - at.x) < 12 && Math.abs(c.z - at.z) < 12) among.push(c);
    const turn = this.way === null && this.face !== null && Math.abs(wrap(this.face - walker.heading)) > .06;
    walker.update(dt, turn ? this.face : this.way, turn ? .06 : this.fast);
  }
  /** Out loud, one piece after the other. */
  speak(dt) {
    if ((this.quiet -= dt) > 0 || !this.words.length) return;
    const x = this.words.shift(); this.said = {x, t: this.now}; this.quiet = Math.max(1.55, READ[0] + x.length * READ[1]);
  }
  say(text) { if (text) this.words.push(...pieces(text)); if (this.words.length > 6) this.words.splice(0, this.words.length - 6); }

  /** What everybody is to see of him. */
  tell() {
    const {mode, walker, show, said, left, car, handling: h} = this, base = {n: this.name, c: this.code, ...(show && {g: show}), ...(said && {y: said}), ...(left && {w: left})};
    if (mode === 'drive') return {...base, p: [h.x, h.y, h.z], h: h.heading, m: 'drive', s: Math.abs(h.speed), a: {k: 'car', i: car.id, l: car.model, f: car.color, r: clamp(h.steer / .62, -1, 1), b: this.hands.brake > .05 || this.hands.hand ? 1 : 0, t: this.since}};
    if (mode === 'sit') return {...base, p: [this.spot.x, this.spot.y, this.spot.z], h: this.seat.heading, m: 'sit', s: 0, a: {k: 'seat', i: this.seat.id}};
    return {...base, p: [walker.at.x, walker.at.y, walker.at.z], h: walker.heading, m: walker.standing ? 'walk' : 'air', s: Math.max(0, walker.pace)};
  }

  // ---- things that take a while: const dt = yield, until they are done

  /** Shows a gesture (play/gestures.js) from now on; null: no more. */
  play(id) { this.show = id ? {i: id, t: this.now} : null; }
  *wait(seconds, look = null) { for (let t = 0; t < seconds;) { this.halt(look?.()); t += yield; } this.face = null; }
  halt(to = null) { this.way = null; this.fast = 0; this.face = to ? Math.atan2(to.x - this.at.x, to.z - this.at.z) : null; }
  *act(id, seconds, look = null) { this.halt(); this.play(id); yield* this.wait(seconds, look); this.play(null); }
  /** Turns round to something. */
  *turn(look, most = 1.2) { for (let t = 0; t < most;) { const to = look(); if (!to) return; this.halt(to); if (Math.abs(wrap(this.face - this.heading)) < .12) return; t += yield; } }

  /** Whether one can walk there straight. */
  straight(to) {
    const {at} = this, {solids, plan} = this.city, d = far(at, to); if (d > 16) return false;
    const a = {x: at.x, y: at.y + .55, z: at.z}, b = {x: to.x, y: (to.y ?? plan.ground(to.x, to.z)) + .55, z: to.z}, side = {x: (to.z - at.z) / (d || 1) * .3, z: -(to.x - at.x) / (d || 1) * .3};
    return [-1, 1].every(k => solids.ray({x: a.x + side.x * k, y: a.y, z: a.z + side.z * k}, {x: b.x + side.x * k, y: b.y, z: b.z + side.z * k}) > .97);
  }
  /** Past whatever stands in between: the points, when that brings him nearer. */
  around(to, near) {
    const {walker} = this, {solids} = this.city, floor = (x, z, y) => { const f = solids.floor(x, z, y + .42); return Math.abs(f - y) < .6 && walker.open(x, z, f) ? f : null; };
    return around(floor, {...this.at}, to, {near: Math.max(.3, near)});
  }
  /**
   * Walks to a place or after somebody. goal(): {x, z} or null when there is nothing to go to any more; near: metres that are close enough. Gives whether he got there.
   */
  *reach(goal, {near = 1, pace = PACE.brisk, time = 100} = {}) {
    this.play(null); this.face = null;
    let line = null, aim = null, age = 0, still = 0, lost = 0, spent = 0, side = 1, dodge = 0, checked = 0, last = null, off = 0; // off: how fast the goal itself moves, metres a second
    while (true) {
      const to = goal(), {at} = this; if (!to || spent > time || lost > 5) { this.halt(); return false; }
      const d = far(at, to), here = [at.x, at.z];
      if (d <= near && Math.abs((to.y ?? at.y) - at.y) < 2.2) { this.halt(); return true; }
      if (!line || age > .5 && far(aim, to) > (d > 30 ? 6 : 1.2) || age > 3 && line.kind === 'direct' && !this.straight(to) || line.kind === 'round' && line.left < .5) {
        const kind = this.straight(to) ? 'direct' : d < 15 ? 'round' : 'streets', points = kind === 'direct' ? [[to.x, to.z]] : kind === 'round' ? this.around(to, Math.min(near, .6)).line : this.ways.walk(here, [to.x, to.z]);
        line = new Follow(tidy([here, ...points])); Object.assign(line, {kind, left: Infinity}); aim = {x: to.x, z: to.z}; age = 0;
      }
      const next = line.next(here, line.kind === 'round' || line.s < line.tight ? .8 : pace > 3 ? 2.4 : 1.6); line.left = next.left;
      this.way = Math.atan2(next.at[0] - at.x, next.at[1] - at.z) + (dodge > 0 ? side * 1.1 : 0); this.fast = Math.min(line.kind === 'round' ? Math.max(2.6, Math.min(pace, off + .8)) : pace, .7 + off + Math.max(0, d - near) * 2.4);
      last = {x: to.x, z: to.z}; const x = at.x, z = at.z, dt = yield, then = goal(); if (then && dt > 0) off += (Math.min(6, far(then, last) / dt) - off) * Math.min(1, dt * 5);
      spent += dt; age += dt; dodge -= dt;
      const moved = Math.hypot(this.at.x - x, this.at.z - z); still = moved < this.fast * dt * .3 ? still + dt : Math.max(0, still - dt * 2);
      if (still < .8) {
        if (still === 0) lost = Math.max(0, lost - dt * .1);
        if (line.kind !== 'streets' || (checked += dt) < .22 || this.straight({x: next.at[0], z: next.at[1]}) || line.s < line.tight) { if (checked >= .22) checked = 0; continue; }
      }
      if (still >= .8) lost++;
      still = 0; checked = 0; // something is in the way: round it, to where the way goes on
      const on = line.kind === 'streets' ? line.at(line.s + 6) : [to.x, to.z], past = this.around({x: on[0], z: on[1]}, .7);
      if (past.line.length > 3 && lost < 4) { const tight = far(at, {x: on[0], z: on[1]}) + 1, rest = line.kind === 'streets' ? line.line.filter((p, i) => line.sums[i] > line.s + 6) : []; line = new Follow(tidy([...past.line, ...rest, ...(rest.length ? [] : [[to.x, to.z]])])); Object.assign(line, {kind: rest.length ? 'streets' : 'round', left: Infinity, tight}); aim = {x: to.x, z: to.z}; age = 0; }
      else if (lost === 4) { this.walker.free(); line = null; } else { dodge = .7; side = -side; }
    }
  }

  // ---- sitting

  *sit(seat) {
    const h = seat.heading, front = {x: seat.at[0] + Math.sin(h) * .5, z: seat.at[2] + Math.cos(h) * .5};
    if (!(yield* this.reach(() => (seat.by && seat.by !== this.id ? null : front), {near: .25, pace: PACE.walk, time: 45}))) return false;
    seat.by = this.id; this.play(null);
    this.seat = seat; this.spot = {x: seat.at[0], y: this.city.solids.floor(front.x, front.z, seat.at[1] - .1), z: seat.at[2]}; this.mode = 'sit';
    return true;
  }
  /** On his feet and out of any car, whatever he was doing. */
  *stand() {
    if (this.mode === 'drive') { yield* this.leave(); return; }
    if (this.mode !== 'sit') return;
    const {seat} = this, h = seat.heading; this.mode = 'walk'; if (seat.by === this.id) seat.by = null; this.seat = null;
    this.walker.put(seat.at[0] + Math.sin(h) * .55, seat.at[2] + Math.cos(h) * .55, h, seat.at[1]);
    yield* this.wait(1.2);
  }

  // ---- driving

  /** Behind the wheel of a car that nobody drives. */
  enter(car) {
    const {traffic} = this.city; traffic.solid(car, false);
    Object.assign(car, {parked: false, off: false, strayed: true});
    this.handling = new Handling(this.city.solids, car, traffic.dry).put(car.x, car.y, car.z, car.heading);
    Object.assign(this, {car, mode: 'drive', since: this.now, show: null, left: null, way: null, hands: {gas: 0, brake: 0, x: 0, hand: true}});
    this.sound('car_door_close', .7);
  }
  sound(id, volume = 1) { const {x, y, z} = this.at; this.city.tell('sound', {id, at: [x, y, z], volume}); }
  roll(dt) {
    const {handling: h, car, city: {traffic}, hands} = this; if (!h) return;
    traffic.solid(car, false); // his own car is not in his way
    if ((this.asks = (this.asks ?? 0) - dt) <= 0) { this.asks = .25; this.top = traffic.top(h.x, h.z); }
    h.update(dt, hands, {top: this.top * (hands.top ?? .9), people: this.spares});
    this.bumped = (this.bumped ?? 0) - dt;
    if (h.hit > 1.2 && this.bumped <= 0) { this.bumped = .4; this.sound('bump', Math.min(1, h.hit / 9)); }
  }
  /** Those he stops for: always the players, and everybody else unless he drives wildly. */
  get spares() {
    const {city: {play, people}, wild, handling: h} = this, out = []; if (play && ['walk', 'sit', 'photo'].includes(play.state)) out.push({x: play.at.x, z: play.at.z, dx: 0, dz: 0, speed: 0});
    for (const [id, {rides, like}] of people?.seen ?? []) if (id !== this.id && !rides && like?.person) out.push({x: like.person.x, z: like.person.z, dx: 0, dz: 0, speed: 0});
    if (!wild) for (const p of people?.passers?.people ?? []) if (p.doing !== 'down' && Math.abs(p.x - h.x) < 45 && Math.abs(p.z - h.z) < 45) out.push(p);
    return out;
  }

  /**
   * Drives along a line of points. top: share of what the street allows; ahead(): somebody to steer at, or null; each(): asked every frame, true ends it.
   * Gives 'there', 'stuck', 'off' or 'over'.
   */
  *follow(points, {top = .9, ahead = null, each = null, on = false} = {}) {
    const line = new Follow(points), {hands} = this; let still = 0, back = 0, tries = 0, around = 0, held = 0;
    hands.top = top;
    while (true) {
      const {handling: h, car} = this; if (this.mode !== 'drive') return 'over';
      if (each?.()) { Object.assign(hands, {gas: 0, brake: 0, x: 0}); return 'over'; }
      const v = Math.abs(h.speed), look = 4.2 + v * .55, n = line.next([h.x, h.z], look); if (n.left < 1.5 + v * .1) { if (!on) yield* this.brake(); return 'there'; }
      if (n.off > 9 && !ahead?.()) return 'off'; // came off the way after somebody
      let [tx, tz] = n.at; const prey = ahead?.(); if (prey) { tx = prey.x; tz = prey.z; } else if (around > 0) { const l = Math.hypot(tx - h.x, tz - h.z) || 1; tx += (tz - h.z) / l * 3.3; tz -= (tx - h.x) / l * 3.3; }
      const off = wrap(Math.atan2(tx - h.x, tz - h.z) - h.heading), bend = Math.atan(2 * car.base * Math.sin(clamp(off, -1.4, 1.4)) / Math.max(3, Math.hypot(tx - h.x, tz - h.z))), most = Math.min(.62, Math.atan(car.base * 7.2 / Math.max(1, v * v)));
      hands.x = clamp(-bend / most, -1, 1);
      let limit = prey ? 14 : Math.sqrt(2 * SOFT * Math.max(.4, n.left));
      if (!prey) for (const s of [0, 5, 10, 16, 24, 34]) { const k = line.bend(s, s + 9) / 4.5; if (k > .015) limit = Math.min(limit, Math.sqrt(5.6 / k + 2 * SOFT * s)); }
      if (Math.abs(off) > .9) limit = Math.min(limit, 4);
      const block = around > 0 || prey ? null : this.before(v); if (block) limit = Math.min(limit, block.pace);
      if (back > 0) Object.assign(hands, {gas: 0, brake: 1, hand: false, x: -hands.x}); else Object.assign(hands, {gas: v < limit ? clamp((limit - v) * .7, .25, 1) : 0, brake: v > limit + 1.2 ? clamp((v - limit) * .25, .2, 1) : 0, hand: false});
      const dt = yield; around -= dt;
      if (back > 0) { back -= dt; continue; }
      if (block && v < .6 || h.held && v < .3) { held += dt; if (held > 2.5) { held = block ? 1.2 : -3; this.sound('horn', .9); this.shoo?.(); if (block && (block.waits = true)) around = 4.5; } } else held = Math.max(0, held - dt);
      still = v < .5 && hands.gas > .2 && !h.held ? still + dt : Math.max(0, still - dt);
      if (still > 1.6) { still = 0; back = 1.5; if (++tries > 5) { yield* this.brake(); return 'stuck'; } }
    }
  }
  /** The next car in the way: how fast one can go behind it. */
  before(v) {
    const {handling: h, car, city: {traffic}} = this, dx = Math.sin(h.heading), dz = Math.cos(h.heading), k = Math.tan(h.steer) / car.base; let best = null;
    for (const c of traffic.cars.values()) {
      if (c === car || Math.abs(c.x - h.x) > 34 || Math.abs(c.z - h.z) > 34) continue;
      const rx = c.x - h.x, rz = c.z - h.z, f = rx * dx + rz * dz, o = rx * dz - rz * dx, gap = f - (car.long + c.long) / 2; if (f < 1 || gap > v * v / (2 * SOFT) + 7 || Math.abs(o - k * f * f / 2) > (car.wide + c.wide) / 2 + .2) continue;
      const along = Math.max(0, c.speed * (Math.sin(c.heading) * dx + Math.cos(c.heading) * dz)), pace = along + Math.sqrt(2 * SOFT * Math.max(0, gap - 1.4)); if (!best || pace < best.pace) best = {pace, car: c};
    }
    return best;
  }
  *brake() { const {hands} = this; Object.assign(hands, {gas: 0, brake: 1, x: 0, hand: true}); for (let t = 0; t < 5 && this.mode === 'drive' && Math.abs(this.handling.speed) > .3;) t += yield; Object.assign(hands, {brake: 0, hand: true}); }
  /** Out of the car, which stays where it is. */
  *leave() {
    if (this.mode !== 'drive') return;
    yield* this.brake();
    const {car, handling: h, city: {traffic}} = this, spot = traffic.beside(car);
    this.left = {i: car.id, l: car.model, f: car.color, p: [h.x, h.y, h.z], h: h.heading, t: this.now};
    Object.assign(this, {mode: 'walk', car: null, handling: null});
    const at = spot ?? {x: h.x + Math.cos(h.heading) * 2, y: h.y, z: h.z - Math.sin(h.heading) * 2, heading: h.heading}; this.walker.put(at.x, at.z, at.heading, at.y + .3);
    this.sound('car_door_close', .8);
    yield* this.wait(.5);
  }
}

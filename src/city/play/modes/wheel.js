// A ride on the big wheel: up to the rail, and when a cabin is level with it the picture grows dark for a moment and one sits inside; out the same way.
// (The wheel never stops and its cabins have no door: nobody has to walk through steel.)
import {Sit, outdone} from './sit.js';

const FRAME = {far: 3.1, high: 1.22, side: 0, fov: 60, swing: 0}, BETWEEN = 1.1; // metres to each side that the camera keeps from the plane of the wheel: the two rims turn beyond that
const STAND = 1.95, LEVEL = .5, AHEAD = .3; // metres from the middle of a cabin to where one waits, how exactly it has to be level, and seconds until the picture is dark
const RIDE = {en: 'Ride the big wheel', ar: 'اركب العجلة الكبيرة'}, OFF = {en: 'Get off at the bottom', ar: 'انزل في الأسفل'}, NOW = {en: 'Get off now', ar: 'انزل الآن'}, BACK = {en: 'Do not wait', ar: 'لا تنتظر'};

/** Where a seat of the wheel is at this moment, for the one who sits there and for those who see them: {x, y (of the cabin's floor), z, heading, high (of the seat above that)}. id: 'wheel-cabin-seat', which may come from a stranger; null when there is no such seat. */
export function wheelSeat({world, clock}, id) {
  const {wheel} = world?.sights ?? {}, [, i, k] = /^wheel-(\d{1,3})-(\d{1,2})$/.exec(id) ?? [], place = wheel?.seats?.[k]; if (!place || i >= wheel.count) return null;
  const {at, heading} = world.sights.cabin(Number(i), clock.time), {at: [x, y, z], heading: turn} = place, s = Math.sin(heading), c = Math.cos(heading);
  return {x: at.x + x * c + z * s, y: at.y, z: at.z + z * c - x * s, heading: heading + turn, high: y};
}

export class Wheel extends Sit {
  constructor(play) { super(play, {seat: null}); Object.assign(this, {phase: 'wait', cabin: null, id: null, offAt: false}); }
  get sights() { return this.play.city.world?.sights; }
  get now() { return this.play.city.clock.time; }
  may() { return Boolean(this.play.body?.mover && this.sights?.wheel); }
  get out() { return {verb: this.phase === 'wait' ? BACK : this.offAt ? NOW : OFF}; }

  enter() {
    const {deck: {at}, count, period} = this.sights.wheel, bottom = Array.from({length: 40}, (_, k) => { const t = k / 40 * period / count; return this.sights.cabin(this.sights.lowest(t), t).at; }).reduce((a, b) => (Math.hypot(b.x - at.x, b.z - at.z) < Math.hypot(a.x - at.x, a.z - at.z) ? b : a));
    const dx = bottom.x - at.x, dz = bottom.z - at.z, far = Math.hypot(dx, dz), on = Math.max(0, far - STAND) / far;
    this.bottom = bottom; this.rail = {x: at.x + dx * on, y: at.y, z: at.z + dz * on, heading: Math.atan2(dx, dz)};
    super.enter();
  }

  spot() { return wheelSeat(this.play.city, this.id); }
  side() { return 0; }
  press(name) {
    if (!['act', 'jump', 'back out'].includes(name)) return false;
    if (this.phase === 'wait') this.leaveTo(this.here); else if (this.offAt) this.play.dip(() => this.off()); else this.offAt = true; // a whole turn takes minutes: who asks twice does not wait for the bottom
    return true;
  }
  /** Whether a cabin is level with the rail when the picture is dark. */
  level(i) { const {at} = this.sights.cabin(i, this.now + AHEAD), {bottom} = this; return Math.hypot(at.x - bottom.x, at.z - bottom.z) < LEVEL && Math.abs(at.y - bottom.y) < .3; }
  /** A seat in the cabin that no other player sits on. */
  empty(i) { const taken = new Set([...this.play.city.party?.others?.values() ?? []].map(o => o.state?.a?.i)), {seats} = this.sights.wheel, k = seats.findIndex((_, k) => !taken.has(`wheel-${i}-${k}`)); return k < 0 ? null : `wheel-${i}-${k}`; }

  update(dt) {
    const {play, play: {body}, rail} = this, {mover} = body;
    if (this.phase === 'wait') {
      const there = this.step(dt, rail.x, rail.z, rail.y, rail.heading), i = this.sights.lowest(this.now + AHEAD);
      if (there && this.level(i) && this.empty(i) && mover.clip('sit') && mover.clip('sit-down')) play.dip(() => this.board(i));
    } else {
      if (outdone(play, this.id, this.since)) { this.id = this.empty(this.cabin) ?? this.id; this.since = this.now; } // two who got on together: the later one moves up
      const s = this.spot(); mover.go(0, 0); body.place(s.x, s.y, s.z, s.heading);
      if (this.offAt && this.level(this.cabin)) play.dip(() => this.off());
    }
    play.gazeTo(dt, body.heading);
    const {view} = play, across = this.phase === 'sit' ? Math.abs(Math.sin(view.around - body.heading)) * Math.cos(view.up) : 0;
    view.follow({x: body.x, y: body.y, z: body.z}, body.heading, {...FRAME, far: Math.min(FRAME.far, BETWEEN / Math.max(.01, across)), eyes: play.eyes}, dt);
  }
  board(i) {
    const {play, play: {body, view}} = this;
    const id = this.empty(i); if (play.mode !== this || this.phase !== 'wait' || !id || !body.mover.sit('sit', {atOnce: true})) return; // somebody may have gone while it grew dark
    Object.assign(this, {cabin: i, id, phase: 'sit', since: this.now}); const s = this.spot(); body.bench = s.high; body.place(s.x, s.y, s.z, s.heading);
    view.around = s.heading; view.up = .12; play.rest();
  }

  /** Onto the deck, facing away from the wheel. */
  off() {
    const {play, play: {body, view}, rail, sights} = this, heading = rail.heading + Math.PI; if (play.mode !== this) return;
    body.mover.stand({atOnce: true}); body.bench = null; this.leaveTo({...sights.wheel.deck.at, heading}); view.around = heading;
  }

  leaveTo({x, y, z, heading}) { const {play, play: {walker}} = this; walker.put(x, z, heading, y + .3); play.go('walk', {aside: {x: x - walker.at.x, z: z - walker.at.z}}); }
  tell() { return this.phase === 'sit' ? {m: 'sit', s: 0, a: {k: 'seat', i: this.id, t: this.since}} : {m: 'walk', s: this.here.speed}; }
}

export const boards = play => () => {
  const wheel = play.city.world?.sights?.wheel; if (!wheel?.deck) return [];
  const {x, z} = wheel.deck.at;
  return [{id: 'wheel', at: [x, z], reach: 4.5, verb: RIDE, name: {en: '', ar: ''}, act: () => play.go('wheel')}];
};

// Behind the wheel: to the door, in, driving, and out again where there is room.
import {Handling} from '../../traffic/handling.js';
import {Springs} from '../../traffic/springs.js';
import {Eye} from '../../traffic/eye.js';
import {Victims} from '../../traffic/victims.js';

const OUT = {en: 'Get out', ar: 'انزل'}, soft = (k, dt) => 1 - Math.exp(-k * dt);

export const SMALL = {bend: .1, least: .84};
/** Puts the player's person on a seat of a car; they are not to be seen before the movement for it is there. */
export function seatIn(body, {x, y, z, heading, bench, scale, wheel}) {
  if (body.mover.state !== 'sit') body.holder.visible = body.mover.sit('drive');
  body.bench = bench; if (wheel !== undefined && body.seat?.wheel !== wheel) body.seat = {wheel}; body.human.group.scale.setScalar(scale); body.place(x, y, z, heading); body.mover.go(0, 0);
}
export function getUp(body) { Object.assign(body, {bench: null, seat: null, look: 0}); body.human.group.scale.setScalar(1); body.mover.stand({atOnce: true}); body.holder.visible = true; }

export class Drive {
  /** car: one of traffic.cars that nobody drives. */
  constructor(play, {car}) { Object.assign(this, {play, vehicle: car, traffic: play.city.traffic, step: 'walk', time: 0, reaches: false, still: false, car: {speed: 0, gas: 0, brake: 0, slip: 0, kind: car.model}, spot: {x: 0, y: 0, z: 0}, top: 12, asked: 0, quiet: 0}); }
  may() { return this.traffic.shared.free(this.vehicle.id); }

  get at() { return this.step === 'walk' ? this.play.walker.at : this.spot; }
  get heading() { return this.step === 'walk' ? this.play.walker.heading : this.vehicle.heading; }
  get out() { return {verb: OUT}; }

  enter() {
    const {play, vehicle: car, traffic} = this;
    this.hand = traffic.side(car, play.walker.at.x, play.walker.at.z);
    this.door = traffic.door(car, this.hand, .44);
    play.body?.learn?.(['drive', play.body.mover.name('sit-down')]);
  }

  update(dt, keys) {
    this.time += dt;
    if (this.step === 'walk') this.approach(dt); else this.drive(dt, keys);
  }

  /** To the driver's door, on one's own feet. */
  approach(dt) {
    const {play, door: [x, , z], vehicle: car} = this, {walker, body, view} = play, dx = x - walker.at.x, dz = z - walker.at.z, far = Math.hypot(dx, dz), there = far < .18 || this.time > 1.6;
    if (!this.traffic.shared.free(car.id)) { play.go('walk'); return; }
    if (there) this.wait = (this.wait ?? 0) + dt;
    walker.update(dt, there ? car.heading + this.hand * .5 : Math.atan2(dx, dz), there ? .06 : Math.min(1.7, .5 + far * 2.2));
    if (body?.mover) { body.mover.go(there ? 0 : walker.pace, walker.turning); body.look *= 1 - soft(6, dt); body.place(walker.at.x, walker.at.y, walker.at.z, walker.heading); }
    view.follow(walker.at, walker.heading, {far: 4, high: 1.45, side: .2, fov: 56, swing: 0}, dt);
    if (this.wait > .28) this.sit();
  }

  sit() {
    const {play, vehicle: car, traffic} = this, {body, city, view} = play;
    this.step = 'drive';
    traffic.solid(car, false);
    Object.assign(car, {driver: 'me', parked: false, off: false, strayed: true});
    this.since = city.clock.time;
    traffic.shared.take(car.id, this.since, city.party?.me ?? play.name);
    if (play.left?.i === car.id) play.left = null;
    this.handling = new Handling(city.solids, car, traffic.dry).put(car.x, car.y, car.z, car.heading);
    this.handling.weak = car.harm?.all ?? 0; car.springs = new Springs(car); car.trail = null; this.eye = new Eye(traffic); this.victims = new Victims(this);
    this.keyed = e => { if (e.code === 'KeyR' && !e.repeat && play.input.active && !e.target.closest?.('input, textarea')) this.wanted = true; }; globalThis.addEventListener?.('keydown', this.keyed);
    this.place(0); this.came = {...play.walker.at}; this.rode = 0;
    if (body?.mover) { body.mover.quiet(); body.mover.stop(); body.look = 0; }
    view.idle = 2; // the camera comes round behind the car at once
    city.tell('sound', {id: car.model === 'bus' ? 'bus_door_air' : 'car_door_close', at: car.at, volume: .7});
  }

  drive(dt, keys) {
    const {play, vehicle: car, traffic, handling: h} = this, {city, view} = play;
    if ((this.quiet -= dt) <= 0) { this.quiet = .2; this.top = traffic.top(car.x, car.z); this.road = traffic.road(car); }
    const leaving = this.asked > 0, hands = {gas: leaving ? 0 : keys.gas, brake: leaving ? 0 : keys.brake, x: this.eye.turned ? -keys.x : keys.x, hand: leaving || keys.hand};
    if (car.solid) traffic.solid(car, false); // it was one for people on foot
    const near = this.about(traffic.walkers ?? []), others = this.victims.meet(near, dt);
    h.update(dt, hands, {top: this.top * (car.way.top ?? 1), people: others, road: this.road});
    Object.assign(car, {x: h.x, z: h.z, heading: h.heading, speed: h.speed, steer: h.steer, brake: hands.brake > .05 && h.speed > .3 || hands.hand || h.held ? 1 : 0, turn: 0, slips: h.slips});
    this.crash(traffic.crashes.own(car, h));
    this.place(dt);
    const wheels = car.spin; traffic.rock(car, dt, h.pull, h.push); car.springs.step(dt, car.feet, h.pull, h.push, car, car.sway);
    if (h.locked) car.spin = wheels; else if (h.slips.spin > .3) car.spin += 9 * dt;
    traffic.lamps(car, traffic.night); this.blink(dt, keys, h);
    Object.assign(this.car, {speed: h.speed, gas: hands.gas, brake: car.brake, slip: Math.min(1, Math.max(h.slips.front * .9, h.slips.rear, h.slips.spin)), turns: h.turns, soft: this.road?.soft ? Math.min(1, Math.abs(h.speed) / 9) : 0, hurt: car.harm?.all ?? 0});
    this.noises(keys, h, dt); this.garage(dt, h);
    const {came, spot} = this, from = (this.rode += dt) < .7 ? 1 - (this.rode / .7) ** 2 * (3 - 2 * this.rode / .7) : 0, at = from ? {x: spot.x + (came.x - spot.x) * from, y: spot.y, z: spot.z + (came.z - spot.z) * from} : spot; // from the door to the seat without a jump
    this.eye.follow(view, at, car, h, keys, this.rode, dt);
    if (leaving) { this.asked += dt; if (Math.abs(h.speed) < .35 || this.asked > 4) { this.asked = 0; this.exit = traffic.beside(car); if (this.exit) play.go('walk'); } }
  }

  /** It banged: heard, seen and felt by how hard. */
  crash(force) {
    if (!(force > 1.2)) return;
    const {play: {city}, traffic, vehicle: car, handling: {blow}} = this;
    if (this.bumped > 0 && force < this.loudest * 1.3) return;
    this.bumped = .3; this.loudest = force; this.eye.hit(force);
    city.tell('sound', force > 3.2 ? {id: 'crash', at: car.at, volume: Math.min(1.3, .25 + force / 11), rate: 1.12 - Math.min(.3, force * .02)} : {id: 'bump', at: car.at, volume: Math.min(1, force / 8)});
    if (force > 5.5) city.tell('sound', {id: 'glass', at: car.at, volume: Math.min(1, force / 13)});
    if (force > 2.2) traffic.effects.crash(car, blow);
  }

  /** Whoever steers far to one side while hardly moving wants to turn off. */
  blink(dt, keys, h) {
    const {vehicle: car, play: {city: {clock}}} = this, slow = Math.abs(h.speed) < 9 && Math.abs(keys.x) > .6; this.aside = slow ? (this.aside ?? 0) + dt : 0;
    if (this.aside > .35) this.signs = {way: -Math.sign(keys.x), left: 1}; else if (this.signs) { this.signs.left -= dt; if (this.signs.left < 0) this.signs = null; }
    car.lamps.turn = this.signs && clock.time % .8 < .42 ? this.signs.way : 0;
  }

  /** Repaired with R while it stands, by itself when it has stood for a while, and in the end also on the way. */
  garage(dt, h) {
    const {vehicle: car, traffic, play: {city}} = this; if (!car.harm) { this.wanted = false; this.stood = 0; return; }
    this.stood = Math.abs(h.speed) < .4 ? (this.stood ?? 0) + dt : 0; car.harm.felt = h.hit > 1.5 ? 0 : (car.harm.felt ?? 0) + dt;
    if (this.wanted && this.stood > .3 || this.stood > 12 || car.harm.felt > 150) { traffic.crashes.mend(car); h.weak = h.bias = 0; city.tell('sound', {id: 'car_door_close', at: car.at, volume: .6}); city.tell('sound', {id: 'chime_found', at: car.at, volume: .7}); }
    this.wanted = false;
  }

  /** The car and whoever sits in it, where the wheels have come to. */
  place(dt) {
    const {play, vehicle: car, traffic, spot, handling: h} = this, {solids} = play.city;
    traffic.level(car, dt, (x, z) => solids.floor(x, z, h.y + .35));
    spot.x = car.x; spot.y = car.y; spot.z = car.z;
    const {body} = play; if (!body?.mover) return;
    seatIn(body, traffic.chair(car, 0, {hip: body.mover.hip, ...SMALL}, this.chair ??= {}));
    body.look += (Math.max(-.5, Math.min(.5, car.steer * 1.1)) - body.look) * soft(4, dt || 1);
  }

  about(people) { const {x, z, speed, long} = this.vehicle, r = long + 6 + speed * speed / 16; return people.filter(p => !p.me && Math.abs(p.x - x) < r && Math.abs(p.z - z) < r); }

  noises(keys, h, dt) {
    const {city} = this.play, tell = (id, volume) => city.tell('sound', {id, at: this.vehicle.at, volume});
    if (keys.horn && !this.horn) tell('horn', 1);
    this.horn = keys.horn;
    this.bumped = (this.bumped ?? 0) - dt;
  }

  press(name) {
    if (name === 'act' && this.step === 'walk') { this.play.go('walk'); return true; }
    if (name === 'act') { this.asked = this.asked || 1e-3; return true; }
    if (name === 'view' && this.eye) return this.eye.next(this.play.view);
    return name === 'jump' || name === 'horn';
  }
  /** Somebody else took the same car a moment earlier. */
  outrun() { this.beaten = true; this.play.go('walk'); }

  leave() {
    const {play, vehicle: car, traffic, beaten} = this, {body, walker, view, city} = play;
    if (this.step === 'walk') return;
    globalThis.removeEventListener?.('keydown', this.keyed); car.slips = null; car.springs = null; this.eye.leave(view);
    const spot = this.exit ?? traffic.beside(car) ?? car;
    if (beaten) { traffic.shared.mine = null; car.driver = null; }
    else {
      const place = {p: [car.x, car.y, car.z], h: car.heading, t: city.clock.time};
      Object.assign(car.lamps, {front: 0, back: 0, turn: 0, reverse: 0}); Object.assign(car, {driver: null, off: true, speed: 0, v: 0, brake: 0}); Object.assign(car.sway, {pitch: 0, roll: 0, up: 0});
      traffic.solid(car, true);
      traffic.shared.leave(car.id, place);
      play.left = {i: car.id, l: car.model, f: car.color, ...place};
    }
    walker.put(spot.x, spot.z, spot.heading, spot.y + .3);
    if (body?.mover) { getUp(body); body.place(walker.at.x, walker.at.y, walker.at.z, walker.heading); }
    view.idle = 0;
    city.tell('sound', {id: car.model === 'bus' ? 'bus_door_air' : 'car_door_close', at: car.at, volume: .8});
  }

  tell() {
    if (this.step === 'walk') { const {walker} = this.play; return {m: 'walk', s: Math.max(0, walker.pace)}; }
    const {vehicle: car, since} = this;
    return {m: 'drive', s: Math.abs(car.speed), a: {k: 'car', i: car.id, l: car.model, f: car.color, r: Math.max(-1, Math.min(1, car.steer / .62)), b: car.brake ? 1 : 0, t: since}};
  }
}

// Cars: the ones of the town, the parked ones, and those of players. Knows every vehicle that is to be seen; flow.js moves the town's, handling.js the player's, fleet.js draws them all.
import * as THREE from 'three/webgpu';
import {Grid, box, inside, onLine} from '../plan/flat.js';
import {Drive} from '../play/modes/drive.js';
import {Ride} from '../play/modes/ride.js';
import {Crashes} from './damage.js';
import {Drivers} from './drivers.js';
import {Effects} from './effects.js';
import {Fleet} from './fleet.js';
import {Flow} from './flow.js';
import {dryLand} from './handling.js';
import {makeOf, paintOf, parkedCars, sizesOf} from './kinds.js';
import {Knocks} from './knock.js';
import {loadModels} from './models.js';
import {Shared} from './shared.js';

const UNDER = .51, OVER = 1.71; // of somebody who drives, in hip heights: from the soles to the seat, and to the top of the hair
const RIM = {r: .183, thick: .014, bus: 1.3}; // metres from the axle of a steering wheel to the middle of its rim, and how thick that is; a bus has a larger one, see fleet.js
const TOP = {avenue: 25, street: 16.7, local: 11}, OPEN = 8.5; // metres a second that one can drive there
const HOURS = [[0, .3], [5, .25], [7.5, .9], [9, 1], [16, .95], [18.5, 1], [22, .6], [24, .3]]; // how many of the town's cars are out
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), FRUSTUM = new THREE.Frustum(), BALL = new THREE.Sphere(), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const BLUE = new Set(['police', 'ambulance']);
const DRIVE = {en: 'Drive', ar: 'قيادة'}, RIDE = {en: 'Ride along', ar: 'اركب معه'};
export const NAMES = {
  compact: {en: 'Small car', ar: 'سيارة صغيرة'}, hatchback: {en: 'Hatchback', ar: 'سيارة هاتشباك'}, saloon: {en: 'Saloon car', ar: 'سيارة صالون'}, minivan: {en: 'Family van', ar: 'سيارة عائلية'}, suv: {en: 'Off-roader', ar: 'سيارة دفع رباعي'},
  van: {en: 'Delivery van', ar: 'سيارة توصيل'}, taxi: {en: 'Taxi', ar: 'سيارة أجرة'}, bus: {en: 'Bus', ar: 'حافلة'},
  sport: {en: 'Sports car', ar: 'سيارة رياضية'}, coupe: {en: 'Coupé', ar: 'سيارة كوبيه'}, cabrio: {en: 'Convertible', ar: 'سيارة مكشوفة'}, pickup: {en: 'Pickup', ar: 'شاحنة بيك أب'}, offroad: {en: 'Open-country car', ar: 'سيارة جبلية'}, wagon: {en: 'Estate car', ar: 'سيارة ستيشن'},
  police: {en: 'Police car', ar: 'سيارة شرطة'}, ambulance: {en: 'Ambulance', ar: 'سيارة إسعاف'}, garbage: {en: 'Refuse lorry', ar: 'شاحنة نظافة'}
};

export class Traffic {
  constructor(city) { Object.assign(this, {city, cars: new Map(), moving: [], ready: false, crashes: new Crashes(this), knocks: new Knocks(this)}); }

  async init() {
    const {city} = this, {plan, level, play, scene, files} = city;
    if (play) { Object.assign(play.modes, {drive: Drive, ride: Ride}); this.offers = (at, heading) => this.offer(at, heading); play.providers.add(this.offers); }
    const loaded = this.loaded = await loadModels(files, {side: {low: 256, middle: 512, high: 1024}[level.id]});
    for (const m of loaded.models.values()) if (m.id === 'bicycle') m.slim = true;
    this.fleet = new Fleet(loaded, {close: {low: 5, middle: 8, high: 12}[level.id], shade: level.id === 'low' ? 26 : 55, reach: level.drive, rings: Boolean(city.world?.shadows), world: city.world, rich: level.id !== 'low'});
    scene.add(this.fleet.group);
    this.dry = dryLand(plan, {inside, onLine});
    this.streets = new Grid(16);
    for (const s of plan.streets) this.streets.add(box(s.line).map((v, i) => v + (i < 2 ? -s.half : s.half)), s);
    for (const p of parkedCars(plan)) this.park(p);
    this.shared = new Shared(id => this.cars.get(id)?.home);
    this.flow = new Flow(plan, {around: level.drive});
    this.make = makeOf(loaded.models);
    this.drivers = new Drivers(city);
    this.near = []; // those that are solid for now
    this.crashes.look = this.fleet.harm;
    this.effects = new Effects(city, this);
    this.off = [city.on('arrived', at => this.flow.arrive(at))];
    this.ready = true;
    city.world?.shadows?.touch(); // see `fresh` in fleet.js
  }

  /** A vehicle as fleet.js wants it. */
  vehicle(id, model, color, more) {
    const m = this.loaded.models.get(model);
    return {id, model, kind: model, color, paint: m.paint ?? paintOf(color), ...sizesOf(m), at: [0, 0, 0], heading: 0, speed: 0, v: 0, steer: 0, brake: 0, parked: false, driver: null, spin: 0, y: 0, matrix: new THREE.Matrix4(), lamps: {front: 0, back: 0, turn: 0, reverse: 0}, sway: {pitch: 0, roll: 0, up: 0}, off: false, ...more};
  }
  park(p) {
    const {model, color, coat} = p, id = `p${p.id}`, car = this.vehicle(id, model, color, {coat, parked: true, off: true, home: {p: [p.at[0], 0, p.at[1]], h: p.turn}});
    this.cars.set(id, car);
    this.stand(car, car.home.p, car.home.h);
  }

  /** Puts a car somewhere, to stay there. */
  stand(car, [x, , z], heading) {
    Object.assign(car, {x, z, heading, speed: 0, v: 0, steer: 0, brake: 0, off: true, driver: null}); Object.assign(car.lamps, {front: 0, back: 0, turn: 0, reverse: 0}); Object.assign(car.sway, {pitch: 0, roll: 0, up: 0});
    this.level(car, 0);
    this.solid(car, true);
  }
  /** Makes it a thing one bumps into, or takes that away. */
  solid(car, on) {
    const {solids} = this.city;
    if (car.solid) { solids.remove(car.solid); car.solid = null; }
    if (on) car.solid = solids.add({outline: outline(car), from: car.y - .3, to: car.y + car.high * .97, tag: 'car'});
    if (on) this.crashes.arm(car);
  }

  /** Height, slope and matrix of a car from the ground under its wheels. dt: 0 for at once. */
  level(car, dt, ground = null) {
    const {land} = this.city.plan, height = ground ?? ((x, z) => land.height(x, z)), sin = Math.sin(car.heading), cos = Math.cos(car.heading), {front, base, wide} = car, track = wide * .4, rear = front - base, h = [];
    for (const [a, f] of [[track, front], [-track, front], [track, rear], [-track, rear]]) h.push(height(car.x + sin * f + cos * a, car.z + cos * f - sin * a));
    const ahead = (h[0] + h[1]) / 2, back = (h[2] + h[3]) / 2, slope = (ahead - back) / base, tilt = (h[0] + h[2] - h[1] - h[3]) / (4 * track), y = back + slope * -rear;
    if (!dt || !car.settled) { car.y = y; car.slope = slope; car.tilt = tilt; car.settled = true; } else { car.y = damp(car.y, y, 16, dt); car.slope = damp(car.slope, slope, 14, dt); car.tilt = damp(car.tilt, tilt, 14, dt); }
    if (ground) car.feet = h; car.dx = sin; car.dz = cos; car.at[0] = car.x; car.at[1] = car.y; car.at[2] = car.z;
    Z.set(sin, car.slope, cos).normalize(); X.set(cos, car.tilt, -sin).normalize(); Y.crossVectors(Z, X).normalize(); X.crossVectors(Y, Z);
    car.matrix.makeBasis(X, Y, Z).setPosition(car.x, car.y, car.z);
    // Each wheel goes up or down to the ground that is really there.
    if (ground) { const lifts = car.lifts ??= [0, 0, 0, 0]; this.loaded.models.get(car.model).wheels.forEach(({at: [a, , f]}, i) => { const own = (f > 0 ? 0 : 2) + (a > 0 ? 0 : 1); lifts[i] = damp(lifts[i], Math.max(-.12, Math.min(.12, h[own] - (car.y + car.slope * f + car.tilt * a))), dt ? 25 : 1e9, dt || 1); }); }
  }
  /** Rolls the wheels on, and rocks the body with what brakes and curves do to it. */
  rock(car, dt, pull, push) {
    car.spin += car.speed * dt; car.v = car.speed;
    const {sway} = car, k = 60, d = 9; car.rate ??= {pitch: 0, roll: 0};
    for (const [name, goal] of [['pitch', Math.max(-.045, Math.min(.045, -pull * .0042))], ['roll', Math.max(-.055, Math.min(.055, push * .0068))]]) for (let left = Math.min(dt, .1); left > 0; left -= .02) { const s = Math.min(left, .02); car.rate[name] += ((goal - sway[name]) * k - car.rate[name] * d) * s; sway[name] += car.rate[name] * s; }
  }

  /** How fast one can drive at a place. */
  top(x, z) {
    let best = null, far = Infinity;
    if (this.city.plan.onRoad(x, z)) for (const s of this.streets.at(x, z)) { const d = onLine([x, z], s.line).far / s.half; if (d < far) { far = d; best = s; } }
    return best ? TOP[best.kind] : OPEN;
  }

  /** What a car stands on: stone, grass, sand ... */
  under({x, y, z}) { return this.city.sound?.places?.under(x, y, z) ?? (this.city.plan.onRoad(x, z) ? 'stone' : 'grass'); }
  /** How tyres hold there, for handling.js. */
  road(car) { const kind = this.under(car), {light, weather} = this.city.world ?? {}, wet = Math.max(light?.wet?.value ?? 0, Number(weather?.rain) || 0); return kind === 'sand' ? SAND : kind === 'grass' ? wet > .3 ? MUD : GRASS : wet > .05 ? {grip: 1 - .3 * wet, drag: 0} : ROAD; }

  get night() { return this.city.world?.light?.night?.value ?? 0; }
  /** Whether somebody would see something of a car's size appear or vanish there. */
  seen(x, z) {
    const {camera} = this.city;
    if (Math.hypot(x - camera.position.x, z - camera.position.z) < 40) return true;
    BALL.center.set(x, this.city.plan.land.height(x, z) + 1, z); BALL.radius = 6;
    return FRUSTUM.intersectsSphere(BALL);
  }

  update(dt) {
    if (!this.ready) return;
    const {city, flow, shared, moving, cars} = this, {play, plan, clock, camera, people, party, level} = city, me = play?.at ?? {x: plan.spawn[0], z: plan.spawn[1]}, mine = shared.mine ? cars.get(shared.mine.id) : null, ridden = play?.mode?.ridden ?? play?.under?.mode.ridden, night = this.night;
    camera.updateMatrixWorld();
    FRUSTUM.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    this.players(dt, party?.others ?? NOBODY, clock.time, mine);

    // Who is on foot, and what stands in the way of the town's cars.
    const walkers = this.walkers = this.onFoot(mine || ridden ? null : me), blocks = [];
    for (const car of cars.values()) if (!car.lane && (car.driver || car.strayed)) for (const at of [.36, 0, -.36]) blocks.push({x: car.x + car.dx * car.long * at, z: car.z + car.dz * car.long * at, r: car.wide / 2, vx: car.dx * car.speed, vz: car.dz * car.speed});
    const seen = this.watched ??= (x, z) => this.seen(x, z);
    if ((this.wait = (this.wait ?? 0) - dt) <= 0) {
      this.wait = 1.5;
      flow.resize(Math.round(level.cars * between(HOURS, clock.hour)), me, rng => { const own = this.make(rng); return this.vehicle('', own.model, own.color, {...own, driver: 'town'}); }, car => { this.solid(car, false); cars.delete(car.id); }, this.filled ? seen : null);
      this.filled = true;
      for (const car of flow.cars) if (!cars.has(car.id)) cars.set(car.id, car);
    }
    flow.update(dt, clock.time, me, {people: walkers, blocks, seen});
    this.patience = (this.patience ?? 0) - dt;
    for (const car of flow.cars) {
      if (car.held?.me && car.wait > 5 && this.patience < 0) { this.patience = 15; city.tell('sound', {id: 'horn', at: car.at, volume: .45}); } // once, and not again for a while
      this.crashes.place(car, dt); const before = car.shown ?? car.heading; car.shown = car.heading;
      if (car.angry > 0 && (car.angry -= dt) <= 0) city.tell('sound', {id: 'horn', at: car.at, volume: .7});
      if (!this.crashes.loose.has(car)) this.level(car, car.fresh ? 0 : dt); car.fresh = false;
      this.rock(car, dt, car.pull ?? 0, dt ? Math.atan2(Math.sin(car.heading - before), Math.cos(car.heading - before)) / dt * car.speed : 0);
      this.lamps(car, night);
    }

    const boss = city.boss?.body; if (boss?.handling && this.crashes.own(boss.car, boss.handling) > 2.5) this.effects.crash(boss.car, boss.handling.blow);
    this.crashes.update(dt); this.knocks.update(dt);

    // What one can bump into: cars that drive are solid only close to the player. The player's own as well, so that nobody walks into its side; Drive takes that away before it moves on.
    const reach = mine ? 26 : 6;
    for (const car of this.near) if (car.driver) this.solid(car, false);
    this.near.length = moving.length = 0;
    for (const car of cars.values()) if (car.driver) {
      moving.push(car);
      if (!(car.here < .5) && Math.hypot(car.x - me.x, car.z - me.z) < reach + car.long / 2) { this.solid(car, true); this.near.push(car); }
    }
    this.drivers.update(dt, flow.cars);
    this.fleet.show(cars.values(), camera, night, mine ?? ridden);
    this.effects.update(dt);
  }

  /** Those on foot near a car. */
  onFootBy({x, z}) { return (this.walkers ?? []).filter(p => Math.abs(p.x - x) < 12 && Math.abs(p.z - z) < 12); }

  /** Everybody whom a car must not touch: {x, z, dx, dz, speed}. me: where the player is, when on foot. */
  onFoot(me) {
    const {people, play} = this.city, list = people?.passers ? [...people.passers.people] : [];
    if (me && play && play.state !== 'choose') list.push({x: me.x, z: me.z, dx: 0, dz: 0, speed: 0, me: true});
    for (const {rides, like} of people?.seen?.values() ?? []) { const p = like?.person; if (!rides && p && !p.hidden) list.push({x: p.x, z: p.z, dx: Math.sin(p.heading ?? 0), dz: Math.cos(p.heading ?? 0), speed: p.mover?.speed ?? 0}); }
    return list;
  }

  lamps(car, night) {
    const {lamps} = car, lit = night > .35 ? 1 : 0;
    lamps.front = lit; lamps.back = Math.max(lit * .32, car.brake ? 1.2 : 0); lamps.reverse = car.speed < -.2 ? 1 : 0;
    if (BLUE.has(car.model)) { const beat = this.city.clock.time * 2.2 % 1; car.flash = car.driver === 'town' && Math.floor(car.coat.dirt * 1000) % 3 ? 0 : beat % .5 > .4 || beat % .25 > .18 ? 0 : beat < .5 ? 1 : 2; } // always when a player drives; two flashes on one side, two on the other
    lamps.turn = car.halted > 0 || car.hazard ? this.city.clock.time % .8 < .42 ? 2 : 0 : car.turn && this.city.clock.time % .8 < .42 ? car.turn : 0;
  }

  /** Cars that other players drive or have left. */
  players(dt, others, now, mine) {
    const {shared, cars, city} = this, before = this.driven ?? new Set(), {lost, gone} = shared.hear(others, now, city.party?.me);
    this.driven = new Set(shared.drivers.keys());
    if (lost && mine) city.play.mode.outrun?.();
    for (const id of before) if (!shared.drivers.has(id) && !shared.left.has(id) && mine?.id !== id) this.stand(cars.get(id), [...cars.get(id).at], cars.get(id).heading); // they no longer say so: it stays there
    if (city.play?.left && shared.drivers.has(city.play.left.i)) city.play.left = null; // somebody else has it now
    for (const id of gone) { const car = cars.get(id); if (this.seen(car.x, car.z)) shared.left.set(id, {p: [...car.at], h: car.heading, t: now, who: 'gone', seen: now - 140}); else { car.strayed = false; this.stand(car, car.home.p, car.home.h); } }
    for (const [id, {id: who}] of shared.drivers) {
      const car = cars.get(id), one = others.get(who), s = one?.track?.at(now); if (!s) continue;
      if (car.driver !== who) { this.solid(car, false); car.driver = who; car.settled = false; car.off = false; car.strayed = true; }
      const [x, , z] = s.p, dx = Math.sin(s.h), dz = Math.cos(s.h), way = dt ? ((x - car.x) * dx + (z - car.z) * dz) / dt : 0, last = car.speed, from = car.heading;
      Object.assign(car, {x, z, heading: s.h, speed: Math.abs(way) < 45 ? damp(car.speed, way, 12, dt) : 0, steer: damp(car.steer, (s.state.a?.r ?? 0) * .62, 10, dt), brake: s.state.a?.b ?? 0});
      const y = s.p[1];
      this.level(car, dt, (a, b) => city.solids.floor(a, b, y + .4));
      this.rock(car, dt, dt ? (car.speed - last) / dt : 0, dt ? Math.atan2(Math.sin(s.h - from), Math.cos(s.h - from)) / dt * car.speed : 0);
      this.lamps(car, this.night);
    }
    for (const [id, l] of shared.left) {
      const car = cars.get(id); if (before.has(id) && l.p === null) l.p = [...car.at], l.h = car.heading;
      if (l.who !== 'me' && l.p && (car.driver || Math.hypot(car.x - l.p[0], car.z - l.p[2]) > .05)) { car.strayed = true; this.stand(car, l.p, l.h); this.level(car, 0, (a, b) => city.solids.floor(a, b, l.p[1] + .4)); }
    }
    this.taken = new Set([...shared.riders.values()].map(({of, seat}) => `${this.carOf(of)} ${seat}`));
  }

  /**
   * Where the soles of somebody have to be who sits on seat n (0: the driver's) of a car. hip: how high their hips are when they stand; bend: how far the knees can come up when they sink into
   * the seat, for nobody has the head in the roof; least: how small the picture of them may be made for a low car (it is not to be seen from outside).
   * Gives {x, y, z, heading, bench: height of the seat over the soles, scale, wheel: where the steering wheel is from there, for lap.js, or null for whoever only rides along}.
   */
  chair(car, n, {hip, bend = .2, least = 1}, out = {}) {
    const {seats, steering} = this.loaded.models.get(car.model), {at: [x, y, z], roof} = seats[Math.min(n, seats.length - 1)], tall = (OVER - UNDER) * hip, scale = Math.max(least, Math.min(1, (roof - .03 - (y - bend)) / tall));
    const high = Math.min(y, roof - .03 - tall * scale), knees = Math.min(bend, y - high), bench = UNDER * hip * scale - knees;
    V.set(x, high - bench, z + (n ? 0 : .1)).applyMatrix4(car.matrix);
    return Object.assign(out, {x: V.x, y: V.y, z: V.z, heading: car.heading, bench: bench / scale, scale,
      wheel: n || !steering ? null : out.wheel ?? {at: [steering.at[0] - x, steering.at[1] - high + bench, steering.at[2] - z - .1].map(v => v / scale), tilt: steering.tilt * Math.PI / 180, r: RIM.r * (car.model === 'bus' ? RIM.bus : 1) / scale, thick: RIM.thick / scale}});
  }
  /** Puts another player on their seat, for people/; false: not to be seen in a car. */
  seat(id, {a, p}, person) {
    const {shared, cars} = this, ride = a.k === 'ride' && shared.riders.get(id), car = cars.get(ride ? this.carOf(ride.of) : a.i); if (!car?.driver || (ride ? Math.hypot(p[0] - car.x, p[2] - car.z) > 20 : car.driver !== id)) return false;
    const {mover} = person; if (mover.state !== 'sit') { if (mover.state === 'air') mover.land(); if (!mover.sit('drive')) return false; }
    this.chair(car, ride ? ride.seat : 0, person.figure, person); mover.go(0, 0);
    Object.assign(person, {lift: 0, look: ride ? 0 : car.steer * .8, tilt: 0, hidden: false});
    return true;
  }
  /** The car that a player drives; 'me' for one's own. */
  carOf(who) { const {shared} = this; if (who === 'me') return shared.mine?.id; for (const [car, d] of shared.drivers) if (d.id === who) return car; return null; }

  /** What can be done with the cars near by. */
  offer({x, y, z}, heading) {
    if (!this.ready || this.city.play.state !== 'walk') return NOTHING;
    const list = [];
    for (const car of this.cars.values()) {
      if (Math.abs(car.x - x) > 8 || Math.abs(car.z - z) > 8 || car.lane) continue;
      const name = NAMES[car.model];
      if (!car.driver) { if (this.shared.free(car.id)) list.push({id: `drive ${car.id}`, at: this.door(car, this.side(car, x, z)), verb: DRIVE, name, reach: 1.9, act: () => this.city.play.go('drive', {car})}); }
      else if (Math.abs(car.speed) < 1.5 && this.free(car)) list.push({id: `ride ${car.id}`, at: this.door(car, -1), verb: RIDE, name, reach: 2.6, act: () => this.city.play.go('ride', {car})});
    }
    if (list.length && !this.taught) { this.taught = true; this.city.play.body?.learn?.(['drive']); } // so that whoever gets in is seen in there at once
    return list;
  }
  /** By which front door one gets in who comes from there: the nearer one, for one can slide across; a bus has its door on the right. */
  side(car, x, z) { return car.model === 'bus' || (z - car.z) * car.dx - (x - car.x) * car.dz > 0 ? -1 : 1; }
  /** Beside the front seat on the left (1) or on the right (-1). */
  door(car, side, off = .5) { const {seats} = this.loaded.models.get(car.model), a = side * (car.wide / 2 + off), f = seats[0].at[2] + .1; return [car.x + car.dx * f + car.dz * a, car.y, car.z + car.dz * f - car.dx * a]; }
  /** Where whoever had seat n can stand after getting out {x, y, z, heading}: on their side first; null where there is no room anywhere. */
  beside(car, n = 0) {
    const {city: {solids, play: {walker}}} = this, {dx, dz, wide, long} = car, {seats} = this.loaded.models.get(car.model), [x0, , f0] = seats[Math.min(n, seats.length - 1)].at, own = car.model === 'bus' || x0 < -.1 ? -1 : 1, had = !!car.solid;
    this.solid(car, true);
    try {
      for (const [a, f] of [[own, f0], [own, f0 - 1.1], [own, f0 + 1.1], [-own, f0], [-own, f0 - 1.1], [-own, f0 + 1.1], [0, -1], [0, 1]]) {
        const u = a ? f : f * (long / 2 + .55), v = a * (wide / 2 + .5), x = car.x + dx * u + dz * v, z = car.z + dz * u - dx * v, y = solids.floor(x, z, car.y + .5), at = {x, y, z};
        if (!this.dry(x, z) || Math.abs(y - car.y) > .6) continue;
        solids.move(at, 0, 0, walker.shape); if (Math.hypot(at.x - x, at.z - z) > .12) continue;
        // Not through a wall that the car leans on.
        const from = {x: car.x + dx * u, y: car.y + car.high + .1, z: car.z + dz * u}, to = {x, y: from.y, z}; if (solids.ray(from, to) < 1) continue;
        if (this.moving.some(c => c !== car && c.speed > .5 && Math.hypot(c.x - x, c.z - z) < c.long / 2 + walker.shape.r + .3)) continue;
        // Turned a little towards the car: the camera comes behind them, and there it has free sight.
        return {x: at.x, y, z: at.z, heading: car.heading - a * .25};
      }
      return null;
    } finally { this.solid(car, had); }
  }
  /** The number of a free seat beside or behind the driver of a player's car, or 0. */
  free(car) { const {seats} = this.loaded.models.get(car.model); for (let q = 1; q < Math.min(5, seats.length); q++) if (!this.taken?.has(`${car.id} ${q}`)) return q; return 0; }

  dispose() { this.city.play?.providers.delete(this.offers); this.off?.forEach(f => f()); this.drivers?.dispose(); this.effects?.dispose(); this.fleet?.dispose(); }
}
const ROAD = {grip: 1, drag: 0}, GRASS = {grip: .62, drag: .8, soft: true}, MUD = {grip: .45, drag: 1.1, soft: true}, SAND = {grip: .52, drag: 1.7, soft: true};
const NOBODY = new Map(), NOTHING = [], V = new THREE.Vector3();
function between(table, x) { const i = Math.max(1, table.findIndex(([t]) => x <= t)), [a, u] = table[i - 1], [b, v] = table[i]; return u + (v - u) * (x - a) / (b - a); }
/** The four corners of a car on the ground. */
export function outline({x, z, dx, dz, long, wide}, more = 0) { return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([f, a]) => { const u = f * (long / 2 + more), v = a * (wide / 2 + more); return [x + dx * u + dz * v, z + dz * u - dx * v]; }); }

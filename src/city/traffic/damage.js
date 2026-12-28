// What a crash does: who is pushed where, and which dents, cracks and dead lamps stay. Only numbers; damage-look.js shows them.
import {Handling} from './handling.js';

export const DENTS = 5; // of one car
const LEAST = 1.7, DEEP = .3, NEAR = .55; // metres a second from which a bump leaves something; metres of the deepest dent, and between two that count as one
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * A dent more in a car. blow: {ahead, aside: where, in metres from its middle; nx, nz: the way it was pushed, to its left and ahead; force: metres a second that it lost}.
 * harm: {dents: [{x, y, z, r, dx, dz, deep}], glass: [front, rear] 0..1, hang: [front, rear] -1..1 (the side on which a bumper hangs), all: 0..1}
 */
export function dent(car, {ahead, aside, nx, nz, force}) {
  if (!(force > LEAST) || car.slim) return null;
  const harm = car.harm ??= {dents: [], glass: [0, 0], hang: [0, 0], all: 0, news: 0}, {long, wide} = car;
  // From the middle of what touched to the skin of the car.
  let far = 2; for (const [p, n, most] of [[aside, -nx, wide / 2], [ahead, -nz, long / 2]]) if (Math.abs(n) > .15) far = Math.min(far, Math.max(0, (Math.sign(n) * most - p) / n));
  const x = clamp(aside - nx * far, -wide / 2, wide / 2), z = clamp(ahead - nz * far, -long / 2, long / 2), deep = Math.min(DEEP, .03 + (force - LEAST) * .026), ends = Math.abs(z) > long / 2 - .5;
  const old = harm.dents.find(d => Math.hypot(d.x - x, d.z - z) < NEAR);
  if (old) { old.deep = Math.min(DEEP, Math.max(old.deep, deep) + deep * .15); old.r = Math.min(1.25, old.r + .03); }
  else { if (harm.dents.length >= DENTS) harm.dents.splice(harm.dents.indexOf(harm.dents.reduce((a, b) => (b.deep < a.deep ? b : a))), 1); harm.dents.push({x, y: Math.min(.62, car.high * .4), z, r: Math.min(1.2, .5 + force * .045), dx: nx, dz: nz, deep}); }
  harm.all = Math.min(1, harm.all + (force - LEAST) * .032);
  const end = z >= 0 ? 0 : 1;
  if (force > 5) harm.glass[end] = Math.min(1, harm.glass[end] + (force - 3) * .07);
  if (force > 6.5 && ends && !harm.hang[end]) harm.hang[end] = (Math.sign(x) || 1) * Math.min(1, force * .07);
  harm.news++;
  return harm;
}

/** Who pushes whom. Cars that are hit roll on as a Handling of their own until they stand; those of the town drive on after a while. */
export class Crashes {
  constructor(traffic) { Object.assign(this, {traffic, loose: new Map(), hurt: new Set(), seen: null}); }

  /** Makes the solid of a car one that gives way. */
  arm(car) {
    if (car.slim || car.driver && car.driver !== 'town') return; // those of players are moved by their own pages
    Object.assign(car.solid, {mass: car.long * car.wide * car.high * 112, speeds: () => { const h = this.loose.get(car); if (h) { const dx = Math.sin(h.heading), dz = Math.cos(h.heading); return {x: dx * h.speed + dz * h.side, z: dz * h.speed - dx * h.side}; } return {x: car.dx * car.speed, z: car.dz * car.speed}; }, strike: blow => this.strike(car, blow)});
  }

  strike(car, {x, z, nx, nz, dv, force}) {
    const {traffic, loose} = this, {city} = traffic; let h = loose.get(car);
    if (dv < .25 && !h) return;
    if (!h) { h = new Handling(city.solids, car, traffic.dry).put(car.x, car.y, car.z, car.heading); h.speed = car.speed; loose.set(car, h); h.still = 0; }
    const dx = Math.sin(h.heading), dz = Math.cos(h.heading), vx = nx * dv, vz = nz * dv, ox = x - h.x, oz = z - h.z, bulk = (car.long ** 2 + car.wide ** 2) / 12;
    h.speed += vx * dx + vz * dz; h.side += vx * dz - vz * dx; h.spin = clamp(h.spin + (oz * nx - ox * nz) * dv / bulk * .7, -3, 3);
    if (dv > .8) h.still = 0;
    this.bruise(car, {ahead: ox * dx + oz * dz, aside: ox * dz - oz * dx, nx: nx * dz - nz * dx, nz: nx * dx + nz * dz, force: Math.max(dv, force * .7)});
    if (car.lane) { car.speed = 0; car.halted = Math.max(car.halted ?? 0, 3 + Math.min(8, force * .7)); if (force > 3) car.angry = .9; }
  }
  bruise(car, blow) { if (dent(car, blow)) this.hurt.add(car); }

  /** The car that somebody here drives (the player, Saqr) ran into something: h is its Handling. Gives how hard. */
  own(car, h) {
    const {blow} = h; if (!blow || blow === car.felt) return 0;
    car.felt = blow; this.bruise(car, blow); h.weak = car.harm?.all ?? 0; h.bias = car.harm ? clamp((car.harm.dents[0]?.x ?? 0), -1, 1) * car.harm.all : 0;
    return blow.force;
  }

  update(dt) {
    const {traffic, loose, hurt} = this;
    for (const [car, h] of loose) {
      const lane = car.lane, had = car.solid; if (had) traffic.solid(car, false);
      h.update(dt, {hand: true, brake: lane ? 1 : .45}, {top: 60, people: traffic.onFootBy(car)}); this.own(car, h);
      Object.assign(car, {x: h.x, z: h.z, heading: h.heading});
      h.still = Math.hypot(h.speed, h.side) < .08 && Math.abs(h.spin) < .05 ? h.still + dt : 0;
      const slip = Math.hypot(h.speed, h.side); car.slips = slip > 1 ? h.slips : null;
      traffic.level(car, dt); traffic.rock(car, dt, h.pull, h.push);
      if (car.driver !== 'town' && car.driver || h.still > .25 || !traffic.cars.has(car.id)) {
        loose.delete(car); car.slips = null;
        if (lane && car.lane) car.astray = {x: car.x, z: car.z, a: car.heading}; else if (!car.driver) { Object.assign(car, {speed: 0, v: 0, strayed: true}); traffic.level(car, 0); }
      }
      if (had) traffic.solid(car, true);
    }
    for (const car of hurt) {
      if (!traffic.cars.has(car.id) || car.fresh) { this.mend(car); continue; } // drives in again somewhere else, as another car
      const {harm} = car; harm.age = (harm.age ?? 0) + (car.driver === 'me' ? 0 : dt);
      if (harm.age > 150 && !(car.near ?? false)) this.mend(car);
    }
  }
  /** Where a car of the town is while it is pushed about, and after that until it is back on its lane. Called when flow.js has put it on its lane. */
  place(car, dt) {
    if (car.fresh) { car.astray = null; car.halted = 0; if (this.loose.has(car)) this.loose.delete(car); return; }
    const h = this.loose.get(car); if (h) { Object.assign(car, {x: h.x, z: h.z, heading: h.heading, speed: 0, turn: 0}); return; }
    const o = car.astray; if (!o) return;
    if (o.from === undefined) {
      Object.assign(o, {from: true, x: o.x - car.x, z: o.z - car.z, a: wrap(o.a - car.heading)});
      const {dx, dz} = car.lane.path.at(car.s, {}), on = o.x * dx + o.z * dz; // what it was pushed along its lane it has driven
      if (on > 0 && car.s + on < car.lane.length - 1) { car.s += on; o.x -= dx * on; o.z -= dz * on; car.x += dx * on; car.z += dz * on; car.rx += dx * on; car.rz += dz * on; }
    }
    if (!(car.halted > 0)) { const k = Math.exp(-car.speed * dt / 4.5); o.x *= k; o.z *= k; o.a *= k; }
    car.x += o.x; car.z += o.z; car.heading += o.a;
    if (Math.hypot(o.x, o.z) < .02 && Math.abs(o.a) < .01) car.astray = null;
  }
  /** As new. */
  mend(car) { car.harm = null; this.hurt.delete(car); this.look?.forget(car); }
}

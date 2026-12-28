// Where the cars of the town drive and why they stop: along plan.lanes, at red, behind each other, before people and before whatever players leave in the way.
// Only numbers here; traffic.js shows them. Every car has its front wheels on its lane and pulls the rear ones after it, as a real one does.
import {lights} from '../plan/lanes.js';
import {Path, randomOf} from '../people/passers.js';

const LINE = 1.1; // metres nearer to a stop line than to another car
const PULL = 1.7, BRAKE = 3, FULL = 8.5; // metres a second, a second: starting, usual braking, braking for somebody
const LOOK = 60, NOWHERE = {gap: LOOK, speed: 99};
const PATIENT = {block: 16, any: 60}, FADE = 1.4; // seconds that a car stands before a vehicle of a player, or for whatever reason, until it gives up and drives elsewhere; parts of it that go in a second then
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/** Things with x, z that can be asked for by place. */
export class Near {
  constructor(size = 12) { this.size = size; this.cells = new Map(); }
  fill(list) { for (const c of this.cells.values()) c.length = 0; for (const p of list) this.add(p); return this; }
  add(p) { const k = Math.floor(p.x / this.size) * 10007 + Math.floor(p.z / this.size); let c = this.cells.get(k); if (!c) this.cells.set(k, c = []); c.push(p); }
  /** Calls see(thing) for everything within r of a place. */
  each(x, z, r, see) {
    const {size, cells} = this;
    for (let i = Math.floor((x - r) / size); i <= Math.floor((x + r) / size); i++) for (let j = Math.floor((z - r) / size); j <= Math.floor((z + r) / size); j++) for (const p of cells.get(i * 10007 + j) ?? []) if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) see(p);
  }
}

export class Flow {
  /** around: metres round the viewer in which cars drive; the ones that get further off come in again at the edge. */
  constructor(plan, {around = 190, seed = 5} = {}) {
    Object.assign(this, {plan, around, rng: randomOf(seed), cars: [], next: 0, walkers: new Near(), blocks: new Near(), junctions: new Map(plan.junctions.map(j => [j.index, j]))});
    this.lanes = plan.lanes.map(l => ({...l, path: new Path(l.line), cars: [], leaving: [], claims: new Set(), wide: plan.streets[l.street]?.half ?? 0}));
    this.crossings = plan.crossings.map(c => ({...c, walk: []})); // walk: who is on it, {s: metres across the street from its middle, v: how fast they go that way}
    this.cuts = new Map(); // turn -> crossings that it leads over, and where: {c, s}
    for (const l of this.lanes) {
      if (l.junction !== undefined) this.cuts.set(l, this.crossings.filter(c => c.junction === l.junction).map(c => { const on = []; for (let s = 0; s < l.length; s += .5) { l.path.at(s, A); const dx = A.x - c.at[0], dz = A.z - c.at[1], off = dz * c.dir[0] - dx * c.dir[1]; if (Math.abs(off) < c.half && Math.abs(dx * c.dir[0] + dz * c.dir[1]) < c.wide / 2 + 1) on.push(off); } return on.length && {c, s: on[on.length >> 1]}; }).filter(Boolean));
      l.zebras = (l.giveWay ?? []).map(({crossing, along}) => { const c = this.crossings[crossing]; l.path.at(along, A); return {c, along, s: (A.z - c.at[1]) * c.dir[0] - (A.x - c.at[0]) * c.dir[1]}; });
    }
    // Ways that part only in the junction: up to where two cars would still touch.
    for (const l of this.lanes) if (l.junction !== undefined) l.beside = this.lanes.filter(o => o !== l && o.from === l.from && o.junction === l.junction).map(lane => { let s = 0; while (s < Math.min(l.length, lane.length)) { l.path.at(s, A); lane.path.at(s, B); if (Math.hypot(A.x - B.x, A.z - B.z) > 2.6) break; s += .5; } return {lane, split: s}; });
    this.long = this.lanes.filter(l => l.junction === undefined && l.length > 30);
  }

  /** More or fewer cars. make() gives {long, nose: from the front axle to the front, base: between the axles, wide, bus}; go(car) hears of those that leave. */
  resize(count, viewer, make, go, seen) {
    while (this.cars.length > count) { const i = this.away(viewer, seen); if (i < 0) break; const [car] = this.cars.splice(i, 1); this.leave(car); go(car); }
    while (this.cars.length < count) {
      const car = Object.assign(make(this.rng), {id: `t${this.next++}`, s: 0, speed: 0, x: 0, z: 0, dx: 0, dz: 1, rx: 0, rz: 0, heading: 0, steer: 0, turn: 0, brake: 0, wait: 0, here: 1, lane: null, turning: null, claim: null});
      if (!this.place(car, viewer, seen ? .6 : .05, 60, seen)) return;
      this.cars.push(car);
    }
  }
  /** One that nobody sees. */
  away(viewer, seen) { return this.cars.findIndex(c => !seen?.(c.x, c.z)); }

  leave(car) { if (!car.lane) return; drop(car.lane.cars, car); drop(car.before?.leaving, car); car.claim?.claims.delete(car); car.lane = car.before = car.claim = null; }

  /** Puts a car on a street around the viewer. from: share of the reach that stays free; seen(x, z): whether somebody would see it appear. */
  place(car, viewer, from, tries, seen = null) {
    for (let k = 0; k < tries; k++) {
      const lane = this.long[Math.floor(this.rng() * this.long.length)], s = car.long + 2 + this.rng() * (lane.length - car.long - 14), at = lane.path.at(s, A), d = Math.hypot(at.x - viewer.x, at.z - viewer.z);
      if (car.bus && lane.wide < 9 || d < this.around * from || d > this.around * 1.15 || seen?.(at.x, at.z) || lane.cars.some(c => Math.abs(c.s - s) < c.long / 2 + car.long / 2 + 7)) continue;
      let taken = false; const mid = lane.path.at(s - car.base / 2, B); this.blocks.each(mid.x, mid.z, car.long / 2 + 3, () => { taken = true; }); if (taken) continue;
      this.leave(car);
      Object.assign(car, {s, speed: lane.speed * .6, wait: 0, fresh: true, gives: false, here: 1}); this.enter(car, lane);
      const back = lane.path.at(s - car.base, B); car.rx = back.x; car.rz = back.z; this.stand(car);
      return true;
    }
    return false;
  }
  arrive(viewer) { for (const c of this.cars) this.place(c, viewer, .04, 200); }

  enter(car, lane) {
    if (car.lane) { drop(car.lane.cars, car); drop(car.before?.leaving, car); car.before = car.lane; car.before.leaving.push(car); }
    car.lane = lane; lane.cars.push(car);
    let ways = lane.next; if (car.bus && lane.junction === undefined) { const ok = ways.filter(n => this.roomy(this.lanes[n], car)); if (ok.length) ways = ok; }
    car.turning = lane.junction === undefined ? this.lanes[ways[Math.floor(this.rng() * ways.length)]] : null;
  }
  /** Whether a long vehicle gets round a corner without driving over the kerb. Notes on the way which other turns its rear and its nose come close to (swept). */
  roomy(turn, car) {
    if (turn.roomy !== undefined) return turn.roomy;
    turn.swept = []; // the nose stands out before the front wheels and swings over the next lane
    const from = this.lanes[turn.from], to = this.lanes[turn.to], all = new Path([...from.line.slice(-3), ...turn.line.slice(1), ...to.line.slice(1, 4)]), p = {}; let r = null, ok = to.wide >= 5.5; const others = this.lanes.filter(l => l !== turn && l.junction === turn.junction && !turn.conflicts.includes(l.id));
    for (let s = 0; ok && s < all.length; s += .5) {
      all.at(s, p); r ??= {x: p.x - p.dx * car.base, z: p.z - p.dz * car.base}; const l = Math.hypot(p.x - r.x, p.z - r.z), dx = (p.x - r.x) / l, dz = (p.z - r.z) / l; r.x = p.x - dx * car.base; r.z = p.z - dz * car.base;
      for (const l of others) if (!turn.swept.includes(l) && [-car.nose / car.base, 0, .5, 1].some(k => { const x = p.x - dx * car.base * k, z = p.z - dz * car.base * k; for (let q = 0; q < l.length; q += 1) { l.path.at(q, A); if (Math.hypot(A.x - x, A.z - z) < car.wide / 2 + 1.2) return true; } return false; })) { turn.swept.push(l); (l.buses ??= []).push(turn); }
      if (s > 8) for (const side of [1, -1]) for (const at of [0, -.5, -1]) if (!this.plan.onRoad(p.x + dx * at * car.base + dz * side * car.wide * .46, p.z + dz * at * car.base - dx * side * car.wide * .46)) ok = false;
    }
    return turn.roomy = ok;
  }

  /** time: seconds all players share, for the lights; people: [{x, z, dx, dz, speed}]; blocks: [{x, z, r, vx, vz}] vehicles of players and what they left; seen(x, z): who is watched stays. */
  update(seconds, time, viewer, {people = [], blocks = [], seen = null} = {}) {
    const dt = Math.min(seconds, .1), {walkers, lanes} = this;
    walkers.fill(people); this.blocks.fill(blocks);
    for (const c of this.crossings) {
      c.walk.length = 0;
      if (Math.hypot(c.at[0] - viewer.x, c.at[1] - viewer.z) > this.around * 1.3) continue;
      walkers.each(c.at[0], c.at[1], c.half + 2.5, p => { const dx = p.x - c.at[0], dz = p.z - c.at[1], s = dz * c.dir[0] - dx * c.dir[1]; if (Math.abs(dx * c.dir[0] + dz * c.dir[1]) < c.wide / 2 + .6 && Math.abs(s) < c.half + (p.crossing === c.id ? 1.2 : .2)) c.walk.push({s, v: (p.dz * c.dir[0] - p.dx * c.dir[1]) * (p.speed ?? 0)}); });
    }
    for (const lane of lanes) {
      if (lane.cars.length > 1) lane.cars.sort((a, b) => a.s - b.s);
      if (lane.leaving.length) lane.leaving = lane.leaving.filter(c => c.before === lane && c.s - tail(c) < 1.5 || void (c.before === lane && (c.before = null)));
    }
    this.signals = new Map();
    for (const car of this.cars) this.drive(car, dt, time);
    for (const car of this.cars) {
      const far = Math.hypot(car.x - viewer.x, car.z - viewer.z);
      // Nobody is ever shut in for good: whoever stands too long goes away softly, also when somebody looks.
      car.gives ||= car.wait > (car.held?.r ? PATIENT.block : PATIENT.any); car.here = Math.min(1, Math.max(0, car.here + (car.gives ? -dt : dt) * FADE));
      if (far > this.around * 1.2 || car.wait > 40 && !seen?.(car.x, car.z) && far > 25 || !car.here) this.place(car, viewer, .7, car.here ? 5 : 60, seen);
    }
  }
  sign(junction, group, time) { let l = this.signals.get(junction); if (!l) { const j = this.junctions.get(junction); this.signals.set(junction, l = j.lights ? lights(j, time) : ['go', 'go']); } return l[group]; }

  /** What is in front in the lane and in those after it: {gap, speed}. */
  ahead(car) {
    const {lane} = car, nose = car.s + car.nose, after = lane.cars[lane.cars.indexOf(car) + 1]; let gap = LOOK, speed = 99;
    const beside = (turn, way) => { for (const {lane: other, split} of turn?.beside ?? []) for (const o of other.cars) { const rear = o.s - tail(o), g = way + rear - nose; if (rear < split && (o.s > car.s || turn !== lane) && g < gap) { gap = Math.max(0, g); speed = o.speed; } } };
    beside(lane, 0); if (car.turning) beside(car.turning, lane.length);
    if (after) { const g = after.s - tail(after) - nose; return g < gap ? {gap: g, speed: after.speed} : {gap, speed}; }
    for (const o of lane.leaving) if (o !== car && lane.length + o.s - tail(o) - nose < gap) { gap = lane.length + o.s - tail(o) - nose; speed = o.speed; } // has turned off, but its rear is still here
    let way = lane.length - nose, next = car.turning ?? this.lanes[lane.next[0]];
    for (let k = 0; k < 2 && next && way < LOOK; k++) {
      let first = null; for (const o of next.cars) if (o !== car && (!first || o.s < first.s)) first = o;
      if (first) { const g = way + first.s - tail(first); if (g < gap) { gap = g; speed = first.speed; } break; }
      way += next.length; next = k || next.junction === undefined ? null : this.lanes[next.next[0]];
    }
    return gap === LOOK ? NOWHERE : {gap, speed};
  }

  /** Whether a car may drive into the junction before it. Whoever may gets the way for itself until its rear is through. */
  mayGo(car, left, stops, time) {
    const {lane, turning} = car, sign = this.sign(lane.stop.junction, lane.stop.group, time);
    if (sign === 'stop' || sign === 'soon' && (left > stops && car.wait < 4 || lights(this.junctions.get(lane.stop.junction), time + left / Math.max(car.speed, 1))[lane.stop.group] === 'stop')) return false; // at yellow only who is over the line before red
    if (lane.cars.at(-1) !== car) return false; // somebody is still before it
    if (turning.conflicts.some(k => this.lanes[k].claims.size) || car.bus && turning.swept?.some(l => l.claims.size) || turning.buses?.some(l => [...l.claims].some(c => c.bus)) || this.cuts.get(turning).some(taken)) return false;
    const out = this.lanes[turning.next[0]]; let room = Infinity;
    for (const o of out.cars) room = Math.min(room, o.s - tail(o));
    for (const o of turning.claims) if (o !== car) room -= o.long + 2;
    if (room < car.long + 1.5) return false;
    car.claim?.claims.delete(car); // of the junction before
    car.claim = turning; turning.claims.add(car);
    return true;
  }

  drive(car, dt, time) {
    const {lane} = car, {speed} = car; let {gap, speed: their} = this.ahead(car), hard = false, limit = lane.speed;
    const halt = (d, v = 0) => { if (d < gap) { gap = Math.max(0, d); their = v; } };
    car.held = null;
    if (car.halted > 0) { car.halted -= dt; halt(0); hard = true; } // stands after a crash
    const line = lane.length - car.s - car.nose, stops = speed * speed / (2 * BRAKE);
    if (lane.stop && line < stops + 14) {
      if (car.claim === car.turning && line > 0 && (car.wait > 3 || line > stops + 1 && this.sign(lane.stop.junction, lane.stop.group, time) !== 'go')) { car.claim.claims.delete(car); car.claim = null; } // cannot use it: others may; or it has turned red while there still was room to stop
      if (car.claim !== car.turning && line > -1.5 && !this.mayGo(car, line, stops, time)) halt(line + LINE);
      limit = Math.min(limit, Math.sqrt(car.turning.speed ** 2 + 4 * Math.max(0, line + car.nose)));
    }
    for (const z of lane.zebras) { const d = z.along - z.c.wide / 2 - car.s - car.nose; if (d > -1 && d < 45 && taken(z)) halt(d); }
    // Whoever stands or goes where the car is about to be, on a crossing or not.
    const reach = car.nose + stops + 7, found = [];
    this.walkers.each(car.x + car.dx * reach / 2, car.z + car.dz * reach / 2, reach / 2 + 5, p => { found.push(p); });
    this.blocks.each(car.x + car.dx * reach / 2, car.z + car.dz * reach / 2, reach / 2 + 7, p => { found.push(p); });
    if (found.length) for (let d = 0; d < reach; d += .9) {
      const q = this.point(car, car.s + d), wide = car.wide / 2 + .1;
      for (const p of found) {
        const own = p.r ?? .4, soon = p.r ? 0 : .6 * (p.speed ?? 0), near = Math.min((p.x - q.x) ** 2 + (p.z - q.z) ** 2, soon ? (p.x + p.dx * soon - q.x) ** 2 + (p.z + p.dz * soon - q.z) ** 2 : Infinity);
        if (near < (wide + own) ** 2) { halt(d - car.nose - (p.r ? .6 : 1.3), p.r ? Math.max(0, (p.vx ?? 0) * q.dx + (p.vz ?? 0) * q.dz) : 0); hard ||= !p.r; car.held = p; }
      }
      if (gap < d - car.nose) break;
    }
    // Follow: as fast as allowed, as far behind as one can still stop (the intelligent driver model, by Treiber, Hennecke and Helbing).
    const wish = 1.7 + Math.max(0, speed * 1.1 + speed * (speed - their) / (2 * Math.sqrt(PULL * BRAKE))), pull = PULL * (car.bus ? .7 : 1) * (1 - (speed / limit) ** 4 - (gap < LOOK ? (wish / Math.max(gap, .1)) ** 2 : 0));
    const most = gap < speed * speed / (2 * BRAKE) || hard ? FULL : BRAKE * 1.6;
    let change = Math.max(-most, pull); if (gap < 1 && speed < 1.2 && their < 1) change = -most;
    car.speed = Math.max(0, speed + change * dt); if (gap < .25) car.speed = 0;
    car.pull = (car.speed - speed) / (dt || 1);
    car.wait = car.speed < .1 ? car.wait + dt : 0; car.brake = car.pull < -.7 || car.speed < .1 ? 1 : 0;
    car.s += car.speed * dt;
    if (car.claim && car.claim !== car.turning && car.lane !== car.claim && car.s - tail(car) > .5) { car.claim.claims.delete(car); car.claim = null; }
    if (car.s >= lane.length) { car.s -= lane.length; this.enter(car, car.turning ?? this.lanes[lane.next[0]]); }
    this.stand(car);
    const way = car.lane.way ?? (car.lane.stop && car.lane.length - car.s < 32 ? car.turning?.way : null);
    car.turn = way === 'left' ? 1 : way === 'right' ? -1 : 0;
  }

  /** The place so many metres along the way of a car, also beyond the end of its lane. */
  point(car, s) {
    let {lane, turning} = car;
    for (let k = 0; k < 2 && s > lane.length; k++) { s -= lane.length; lane = turning ?? this.lanes[lane.next[0]]; turning = null; }
    return lane.path.at(s, A);
  }

  /** Front wheels on the lane, the rear ones follow. */
  stand(car) {
    const f = car.lane.path.at(car.s, B), l = Math.hypot(f.x - car.rx, f.z - car.rz) || 1, dx = (f.x - car.rx) / l, dz = (f.z - car.rz) / l;
    car.rx = f.x - dx * car.base; car.rz = f.z - dz * car.base; car.dx = dx; car.dz = dz;
    const mid = car.front; car.x = f.x - dx * mid; car.z = f.z - dz * mid;
    car.heading = Math.atan2(dx, dz); car.steer += (Math.max(-.6, Math.min(.6, wrap(Math.atan2(f.dx, f.dz) - car.heading))) - car.steer) * .35;
  }
}
const A = {x: 0, z: 0, dx: 0, dz: 1}, B = {x: 0, z: 0, dx: 0, dz: 1};
const tail = car => car.long - car.nose;
/** Whether somebody on a zebra is where a car would cross it, or will be soon. */
const taken = ({c, s}) => c.walk.some(w => { const to = s - w.s; return Math.abs(to) < 2.3 || to * w.v > 0 && Math.abs(to) < Math.abs(w.v) * 3.4 + 2; });
function drop(list, item) { const i = list?.indexOf(item) ?? -1; if (i >= 0) list.splice(i, 1); }

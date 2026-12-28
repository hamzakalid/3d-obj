// How a car drives: gas, brakes, steering, what it bumps into. Pure numbers, no picture and no player, so that it can be tested alone.
//
// The rear axle runs where the car points, the front one where the wheels point; what is left of sideways speed is rubbed off by the tyres,
// quickly as a rule and slowly while the hand brake holds the rear wheels: that is the slide.
const USUAL = {gas: 5.4, stop: 9.5, aside: 7.2, lock: .62, quick: 1}; // of a car that says nothing else, see WAYS in kinds.js
const HAND = 6.5, BACK = 5.5, REVERSE = 3.4; // metres a second, a second; BACK: fastest backwards, metres a second
const GRIP = 9, SLIDE = 1.9; // how fast sideways speed goes
const BUMP = .12, RUB = .2, SPIN = 2.2, STEP = .3, ROOM = .35; // how much a wall gives back, and how much it slows down who slides along it; radians a second that a bump turns the car at most; heights a wheel climbs; radius of the corners of a car
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export class Handling {
  /**
   * solids: core/solids.js; size: {long, wide, high, front, base, way} of kinds.js; dry(x, z): whether a wheel may be there.
   * Put it somewhere with put().
   */
  constructor(solids, size, dry = () => true) {
    Object.assign(this, {solids, size, dry, way: {...USUAL, ...size.way}, x: 0, z: 0, y: 0, heading: 0, speed: 0, side: 0, spin: 0, steer: 0, turning: 0, pull: 0, hit: 0, held: false, stuck: 0, glide: null});
    const {long, wide} = size, hx = wide / 2 - ROOM, hz = long / 2 - ROOM, r = wide / 2, rows = Math.max(1, Math.ceil((long - wide) / (wide * .7)));
    // The car as round pieces: one at each corner, and big ones along its middle. [aside, ahead, radius]
    this.pieces = [[hx, hz, ROOM], [-hx, hz, ROOM], [hx, -hz, ROOM], [-hx, -hz, ROOM], ...Array.from({length: rows + 1}, (_, i) => [0, (long / 2 - r) * (1 - 2 * i / rows), r])];
    this.rear = size.front - size.base; // of the middle of the car; below zero
  }
  put(x, y, z, heading) { Object.assign(this, {x, y, z, heading, speed: 0, side: 0, spin: 0, steer: 0, turning: 0, pull: 0, stuck: 0, glide: null, good: {x, z, heading}}); return this; }

  /** Metres that the car needs to stand. */
  get stops() { return this.speed * this.speed / (2 * this.way.stop); }

  /**
   * hands: {gas: 0..1, brake: 0..1, x: -1..1 (right), hand: bool}; top: metres a second that the ground allows; people: [{x, z, dx, dz, speed}] near by, whom the car never touches.
   */
  update(seconds, {gas = 0, brake = 0, x = 0, hand = false}, {top = 25, people = []} = {}) {
    const before = this.speed, from = this.heading; this.hit = 0; this.held = false;
    if (this.glide) return this.slip(seconds);
    for (let left = Math.min(seconds, .25); left > 1e-6;) {
      const s = Math.min(left, 1 / 60, .3 / Math.max(1, Math.abs(this.speed))); left -= s;
      this.wheels(s, gas, brake, x, hand, top);
      this.guard(s, people);
      this.roll(s, hand, people);
    }
    this.pull = seconds ? (this.speed - before) / seconds : 0;
    const way = Math.hypot(this.x - (this.was?.x ?? this.x), this.z - (this.was?.z ?? this.z)); this.was = {x: this.x, z: this.z};
    this.stuck = Math.max(gas, brake) > .3 && !this.held && way < .3 * seconds ? this.stuck + seconds : 0;
    if (this.stuck > 1) { this.stuck = 0; this.glide ??= this.loosen(); }
    this.turning = seconds ? wrap(this.heading - from) / seconds : 0;
    return this;
  }

  /** What engine, brakes and the steering wheel do. */
  wheels(s, gas, brake, x, hand, top) {
    let {speed} = this; const {size: {base}, way} = this, v = Math.abs(speed), slow = d => { speed = Math.sign(speed) * Math.max(0, Math.abs(speed) - d * s); };
    if (gas > .02 && speed > -.2) { if (speed < top * gas ** .5) speed += way.gas * gas * (1 - (Math.max(0, speed) / top) ** 2 * .85) * s; } else if (gas > .02) slow(way.stop * gas);
    if (brake > .02 && speed > .2) slow(way.stop * brake); else if (brake > .02 && !hand && gas < .02) speed = Math.max(Math.min(speed, -BACK * brake), speed - REVERSE * brake * s);
    if (hand) slow(HAND);
    if (gas < .02 && brake < .02) slow(1.1 + .0022 * v * v);
    if (speed > top) speed = Math.max(top, speed - 4.5 * s); // grass, or a narrow street
    this.speed = speed;
    const most = Math.min(way.lock, Math.atan(base * way.aside / Math.max(1, v * v))), goal = -x * most, quick = way.quick * (2.6 - 1.5 * Math.min(1, v / 22)) * (Math.abs(goal) < Math.abs(this.steer) ? 1.7 : 1);
    this.steer += clamp(goal - this.steer, -quick * s, quick * s);
  }

  /** Slows down for whoever is where the car is about to be. */
  guard(s, people) {
    if (!people.length || Math.abs(this.speed) < .05) return;
    const {size: {long, wide}, way: {stop}, rear, speed} = this, ahead = speed > 0 ? 1 : -1, dx = Math.sin(this.heading), dz = Math.cos(this.heading), rx = this.x + dx * rear, rz = this.z + dz * rear, bend = Math.tan(this.steer) / this.size.base, nose = ahead > 0 ? long / 2 - rear : long / 2 + rear;
    let most = Infinity;
    for (const p of people) for (const later of [0, .45]) {
      const px = p.x + (p.dx ?? 0) * (p.speed ?? 0) * later - rx, pz = p.z + (p.dz ?? 0) * (p.speed ?? 0) * later - rz, f = (px * dx + pz * dz) * ahead, o = px * dz - pz * dx, d = f - nose;
      if (d < -.6 || d > this.stops + 5 || Math.abs(o - bend * f * f / 2) > wide / 2 + .6) continue;
      most = Math.min(most, Math.sqrt(2 * stop * Math.max(0, d - .9)));
    }
    if (Math.abs(speed) > most) { this.speed = ahead * Math.max(most, Math.abs(speed) - stop * 1.7 * s); this.held = true; }
  }

  /** Moves the car on and out of whatever it ran into. */
  roll(s, hand, people) {
    const {rear, size: {base}} = this, was = {x: this.x, z: this.z, heading: this.heading};
    let dx = Math.sin(was.heading), dz = Math.cos(was.heading);
    const touched = people.map(p => Math.max(0, this.touches(p)));
    const turn = this.speed * Math.tan(this.steer) / base * (hand && Math.abs(this.speed) > 4 ? 1.55 : 1) * s, rx = this.x + dx * rear + (dx * this.speed + dz * this.side) * s, rz = this.z + dz * rear + (dz * this.speed - dx * this.side) * s;
    this.heading += turn + this.spin * s; this.spin *= Math.exp(-6 * s);
    dx = Math.sin(this.heading); dz = Math.cos(this.heading);
    this.x = rx - dx * rear; this.z = rz - dz * rear;
    // The way it went before does not turn with the car: part of it is sideways now.
    if (hand) this.side -= this.speed * Math.sin(turn);
    this.side *= Math.exp(-(hand ? SLIDE : GRIP) * s);
    this.bounce();
    this.y = this.solids.floor(this.x, this.z, this.y + STEP);
    if (people.some((p, i) => this.touches(p) > touched[i] + 1e-4)) { Object.assign(this, was); this.speed = this.side = this.spin = 0; this.held = true; }
  }

  /** How deep somebody would stand in the car; below zero: not at all. */
  touches({x, z}) {
    const {size: {long, wide}} = this, px = x - this.x, pz = z - this.z, dx = Math.sin(this.heading), dz = Math.cos(this.heading);
    return Math.min(long / 2 + .3 - Math.abs(px * dx + pz * dz), wide / 2 + .24 - Math.abs(px * dz - pz * dx));
  }

  /** Out of walls, trees and other cars, turning along them; not into the sea. */
  bounce() {
    const {pieces, solids, size: {long, high}} = this, P = this.probe ??= {x: 0, y: 0, z: 0}, heavy = long * long / 5;
    let clear = false;
    for (let again = 0; again < 10 && !clear; again++) {
      clear = true;
      const dx = Math.sin(this.heading), dz = Math.cos(this.heading); let deepest = 1e-4, nx = 0, nz = 0, lx = 0, lz = 0;
      for (const [aside, ahead, r] of pieces) {
        const ox = dx * ahead + dz * aside, oz = dz * ahead - dx * aside; P.x = this.x + ox; P.z = this.z + oz; P.y = this.y;
        solids.move(P, 0, 0, {r, tall: high, step: STEP});
        let px = P.x - this.x - ox, pz = P.z - this.z - oz, deep = Math.hypot(px, pz);
        if (deep <= 1e-4 && r === ROOM && !this.dry(this.x + ox, this.z + oz)) { const way = this.ashore(this.x + ox, this.z + oz); px = way[0] * .12; pz = way[1] * .12; deep = Math.hypot(px, pz); }
        if (deep > deepest) { deepest = deep; nx = px / deep; nz = pz / deep; lx = ox; lz = oz; }
      }
      const post = this.pierced(dx, dz); if (post && post.deep > deepest) { ({nx, nz, lx, lz} = post); deepest = post.deep; }
      if (!nx && !nz) break;
      clear = false;
      const arm = lz * nx - lx * nz, share = 1 / (1 + arm * arm / heavy); // part of the push turns the car, the rest moves it
      this.x += nx * deepest * share; this.z += nz * deepest * share; this.heading += clamp(deepest * share * arm / heavy, -.05, .05);
      const vx = dx * this.speed + dz * this.side, vz = dz * this.speed - dx * this.side, into = -(vx * nx + vz * nz);
      if (into > 0) {
        this.hit = Math.max(this.hit, into);
        const k = into * (1 + BUMP) * (.35 + .65 * share), along = Math.hypot(vx + nx * into, vz + nz * into), rub = 1 - Math.min(1, RUB * into / (along || 1)), wx = (vx + nx * into) * rub + nx * (k - into), wz = (vz + nz * into) * rub + nz * (k - into);
        this.speed = wx * dx + wz * dz; this.side = (wx * dz - wz * dx) * .5;
        this.spin = clamp(this.spin + k * arm / heavy, -SPIN, SPIN);
      }
    }
    // Wedged in: back to where it last stood free.
    if (!clear && this.inside()) { const {good} = this; Object.assign(this, good); this.speed *= -.2; this.side = this.spin = 0; } else this.good = {x: this.x, z: this.z, heading: this.heading};
  }
  /** The deepest thing between the round pieces: posts, trunks and the corners of walls. */
  pierced(dx, dz) {
    const {solids, size: {long, wide, high}, y} = this, reach = Math.hypot(long, wide) / 2; let best = null;
    const see = (x, z, r) => {
      const px = x - this.x, pz = z - this.z, f = px * dx + pz * dz, a = px * dz - pz * dx, inF = long / 2 - Math.abs(f), inA = wide / 2 - Math.abs(a);
      if (inF < -r || inA < -r) return;
      let u = 0, v = 0, deep;
      if (inF >= 0 && inA >= 0) { deep = Math.min(inF, inA) + r; if (inF < inA) u = -Math.sign(f) || 1; else v = -Math.sign(a) || 1; } // it is in the car: out by the nearest side
      else { const df = Math.max(0, -inF), da = Math.max(0, -inA), d = Math.hypot(df, da); deep = r - d; u = -Math.sign(f) * df / d; v = -Math.sign(a) * da / d; }
      if (deep > (best?.deep ?? 1e-4)) best = {deep, nx: dx * u + dz * v, nz: dz * u - dx * v, lx: px, lz: pz};
    };
    solids.near(this.x - reach, this.z - reach, this.x + reach, this.z + reach, s => {
      if (s.to <= y + STEP || s.from >= y + high) return;
      if (s.p) for (let i = 0; i < s.p.length; i += 2) see(s.p[i], s.p[i + 1], .03); else see(s.x, s.z, s.r);
    });
    return best;
  }
  /** Whether anything still sticks in it by more than a hand's width. */
  inside() {
    const {solids, size: {high}} = this, P = this.probe, dx = Math.sin(this.heading), dz = Math.cos(this.heading);
    if (this.pierced(dx, dz)?.deep > .06) return true;
    return this.pieces.some(([aside, ahead, r]) => { const x = this.x + dx * ahead + dz * aside, z = this.z + dz * ahead - dx * aside; if (r === ROOM && !this.dry(x, z)) return true; P.x = x; P.z = z; P.y = this.y; solids.move(P, 0, 0, {r, tall: high, step: STEP}); return Math.hypot(P.x - x, P.z - z) > .06; });
  }
  /** Whether it could stand somewhere. */
  fits(x, z, heading) { const {x: a, z: b, heading: h} = this; Object.assign(this, {x, z, heading}); const ok = !this.inside(); Object.assign(this, {x: a, z: b, heading: h}); return ok; }
  /** Whether it could roll on from there, one way or the other. */
  leads(x, z, heading) { const dx = Math.sin(heading), dz = Math.cos(heading); return [1, -1].some(k => [.5, 1, 1.6, 2.4].every(d => this.fits(x + dx * d * k, z + dz * d * k, heading))); }
  /** Wedged in across a gap, neither end free: the nearest place from which it can drive on, or null when it can do so already. */
  loosen() {
    const {x, z, heading} = this; if (this.leads(x, z, heading)) return null;
    for (const far of [0, .4, .8, 1.3, 2, 3]) for (let turn = 0; turn <= 1.6; turn += .2) for (const side of turn ? [1, -1] : [1]) for (let i = 0; i < (far ? 8 : 1); i++) {
      const a = i / 4 * Math.PI, to = {x: x + Math.cos(a) * far, z: z + Math.sin(a) * far, heading: heading + turn * side};
      if (this.fits(to.x, to.z, to.heading) && this.leads(to.x, to.z, to.heading)) return {from: {x, z, heading}, to, t: 0};
    }
    return null;
  }
  /** Slides there softly. */
  slip(seconds) {
    const {glide} = this, {from, to} = glide; glide.t = Math.min(1, glide.t + seconds / .8);
    const k = glide.t * glide.t * (3 - 2 * glide.t); for (const n of ['x', 'z', 'heading']) this[n] = from[n] + (to[n] - from[n]) * k;
    Object.assign(this, {speed: 0, side: 0, spin: 0, pull: 0, turning: 0, y: this.solids.floor(this.x, this.z, this.y + STEP)});
    if (glide.t === 1) { this.glide = null; this.good = {...to}; }
    return this;
  }
  /** The direction in which there is ground to drive on. */
  ashore(x, z) {
    for (const r of [.6, 1.6, 4]) { let sx = 0, sz = 0; for (let i = 0; i < 12; i++) { const a = i / 6 * Math.PI, ax = Math.cos(a), az = Math.sin(a); if (this.dry(x + ax * r, z + az * r)) { sx += ax; sz += az; } } const l = Math.hypot(sx, sz); if (l > .1) return [sx / l, sz / l]; }
    return [Math.sign(this.good.x - x), Math.sign(this.good.z - z)];
  }
}

/** Whether a car may be at a place: on land, not in the lake, and on the piers that are wide enough. */
export function dryLand(plan, {inside, onLine}) {
  const {land, coast, piers, sea} = plan, wide = piers.filter(p => p.half >= 3.5);
  return (x, z) => {
    if (wide.some(p => { const n = onLine([x, z], [p.from, p.to]); return n.far < p.half - .3 && Math.hypot(x - p.to[0], z - p.to[1]) > 10; })) return true;
    if (land.toLake(x, z) > -1.2 || land.height(x, z) < sea + .35) return false;
    const middle = x > -330 && x < 330 && z > -290 && z < 290;
    return middle || inside([x, z], coast) && onLine([x, z], coast, true).far > 2.5;
  };
}

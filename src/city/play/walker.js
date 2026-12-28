// Somebody who walks, runs and jumps through the town: where they are and how fast, without any picture.
const GRAVITY = 18, UP = 5.3, TICK = 1 / 60;
const START = 10, STOP = 14; // metres a second, each second: how quickly one is under way, and stands
const KNEE = .42; // how deep one wades
const REACH = .18; // metres ahead and behind that count for kerbs: the leading foot is on it before the middle of the body
const LEDGE = .25; // how much too low a jump may be
const STOREY = 1.5, AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]]; // how far above the ground a floor may have been built; it is a floor when it goes on in every direction
const SHOVE = 2.5; // metres a second at which a car moves somebody aside
const APART = 1.2, NEW = 2; // metres a second at which one gets out of somebody else after having been put down there (the lift, travelling), and for how many seconds
const PLANT = 2.3, SHARP = 2, BRAKE = 16; // metres a second from which on, and by how much of a turn, whoever turns round plants a foot; how hard that stops them
const HIGH = 1.15, NARROW = .11, SIDES = 2.3, BACK = 1.7; // metres one climbs up at most, half of what a wall must be wide for that; metres a second sideways and backwards
const CORNER = .43, SLIP = 1.5; // metres that somebody may be beside a gap and still gets through; how fast they are led there
const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)), wrap = d => Math.atan2(Math.sin(d), Math.cos(d)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Walker {
  /** faces: set it to a heading, and they look there wherever they walk (aiming, fighting), or to null; looks: the same for whoever sees with their own eyes. */
  /** solids: core/solids.js; water(x, z): height of the water at a place, where there is any. */
  constructor(solids, {r = .28, tall = 1.75, step = .42, water = () => -Infinity} = {}) {
    Object.assign(this, {solids, water, tall, shape: {r, tall, step}, flying: {r, tall, step: LEDGE}, at: {x: 0, y: 0, z: 0}, speed: {x: 0, y: 0, z: 0}, standing: true, heading: 0, turning: 0, swing: 0, jumped: false, landed: false, fell: 0, depth: 0,
      faces: null, looks: null, pivot: null, climb: null, aside: 0, stood: 0, among: [], base: 0, touch: 0, way: 0, real: 0, push: 0, wants: 0, heavy: 0, trouble: 0, tried: 0, anchor: {x: 0, z: 0}, good: [], freed: false, fresh: 0});
  }

  /** Puts them down somewhere, on the ground or on a floor not above `y`; without `y` also on what was built over the ground there, such as the football pitch; beside it when there is no room. */
  put(x, z, heading = this.heading, y = this.solids.ground(x, z) + this.shape.step) {
    const {at} = this; let floor = this.solids.floor(x, z, y);
    if (arguments.length < 4 && !this.open(x, z, floor)) { const high = this.solids.floor(x, z, y + STOREY); if (AROUND.every(([a, b]) => Math.abs(this.solids.floor(x + a, z + b, y + STOREY) - high) < .1)) floor = high; }
    Object.assign(at, {x, z, y: floor}); Object.assign(this.speed, {x: 0, y: 0, z: 0});
    Object.assign(this, {standing: true, heading, turning: 0, swing: 0, touch: 0, real: 0, push: 0, wants: 0, heavy: 0, trouble: 0, tried: 0, good: [], pivot: null, climb: null, aside: 0});
    if (!this.open(x, z, floor)) {
      // Whoever gets up from a bench or out of a car makes a step forwards, if there is room, and is not moved to where they do not look.
      const step = [.08, .16, .24, .32, .4, .5].map(r => ({x: x + Math.sin(heading) * r, z: z + Math.cos(heading) * r})).find(p => this.open(p.x, p.z, this.solids.floor(p.x, p.z, y)));
      if (step) Object.assign(at, step, {y: this.solids.floor(step.x, step.z, y)}); else this.beside(x, z, y);
    }
    this.base = at.y; Object.assign(this.anchor, {x: at.x, z: at.z}); this.fresh = NEW;
  }

  /** Whether somebody can stand at a place with the feet at y. */
  open(x, z, y) {
    const p = {x, y, z}; this.solids.move(p, 0, 0, this.shape);
    return Math.hypot(p.x - x, p.z - z) < .03 && y > this.water(x, z) - KNEE;
  }
  /** The nearest free place around a point. */
  beside(x, z, y = this.at.y + this.shape.step) {
    for (let r = .4; r < 60; r *= 1.18) for (let i = 0, n = Math.min(40, Math.ceil(r * 6) + 6); i < n; i++) {
      const a = i / n * 2 * Math.PI, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r, floor = this.solids.floor(px, pz, Math.max(y, this.solids.ground(px, pz) + this.shape.step));
      if (this.open(px, pz, floor)) { Object.assign(this.at, {x: px, y: floor, z: pz}); this.base = floor; return true; }
    }
    return false;
  }
  /** Out of wherever somebody is stuck: back to where they walked freely, or to the nearest free ground. */
  free() {
    const {at, good} = this, back = good.findLast(g => Math.hypot(g.x - at.x, g.z - at.z) > .8 && this.open(g.x, g.z, g.y));
    if (back) Object.assign(at, back); else this.beside(at.x, at.z);
    Object.assign(this.speed, {x: 0, y: 0, z: 0}); Object.assign(this, {base: at.y, standing: true, trouble: 0, tried: 0, touch: 0, push: 0, freed: true, good: [], pivot: null, climb: null});
  }

  /** Metres a second over the ground, in the direction they look. */
  get pace() { return this.speed.x * Math.sin(this.heading) + this.speed.z * Math.cos(this.heading); }
  /** Metres a second to their left. */
  get drift() { return this.speed.x * Math.cos(this.heading) - this.speed.z * Math.sin(this.heading); }

  /** way: wanted heading or null to stand; fast: wanted metres a second; jump: true to jump. */
  update(seconds, way, fast, jump = false) {
    const from = this.heading, time = seconds > 0 ? Math.min(seconds, .25) : 0;
    this.jumped = this.landed = this.freed = false;
    if (jump) this.wants = .15; // just before landing it counts too
    if (way !== null && !(Number.isFinite(way) && fast > .05)) way = null;
    for (let left = time; left > 1e-6; left -= TICK) this.tick(Math.min(left, TICK), way, fast);
    this.turning = time ? wrap(this.heading - from) / time : 0;
    if (time) this.watch(time, way, fast);
    return this;
  }

  tick(s, way, fast) {
    const {at, speed, shape, solids} = this, touching = this.touch > 0;
    this.touch -= s; this.wants -= s; this.heavy -= s;
    if (this.climb) { this.mount(s); return; }
    const faces = this.faces ?? this.looks;

    // Turning begins and ends softly. Along a wall one looks where the wall lets one go.
    const look = faces !== null ? faces : way === null ? null : this.pivot ? way : touching && this.real > .25 && Math.abs(wrap(this.way - way)) < 1.35 ? this.way : way, off = look === null ? 0 : wrap(look - this.heading), most = this.standing ? 10.5 - Math.min(5, this.real) : 2.5;
    const pull = (look === null ? 260 : 130) * s;
    this.swing += clamp(clamp(off * 13, -most, most) - this.swing, -pull, pull);
    this.heading = wrap(this.heading + this.swing * s);

    // One walks where one looks: whoever turns round slows down for it. Feet never slide sideways.
    const free = faces !== null && way !== null, dir = (touching || free) && way !== null ? way : this.heading, dx = Math.sin(dir), dz = Math.cos(dir), wade = 1 - .55 * Math.min(1, this.depth / KNEE);
    const go = way === null ? 0 : (free ? this.sideways(way, fast) : fast) * wade * (this.heavy > 0 ? .35 : 1) * (touching || free ? 1 : Math.max(.12, 1 - Math.abs(off) * .7));
    if (faces !== null) this.pivot = null; else if (this.standing && !this.pivot && !touching && way !== null && this.push > PLANT && Math.abs(wrap(way - this.heading)) > SHARP) this.pivot = {dir: Math.atan2(speed.x, speed.z), v: Math.hypot(speed.x, speed.z)};
    if (this.pivot && (!this.standing || touching || way === null || Math.abs(wrap(way - this.pivot.dir)) < 1.2)) this.pivot = null;
    if (this.pivot) { // they brake on the way they came while they turn, and push off when they are round
      const {pivot} = this; pivot.v = Math.max(0, pivot.v - BRAKE * s); speed.x = Math.sin(pivot.dir) * pivot.v; speed.z = Math.cos(pivot.dir) * pivot.v; this.push = 0;
      if (pivot.v < .1 && Math.abs(wrap(way - this.heading)) < .8) this.pivot = null;
    } else if (this.standing && faces !== null) { // in any direction, whichever way they look
      const wx = dx * go - speed.x, wz = dz * go - speed.z, far = Math.hypot(wx, wz), k = far ? Math.min(1, (way === null ? STOP : START * 1.3) * s / far) : 0; speed.x += wx * k; speed.z += wz * k; this.push = Math.max(0, this.pace);
    } else if (this.standing) {
      const have = speed.x * dx + speed.z * dz, side = touching ? 0 : Math.exp(-22 * s);
      this.push += clamp(go - this.push, -STOP * s, START * s);
      speed.x = dx * this.push + (speed.x - dx * have) * side; speed.z = dz * this.push + (speed.z - dz * have) * side;
    } else { const k = 1 - Math.exp(-(Math.hypot(speed.x, speed.z) < go * .7 ? 16 : 1.6) * s); speed.x += (dx * go - speed.x) * k; speed.z += (dz * go - speed.z) * k; } // one gets a little further than one jumped

    this.squeeze(s, way, go); if (this.standing) this.stood = at.y;
    const x = at.x, z = at.z, was = Math.hypot(speed.x, speed.z);
    let hit = solids.move(at, speed.x * s, speed.z * s, this.standing ? shape : this.flying);
    hit = this.pass(s) || hit;
    hit = this.shore(x, z) || hit;
    const mx = at.x - x, mz = at.z - z, far = Math.hypot(mx, mz);
    if (hit) { // what is left of the speed, and where it goes
      const k = far ? Math.min(1, was * s / far) / s : 0;
      speed.x = mx * k; speed.z = mz * k; this.touch = .12;
      if (far > .2 * s) { this.way = touching ? this.way + wrap(Math.atan2(mx, mz) - this.way) * (1 - Math.exp(-14 * s)) : Math.atan2(mx, mz); }
    }
    this.real += (Math.min(was, far / s) - this.real) * (1 - Math.exp(-20 * s));
    this.push = Math.min(this.push, this.standing && !hit ? Infinity : Math.min(was, far / s) * 1.6 + .5); // whoever runs into a wall starts anew

    if ((this.wants > 0 || !this.standing && hit && speed.y < 2.5) && this.ledge(way)) { this.wants = 0; return; }
    if (this.wants > 0 && this.standing) {
      if (way !== null && this.real > .2) { const v = Math.max(Math.hypot(speed.x, speed.z), Math.min(fast, 1.2)), h = Math.atan2(speed.x, speed.z), to = h + clamp(wrap(way - h), -.9, .9); speed.x = Math.sin(to) * v; speed.z = Math.cos(to) * v; } // where they want to go, not where they happen to be going
      this.pivot = null; speed.y = UP; this.standing = false; this.jumped = true; this.wants = 0; }
    const floor = this.floor(far > 1e-5 ? mx / far : 0, far > 1e-5 ? mz / far : 0);
    if (this.standing && at.y - floor < shape.step + .1) {
      // On slopes the feet stay on the ground exactly; only kerbs and steps are taken softly.
      const by = floor - this.base; if (Math.abs(by) < .035) at.y += by;
      at.y += (floor - at.y) * (1 - Math.exp(-s * 15)); speed.y = 0;
    } else {
      this.standing = false; speed.y -= GRAVITY * s; at.y += speed.y * s;
      if (speed.y > 0 && this.under()) { at.y -= speed.y * s; speed.y = 0; }
      if (at.y <= floor && speed.y <= 0) { this.fell = -speed.y; this.heavy = Math.min(.5, (this.fell - 6.5) * .12); speed.y = 0; this.standing = this.landed = true; if (floor - at.y < .06) at.y = floor; }
    }
    this.base = floor;
    this.depth = Math.max(0, Math.min(KNEE, this.water(at.x, at.z) - at.y));
  }

  /** How fast somebody goes who looks somewhere else. */
  sideways(way, fast) { const off = Math.abs(wrap(way - this.heading)), side = Math.min(fast, SIDES), back = Math.min(fast, BACK); return off < Math.PI / 2 ? fast + (side - fast) * ease((off - .5) / 1.07) : side + (back - side) * ease((off - Math.PI / 2) / .9); }

  /** Whoever walks against the edge of a door or between two tables a little beside the gap is led into it. */
  squeeze(s, way, go) {
    const {at, solids, shape} = this; if (way === null || this.touch <= 0 || !this.standing || this.real > go * .45) { this.aside = 0; return; }
    const dx = Math.sin(way), dz = Math.cos(way); let side = 0;
    for (let d = .07; d <= CORNER && !side; d += .07) for (const k of this.aside < 0 ? [-1, 1] : [1, -1]) {
      const p = {x: at.x + dz * d * k, y: at.y, z: at.z - dx * d * k}, x = p.x, z = p.z;
      if (solids.move(p, 0, 0, shape) && Math.hypot(p.x - x, p.z - z) > .015) continue;
      if (solids.move(p, dx * .4, dz * .4, shape) || Math.abs(p.x - x - dx * .4) + Math.abs(p.z - z - dz * .4) > .01 || !this.dry(p.x, p.z)) continue;
      side = k; break;
    }
    this.aside = side; if (side) solids.move(at, dz * side * SLIP * s, -dx * side * SLIP * s, shape);
  }

  /** Something low right ahead that one can get on: then they climb instead of jumping against it. */
  ledge(way) {
    const {at, solids, heading, shape: {step}} = this, dir = way ?? heading, dx = Math.sin(dir), dz = Math.cos(dir), reach = .62 + Math.min(.3, this.real * .1), most = this.stood + HIGH; if (way === null && !this.standing) return false;
    for (let d = .3; d <= reach; d += .08) {
      const x = at.x + dx * d, z = at.z + dz * d, top = solids.floor(x, z, most), up = top - at.y; if (up <= (this.standing ? step : .1)) continue;
      if ([[dx, dz], [-dz, dx], [dz, -dx]].some(([a, b]) => Math.abs(solids.floor(x + a * NARROW * (a === dx ? 2 : 1), z + b * NARROW * (b === dz ? 2 : 1), most) - top) > .06)) return false;
      const to = {x: x + dx * NARROW, y: top, z: z + dz * NARROW}, eye = at.y + Math.max(1.3, up + .3); if (!this.open(to.x, to.z, top) || solids.ray({x: at.x, y: eye, z: at.z}, {x: to.x, y: eye, z: to.z}, .1) < 1) return false;
      if ([.35, .8].some(far => !this.dry(to.x + dx * far, to.z + dz * far, top + .1))) return false; // nobody climbs over a railing into the sea
      this.climb = {time: 0, long: .24 + up * .32, from: {...at}, to}; this.jumped = this.standing; this.standing = false; this.pivot = null; this.speed.y = 0; return true;
    }
    return false;
  }
  /** Up first, then over the edge. */
  mount(s) {
    const {climb, at, speed} = this, {from, to, long} = climb, u = Math.min(1, (climb.time += s) / long), k = ease((u - .3) / .7), y = from.y + (to.y - from.y) * ease(u / .7), x = from.x + (to.x - from.x) * k, z = from.z + (to.z - from.z) * k, off = wrap(Math.atan2(to.x - from.x, to.z - from.z) - this.heading);
    this.heading = wrap(this.heading + off * (1 - Math.exp(-14 * s)));
    speed.x = (x - at.x) / s; speed.z = (z - at.z) / s; speed.y = (y - at.y) / s; Object.assign(at, {x, y, z}); this.base = y; this.touch = 0; this.push = this.real = Math.hypot(speed.x, speed.z);
    if (u === 1) { Object.assign(this, {climb: null, standing: true, landed: true, fell: 2, base: to.y}); speed.y = 0; this.push = this.real = .8; speed.x = Math.sin(this.heading) * .8; speed.z = Math.cos(this.heading) * .8; }
  }

  /** Down with bent knees, or up again. False when there is no room for the head. */
  crouch(tall = this.tall) {
    const {at: {x, y, z}, shape, flying} = this, p = {x, y, z}; if (tall > shape.tall) { this.solids.move(p, 0, 0, {...shape, tall}); if (Math.hypot(p.x - x, p.z - z) > .02) return false; }
    shape.tall = flying.tall = tall; return true;
  }
  /** Whether the head is in an awning or a ceiling, that would push them out sideways. */
  under() { const {at: {x, y, z}} = this, p = {x, y, z}; this.solids.move(p, 0, 0, this.flying); return Math.hypot(p.x - x, p.z - z) > .02; }

  /** The floor under the feet: a kerb counts from the moment the leading foot is over it until the other one has left it. */
  floor(dx, dz) {
    const {at, solids, standing} = this, reach = at.y + (standing ? this.shape.step : LEDGE), here = solids.floor(at.x, at.z, reach); let y = here;
    if (standing && (dx || dz)) for (const d of [REACH, -REACH]) { const f = solids.floor(at.x + dx * d, at.z + dz * d, reach); if (f - here > .05 && f <= reach && f > y) y = f; }
    return y;
  }

  /** Other people and cars: one is pushed aside softly, never through a wall. among: [{x, z, r}] or [{x, z, dx, dz, long, wide}]. */
  pass(s) {
    const {at, speed, shape: {r}} = this; let px = 0, pz = 0, car = false; this.fresh -= s;
    for (const b of this.among) {
      const dx = at.x - b.x, dz = at.z - b.z;
      if (b.r) { const d = Math.hypot(dx, dz), deep = r + b.r - d, any = d > .01 ? 0 : Math.random() * 6.3; if (deep > 0) { px += (any ? Math.sin(any) : dx / d) * deep; pz += (any ? Math.cos(any) : dz / d) * deep; } continue; }
      const along = dx * b.dx + dz * b.dz, side = dz * b.dx - dx * b.dz, a = b.long / 2 + r - Math.abs(along), c = b.wide / 2 + r - Math.abs(side); if (a <= 0 || c <= 0) continue; car = true;
      if (a < c) { const k = Math.sign(along) * a; px += b.dx * k; pz += b.dz * k; } else { const k = (Math.sign(side) || 1) * c; px -= b.dz * k; pz += b.dx * k; }
    }
    const deep = Math.hypot(px, pz); if (!deep) return false;
    // Nobody is shoved about: people only keep one from walking on, whatever another player says about where they are; a car pushes slowly.
    const k = Math.min(1 - Math.exp(-24 * s), Math.max(Math.hypot(speed.x, speed.z) * 1.5, car ? SHOVE : this.fresh > 0 ? APART : 0) * s / deep); if (!k) return false;
    this.solids.move(at, px * k, pz * k, this.shape);
    return true;
  }

  /** Whether one can wade there. */
  dry(x, z, y = this.at.y + this.shape.step) { return this.solids.floor(x, z, y) >= this.water(x, z) - KNEE; }
  /** Too deep: along the edge, or not at all. */
  shore(x, z) {
    const {at} = this, ok = (a, b) => this.dry(a, b);
    if (ok(at.x, at.z)) return false;
    if (ok(at.x, z)) at.z = z; else if (ok(x, at.z)) at.x = x; else { at.x = x; at.z = z; }
    return true;
  }

  /** Remembers where one walked freely, and helps out whoever tries in all directions and gets nowhere. */
  watch(seconds, way, fast) {
    const {at, anchor, good} = this, last = good.at(-1);
    if (this.standing && this.touch <= 0 && (!last || Math.hypot(last.x - at.x, last.z - at.z) > 2.5)) { good.push({...at}); if (good.length > 8) good.shift(); }
    if (Math.hypot(at.x - anchor.x, at.z - anchor.z) > .6) { Object.assign(anchor, {x: at.x, z: at.z}); this.trouble = this.tried = 0; }
    if (way === null || this.touch <= 0 || this.real > fast * .25) return;
    this.trouble += seconds; this.tried |= 1 << Math.floor((wrap(way) / Math.PI + 1) * 3.999);
    let ways = 0; for (let b = this.tried; b; b &= b - 1) ways++;
    if (this.trouble > 2.5 && ways >= 5) this.free();
  }
}

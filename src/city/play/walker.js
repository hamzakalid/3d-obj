// Somebody who walks, runs and jumps through the town: where they are and how fast, without any picture.
const GRAVITY = 18, UP = 5.3, TICK = 1 / 60;
const START = 10, STOP = 14; // metres a second, each second: how quickly one is under way, and stands
const KNEE = .42; // how deep one wades
const REACH = .18; // metres ahead and behind that count for kerbs: the leading foot is on it before the middle of the body
const LEDGE = .25; // how much too low a jump may be
const wrap = d => Math.atan2(Math.sin(d), Math.cos(d)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Walker {
  /** solids: core/solids.js; water(x, z): height of the water at a place, where there is any. */
  constructor(solids, {r = .28, tall = 1.75, step = .42, water = () => -Infinity} = {}) {
    Object.assign(this, {solids, water, shape: {r, tall, step}, flying: {r, tall, step: LEDGE}, at: {x: 0, y: 0, z: 0}, speed: {x: 0, y: 0, z: 0}, standing: true, heading: 0, turning: 0, swing: 0, jumped: false, landed: false, fell: 0, depth: 0,
      among: [], base: 0, touch: 0, way: 0, real: 0, push: 0, wants: 0, heavy: 0, trouble: 0, tried: 0, anchor: {x: 0, z: 0}, good: [], freed: false});
  }

  /** Puts them down somewhere, on the ground or on a floor not above `y`; beside it when there is no room. */
  put(x, z, heading = this.heading, y = this.solids.ground(x, z) + this.shape.step) {
    const {at} = this, floor = this.solids.floor(x, z, y);
    Object.assign(at, {x, z, y: floor}); Object.assign(this.speed, {x: 0, y: 0, z: 0});
    Object.assign(this, {standing: true, heading, turning: 0, swing: 0, touch: 0, real: 0, push: 0, wants: 0, heavy: 0, trouble: 0, tried: 0, good: []});
    if (!this.open(x, z, floor)) this.beside(x, z, y);
    this.base = at.y; Object.assign(this.anchor, {x: at.x, z: at.z});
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
    Object.assign(this.speed, {x: 0, y: 0, z: 0}); Object.assign(this, {base: at.y, standing: true, trouble: 0, tried: 0, touch: 0, push: 0, freed: true, good: []});
  }

  /** Metres a second over the ground, in the direction they look. */
  get pace() { return this.speed.x * Math.sin(this.heading) + this.speed.z * Math.cos(this.heading); }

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

    // Turning begins and ends softly. Along a wall one looks where the wall lets one go.
    const look = way === null ? null : touching && this.real > .25 && Math.abs(wrap(this.way - way)) < 1.35 ? this.way : way, off = look === null ? 0 : wrap(look - this.heading), most = this.standing ? 10.5 - Math.min(5, this.real) : 2.5;
    const pull = (look === null ? 260 : 130) * s;
    this.swing += clamp(clamp(off * 13, -most, most) - this.swing, -pull, pull);
    this.heading = wrap(this.heading + this.swing * s);

    // One walks where one looks: whoever turns round slows down for it. Feet never slide sideways.
    const dir = touching && way !== null ? way : this.heading, dx = Math.sin(dir), dz = Math.cos(dir), wade = 1 - .55 * Math.min(1, this.depth / KNEE);
    const go = way === null ? 0 : fast * wade * (this.heavy > 0 ? .35 : 1) * (touching ? 1 : Math.max(.12, 1 - Math.abs(off) * .7));
    if (this.standing) {
      const have = speed.x * dx + speed.z * dz, side = touching ? 0 : Math.exp(-22 * s);
      this.push += clamp(go - this.push, -STOP * s, START * s);
      speed.x = dx * this.push + (speed.x - dx * have) * side; speed.z = dz * this.push + (speed.z - dz * have) * side;
    } else { const k = 1 - Math.exp(-(Math.hypot(speed.x, speed.z) < go * .7 ? 16 : 1.6) * s); speed.x += (dx * go - speed.x) * k; speed.z += (dz * go - speed.z) * k; } // one gets a little further than one jumped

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

    if (this.wants > 0 && this.standing) { speed.y = UP; this.standing = false; this.jumped = true; this.wants = 0; }
    const floor = this.floor(far > 1e-5 ? mx / far : 0, far > 1e-5 ? mz / far : 0);
    if (this.standing && at.y - floor < shape.step + .1) {
      // On slopes the feet stay on the ground exactly; only kerbs and steps are taken softly.
      const by = floor - this.base; if (Math.abs(by) < .035) at.y += by;
      at.y += (floor - at.y) * (1 - Math.exp(-s * 15)); speed.y = 0;
    } else {
      this.standing = false; speed.y -= GRAVITY * s; at.y += speed.y * s;
      if (at.y <= floor && speed.y <= 0) { this.fell = -speed.y; this.heavy = Math.min(.5, (this.fell - 6.5) * .12); speed.y = 0; this.standing = this.landed = true; if (floor - at.y < .06) at.y = floor; }
    }
    this.base = floor;
    this.depth = Math.max(0, Math.min(KNEE, this.water(at.x, at.z) - at.y));
  }

  /** The floor under the feet: a kerb counts from the moment the leading foot is over it until the other one has left it. */
  floor(dx, dz) {
    const {at, solids, standing} = this, reach = at.y + (standing ? this.shape.step : LEDGE), here = solids.floor(at.x, at.z, reach); let y = here;
    if (standing && (dx || dz)) for (const d of [REACH, -REACH]) { const f = solids.floor(at.x + dx * d, at.z + dz * d, reach); if (f - here > .05 && f <= reach && f > y) y = f; }
    return y;
  }

  /** Other people and cars: one is pushed aside softly, never through a wall. among: [{x, z, r}] or [{x, z, dx, dz, long, wide}]. */
  pass(s) {
    const {at, shape: {r}} = this; let px = 0, pz = 0;
    for (const b of this.among) {
      const dx = at.x - b.x, dz = at.z - b.z;
      if (b.r) { const d = Math.hypot(dx, dz), deep = r + b.r - d; if (deep > 0) { px += (d > .01 ? dx / d : 1) * deep; pz += (d > .01 ? dz / d : 0) * deep; } continue; }
      const along = dx * b.dx + dz * b.dz, side = dz * b.dx - dx * b.dz, a = b.long / 2 + r - Math.abs(along), c = b.wide / 2 + r - Math.abs(side); if (a <= 0 || c <= 0) continue;
      if (a < c) { const k = Math.sign(along) * a; px += b.dx * k; pz += b.dz * k; } else { const k = (Math.sign(side) || 1) * c; px -= b.dz * k; pz += b.dx * k; }
    }
    if (!px && !pz) return false;
    const k = 1 - Math.exp(-24 * s);
    this.solids.move(at, px * k, pz * k, this.shape);
    return true;
  }

  /** Too deep: along the edge, or not at all. */
  shore(x, z) {
    const {at, solids, shape, water} = this, ok = (a, b) => solids.floor(a, b, at.y + shape.step) >= water(a, b) - KNEE;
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

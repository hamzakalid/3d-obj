// How a flock lives on its square: the birds stand, walk a little, peck, make way for people, fly up together when somebody runs at them, circle over the
// roofs and come down again where it is quiet. Only numbers here, no pictures; life.js puts them on the screen with bird.js.

/**
 * walk: metres a second, step: metres; near(speed): how close somebody may come before a bird flies; way: from how much further it walks aside; fast: metres a second in the air;
 * beat: wing beats a second climbing and cruising; glide: share of the time without beating; round, high: circle over the roofs; away: seconds in the air; peck: how fond of it.
 */
export const KINDS = {
  pigeon: {walk: .3, step: .07, near: v => .3 + .45 * v + .13 * v * v, way: 1.2, fast: 9, beat: [8.5, 5.6], glide: .25, round: [11, 17], high: [11, 15], away: [7, 14], peck: .6, space: .24, size: [.93, 1.05]},
  gull: {walk: .34, step: .11, near: v => .9 + .7 * v + .13 * v * v, way: 1.8, fast: 8, beat: [4.2, 2.8], glide: .6, round: [18, 28], high: [9, 15], away: [10, 22], peck: .22, space: .6, size: [.94, 1.08]}
};
const SLOPE = .38; // how steep they come in
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), round = a => a - TAU * Math.floor((a + Math.PI) / TAU), towards = (from, to, most) => from + clamp(round(to - from), -most, most);

export class Flock {
  /**
   * at: [x, z] the middle; reach: metres they walk away from it; over: [x, z] the middle of their circles in the air; free(x, z): may one stand there; floor(x, z): how high that is;
   * clear(a, b): is the way through the air free. active: whether they are here at all at this hour.
   */
  constructor({kind = 'pigeon', at, over = at, reach = 7, count = 12, free = () => true, floor = () => 0, clear = () => true, random = Math.random, active = true}) {
    Object.assign(this, {kind, is: KINDS[kind], at, over, reach, free, floor, clear, random, birds: [], angle: random() * TAU, turn: random() < .5 ? -1 : 1, active, calm: 0});
    for (let i = 0; i < count; i++) this.birds.push({
      x: at[0], y: 0, z: at[1], heading: random() * TAU, vx: 0, vy: 0, vz: 0, state: active ? 'stand' : 'gone', wait: random() * 3, beat: random() * TAU, spread: 0, peck: 0, pecks: 0, stride: 0, pitch: 0, roll: 0, amp: 1, look: random() * .4,
      size: this.between(this.is.size), plumage: Math.floor(random() * 16), goal: null, off: [(random() - .5) * 7, (random() - .5) * 3, (random() - .5) * 7], pace: this.between([.8, 1.25]), rest: 0, alarm: Infinity
    });
    if (active) for (const b of this.birds) { const g = this.spot(b, []) ?? at; b.x = g[0]; b.z = g[1]; b.y = floor(b.x, b.z); }
  }

  between([a, b]) { return a + (b - a) * this.random(); }

  /** A free place to stand, away from people and from the others; null when there is none just now. */
  spot(bird, threats) {
    const {at, reach, birds, is} = this;
    for (let i = 0; i < 12; i++) {
      const a = this.random() * TAU, r = reach * Math.sqrt(this.random()), x = at[0] + Math.sin(a) * r, z = at[1] + Math.cos(a) * r;
      if (!this.free(x, z) || threats.some(t => Math.hypot(t.x - x, t.z - z) < is.near(t.speed) + 2.5)) continue;
      if (birds.some(b => b !== bird && b.state !== 'gone' && Math.hypot((b.goal ?? [b.x])[0] - x, (b.goal ?? [0, b.z])[1] - z) < is.space * 1.6)) continue;
      return [x, z];
    }
    return null;
  }

  /** threats: [{x, z, y, speed}] everybody who moves on the ground near by; active: false sends them to their roofs for the night. */
  update(dt, threats, active = this.active) {
    this.active = active;
    this.angle += this.turn * this.is.fast / ((this.is.round[0] + this.is.round[1]) / 2) * dt; // the flock's way round, for all of them
    this.calm = Math.max(0, this.calm - dt);
    for (const b of this.birds) {
      if (b.state === 'gone') { if (active && this.calm === 0) this.arrive(b); continue; }
      if (b.state === 'fly' || b.state === 'land' || b.state === 'leave') this.air(b, dt, threats); else this.ground(b, dt, threats);
    }
  }

  /** Somebody gave them a fright: this one and those near it, one after the other. */
  fright(bird, from) {
    const heard = from?.speed > 2.4 ? 9 : 2.5; // somebody who runs scares them all, somebody who strolls only those in the way
    for (const b of this.birds) {
      if (b.state === 'fly' || b.state === 'leave' || b.state === 'gone') continue;
      const d = Math.hypot(b.x - bird.x, b.z - bird.z); if (d > heard) continue;
      const late = b === bird ? 0 : .04 + d * .05 + this.random() * .12; if (late < b.alarm) { b.alarm = late; b.from = from; }
    }
    this.calm = Math.max(this.calm, this.between(this.is.away));
  }

  ground(b, dt, threats) {
    const {is, at, reach} = this;
    b.spread = Math.max(0, b.spread - dt * 4.5); b.pitch *= Math.max(0, 1 - dt * 9); b.roll = 0; b.alarm -= dt;
    let close = Infinity, from = null;
    for (const t of threats) {
      if (Math.abs((t.y ?? b.y) - b.y) > 2.5) continue;
      const d = Math.hypot(t.x - b.x, t.z - b.z) - is.near(t.speed); if (d < close) { close = d; from = t; }
    }
    if (close < 0 && b.alarm > 1e6) this.fright(b, from);
    if (b.alarm <= 0 || !this.active) { this.rise(b, b.from); return; }
    // Makes way on foot while there is time for it.
    if (close < is.way && b.state !== 'aside') { b.state = 'aside'; b.wait = .5 + this.random() * .5; }
    b.wait -= dt;
    let speed = 0, want = b.heading;
    if (b.state === 'aside') {
      if (from) want = Math.atan2(b.x - from.x, b.z - from.z) + b.look; speed = is.walk * 2.1;
      if (b.wait < 0 && close > is.way) { b.state = 'stand'; b.wait = this.random(); }
    } else if (b.state === 'walk') {
      const dx = b.goal[0] - b.x, dz = b.goal[1] - b.z; want = Math.atan2(dx, dz); speed = is.walk * b.pace;
      if (dx * dx + dz * dz < .01 || b.wait < 0) { b.state = 'stand'; b.goal = null; b.wait = .2 + this.random() * 1.4; }
    } else if (b.state === 'peck') {
      // Down quickly, a moment there, up again, a few times.
      if (b.wait < 0) { if (--b.pecks > 0) b.wait = .42 + this.random() * .22; else { b.state = 'stand'; b.wait = .3 + this.random() * 1.5; } }
    } else if (b.wait < 0) {
      const far = Math.hypot(b.x - at[0], b.z - at[1]) > reach, what = this.random();
      if (!far && what < is.peck) { b.state = 'peck'; b.pecks = 1 + Math.floor(this.random() * 4); b.wait = .5; }
      else {
        const a = far ? Math.atan2(at[0] - b.x, at[1] - b.z) + this.random() - .5 : b.heading + (this.random() - .5) * 3, l = this.between([.4, 2]), goal = [b.x + Math.sin(a) * l, b.z + Math.cos(a) * l];
        if (this.free(...goal)) { b.state = 'walk'; b.goal = goal; b.wait = l / is.walk + 1; } else b.wait = .2;
      }
    }
    const goal = b.state === 'peck' && b.wait > .12 && b.wait < .34 ? 1 : 0; b.peck += clamp(goal - b.peck, -dt * 7, dt * 9);
    if (!speed || b.peck > .15) { b.stride = 0; return; }
    const off = Math.abs(round(want - b.heading)); b.heading = towards(b.heading, want, dt * 6);
    if (off > 1.2) return;
    // Not into another bird, and not where nobody can stand.
    let x = b.x + Math.sin(b.heading) * speed * dt, z = b.z + Math.cos(b.heading) * speed * dt;
    for (const o of this.birds) { if (o === b || o.spread > .5 || o.state === 'gone') continue; const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz); if (d < is.space && d > 1e-4) { x += dx / d * (is.space - d) * .3; z += dz / d * (is.space - d) * .3; } }
    if (!this.free(x, z)) { b.look = -b.look + (this.random() - .5); b.heading += (this.random() < .5 ? -1 : 1) * dt * 5; if (b.state === 'walk') { b.state = 'stand'; b.goal = null; b.wait = .3; } b.stride = 0; return; }
    b.stride = (b.stride || 1e-3) + Math.hypot(x - b.x, z - b.z) / is.step * Math.PI;
    b.x = x; b.z = z; b.y = this.floor(x, z);
  }

  /** Off the ground: steeply up, away from whoever comes. */
  rise(b, from) {
    let a = from ? Math.atan2(b.x - from.x, b.z - from.z) : b.heading;
    a += (this.random() - .5) * 1.1;
    for (let i = 0; i < 6 && !this.clear(b, {x: b.x + Math.sin(a) * 7, y: b.y + 5, z: b.z + Math.cos(a) * 7}); i++) a += 1.1; // rather past a wall than into it
    Object.assign(b, {state: 'fly', goal: null, alarm: Infinity, from: null, peck: 0, stride: 0, vx: Math.sin(a) * 2.6, vy: 2.4, vz: Math.cos(a) * 2.6, heading: a, rest: this.between(this.is.away), up: 0, look: this.random() * .4 - .2, test: .2, amp: 1});
    this.onRise?.(b);
  }

  /** Comes from far over the roofs in the morning. */
  arrive(b) { const a = this.random() * TAU, h = this.between([22, 30]); Object.assign(b, {state: 'fly', x: this.over[0] + Math.sin(a) * 95, z: this.over[1] + Math.cos(a) * 95, y: this.floor(...this.at) + h, vx: -Math.sin(a) * 8, vy: 0, vz: -Math.cos(a) * 8, spread: 1, heading: a + Math.PI, rest: 2 + this.random() * 8, up: 0, test: .3, goal: null, alarm: Infinity, amp: 1}); }

  air(b, dt, threats) {
    const {is, over, random} = this, base = this.floor(...this.at); b.spread = Math.min(1, b.spread + dt * 8); b.rest -= dt; b.test -= dt; b.up = Math.max(0, b.up - dt);
    let tx, ty, tz, most = is.fast, near = Infinity;
    if (b.state === 'land') {
      const [gx, gz] = b.goal, d = Math.hypot(gx - b.x, gz - b.z), gy = this.floor(gx, gz); near = Math.hypot(d, b.y - gy);
      if (threats.some(t => Math.hypot(t.x - gx, t.z - gz) < is.near(t.speed) + .8)) { b.state = 'fly'; b.goal = null; b.rest = 2 + random() * 4; b.up = 1; }
      else if (near < .06) { Object.assign(b, {state: 'stand', x: gx, y: gy, z: gz, vx: 0, vy: 0, vz: 0, wait: .3 + random(), goal: null, alarm: Infinity}); return; }
      // In along a flat slope; whoever is still too high for it turns down round the place first.
      const slope = gy + clamp((d - .4) * SLOPE, 0, 9), over = b.y - slope, aside = d > 1.2 ? this.turn * clamp((over - .6) / 2.2, 0, 1) * 1.45 : 0, a = Math.atan2(gx - b.x, gz - b.z) - aside;
      tx = b.x + Math.sin(a) * d; tz = b.z + Math.cos(a) * d; ty = slope; most = clamp(near * 1.35 + .35, .5, is.fast);
      if (b.test < 0 && near > 3) { b.test = .3; if (!this.clear(b, {x: b.x + b.vx * .9, y: b.y + b.vy * .5, z: b.z + b.vz * .9})) { b.state = 'fly'; b.goal = null; b.rest = 1 + random() * 3; b.up = 1.2; } }
    }
    if (b.state !== 'land') {
      if (!this.active && b.state !== 'leave') { b.state = 'leave'; b.way = this.angle + random() * .8; }
      if (b.state === 'leave') { tx = over[0] + Math.sin(b.way) * 130; tz = over[1] + Math.cos(b.way) * 130; ty = base + 26; if (Math.hypot(b.x - over[0], b.z - over[1]) > 105) { b.state = 'gone'; return; } }
      else { const r = (is.round[0] + is.round[1]) / 2, a = this.angle + b.look * .8 + this.turn * .55; tx = over[0] + Math.sin(a) * r + b.off[0]; tz = over[1] + Math.cos(a) * r + b.off[2]; ty = base + (is.high[0] + is.high[1]) / 2 + b.off[1] + (b.up > 0 ? 7 : 0); }
      if (b.test < 0) { // now and then a look ahead, and down for a place to land
        b.test = .3 + random() * .12;
        if (!this.clear(b, {x: b.x + b.vx * 1.1, y: b.y + b.vy * .6, z: b.z + b.vz * 1.1})) b.up = 1.2;
        else if (b.state === 'fly' && b.rest < 0 && this.calm === 0 && Math.hypot(b.x - this.at[0], b.z - this.at[1]) < is.round[1] * 1.6) { const g = this.spot(b, threats); if (g && this.clear(b, {x: g[0], y: this.floor(...g) + .6, z: g[1]})) { b.state = 'land'; b.goal = g; } }
      }
    }
    const dx = tx - b.x, dy = ty - b.y, dz = tz - b.z, d = Math.hypot(dx, dy, dz) || 1, k = 1 - Math.exp(-dt * (b.state === 'land' ? 3.2 + 3 / Math.max(.4, near) : 1.7)), wx = b.vx, wz = b.vz;
    let gx = dx / d * most, gy = clamp(dy * 1.1, -4.5, b.up > 0 ? 6 : 3.4), gz = dz / d * most;
    if (b.state === 'land') gy = clamp(dy * 2.2, -3.6, 2);
    if (b.up > 0 && b.state !== 'land') { gx *= .45; gz *= .45; }
    if (b.y - base < 2.6) for (const t of threats) { // round people, not through them: aside to the nearer side as soon as one is in the way
      const ex = t.x - b.x, ez = t.z - b.z, e = Math.hypot(ex, ez), v = Math.hypot(b.vx, b.vz); if (e > 3 || v < .3) continue;
      const fx = b.vx / v, fz = b.vz / v, ahead = ex * fx + ez * fz, side = ex * fz - ez * fx; if (ahead < -.3 || Math.abs(side) > .9) continue;
      const push = (side > 0 ? -1 : 1) * (.9 - Math.abs(side)) * 26 * dt; b.vx += fz * push; b.vz -= fx * push;
    }
    b.vx += (gx - b.vx) * k; b.vy += (gy - b.vy) * Math.min(1, k * 1.6); b.vz += (gz - b.vz) * k;
    b.x += b.vx * dt; b.y = Math.max(this.floor(b.x, b.z) + (b.state === 'land' ? 0 : .05), b.y + b.vy * dt); b.z += b.vz * dt;
    if (b.y - base < 1.9) for (const t of threats) { const ex = b.x - t.x, ez = b.z - t.z, e = Math.hypot(ex, ez); if (e < .5 && e > 1e-3) { b.x = t.x + ex / e * .5; b.z = t.z + ez / e * .5; } } // never nearer than an arm
    // How it holds itself: nose up while climbing or braking, over to the side of the turn, wings busy when it costs strength.
    const fast = Math.hypot(b.vx, b.vz), heading = fast > .5 ? Math.atan2(b.vx, b.vz) : b.heading, before = b.heading; b.heading = towards(before, heading, dt * 7);
    const bend = dt > 0 ? clamp(round(Math.atan2(b.vx, b.vz) - Math.atan2(wx, wz)) / dt * fast * .075, -.95, .95) : 0, brake = b.state === 'land' && near < 2.2 ? .65 : 0, climbs = b.vy > .6 || brake > 0 || fast < 5;
    b.roll += ((fast > 1.5 ? -bend : 0) - b.roll) * Math.min(1, dt * 5); b.pitch += (clamp(b.vy / Math.max(3, fast), -.5, .75) * .8 + brake - b.pitch) * Math.min(1, dt * 7);
    const glides = !climbs && (b.vy < -1 || (b.beat * .02 + b.off[0]) % 1 < is.glide); b.amp += ((glides ? .42 : climbs ? 1.45 : 1) - b.amp) * Math.min(1, dt * 6);
    if (glides) b.beat += round(.55 - b.beat) * Math.min(1, dt * 5) + 1e-4; else b.beat += TAU * is.beat[climbs ? 0 : 1] * b.pace * dt;
  }
}

/** Gulls that hang in the wind over the water, the same for everybody who looks: a place on a slow circle for each moment of the shared clock. Writes into `o`; dt only for the wings, which nobody compares. */
export function soar({at, round: r, high, turn, phase}, t, dt, o = {}) {
  const speed = 7.2, w = turn * speed / r, a = phase + w * t, q = phase * 7, cx = at[0] + Math.sin(t / 47 + q) * 12, cz = at[1] + Math.cos(t / 61 + q) * 9;
  const flap = .5 + .5 * Math.sin(t * .43 + q) + .3 * Math.sin(t * 1.1 + q * 3), busy = clamp((flap - .72) * 5, 0, 1);
  o.x = cx + Math.sin(a) * r; o.z = cz + Math.cos(a) * r; o.y = high + Math.sin(t / 9 + q) * 1.6 + Math.sin(t / 3.7 + q) * .35;
  o.heading = Math.atan2(Math.cos(a) * w * r + Math.cos(t / 47 + q) * 12 / 47, -Math.sin(a) * w * r - Math.sin(t / 61 + q) * 9 / 61);
  o.roll = -turn * Math.min(.5, speed * speed / (r * 9.8) * 1.15); o.pitch = Math.cos(t / 9 + q) * .05 + busy * .06; o.spread = 1; o.peck = 0; o.stride = 0;
  o.amp = .42 + .63 * busy; o.beat ??= .55; o.beat += busy > .02 ? TAU * 2.6 * dt : round(.55 - o.beat) * Math.min(1, dt * 4);
  return o;
}

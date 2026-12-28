// A football as numbers: it rolls, flies, bounces off everything in core/solids.js and swims. From the same kick it takes the same way for all players.
export const R = .11, TICK = 1 / 60;
const GRAVITY = 9.8, SPRING = .58, OFF_WALL = .55, ROLL = .75, GRASS = .36, AIR = .08, WET = 2.4; // how much of the speed a bounce leaves; metres a second lost each second on the ground, and shares of the speed lost there, in the air and in water
const BESIDE = .2; // metres to the right of the middle that somebody leads it, before the right foot, where the camera sees it too
const STEEP = .07, QUIET = .06; // slope that a ball does not lie still on; metres a second below which it lies

export class Ball {
  /** solids: core/solids.js; water(x, z): height of the water, where there is any. */
  constructor(solids, water = () => -Infinity) { Object.assign(this, {solids, water, at: {x: 0, y: 0, z: 0}, v: {x: 0, y: 0, z: 0}, still: true, wet: false, bounced: 0, shape: {r: R, tall: 2 * R, step: .03}}); }

  /** at: its lowest point; v: metres a second. */
  put(at, v = {x: 0, y: 0, z: 0}) { Object.assign(this.at, at); Object.assign(this.v, v); this.still = false; this.wet = false; }
  get speed() { return Math.hypot(this.v.x, this.v.y, this.v.z); }

  /** One tick. people: [{x, y, z, r}] that it bounces off softly. bounced: how hard it came down or hit something just now. */
  tick(people = []) {
    this.bounced = 0; if (this.still) return;
    const {at, v, solids, shape} = this, s = TICK, x = at.x, z = at.z;
    const wall = solids.move(at, v.x * s, v.z * s, shape);
    if (wall) this.off(at.x - x - v.x * s, at.z - z - v.z * s, OFF_WALL);
    for (const p of people) { const dx = at.x - p.x, dz = at.z - p.z, d = Math.hypot(dx, dz), up = at.y - (p.y ?? at.y); if (p.r && d < p.r + R && up > -.3 && up < 1.75) { this.off(dx, dz, .25); solids.move(at, dx / (d || 1) * (p.r + R - d), dz / (d || 1) * (p.r + R - d), shape); } }
    v.y -= GRAVITY * s; at.y += v.y * s;
    const floor = solids.floor(at.x, at.z, Math.max(at.y, at.y - v.y * s) + .1), level = this.water(at.x, at.z) - R * .8; let drag = AIR;
    this.wet = level > floor && at.y < level;
    if (this.wet) { at.y += (level - at.y) * .2; v.y = Math.abs(v.y) < .5 ? 0 : v.y * .6; drag = WET; }
    else if (at.y <= floor) {
      at.y = floor;
      if (v.y < -.9) { this.bounced = Math.max(this.bounced, -v.y); v.y *= -SPRING; v.x *= .86; v.z *= .86; } else {
        v.y = 0; drag = GRASS;
        const e = .14, reach = floor + .1, sx = (solids.floor(at.x + e, at.z, reach) - solids.floor(at.x - e, at.z, reach)) / (2 * e), sz = (solids.floor(at.x, at.z + e, reach) - solids.floor(at.x, at.z - e, reach)) / (2 * e), steep = Math.hypot(sx, sz), fast = Math.hypot(v.x, v.z);
        const slow = fast ? Math.max(0, 1 - ROLL * s / fast) : 0; v.x *= slow; v.z *= slow;
        if (steep > STEEP && steep < 1.2) { v.x -= GRAVITY * sx * .7 * s; v.z -= GRAVITY * sz * .7 * s; } else if (fast < QUIET) { v.x = v.z = 0; this.still = true; }
      }
    }
    const k = Math.exp(-drag * s); v.x *= k; v.z *= k;
  }
  /** Bounces off something that pushes it this way. */
  off(nx, nz, keeps) {
    const {v} = this, l = Math.hypot(nx, nz); if (l < 1e-6) return;
    const into = (v.x * nx + v.z * nz) / l; if (into >= 0) return;
    v.x -= nx / l * into * (1 + keeps); v.z -= nz / l * into * (1 + keeps); this.bounced = Math.max(this.bounced, -into);
  }

  /** The feet of somebody who walks or runs into it: it goes ahead of them, back before the right foot when it lies beside their way. walker: {at, speed, heading, shape}. True when it was touched. */
  dribble({at: p, speed, heading, shape: {r}}) {
    const {at, v} = this, dx = at.x - p.x, dz = at.z - p.z, d = Math.hypot(dx, dz) || 1, up = at.y - p.y, reach = r + R; if (d >= reach || up < -.35 || up > 1.7) return false;
    const fast = Math.hypot(speed.x, speed.z), sx = Math.sin(heading), sz = Math.cos(heading), leads = fast > .4 && dx * sx + dz * sz > -.15, ahead = .5 + fast * 1.7; // about where they meet again
    let nx = leads ? sx * ahead - sz * BESIDE - dx : dx, nz = leads ? sz * ahead + sx * BESIDE - dz : dz; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const goal = Math.max(0, speed.x * nx + speed.z * nz) * 1.25 + .6, has = v.x * nx + v.z * nz;
    this.solids.move(at, dx / d * (reach - d), dz / d * (reach - d), this.shape);
    if (has < goal) { v.x = nx * goal + (v.x - nx * has) * .15; v.z = nz * goal + (v.z - nz * has) * .15; if (fast > 3.6 && up < .2) v.y = Math.max(v.y, .7); }
    this.still = false;
    return true;
  }
}

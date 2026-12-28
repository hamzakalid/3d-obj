// Somebody who walks, runs and jumps through the town: where they are and how fast, without any picture.
const GRAVITY = 18, DEEP = -.85; // how far below the sea one may wade
const turnTo = (a, b, most) => { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + Math.max(-most, Math.min(most, d)); };

export class Walker {
  /** solids: core/solids.js; sea: height of the water. */
  constructor(solids, {r = .28, tall = 1.75, step = .42, sea = -1.7} = {}) {
    Object.assign(this, {solids, sea, shape: {r, tall, step}, at: {x: 0, y: 0, z: 0}, speed: {x: 0, y: 0, z: 0}, standing: true, heading: 0, turning: 0, jumped: false, landed: false});
  }

  /** Puts them down somewhere, on the highest floor not above `y`. */
  put(x, z, heading = this.heading, y = Infinity) {
    Object.assign(this.at, {x, z, y: this.solids.floor(x, z, y)}); Object.assign(this.speed, {x: 0, y: 0, z: 0}); this.standing = true; this.heading = heading; this.turning = 0;
    this.solids.move(this.at, 0, 0, this.shape);
    this.at.y = this.solids.floor(this.at.x, this.at.z, y);
  }

  /** Metres a second over the ground, in the direction they look. */
  get pace() { return this.speed.x * Math.sin(this.heading) + this.speed.z * Math.cos(this.heading); }

  /** way: wanted heading or null to stand; fast: wanted metres a second; jump: true to jump. */
  update(seconds, way, fast, jump = false) {
    const {at, speed, shape, solids} = this, from = this.heading;
    this.jumped = this.landed = false;
    if (way !== null && fast > .05) this.heading = turnTo(this.heading, way, seconds * (this.standing ? 11 - Math.min(5, this.pace) : 3));
    // One walks where one looks: whoever turns round slows down for it.
    const off = way === null ? 0 : Math.abs(Math.atan2(Math.sin(way - this.heading), Math.cos(way - this.heading))), go = way === null ? 0 : fast * Math.max(.15, 1 - off * .75), gx = Math.sin(this.heading) * go, gz = Math.cos(this.heading) * go;
    for (let left = Math.min(seconds, .25); left > 1e-6;) {
      const s = Math.min(left, 1 / 60), k = 1 - Math.exp(-s * (this.standing ? 10 : 1.6)); left -= s;
      speed.x += (gx - speed.x) * k; speed.z += (gz - speed.z) * k;
      const x = at.x, z = at.z;
      if (solids.move(at, speed.x * s, speed.z * s, shape)) { speed.x = (at.x - x) / s; speed.z = (at.z - z) / s; }
      if (this.solids.floor(at.x, at.z, at.y + shape.step) < this.sea + DEEP) { // too deep: along the edge, or not at all
        const ok = (a, b) => solids.floor(a, b, at.y + shape.step) >= this.sea + DEEP;
        if (ok(at.x, z)) { at.z = z; speed.z = 0; } else if (ok(x, at.z)) { at.x = x; speed.x = 0; } else { at.x = x; at.z = z; speed.x = speed.z = 0; }
      }
      if (jump && this.standing) { speed.y = 5.2; this.standing = false; this.jumped = true; jump = false; }
      const floor = solids.floor(at.x, at.z, at.y + (this.standing ? shape.step : .1));
      if (this.standing && at.y - floor < shape.step + .1) { at.y += (floor - at.y) * (1 - Math.exp(-s * 18)); speed.y = 0; } // kerbs and steps, up and down
      else {
        this.standing = false; speed.y -= GRAVITY * s; at.y += speed.y * s;
        if (at.y <= floor && speed.y <= 0) { at.y = floor; this.fell = -speed.y; speed.y = 0; this.standing = this.landed = true; }
      }
    }
    const d = Math.atan2(Math.sin(this.heading - from), Math.cos(this.heading - from));
    this.turning = seconds ? d / seconds : 0;
    return this;
  }
}

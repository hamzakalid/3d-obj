// Keeps feet where they are put down. A movement has its own speed and its own flat ground; the town has kerbs and stairs, and people start, stop and turn whenever they like.
// So what is left between the two is taken up by the legs: while a sole carries, it stays on its spot; in the air it comes back to where the movement has it.
// Only numbers: body.js bends the legs of the player by what comes out.
const soft = v => (v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v)), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (k, dt) => 1 - Math.exp(-k * dt);
const NEAR = .012, OFF = .03; // metres between a sole and the ground: it carries, it does not. Shoes and long legs leave up to a centimetre when it is meant to be down
const MOST = .34, STEP = .36; // how far a foot may be from where the movement has it; how high a step it finds
const STAND = .045, PAUSE = .1, SHORT = .34, LIFT = .045; // whoever has come to a stand with a foot farther off than that sets it right with a small step
const HURRY = .15, QUICK = .2; // one that gets this far behind while its owner turns is lifted at once
const SPRING = 14; // how quickly the hips follow
const carries = y => 1 - soft((y - NEAR) / (OFF - NEAR));

export class Feet {
  /** drop: metres the hips go up or down so that both feet reach the ground and stairs are climbed softly; feet: [{x, y, z}] metres to move the left and the right one, in the world. */
  constructor() { Object.assign(this, {drop: 0, level: null, rise: 0, wait: 0, feet: [0, 1].map(() => ({x: 0, y: 0, z: 0, carry: 0, last: null, floor: 0, step: null}))}); }

  /** Forgets everything: somebody has been put somewhere else. */
  clear() { this.drop = this.rise = this.wait = 0; this.level = null; for (const f of this.feet) Object.assign(f, {x: 0, y: 0, z: 0, carry: 0, last: null, floor: 0, step: null}); }

  /**
   * soles: for the left and the right foot some points of the sole as the movement has them, [x, y, z, ...] in the world, y above the ground that the movement knows.
   * y: where the ground of the movement is in the world; floor(x, z): how much higher it is there really, or null; stands: neither walking nor turning; loose: feet may go where the movement wants (a dance, a jump).
   */
  update(dt, soles, {y = 0, floor = null, stands = false, loose = false} = {}) {
    const {feet} = this; let lowest = 0;
    feet.forEach((f, i) => {
      const p = soles[i], {last} = f; let carry = 0, sum = 0, dx = 0, dz = 0, mx = 0, mz = 0;
      for (let k = 0; k < p.length; k += 3) {
        const w = last ? carries(p[k + 1]) * carries(last[k + 1]) : 0, x = last ? p[k] - last[k] : 0, z = last ? p[k + 2] - last[k + 2] : 0;
        carry = Math.max(carry, w); sum += w; dx += w * x; dz += w * z; mx += x; mz += z;
      }
      if (last && Math.hypot(mx, mz) * 3 / p.length > .6) { this.clear(); carry = sum = 0; } // not a step: a journey
      let low = Infinity, was = Infinity; for (let k = 1; k < p.length; k += 3) { low = Math.min(low, p[k]); if (last) was = Math.min(was, last[k]); }
      const lands = low < was - 1e-5 ? 1 - soft(low / .07) : 0; // the hips make ready for a foot that is about to come down
      f.last = Float32Array.from(p);
      if (loose) carry = 0;
      if (f.step) this.set(f, dt);
      else {
        if (sum && carry) { f.x -= dx / sum * carry; f.z -= dz / sum * carry; }
        const back = 1 - ease(13 * (1 - carry), dt), l = Math.hypot(f.x, f.z) * back, k = back * (l > MOST ? MOST / l : 1); f.x *= k; f.z *= k;
      }
      f.carry += (carry - f.carry) * ease(carry > f.carry ? 40 : 22, dt);
      // The ground under this foot, and for one in the air also what it will meet next.
      if (floor) {
        let high = -Infinity; const ahead = (1 - carry) * .14, l = Math.hypot(mx, mz), n = p.length / 3;
        for (let k = 0; k < p.length; k += 3) high = Math.max(high, floor(p[k] + f.x, p[k + 2] + f.z));
        if (ahead > .02 && l > n * .004) high = Math.max(high, floor(p[0] + f.x + mx / l * (ahead + .2), p[2] + f.z + mz / l * (ahead + .2)));
        f.floor = Math.abs(high) < STEP ? high : 0;
      } else f.floor = 0;
      // It stands in the town, not on the body; one in the air goes along uphill, but not when the body gets onto a step all at once.
      if (this.level !== null && dt) f.y -= (y - this.was) * Math.max(carry, soft((Math.abs(y - this.was) / dt - 1.2) / 2));
      f.y += (f.floor - f.y) * (dt ? ease(f.floor > f.y ? 24 : 18, dt) : 1);
      lowest = Math.min(lowest, (f.y + .03) * Math.max(f.carry, lands, stands ? 1 : 0));
    });
    // A step up or down comes all at once: the hips follow like something on a spring, on slopes without falling behind.
    const goal = y + lowest;
    if (this.level === null || loose || !floor) { this.level = goal; this.rise = 0; }
    else for (let left = dt; left > 1e-6; left -= 1 / 60) { const s = Math.min(left, 1 / 60); this.rise += (SPRING * SPRING * (goal - this.level) + 2 * SPRING * (clamp((y - this.was) / dt, -1.2, 1.2) - this.rise)) * s; this.level += this.rise * s; }
    this.was = y; this.drop = clamp(this.level - y, -.3, .12);
    // One foot after the other.
    const busy = feet.some(f => f.step), off = f => Math.hypot(f.x, f.z), f = off(feet[0]) > off(feet[1]) ? feet[0] : feet[1];
    this.wait = stands && !loose && !busy ? this.wait + dt : 0;
    if (loose) for (const f of feet) f.step = null;
    else if (!busy && (stands ? this.wait > PAUSE && off(f) > STAND : f.carry > .5 && off(f) > HURRY)) f.step = {time: 0, long: stands ? SHORT : QUICK, x: f.x, z: f.z};
    return this;
  }
  /** On with a small step. */
  set(f, dt) {
    const {step} = f, t = clamp((step.time += dt) / step.long, 0, 1), left = 1 - soft(t);
    f.x = step.x * left; f.z = step.z * left;
    if (t === 1) f.step = null;
  }
  /** How high a foot is lifted for its small step now. */
  lift(f) { return f.step ? Math.sin(Math.PI * clamp(f.step.time / f.step.long, 0, 1)) * LIFT : 0; }
}

/** Those of the outermost points of a foot at rest that lie on the ground: heel, ball, both sides. points: [x, y, z, ...] -> numbers of the points. */
export function soleOf(points) {
  const n = points.length / 3, low = Math.min(...Array.from({length: n}, (_, i) => points[i * 3 + 1])), flat = Array.from({length: n}, (_, i) => i).filter(i => points[i * 3 + 1] < low + .014), out = new Set();
  for (const [x, z] of [[0, -1], [0, 1], [1, 0], [-1, 0], [1, 1], [-1, 1]]) out.add(flat.reduce((b, i) => (points[i * 3] * x + points[i * 3 + 2] * z > points[b * 3] * x + points[b * 3 + 2] * z ? i : b)));
  return [...out];
}

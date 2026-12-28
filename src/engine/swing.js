// Swinging hair: chains of points held by the head, pulled down by gravity and kept out
// of the body. Position based, in short fixed steps, so the frame rate hardly matters.
// No three.js here; all positions are in metres in the world.
const STEP = 1 / 90, ROUNDS = 8, FASTEST = 7, STRAIGHT = .965, NEAR = .05;
const SHOULDER = -.02; // height below the head joint where hair begins to meet the shoulders of some people

/** Whether this is the head of somebody who lies on the floor. */
const lying = head => head[13] < .45 && Math.abs(head[5]) < .7;

/** Rotates (x, y, z) by the 3x3 part of the column-major 4x4 matrix m. */
const turn = (m, x, y, z, out, o) => {
  out[o] = m[0] * x + m[4] * y + m[8] * z;
  out[o + 1] = m[1] * x + m[5] * y + m[9] * z;
  out[o + 2] = m[2] * x + m[6] * y + m[10] * z;
};

export class Swing {
  /**
   * chains: [{rest: Float32Array (xyz per joint, from the head joint), stiffness, drag, gravity, radius, beside}]
   * balls: [{at: [x, y, z] from its bone, radius, bone, own}]; own = moves with the head
   */
  constructor(chains, balls) {
    this.balls = balls;
    this.chains = [];
    let n = 0;
    for (const c of chains) {
      this.chains.push({...c, from: n, count: c.rest.length / 3});
      n += c.rest.length / 3;
    }
    this.count = n;
    const f = size => new Float32Array(size);
    this.rest = f(n * 3); this.x = f(n * 3); this.old = f(n * 3);
    this.goal = f(n * 3); this.goalNow = f(n * 3); this.goalOld = f(n * 3); // where each joint sits if the hair moved stiffly
    this.pull = f(n * 3);   // gravity, shaped so that hair at rest keeps its form
    this.length = f(n); this.radius = f(n); this.near = f(n);
    this.limp = f(n);       // 0: the pull keeps the form this part has at rest .. 1: it simply hangs and lies on the body it meets
    this.sides = [];
    for (const [ci, c] of this.chains.entries()) {
      this.rest.set(c.rest, c.from * 3);
      this.radius.fill(c.radius, c.from, c.from + c.count);
      for (let k = 1; k < c.count; k++) {
        const o = (c.from + k) * 3, r = this.rest;
        this.length[c.from + k] = Math.hypot(r[o] - r[o - 3], r[o + 1] - r[o - 2], r[o + 2] - r[o - 1]);
        this.limp[c.from + k] = .75 * Math.min(1, Math.max(0, (SHOULDER - r[o + 1]) / .12));
      }
      const other = c.beside === undefined ? null : this.chains[c.beside] ?? {from: 0};
      if (other && ci !== c.beside) this.sides.push([ci, c.beside]);
    }
    this.pairs = this.sides.flatMap(([a, b]) => {
      const A = this.chains[a], B = this.chains[b], out = [];
      for (let k = 1; k < Math.min(A.count, B.count); k++) {
        const i = (A.from + k) * 3, j = (B.from + k) * 3, r = this.rest;
        out.push([i, j, Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1], r[i + 2] - r[j + 2])]);
      }
      return out;
    });
    const m = balls.length;
    this.ball = f(m * 3); this.ballNow = f(m * 3); this.ballOld = f(m * 3);
    this.head = null;
    this.close = new Uint16Array(n * m); this.closeCount = new Uint16Array(n); // balls near each joint
    // Hair may already lie closer to the head than its thickness; leave it there.
    for (let i = 0; i < n; i++) {
      let gap = this.radius[i];
      for (const b of balls) if (b.own) {
        gap = Math.min(gap, Math.hypot(this.rest[i * 3] - b.at[0], this.rest[i * 3 + 1] - b.at[1], this.rest[i * 3 + 2] - b.at[2]) - b.radius);
      }
      this.near[i] = gap;
    }
  }

  /** Puts the hair where the head is and lets it come to rest there. */
  settle(head, ballMatrices, seconds = .8) {
    this.aim(head, ballMatrices);
    this.goalOld.set(this.goal);
    this.x.set(this.goal);
    if (lying(head)) this.spread(head);
    this.old.set(this.x);
    this.ballOld.set(this.ball);
    this.goalNow.set(this.goal);
    this.ballNow.set(this.ball);
    this.weigh();
    for (let t = 0; t < seconds; t += STEP * 1.5) this.step(STEP * 1.5, 6);
  }

  /** Hair that somebody on the floor would lie on is swept up instead and fans out around the head. */
  spread(head) {
    const {x, ball, balls, length, radius} = this, l = Math.hypot(head[4], head[6]), ux = head[4] / l, uz = head[6] / l;
    for (const c of this.chains) {
      const root = c.from * 3, end = root + c.count * 3;
      const under = (b, j) => {
        for (let o = root + 3; !b.own && o < end; o += 3) {
          if (x[o + 1] < ball[j * 3 + 1] + b.radius / 2 && Math.hypot(ball[j * 3] - x[o], ball[j * 3 + 2] - x[o + 2]) < b.radius) return true;
        }
      };
      if (!balls.some(under)) continue;
      const side = (x[root] - head[12]) * uz - (x[root + 2] - head[14]) * ux;
      for (let i = c.from + 1, o = i * 3; o < end; i++, o += 3) {
        const a = side * (3 + (i - c.from) * .5), low = Math.max(radius[i], x[o - 2] - length[i] / 2), flat = Math.sqrt(length[i] ** 2 - (x[o - 2] - low) ** 2);
        x[o] = x[o - 3] + (ux * Math.cos(a) + uz * Math.sin(a)) * flat;
        x[o + 1] = low;
        x[o + 2] = x[o - 1] + (uz * Math.cos(a) - ux * Math.sin(a)) * flat;
      }
    }
  }

  /** Reads the new pose: head and ballMatrices are world matrices (arrays of 16). */
  aim(head, ballMatrices) {
    const {goal, rest, ball, balls} = this;
    for (let o = 0; o < rest.length; o += 3) {
      turn(head, rest[o], rest[o + 1], rest[o + 2], goal, o);
      goal[o] += head[12]; goal[o + 1] += head[13]; goal[o + 2] += head[14];
    }
    for (let i = 0; i < balls.length; i++) {
      const {at} = balls[i], m = ballMatrices[balls[i].bone];
      turn(m, at[0], at[1], at[2], ball, i * 3);
      ball[i * 3] += m[12]; ball[i * 3 + 1] += m[13]; ball[i * 3 + 2] += m[14];
    }
    this.head = head;
  }

  /** The pull on every joint for the present tilt of the head. */
  weigh() {
    const {head, rest, pull} = this;
    // The head's turn about the vertical alone: where hair would point if the head were upright.
    const c = head[0] + head[10], s = head[8] - head[2], l = Math.hypot(c, s);
    if (l > .15 || !this.facing) this.facing = [l > 1e-6 ? c / l : 1, l > 1e-6 ? s / l : 0];
    const [cy, sy] = this.facing, d = this.scratch ??= new Float32Array(3), flat = this.flat = lying(head);
    for (const chain of this.chains) {
      const {from, count, stiffness, gravity} = chain;
      let hold = stiffness;
      for (let k = count - 1; k > 0; k--) pull.fill(0, (from + k) * 3, (from + k) * 3 + 3);
      for (let k = 1; k < count; k++) {
        const o = (from + k) * 3, length = this.length[from + k] || 1e-6;
        const x = (rest[o] - rest[o - 3]) / length, y = (rest[o + 1] - rest[o - 2]) / length, z = (rest[o + 2] - rest[o - 1]) / length;
        turn(head, x, y, z, d, 0);
        let gx = d[0] * hold + (cy * x + sy * z) * (1 - hold), gy = d[1] * hold + y * (1 - hold), gz = d[2] * hold + (cy * z - sy * x) * (1 - hold);
        const limp = flat ? 1 : this.limp[from + k], f = (1 - limp) / (Math.hypot(gx, gy, gz) || 1);
        gx *= f; gy = gy * f - limp; gz *= f;
        const g = Math.hypot(gx, gy, gz) || 1, t = gravity * (count - k);
        gx *= t / g; gy *= t / g; gz *= t / g;
        // Tension along each link carries everything below it.
        pull[o] += gx; pull[o + 1] += gy; pull[o + 2] += gz;
        if (k > 1) { pull[o - 3] -= gx; pull[o - 2] -= gy; pull[o - 1] -= gz; }
        hold *= .6;
      }
    }
  }

  /** One frame. wind: air speed in the world [x, z]. */
  update(dt, head, ballMatrices, wind = [0, 0]) {
    const first = !this.head;
    this.goalOld.set(this.goal);
    this.ballOld.set(this.ball);
    this.aim(head, ballMatrices);
    let jump = 0;
    const {goal, goalOld} = this;
    for (const c of this.chains) {
      const o = c.from * 3;
      jump = Math.max(jump, Math.hypot(goal[o] - goalOld[o], goal[o + 1] - goalOld[o + 1], goal[o + 2] - goalOld[o + 2]));
    }
    // A new pose without time passing, a long pause or a teleport: start from rest again.
    if (first || (dt <= 0 ? jump > .002 : dt > .4 || jump > Math.max(.12, dt * FASTEST))) return this.settle(head, ballMatrices);
    if (dt <= 0) return;
    this.weigh();
    const steps = Math.max(1, Math.ceil(dt / STEP - .01));
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      for (let k = 0; k < goal.length; k++) this.goalNow[k] = goalOld[k] + (goal[k] - goalOld[k]) * u;
      for (let k = 0; k < this.ball.length; k++) this.ballNow[k] = this.ballOld[k] + (this.ball[k] - this.ballOld[k]) * u;
      this.step(dt / steps, 0, wind);
    }
    if (!Number.isFinite(this.x.reduce((a, b) => a + b, 0))) this.settle(head, ballMatrices);
  }

  step(h, extraDrag, wind = [0, 0]) {
    const {x, old, goalNow: goal, pull, length, chains, balls, ballNow, radius, near} = this, h2 = h * h;
    const same = h / (this.lastStep ?? h); // old positions may be from a longer or shorter step
    this.lastStep = h;
    for (const c of chains) {
      const keep = Math.exp(-(c.drag + extraDrag) * h) * same, most = FASTEST * h, root = c.from * 3;
      for (let k = 0; k < 3; k++) x[root + k] = old[root + k] = goal[root + k];
      for (let i = c.from + 1, o = i * 3; i < c.from + c.count; i++, o += 3) {
        let vx = wind[0] * h + (x[o] - old[o] - wind[0] * h / same) * keep, vy = (x[o + 1] - old[o + 1]) * keep;
        let vz = wind[1] * h + (x[o + 2] - old[o + 2] - wind[1] * h / same) * keep;
        const v = Math.hypot(vx, vy, vz);
        if (v > most) { vx *= most / v; vy *= most / v; vz *= most / v; }
        old[o] = x[o]; old[o + 1] = x[o + 1]; old[o + 2] = x[o + 2];
        x[o] += vx + pull[o] * h2; x[o + 1] += vy + pull[o + 1] * h2; x[o + 2] += vz + pull[o + 2] * h2;
      }
    }
    const {close, closeCount} = this, m = balls.length;
    for (const c of chains) for (let i = c.from + 1, o = i * 3; i < c.from + c.count; i++, o += 3) {
      let n = 0;
      for (let j = 0, b = 0; j < m; j++, b += 3) {
        const reach = balls[j].radius + radius[i] + NEAR, dx = x[o] - ballNow[b], dy = x[o + 1] - ballNow[b + 1], dz = x[o + 2] - ballNow[b + 2];
        if (dx * dx + dy * dy + dz * dz < reach * reach) close[i * m + n++] = j;
      }
      closeCount[i] = n;
    }
    for (let round = 0; round < ROUNDS; round++) {
      for (const c of chains) {
        for (let i = c.from + 1, o = i * 3; i < c.from + c.count; i++, o += 3) {
          const dx = x[o] - x[o - 3], dy = x[o + 1] - x[o - 2], dz = x[o + 2] - x[o - 1], d = Math.hypot(dx, dy, dz) || 1e-6;
          const s = (d - length[i]) / d, up = i === c.from + 1 ? 0 : .5, down = 1 - up;
          x[o] -= dx * s * down; x[o + 1] -= dy * s * down; x[o + 2] -= dz * s * down;
          x[o - 3] += dx * s * up; x[o - 2] += dy * s * up; x[o - 1] += dz * s * up;
        }
      }
      // Hair curves, it does not fold: three joints in a row never close up to a sharp corner.
      for (const c of chains) for (let i = c.from + 2, o = i * 3; i < c.from + c.count; i++, o += 3) {
        const dx = x[o] - x[o - 6], dy = x[o + 1] - x[o - 5], dz = x[o + 2] - x[o - 4], d = Math.hypot(dx, dy, dz) || 1e-6;
        const open = (length[i] + length[i - 1]) * STRAIGHT;
        if (d >= open) continue;
        const s = (open - d) / d * .5;
        x[o] += dx * s; x[o + 1] += dy * s; x[o + 2] += dz * s;
        if (i > c.from + 2) { x[o - 6] -= dx * s; x[o - 5] -= dy * s; x[o - 4] -= dz * s; }
      }
      // Neighbouring locks stay side by side, like one curtain.
      for (const [a, b, d0] of this.pairs) {
        const dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], d = Math.hypot(dx, dy, dz) || 1e-6;
        const aim = Math.min(Math.max(d, d0 * .75), d0 * 1.2);
        if (aim === d) continue;
        const s = (d - aim) / d * .4;
        x[a] += dx * s; x[a + 1] += dy * s; x[a + 2] += dz * s;
        x[b] -= dx * s; x[b + 1] -= dy * s; x[b + 2] -= dz * s;
      }
      for (const c of chains) for (let i = c.from + 1, o = i * 3; i < c.from + c.count; i++, o += 3) {
        for (let k = i * m; k < i * m + closeCount[i]; k++) {
          const j = close[k], b = j * 3, reach = balls[j].radius + (balls[j].own ? near[i] : radius[i]);
          const dx = x[o] - ballNow[b], dy = x[o + 1] - ballNow[b + 1], dz = x[o + 2] - ballNow[b + 2], d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= reach * reach || d2 < 1e-10) continue;
          const d = Math.sqrt(d2), s = (reach - d) / d;
          x[o] += dx * s; x[o + 1] += dy * s; x[o + 2] += dz * s;
          // hair drags a little on what it lies on
          old[o] += (x[o] - old[o]) * .06; old[o + 1] += (x[o + 1] - old[o + 1]) * .06; old[o + 2] += (x[o + 2] - old[o + 2]) * .06;
        }
        if (x[o + 1] < radius[i]) { // the floor, where hair stays as it lies
          x[o] += (old[o] - x[o]) * .3; x[o + 1] = radius[i]; x[o + 2] += (old[o + 2] - x[o + 2]) * .3;
        }
      }
    }
    // Exact lengths from the root on. Hair on the floor does without: each push at the head would shift all of it.
    if (this.flat) return;
    for (const c of chains) for (let i = c.from + 1, o = i * 3; i < c.from + c.count; i++, o += 3) {
      const dx = x[o] - x[o - 3], dy = x[o + 1] - x[o - 2], dz = x[o + 2] - x[o - 1], s = length[i] / (Math.hypot(dx, dy, dz) || 1e-6);
      const ex = x[o - 3] + dx * s - x[o], ey = x[o - 2] + dy * s - x[o + 1], ez = x[o - 1] + dz * s - x[o + 2];
      x[o] += ex; x[o + 1] += ey; x[o + 2] += ez;
      // this last tidying up is no movement: as speed it would never let the hair come to rest
      old[o] += ex; old[o + 1] += ey; old[o + 2] += ez;
    }
  }
}

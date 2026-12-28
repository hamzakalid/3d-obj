// Hanging cloth: strings of points that fall from a ring around the hips, side by side like the
// panels of a skirt. Every pose is solved anew from where the legs are, so the same pose always
// gives the same folds: the strings start out along the legs, fall as far as legs, seat and floor
// let them, and never stretch. While somebody moves, the cloth on show swings after that.
// No three.js here; all positions are in metres in the world.
const ROUNDS = 20, FALL = .025, SWIFT = 18, CALM = .35, STEP = .012, WIDEST = 1.04, NARROWEST = .45, FLOOR = .006, NEAR = .1, FAR = .6, BULGE = .015, WAIST = .04, EDGE = .015; // metres that cloth hangs off the edges of a seat
const length3 = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z); // much faster than Math.hypot
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const soft = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Turns (x, y, z) by the 3x3 part of the column-major 4x4 matrix m. */
const turn = (m, x, y, z, out, o) => {
  out[o] = m[0] * x + m[4] * y + m[8] * z;
  out[o + 1] = m[1] * x + m[5] * y + m[9] * z;
  out[o + 2] = m[2] * x + m[6] * y + m[10] * z;
};

export class Drape {
  /**
   * rest: xyz of all points of a person standing upright, string after string (first in front, then to their left),
   * `rows` + 1 points each; closed: the last string is a neighbour of the first.
   * limbs: [{bone, a, b, ra, rb}], round pieces of the legs: ends (at rest) and radii.
   * hips: where the hips turn, at rest; legs: [x, y] of the left hip, knee and ankle at rest, from the middle.
   */
  constructor({rest, rows, hips, closed = true, limbs, legs}) {
    const n = rest.length / 3, f = size => new Float32Array(size);
    Object.assign(this, {rest, rows, rootAt: hips, closed, limbs, legs, count: n, columns: n / (rows + 1)});
    this.x = f(n * 3); // where the points are
    this.goal = f(n * 3); this.last = f(n * 3); this.speed = f(n * 3);
    this.way = f(n * 3); // per link, kept at its upper end: where it would like to go
    this.out = f(n * 3); // away from the legs
    this.length = f(n); this.wide = f(n); this.bulge = f(n);
    this.measure();
    this.limb = f(limbs.length * 8);
    this.ball = new Float64Array(limbs.length * 4); // one around each limb and what is NEAR it: its middle, and its radius squared
    this.coarse = this.scatter(2); this.fine = this.scatter(4);
  }

  measure() {
    const {rest, rows, columns, closed} = this, step = rows + 1;
    this.link = new Float32Array(rest.length); this.away = new Float32Array(rest.length);
    let cx = 0;
    for (let c = 0; c < columns; c++) cx += rest[c * step * 3] / columns;
    this.side = new Float32Array(rest.length / 3); this.front = new Float32Array(columns);
    const [hip, knee, ankle] = this.legs, beside = y => {
      const [a, b] = y > knee[1] ? [hip, knee] : [knee, ankle];
      return a[0] + (b[0] - a[0]) * clamp((a[1] - y) / (a[1] - b[1]), 0, 1);
    };
    for (let c = 0; c < columns; c++) {
      const next = c + 1 < columns ? c + 1 : closed ? 0 : c, last = c ? c - 1 : closed ? columns - 1 : 0;
      for (let r = 0; r <= rows; r++) {
        const i = c * step + r, o = i * 3, p = (r < rows ? i + 1 : i) * 3, q = p - 3;
        this.side[i] = .5 + .5 * clamp((rest[o] - cx) / beside(rest[o + 1]), -1, 1); // 1: hangs over the left leg
        const x = rest[p] - rest[q], y = rest[p + 1] - rest[q + 1], z = rest[p + 2] - rest[q + 2], long = length3(x, y, z);
        this.link[o] = x / long; this.link[o + 1] = y / long; this.link[o + 2] = z / long;
        this.length[i] = long; // of the link below
        const ahead = (next * step + r) * 3, behind = (last * step + r) * 3, X = rest[behind + 2] - rest[ahead + 2], Z = rest[ahead] - rest[behind], l = length3(X, Z) || 1;
        this.away[o] = X / l; this.away[o + 2] = Z / l;
        if (!r) this.front[c] = soft(-.4, .4, Z / l);
        this.wide[i] = length3(rest[ahead] - rest[o], rest[ahead + 1] - rest[o + 1], rest[ahead + 2] - rest[o + 2]);
        this.bulge[i] = BULGE + length3((rest[ahead] + rest[behind]) / 2 - rest[o], (rest[ahead + 2] + rest[behind + 2]) / 2 - rest[o + 2]);
      }
    }
  }

  /** Points of the cloth that must stay off the legs, `parts` along each side of a square: [the 4 points it lies between, 4 weights], and what clear() notes about them. */
  scatter(parts) {
    const {rows, columns, closed, limbs} = this, step = rows + 1, out = [];
    for (let c = 0; c < columns; c++) for (let r = 1; r <= rows; r++) for (let a = 0; a < parts; a++) for (let b = 0; b < parts; b++) {
      const i = c * step + r, next = c + 1 < columns ? i + step : closed ? r : -1, u = a / parts, v = b / parts;
      if (next >= 0) out.push(i, i - 1, next, next - 1, (1 - u) * (1 - v), (1 - u) * v, u * (1 - v), u * v);
      else if (!a) out.push(i, i - 1, i, i, 1 - v, v, 0, 0);
    }
    const count = out.length / 8, set = {list: Float32Array.from(out), count, touch: new Int32Array(count * limbs.length), touches: new Int32Array(count + 1)};
    return Object.assign(set, {slack: this.loosen(set)});
  }

  /**
   * How deep each sample may be in the limbs: cloth that touches the legs in the first place may go on doing so.
   * Just below the waistband the body stays with the hips rather than the legs, and a push there would throw the next points out sideways.
   */
  loosen({list, count}) {
    const {limbs, limb, rest, away, rows} = this, m = limbs.length, p = [0, 0, 0], step = rows + 1, slack = new Float32Array(count);
    limbs.forEach(({a, b, ra, rb}, i) => limb.set([...a, ra, ...b, rb], i * 8));
    for (let j = 0, s = 0; j < count; j++, s += 8) {
      read(list, s, p, rest, away);
      for (let i = 0; i < m; i++) if ((limbs[i].bone || list[s] % step < 2) && inFront(limb, i * 8, p)) slack[j] = Math.max(slack[j], depth(limb, i * 8, p));
      for (let k = 0; k < 4; k++) if (list[s + k] % step === 0) slack[j] += WAIST * list[s + 4 + k];
    }
    return slack;
  }

  /**
   * hips, thighs, shins: world matrices (arrays of 16) of these bones, thighs and shins as [left, right];
   * bones: those of the limbs, by number; seat: see seat() in props.js.
   */
  solve(hips, thighs, shins, bones, seat = null, dt = 0) {
    const {x, goal, speed} = this, follow = dt > 0 && this.was, w = [...hips];
    if (follow) {
      this.carry(hips);
      this.last.set(x);
    }
    this.seat = seat;
    this.placeLimbs(bones);
    this.aim(hips, thighs, shins);
    for (let round = 0; round < ROUNDS; round++) {
      if (round % 5 === 0) {
        this.face();
        if (round) this.over();
        this.meet(this.coarse);
      }
      this.fall(FALL * (1 - round / ROUNDS));
      for (let k = 0; k < 4; k++) this.bind(k % 2);
      this.iron();
      if (seat) this.sit(seat);
      this.clear(this.coarse);
      this.floor();
    }
    this.finish(1);
    this.was = w;
    if (!follow) return speed.fill(0);
    // Cloth swings after the legs. The folds of a pose may differ from those a moment ago; this is also what makes one flow into the other.
    goal.set(x);
    const e = Math.exp(-SWIFT * dt);
    for (let i = 0; i < x.length; i++) {
      const d = this.last[i] - goal[i], t = (speed[i] + SWIFT * d) * dt;
      speed[i] = (speed[i] - SWIFT * t) * e;
      x[i] = goal[i] + (d + t) * e;
    }
    this.face();
    if (seat) this.sit(seat);
    this.finish(2);
    // It is slow to start, or cloth that is caught between two things would tremble.
    for (let o = 0; o < x.length; o += 3) {
      const X = this.last[o] - x[o], Y = this.last[o + 1] - x[o + 1], Z = this.last[o + 2] - x[o + 2], s = 1 - (1 - CALM) * soft(0, .004, length3(X, Y, Z));
      x[o] += X * s; x[o + 1] += Y * s; x[o + 2] += Z * s;
    }
    this.fall(0);
  }

  finish(rounds) {
    this.fall(0);
    this.meet(this.fine);
    for (let k = 0; k < rounds; k++) {
      this.clear(this.fine);
      this.fall(0);
    }
  }

  /** Takes the cloth along with the hips. */
  carry(hips) {
    const {x, was: w} = this, v = [0, 0, 0];
    for (let o = 0; o < x.length; o += 3) {
      const X = x[o] - w[12], Y = x[o + 1] - w[13], Z = x[o + 2] - w[14];
      turn(hips, X * w[0] + Y * w[1] + Z * w[2], X * w[4] + Y * w[5] + Z * w[6], X * w[8] + Y * w[9] + Z * w[10], v, 0);
      for (let k = 0; k < 3; k++) x[o + k] = v[k] + hips[12 + k];
    }
  }

  /** Where every link starts and where it would like to go. */
  aim(hips, thighs, shins) {
    const {rest, rows, columns, link, way, x, length, rootAt} = this, step = rows + 1, d = [0, 0, 0];
    // The turn of the hips about the vertical alone: which way the front is.
    const c0 = hips[0] + hips[10], s0 = hips[8] - hips[2], l0 = length3(c0, s0), upright = soft(-.1, .45, hips[5]);
    Object.assign(this, {hips, thighs, shins, upright, cos: l0 > .15 ? c0 / l0 : 1, sin: l0 > .15 ? s0 / l0 : 0});
    for (let c = 0; c < columns; c++) {
      const top = c * step * 3;
      turn(hips, rest[top] - rootAt[0], rest[top + 1] - rootAt[1], rest[top + 2] - rootAt[2], x, top);
      for (let k = 0; k < 3; k++) x[top + k] += hips[12 + k];
      for (let r = 0; r < rows; r++) {
        const o = top + r * 3, X = link[o], Y = link[o + 1], Z = link[o + 2];
        this.lie(o, length[o / 3] / 2, X, Y, Z, d);
        for (let k = 0; k < 3; k++) x[o + 3 + k] = x[o + k] + length[o / 3] * d[k];
        this.wrap(o);
        way[o] = d[0] + (this.cos * X + this.sin * Z - d[0]) * upright;
        way[o + 1] = d[1] + (Y - d[1]) * upright;
        way[o + 2] = d[2] + (this.cos * Z - this.sin * X - d[2]) * upright;
      }
    }
  }

  /** Lays the link that begins at x[o] over the legs instead of through them. */
  wrap(o) {
    const {x, limb, away, length} = this, long = length[o / 3], p = o + 3, at = [0, 0, 0];
    for (let round = 0; round < 3; round++) {
      this.lie(p, 0, away[p], 0, away[p + 2], O, .6);
      let most = 0;
      for (let k = 0; k < 3; k++) at[k] = x[p + k];
      for (let i = 0; i < limb.length; i += 8) most = Math.max(most, inTheWay(limb, i, at, 0));
      if (!most && at[1] >= FLOOR) return;
      for (let k = 0; k < 3; k++) at[k] += O[k] * most - x[o + k];
      at[1] = Math.max(at[1], FLOOR - x[o + 1]);
      const l = long / (length3(at[0], at[1], at[2]) || 1);
      for (let k = 0; k < 3; k++) x[p + k] = x[o + k] + at[k] * l;
    }
  }

  /** The direction that is (X, Y, Z) on somebody standing, for the cloth at x[o], or `ahead` metres further down the leg. */
  lie(o, ahead, X, Y, Z, out, wide = 0) {
    const {x, hips, thighs, shins, upright, cos, sin, side, front, rows} = this, L = side[o / 3], forward = front[Math.floor(o / 3 / (rows + 1))], F = forward * upright, a = this.scratch ??= new Float32Array(9);
    out[0] = out[1] = out[2] = 0;
    for (let s = 0; s < 2; s++) {
      const part = s ? 1 - L : L, h = thighs[s], j = shins[s];
      if (!part) continue;
      // How far down the thigh this is.
      const dx = j[12] - h[12], dy = j[13] - h[13], dz = j[14] - h[14], long = length3(dx, dy, dz);
      let t = (((x[o] - h[12]) * dx + (x[o + 1] - h[13]) * dy + (x[o + 2] - h[14]) * dz) / long + ahead) / long;
      // Between knees that are wide apart it falls as far in front as the knees are.
      const reach = dx * sin + dz * cos;
      if (reach > .1) t = Math.max(t, (((x[o] - h[12]) * sin + (x[o + 2] - h[14]) * cos + ahead) / reach) * soft(.1, .25, reach));
      const low = soft(.88, 1.12, t), high = wide * (1 - soft(-.1, .7, t));
      turn(h, X, Y, Z, a, 0);
      turn(j, X, Y, Z, a, 3);
      if (high) turn(hips, X, Y, Z, a, 6);
      // In front, cloth falls from the knee, unless the shin itself reaches forwards.
      const hang = F * (1 - soft(.2, .7, -(j[4] * sin + j[6] * cos)));
      for (let k = 0; k < 3; k++) {
        const free = k === 0 ? cos * X + sin * Z : k === 1 ? Y : cos * Z - sin * X;
        const thigh = a[k] * (1 - high) + a[6 + k] * high, shin = a[3 + k] * (1 - hang) + free * hang;
        out[k] += part * (thigh * (1 - low) + shin * low);
      }
    }
    if (wide && out[1] < .3) out[1] += (.3 - out[1]) * (1 - soft(.12, .3, x[o + 1])) * soft(.2, .5, forward); // there is no room between a leg and the floor
    const l = length3(out[0], out[1], out[2]) || 1;
    out[0] /= l; out[1] /= l; out[2] /= l;
  }

  /** Which side of the legs every point is on. */
  face() {
    const {away, out, count} = this, d = [0, 0, 0];
    for (let o = 0; o < count * 3; o += 3) {
      this.lie(o, 0, away[o], 0, away[o + 2], d, .6);
      out[o] = d[0]; out[o + 1] = d[1]; out[o + 2] = d[2];
    }
  }

  placeLimbs(bones) {
    const {limbs, limb} = this;
    limbs.forEach(({bone, a, b, ra, rb, at}, i) => {
      const m = bones[bone], o = i * 8;
      turn(m, a[0] - at[0], a[1] - at[1], a[2] - at[2], limb, o);
      turn(m, b[0] - at[0], b[1] - at[1], b[2] - at[2], limb, o + 4);
      for (let k = 0; k < 3; k++) { limb[o + k] += m[12 + k]; limb[o + 4 + k] += m[12 + k]; }
      limb[o + 3] = ra; limb[o + 7] = rb;
      this.around(i);
    });
  }

  /** The ball around limb i, for meet(). */
  around(i) {
    const {limb, ball} = this, o = i * 8, b = i * 4;
    for (let k = 0; k < 3; k++) ball[b + k] = (limb[o + k] + limb[o + 4 + k]) / 2;
    ball[b + 3] = (length3(limb[o + 4] - limb[o], limb[o + 5] - limb[o + 1], limb[o + 6] - limb[o + 2]) / 2 + Math.max(limb[o + 3], limb[o + 7]) + NEAR) ** 2;
  }

  /** Every point sinks to where its link would like to have it, at most `most` metres. No link changes its length. */
  fall(most) {
    const {x, way, rows, columns, length} = this, step = rows + 1;
    for (let c = 0; c < columns; c++) for (let r = 0; r < rows; r++) {
      const o = (c * step + r) * 3, long = length[c * step + r];
      let dx = x[o + 3] - x[o], dy = x[o + 4] - x[o + 1], dz = x[o + 5] - x[o + 2];
      if (most) {
        const X = way[o] * long - dx, Y = way[o + 1] * long - dy, Z = way[o + 2] * long - dz, s = Math.min(.35, most / (length3(X, Y, Z) || 1));
        dx += X * s; dy += Y * s; dz += Z * s;
      }
      const s = long / (length3(dx, dy, dz) || 1e-6);
      dx *= s; dy *= s; dz *= s;
      if (x[o + 1] + dy < FLOOR && x[o + 1] >= FLOOR) { // lies down on the floor, as long as it is
        dy = FLOOR - x[o + 1];
        const flat = Math.sqrt(Math.max(0, long ** 2 - dy ** 2)), h = length3(dx, dz);
        if (h > 1e-6) { dx *= flat / h; dz *= flat / h; }
      }
      x[o + 3] = x[o] + dx; x[o + 4] = x[o + 1] + dy; x[o + 5] = x[o + 2] + dz;
    }
  }

  /** Neighbouring strings are one cloth: they neither drift apart nor bunch up. back: begins with the last ones, or all would drift to one side. */
  bind(back) {
    const {x, rows, columns, wide, closed} = this, step = rows + 1, last = columns - (closed ? 1 : 2);
    for (let j = 0; j <= last; j++) for (let r = 1; r <= rows; r++) {
      const c = back ? last - j : j, i = c * step + r, o = i * 3, p = ((c + 1) % columns * step + r) * 3;
      const dx = x[p] - x[o], dy = x[p + 1] - x[o + 1], dz = x[p + 2] - x[o + 2], d = length3(dx, dy, dz) || 1e-6;
      const aim = clamp(d, wide[i] * NARROWEST, wide[i] * WIDEST);
      if (aim === d) continue;
      const s = clamp((d - aim) * .45, -STEP, STEP) / d;
      x[o] += dx * s; x[o + 1] += dy * s; x[o + 2] += dz * s;
      x[p] -= dx * s; x[p + 1] -= dy * s; x[p + 2] -= dz * s;
    }
  }

  /** Takes out peaks: no point stands out from between its neighbours much more than on somebody upright. On a seat not at all, or folds pile up at its corners. */
  iron() {
    const {x, rows, columns, closed, bulge, seat} = this, step = rows + 1, firm = seat?.share ?? 0;
    for (let c = closed ? 0 : 1; c < columns - (closed ? 0 : 1); c++) for (let r = 1; r <= rows; r++) {
      const i = c * step + r, o = i * 3, p = ((c + 1) % columns * step + r) * 3, q = ((c + columns - 1) % columns * step + r) * 3;
      const dx = (x[p] + x[q]) / 2 - x[o], dy = (x[p + 1] + x[q + 1]) / 2 - x[o + 1], dz = (x[p + 2] + x[q + 2]) / 2 - x[o + 2];
      const d = length3(dx, dy, dz), most = bulge[i] - BULGE * firm, s = (d - most) * (.5 + .4 * firm) / d;
      if (d <= most) continue;
      x[o] += dx * s; x[o + 1] += dy * s; x[o + 2] += dz * s;
    }
  }

  /** Puts points back that slipped past a leg to its wrong side. */
  over() {
    const {x, out, limb, coarse: {list, slack, count}} = this, p = [0, 0, 0], m = limb.length / 8;
    for (let s = 0; s < count; s++) {
      if (list[s * 8 + 4] < 1) continue;
      const o = list[s * 8] * 3;
      let most = 0;
      for (let k = 0; k < 3; k++) { p[k] = x[o + k]; O[k] = out[o + k]; }
      for (let j = 0; j < m; j++) most = Math.max(most, inTheWay(limb, j * 8, p, -slack[s]));
      for (let k = 0; k < 3 && most > 0; k++) x[o + k] += O[k] * most;
    }
  }

  /** Notes which limbs each sample could touch in the next rounds. */
  meet({list, count, touch, touches}) {
    const {ball, x} = this, m = ball.length / 4, p = [0, 0, 0];
    let n = 0;
    for (let j = 0, s = 0; j < count; j++, s += 8) {
      touches[j] = n;
      blend(list, s, p, x);
      const [X, Y, Z] = p;
      for (let i = 0, b = 0; i < m; i++, b += 4) {
        const dx = X - ball[b], dy = Y - ball[b + 1], dz = Z - ball[b + 2];
        if (dx * dx + dy * dy + dz * dz < ball[b + 3]) touch[n++] = i;
      }
    }
    touches[count] = n;
  }

  /** Brings the cloth out of the legs, always to the side it is worn on. */
  clear({list, count, slack, touch, touches}) {
    const {limb, x, out} = this, p = [0, 0, 0];
    for (let j = 0; j < count; j++) {
      const from = touches[j], to = touches[j + 1], s = j * 8;
      if (from === to) continue;
      blend(list, s, p, x);
      let most = 0, X = 0, Y = 0, Z = 0, k = from;
      while (k < to && !inside(limb, touch[k] * 8, p)) k++;
      if (k === to) continue;
      read(list, s, p, x, out);
      for (; k < to; k++) {
        const deep = depth(limb, touch[k] * 8, p) - slack[j];
        if (deep > most) { most = deep; X = D[0]; Y = D[1]; Z = D[2]; }
      }
      if (Y < 0) most *= soft(0, .08, p[1] - this.under(p)); // what somebody sits on stays where it is
      if (most) this.push(list, s, X * most, Y * most, Z * most);
    }
  }

  floor() {
    const {x} = this;
    for (let o = 1; o < x.length; o += 3) if (x[o] < FLOOR) x[o] = FLOOR;
  }

  /** Height of the floor or the seat below p. */
  under(p) {
    const {seat} = this;
    if (!seat) return 0;
    const X = p[0] - seat.x, Z = p[2] - seat.z, v = X * seat.sin + Z * seat.cos, top = seat.y - v * seat.fall;
    return Math.abs(X * seat.cos - Z * seat.sin) < seat.width / 2 && Math.abs(v) < seat.depth / 2 && p[1] > top - .1 ? top : 0;
  }

  /** What lies on a seat stays on it; past its edges cloth hangs down. */
  sit({x: X, y: middle, z: Z, width, depth, fall, cos, sin, share}) {
    const {x, out, coarse: {list, count}} = this, p = [0, 0, 0];
    for (let j = 0; j < count; j++) {
      read(list, j * 8, p, x, out);
      const u = (p[0] - X) * cos - (p[2] - Z) * sin, v = (p[0] - X) * sin + (p[2] - Z) * cos, Y = middle - v * fall;
      const dx = Math.abs(u) - width / 2 - EDGE, dz = Math.abs(v) - depth / 2 - EDGE;
      if (dx > 0 || dz > 0 || p[1] > Y || p[1] < Y - .4) continue;
      const up = Y - p[1], edge = -Math.max(dx, dz);
      if (up < edge + .06 && !this.hangs(list, j * 8, X, Z, depth, cos, sin, middle)) this.push(list, j * 8, 0, up * share, 0);
      else {
        const a = dz > dx ? 0 : Math.sign(u) * -dx * share, b = dz > dx ? Math.sign(v) * -dz * share : 0;
        this.push(list, j * 8, a * cos + b * sin, 0, b * cos - a * sin);
      }
    }
  }

  /** Whether the string of a sample already hangs in front of the seat one point further up: then this part hangs there too, and is not lifted back onto the edge. */
  hangs(list, s, X, Z, depth, cos, sin, top) {
    const {x, rows} = this;
    let most = s;
    for (let k = s + 1; k < s + 4; k++) if (list[k + 4] > list[most + 4]) most = k;
    if (list[most] % (rows + 1) < 2) return false;
    const o = (list[most] - 1) * 3;
    return x[o + 1] < top && (x[o] - X) * sin + (x[o + 2] - Z) * cos > depth / 2;
  }

  /** Moves the sample at list[s] by (X, Y, Z), and the points around it as far as that takes. */
  push(list, s, X, Y, Z) {
    const {x, rows} = this, step = rows + 1;
    let sum = 0;
    for (let k = 0; k < 4; k++) if (list[s + k] % step) sum += list[s + 4 + k] ** 2;
    if (!sum) return;
    for (let k = 0; k < 4; k++) {
      const i = list[s + k] * 3, w = list[s + 4 + k] / sum;
      if (!w || list[s + k] % step === 0) continue;
      x[i] += X * w; x[i + 1] += Y * w; x[i + 2] += Z * w;
    }
  }
}

const O = [0, 0, 0], D = [0, 0, 0];

/** The sample at list[s] of the points x: p becomes where it is, O the way out there. */
function read(list, s, p, x, out) {
  blend(list, s, p, x);
  blend(list, s, O, out);
  const l = length3(O[0], O[1], O[2]) || 1;
  O[0] /= l; O[1] /= l; O[2] /= l;
}

/** The blend of the 4 points of x that the sample at list[s] lies between. */
function blend(list, s, p, x) {
  let X = 0, Y = 0, Z = 0;
  for (let k = s; k < s + 4; k++) {
    const w = list[k + 4], o = list[k] * 3;
    X += w * x[o]; Y += w * x[o + 1]; Z += w * x[o + 2];
  }
  p[0] = X; p[1] = Y; p[2] = Z;
}

/** True if p lies on the side of a limb that O points to. */
function inFront(limb, o, p) {
  const dx = limb[o + 4] - limb[o], dy = limb[o + 5] - limb[o + 1], dz = limb[o + 6] - limb[o + 2], x = p[0] - limb[o], y = p[1] - limb[o + 1], z = p[2] - limb[o + 2];
  const t = clamp((x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  return (x - t * dx) * O[0] + (y - t * dy) * O[1] + (z - t * dz) * O[2] >= 0;
}

/** Whether depth() would be above 0, found out without O. Most samples are in no limb, and this is asked tens of thousands of times a frame. */
function inside(limb, o, p) {
  const ax = limb[o], ay = limb[o + 1], az = limb[o + 2], ra = limb[o + 3], dx = limb[o + 4] - ax, dy = limb[o + 5] - ay, dz = limb[o + 6] - az;
  let x = p[0] - ax, y = p[1] - ay, z = p[2] - az;
  const u = (x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz), t = u > 0 ? u < 1 ? u : 1 : 0, r = ra + (limb[o + 7] - ra) * t;
  x -= t * dx; y -= t * dy; z -= t * dz;
  return x * x + y * y + z * z < r * r;
}

/** How deep p is in a limb, or how far from it if below 0; D is the way out, turning to O near the middle of the limb. */
function depth(limb, o, p) {
  const dx = limb[o + 4] - limb[o], dy = limb[o + 5] - limb[o + 1], dz = limb[o + 6] - limb[o + 2];
  let x = p[0] - limb[o], y = p[1] - limb[o + 1], z = p[2] - limb[o + 2];
  const t = clamp((x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz), 0, 1), r = limb[o + 3] + (limb[o + 7] - limb[o + 3]) * t;
  x -= t * dx; y -= t * dy; z -= t * dz;
  const far = length3(x, y, z);
  if (far >= r) return r - far;
  const own = far / r, k = 1 / r;
  x = x * k + O[0] * (1 - own); y = y * k + O[1] * (1 - own); z = z * k + O[2] * (1 - own);
  const l = length3(x, y, z) || 1;
  D[0] = x / l; D[1] = y / l; D[2] = z / l;
  return r - far * own;
}

/**
 * How far p has to go in the direction O to have a limb (made `more` thicker) wholly behind it; below 0 if it
 * is already past it, and -Infinity if the limb lies to one side or too far off.
 */
function inTheWay(limb, o, p, more) {
  const dx = limb[o + 4] - limb[o], dy = limb[o + 5] - limb[o + 1], dz = limb[o + 6] - limb[o + 2], along = dx * O[0] + dy * O[1] + dz * O[2];
  const x = p[0] - limb[o], y = p[1] - limb[o + 1], z = p[2] - limb[o + 2], away = x * O[0] + y * O[1] + z * O[2];
  const long = dx * dx + dy * dy + dz * dz, flat = long - along * along; // as seen along O
  const beside = flat > .001 * long ? (x * dx + y * dy + z * dz - away * along) / flat : 0;
  let most = -Infinity;
  for (let k = 0; k < 2; k++) {
    const t = k ? (along > 0 ? 1 : 0) : beside < 0 ? 0 : beside > 1 ? 1 : beside, r = limb[o + 3] + (limb[o + 7] - limb[o + 3]) * t + more;
    const X = x - t * dx, Y = y - t * dy, Z = z - t * dz, past = away - t * along, side = r * r - (X * X + Y * Y + Z * Z - past * past);
    if (side > 0 && past > -FAR) most = Math.max(most, Math.sqrt(side) - past);
  }
  return most;
}

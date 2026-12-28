// Somebody who falls: from the blow on, the body is sixteen heavy points held together by bones that do not stretch, so that it gives in the knees, topples the way it was hit,
// lands, and lies on the ground that is there. Pure numbers; people/light.js asks take() for the bones when it has posed somebody who has a `rag`.
import {AT, BONES, N, PARENTS} from '../people/bones.js';

const POINTS = ['left_leg', 'right_leg', 'left_arm', 'right_arm', 'head', null, 'left_elbow', 'right_elbow', 'left_hand', 'right_hand', 'left_knee', 'right_knee', 'left_foot', 'right_foot', 'left_toe_base', 'right_toe_base'], COUNT = POINTS.length;
const HL = 0, HR = 1, SL = 2, SR = 3, HEAD = 4, CROWN = 5, ELBOW = 6, HAND = 8, KNEE = 10, FOOT = 12, TOE = 14;
/** How far each point stays from the ground, how much of the blow it takes, and how heavy it is. */
const THICK = [.115, .115, .11, .11, .1, .1, .05, .05, .045, .045, .065, .065, .075, .075, .035, .035], TAKES = [.55, .55, 1, 1, 1.1, 1.15, .9, .9, .8, .8, .3, .3, .02, .02, 0, 0], LIGHT = [.5, .5, .6, .6, .9, 1, 1.2, 1.2, 1.5, 1.5, 1, 1, 1.3, 1.3, 1.6, 1.6];
/** Distances that stay, as pairs; and those that only may not become shorter than this share. */
const BARS = [[HL, HR], [SL, SR], [HL, SL], [HR, SR], [HL, SR], [HR, SL], [HEAD, SL], [HEAD, SR], [HEAD, CROWN], ...[0, 1].flatMap(s => [[SL + s, ELBOW + s], [ELBOW + s, HAND + s], [HL + s, KNEE + s], [KNEE + s, FOOT + s], [FOOT + s, TOE + s]])];
const LEAST = [[HEAD, HL, .9], [HEAD, HR, .9], [CROWN, SL, .78], [CROWN, SR, .78], ...[0, 1].flatMap(s => [[SL + s, HAND + s, .42], [HL + s, FOOT + s, .4], [KNEE + s, TOE + s, .86]])], APART = [[KNEE, KNEE + 1, .17], [FOOT, FOOT + 1, .15], [HAND, HL, .16], [HAND + 1, HR, .16], [ELBOW, HL, .14], [ELBOW + 1, HR, .14]];
const TICK = 1 / 120, HOLDS = .26, REST = 5.5; // seconds: one step; that the feet stay where they stood; after which nothing moves any more
const UP = .55; // seconds in which somebody gets up into what they do next

const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z) || 1e-9;
/** out = a * b, for quaternions [x, y, z, w]. */
export function mul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
export function turned([x, y, z, w], [a, b, c]) { const p = 2 * (y * c - z * b), q = 2 * (z * a - x * c), r = 2 * (x * b - y * a); return [a + w * p + y * r - z * q, b + w * q + z * p - x * r, c + w * r + x * q - y * p]; }
/** The shortest turn from one direction to another. */
export function between([a, b, c], [d, e, f]) { const m = len(a, b, c) * len(d, e, f), w = m + a * d + b * e + c * f; if (w < 1e-6 * m) { const l = len(a, b, 0); return [-b / l, a / l, 0, 0]; } const q = [b * f - c * e, c * d - a * f, a * e - b * d, w], l = Math.hypot(...q); return q.map(v => v / l); }
const slerp = (a, b, t) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -t : t, q = [0, 1, 2, 3].map(k => a[k] * (1 - t) + b[k] * s), l = Math.hypot(...q) || 1; return q.map(v => v / l); };
/** The turn that brings x to `side` and y about to `up`. */
function frame(side, up) {
  const l = len(...side), x = side.map(v => v / l), d = up[0] * x[0] + up[1] * x[1] + up[2] * x[2], y0 = up.map((v, i) => v - d * x[i]), m = len(...y0), y = y0.map(v => v / m), z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], t = x[0] + y[1] + z[2]; let q;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  else if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  else if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  else { const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]; }
  return q;
}
const back = ([x, y, z, w]) => [-x, -y, -z, w], about = h => [0, Math.sin(h / 2), 0, Math.cos(h / 2)];

export class Rag {
  /** blow: {x, z} metres a second, the way it goes; floor(x, z): height of the ground there; wall: metres that are free in that direction. */
  constructor(blow, {floor = () => 0, wall = Infinity} = {}) { Object.assign(this, {blow, floor, wall, time: 0, still: 0, done: false, up: null, p: null}); }

  /** Where the hips and the head lie, in the world: {x, y, z, heading: from the hips to the head}. */
  get lies() { const {p, o} = this; if (!p) return null; const x = (p[0] + p[3]) / 2, z = (p[2] + p[5]) / 2; return {x: x + o.x, y: (p[1] + p[4]) / 2 + o.y, z: z + o.z, heading: Math.atan2(p[HEAD * 3] - x, p[HEAD * 3 + 2] - z)}; }
  /** From now on back into the movement they are given. */
  rise() { this.up ??= 0; }
  get over() { return this.up !== null && this.up >= UP; }

  /** W, P: turn and place of every bone as light.js has them, in the frame of the person; raise: what is still added to the height; at: {x, y, z, heading} of the person. They are changed. */
  take(W, P, rest, raise, at, dt) {
    if (!this.p) this.begin(W, P, raise, at);
    if (this.up !== null) this.up += dt;
    if (!this.done) for (let left = Math.min(dt, .1); left > 1e-4; left -= TICK) this.step(Math.min(left, TICK));
    this.bones(W, P, rest, raise, at);
  }

  begin(W, P, raise, at) {
    const h = about(at.heading), {blow} = this, l = Math.hypot(blow.x, blow.z) || 1; this.o = {x: at.x, y: at.y, z: at.z}; this.way = [blow.x / l, blow.z / l];
    this.w0 = Array.from({length: N}, (_, j) => mul(h, [W[j * 4], W[j * 4 + 1], W[j * 4 + 2], W[j * 4 + 3]]));
    const place = j => turned(h, [P[j * 3], P[j * 3 + 1] + raise, P[j * 3 + 2]]), all = POINTS.map(b => b && place(AT[b])), crown = turned(this.w0[AT.head], [0, .17, .02]); all[CROWN] = all[HEAD].map((v, k) => v + crown[k]);
    const p = this.p = Float64Array.from(all.flat()), v = Float64Array.from(p); this.was = v; this.first = Float64Array.from(p);
    for (let i = 0; i < COUNT; i++) { v[i * 3] -= blow.x * TAKES[i] * TICK; v[i * 3 + 1] -= Math.min(1.1, l * .22) * TAKES[i] * TICK; v[i * 3 + 2] -= blow.z * TAKES[i] * TICK; }
    const far = (a, b) => len(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]), long = (a, b, c) => far(a, b) + far(b, c);
    this.bars = BARS.map(([a, b]) => [a, b, far(a, b)]);
    this.least = [...LEAST.map(([a, b, k]) => { const s = a % 2; return [a, b, k * (b === HAND + s && a === SL + s ? long(a, ELBOW + s, b) : b === FOOT + s && a === HL + s ? long(a, KNEE + s, b) : far(a, b))]; }), ...APART];
    this.hip0 = place(AT.hips); const m = [0, 1, 2].map(k => (p[k] + p[3 + k]) / 2); this.off = this.hip0.map((v, k) => v - m[k]);
    [this.pelvis0, this.chest0] = this.frames();
  }
  frames() {
    const {p} = this, d = (a, b) => [0, 1, 2].map(k => p[a * 3 + k] - p[b * 3 + k]), up = [0, 1, 2].map(k => (p[6 + k] + p[9 + k] - p[k] - p[3 + k]) / 2);
    return [frame(d(HL, HR), up), frame(d(SL, SR), up)];
  }

  step(s) {
    const {p, was, o, floor, bars, least} = this, k = s / (this.last ?? s); this.last = s; this.time += s;
    let fast = 0;
    for (let i = 0; i < COUNT * 3; i++) { const v = (p[i] - was[i]) * k * .997; was[i] = p[i]; p[i] += v - (i % 3 === 1 ? 9.8 * Math.min(1, .5 + this.time * 1.5) * s * s : 0); if (i < 18) fast = Math.max(fast, Math.abs(v) / s); }
    const [turn] = this.frames(), ahead = turned(mul(turn, back(this.pelvis0)), turned(this.w0[AT.hips], [0, 0, 1]));
    // Muscles hold on a little to how one stood, and let go.
    const tone = .05 * Math.exp(-this.time * 5) + (this.time > .5 ? .0012 : 0);
    if (tone > 1e-4) { const d = mul(turn, back(this.pelvis0)), f = this.first, m = [0, 1, 2].map(k => (p[k] + p[3 + k]) / 2), m0 = [0, 1, 2].map(k => (f[k] + f[3 + k]) / 2); for (let i = HEAD; i < COUNT; i++) { if (i >= KNEE && this.time < .5) continue; const t = turned(d, [f[i * 3] - m0[0], f[i * 3 + 1] - m0[1], f[i * 3 + 2] - m0[2]]); for (let k = 0; k < 3; k++) { const by = (m[k] + t[k] - p[i * 3 + k]) * tone; p[i * 3 + k] += by; was[i * 3 + k] += by * .6; } } }
    if (this.time < HOLDS) for (let i = FOOT * 3; i < COUNT * 3; i++) p[i] = was[i] = this.first[i];
    for (let n = 0; n < 5; n++) {
      for (const [a, b, l] of bars) this.pull(a, b, l, false);
      for (const [a, b, l] of least) this.pull(a, b, l, true);
      for (let s = 0; s < 2; s++) { this.bend(HL + s, KNEE + s, FOOT + s, ahead, 1); this.bend(SL + s, ELBOW + s, HAND + s, ahead, -.35); }
    }
    for (let i = 0; i < COUNT; i++) {
      const x = i * 3, y = x + 1, z = x + 2, low = floor(p[x] + o.x, p[z] + o.z) - o.y + THICK[i];
      if (p[y] < low) { const down = was[y] - p[y]; p[y] = low; was[y] = low - Math.max(0, down) * .24; const grip = i >= FOOT ? .5 : .16; was[x] += (p[x] - was[x]) * grip; was[z] += (p[z] - was[z]) * grip; }
      const past = p[x] * this.way[0] + p[z] * this.way[1] - this.wall + THICK[i]; if (past > 0) { p[x] -= this.way[0] * past; p[z] -= this.way[1] * past; was[x] += (p[x] - was[x]) * .3; was[z] += (p[z] - was[z]) * .3; }
    }
    this.still = fast < .07 ? this.still + s : 0; if (this.time > 1 && this.still > .35 || this.time > REST) this.done = true;
  }
  pull(a, b, long, least) {
    const {p} = this, i = a * 3, j = b * 3, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], l = len(dx, dy, dz); if (least && l >= long) return;
    const off = (l - long) / l / (LIGHT[a] + LIGHT[b]), u = off * LIGHT[a], v = off * LIGHT[b]; p[i] += dx * u; p[i + 1] += dy * u; p[i + 2] += dz * u; p[j] -= dx * v; p[j + 1] -= dy * v; p[j + 2] -= dz * v;
  }
  /** Knees bend forwards and elbows backwards. */
  bend(a, b, c, ahead, way) {
    const {p} = this, i = a * 3, j = b * 3, k = c * 3; let s = 0; for (let n = 0; n < 3; n++) s += (p[j + n] - (p[i + n] + p[k + n]) / 2) * ahead[n] * Math.sign(way); if (s > .015) return;
    const by = (.015 - s) * .5 * way; for (let n = 0; n < 3; n++) { p[j + n] += ahead[n] * by; p[i + n] -= ahead[n] * by * .25; p[k + n] -= ahead[n] * by * .5; }
  }

  /** From points back to bones, each as long as it is. */
  bones(W, P, rest, raise, at) {
    const {p, w0, first, o} = this, [a, b] = this.frames(), pelvis = mul(a, back(this.pelvis0)), chest = mul(b, back(this.chest0)), w = [], h = back(about(at.heading)), share = this.up === null ? 1 : 1 - Math.min(1, this.up / UP) ** 2 * (3 - 2 * Math.min(1, this.up / UP));
    const dir = (q, i, j) => [0, 1, 2].map(k => q[j * 3 + k] - q[i * 3 + k]), limb = (bone, i, j, base) => { w[AT[bone]] = mul(mul(between(turned(base, dir(first, i, j)), dir(p, i, j)), base), w0[AT[bone]]); };
    w[AT.hips] = mul(pelvis, w0[AT.hips]); ['spine_1', 'spine_2'].forEach((n, i) => { w[AT[n]] = mul(slerp(pelvis, chest, (i + 1) / 3), w0[AT[n]]); }); for (const n of ['spine_3', 'neck', 'left_shoulder', 'right_shoulder']) w[AT[n]] = mul(chest, w0[AT[n]]);
    limb('head', HEAD, CROWN, chest);
    ['left', 'right'].forEach((n, s) => { limb(`${n}_arm`, SL + s, ELBOW + s, chest); limb(`${n}_elbow`, ELBOW + s, HAND + s, chest); w[AT[`${n}_hand`]] = mul(mul(w[AT[`${n}_elbow`]], back(w0[AT[`${n}_elbow`]])), w0[AT[`${n}_hand`]]); limb(`${n}_leg`, HL + s, KNEE + s, pelvis); limb(`${n}_knee`, KNEE + s, FOOT + s, pelvis); limb(`${n}_foot`, FOOT + s, TOE + s, pelvis); w[AT[`${n}_toe_base`]] = mul(mul(w[AT[`${n}_foot`]], back(w0[AT[`${n}_foot`]])), w0[AT[`${n}_toe_base`]]); });
    const hip = turned(pelvis, this.off), place = [[0, 1, 2].map(k => (p[k] + p[3 + k]) / 2 + hip[k])];
    for (let j = 1; j < N; j++) { const u = PARENTS[j], v = turned(w[u], [rest[j * 3] - rest[u * 3], rest[j * 3 + 1] - rest[u * 3 + 1], rest[j * 3 + 2] - rest[u * 3 + 2]]); place[j] = place[u].map((n, k) => n + v[k]); }
    for (let j = 0; j < N; j++) {
      const own = mul(h, w[j]), [x, y, z] = turned(h, [place[j][0] + o.x - at.x, place[j][1] + o.y - at.y, place[j][2] + o.z - at.z]), q = share < 1 ? slerp([W[j * 4], W[j * 4 + 1], W[j * 4 + 2], W[j * 4 + 3]], own, share) : own;
      W.set(q, j * 4); P[j * 3] += (x - P[j * 3]) * share; P[j * 3 + 1] += (y - raise - P[j * 3 + 1]) * share; P[j * 3 + 2] += (z - P[j * 3 + 2]) * share;
    }
  }
}

const TURNS = new Float32Array(N * 4), PLACES = new Float32Array(N * 3), RESTS = new Float32Array(N * 3);
/** The same for the full person of the player (people/body.js), whose bones are three.js objects: they begin as they were seen last. */
export function poseRig(rag, rig, {x, y, z, heading}, dt) {
  const bones = BONES.map(b => rig.byName.get(b)), h = back(about(heading)); BONES.forEach((b, j) => { for (let k = 0; k < 3; k++) RESTS[j * 3 + k] = rig.rest[rig.at[b] * 3 + k]; });
  if (!rag.p) bones.forEach((bone, j) => { const e = bone.matrixWorld.elements, s = Math.hypot(e[0], e[1], e[2]) || 1; TURNS.set(mul(h, frame([e[0] / s, e[1] / s, e[2] / s], [e[4] / s, e[5] / s, e[6] / s])), j * 4); PLACES.set(turned(h, [e[12] - x, e[13] - y, e[14] - z]), j * 3); });
  rag.take(TURNS, PLACES, RESTS, 0, {x, y, z, heading}, dt ?? 0);
  bones.forEach((bone, j) => { const own = TURNS.subarray(j * 4, j * 4 + 4), up = PARENTS[j]; bone.quaternion.fromArray(up < 0 ? own : mul(back(TURNS.subarray(up * 4, up * 4 + 4)), own)); });
  rig.root.position.set(PLACES[0], PLACES[1], PLACES[2]);
}

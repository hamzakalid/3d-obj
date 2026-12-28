// Poses light people (22 bones) fast enough for hundreds: clips are unpacked once for everybody, and a pose is a few hundred numbers.
import {AT, BONES, N, PARENTS} from './bones.js';
import {steady} from './gaits.js';
import {maskFor} from './mover.js';
import {touch as keepClear} from './touch.js';

const MASKS = Object.fromEntries(['left', 'right', 'both'].map(m => [m, maskFor(BONES, m)]));
export const TEXELS = 72; // width of the picture that holds the bones: 22 times 3, then what belongs to the whole person

/** A clip of the engine for 22 bones: the roll that the engine's helper bones spread along a limb is shared between the limb and its end. */
export class LightClip {
  /** clip: engine/motion.js; model: engine/body.js */
  constructor(clip, {meta: {bones, parents, twist}}) {
    const {frames, fps, loop, joints, travel = [0, 0]} = clip.meta, slot = BONES.map(b => joints.indexOf(b));
    Object.assign(this, {frames, fps, loop: Boolean(loop), duration: clip.duration, travel: travel[1], root: Float32Array.from(clip.root), low: Float32Array.from(clip.low),
      hipZ: [clip.root[2], clip.root[(frames - 1) * 3 + 2]], q: new Float32Array(frames * N * 4)});
    const {q} = this, limbs = [...new Map(twist.map(({follows, driver, scale, axis}) => [follows, {bone: AT[bones[follows]], child: AT[bones[scale < 0 ? parents.indexOf(follows) : driver]], axis, own: scale < 0}])).values()];
    for (let f = 0; f < frames; f++) {
      const at = f * N * 4;
      slot.forEach((j, b) => {
        const o = at + b * 4;
        if (j < 0) { q[o + 3] = 1; return; }
        const s = (f * joints.length + j) * 4, l = Math.hypot(clip.rot[s], clip.rot[s + 1], clip.rot[s + 2], clip.rot[s + 3]);
        for (let k = 0; k < 4; k++) q[o + k] = clip.rot[s + k] / l;
      });
      const rolls = limbs.map(({bone, child, axis: [x, y, z], own}) => { const o = at + (own ? bone : child) * 4, s = q[o + 3] < 0 ? -1 : 1; return (own ? -1 : 1) * Math.atan2(s * (q[o] * x + q[o + 1] * y + q[o + 2] * z), s * q[o + 3]) / 2; });
      limbs.forEach(({bone, child, axis}, i) => { const s = Math.sin(rolls[i]), r = [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(rolls[i])]; turn(q, at + bone * 4, r, false); turn(q, at + child * 4, [-r[0], -r[1], -r[2], r[3]], true); });
      if (f) for (let o = at; o < at + N * 4; o += 4) if (q[o] * q[o - N * 4] + q[o + 1] * q[o - N * 4 + 1] + q[o + 2] * q[o - N * 4 + 2] + q[o + 3] * q[o - N * 4 + 3] < 0) for (let k = 0; k < 4; k++) q[o + k] *= -1;
    }
  }
}
/** q[o] = q[o] * r, or r * q[o]. */
function turn(q, o, r, before) {
  const [ax, ay, az, aw, bx, by, bz, bw] = before ? [...r, q[o], q[o + 1], q[o + 2], q[o + 3]] : [q[o], q[o + 1], q[o + 2], q[o + 3], ...r];
  q[o] = aw * bx + ax * bw + ay * bz - az * by; q[o + 1] = aw * by - ax * bz + ay * bw + az * bx; q[o + 2] = aw * bz + ax * by - ay * bx + az * bw; q[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
}

/** Loads clips for light people when they are first asked for. */
export class Repertoire {
  constructor(library) { Object.assign(this, {library, clips: new Map(), waiting: new Map()}); this.need = id => { const c = this.clips.get(id); if (!c && !this.waiting.has(id)) this.load(id).catch(() => {}); return c; }; }
  load(id) {
    if (!this.waiting.has(id)) this.waiting.set(id, Promise.all([this.library.clip(id), this.library.body()]).then(([clip, model]) => { const own = new LightClip(steady(id, clip, {legs: false}), model); this.clips.set(id, own); return own; }));
    return this.waiting.get(id);
  }
  all(ids) { return Promise.all(ids.map(id => this.load(id))); }
}

const Q = new Float32Array(N * 4), W = new Float32Array(N * 4), P = new Float32Array(N * 3), R = new Float32Array(3);
/**
 * Writes the bones of `figure` ({rest, soles, hip}), doing `tracks`, into `out` from number `at` on: 22 times the three upper rows of a matrix that takes a
 * vertex of the figure straight into the world. place: {x, y, z, heading, lean}; look: radians the head turns to its left, lift: metres to lift everything,
 * bench: height of a seat above the feet, or null: whoever sits is lifted or lowered onto it, and the feet stay on the ground;
 * touch 0..1: how much arms keep out of the body and hands lie on the lap (see touch.js), for figures that have a `shape`; arms: ARMS numbers of this
 * person, and dt: seconds since the last pose, so that nothing jumps; rag: how somebody falls, see play/fight-rag.js.
 */
export function poseInto(out, at, figure, tracks, clips, {x: px, y: py, z: pz, heading = 0, lean = 0, look = 0, tilt = 0, lift = 0, bench = null, touch = 0, arms = null, dt = 0, rag = null}) {
  const {rest, soles, hip} = figure;
  Q.fill(0); R.fill(0);
  let low = 0, total = 0, shift = 0;
  for (let t = 0; t < tracks.length; t++) {
    const track = tracks[t], clip = clips.get(track.id), {weight} = track;
    if (!clip) continue;
    const {frames, fps, loop, q} = clip, time = loop ? ((track.time % clip.duration) + clip.duration) % clip.duration : Math.min(Math.max(track.time, 0), clip.duration);
    const f = Math.min(time * fps, loop ? frames : frames - 1), i = Math.floor(f), u = f - i, a = (i % frames) * N * 4, b = (loop ? (i + 1) % frames : Math.min(i + 1, frames - 1)) * N * 4;
    if (track.mask) { // an overlay: turn what it covers towards it
      const mask = MASKS[track.mask];
      for (let j = 0, o = 0; j < N; j++, o += 4) {
        const w = weight * mask[j];
        if (!w) continue;
        let l = 1 / Math.sqrt(Q[o] * Q[o] + Q[o + 1] * Q[o + 1] + Q[o + 2] * Q[o + 2] + Q[o + 3] * Q[o + 3] || 1), s = 0;
        const s2 = q[a + o] * q[b + o] + q[a + o + 1] * q[b + o + 1] + q[a + o + 2] * q[b + o + 2] + q[a + o + 3] * q[b + o + 3] < 0 ? -u : u;
        for (let k = 0; k < 4; k++) { Q[o + k] *= l; s += Q[o + k] * (q[a + o + k] * (1 - u) + q[b + o + k] * s2); }
        const v = s < 0 ? -w : w;
        for (let k = 0; k < 4; k++) Q[o + k] = Q[o + k] * (1 - w) + v * (q[a + o + k] * (1 - u) + q[b + o + k] * s2);
      }
      continue;
    }
    for (let o = 0; o < N * 4; o += 4) {
      const s2 = q[a + o] * q[b + o] + q[a + o + 1] * q[b + o + 1] + q[a + o + 2] * q[b + o + 2] + q[a + o + 3] * q[b + o + 3] < 0 ? -u : u;
      const x = q[a + o] * (1 - u) + q[b + o] * s2, y = q[a + o + 1] * (1 - u) + q[b + o + 1] * s2, z = q[a + o + 2] * (1 - u) + q[b + o + 2] * s2, w = q[a + o + 3] * (1 - u) + q[b + o + 3] * s2;
      const v = Q[o] * x + Q[o + 1] * y + Q[o + 2] * z + Q[o + 3] * w < 0 ? -weight : weight;
      Q[o] += v * x; Q[o + 1] += v * y; Q[o + 2] += v * z; Q[o + 3] += v * w;
    }
    const ra = (i % frames) * 3, rb = b / N / 4 * 3;
    for (let k = 0; k < 3; k++) R[k] += weight * (clip.root[ra + k] * (1 - u) + clip.root[rb + k] * u);
    low += weight * (track.layer?.free ? 0 : clip.low[ra / 3] * (1 - u) + clip.low[rb / 3] * u);
    shift += weight * track.z;
    total += weight;
  }
  if (!total) { for (let o = 3; o < N * 4; o += 4) Q[o] = 1; total = 1; }
  if (look || tilt) { const h = AT.head * 4, s = Math.sin(look / 2), c = Math.cos(look / 2); turn(Q, h, [0, s, 0, c], true); if (tilt) turn(Q, h, [Math.sin(tilt / 2), 0, 0, Math.cos(tilt / 2)], false); }
  // From bone to bone, in the frame of the person.
  const h = hip / total;
  for (let j = 0, o = 0, p = 0; j < N; j++, o += 4, p += 3) {
    let x = Q[o], y = Q[o + 1], z = Q[o + 2], w = Q[o + 3];
    const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w || 1);
    x *= l; y *= l; z *= l; w *= l;
    const up = PARENTS[j];
    if (up < 0) { W[o] = x; W[o + 1] = y; W[o + 2] = z; W[o + 3] = w; P[0] = rest[0] + R[0] * h; P[1] = rest[1] + R[1] * h; P[2] = rest[2] + R[2] * h + shift / total; continue; }
    const g = up * 4, r = up * 3, ax = W[g], ay = W[g + 1], az = W[g + 2], aw = W[g + 3];
    W[o] = aw * x + ax * w + ay * z - az * y; W[o + 1] = aw * y - ax * z + ay * w + az * x; W[o + 2] = aw * z + ax * y - ay * x + az * w; W[o + 3] = aw * w - ax * x - ay * y - az * z;
    const vx = rest[p] - rest[r], vy = rest[p + 1] - rest[r + 1], vz = rest[p + 2] - rest[r + 2], tx = 2 * (ay * vz - az * vy), ty = 2 * (az * vx - ax * vz), tz = 2 * (ax * vy - ay * vx);
    P[p] = P[r] + vx + aw * tx + ay * tz - az * ty; P[p + 1] = P[r + 1] + vy + aw * ty + az * tx - ax * tz; P[p + 2] = P[r + 2] + vz + aw * tz + ax * ty - ay * tx;
  }
  // The lowest sole comes to where the clip has it above the ground.
  let least = Infinity;
  for (let s = 0; s < 6; s++) {
    const j = SOLE[s], o = j * 4, vx = soles[s * 3], vy = soles[s * 3 + 1], vz = soles[s * 3 + 2], x = W[o], y = W[o + 1], z = W[o + 2], w = W[o + 3];
    const y1 = P[j * 3 + 1] + vy + w * 2 * (z * vx - x * vz) + z * 2 * (y * vz - z * vy) - x * 2 * (x * vy - y * vx);
    if (y1 < least) least = y1;
  }
  const up = bench === null ? 0 : seated(tracks, clips) * Math.max(-.2, Math.min(.2, bench - (P[1] + low * h - least - UNDER * hip)));
  if (up) for (const [leg, knee, foot, toe] of LEGS) { // the thigh turns so far that everything below the knee stays where it was
    const t = leg * 3, k = knee * 3, vx = P[k] - P[t], vy = P[k + 1] - P[t + 1], vz = P[k + 2] - P[t + 2], long = Math.hypot(vx, vy, vz), flat = Math.hypot(vx, vz);
    if (flat < .05) continue;
    const turned = Math.asin(Math.max(-1, Math.min(1, (vy - up) / long))) - Math.asin(vy / long), s = Math.sin(turned / 2), c = Math.cos(turned / 2), ax = -vz / flat * s, az = vx / flat * s, o = leg * 4, x = W[o], y = W[o + 1], z = W[o + 2], w = W[o + 3];
    W[o] = c * x + ax * w - az * y; W[o + 1] = c * y + az * x - ax * z; W[o + 2] = c * z + az * w + ax * y; W[o + 3] = c * w - ax * x - az * z;
    const stretch = Math.cos(Math.asin(Math.max(-1, Math.min(1, (vy - up) / long)))) * long / flat, dx = vx * (stretch - 1), dz = vz * (stretch - 1), dy = -up;
    for (const j of [knee, foot, toe]) { P[j * 3] += dx; P[j * 3 + 1] += dy; P[j * 3 + 2] += dz; }
  }
  const raise = low * h - least + lift + up;
  if (touch && figure.shape) keepClear(W, P, figure.shape, touch, bench === null ? 0 : seated(tracks, clips, true), bench === null ? null : bench - raise, freeArm(tracks, AT.left_hand), freeArm(tracks, AT.right_hand), arms, dt);
  if (rag) { rag.take(W, P, rest, raise, {x: px, y: py, z: pz, heading}, dt); lean = 0; } // falls by weight and not by a movement: play/fight-rag.js
  const sh = Math.sin(heading), ch = Math.cos(heading), sl = Math.sin(lean), cl = Math.cos(lean);
  for (let j = 0, o = 0, p = 0; j < N; j++, o += 4, p += 3, at += 12) {
    const x = W[o], y = W[o + 1], z = W[o + 2], w = W[o + 3], rx = rest[p], ry = rest[p + 1], rz = rest[p + 2];
    const a00 = 1 - 2 * (y * y + z * z), a01 = 2 * (x * y - w * z), a02 = 2 * (x * z + w * y), a10 = 2 * (x * y + w * z), a11 = 1 - 2 * (x * x + z * z), a12 = 2 * (y * z - w * x), a20 = 2 * (x * z - w * y), a21 = 2 * (y * z + w * x), a22 = 1 - 2 * (x * x + y * y);
    const tx = P[p] - a00 * rx - a01 * ry - a02 * rz, ty = P[p + 1] + raise - a10 * rx - a11 * ry - a12 * rz, tz = P[p + 2] - a20 * rx - a21 * ry - a22 * rz;
    // lean about the way ahead, then heading, then place
    const b00 = cl * a00 + sl * a10, b01 = cl * a01 + sl * a11, b02 = cl * a02 + sl * a12, bx = cl * tx + sl * ty, c0 = cl * a10 - sl * a00, c1 = cl * a11 - sl * a01, c2 = cl * a12 - sl * a02, by = cl * ty - sl * tx;
    out[at] = ch * b00 + sh * a20; out[at + 1] = ch * b01 + sh * a21; out[at + 2] = ch * b02 + sh * a22; out[at + 3] = ch * bx + sh * tz + px;
    out[at + 4] = c0; out[at + 5] = c1; out[at + 6] = c2; out[at + 7] = by + py;
    out[at + 8] = ch * a20 - sh * b00; out[at + 9] = ch * a21 - sh * b01; out[at + 10] = ch * a22 - sh * b02; out[at + 11] = ch * tz - sh * bx + pz;
  }
}
const LEGS = ['left', 'right'].map(s => ['leg', 'knee', 'foot', 'toe_base'].map(b => AT[`${s}_${b}`]));
export const UNDER = .1; // how far the seat lies below the joints of the hips, as a share of their height
/** How much of these movements is sitting: 0..1. idle: only as far as hands have nothing to do, which they have at a wheel. */
function seated(tracks, clips, idle = false) {
  let sum = 0;
  for (const {id, time, weight, mask} of tracks) {
    if (mask || !/^(sit|drive|stand-up)/.test(id) || id === 'sit-floor' || idle && id === 'drive') continue;
    const part = Math.min(1, Math.max(0, (time / clips.get(id)?.duration - .3) / .4)) || 0;
    sum += weight * (id.startsWith('sit-down') ? part : id.startsWith('stand-up') ? 1 - part : 1);
  }
  return Math.min(1, sum);
}
/** How much of an arm is not taken by a gesture: 0..1. One that is only told to lie on the lap has nothing to do. */
function freeArm(tracks, hand) { let free = 1; for (const {id, mask, weight} of tracks) if (mask && !id.startsWith('sit-')) free *= 1 - weight * MASKS[mask][hand]; return free; }
const SOLE = [AT.left_foot, AT.left_toe_base, AT.left_toe_base, AT.right_foot, AT.right_toe_base, AT.right_toe_base];

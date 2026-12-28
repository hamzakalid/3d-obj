// Hands of somebody who sits: palm and fingers lie on the cloth over the thighs, or on an arm rest, whatever the build and whatever is worn.
// The surface is measured once, on the meshes as they are shown, when a hand comes down; from then on the hand goes along with its thigh.
import {MathUtils, Matrix4, Quaternion, Vector3} from 'three/webgpu';
import {Palm} from './grip.js';

const {clamp, degToRad: rad, smoothstep: soft} = MathUtils;
const CELL = .006, SIDE = 60, EMPTY = -9; // metres of one cell, cells along each side of the measured piece
const GIVE = .0045, SAMPLES = 60; // metres that flesh and cloth yield under the palm; points of it that are looked at
const MOST = [62, 66, 44], LEAST = -18, EASY = [16, 22, 14]; // how far fingers bend, in degrees; how a finger that finds nothing hangs
const PLACES = [.62, .7, .56, .78, .5, .86, .94], ROUND = [.12, .38, -.14, .62], GOOD = .3; // where on a thigh: shares of its length, radians outwards from its top; the first ones are the best; below this cost no other is looked for
const FINGERS = [['index', -5], ['middle', 0], ['ring', 4], ['pinky', 9]]; // and by how many degrees each lies closer to the middle one than on a spread hand
const INWARD = .34, TIME = .55, ARC = .035; // radians that fingers point inwards; seconds until a hand lies, and how high it goes on the way
const WAIT = .1; // seconds that somebody must have been sitting before the legs are where they stay
const FALLS = 6, AGAIN = .35, FOLLOWS = 7; // how often one looks again where a skirt lies, after how many seconds, and how quickly the hand follows it, per second
const AHEAD = .22; // seconds that a hand coming down is looked ahead of, so that it is led to its place in time
const SUNK = .08, LEAVES = .13, LOW = .3, HIGH = .38; // of the height of the hips: a hand less far above the thigh has come to lie down, one farther up has something to do; and one that a movement made for standing leaves hanging at the hips would be in the thigh
const FORE = [[0, .046], [.35, .042], [.7, .034]], UPPER = [[.55, .05], [.8, .048]]; // points along the arm and how thick it is there
const REST = .024, LOWER = .12, TEN = .3; // half the width of an arm rest; how far below the shoulder a hand holds a chain; radians above the middle of a steering wheel where hands hold it
const FLESH = .018, UNDER = [-.2, .1], EDGE = .02; // how far one sinks into a seat; where on it the weight lies; how far its front edge presses into a thigh
const BALLS = [['hand', .032], ['hand_middle_1', .024], ['hand_middle_3', .014], ['hand_pinky_2', .014], ['hand_thumb_2', .014]], SWIFT = 45, SLOW = 10, FASTEST = 2.5, UPWARDS = .05, ENDS = .2; // what of a hand must not get into the thighs, and how thick it is; how quickly it gives way and comes back, per second, and metres per second at most; metres that favour the way up; shares of the thigh over which its ends fade
const SEAT = .24, BINS = 6; // metres from the middle of a seat to where its front edge ends; pieces of a thigh of which the thickness is measured

const A = new Vector3(), B = new Vector3(), C = new Vector3(), M = new Matrix4(), N = new Matrix4(), Q = new Quaternion(), UP = new Vector3(0, 1, 0);
const turned = (x0, y0, x1, y1) => Q.setFromRotationMatrix(M.makeBasis(x1, y1, A.crossVectors(x1, y1)).multiply(N.makeBasis(x0, y0, B.crossVectors(x0, y0)).transpose())).clone();

/** Heights of a surface over a small square: x and y in it, z out of it. */
class Relief {
  constructor(at, x, z) { Object.assign(this, {at, x, z, y: new Vector3().crossVectors(z, x), h: new Float32Array(SIDE * SIDE).fill(EMPTY)}); }
  to(p, out) { const d = C.copy(p).sub(this.at); return out.set(d.dot(this.x), d.dot(this.y), d.dot(this.z)); }
  from(p, out) { return out.copy(this.at).addScaledVector(this.x, p.x).addScaledVector(this.y, p.y).addScaledVector(this.z, p.z); }

  /** Draws a triangle: where several lie over each other the highest counts. */
  draw(a, b, c) {
    const {h} = this, k = 1 / CELL, o = SIDE / 2, ax = a.x * k + o, ay = a.y * k + o, bx = b.x * k + o, by = b.y * k + o, cx = c.x * k + o, cy = c.y * k + o, area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-6) return;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(SIDE - 1, Math.floor(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(SIDE - 1, Math.floor(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area, v = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area, w = 1 - u - v;
      if (u < 0 || v < 0 || w < 0) continue;
      const z = u * a.z + v * b.z + w * c.z;
      if (z > h[y * SIDE + x]) h[y * SIDE + x] = z;
    }
  }
  /** Height at a place, EMPTY where there is nothing. */
  height(x, y) {
    const {h} = this, u = clamp(x / CELL + SIDE / 2, 0, SIDE - 1.001), v = clamp(y / CELL + SIDE / 2, 0, SIDE - 1.001), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, o = j * SIDE + i;
    let sum = 0, all = 0;
    for (const [k, w] of [[o, (1 - s) * (1 - t)], [o + 1, s * (1 - t)], [o + SIDE, (1 - s) * t], [o + SIDE + 1, s * t]]) if (h[k] > EMPTY) { sum += w * h[k]; all += w; }
    return all > .4 ? sum / all : EMPTY;
  }
  /** How far a point is above the surface, measured straight to it. */
  far({x, y, z}) {
    const here = this.height(x, y);
    if (here === EMPTY) return .05;
    const slope = (dx, dy) => { const a = this.height(x - dx, y - dy), b = this.height(x + dx, y + dy); return a === EMPTY || b === EMPTY ? 0 : (b - a) / (4 * CELL); }, sx = slope(2 * CELL, 0), sy = slope(0, 2 * CELL);
    return (z - here) / Math.sqrt(1 + Math.min(6, sx * sx + sy * sy));
  }
}

export class Lap {
  /** contact: contact.js; figure: build.js, the person as they are shown. */
  constructor(contact, figure) {
    const {rig} = contact, names = rig.bones.map(b => b.name), {at} = contact;
    Object.assign(this, {contact, rig, figure, turn: 0});
    this.sides = ['left', 'right'].map((side, i) => ({side, out: i ? -1 : 1, arm: contact.arms[i], thigh: at[`${side}_leg`], knee: at[`${side}_knee`], hand: at[`${side}_hand`], palm: null, plan: null, there: 0, wants: false, since: 0, push: new Vector3(), lift: new Vector3(), balls: BALLS.map(([n, r]) => [at[`${side}_${n}`], r])}));
    // Everything on show between chest and knees that is no arm. Bones that are not the body's own are those of a skirt.
    const those = new Set(names.flatMap((n, i) => (/^(hips|spine_[123]|(left|right)_(leg|knee))$/.test(names[contact.owner[i]]) ? [i] : [])));
    this.meshes = [figure.body, ...figure.worn.map(w => w.mesh)].map(mesh => {
      const {geometry: {index: {array: index}, attributes: {position, skinIndex: {array: bones}, skinWeight: {array: weights}}}, skeleton} = mesh, n = position.count, own = new Int8Array(n).fill(-1), used = new Uint8Array(n), list = [];
      const inside = v => { if (own[v] < 0) { let k = v * 4; for (let j = k + 1; j < v * 4 + 4; j++) if (weights[j] > weights[k]) k = j; own[v] = bones[k] >= names.length || those.has(bones[k]) ? 1 : 0; } return own[v]; };
      for (let i = 0; i < index.length; i += 3) if (inside(index[i]) && inside(index[i + 1]) && inside(index[i + 2])) { list.push(index[i], index[i + 1], index[i + 2]); used[index[i]] = used[index[i + 1]] = used[index[i + 2]] = 1; }
      return {mesh, position: position.array, bones, weights, skeleton, list, points: Uint32Array.from(used.keys()).filter(v => used[v]), P: new Float32Array(n * 3), loose: skeleton.bones.length > names.length};
    }).filter(m => m.list.length);
  }

  /** Where all of it is in the pose last shown, in the frame of the person. */
  pose() {
    const back = M.copy(this.figure.group.matrixWorld).invert().clone();
    for (const {skeleton: {bones, boneInverses}, points, position, bones: index, weights, P} of this.meshes) {
      const m = bones.map((b, i) => N.multiplyMatrices(back, b.matrixWorld).multiply(boneInverses[i]).elements.slice());
      for (const v of points) {
        const x = position[v * 3], y = position[v * 3 + 1], z = position[v * 3 + 2]; let a = 0, b = 0, c = 0;
        for (let k = v * 4; k < v * 4 + 4; k++) { const w = weights[k] / 65535; if (!w) continue; const e = m[index[k]]; a += w * (e[0] * x + e[4] * y + e[8] * z + e[12]); b += w * (e[1] * x + e[5] * y + e[9] * z + e[13]); c += w * (e[2] * x + e[6] * y + e[10] * z + e[14]); }
        P[v * 3] = a; P[v * 3 + 1] = b; P[v * 3 + 2] = c;
      }
    }
    this.shown = bone => { const e = N.multiplyMatrices(back, this.rig.bones[bone].matrixWorld); return {p: new Vector3().setFromMatrixPosition(e), q: new Quaternion().setFromRotationMatrix(e)}; };
  }

  /** Room that somebody takes who sits as in the pose last shown: how far below the hip joints the seat is, how far they reach to the sides and behind the middle of the hips. Measures the thighs, too. */
  room() {
    this.pose(); this.thick = this.sides.map(s => this.thighOf(s));
    const {rig: {at, joints, parents}, sides} = this, [left, right] = sides.map(s => this.shown(s.thigh).p), y = (left.y + right.y) / 2, own = b => { while (b >= joints) b = parents[b]; return b; }, those = new Set([0, at.left_leg, at.right_leg]), out = {under: 0, wide: 0, behind: 0};
    for (const {points, bones, weights, P, loose} of this.meshes) if (!loose) for (const v of points) {
      let k = v * 4; for (let j = k + 1; j < v * 4 + 4; j++) if (weights[j] > weights[k]) k = j;
      if (!those.has(own(bones[k]))) continue;
      const z = P[v * 3 + 2]; if (z > UNDER[0] && z < UNDER[1]) out.under = Math.max(out.under, y - P[v * 3 + 1] - FLESH);
      if (P[v * 3 + 1] < y + .06) out.wide = Math.max(out.wide, Math.abs(P[v * 3]));
      out.behind = Math.max(out.behind, -z);
    }
    return out;
  }

  /** How thick a thigh is in its clothes, from the hip to the knee. */
  thighOf(s) {
    const {p: hip} = this.shown(s.thigh), {p: knee} = this.shown(s.knee), way = knee.sub(hip), long = way.length(), far = Array.from({length: BINS}, () => []); way.divideScalar(long);
    for (const {points, P} of this.meshes) for (const v of points) {
      const p = A.fromArray(P, v * 3).sub(hip), t = p.dot(way) / long, r = p.addScaledVector(way, -t * long).length();
      if (t > 0 && t < 1 && r < .16 && p.x * s.out > -.02 && p.y > -.02) far[Math.floor(t * BINS)].push(r);
    }
    return far.map(list => (list.length ? list.sort((a, b) => a - b)[Math.floor(list.length * .8)] : .07));
  }

  /** Keeps a hand that moves about out of both thighs and above the seat (its height): most gestures were made standing. push: how far it was moved last time; share: how much of it counts. */
  dodge(s, dt, high, push, share = 1) {
    const {contact, contact: {pos}} = this, by = new Vector3(), way = new Vector3(), p = new Vector3(), q = new Vector3();
    for (let pass = 0; pass < 4; pass++) {
      let most = .002; q.set(0, 0, 0);
      for (const [bone, r] of s.balls) {
        for (const [i, o] of this.sides.entries()) {
          const H = pos[o.thigh], K = pos[o.knee]; way.copy(K).sub(H); const long = way.length(); p.copy(pos[bone]).add(by).sub(H);
          const t = p.dot(way) / long / long, near = Math.min(1, (t + ENDS) / ENDS, (1 + ENDS - t) / ENDS); if (near <= 0) continue; // little by little, so that nothing jumps
          p.addScaledVector(way, -t); const far = p.length(), deep = (this.thick[i][clamp(Math.floor(t * BINS), 0, BINS - 1)] + r - far) * near;
          if (deep > most) { most = deep; q.copy(p); q.y += UPWARDS; q.setLength(deep); }
        }
        const at = pos[bone], low = (high + r - at.y - by.y) * (1 - soft(at.z, SEAT, SEAT + .1)); if (low > most) { most = low; q.set(0, low, 0); }
      }
      if (most === .002) break;
      by.add(q);
    }
    by.multiplyScalar(share); const rate = by.lengthSq() > push.lengthSq() ? SWIFT : SLOW, change = by.sub(push).multiplyScalar(dt === null ? 1 : 1 - Math.exp(-rate * dt));
    push.add(dt === null ? change : change.clampLength(0, FASTEST * dt));
    if (push.lengthSq() < 1e-6) return false;
    contact.moveEnd({...s.arm, hinge: s.arm.bend}, push); contact.solve(this.rig.root.position);
    return true;
  }

  /** The cloth around a place, looked at from outside. */
  relief(at, x, z) {
    const r = new Relief(at, x, z), far = SIDE * CELL * .75, [a, b, c] = [0, 1, 2].map(() => new Vector3());
    for (const {list, P} of this.meshes) for (let i = 0; i < list.length; i += 3) {
      const o = list[i] * 3;
      if (Math.abs(P[o] - at.x) > far || Math.abs(P[o + 1] - at.y) > far || Math.abs(P[o + 2] - at.z) > far) continue;
      r.draw(r.to(A.fromArray(P, o), a), r.to(A.fromArray(P, list[i + 1] * 3), b), r.to(A.fromArray(P, list[i + 2] * 3), c));
    }
    return r;
  }

  /** Lays a hand on a surface, its knuckles over (x, 0): the wrist, how the hand is turned, how the fingers bend, and how well it lies. */
  lay(s, relief, x, {tilt = 14} = {}) {
    const {palm} = s, points = palm.samples, base = turned(palm.out, palm.normal, relief.x, A.copy(relief.z).negate().clone()), p = new Vector3(), way = new Quaternion(), q = new Quaternion();
    const side = v => p.set(v.dot(relief.x), v.dot(relief.y), v.dot(relief.z)), wrist = new Vector3();
    const down = (pitch, roll) => {
      q.copy(way.setFromAxisAngle(relief.y, rad(pitch))).multiply(way.setFromAxisAngle(relief.x, rad(roll))).multiply(base);
      side(C.copy(palm.row).applyQuaternion(q)); wrist.set(x - p.x, -p.y, 0);
      let up = EMPTY; const gaps = [];
      for (const o of points) { side(C.copy(o).applyQuaternion(q)); const h = relief.height(wrist.x + p.x, wrist.y + p.y); if (h === EMPTY) continue; gaps.push(p.z - h); up = Math.max(up, h - p.z); }
      wrist.z = up - GIVE;
      return gaps.length < points.length * .3 ? 1 : gaps.reduce((sum, g) => sum + Math.min(.03, g + wrist.z), 0) / gaps.length + 1e-5 * (Math.abs(pitch) + Math.abs(roll));
    };
    let pitch = 0, roll = 0, best = down(0, 0);
    for (const step of [8, 4, 2]) for (let again = true, n = 0; again && n < 4; n++) {
      again = false;
      for (const [a, b] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
        if (Math.abs(pitch + a) > tilt || Math.abs(roll + b) > tilt) continue;
        const now = down(pitch + a, roll + b);
        if (now < best - 1e-6) { best = now; pitch += a; roll += b; again = true; break; }
      }
    }
    down(pitch, roll);
    const far = o => { side(C.copy(o).applyQuaternion(q)); return relief.far(p.add(wrist)); };
    const fingers = FINGERS.map(([f]) => palm.bent(f, palm.close(f, far, MOST, LEAST) ?? EASY));
    FINGERS.forEach(([, by], i) => fingers[i].turns[0][1].premultiply(new Quaternion().setFromAxisAngle(palm.normal, rad(by * -s.out)))); // side by side
    // The thumb lies down where it is, beside the index finger.
    const tip = palm.joints.thumb[3].clone().addScaledVector(palm.up, -.012 * palm.size), over = far(tip), goal = tip.addScaledVector(palm.normal, Math.min(.03, over - palm.thick.thumb[2]));
    return {gap: best, p: relief.from(wrist, new Vector3()), q: q.clone(), turns: [...fingers.flatMap(f => f.turns), ...palm.thumb(far, fingers.flatMap(f => f.capsules), goal)]};
  }

  /** A place on the thigh for this hand: {bone, p, q, turns, spot}, in the frame of the thigh; old: the plan it had, of which it keeps the spot. */
  onThigh(s, old = null) {
    const {p: hip, q: turn} = this.shown(s.thigh), {p: knee} = this.shown(s.knee), along = knee.clone().sub(hip), long = along.length(), way = along.clone().divideScalar(long), up = UP.clone().projectOnPlane(way).normalize(), out = new Vector3().crossVectors(up, way).multiplyScalar(s.out), {p: shoulder} = this.shown(s.arm.upper), reach = this.reachOf(s);
    if (out.x * s.out < 0) out.negate();
    let best = null;
    for (const [i, round] of old ? [old.spot[0]].entries() : ROUND.entries()) {
      const z = up.clone().multiplyScalar(Math.cos(round)).addScaledVector(out, Math.sin(round)), side = out.clone().multiplyScalar(Math.cos(round)).addScaledVector(up, -Math.sin(round)), x = way.clone().multiplyScalar(Math.cos(INWARD)).addScaledVector(side, -Math.sin(INWARD)), at = hip.clone().addScaledVector(way, long * .66), relief = this.relief(at, x, z);
      for (const [k, share] of old ? [old.spot[1]].entries() : PLACES.entries()) {
        const u = (share - .66) * long * Math.cos(INWARD), v = (share - .66) * long * Math.sin(INWARD), here = relief.height(u, v); // the fingers point inwards, the thigh does not
        if (here === EMPTY) continue;
        let bulk = 0; for (let a = -.12; a < .02; a += .02) for (const b of [-.03, 0, .03]) { const h = relief.height(u + a, v + b); if (h > EMPTY) bulk = Math.max(bulk, h - here - .5 * Math.abs(a) * .3); }
        const wrist = relief.from(A.set(u - .09, v, here + .03).clone(), new Vector3()), far = wrist.distanceTo(shoulder), cost = Math.max(0, bulk - .022) * 60 + Math.max(0, far - .97 * reach) * 60 + Math.max(0, .5 * reach - far) * 10 + i * .25 + k * .12;
        if (!best || cost < best.cost) best = {cost, relief, u, v, spot: [round, share]};
      }
      if (best?.cost < GOOD) break;
    }
    if (!best) return null;
    const {relief, u, v, spot} = best; relief.at.addScaledVector(relief.y, v); // the hand goes over the middle of it
    const moved = this.relief(relief.at, relief.x, relief.z), laid = this.lay(s, moved, u), back = turn.clone().conjugate();
    return {bone: s.thigh, gap: laid.gap, p: laid.p.sub(hip).applyQuaternion(back), q: back.multiply(laid.q), turns: laid.turns, spot};
  }

  /** On an arm rest {x, line}: line is its top from behind to its front end, [[z, y], ...], in the frame of the person. */
  onRest(s, {x, line}) {
    const [to, high] = line.at(-2), relief = new Relief(new Vector3(x, high, to - .06), new Vector3(-.12 * s.out, 0, 1).normalize(), UP.clone()), [a, b, c, d] = [0, 1, 2, 3].map(() => new Vector3());
    const strip = (z0, y0, z1, y1) => { for (const [p, u, y, z] of [[a, -REST, y0, z0], [b, REST, y0, z0], [c, REST, y1, z1], [d, -REST, y1, z1]]) relief.to(A.set(x + u, y, z), p); relief.draw(a, b, c); relief.draw(a, c, d); };
    for (let i = 1; i < line.length; i++) strip(...line[i - 1], ...line[i]);
    const {p, q, turns} = this.lay(s, relief, .052, {tilt: 8});
    return {bone: -1, p, q, turns};
  }

  /** Around a chain or a pole beside the seat {x, thick, line: [below, above]}, a little lower than the shoulder: the arm inside, the fingers around its front. */
  onChain(s, {x, thick, line: [[z0, y0], [z1, y1]]}) {
    const up = new Vector3(0, y1 - y0, z1 - z0).normalize(), y = this.contact.pos[s.arm.upper].y - LOWER;
    return this.around(s, thick, new Vector3(x, y, z0 + (z1 - z0) * (y - y0) / (y1 - y0)), up, new Vector3(.3 * s.out, 0, 1));
  }
  /** On a steering wheel {at: its middle, tilt: radians that its top leans away, r, thick}: a little above its middle, the fingers from outside around the far side. */
  onWheel(s, {at, tilt, r, thick}) {
    const top = new Vector3(0, Math.cos(tilt), Math.sin(tilt)), far = new Vector3(0, -Math.sin(tilt), Math.cos(tilt)), out = new Vector3(s.out, 0, 0), way = out.clone().multiplyScalar(Math.cos(TEN)).addScaledVector(top, Math.sin(TEN));
    return this.around(s, thick, new Vector3(...at).addScaledVector(way, r), top.multiplyScalar(Math.cos(TEN)).addScaledVector(out, -Math.sin(TEN)), way.negate().addScaledVector(far, .5));
  }
  /** A hand around a bar at a place: up: along the bar, to the side of the thumb; to: where the palm looks. */
  around(s, thick, at, up, to) {
    const {palm} = s, {p, turns} = palm.hold(['bar', thick], {q: new Quaternion().setFromUnitVectors(UP, palm.up)}), look = to.projectOnPlane(up).normalize(), q = turned(palm.out, palm.normal, new Vector3().crossVectors(up, look).multiplyScalar(s.out), look);
    return {bone: -1, p: at.sub(p.applyQuaternion(q)), q, turns};
  }

  reachOf({arm: {upper, fore, hand}}) { const {rest} = this.rig, far = (a, b) => A.fromArray(rest, a * 3).distanceTo(B.fromArray(rest, b * 3)); return far(upper, fore) + far(fore, hand); }

  /** Where the elbow goes for a hand at `wrist`, turned about the line from the shoulder by `swivel`. */
  elbow({arm: {upper, fore, hand}, out}, shoulder, wrist, swivel, to) {
    const {rest} = this.rig, a = A.fromArray(rest, upper * 3).distanceTo(B.fromArray(rest, fore * 3)), b = B.distanceTo(C.fromArray(rest, hand * 3)), axis = A.copy(wrist).sub(shoulder), far = axis.length(), d = clamp(far, Math.abs(a - b) + .02, .985 * (a + b));
    axis.divideScalar(far); if (far > d) wrist.copy(shoulder).addScaledVector(axis, d);
    const cos = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    B.set(.45 * out, -.6, -.6).projectOnPlane(axis).normalize().applyAxisAngle(axis, swivel * out);
    return to.copy(shoulder).addScaledVector(axis, a * cos).addScaledVector(B, a * Math.sqrt(1 - cos * cos));
  }

  /** The turn of the elbow that keeps the arm out of the trunk, the arm rests and the back of the seat. */
  swivel(s, wrist, {rests = [], back = null}, on) {
    const {contact} = this, shoulder = contact.pos[s.arm.upper], elbow = new Vector3(), p = new Vector3(); let best = 0, least = Infinity;
    for (let deg = -50; deg <= 100; deg += 10) {
      this.elbow(s, shoulder, wrist, rad(deg), elbow);
      let cost = Math.abs(deg) * .0004;
      for (const [from, to, list] of [[elbow, wrist, FORE], [shoulder, elbow, UPPER]]) for (const [t, thick] of list) {
        p.lerpVectors(from, to, t); cost += contact.depth(p, thick) * 3;
        for (const {x, line, thick: chain} of rests) if (!chain) { // nothing goes through an arm rest, nor under it
          const z = clamp(p.z, line[0][0], line.at(-1)[0]), k = Math.max(1, line.findIndex(([end]) => z <= end)), [z0, y0] = line[k - 1], [z1, y1] = line[k], above = p.y - (y0 + (y1 - y0) * (z - z0) / (z1 - z0)) + REST;
          cost += Math.max(0, thick + REST - .004 - Math.hypot(p.x - x, Math.max(0, above), p.z - z)) * 6;
        }
        if (back !== null) cost += Math.max(0, back + thick - p.z) * 4;
      }
      if (cost < least) { least = cost; best = rad(deg); }
    }
    return best;
  }

  /**
   * After the body is posed and its bones are solved. sits: 0..1, how much of the pose is sitting still; busy: how much the left and the right hand do something else;
   * place: {rests, back, high, car, wheel} around the seat (car: the hands were recorded at a wheel, whether there is one or not), in the frame of the person, another object whenever it changes; dt as in contact.js. True if arms were moved.
   */
  update(dt, sits, busy, place) {
    const {contact, rig} = this, {pos, quat} = contact, hip = rig.restHips.y; let any = false, planned = false;
    for (const [i, s] of this.sides.entries()) {
      const H = pos[s.thigh], K = pos[s.knee], W = pos[s.hand], t = clamp((W.z - H.z) / Math.max(.05, K.z - H.z), 0, 1), high = (W.y - H.y - t * (K.y - H.y)) / hip;
      const soon = dt ? high + Math.min(0, (high - (s.high ?? high)) / dt) * AHEAD : high; s.high = high; // where a hand that comes down is going to be
      s.wants = sits > .55 && Boolean(busy[i] < .05 ? place.car || high < (s.wants ? HIGH : LOW) : s.wants && high < LEAVES || soon < SUNK);
      s.since = s.wants ? s.since + (dt ?? 0) : 0;
      if (s.since > WAIT && dt && !planned && (!s.plan || s.key !== place && !s.there)) { // some milliseconds: one hand a picture
        this.pose(); planned = true;
        s.palm ??= this.palmOf(s.side);
        const rest = place.rests?.find(r => r.x * s.out > 0), plan = place.wheel ? this.onWheel(s, place.wheel) : rest ? rest.thick ? this.onChain(s, rest) : this.onRest(s, rest) : this.onThigh(s);
        if (plan) { s.plan = plan; s.key = place; s.turn = null; s.lies = null; s.falls = this.figure.skirts?.length ? FALLS : 0; }
      } else if (s.falls && s.there && !planned && dt && (s.wait = (s.wait ?? 0) + dt) > AGAIN) { // a skirt still falls when a hand comes down on it
        s.wait = 0; s.falls--;
        if (s.plan.bone >= 0) { this.pose(); planned = true; s.plan = this.onThigh(s, s.plan) ?? s.plan; }
      }
      if (dt) s.there = clamp(s.there + (s.wants && s.plan && s.key === place ? dt : -dt * 1.5) / TIME, 0, 1);
      if (s.there < 1 && this.thick && place.high !== null && this.dodge(s, dt, place.high, s.push)) any = true;
      if (!s.there) { if (sits < .55) s.plan = null; continue; }
      const {bone} = s.plan, {p, q, turns} = this.lie(s, dt), w = soft(s.there, 0, 1), wrist = p.clone(), facing = q.clone();
      if (bone >= 0) { wrist.applyQuaternion(quat[bone]).add(pos[bone]); facing.premultiply(quat[bone]); }
      s.turn ??= this.swivel(s, wrist.clone(), place);
      wrist.y += ARC * Math.sin(Math.PI * w);
      this.bring(s, wrist, facing, turns, w);
      if (s.there < 1 && this.thick && place.high !== null) { contact.solve(rig.root.position); this.dodge(s, dt, place.high, s.lift, 1 - w * w * w); } // between the two it may go through the thigh
      else s.lift.set(0, 0, 0);
      any = true;
    }
    if (any) { rig.updateTwist(); contact.solve(rig.root.position); }
    return any;
  }

  /** Where the hand is on its thigh or arm rest: it follows a new plan little by little. */
  lie(s, dt) {
    const {plan} = s, k = s.lies?.bone === plan.bone ? dt === null ? 0 : 1 - Math.exp(-FOLLOWS * dt) : 1;
    if (k === 1) s.lies = {bone: plan.bone, p: plan.p.clone(), q: plan.q.clone(), turns: plan.turns.map(([b, t]) => [b, t.clone()])};
    else if (k) { s.lies.p.lerp(plan.p, k); s.lies.q.slerp(plan.q, k); s.lies.turns.forEach(([, t], i) => t.slerp(plan.turns[i][1], k)); }
    return s.lies;
  }

  palmOf(side) {
    const palm = new Palm(this.rig, this.figure.vertices, side), all = [...palm.skin, ...palm.heel].filter(p => p.dot(palm.normal) > .006), step = Math.max(1, Math.floor(all.length / SAMPLES));
    palm.samples = all.filter((_, i) => i % step === 0);
    return palm;
  }

  /** Turns arm, hand and fingers so that the wrist is there, `much` of the way from where they are. */
  bring(s, wrist, facing, turns, much) {
    const {contact: {pos, quat}, rig: {bones, rest}} = this, {shoulder: root, upper, fore, hand, bend} = s.arm, S = pos[upper], E = this.elbow(s, S, wrist, s.turn, new Vector3()), hinge = new Vector3().crossVectors(A.copy(S).sub(E), B.copy(wrist).sub(E)).normalize();
    const own = (a, b) => new Vector3().fromArray(rest, b * 3).sub(A.fromArray(rest, a * 3)).normalize(), up = turned(own(upper, fore), bend, E.clone().sub(S).normalize(), hinge), low = turned(own(fore, hand), bend, wrist.clone().sub(E).normalize(), hinge);
    bones[upper].quaternion.slerp(A4.copy(quat[root]).conjugate().multiply(up), much).normalize();
    bones[fore].quaternion.slerp(A4.copy(up).conjugate().multiply(low), much).normalize();
    bones[hand].quaternion.slerp(A4.copy(low).conjugate().multiply(facing), much).normalize();
    for (const [bone, turn] of turns) bones[bone].quaternion.slerp(turn, much).normalize();
  }
}
const A4 = new Quaternion();

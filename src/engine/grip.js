// How one person's hand holds a thing: where the thing lies in the palm, and how far each finger
// bends until it touches. Everything is measured on this person's own hand, once for every thing.
import {MathUtils, Quaternion, Vector3} from 'three/webgpu';

const FINGERS = ['index', 'middle', 'ring', 'pinky'], DIGITS = ['thumb', ...FINGERS];
const MOST = [92, 104, 78]; // how far the joints of a finger bend, in degrees
const GIVE = .0015; // flesh yields
const {clamp, degToRad: rad} = MathUtils;

const A = new Vector3(), B = new Vector3(), Q = new Quaternion();
const mean = list => list.reduce((sum, v) => sum.add(v), new Vector3()).divideScalar(list.length);

/** How far a point is from a stretch of a line. */
function toBone(p, a, b) {
  B.subVectors(b, a);
  const t = clamp(A.subVectors(p, a).dot(B) / B.lengthSq(), 0, 1);
  return [A.addScaledVector(B, -t).length(), t];
}

/** How far the covers of an open book rise beside its spine, at `u` = 0..1 from there to their edge. */
export const rise = u => .034 * u ** 1.4;

/** Distances to simple bodies around the origin: a bar along y, a ball, a slab [half width, half length, half thickness], an open book. */
const BODY = {
  bar: r => p => Math.hypot(p.x, p.z) - r,
  ball: r => p => p.length() - r,
  slab: half => p => {
    const [x, y, z] = half.map((h, i) => Math.abs(p.getComponent(i)) - h + .002);
    return Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(Math.max(x, y, z), 0) - .002;
  },
  open: half => p => { p.z -= rise(Math.min(1, Math.abs(p.x) / half[0])); return BODY.slab(half)(p); }
};

export class Palm {
  /** V: the person's vertices in the rest pose. All places are given from the wrist. */
  constructor(rig, V, side) {
    const joint = name => new Vector3().fromArray(rig.rest, rig.at[`${side}_hand${name}`] * 3), wrist = joint('');
    this.side = side;
    this.wrist = rig.at[`${side}_hand`];
    this.joints = Object.fromEntries(DIGITS.map(f => [f, [1, 2, 3, 4].map(k => joint(`_${f}_${k}`).sub(wrist))]));
    this.bones = Object.fromEntries(DIGITS.map(f => [f, [1, 2, 3].map(k => rig.at[`${side}_hand_${f}_${k}`])]));
    this.row = mean(FINGERS.map(f => this.joints[f][0]));
    this.out = this.row.clone().normalize(); // where stretched fingers point
    this.up = this.joints.index[0].clone().sub(this.joints.pinky[0]).projectOnPlane(this.out).normalize(); // towards the thumb's side
    this.normal = side === 'right' ? this.up.clone().cross(this.out) : this.out.clone().cross(this.up); // out of the palm
    this.size = this.row.length() / .1;
    this.measure(V, wrist);
  }

  /** Thickness of every part of the fingers, and the skin of the palm. */
  measure(V, wrist) {
    const found = Object.fromEntries(DIGITS.map(f => [f, [[], [], []]])), p = new Vector3(), palm = [], heel = [];
    for (let i = 0; i < V.length; i += 3) {
      p.set(V[i] - wrist.x, V[i + 1] - wrist.y, V[i + 2] - wrist.z);
      if (Math.abs(p.x) > .25 || Math.abs(p.y) > .25 || Math.abs(p.z) > .25) continue;
      let near = .03, who = null;
      for (const f of DIGITS) for (let k = 0; k < 3; k++) {
        const [far, t] = toBone(p, this.joints[f][k], this.joints[f][k + 1]);
        if (far < near) { near = far; who = t > .1 && t < .9 ? found[f][k] : null; }
      }
      who?.push(near);
      const out = p.dot(this.out), at = p.dot(this.up) - this.row.dot(this.up);
      if (out > .01 && out < this.row.length() + .006 && Math.abs(at) < .036 * this.size && p.dot(this.normal) > 0) (out > .055 * this.size ? palm : heel).push(p.clone());
    }
    this.thick = Object.fromEntries(DIGITS.map(f => [f, found[f].map(list => list.sort((a, b) => a - b)[list.length >> 1] ?? .008)]));
    Object.assign(this, {skin: palm, heel});
  }

  /**
   * Holds a body (see BODY) that lies `along` the hand's frame: a point `out` from the knuckles and `up` from their
   * middle, turned by `q`; it is lowered onto the palm, `lift` above it. goal(p, q): where the thumb goes, or null.
   * Returns {p, q, turns: [[bone, quaternion]]}.
   */
  hold([kind, size], {out = 0, up = 0, q, lift = 0, goal = null, most = MOST, least = -12}) {
    const {normal} = this, body = BODY[kind](size), skin = kind === 'slab' ? [...this.skin, ...this.heel] : this.skin, // flat things reach further down
       back = q.clone().conjugate();
    const p = this.row.clone().addScaledVector(normal, -this.row.dot(normal)).addScaledVector(this.out, out).addScaledVector(this.up, up);
    const far = point => body(A.copy(point).sub(p).applyQuaternion(back));
    let low = -.03, high = .16;
    const base = p.clone();
    for (let i = 0; i < 14; i++) {
      const at = (low + high) / 2;
      p.copy(base).addScaledVector(normal, at);
      if (skin.every(s => far(s) > -GIVE)) high = at; else low = at;
    }
    p.copy(base).addScaledVector(normal, high + lift);
    const angles = FINGERS.map(f => this.close(f, far, most, least));
    for (const i of [1, 2, 3, 2, 1, 0]) angles[i] ??= angles[i - 1] ?? angles[i + 1] ?? null; // what finds nothing to hold does as its neighbour
    const fingers = FINGERS.map((f, i) => this.bent(f, angles[i] ?? most.map(a => a * .8)));
    const thumb = this.thumb(far, fingers.flatMap(f => f.capsules), goal ? goal(p, q, this) : this.around(p, q, size));
    return {p, q: q.clone(), turns: [...fingers.flatMap(f => f.turns), ...thumb]};
  }

  /** Thumb and index finger tip to tip: {p: the place between them, turns}. */
  pinch() {
    const fingers = FINGERS.map((f, i) => this.bent(f, [34 + 6 * i, 40 + 5 * i, 18 + 4 * i])), tip = fingers[0].capsules[2][1], p = tip.clone().addScaledVector(this.out, -this.thick.index[2]);
    return {p, turns: [...fingers.flatMap(f => f.turns), ...this.thumb(() => 1, fingers.flatMap(f => f.capsules), p.clone().addScaledVector(this.out, -this.thick.thumb[2]))]};
  }

  /** The index finger stretched out to tap something, the others in the palm: {p: its tip, turns}. */
  point() {
    const fingers = FINGERS.map((f, i) => this.bent(f, i ? [58 + 4 * i, 74, 40] : [16, 26, 14])), [last, tip, thick] = fingers[0].capsules[2];
    const side = this.axis('index').cross(A.subVectors(tip, last)).normalize(); // where the pad of the finger is
    const thumb = this.thumb(() => 1, fingers.flatMap(f => f.capsules), fingers[1].capsules[1][1].clone().addScaledVector(this.up, .012).addScaledVector(this.normal, .012));
    return {p: tip.clone().addScaledVector(side, thick * .8), turns: [...fingers.flatMap(f => f.turns), ...thumb]};
  }

  /** Bends one finger joint by joint, each until the stretched rest of the finger touches. Null if it never does. */
  close(f, far, most, least) {
    const J = this.joints[f], axis = this.axis(f), place = J[0].clone(), bone = new Vector3(), tip = new Vector3(), at = new Vector3(), angles = [];
    let bent = 0;
    for (let k = 0; k < 3; k++) {
      const touch = angle => {
        let least = 1;
        tip.copy(place);
        for (let n = k; n < 3; n++) {
          bone.copy(J[n + 1]).sub(J[n]).applyAxisAngle(axis, rad(bent + angle));
          for (let s = n ? .25 : .5; s < 1.01; s += .25) least = Math.min(least, far(at.copy(tip).addScaledVector(bone, s)) - this.thick[f][n]);
          tip.add(bone);
        }
        return least + GIVE;
      };
      let angle = k ? 0 : least;
      while (angle < most[k] && touch(angle + 3) > 0) angle += 3;
      if (k === 0 && angle >= most[0]) return null;
      for (let step = 1.5; step > .1; step /= 2) if (angle + step <= most[k] && touch(angle + step) > 0) angle += step;
      bent += angle;
      angles.push(angle);
      place.add(bone.copy(J[k + 1]).sub(J[k]).applyAxisAngle(axis, rad(bent)));
    }
    return angles;
  }

  axis(f) { return this.joints[f][1].clone().sub(this.joints[f][0]).cross(this.normal).normalize(); }

  /** A finger bent by three angles: how its bones turn, and the room it takes up. */
  bent(f, angles) {
    const J = this.joints[f], axis = this.axis(f), capsules = [];
    let sum = 0, from = J[0];
    const turns = angles.map((angle, k) => {
      sum += angle;
      const to = J[k + 1].clone().sub(J[k]).applyAxisAngle(axis, rad(sum)).add(from);
      capsules.push([from, to, this.thick[f][k]]);
      from = to;
      return [this.bones[f][k], new Quaternion().setFromAxisAngle(axis, rad(angle))];
    });
    return {turns, capsules};
  }

  /** Where the thumb touches a round thing: over it, beside the index finger. */
  around(p, q, r) {
    const y = new Vector3(0, 1, 0).applyQuaternion(q), t = this.thick.thumb[2], over = clamp(.05 * this.size / (r + t), .9, 2.5);
    const from = this.out.clone().negate().projectOnPlane(y).normalize(), to = this.normal.clone().projectOnPlane(y).projectOnPlane(from).normalize();
    const beside = A.copy(this.joints.index[0]).sub(p).dot(y);
    return p.clone().addScaledVector(y, beside).addScaledVector(from, (r + t) * Math.cos(over)).addScaledVector(to, (r + t) * Math.sin(over));
  }

  /** Bends the thumb so that its tip gets to `goal` without going through the thing or the fingers. */
  thumb(far, capsules, goal) {
    const J = this.joints.thumb, thick = this.thick.thumb, [a, b, c] = [1, 2, 3].map(k => J[k].clone().sub(J[k - 1]));
    const s = this.side === 'right' ? 1 : -1, bend = this.out.clone().multiplyScalar(-.57 * s).addScaledVector(this.normal, .82 * s).normalize();
    const across = a.clone().normalize().cross(bend).normalize(), roll = a.clone().normalize(), first = new Quaternion(), place = [J[0], new Vector3(), new Vector3(), new Vector3()];
    const LIMITS = [[-15, 45], [-40, 40], [-25, 25], [-5, 55], [-10, 80]], EASY = [12, 0, 0, 18, 22], point = new Vector3();
    const turnOf = x => first.setFromAxisAngle(bend, rad(x[0])).multiply(Q.setFromAxisAngle(across, rad(x[1]))).multiply(Q.setFromAxisAngle(roll, rad(x[2])));
    const cost = x => {
      turnOf(x);
      place[1].copy(a).applyQuaternion(first).add(place[0]);
      place[2].copy(b).applyAxisAngle(bend, rad(x[3])).applyQuaternion(first).add(place[1]);
      place[3].copy(c).applyAxisAngle(bend, rad(x[3] + x[4])).applyQuaternion(first).add(place[2]);
      let sum = place[3].distanceToSquared(goal);
      for (let k = 0; k < 3; k++) for (let t = k ? .25 : .5; t < 1.01; t += .25) {
        point.lerpVectors(place[k], place[k + 1], t);
        const deep = thick[k] - GIVE - far(point);
        if (deep > 0) sum += 40 * deep * deep;
        if (k) for (const [from, to, r] of capsules) {
          const over = r + thick[k] - 2 * GIVE - toBone(point, from, to)[0];
          if (over > 0) sum += 12 * over * over;
        }
      }
      for (let i = 0; i < 5; i++) sum += 1.5e-8 * (x[i] - EASY[i]) ** 2;
      return sum;
    };
    const x = [...EASY];
    let best = cost(x);
    for (let step = 16; step > .4; step *= .6) for (let round = 0; round < 3; round++) for (let i = 0; i < 5; i++) for (const way of [step, -step]) {
      const was = x[i];
      x[i] = clamp(was + way, ...LIMITS[i]);
      const now = cost(x);
      if (now < best) best = now; else x[i] = was;
    }
    turnOf(x);
    return [[this.bones.thumb[0], first.clone()], [this.bones.thumb[1], new Quaternion().setFromAxisAngle(bend, rad(x[3]))], [this.bones.thumb[2], new Quaternion().setFromAxisAngle(bend, rad(x[4]))]];
  }
}

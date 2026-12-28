// Fits a movement to one person's shape: keeps the lowest point of the body at the height
// the clip asks for, a seat or knees that rest on the ground there, the feet near the ground and hands that carry weight
// at theirs, and swings arms out of a torso,
// thigh or face that is wider than the clip expects.
import {MathUtils, Quaternion, Vector3} from 'three/webgpu';

const SLICE = .02, RAYS = 24, GIVE = .01, FADE = .04, MOST = .16, LAID = .03; // GIVE: how far flesh and cloth yield; LAID: how thick a skirt lies on a raised thigh
const CORE = [['hips'], ['spine_1'], ['spine_2'], ['spine_3'], ['head', 'neck'], ['left_leg'], ['right_leg']];
// Points along the arm that must stay outside: joint, next joint, how far towards it, thickness (null = measured).
const ARM = [['elbow', 'hand', 0, null], ['elbow', 'hand', .35, null], ['elbow', 'hand', .7, null], ['hand', 'hand_middle_1', 0, .026],
  ['hand', 'hand_middle_1', .8, .02], ['hand_middle_2', 'hand_middle_3', .5, .01], ['hand_index_3', 'hand_index_4', .8, .009],
  ['hand_pinky_3', 'hand_pinky_4', .8, .009], ['hand_thumb_3', 'hand_thumb_4', .8, .01]];
const PALM = 4;
const BACK = [['spine_1', 1 / 3], ['spine_2', 1 / 3], ['spine_3', 1 / 3], ['neck', -1]]; // how it bends; the head stays level

const A = new Vector3(), B = new Vector3(), D = new Vector3(), Q = new Quaternion(), T = new Quaternion(), SWING = new Quaternion();

function mainBones(index, weight) {
  const out = new Uint8Array(index.length / 4);
  for (let i = 0; i < out.length; i++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (weight[i * 4 + k] > weight[i * 4 + best]) best = k;
    out[i] = index[i * 4 + best];
  }
  return out;
}

export class Contact {
  /**
   * V: this person's vertices; clothes: [{position, skinIndex, skinWeight}] worn over them;
   * sole: where the ground is, 0 for bare feet and below that for shoes.
   */
  constructor(rig, {a, triangles, meta}, V, clothes = [], sole = 0) {
    this.rig = rig;
    this.sole = sole;
    this.quat = rig.bones.map(() => new Quaternion());
    this.pos = rig.bones.map(() => new Vector3());
    const names = meta.bones;
    this.at = Object.fromEntries(names.map((name, i) => [name, i]));
    // Joint each bone belongs to: twist helpers count as the limb they sit in.
    this.owner = names.map((_, i) => { while (i >= rig.joints) i = rig.parents[i]; return i; });
    const skin = new Uint8Array(V.length / 3), {start, count} = meta.groups[0];
    for (let i = start; i < start + count; i++) skin[triangles[i]] = 1;
    const body = {position: V, skinIndex: a.skinIndex, skinWeight: a.skinWeight, main: mainBones(a.skinIndex, a.skinWeight), use: skin};
    const worn = clothes.map(c => ({...c, main: mainBones(c.skinIndex, c.skinWeight)}));
    this.findFloorPoints([body, ...worn]);
    this.findBack([body, ...worn]);
    this.measureCore([body, ...worn]);
    this.measureArms(V, body.main, skin);
    this.legs = ['left', 'right'].map(side => {
      const [upper, fore, hand] = ['leg', 'knee', 'foot'].map(name => this.at[`${side}_${name}`]);
      return {shoulder: this.at.hips, upper, fore, hand, turn: {upper: new Quaternion(), fore: new Quaternion()}, elbow: new Vector3(), wrist: new Vector3(), push: new Vector3(), hinge: new Vector3(-1, 0, 0)};
    });
  }

  /** The outermost vertices of every bone in 26 directions, those of shoes apart: one of them is always lowest. */
  findFloorPoints(shapes) {
    const dirs = [];
    for (let i = 0; i < 27; i++) if (i !== 13) dirs.push([i % 3 - 1, (i / 3 | 0) % 3 - 1, (i / 9 | 0) - 1]);
    const n = this.rig.bones.length, best = new Float32Array(n * 52).fill(-1e9), who = new Array(n * 52).fill(null);
    const feet = new Set(['left_foot', 'right_foot', 'left_toe_base', 'right_toe_base'].map(name => this.at[name]));
    for (const shape of shapes) for (let v = 0; v < shape.main.length; v++) {
      const {position: P, main, use} = shape;
      // Of the clothes only shoes touch the ground: a hem would fold up instead of lifting the person.
      if (use ? !use[v] : !feet.has(this.owner[main[v]])) continue;
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      for (let d = 0, o = (main[v] + (use ? 0 : n)) * 26; d < 26; d++, o++) {
        const reach = x * dirs[d][0] + y * dirs[d][1] + z * dirs[d][2];
        if (reach > best[o]) { best[o] = reach; who[o] = {shape, v}; }
      }
    }
    this.floorOwners = who.flatMap((w, o) => w ? [this.owner[(o / 26 | 0) % n]] : []);
    const legs = ['left', 'right'].map(side => ['foot', 'toe_base'].map(name => this.at[`${side}_${name}`]));
    const hands = ['left', 'right'].map(side => Object.keys(this.at).filter(name => name.startsWith(`${side}_hand`)).map(name => this.at[name]));
    // 0: none of these, 1 and 2: left and right foot, 3 and 4: their shoes, 5 and 6: the hands
    this.floorParts = who.flatMap((w, o) => {
      if (!w) return [];
      const owner = this.owner[(o / 26 | 0) % n], foot = legs.findIndex(leg => leg.includes(owner)), hand = hands.findIndex(bones => bones.includes(owner));
      return foot >= 0 ? foot + (o < n * 26 ? 1 : 3) : hand >= 0 ? hand + 5 : 0;
    });
    [this.floorBones, this.floorArms] = this.hold(who.filter(Boolean));
  }

  /** The rearmost vertices of the trunk and of what is worn on it, one for every field of 2 by 3 cm: they lean on the back of a chair. */
  findBack(shapes) {
    const trunk = new Set(CORE.slice(0, 4).flat().map(name => this.at[name])), rear = new Map();
    for (const shape of shapes) for (let v = 0; v < shape.main.length; v++) {
      if (!trunk.has(this.owner[shape.main[v]]) || shape.use && !shape.use[v]) continue;
      const P = shape.position, key = Math.round(P[v * 3] / .03) * 1000 + Math.round(P[v * 3 + 1] / .02), known = rear.get(key);
      if (!known || P[v * 3 + 2] < known.shape.position[known.v * 3 + 2]) rear.set(key, {shape, v});
    }
    this.behind = this.hold([...rear.values()]);
  }

  /** Vertices as seen from their bones: [bones, share and offset from each]. */
  hold(vertices) {
    const {rest} = this.rig, bones = [], arms = [];
    for (const {shape: {position: P, skinIndex, skinWeight}, v} of vertices) {
      for (let k = 0; k < 4; k++) {
        const w = skinWeight[v * 4 + k] / 65535, b = skinIndex[v * 4 + k];
        bones.push(b);
        arms.push(w, w * (P[v * 3] - rest[b * 3]), w * (P[v * 3 + 1] - rest[b * 3 + 1]), w * (P[v * 3 + 2] - rest[b * 3 + 2]));
      }
    }
    return [new Uint8Array(bones), new Float32Array(arms)];
  }

  /** Cross-sections of trunk, thighs and head: RAYS radii around the middle, every SLICE metres. */
  measureCore(shapes) {
    const {rest} = this.rig, part = new Int8Array(this.rig.bones.length).fill(-1);
    CORE.forEach((bones, i) => bones.forEach(name => this.owner.forEach((o, b) => { if (o === this.at[name]) part[b] = i; })));
    this.core = CORE.map(([name]) => ({bone: this.at[name], low: 1e9, high: -1e9}));
    for (const {position: P, main, use} of shapes) for (let v = 0; v < main.length; v++) {
      const c = this.core[part[main[v]]];
      if (!c || use && !use[v]) continue;
      c.low = Math.min(c.low, P[v * 3 + 1]);
      c.high = Math.max(c.high, P[v * 3 + 1]);
    }
    for (const c of this.core) {
      c.count = Math.max(2, Math.ceil((c.high - c.low) / SLICE) + 1);
      c.radius = new Float32Array(c.count * RAYS);
      const b = c.bone, knee = {[this.at.left_leg]: this.at.left_knee, [this.at.right_leg]: this.at.right_knee}, next = knee[b];
      c.thighs = Object.entries(b === this.at.hips ? knee : next === undefined ? {} : {[b]: next});
      // The middle runs down the thigh bone, and straight up through trunk and head.
      c.middle = y => {
        if (next === undefined) return [0, rest[b * 3 + 2]];
        const t = (y - rest[b * 3 + 1]) / (rest[next * 3 + 1] - rest[b * 3 + 1]);
        return [0, 2].map(k => rest[b * 3 + k] + t * (rest[next * 3 + k] - rest[b * 3 + k]));
      };
    }
    const widen = ({position: P, main, use}) => {
      for (let v = 0; v < main.length; v++) {
        const c = this.core[part[main[v]]];
        if (!c || use && !use[v]) continue;
        const y = P[v * 3 + 1], [mx, mz] = c.middle(y), x = P[v * 3] - mx, z = P[v * 3 + 2] - mz;
        const row = Math.round((y - c.low) / SLICE), ray = Math.round((Math.atan2(x, z) / Math.PI + 1) * RAYS / 2) % RAYS;
        c.radius[row * RAYS + ray] = Math.max(c.radius[row * RAYS + ray], Math.hypot(x, z));
      }
    };
    const close = () => { // the gaps between vertices
      for (const c of this.core) for (let pass = 0; pass < 3; pass++) {
        const from = c.radius.slice();
        for (let r = 0; r < c.count; r++) for (let k = 0; k < RAYS; k++) {
          if (from[r * RAYS + k]) continue;
          const near = [r * RAYS + (k + 1) % RAYS, r * RAYS + (k + RAYS - 1) % RAYS, (r - 1) * RAYS + k, (r + 1) * RAYS + k].map(i => from[i] || 0).filter(Boolean);
          if (near.length) c.radius[r * RAYS + k] = near.reduce((s, x) => s + x) / near.length;
        }
      }
    };
    const [body, ...clothes] = shapes;
    widen(body);
    close();
    for (const c of this.core) c.bare = c.radius.slice();
    clothes.forEach(widen);
    close();
    // A wide skirt stands off the legs of who stands, but lies on the thighs of who sits.
    for (const c of this.core) c.laid = c.radius.map((wide, i) => Math.min(wide, c.bare[i] + LAID));
  }

  measureArms(V, main, skin) {
    const {rest} = this.rig;
    this.arms = ['left', 'right'].map(side => {
      const j = name => this.at[`${side}_${name}`];
      const points = ARM.map(([from, to, t, thick]) => {
        const f = j(from), g = j(to), offset = new Vector3().fromArray(rest, g * 3).sub(A.fromArray(rest, f * 3));
        if (thick === null) {
          const along = offset.clone().normalize(), length = offset.length();
          let sum = 0, n = 0;
          for (let v = 0; v < main.length; v++) {
            if (!skin[v] || this.owner[main[v]] !== f) continue;
            B.fromArray(V, v * 3).sub(A);
            const at = B.dot(along);
            if (Math.abs(at / length - Math.max(.08, t)) > .08) continue;
            sum += B.addScaledVector(along, -at).length();
            n++;
          }
          thick = n ? sum / n : .035;
        }
        return {bone: f, offset: offset.multiplyScalar(t), thick, limb: from === 'elbow' ? 'fore' : 'hand', from: new Vector3(), p: new Vector3()};
      });
      const [upper, fore, hand] = ['arm', 'elbow', 'hand'].map(name => new Vector3().fromArray(rest, j(name) * 3));
      return {shoulder: j('shoulder'), upper: j('arm'), fore: j('elbow'), hand: j('hand'), points,
        bend: upper.sub(fore).cross(hand.sub(fore)).normalize(),
        turn: {upper: new Quaternion(), fore: new Quaternion(), hand: new Quaternion()},
        elbow: new Vector3(), wrist: new Vector3(), push: new Vector3(),
        eased: [0, 1, 2].map(() => new Quaternion())};
    });
  }

  /**
   * Call after posing the rig. `low`: how high the lowest point should be, in hip heights;
   * feet, hands: the same for the left and the right one, of which only hands near the ground carry weight;
   * dt: seconds since the last call, 0 for a pose that has nothing to do with it, null for the same pose once more;
   * seat: the height of the lowest point that is no hand and no foot, if it comes near the ground.
   */
  fit(low, feet, hands, dt = 0, seat = 1) {
    const {rig} = this;
    this.solve(rig.root.position);
    if (this.clearArms(dt)) {
      rig.updateTwist();
      this.solve(rig.root.position);
    }
    const {sole} = this, scale = rig.restHips.y, heights = this.heights(), near = high => 1 - MathUtils.smoothstep(high * scale, .03, .08);
    const under = [1, 2].map(i => Math.min(heights[i] + sole, heights[i + 2])); // the feet as they stand in their shoes
    const carry = Array.from(hands, near), free = carry.map((much, i) => heights[i + 5] + much); // a hand that carries comes to the ground by itself
    // Who sits, kneels or lies does so with seat, knees or back, however thick the soles; the legs make room for that.
    const up = MathUtils.lerp(low * scale + sole - Math.min(heights[0], ...under, ...free), seat * scale + sole - heights[0], near(seat));
    rig.root.position.y += up;
    this.solve(rig.root.position);
    let moved = false;
    this.legs.forEach((leg, i) => {
      const gap = feet[i] * scale + sole - under[i] - up, by = Math.max(0, Math.abs(gap) - .002) * near(feet[i]);
      if (!by) return;
      const move = Math.sign(gap) * Math.min(by, .12), kneels = near(seat) * (1 - MathUtils.smoothstep(this.pos[leg.fore].y - sole, .09, .16));
      if (kneels) this.liftShin(leg, kneels * move);
      if (kneels < 1) this.moveEnd(leg, B.set(0, (1 - kneels) * move, 0));
      moved = true;
    });
    for (const [i, arm] of this.arms.entries()) { // hands that only lie there do not sink in
      const sunk = sole - heights[i + 5] - up;
      if (carry[i] || sunk < .002) continue;
      this.moveEnd({...arm, hinge: arm.bend}, B.set(0, sunk, 0));
      moved = true;
    }
    if (carry.some(much => much)) {
      this.bear(carry, carry.map((much, i) => much * (hands[i] * scale + sole - heights[i + 5] - up)));
      moved = true;
    }
    if (!moved) return;
    rig.updateTwist();
    this.solve(rig.root.position);
  }

  /** Raises the foot behind a knee that rests on the ground: the shin turns about the knee. */
  liftShin({upper, fore, hand}, by) {
    const {pos, quat, rig: {bones}} = this;
    A.copy(pos[hand]).sub(pos[fore]);
    const long = Math.max(.1, Math.hypot(A.x, A.z));
    A.cross(B.set(0, 1, 0)).normalize().applyQuaternion(Q.copy(quat[upper]).conjugate());
    bones[fore].quaternion.premultiply(T.setFromAxisAngle(A, Math.atan(by / long)));
    this.solve(this.rig.root.position);
  }

  /** Moves the hands up by `gaps`: the arms reach, and for what those that `carry` weight lack, the back bends. */
  bear(carry, gaps) {
    const {arms, pos, quat, at, rig: {bones, parents, root}} = this, spine = pos[at.spine_1];
    const goals = arms.map(({hand}, i) => pos[hand].clone().setY(pos[hand].y + gaps[i])), facing = arms.map(({hand}) => quat[hand].clone());
    for (let pass = 0; pass < 4; pass++) { // shoulders that sink also move forward or back
      const turn = Math.max(...arms.map(({upper, fore, hand}, i) => {
        const long = .985 * (pos[upper].distanceTo(pos[fore]) + pos[fore].distanceTo(pos[hand])), {x, y, z} = A.copy(pos[upper]).sub(goals[i]);
        return carry[i] * (y - Math.sqrt(Math.max(0, long * long - x * x - z * z))) / Math.hypot(pos[upper].x - spine.x, pos[upper].z - spine.z);
      }));
      if (turn < .002) break;
      A.copy(pos[arms[0].upper]).add(pos[arms[1].upper]).multiplyScalar(.5).sub(spine).cross(B.set(0, -1, 0)).normalize();
      for (const [name, share] of BACK) {
        const bone = at[name];
        T.setFromAxisAngle(B.copy(A).applyQuaternion(Q.copy(quat[parents[bone]]).conjugate()), share * Math.min(turn, .4));
        bones[bone].quaternion.premultiply(T);
      }
      this.solve(root.position);
    }
    arms.forEach((arm, i) => {
      if (!carry[i]) return;
      quat[arm.hand].copy(facing[i]);
      this.moveEnd({...arm, hinge: arm.bend}, goals[i].sub(pos[arm.hand]));
    });
  }

  /** World rotation and place of every bone, with the hips at `root`. */
  solve(root) {
    const {bones, parents} = this.rig;
    bones.forEach((bone, i) => {
      const p = parents[i];
      if (p < 0) { this.quat[i].copy(bone.quaternion); this.pos[i].copy(root); return; }
      this.quat[i].multiplyQuaternions(this.quat[p], bone.quaternion);
      this.pos[i].copy(bone.position).applyQuaternion(this.quat[p]).add(this.pos[p]);
    });
    // How far clothes stand off the thighs and the hips: 1 where the thighs are upright, 0 where they are raised.
    const upright = ([leg, knee]) => MathUtils.smoothstep(A.copy(this.pos[leg]).sub(this.pos[knee]).normalize().y, .3, .85);
    for (const c of this.core) c.hang = c.thighs.length ? c.thighs.reduce((sum, thigh) => sum + upright(thigh), 0) / c.thighs.length : 1;
  }

  /** Height of the body's lowest point. */
  lowest() { return Math.min(...this.heights()); }

  /** Heights of the lowest points of: the body without hands and feet, left foot, right foot, left shoe, right shoe, left hand, right hand. */
  heights() {
    const {floorBones: bones, floorArms: m, floorParts: parts, quat, pos} = this, low = new Array(7).fill(Infinity);
    for (let i = 0; i < bones.length; i += 4) {
      let y = 0;
      for (let k = i; k < i + 4; k++) {
        const w = m[k * 4];
        if (!w) continue;
        const q = quat[bones[k]];
        y += w * pos[bones[k]].y + 2 * (q.x * q.y + q.w * q.z) * m[k * 4 + 1]
          + (1 - 2 * (q.x * q.x + q.z * q.z)) * m[k * 4 + 2] + 2 * (q.y * q.z - q.w * q.x) * m[k * 4 + 3];
      }
      const part = parts[i >> 2];
      if (y < low[part]) low[part] = y;
    }
    return low;
  }

  /** Where the outermost points of some joints are in the pose last solved: [x, y, z, ...]. */
  outline(joints) {
    const wanted = new Set(joints.map(name => this.at[name]));
    return this.follow([this.floorBones, this.floorArms], i => wanted.has(this.floorOwners[i]));
  }

  /** The same for the rear of the trunk with what is worn on it. */
  rear() { return this.follow(this.behind); }

  follow([bones, m], wanted) {
    const {quat, pos} = this, out = [];
    for (let i = 0; i < bones.length / 4; i++) {
      if (wanted && !wanted(i)) continue;
      B.set(0, 0, 0);
      for (let k = i * 4; k < i * 4 + 4; k++) {
        const w = m[k * 4];
        if (w) B.addScaledVector(pos[bones[k]], w).add(A.set(m[k * 4 + 1], m[k * 4 + 2], m[k * 4 + 3]).applyQuaternion(quat[bones[k]]));
      }
      out.push(B.x, B.y, B.z);
    }
    return out;
  }

  /** Runs `look`, which may pose the body, without a trace in how the arms ease from pose to pose. */
  unchanged(look) {
    const kept = this.arms.map(arm => arm.eased.map(q => q.clone()));
    try {
      return look();
    } finally {
      this.arms.forEach((arm, i) => arm.eased.forEach((q, j) => q.copy(kept[i][j])));
    }
  }

  /** Bends one arm so that its hand moves by `by` and keeps facing the way it does. Needs solve() before and after. */
  moveEnd(arm, by) {
    const {quat, pos} = this, {upper, fore, hand, turn} = arm, {bones} = this.rig;
    if (by.lengthSq() < 1e-8) return;
    turn.upper.identity();
    turn.fore.identity();
    arm.elbow.copy(pos[fore]);
    arm.wrist.copy(pos[hand]);
    arm.push.copy(by);
    this.reach(arm);
    turn.upper.multiply(quat[upper]);
    turn.fore.multiply(quat[fore]);
    bones[upper].quaternion.copy(quat[arm.shoulder]).conjugate().multiply(turn.upper).normalize();
    bones[fore].quaternion.copy(turn.upper).conjugate().multiply(turn.fore).normalize();
    bones[hand].quaternion.copy(turn.fore).conjugate().multiply(quat[hand]).normalize();
  }

  /** The way out for the ball last asked about with depth(). */
  get way() { return D; }

  /** How deep a ball lies inside the body; the way out is left in D. */
  depth(p, thick) {
    const {rest} = this.rig;
    let deepest = 0, sum = 0;
    D.set(0, 0, 0);
    for (const c of this.core) {
      const b = c.bone;
      A.copy(p).sub(this.pos[b]).applyQuaternion(Q.copy(this.quat[b]).conjugate());
      const y = A.y + rest[b * 3 + 1], row = (y - c.low) / SLICE;
      if (row < -FADE / SLICE || row > c.count - 1 + FADE / SLICE) continue;
      const [mx, mz] = c.middle(y), x = A.x + rest[b * 3] - mx, z = A.z + rest[b * 3 + 2] - mz, far = Math.hypot(x, z);
      if (far < .01) continue;
      const r = Math.max(0, Math.min(c.count - 1.001, row)), r0 = Math.floor(r), u = r - r0;
      const k = (Math.atan2(x, z) / Math.PI + 1) * RAYS / 2, k0 = Math.floor(k) % RAYS, k1 = (k0 + 1) % RAYS, w = k - Math.floor(k);
      const at = (radius, i) => radius[i * RAYS + k0] * (1 - w) + radius[i * RAYS + k1] * w, across = radius => at(radius, r0) * (1 - u) + at(radius, r0 + 1) * u;
      const wide = MathUtils.lerp(across(c.laid), across(c.radius), c.hang), ends = 1 - Math.max(0, Math.abs(row - r) * SLICE / FADE);
      const deep = Math.min(MOST, (wide + thick - GIVE - far) * Math.max(0, ends));
      if (deep <= 0) continue;
      deepest = Math.max(deepest, deep);
      sum += deep;
      D.addScaledVector(A.set(x / far, 0, z / far).applyQuaternion(this.quat[b]), deep);
    }
    if (sum) D.divideScalar(sum);
    return deepest;
  }

  /** Moves forearms and hands that are inside the body out of it. True if any moved. */
  clearArms(dt) {
    const {arms, pos, quat} = this, [left, right] = arms;
    for (const arm of arms) {
      for (const q of Object.values(arm.turn)) q.identity();
      for (const point of arm.points) {
        point.from.copy(point.offset).applyQuaternion(quat[point.bone]).add(pos[point.bone]);
        point.p.copy(point.from);
      }
      arm.elbow.copy(pos[arm.fore]);
      arm.wrist.copy(pos[arm.hand]);
    }
    // Hands that work together (not crossed arms) move together and keep facing each other.
    A.copy(left.points[PALM].p).sub(right.points[PALM].p);
    B.copy(pos[left.upper]).sub(pos[right.upper]).normalize();
    const together = (1 - MathUtils.smoothstep(A.length(), .2, .32)) * MathUtils.smoothstep(A.dot(B), -.1, -.02);
    let moved = false;
    for (let pass = 0; pass < 5; pass++) {
      for (const arm of arms) {
        arm.deep = 0;
        arm.push.set(0, 0, 0);
        let sum = 0;
        for (const {p, thick} of arm.points.slice(1)) {
          const deep = this.depth(p, thick);
          arm.deep = Math.max(arm.deep, deep);
          sum += deep;
          arm.push.addScaledVector(D, deep * deep);
        }
        if (sum) arm.push.multiplyScalar(1.3 / sum); // a mean, as a single deepest point would change abruptly
        arm.elbowDeep = this.depth(arm.elbow, arm.points[0].thick);
        if (arm.elbowDeep) this.liftElbow(arm, D.multiplyScalar(arm.elbowDeep));
      }
      if (Math.max(...arms.map(arm => Math.max(arm.deep, arm.elbowDeep))) < .001) break;
      moved = true;
      if (together) {
        B.copy(left.push).add(right.push).multiplyScalar(.5);
        const length = B.length();
        if (length > 1e-6) B.setLength(Math.min(1.5 * length, Math.max(left.push.length(), right.push.length())));
        for (const arm of arms) arm.push.lerp(B, together);
      }
      for (const arm of arms) {
        if (arm.push.lengthSq() > 1e-7) this.reach(arm);
        this.place(arm, together);
      }
    }
    const {bones} = this.rig, ease = dt === null ? 0 : dt ? 1 - Math.exp(-14 * dt) : 1;
    for (const {turn, shoulder, upper, fore, hand, eased} of arms) {
      turn.upper.multiply(quat[upper]);
      turn.fore.multiply(quat[fore]);
      turn.hand.multiply(quat[hand]);
      [[quat[shoulder], turn.upper, upper], [turn.upper, turn.fore, fore], [turn.fore, turn.hand, hand]].forEach(([parent, own, bone], i) => {
        const {quaternion} = bones[bone];
        Q.copy(parent).conjugate().multiply(own).multiply(T.copy(quaternion).conjugate());
        eased[i].slerp(Q, ease);
        moved ||= eased[i].w < .99999;
        quaternion.premultiply(eased[i]).normalize();
      });
    }
    return moved;
  }

  /** Moves an elbow by `out`: around the line from shoulder to wrist if it is bent, else with the whole arm. */
  liftElbow({upper, turn, elbow, wrist, push}, out) {
    const shoulder = this.pos[upper];
    A.copy(wrist).sub(shoulder);
    const length = A.length(), axis = A.divideScalar(length);
    B.copy(elbow).sub(shoulder).addScaledVector(axis, -B.dot(axis));
    const bent = B.length(), share = MathUtils.smoothstep(bent, .04, .12);
    push.addScaledVector(out, (1 - share) * 1.5);
    if (!share) return;
    const side = B.cross(axis).negate().dot(out) / bent; // how far `out` goes around the axis
    SWING.setFromAxisAngle(axis, MathUtils.clamp(share * side / bent, -.4, .4));
    turn.upper.premultiply(SWING);
    turn.fore.premultiply(SWING);
    elbow.sub(shoulder).applyQuaternion(SWING).add(shoulder);
  }

  /** Bends one arm so its wrist moves by `arm.push`; with a `hinge` (as legs have) it turns about that, however straight it is. */
  reach({upper, fore, hand, turn, elbow, wrist, push, hinge}) {
    const {pos} = this, shoulder = pos[upper];
    const a = A.copy(shoulder).sub(elbow).length(), b = B.copy(wrist).sub(elbow).length(), now = shoulder.distanceTo(wrist);
    const goal = push.add(wrist).sub(shoulder), want = MathUtils.clamp(goal.length(), Math.abs(a - b) + .02, .99 * (a + b));
    const corner = d => Math.acos(MathUtils.clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
    D.crossVectors(A, B);
    // A bent arm reaches further by opening the elbow; a straight one only swings.
    const bent = hinge ? 1 : MathUtils.smoothstep(D.length() / (a * b), .3, .75);
    if (hinge) D.copy(hinge).applyQuaternion(this.quat[upper]);
    if (bent) SWING.setFromAxisAngle(D.normalize(), bent * (corner(want) - corner(now)));
    else SWING.identity();
    wrist.copy(B).applyQuaternion(SWING).add(elbow).sub(shoulder).normalize();
    T.setFromUnitVectors(wrist, goal.normalize());
    turn.upper.premultiply(T);
    turn.fore.premultiply(SWING).premultiply(T);
    elbow.copy(pos[fore]).sub(shoulder).applyQuaternion(turn.upper).add(shoulder);
    wrist.copy(pos[hand]).sub(pos[fore]).applyQuaternion(turn.fore).add(elbow);
  }

  /** Brings the arm's points up to date; `keepHand` 1 leaves the hand facing the way it did. */
  place({fore, hand, points, turn, elbow, wrist}, keepHand) {
    const {pos} = this;
    turn.hand.copy(turn.fore).slerp(Q.identity(), keepHand);
    for (const {limb, from, p} of points) {
      const [was, is] = limb === 'fore' ? [pos[fore], elbow] : [pos[hand], wrist];
      p.copy(from).sub(was).applyQuaternion(turn[limb]).add(is);
    }
  }
}

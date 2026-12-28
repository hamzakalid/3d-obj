// How far one person reaches with body, clothes, hair and what they hold, for the camera.
import * as THREE from 'three/webgpu';

const LOOKS = 12, SAMPLE = 6000; // poses looked at per movement; vertices looked at per shape
const DIRECTIONS = Array.from({length: 48}, (_, i) => { // spread evenly over a ball
  const y = 1 - (2 * i + 1) / 48, r = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5));
  return [r * Math.cos(a), y, r * Math.sin(a)];
});
const A = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), BOX = new THREE.Box3();

/** Keeps the outermost of many points in every direction. */
class Hull {
  constructor() {
    this.reach = new Float32Array(DIRECTIONS.length).fill(-Infinity);
    this.points = new Float32Array(DIRECTIONS.length * 3);
  }

  add(x, y, z) {
    for (let d = 0; d < DIRECTIONS.length; d++) {
      const n = DIRECTIONS[d], reach = n[0] * x + n[1] * y + n[2] * z;
      if (reach <= this.reach[d]) continue;
      this.reach[d] = reach;
      this.points[d * 3] = x;
      this.points[d * 3 + 1] = y;
      this.points[d * 3 + 2] = z;
    }
  }

  get found() { return this.points.filter((_, i) => this.reach[i / 3 | 0] > -Infinity); }
}

export class Outline {
  /** shapes: [{position, skinIndex, skinWeight}] at rest; bones past the rig's own belong to the hair and count as the head. */
  constructor(rig, shapes) {
    const {bones, rest, byName} = rig, head = this.head = bones.indexOf(byName.get('head')), hulls = bones.map(() => null);
    const chin = rest[head * 3 + 1];
    this.crown = new Hull(); // what sits on the head, without long hair and the neck
    for (const {position, skinIndex, skinWeight} of shapes) for (let v = 0, n = position.length / 3, step = Math.ceil(n / SAMPLE); v < n; v += step) {
      let best = v * 4;
      for (let k = v * 4 + 1; k < v * 4 + 4; k++) if (skinWeight[k] > skinWeight[best]) best = k;
      const b = skinIndex[best] < bones.length ? skinIndex[best] : head, r = b * 3;
      const x = position[v * 3] - rest[r], y = position[v * 3 + 1] - rest[r + 1], z = position[v * 3 + 2] - rest[r + 2];
      (hulls[b] ??= new Hull()).add(x, y, z);
      if (b === head && position[v * 3 + 1] > chin) this.crown.add(x, y, z);
    }
    this.parts = hulls.flatMap((hull, bone) => hull ? [{bone, points: hull.found}] : []);
    this.crown = this.crown.found;
  }

  /** Points around the whole movement, or around the pose of the moment, in the frame of the group. */
  during({player, props}, clip) {
    const {contact} = player, hull = new Hull();
    contact.unchanged(() => {
      for (let i = 0; i < (clip ? LOOKS : 1); i++) {
        const time = clip && i / (clip.meta.loop ? LOOKS : LOOKS - 1) * clip.duration;
        if (clip) player.still(clip, time);
        contact.solve(player.rig.root.position);
        for (const {bone, points} of this.parts) for (let k = 0; k < points.length; k += 3) {
          P.fromArray(points, k).applyQuaternion(contact.quat[bone]).add(contact.pos[bone]);
          hull.add(P.x, P.y, P.z);
        }
        for (const thing of props?.sets.get(clip)?.things ?? []) this.addThing(hull, thing, contact, time);
      }
    });
    return hull.found;
  }

  addThing(hull, {object, bone, place, p, q, last}, pose, time) {
    if (last) return; // it flies away, and nobody follows it
    const box = object.userData.box ??= sizeOf(object), at = P.copy(p).clone(), turn = Q.copy(q).clone();
    if (place) place(pose, at, turn, time);
    else if (bone !== undefined) {
      at.applyQuaternion(pose.quat[bone]).add(pose.pos[bone]);
      turn.premultiply(pose.quat[bone]);
    }
    for (let c = 0; c < 8; c++) {
      A.set(c & 1 ? box.max.x : box.min.x, c & 2 ? box.max.y : box.min.y, c & 4 ? box.max.z : box.min.z).applyQuaternion(turn).add(at);
      hull.add(A.x, A.y, A.z);
    }
  }
}

/** The box around an object in its own frame. */
function sizeOf(object) {
  const {position, quaternion, parent} = object, at = position.clone(), turn = quaternion.clone();
  object.removeFromParent();
  position.set(0, 0, 0);
  quaternion.identity();
  const box = BOX.setFromObject(object).clone();
  position.copy(at);
  quaternion.copy(turn);
  parent?.add(object);
  return box;
}

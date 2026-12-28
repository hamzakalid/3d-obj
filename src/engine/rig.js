// GNM's skeleton as three.js bones: 64 joints whose rest rotation is identity (so a
// bone's quaternion is its world-aligned rotation), plus helper bones that spread the
// twist of the upper arms, forearms, thighs and shins.
import * as THREE from 'three/webgpu';

export class Rig {
  constructor(model) {
    const {bones, parents, twist, joints} = model.meta;
    this.joints = joints;
    this.bones = bones.map(name => {
      const bone = new THREE.Bone();
      bone.name = name;
      return bone;
    });
    parents.forEach((p, i) => { if (p >= 0) this.bones[p].add(this.bones[i]); });
    this.root = this.bones[0];
    this.parents = parents;
    this.twist = twist.map(t => ({...t, axis: new THREE.Vector3(...t.axis)}));
    this.byName = new Map(bones.map((name, i) => [name, this.bones[i]]));
    this.at = Object.fromEntries(bones.map((name, i) => [name, i]));
    this.rest = new Float32Array(bones.length * 3);
    this.inverses = this.bones.map(() => new THREE.Matrix4());
  }

  /** Moves the rest skeleton to a person's joints (Float32Array 64 x 3). */
  setJoints(J) {
    this.bones.forEach((bone, i) => {
      const own = i < this.joints ? i : this.parents[i];
      this.rest.set(J.subarray(own * 3, own * 3 + 3), i * 3);
    });
    this.bones.forEach((bone, i) => {
      const p = this.parents[i], r = this.rest;
      bone.quaternion.identity();
      bone.position.set(r[i * 3], r[i * 3 + 1], r[i * 3 + 2]);
      if (p >= 0) bone.position.sub(new THREE.Vector3(r[p * 3], r[p * 3 + 1], r[p * 3 + 2]));
      this.inverses[i].makeTranslation(-r[i * 3], -r[i * 3 + 1], -r[i * 3 + 2]);
    });
    this.restHips = this.root.position.clone();
  }

  /** A skeleton over these bones, plus any extra (hair) bones a mesh brings along. */
  skeleton(extra = [], extraInverses = []) {
    return new THREE.Skeleton([...this.bones, ...extra], [...this.inverses.map(m => m.clone()), ...extraInverses]);
  }

  /** Call after posing the 64 joints. */
  updateTwist() {
    for (const t of this.twist) {
      const q = this.bones[t.driver].quaternion;
      const s = q.w < 0 ? -1 : 1;
      const angle = 2 * Math.atan2(s * (q.x * t.axis.x + q.y * t.axis.y + q.z * t.axis.z), s * q.w);
      this.bones[t.bone].quaternion.setFromAxisAngle(t.axis, angle * t.scale);
    }
  }
}

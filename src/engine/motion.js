// Plays the packed clips: joint rotations relative to GNM's rest pose, and hip travel
// measured in hip heights, so one clip fits every body.
import * as THREE from 'three/webgpu';

const Q = new THREE.Quaternion(), R = new THREE.Quaternion();

export class Clip {
  constructor({meta, arrays}, model) {
    this.meta = meta;
    this.rot = arrays.rot;
    this.root = arrays.root;
    this.low = arrays.low;
    this.duration = (meta.frames - (meta.loop ? 0 : 1)) / meta.fps;
    this.slots = meta.joints.map(name => model.jointIndex.get(name));
    this.n = meta.joints.length;
  }

  sample(time, pose) {
    const {frames, fps, loop} = this.meta;
    const t = loop ? ((time % this.duration) + this.duration) % this.duration : Math.min(time, this.duration);
    const f = Math.min(t * fps, loop ? frames : frames - 1), i = Math.floor(f), u = f - i;
    const a = i % frames, b = loop ? (i + 1) % frames : Math.min(i + 1, frames - 1);
    for (let j = 0; j < this.n; j++) {
      const o = this.slots[j] * 4;
      Q.fromArray(this.rot, (a * this.n + j) * 4).normalize();
      R.fromArray(this.rot, (b * this.n + j) * 4).normalize();
      Q.slerp(R, u).toArray(pose.rot, o);
    }
    for (let k = 0; k < 3; k++) pose.root[k] = this.root[a * 3 + k] * (1 - u) + this.root[b * 3 + k] * u;
    pose.low = this.low[a] * (1 - u) + this.low[b] * u;
  }
}

const emptyPose = () => {
  const rot = new Float32Array(64 * 4);
  for (let i = 3; i < rot.length; i += 4) rot[i] = 1;
  return {rot, root: new Float32Array(3), low: 0};
};

export class Player {
  constructor(rig) {
    this.rig = rig;
    this.tracks = [];
    this.scratch = emptyPose();
    this.pose = emptyPose();
    this.speed = 1;
    this.contact = null; // fits movements to the person's own shape, see contact.js
  }

  play(clip, fade = 0.35, onEnd = null) {
    for (const t of this.tracks) { t.goal = 0; t.fade = fade; }
    this.tracks.push({clip, time: 0, weight: this.tracks.length ? 0 : 1, goal: 1, fade, onEnd});
  }

  get current() { return this.tracks.at(-1); }

  update(dt) {
    const {pose, scratch, rig} = this;
    for (const t of this.tracks) {
      t.time += dt * this.speed;
      const step = t.fade > 0 ? dt / t.fade : 1;
      t.weight = t.goal ? Math.min(1, t.weight + step) : Math.max(0, t.weight - step);
      if (t.goal && !t.clip.meta.loop && t.time >= t.clip.duration && t.onEnd) {
        const end = t.onEnd;
        t.onEnd = null;
        end();
      }
    }
    this.tracks = this.tracks.filter(t => t.weight > 0 || t.goal);
    if (!this.tracks.length) return;
    let total = 0;
    pose.rot.fill(0);
    pose.root.fill(0);
    pose.low = 0;
    for (const t of this.tracks) {
      scratch.rot.fill(0);
      for (let i = 3; i < 256; i += 4) scratch.rot[i] = 1;
      t.clip.sample(t.time, scratch);
      const w = t.weight + 1e-6;
      total += w;
      for (let i = 0; i < 256; i += 4) {
        const dot = pose.rot[i] * scratch.rot[i] + pose.rot[i + 1] * scratch.rot[i + 1]
          + pose.rot[i + 2] * scratch.rot[i + 2] + pose.rot[i + 3] * scratch.rot[i + 3];
        const s = dot < 0 ? -w : w;
        for (let k = 0; k < 4; k++) pose.rot[i + k] += s * scratch.rot[i + k];
      }
      for (let k = 0; k < 3; k++) pose.root[k] += w * scratch.root[k];
      pose.low += w * scratch.low;
    }
    for (let j = 0; j < 64; j++) rig.bones[j].quaternion.fromArray(pose.rot, j * 4).normalize();
    const h = rig.restHips.y / total;
    // Steady travel is stored apart (meta.travel), so walks stay over the same spot.
    rig.root.position.set(
      rig.restHips.x + pose.root[0] * h, rig.restHips.y + pose.root[1] * h, rig.restHips.z + pose.root[2] * h);
    rig.updateTwist();
    this.contact?.fit(pose.low / total, dt);
  }
}

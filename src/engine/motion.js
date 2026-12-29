// Plays the packed clips: joint rotations relative to GNM's rest pose, and hip travel
// measured in hip heights, so one clip fits every body.
import * as THREE from 'three/webgpu';

const Q = new THREE.Quaternion(), R = new THREE.Quaternion();

export class Clip {
  /** about: its catalogue entry. */
  constructor({meta, arrays}, model, about = {}) {
    this.meta = meta;
    this.about = about;
    this.rot = arrays.rot;
    this.root = arrays.root;
    this.low = arrays.low;
    this.feet = arrays.feet;
    this.hands = arrays.hands; // only where they carry weight
    this.seat = arrays.seat; // only where seat, knees or back come near the ground
    this.face = arrays.face; // only of movements that were seen on somebody: what the face does, frames x channels, 0 .. 255
    this.channels = meta.face ?? null; // their names, see mimic.js
    this.duration = (meta.frames - (meta.loop ? 0 : 1)) / meta.fps;
    this.slots = meta.joints.map(name => model.jointIndex.get(name));
    this.n = meta.joints.length;
  }

  sample(time, pose) {
    const {frames, fps, loop} = this.meta;
    const t = loop ? ((time % this.duration) + this.duration) % this.duration : Math.min(Math.max(time, 0), this.duration);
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
    for (let k = 0; k < 2; k++) {
      pose.feet[k] = this.feet[a * 2 + k] * (1 - u) + this.feet[b * 2 + k] * u;
      pose.hands[k] = this.hands ? this.hands[a * 2 + k] * (1 - u) + this.hands[b * 2 + k] * u : 1;
    }
    pose.seat = this.seat ? this.seat[a] * (1 - u) + this.seat[b] * u : 1;
  }

  /** What the face does at `time`: fills `out`, 0 .. 1 for each of this.channels. */
  faceAt(time, out) {
    const {frames, fps, loop} = this.meta, n = this.channels.length;
    const t = loop ? ((time % this.duration) + this.duration) % this.duration : Math.min(Math.max(time, 0), this.duration);
    const f = Math.min(t * fps, loop ? frames : frames - 1), i = Math.floor(f), u = f - i, a = i % frames, b = loop ? (i + 1) % frames : Math.min(i + 1, frames - 1);
    for (let k = 0; k < n; k++) out[k] = (this.face[a * n + k] * (1 - u) + this.face[b * n + k] * u) / 255;
    return out;
  }
}

const emptyPose = () => {
  const rot = new Float32Array(64 * 4);
  for (let i = 3; i < rot.length; i += 4) rot[i] = 1;
  return {rot, root: new Float32Array(3), low: 0, seat: 1, feet: new Float32Array(2), hands: new Float32Array(2)};
};

const BIG = ['hips', 'spine_1', 'left_leg', 'right_leg', 'left_knee', 'right_knee'];
const dot4 = (a, b, i) => a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3];

export class Player {
  constructor(rig) {
    this.rig = rig;
    this.tracks = [];
    this.scratch = emptyPose();
    this.pose = emptyPose();
    this.speed = 1;
    this.life = null; // small movements on top of the played ones, see life.js
    this.look = null; // [[joint, quaternion]]: how head and eyes are held besides, see face.js
    this.contact = null; // fits movements to the person's own shape, see contact.js
    this.live = null; // {rot, root, feet}: a pose from outside that is shown instead of what plays, as long as it is there (src/capture)
    this.face = null; // {names, values, amount}: what the face does in the movement that plays, if it knows
  }

  /** fade: seconds the change takes; by itself longer from a chair to a dance than from a walk to a run. */
  play(clip, fade = this.distance(clip) * .55 + .3, onEnd = null) {
    for (const t of this.tracks) { t.goal = 0; t.fade = fade; }
    this.tracks.push({clip, time: 0, weight: this.tracks.length ? 0 : 1, goal: 1, fade, onEnd});
  }

  get current() { return this.tracks.at(-1); }

  /** 0..1: how far the body is from where `clip` begins. */
  distance(clip) {
    if (!this.current) return 0;
    clip.sample(0, this.scratch);
    const {rot} = this.scratch, turns = BIG.map(name => {
      const {x, y, z, w} = this.rig.byName.get(name).quaternion, i = this.rig.at[name] * 4;
      return 2 * Math.acos(Math.min(1, Math.abs(x * rot[i] + y * rot[i + 1] + z * rot[i + 2] + w * rot[i + 3])));
    });
    return Math.min(1, Math.max(...turns) / 1.8);
  }

  update(dt) {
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
    if (this.live) return this.hold(this.live, dt);
    if (!this.tracks.length) return;
    this.apply(this.tracks, dt, this.life);
  }

  /** Shows a pose that comes from outside: 64 turns against the joints they hang on, and where the hips are in parts of their height. */
  hold({rot, root, feet = [0, 0]}, dt) {
    const {rig, pose} = this, h = rig.restHips.y;
    pose.rot.set(rot);
    this.life?.pose(pose.rot, rig.at, h); // they breathe as ever
    for (let j = 0; j < 64; j++) rig.bones[j].quaternion.fromArray(pose.rot, j * 4).normalize();
    for (const [joint, turn] of this.look ?? []) rig.byName.get(joint).quaternion.multiply(turn);
    rig.root.position.set(rig.restHips.x + root[0] * h, rig.restHips.y + root[1] * h, rig.restHips.z + root[2] * h);
    rig.updateTwist();
    this.face = null;
    this.contact?.fit(0, feet, [1, 1], dt, 1);
  }

  /** The pose of the last update() once more, after others were tried. */
  again() {
    if (this.live) this.hold(this.live, null);
    else if (this.tracks.length) this.apply(this.tracks, null, this.life);
  }

  /** Poses the body as `clip` has it at `time`, whatever is playing; the next update() or again() undoes it. */
  still(clip, time) { this.apply([{clip, time, weight: 1}], 0); }

  apply(tracks, dt, life = null) {
    const {pose, scratch, rig} = this;
    let total = 0;
    pose.rot.fill(0);
    pose.root.fill(0);
    pose.low = 0;
    pose.seat = 0;
    pose.feet.fill(0);
    pose.hands.fill(0);
    for (const t of tracks) {
      scratch.rot.fill(0);
      for (let i = 3; i < 256; i += 4) scratch.rot[i] = 1;
      t.clip.sample(t.time, scratch);
      const w = t.weight * t.weight * (3 - 2 * t.weight) + 1e-6;
      total += w;
      // Two movements meet the short way round, and stay on that side until the change is over.
      const known = t.last, last = t.last ??= new Float32Array(256), side = t.side ??= new Int8Array(64).fill(1);
      for (let i = 0; i < 256; i += 4) {
        if (dot4(known ? last : pose.rot, scratch.rot, i) < 0) side[i / 4] *= -1;
        for (let k = 0; k < 4; k++) pose.rot[i + k] += side[i / 4] * w * scratch.rot[i + k];
      }
      last.set(scratch.rot);
      for (let k = 0; k < 3; k++) pose.root[k] += w * scratch.root[k];
      pose.low += w * scratch.low;
      pose.seat += w * scratch.seat;
      for (let k = 0; k < 2; k++) {
        pose.feet[k] += w * scratch.feet[k];
        pose.hands[k] += w * scratch.hands[k];
      }
    }
    // Faces are not mixed: the newest movement that has one shows it, as much as it counts itself.
    const faced = tracks.findLast(t => t.clip.channels);
    this.face = faced ? {names: faced.clip.channels, values: faced.clip.faceAt(faced.time, faced.faces ??= new Float32Array(faced.clip.channels.length)), amount: faced.weight ?? 1} : null;
    const h = rig.restHips.y / total, aside = life?.pose(pose.rot, rig.at, h * total);
    for (let j = 0; j < 64; j++) rig.bones[j].quaternion.fromArray(pose.rot, j * 4).normalize();
    for (const [joint, turn] of this.look ?? []) rig.byName.get(joint).quaternion.multiply(turn);
    // Steady travel is stored apart (meta.travel), so walks stay over the same spot.
    rig.root.position.set(
      rig.restHips.x + pose.root[0] * h, rig.restHips.y + pose.root[1] * h, rig.restHips.z + pose.root[2] * h);
    if (aside) rig.root.position.add(aside);
    rig.updateTwist();
    this.contact?.fit(pose.low / total, pose.feet.map(high => high / total), pose.hands.map(high => high / total), dt, pose.seat / total);
  }
}

// The player's own person: the engine's full Human, moved by a Mover instead of by one clip after the other.
//   const body = new Body(library, repertoire); await body.dress(spec); scene.add(body.holder);
//   each frame: body.mover.go(speed, turn); body.place(x, y, z, heading); body.update(dt);
import * as THREE from 'three/webgpu';
import {Human} from '../../engine/human.js';
import {Player} from '../../engine/motion.js';
import {shareOf} from './bones.js';
import {UNDER} from './light.js';
import {Mover} from './mover.js';

const SIDE = new THREE.Vector3(), Q = new THREE.Quaternion(), HEAD = new THREE.Quaternion(), dot4 = (a, b, i) => a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3];
const FURNITURE = new Set(['chair', 'table', 'wheel', 'stool', 'door', 'button']); // the city has its own

/** Plays the tracks of a Mover on the engine's 64 joints. Everything after the pose (breath, contact with the ground, twist) is the engine's own. */
class Strider extends Player {
  constructor(body) { super(null); Object.assign(this, {body, masks: new Map()}); }
  get current() { return this.tracks.length ? this.wind : undefined; }
  set current(_) { /* the engine only reads it */ }
  update(dt) {
    const {body} = this;
    this.wind ??= {clip: {meta: {travel: [0, 0]}, about: {}}};
    this.wind.clip.meta.travel[1] = body.mover.speed / body.mover.hip;
    if (this.tracks.length) this.apply(this.tracks, dt, this.life);
  }
  /** Asked for by the engine whenever it only wants the pose once more. */
  again() { if (this.tracks.length) this.apply(this.tracks, null, this.life); }
  still(clip, time) { this.apply([{clip, time, weight: 1, z: 0}], 0); }
  maskOf(mask) { return this.masks.get(mask) ?? this.masks.set(mask, Float32Array.from({length: 64}, (_, i) => shareOf(this.rig.bones[i].name, mask))).get(mask); }

  apply(tracks, dt, life = null) {
    const {pose, scratch, rig, body} = this, {rot, feet, hands, root} = pose;
    rot.fill(0); root.fill(0); feet.fill(0); hands.fill(0); pose.low = pose.seat = 0;
    let total = 0, shift = 0, free = 0;
    for (const t of tracks) {
      scratch.rot.fill(0);
      for (let i = 3; i < 256; i += 4) scratch.rot[i] = 1;
      t.clip.sample(t.time, scratch);
      const w = t.weight, mask = t.mask && this.maskOf(t.mask);
      for (let i = 0; i < 256; i += 4) {
        const much = mask ? w * mask[i / 4] : w;
        if (!much) continue;
        if (mask) { const l = 1 / (Math.hypot(rot[i], rot[i + 1], rot[i + 2], rot[i + 3]) || 1); for (let k = i; k < i + 4; k++) rot[k] *= l * (1 - much); }
        const s = dot4(rot, scratch.rot, i) < 0 ? -much : much;
        for (let k = i; k < i + 4; k++) rot[k] += s * scratch.rot[k];
      }
      if (mask) continue;
      total += w;
      for (let k = 0; k < 3; k++) root[k] += w * scratch.root[k];
      const off = t.layer?.free ? 0 : 1; // in the air the game says how high, not the clip
      pose.low += w * scratch.low * off; pose.seat += w * scratch.seat; free += w * (1 - off);
      for (let k = 0; k < 2; k++) { feet[k] += w * (off ? scratch.feet[k] : Math.max(.2, scratch.feet[k] - scratch.low)); hands[k] += w * scratch.hands[k]; }
      shift += w * (t.z ?? 0);
    }
    const h = rig.restHips.y / total, aside = life?.pose(rot, rig.at, h * total);
    for (let j = 0; j < 64; j++) rig.bones[j].quaternion.fromArray(rot, j * 4).normalize();
    if (body.look || body.tilt) { // towards what the camera or a talking friend asks for
      const {look = 0, tilt = 0} = body, neck = rig.byName.get('neck').quaternion, head = rig.byName.get('head').quaternion;
      neck.premultiply(Q.setFromAxisAngle(SIDE.set(0, 1, 0), look * .4)); head.premultiply(HEAD.setFromAxisAngle(SIDE, look * .6)); head.multiply(Q.setFromAxisAngle(SIDE.set(1, 0, 0), tilt));
    }
    rig.root.position.set(rig.restHips.x + root[0] * h, rig.restHips.y + root[1] * h, rig.restHips.z + root[2] * h);
    if (aside) rig.root.position.add(aside);
    rig.updateTwist();
    this.contact?.fit(pose.low / total, feet.map(v => v / total), hands.map(v => v / total), dt, pose.seat / total);
    if (body.bench && body.mover.state !== 'move' && this.contact) this.settle(body.bench, tracks);
  }

  /** Lifts or lowers somebody who sits, so that the seat is where the bench has it, and lets the feet stay on the ground. */
  settle(high, tracks) {
    const {contact, rig} = this, sits = tracks.reduce((s, t) => s + (t.mask ? 0 : t.weight * (/^(sit|drive)/.test(t.id ?? '') ? this.seated(t) : t.id?.startsWith('stand-up') ? 1 - this.seated(t) : 0)), 0);
    if (!sits) return;
    // The seat lies a little below the joints of the hips (light.js does the same); the lowest point of a driver is the shin.
    const up = Math.max(-.12, Math.min(.12, high - (rig.root.position.y - UNDER * rig.restHips.y))) * sits;
    rig.root.position.y += up;
    contact.solve(rig.root.position);
    for (const leg of contact.legs) contact.moveEnd(leg, SIDE.set(0, -up, 0));
    rig.updateTwist();
    contact.solve(rig.root.position);
  }
  seated({id, time, clip}) { return /^sit-(fe)?male|^drive/.test(id) ? 1 : Math.min(1, Math.max(0, (time / clip.duration - .3) / .4)); }
}

export class Body {
  /** repertoire: light.js. Shared by all bodies. */
  constructor(library, repertoire, {textures = null} = {}) {
    Object.assign(this, {library, repertoire, holder: new THREE.Group(), full: new Map(), look: 0, tilt: 0, bench: null, x: 0, y: 0, z: 0, heading: 0, wait: null});
    if (textures) library.skinSize = textures; // 1024 on phones
    this.human = new Human(library);
    this.human.unhurried = true;
    this.strider = this.human.player = new Strider(this);
    this.holder.add(this.human.group);
    this.holder.matrixAutoUpdate = false;
    // A bench of the city carries skirts just as the engine's own chair does.
    const {props} = this.human, own = props.seat.bind(props);
    props.seat = () => (this.bench && this.strider.tracks.some(t => /^(sit|drive|stand-up)/.test(t.id) && t.weight > .5 && (t.id.startsWith('stand-up') ? this.strider.seated(t) < .5 : this.strider.seated(t) > .1)) ? this.seatHere() : own());
  }

  seatHere() { return {x: 0, y: this.bench, z: -.02, width: 1.6, depth: .42, fall: .02, cos: Math.cos(this.heading), sin: -Math.sin(this.heading), share: 1}; }

  async dress(spec) {
    const sex = (spec.gender ?? 0) < .5 ? 'female' : 'male', first = ['idle', 'walk'].map(c => `${c}-${sex}`);
    await Promise.all([this.repertoire.all(first), ...first.map(id => this.clip(id))]);
    this.mover ??= new Mover(id => (this.full.get(id) && this.repertoire.need(id)) || void this.clip(id), {sex});
    this.mover.sex = sex;
    if (!this.strider.tracks.length) this.strider.tracks = [{id: first[0], clip: this.full.get(first[0]), time: 0, weight: 1, z: 0}];
    const done = await this.human.build({...spec, animation: null});
    if (done) this.mover.hip = this.human.rig.restHips.y;
    return done;
  }

  /** Movements are fetched before they are wanted: call this once somebody can walk. */
  learn(ids = ['jog', 'run', 'sprint', 'walk-backwards', 'jump', ...['sit-down', 'sit', 'stand-up', 'wave', 'talk', 'phone-call'].map(i => `${i}-${this.mover.sex}`), 'drive', 'dance', 'clap', 'cheer-fist', 'point']) {
    return Promise.all([this.repertoire.all(ids), ...ids.map(id => this.clip(id))]);
  }

  /** The engine's clip, without the furniture it would bring along. */
  clip(id) {
    if (!this.asked?.has(id)) (this.asked ??= new Map()).set(id, this.library.clip(id).then(clip => {
      const props = clip.about.props?.filter(p => !FURNITURE.has(p.type)), own = clip.about.props?.length ? Object.assign(Object.create(Object.getPrototypeOf(clip)), clip, {about: {...clip.about, props}}) : clip;
      this.full.set(id, own);
      return own;
    }));
    return this.asked.get(id);
  }

  place(x, y, z, heading) { Object.assign(this, {x, y, z, heading}); }

  update(dt) {
    const {mover, human, holder, strider, full} = this;
    if (!human.figure) return;
    strider.tracks = mover.update(dt).filter(t => full.has(t.id)).map(t => Object.assign(t, {clip: full.get(t.id)}));
    // Cloth and hair swing in a frame where the floor is at 0 and the person stays near the middle; the air moves past instead.
    M.makeRotationY(this.heading).multiply(T.makeRotationZ(-mover.lean));
    holder.matrixWorld.copy(M);
    human.update(dt);
    holder.matrixWorld.makeTranslation(this.x, this.y, this.z).multiply(M);
    holder.matrix.copy(holder.matrixWorld);
    human.group.updateMatrixWorld(true);
  }

  dispose() { this.human.dispose(); this.holder.removeFromParent(); }
}
const M = new THREE.Matrix4(), T = new THREE.Matrix4();

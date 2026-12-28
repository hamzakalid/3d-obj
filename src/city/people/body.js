// The player's own person: the engine's full Human, moved by a Mover instead of by one clip after the other.
//   const body = new Body(library, repertoire); await body.dress(spec); scene.add(body.holder);
//   each frame: body.mover.go(speed, turn); body.place(x, y, z, heading); body.update(dt);
import * as THREE from 'three/webgpu';
import {Human} from '../../engine/human.js';
import {Lap} from '../../engine/lap.js';
import {Player} from '../../engine/motion.js';
import {shareOf} from './bones.js';
import {Feet, soleOf} from './feet.js';
import {poseRig} from '../play/fight-rag.js';
import {steady} from './gaits.js';
import {UNDER} from './light.js';
import {Mover} from './mover.js';

const SIDE = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), Q = new THREE.Quaternion(), HEAD = new THREE.Quaternion(), dot4 = (a, b, i) => a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3];
const EDGE = .2, SLIM = .86, PRESS = .012; // metres from the middle of a seat to its front edge; how thick a thigh is there, compared with above the seat; how far the edge presses in
const SPINE = [['spine_1', .26], ['spine_2', .28], ['spine_3', .24], ['neck', .12], ['head', .1]]; // how back and neck share a turn of the hips
const FURNITURE = new Set(['chair', 'table', 'wheel', 'stool', 'door', 'button', 'shield', 'sword']); // the city has its own; and nobody blocks a blow with more than their arms

/** Plays the tracks of a Mover on the engine's 64 joints. Everything after the pose (breath, contact with the ground, twist) is the engine's own. */
export class Strider extends Player {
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
    let total = 0, shift = 0, free = 0, runs = 0, high = 0;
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
      if (t.clip.hips) { runs += w; high += w * t.clip.hips(t.time); continue; }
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
    if (body.mover?.twist) this.turnHips(body.mover.twist);
    rig.root.position.set(rig.restHips.x + root[0] * h, rig.restHips.y + root[1] * h, rig.restHips.z + root[2] * h + shift / total);
    if (aside) rig.root.position.add(aside);
    if (body.rag) { poseRig(body.rag, rig, body, dt); rig.updateTwist(); this.contact?.solve(rig.root.position); return; } // knocked out: falls by weight
    rig.updateTwist();
    if (runs && this.contact) this.bounce(pose, runs, high, total);
    this.contact?.fit(pose.low / total, feet.map(v => v / total), hands.map(v => v / total), dt, pose.seat / total);
    if (body.bench && body.mover.state !== 'move' && this.contact) this.settle(body.bench, tracks);
    if (this.contact && !this.trying) { this.rest(tracks, dt); this.plant(dt); }
  }

  /** The legs go another way than the chest looks. */
  turnHips(by) {
    const {rig: {byName, bones}} = this; bones[0].quaternion.premultiply(Q.setFromAxisAngle(SIDE.set(0, 1, 0), by));
    for (const [name, share] of SPINE) byName.get(name)?.quaternion.premultiply(Q.setFromAxisAngle(SIDE, -by * share));
  }

  /** Movements that know how high the hips are (gaits.js) instead of the feet: what that leaves between the soles and the ground. */
  bounce(pose, runs, high, total) {
    const {contact, rig: {root, restHips: {y: hip}}} = this; contact.solve(root.position);
    const heights = contact.heights(), under = [1, 2].map(i => Math.min(heights[i] + contact.sole, heights[i + 2])), lowest = Math.min(...under), up = high / runs * hip - (root.position.y - lowest);
    pose.low += runs * up / hip; pose.seat += runs;
    for (let k = 0; k < 2; k++) { pose.feet[k] += runs * Math.max(0, under[k] - lowest + up) / hip; pose.hands[k] += runs; }
  }

  /** Feet stay where they are put down, on the ground that is there: see feet.js. */
  plant(dt) {
    const {contact, rig, body, body: {feet, mover, x, y, z, heading, floor}} = this, {pos, quat} = contact, c = Math.cos(heading), s = Math.sin(heading);
    if (this.known !== contact) { this.known = contact; this.soles = this.findSoles(contact); this.under = this.soles.map(({at}) => new Float32Array(at.length * 3)); feet.clear(); }
    if (dt !== null) {
      this.soles.forEach(({at, bones, arms}, f) => at.forEach((_, i) => {
        A.set(0, 0, 0);
        for (let k = i * 4; k < i * 4 + 4; k++) if (arms[k * 4]) A.addScaledVector(pos[bones[k]], arms[k * 4]).add(B.set(arms[k * 4 + 1], arms[k * 4 + 2], arms[k * 4 + 3]).applyQuaternion(quat[bones[k]]));
        const p = this.under[f]; p[i * 3] = x + A.x * c + A.z * s; p[i * 3 + 1] = A.y - contact.sole; p[i * 3 + 2] = z - A.x * s + A.z * c;
      }));
      const {state} = mover, at = [x, y, z, heading], rides = state === 'sit' && at.some((v, i) => Math.abs(v - this.stood?.[i]) > .001), loose = state === 'air' || state === 'act' || rides; // whoever rides takes their feet along
      this.stood = at;
      feet.update(dt, this.under, {y, loose, stands: state === 'move' && Math.abs(mover.speed) < .05 && Math.abs(mover.turn) < .25, floor: floor && !loose && state !== 'sit' ? (px, pz) => floor(px, pz, y + .4) - y : null});
    }
    const by = feet.drop; if (!by && feet.feet.every(f => Math.abs(f.x) + Math.abs(f.y) + Math.abs(f.z) < 1e-4)) return;
    if (by) { rig.root.position.y += by; contact.solve(rig.root.position); }
    feet.feet.forEach((f, i) => contact.moveEnd(contact.legs[i], B.set(f.x * c - f.z * s, f.y - by + feet.lift(f), f.x * s + f.z * c)));
    rig.updateTwist();
    contact.solve(rig.root.position);
  }
  /** Hands of whoever sits lie on the thighs or on the arm rest: see lap.js. */
  rest(tracks, dt) {
    const {contact, body: {bench, seat}} = this;
    if (this.laps?.contact !== contact || !bench && this.laps.sides.every(s => !s.there)) return;
    let sits = 0; const busy = [0, 0];
    for (const {id = '', weight, mask} of tracks) if (!mask) sits += /^sit-(fe)?male/.test(id) || seat?.wheel !== undefined && id.startsWith('drive') ? weight : 0; else ['left', 'right'].forEach((s, i) => { if (mask === s || mask === 'both') busy[i] = Math.max(busy[i], weight); });
    if (!this.around || this.around.of !== seat || this.around.bench !== bench) { // as this person sees it, from the middle of the hips
      const {rests = [], back = null, shift: [x, z] = [0, 0], wheel} = seat ?? {}, up = contact.sole + (bench ?? 0);
      this.around = {of: seat, bench, high: bench === null ? null : up, car: wheel !== undefined, wheel: wheel && {...wheel, at: [wheel.at[0], wheel.at[1] + contact.sole, wheel.at[2]]}, back: back && -back - z, rests: rests.map(r => ({...r, x: r.x - x, line: r.line.map(([ahead, above]) => [ahead - z, above + up])}))};
    }
    this.laps.update(dt, bench ? sits : 0, busy, this.around);
  }
  /** Tries on a chair, unseen: how much room this person takes on it, or null as long as that cannot be known. The next update() poses them anew. */
  sizeUp() {
    const {contact, body: {mover, full, human: {figure}}} = this;
    if (this.laps?.contact === contact) return this.room;
    const clip = contact && figure?.contact === contact && full.get(mover.name('sit')); if (!clip) return null;
    const laps = this.laps = new Lap(contact, figure), at = [...contact.arms.flatMap(a => a.eased)].map(q => q.clone());
    this.trying = true; this.room = null;
    try { this.apply([{clip, time: 0, weight: 1, z: 0}], 0); figure.group.updateMatrixWorld(true); this.room = laps.room(); } finally { this.trying = false; }
    contact.arms.flatMap(a => a.eased).forEach((q, i) => q.copy(at[i]));
    return this.room;
  }
  /** The points of both soles that touch the ground, out of those that contact.js follows. */
  findSoles({floorBones, floorArms, floorOwners, at}) {
    const {rest} = this.rig;
    return ['left', 'right'].map(side => {
      const own = [at[`${side}_foot`], at[`${side}_toe_base`]], all = [...floorOwners.keys()].filter(i => own.includes(floorOwners[i]));
      const points = all.flatMap(i => [0, 1, 2].map(k => [0, 1, 2, 3].reduce((sum, n) => sum + floorArms[(i * 4 + n) * 4 + k + 1] + floorArms[(i * 4 + n) * 4] * rest[floorBones[i * 4 + n] * 3 + k], 0))), list = soleOf(points).map(i => all[i]);
      return {at: list, bones: list.flatMap(i => [...floorBones.subarray(i * 4, i * 4 + 4)]), arms: list.flatMap(i => [...floorArms.subarray(i * 16, i * 16 + 16)])};
    });
  }

  /** Lifts or lowers somebody who sits, so that they rest on the seat, and lets the feet stay on the ground. */
  settle(high, tracks) {
    const {contact, rig, room} = this, much = drives => tracks.reduce((s, t) => s + (t.mask || /^drive/.test(t.id ?? '') !== drives ? 0 : t.weight * (/^(sit|drive)/.test(t.id ?? '') ? this.seated(t) : t.id?.startsWith('stand-up') ? 1 - this.seated(t) : 0)), 0), sits = much(false), drives = much(true);
    if (!sits && !drives) return;
    // A car's seat is soft: there it lies a little below the joints of the hips, as in light.js. The lowest point of a driver is the shin.
    const {pos, at} = contact, joints = (pos[at.left_leg].y + pos[at.right_leg].y) / 2, soft = Math.max(-.12, Math.min(.12, high - (rig.root.position.y - UNDER * rig.restHips.y)));
    const up = soft * drives + (room ? Math.max(-.2, Math.min(.2, contact.sole + high + room.under - joints)) : soft) * sits;
    rig.root.position.y += up;
    contact.solve(rig.root.position);
    for (const leg of contact.legs) contact.moveEnd(leg, SIDE.set(0, -up, 0));
    contact.solve(rig.root.position);
    if (sits && room) this.tiptoe(high, sits);
    rig.updateTwist();
    contact.solve(rig.root.position);
  }
  /** Whoever is small for a seat lifts the heels, so that its front edge does not press into the thighs. */
  tiptoe(high, much) {
    const {contact, contact: {pos, quat, at, sole}, rig: {bones}, room: {under}} = this;
    ['left', 'right'].forEach((side, i) => {
      const [H, K] = ['leg', 'knee'].map(n => pos[at[`${side}_${n}`]]), foot = at[`${side}_foot`], toe = at[`${side}_toe_base`], long = K.z - H.z, share = Math.min(1, (EDGE - H.z) / Math.max(.1, long)); if (long < .15 || share <= 0) return;
      const lacks = sole + high + under * SLIM - PRESS - (H.y + (K.y - H.y) * share); if (lacks <= 0) return;
      const flat = Math.hypot(pos[toe].x - pos[foot].x, pos[toe].z - pos[foot].z), drop = pos[foot].y - pos[toe].y, far = Math.hypot(flat, drop), lift = Math.max(0, Math.min(lacks / share, far * .9 - drop)) * much, turn = Math.asin((drop + lift) / far) - Math.asin(drop / far);
      const keep = quat[foot].clone(), last = quat[toe].clone(); contact.moveEnd(contact.legs[i], SIDE.set(0, lift, 0)); contact.solve(this.rig.root.position);
      A.set(1, 0, 0).applyQuaternion(keep); A.y = 0; Q.setFromAxisAngle(A.normalize(), turn).multiply(keep); // the heel goes up about the ball of the foot
      bones[foot].quaternion.copy(quat[contact.legs[i].fore]).conjugate().multiply(Q); bones[toe].quaternion.copy(Q).conjugate().multiply(last);
      contact.solve(this.rig.root.position);
    });
  }
  seated({id, time, clip}) { return /^sit-(fe)?male|^drive/.test(id) ? 1 : Math.min(1, Math.max(0, (time / clip.duration - .3) / .4)); }
}

export class Body {
  /** repertoire: light.js. Shared by all bodies. bench: height of the seat one sits on; seat: what is around it, {back, rests} as in core/seats.js, or in a car {wheel}: see onWheel() in lap.js, from the soles, null for whoever does not drive; and `shift`, metres to the left and ahead that one sits off its middle. */
  constructor(library, repertoire, {textures = null} = {}) {
    Object.assign(this, {library, repertoire, holder: new THREE.Group(), full: new Map(), look: 0, tilt: 0, bench: null, seat: null, feet: new Feet(), floor: null, x: 0, y: 0, z: 0, heading: 0, wait: null});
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

  /** The seat as skirts want it, seen from the person: its middle, and which way it looks. */
  seatHere() {
    const {shift: [aside, ahead] = [0, 0], rests} = this.seat ?? {}, cos = Math.cos(this.heading), sin = Math.sin(this.heading), swing = rests?.some(r => r.thick);
    return {x: -aside * cos - ahead * sin, y: this.bench, z: aside * sin - ahead * cos, width: swing ? .66 : 1.6, depth: swing ? .2 : .5, fall: .02, cos, sin, share: 1};
  }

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
  learn(ids = ['jog', 'run', 'sprint', 'walk-backwards', 'jump', 'crouch', 'crouch-walk', ...['sit-down', 'sit', 'stand-up', 'wave', 'talk', 'phone-call'].map(i => `${i}-${this.mover.sex}`), 'drive', 'dance', 'clap', 'cheer-fist', 'point']) {
    return Promise.all([this.repertoire.all(ids), ...ids.map(id => this.clip(id))]);
  }

  /** The engine's clip, without the furniture it would bring along. */
  clip(id) {
    if (!this.asked?.has(id)) (this.asked ??= new Map()).set(id, this.library.clip(id).then(raw => {
      const clip = steady(id, raw), props = clip.about.props?.filter(p => !FURNITURE.has(p.type)), own = clip.about.props?.length ? Object.assign(Object.create(Object.getPrototypeOf(clip)), clip, {about: {...clip.about, props}}) : clip;
      this.full.set(id, own);
      return own;
    }));
    return this.asked.get(id);
  }

  /** floor(x, z, reach), when the owner sets it: height of what one stands on there and that is not above `reach`. */
  place(x, y, z, heading) { Object.assign(this, {x, y, z, heading}); }

  update(dt) {
    const {mover, human, holder, strider, full} = this;
    if (!human.figure) return;
    strider.tracks = mover.update(dt).filter(t => full.has(t.id)).map(t => Object.assign(t, {clip: full.get(t.id)}));
    // Cloth and hair swing in a frame where the floor is at 0 and the person stays near the middle; the air moves past instead.
    M.makeRotationY(this.heading).multiply(T.makeRotationZ(-mover.lean)); if (mover.pitch) M.multiply(T.makeRotationX(mover.pitch));
    holder.matrixWorld.copy(M);
    if (this.bench) strider.sizeUp();
    human.update(dt);
    holder.matrixWorld.makeTranslation(this.x, this.y, this.z).multiply(M);
    holder.matrix.copy(holder.matrixWorld);
    human.group.updateMatrixWorld(true);
  }

  dispose() { this.human.dispose(); this.holder.removeFromParent(); }
}
const M = new THREE.Matrix4(), T = new THREE.Matrix4();

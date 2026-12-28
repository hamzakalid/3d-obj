// Gives people the things their movement needs: a chair under them, a phone or a tool in the
// hand. What a movement needs stands in its catalogue entry (`props`, see docs/DATA.md). Sizes
// and places come from the person at hand, by looking through the movement once when it begins.
import {Euler, MathUtils, Matrix4, Quaternion, Vector3} from 'three/webgpu';
import {CAN, SHAPES} from './prop-shapes.js';

const LOOKS = 24, FADE = .12; // poses looked at per movement; seconds to come and go within one
const FINGERS = ['index', 'middle', 'ring', 'pinky'], SIDES = {hand_r: 'right', hand_l: 'left'};
const GRAVITY = 9.8, FLIGHT = .7; // seconds a thrown thing is seen for
const PARTS = {
  seat: ['hips', 'left_leg', 'right_leg'], hips: ['hips'], trunk: ['hips', 'spine_1', 'spine_2', 'spine_3'], head: ['head'], shins: ['left_knee', 'right_knee'],
  arms: ['left', 'right'].flatMap(s => [`${s}_elbow`, `${s}_hand`, ...FINGERS.flatMap(f => [1, 2, 3].map(k => `${s}_hand_${f}_${k}`))])
};

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z), {clamp, smoothstep: soft, degToRad: rad} = MathUtils;
const A = V(), B = V(), C = V(), Q = new Quaternion(), M = new Matrix4();
const mean = list => list.reduce((sum, v) => sum.add(v), V()).divideScalar(list.length || 1);
const middle = list => [...list].sort((a, b) => a - b)[list.length >> 1];

/** The turn that takes +y to `y`, and +z as near to `z` as that allows. */
function facing(y, z, out = new Quaternion()) {
  const up = y.clone().normalize(), side = up.clone().cross(z).normalize();
  return out.setFromRotationMatrix(M.makeBasis(side, up, side.clone().cross(up)));
}
function meanTurn(list) {
  const sum = list[0].clone();
  for (const q of list.slice(1)) {
    const s = q.dot(sum) < 0 ? -1 : 1;
    sum.set(sum.x + s * q.x, sum.y + s * q.y, sum.z + s * q.z, sum.w + s * q.w);
  }
  return sum.normalize();
}

/** One movement as this person does it: where every bone is at LOOKS moments. */
class Study {
  constructor(human, clip) {
    const {player} = human, {contact} = player, {duration, meta} = clip;
    Object.assign(this, {human, clip, contact, rig: player.rig, floor: contact.sole});
    this.poses = contact.unchanged(() => Array.from({length: LOOKS}, (_, i) => {
      const share = i / (meta.loop ? LOOKS : LOOKS - 1);
      player.still(clip, share * duration);
      return {share, ...this.now(true), parts: Object.fromEntries(Object.entries(PARTS).map(([name, joints]) => [name, contact.outline(joints)]))};
    }));
  }

  /** The pose the person is in right now. */
  now(keep) {
    const {contact} = this;
    return keep ? {pos: contact.pos.map(p => p.clone()), quat: contact.quat.map(q => q.clone())} : contact;
  }

  during([from, to] = [0, 1]) {
    const inside = this.poses.filter(p => p.share >= from - 1e-6 && p.share <= to + 1e-6);
    return inside.length ? inside : [this.poses.reduce((a, b) => Math.abs(b.share - from) < Math.abs(a.share - from) ? b : a)];
  }

  bone(name) { return this.contact.at[name]; }
  toWorld(pose, bone, local, out = V()) { return out.copy(local).applyQuaternion(pose.quat[bone]).add(pose.pos[bone]); }
  toLocal(pose, bone, world, out = V()) { return out.copy(world).sub(pose.pos[bone]).applyQuaternion(Q.copy(pose.quat[bone]).conjugate()); }

  /** Points on the face, in the frame of the head: lips and right ear. */
  get face() {
    if (this.known) return this.known;
    const {vertices: P} = this.human, {rest} = this.rig, bone = n => A.fromArray(rest, this.bone(n) * 3).clone();
    const head = bone('head'), left = bone('left_eye'), right = bone('right_eye'), wide = left.distanceTo(right) / .061, eye = left.add(right).multiplyScalar(.5);
    const lips = V(0, 0, -1), ear = V();
    for (let v = 0; v < P.length; v += 3) {
      const x = P[v], y = P[v + 1], z = P[v + 2];
      if (Math.abs(x - eye.x) < .012 && Math.abs(y - eye.y + .072 * wide) < .008 && z > lips.z) lips.set(x, y, z);
      if (Math.abs(y - eye.y + .02) < .03 && z < eye.z - .04 && x < ear.x) ear.set(x, y, z);
    }
    return this.known = {lips: lips.sub(head), ear: ear.sub(head), wide};
  }
}

/** The shape of one hand over some poses, in the frame of its own bone. */
class Hand {
  constructor(study, side, poses) {
    const bone = this.bone = study.bone(`${side}_hand`), at = this.at = {};
    this.side = side;
    for (const f of ['thumb', ...FINGERS]) for (const k of [1, 2, 3, 4]) {
      const joint = study.bone(`${side}_hand_${f}_${k}`);
      at[`${f}_${k}`] = mean(poses.map(p => study.toLocal(p, bone, p.pos[joint])));
    }
    const row = this.row = k => mean(FINGERS.map(f => at[`${f}_${k}`].clone()));
    this.out = row(1).normalize();
    this.up = at.index_1.clone().sub(at.pinky_1).projectOnPlane(this.out).normalize(); // towards the thumb's side
    this.palm = side === 'right' ? this.up.clone().cross(this.out) : this.out.clone().cross(this.up);
    this.size = row(1).length() / .078;
    this.centre = mean([1, 2, 3, 4].map(row)); // of a closed fist
    this.axis = at.index_2.clone().add(at.index_3).sub(at.pinky_2).sub(at.pinky_3).normalize();
  }

  /** Where something `wide` lies between the thumb and the fingers so that both touch it. */
  grasp(wide) {
    const {at} = this, pads = mean(['index_3', 'middle_3', 'index_4', 'middle_4'].map(n => at[n].clone())), thumb = at.thumb_4.clone().lerp(at.thumb_3, .3);
    return pads.clone().add(thumb.sub(pads).setLength(wide / 2 + .009 * this.size));
  }
}

const lay = (p, y, z) => ({p: p.clone(), q: facing(y, z)});
const fist = h => lay(h.centre, h.axis, h.out);
/** How a hand holds things that do not simply stand in the fist. */
const HOLD = {
  /** Lies on the fingers, turned a little towards the eyes. */
  phone(h, {study, poses}) {
    const p = h.row(2).add(h.at.thumb_3).multiplyScalar(.5), eyes = mean(poses.map(pose => study.toLocal(pose, h.bone, pose.pos[study.bone('head')]))).sub(p).normalize();
    const n = h.palm.clone().normalize(), off = n.angleTo(eyes), look = off > .2 && off < 1.2 ? n.clone().lerp(eyes, .45).normalize() : n;
    const spot = lay(p, h.up.clone().addScaledVector(look, -h.up.dot(look)), look), back = Q.copy(spot.q).conjugate();
    let deep = -1;
    for (const f of FINGERS) for (const k of [1, 2, 3, 4]) {
      const at = h.at[`${f}_${k}`].clone().sub(p).applyQuaternion(back);
      if (Math.abs(at.x) < .034 && Math.abs(at.y) < .078) deep = Math.max(deep, at.z);
    }
    spot.p.addScaledVector(look, clamp(deep + .0085 * h.size, -.02, .035));
    return spot;
  },
  /** Held open at the foot of its spine, higher up than a phone. */
  book(h, about) {
    const spot = HOLD.phone(h, about);
    spot.p.add(V(0, .055, 0).applyQuaternion(spot.q));
    return spot;
  },
  cup: h => lay(h.grasp(.076), h.up, h.out),
  apple: h => lay(h.grasp(.074), h.up, h.out),
  ball: h => lay(h.grasp(.09), h.up, h.out),
  pen(h) {
    const tip = h.at.thumb_4.clone().add(h.at.index_4).multiplyScalar(.5);
    return lay(tip, h.at.index_1.clone().add(h.at.thumb_2).multiplyScalar(.5).sub(tip), h.out);
  },
  can(h, {rule}) {
    const {p, q} = lay(h.centre, h.out.clone().negate(), h.axis), tip = rad(rule.tip ?? 0);
    q.multiply(Q.setFromAxisAngle(V(1), tip));
    return {q, p: p.sub(A.set(0, CAN.y + CAN.r * Math.cos(tip), CAN.z - CAN.r * Math.sin(tip)).applyQuaternion(q))};
  },
  /** Points where it hits the drum when the hand is low. */
  stick(h, {study, poses}) {
    const drum = study.drum.clone().add(V(h.side === 'left' ? .035 : -.035)), low = [...poses].sort((a, b) => a.pos[h.bone].y - b.pos[h.bone].y)[poses.length >> 3];
    return lay(h.centre, study.toLocal(low, h.bone, drum).sub(h.centre), h.palm);
  }
};

/** In one hand: moves with its bone. */
function held(study, rule, poses) {
  const hand = new Hand(study, SIDES[rule.at], poses), {p, q} = (HOLD[rule.type] ?? fist)(hand, {study, rule, poses});
  return {object: SHAPES[rule.type](rule), parent: study.rig.bones[hand.bone], bone: hand.bone, hand, p, q};
}

/** A phone at the ear stays with the head, and the hand comes along. */
function atEar(study, rule, poses) {
  const hand = new Hand(study, SIDES[rule.at], poses), {ear, wide} = study.face, side = rule.at === 'hand_r' ? -1 : 1, head = study.bone('head');
  const q = facing(V(side * .08, .82, -.56), V(-side, -.02, .3)), p = V(-side * ear.x, ear.y, ear.z).add(V(side * .009, -.052 * wide, .042 * wide));
  const hold = hand.row(2).add(hand.at.thumb_3).multiplyScalar(.5);
  return {object: SHAPES.phone(rule), parent: study.rig.bones[head], bone: head, p, q,
    guide: (pose, push) => push.subVectors(study.toWorld(pose, head, p, A), study.toWorld(pose, hand.bone, hold, B)), side: hand.side};
}

/** Between two hands that share one handle: `far` is the hand nearer to the working end. */
function pole(study, rule, poses) {
  const [far, near] = (rule.far === 'hand_l' ? ['left', 'right'] : ['right', 'left']).map(side => new Hand(study, side, poses));
  const line = (pose, out) => study.toWorld(pose, far.bone, far.centre, out).sub(study.toWorld(pose, near.bone, near.centre, B));
  const along = (pose, hand, out) => out.copy(hand.axis).applyQuaternion(pose.quat[hand.bone]);
  for (const hand of [far, near]) hand.sign = Math.sign(poses.reduce((sum, pose) => sum + line(pose, C).normalize().dot(along(pose, hand, V())), 0)) || 1;
  const y = V(), z = V(), d = V(), at = V(), turn = new Quaternion();
  let aimed = false;
  const aim = pose => {
    line(pose, d);
    const gap = d.length();
    y.copy(d).multiplyScalar(2.5 * soft(gap, .04, .2) / Math.max(gap, .01));
    for (const hand of [far, near]) y.addScaledVector(along(pose, hand, A), hand.sign);
    y.normalize();
    facing(y, z.copy(far.out).applyQuaternion(pose.quat[far.bone]), turn);
    study.toWorld(pose, far.bone, far.centre, at);
  };
  return {object: SHAPES[rule.type](rule), p: V(), q: new Quaternion(), side: near.side,
    guide(pose, push) { // the handle follows the far hand, the near hand follows the handle
      aim(pose);
      aimed = true;
      push.copy(d).addScaledVector(y, -d.dot(y));
    },
    place(pose, p, q) {
      if (!aimed) aim(pose);
      aimed = false;
      p.copy(at);
      q.copy(turn);
    }
  };
}

/** How far forward a body reaches between two heights. */
function front(poses, part, low, high) {
  let most = -1e3;
  for (const {parts} of poses) for (let i = 0, P = parts[part]; i < P.length; i += 3) if (P[i + 1] > low && P[i + 1] < high) most = Math.max(most, P[i + 2]);
  return most;
}

const BOTH = {
  parcel(study, rule, poses) {
    const hands = ['left', 'right'].map(side => new Hand(study, side, poses)), spot = hands.map(h => h.centre.clone().addScaledVector(h.palm, .012 * h.size));
    const place = (pose, out) => hands.map((h, i) => study.toWorld(pose, h.bone, spot[i], out[i]));
    const width = clamp(mean(poses.map(p => { const [l, r] = place(p, [V(), V()]); return V(l.distanceTo(r)); })).x + .05, .2, .6), depth = .28, height = .22;
    const ends = [V(), V()], belly = front(poses, 'trunk', .4, 1.3);
    const ahead = Math.max(0, belly + depth / 2 + .015 - mean(poses.map(p => mean(place(p, [V(), V()])))).z);
    const between = (pose, p, q) => {
      const [l, r] = place(pose, ends);
      p.addVectors(l, r).multiplyScalar(.5);
      A.subVectors(l, r).setY(0);
      facing(V(0, 1, 0), A.set(-A.z, 0, A.x), q);
      p.addScaledVector(A.normalize(), ahead);
      p.y = Math.max(study.floor, p.y);
    };
    if (!rule.waits) return {object: SHAPES.parcel({width, depth, height}), p: V(), q: new Quaternion(), place: between};
    // Stands on the floor until the hands take it.
    const ground = V(), turn = new Quaternion(), {duration} = study.clip;
    between(study.during([rule.waits, rule.waits])[0], ground, turn);
    ground.y = study.floor;
    return {object: SHAPES.parcel({width, depth, height}), p: V(), q: new Quaternion(), place(pose, p, q, time) {
      between(pose, p, q);
      const free = 1 - soft(time / duration, rule.waits, rule.waits + .12);
      p.lerp(ground, free);
      q.slerp(turn, free);
    }};
  },

  /** Lies against the belly; the hands find the strings. */
  guitar(study, rule, poses) {
    const left = new Hand(study, 'left', poses), right = new Hand(study, 'right', poses), bone = study.bone('spine_1');
    const mid = (hand, local) => mean(poses.map(p => study.toWorld(p, hand.bone, local)));
    const strum = mid(right, right.row(4)), neck = mid(left, left.row(2).add(left.at.thumb_3).multiplyScalar(.5));
    const high = Math.max(strum.y, neck.y) + .1, out = front(poses, 'trunk', strum.y - .15, high) + .012;
    const y = neck.clone().sub(strum), z = V(-.12, .16, 1);
    y.z = Math.max(-.05, Math.min(.12, y.z));
    const q = facing(y, z), axis = V(0, 1, 0).applyQuaternion(q), face = V(0, 0, 1).applyQuaternion(q), p = strum.clone().addScaledVector(axis, .02);
    p.addScaledVector(face, (out + .045 - p.z) / face.z);
    const turn = meanTurn(poses.map(pose => pose.quat[bone])).conjugate(), at = mean(poses.map(pose => pose.pos[bone].clone()));
    const local = p.clone().sub(at).applyQuaternion(turn), own = turn.clone().multiply(q);
    const across = V(), here = V(), ownTurn = new Quaternion();
    /** Moves a hand to the strings: `up` above them, as far along as it is, `side` keeps it on the neck. */
    const touch = (hand, spot, up, side) => (pose, push) => {
      ownTurn.copy(pose.quat[bone]).multiply(own).conjugate();
      study.toWorld(pose, hand.bone, spot, here).sub(study.toWorld(pose, bone, local, A)).applyQuaternion(ownTurn);
      across.set(side ? -here.x : 0, 0, up - here.z);
      push.copy(across).applyQuaternion(ownTurn.conjugate());
    };
    return {object: SHAPES.guitar(), parent: study.rig.bones[bone], bone, p: local, q: own, guides: [
      {side: 'right', guide: touch(right, right.row(4), .066, false)},
      {side: 'left', guide: touch(left, left.row(2).add(left.at.thumb_3).multiplyScalar(.5), .034, true)}
    ]};
  },

  /** Stays where it is while the hands climb along it. */
  rope(study, rule, poses) {
    const hands = ['left', 'right'].map(side => new Hand(study, side, poses)), points = poses.flatMap(p => hands.map(h => study.toWorld(p, h.bone, h.centre)));
    const p = mean(points.map(x => x.clone())), y = V(0, .06, 1);
    return {object: SHAPES.rope(rule), parent: study.human.group, p, q: facing(y, V(0, 1, 0)), guides: hands.map(h => ({side: h.side, guide(pose, push) {
      push.subVectors(p, study.toWorld(pose, h.bone, h.centre, A));
      push.addScaledVector(B.copy(y).normalize(), -push.dot(B)).multiplyScalar(.8);
    }}))};
  }
};

/** Height, depth and width of a seat that fits under somebody, seen in the poses in which they sit. */
export function seatFor(poses, floor, {give = .012} = {}) {
  const reach = (part, k, pick) => poses.map(({parts}) => pick(...parts[part].filter((_, i) => i % 3 === k)));
  const back = middle(reach('hips', 2, Math.min)) - .015, calves = middle(reach('shins', 2, Math.min));
  const wide = middle(reach('hips', 0, Math.max)) - middle(reach('hips', 0, Math.min)), x = middle(reach('hips', 0, Math.max)) - wide / 2;
  const front = clamp(calves - .03, back + .3, back + .46);
  const top = middle(poses.map(({parts: {seat: P}}) => {
    let low = 1e3;
    for (let i = 0; i < P.length; i += 3) if (P[i + 2] > back && P[i + 2] < front) low = Math.min(low, P[i + 1]);
    return low;
  })) + give;
  return {x, z: (back + front) / 2, seat: top - floor, width: clamp(wide + .06, .42, .8), depth: front - back};
}

/** How high the legs of somebody sitting reach. */
const knees = poses => Math.max(...poses.flatMap(({parts: {seat: P}}) => Array.from({length: P.length / 3}, (_, i) => (P[i * 3 + 2] > .15 ? P[i * 3 + 1] : -1))));

const FLOOR = {
  chair(study, rule, poses) {
    const {x, z, ...size} = seatFor(poses, study.floor), rear = z - size.depth / 2, y0 = study.floor + size.seat;
    // The back leans as the person does, and touches where they reach furthest.
    const points = poses.flatMap(({parts: {trunk: P}}) => Array.from({length: P.length / 3}, (_, i) => [P[i * 3 + 1] - y0, P[i * 3 + 2]])).filter(([y]) => y > .02);
    const low = Math.min(...points.filter(([y]) => y < .2).map(p => p[1])), high = Math.min(...points.filter(([y]) => y > .25 && y < .5).map(p => p[1]));
    const lean = clamp(Math.atan2(low - high, .28), .08, .3), gap = Math.max(...points.filter(([y]) => y < .5).map(([y, at]) => rear - Math.sin(lean) * y - at));
    const slack = clamp(gap + .015, -.06, .12);
    return {object: SHAPES.chair({...size, depth: size.depth + slack, back: clamp(size.seat * .95, .34, .46), lean}), p: V(x, study.floor, z - slack / 2), q: new Quaternion()};
  },
  stool(study, rule, poses) {
    const {x, z, seat, width} = seatFor(poses, study.floor);
    return {object: SHAPES.stool({seat, width: Math.min(.5, width * .86)}), p: V(x, study.floor, z), q: new Quaternion()};
  },
  /** Under the hands and in front of the belly. */
  table(study, rule, poses) {
    const low = middle(poses.map(({parts: {arms: P}}) => { let y = 1e3; for (let i = 1; i < P.length; i += 3) y = Math.min(y, P[i]); return y; }));
    const top = Math.max(low - .002, rule.over ? knees(poses) + .035 : 0), near = front(poses, 'trunk', top - .12, top + .12) + .02;
    study.top = top;
    return {object: SHAPES.table({height: top - study.floor, width: rule.width, depth: rule.depth}), p: V(0, study.floor, near), q: new Quaternion()};
  },
  paper(study, rule, poses) {
    const hand = study.bone('right_hand_middle_4'), p = mean(poses.map(pose => pose.pos[hand].clone()));
    return {object: SHAPES.paper(), p: p.setY(study.top).add(V(.04, 0, .03)), q: new Quaternion().setFromAxisAngle(V(0, 1, 0), .16)};
  },
  /** The bar is at the height of the hands, and far enough away for the face. */
  trolley(study, rule, poses) {
    const spots = [['left', study.bone('left_hand_middle_1')], ['right', study.bone('right_hand_middle_1')]], palms = poses.flatMap(p => spots.map(([, bone]) => p.pos[bone].clone()));
    const palm = mean(palms.map(t => t.clone())), height = palm.y - study.floor;
    const near = Math.max(front(poses, 'head', 0, 3) + .02, ...palms.map(t => t.z + .035));
    const toes = Math.max(...poses.flatMap(p => ['left_foot', 'right_foot'].map(foot => p.pos[study.bone(foot)].z))) + .2;
    return {object: SHAPES.trolley({height, reach: Math.max(.08, toes - near)}), p: V(palm.x, study.floor, near + .016), q: new Quaternion(),
      guides: spots.map(([side, bone]) => ({side, guide: (pose, push) => push.set(0, 0, near - .035 - pose.pos[bone].z)}))};
  },
  drum(study, rule, poses) {
    const hands = Object.values(SIDES).map(side => { const h = new Hand(study, side, poses); return mean(poses.map(pose => study.toWorld(pose, h.bone, h.centre))); });
    const p = mean(hands).add(V(0, 0, .24)), height = Math.max(p.y - study.floor - .06, knees(poses) - study.floor + .15);
    p.y = study.floor;
    study.drum = p.clone().setY(study.floor + height);
    return {object: SHAPES.drum({height}), p, q: new Quaternion()};
  },
  wheel(study, rule, poses) {
    const [l, r] = ['left', 'right'].map(side => { const h = new Hand(study, side, poses); return mean(poses.map(p => study.toWorld(p, h.bone, h.centre))); });
    const hub = l.clone().add(r).multiplyScalar(.5), tilt = .42;
    return {object: SHAPES.wheel({radius: Math.max(.15, l.distanceTo(r) / 2), height: hub.y - study.floor, tilt}), p: hub, q: new Quaternion().setFromAxisAngle(V(1, 0, 0), tilt)};
  }
};

const OTHERS = {
  shield(study, rule, poses) {
    const bone = study.bone('left_elbow'), wrist = mean(poses.map(p => study.toLocal(p, bone, p.pos[study.bone('left_hand')]))), along = wrist.clone().normalize();
    const out = mean(poses.map(p => V(0, .05, 1).applyQuaternion(p.quat[bone].clone().conjugate()))).projectOnPlane(along).normalize();
    const up = mean(poses.map(p => V(0, 1, 0).applyQuaternion(p.quat[bone].clone().conjugate())));
    const q = facing(up.addScaledVector(out, -up.dot(out)), out);
    return {object: SHAPES.shield({size: new Hand(study, 'left', poses).size}), parent: study.rig.bones[bone], bone, p: wrist.multiplyScalar(.62).addScaledVector(out, .062), q};
  },
  /** The string bends to the drawing hand from `draw[0]` to `draw[1]`. */
  bow(study, rule, poses) {
    const drawing = study.during(rule.draw), bow = held(study, rule, drawing), other = new Hand(study, 'right', drawing), strings = bow.object.children.filter(c => c.userData.from);
    const nock = other.at.thumb_4.clone().add(other.at.index_3).multiplyScalar(.5), rest = V(0, 0, -.168), at = V();
    // Upright while the arrow points away.
    bow.q = meanTurn(drawing.map(pose => {
      const ahead = study.toWorld(pose, bow.bone, bow.p).sub(study.toWorld(pose, other.bone, nock)).normalize();
      const up = V(-.12, 1, 0);
      return pose.quat[bow.bone].clone().conjugate().multiply(facing(up.addScaledVector(ahead, -up.dot(ahead)), ahead));
    }));
    const own = bow.q.clone().conjugate(), [start, end] = rule.draw;
    bow.moving = strings;
    bow.each = (pose, share) => {
      const drawn = soft(share, start, start + .05) * (1 - soft(share, end, end + .01));
      study.toLocal(pose, bow.bone, study.toWorld(pose, other.bone, nock, A), at).sub(bow.p).applyQuaternion(own);
      at.lerp(rest, 1 - drawn);
      for (const s of strings) {
        const {from} = s.userData;
        s.position.copy(from);
        A.subVectors(at, from);
        s.scale.set(1, A.length(), 1);
        s.quaternion.setFromUnitVectors(B.set(0, 1, 0), A.normalize());
      }
    };
    return bow;
  },
  arrow(study, rule, poses) {
    const pull = new Hand(study, 'right', poses), grip = new Hand(study, 'left', poses), nock = pull.at.thumb_4.clone().add(pull.at.index_3).multiplyScalar(.5);
    const rest = grip.centre.clone().addScaledVector(grip.axis, .035), d = V();
    return {object: SHAPES.arrow(), parent: study.human.group, p: V(), q: new Quaternion(), place(pose, p, q) {
      study.toWorld(pose, pull.bone, nock, p);
      facing(study.toWorld(pose, grip.bone, rest, d).sub(p), V(0, 0, 1), q);
    }};
  }
};

/** Lets go at the end of the rule's time: from there on it flies, whatever the hand does. */
function thrown(study, rule, thing) {
  const {clip, human} = study, end = rule.to * clip.duration, dt = 1 / 24;
  const at = time => study.contact.unchanged(() => {
    human.player.still(clip, time);
    const pose = study.now();
    return {p: study.toWorld(pose, thing.bone, thing.p), q: pose.quat[thing.bone].clone().multiply(thing.q)};
  });
  const last = at(end), speed = last.p.clone().sub(at(end - 2 * dt).p).divideScalar(2 * dt);
  speed.set(speed.x * .3, Math.max(speed.y, .12 * speed.length()), Math.abs(speed.z)).setLength(7);
  const {bone, p: own, q: turn} = thing;
  return {...thing, parent: human.group, bone: null, p: V(), q: new Quaternion(), last: FLIGHT, place(pose, p, q, time) {
    const t = time - end;
    if (t < 0) {
      study.toWorld(pose, bone, own, p);
      q.copy(pose.quat[bone]).multiply(turn);
      return;
    }
    p.copy(last.p).addScaledVector(speed, t);
    p.y -= GRAVITY / 2 * t * t;
    q.copy(last.q);
    if (rule.type === 'spear') q.slerp(Q.setFromUnitVectors(B.set(0, 1, 0), A.copy(speed).setY(speed.y - GRAVITY * t).normalize()), Math.min(1, t * 10));
  }};
}

/** Brings the held thing to the lips when the movement means to. */
function toMouth(study, rule, thing, poses) {
  const {lips} = study.face, head = study.bone('head'), {bone, p, q} = thing, top = {cup: .068, apple: 0, microphone: .083}[rule.type] ?? 0;
  const wide = {cup: .034, apple: .036, microphone: .04}[rule.type] ?? 0, up = V(), gap = V();
  const goal = rule.type === 'microphone' ? lips.clone().add(V(0, -.032, .012)) : lips; // below the lips, so they can be seen
  const miss = (pose, out) => {
    up.set(0, 1, 0).applyQuaternion(q).applyQuaternion(pose.quat[bone]);
    study.toWorld(pose, bone, p, gap).addScaledVector(up, top);
    study.toWorld(pose, head, goal, out).sub(gap); // from the middle of the rim to the lips
    A.copy(out);
    if (rule.type === 'cup') A.addScaledVector(up, -A.dot(up));
    return out.addScaledVector(A.normalize(), -wide);
  };
  const nearest = Math.min(...poses.map(pose => miss(pose, C).length()));
  return {...thing, side: SIDES[rule.at], guide(pose, push) {
    miss(pose, push);
    push.multiplyScalar(1 - soft(push.length(), nearest + .03, nearest + .2));
  }};
}

/** Builds one thing and works out where it belongs. */
function make(study, rule) {
  const poses = study.during(rule.fit ?? [rule.from ?? rule.waits ?? 0, rule.to ?? 1]);
  const kind = rule.at === 'floor' ? FLOOR[rule.type] : rule.touch === 'ear' ? atEar : OTHERS[rule.type] ?? (rule.at === 'both' ? BOTH[rule.type] ?? pole : held);
  let thing = {parent: study.human.group, ...kind(study, rule, poses)};
  if (rule.turn) thing.q.multiply(Q.setFromEuler(new Euler(...rule.turn.map(rad))));
  if (rule.touch === 'mouth') thing = toMouth(study, rule, thing, poses);
  if (rule.flies) thing = thrown(study, rule, thing);
  const {object} = thing, materials = [], casters = [];
  object.name = rule.type;
  object.traverse(o => {
    if (!o.isMesh) return;
    // Always drawn among the see-through things: switching would build the shader anew just when it shows.
    o.material.transparent = true;
    materials.push(o.material);
    casters.push(o);
  });
  thing.parent.add(object);
  object.position.copy(thing.p);
  object.quaternion.copy(thing.q);
  const guides = thing.guides ?? (thing.guide ? [{side: thing.side, guide: thing.guide}] : []);
  return {...thing, guides, materials, casters, share: 0, duration: study.clip.duration, key: `${rule.type} ${rule.at}`, from: (rule.from ?? 0) * study.clip.duration, to: (rule.to ?? 1) * study.clip.duration + (thing.last ?? 0)};
}

export class Props {
  constructor(human) {
    this.human = human;
    this.sets = new Map(); // clip -> its things
    this.keep = false; // for recording several movements one after the other
  }

  /** Call before posing the body: gets out what movements that just began need, and clears the rest away. */
  prepare() {
    const {player, spec} = this.human;
    if (this.contact !== player.contact) this.clear(); // somebody else
    this.contact = player.contact;
    const wanted = new Set(spec.props === false ? [] : player.tracks.map(t => t.clip).filter(c => c.about.props?.length));
    for (const clip of this.sets.keys()) if (!wanted.has(clip) && !this.keep) this.drop(clip);
    for (const clip of wanted) {
      if (this.sets.has(clip)) continue;
      const study = new Study(this.human, clip);
      study.things = clip.about.props.map(rule => make(study, rule));
      this.sets.set(clip, study);
    }
  }

  /** Call after posing the body: brings hands to things and things to hands. */
  update() {
    const {player} = this.human, {contact, rig} = player;
    if (!this.sets.size) return;
    const total = player.tracks.reduce((sum, t) => sum + t.weight, 0) || 1, shown = new Map();
    for (const [clip, {things}] of this.sets) for (const thing of things) {
      const own = player.tracks.filter(t => t.clip === clip).sort((a, b) => b.weight - a.weight), {from, to, duration} = thing;
      thing.weight = own.reduce((sum, t) => sum + t.weight, 0) / total;
      if (!own.length) continue;
      const time = thing.time = clip.meta.loop ? ((own[0].time % duration) + duration) % duration : clamp(own[0].time, 0, duration);
      thing.share = (from > 0 ? soft(time, from - FADE, from) : 1) * (to < duration ? 1 - soft(time, to, to + FADE) : 1);
      // Beginning anew, a thing that was carried away is not whisked back in sight of all.
      if (own.length > 1 && thing.place) thing.share *= (own[0].weight - own[1].weight) / (own[0].weight + own[1].weight);
      if (thing.weight) shown.set(thing.key, [...shown.get(thing.key) ?? [], thing]);
    }
    contact.solve(rig.root.position);
    let moved = false;
    for (const thing of shown.values()) for (const {guides, weight, share} of thing) for (const {side, guide} of guides) {
      if (!share) continue;
      guide(contact, C);
      contact.moveHand(side, C.clampLength(0, .12).multiplyScalar(weight * share));
      moved = true;
    }
    if (moved) {
      rig.updateTwist();
      contact.solve(rig.root.position);
    }
    for (const {things} of this.sets.values()) for (const thing of things) this.show(thing, thing.weight * thing.share);
    // The same chair for the next movement: it slides over instead of fading out and in.
    for (const same of shown.values()) {
      if (same.length < 2) continue;
      const next = same.at(-1), last = same.at(-2), k = next.weight / (next.weight + last.weight);
      if (next.object.parent !== last.object.parent) continue;
      next.object.position.lerpVectors(last.object.position, next.object.position, k);
      next.object.quaternion.copy(last.object.quaternion.clone().slerp(next.object.quaternion, k));
      this.fade(next, Math.max(next.share, last.share));
      this.fade(last, 0);
    }
  }

  show(thing, amount) {
    const {contact} = this.human.player, {object, time} = thing;
    if (amount && thing.place) thing.place(contact, object.position, object.quaternion, time);
    if (amount) thing.each?.(contact, time / thing.duration);
    this.fade(thing, amount);
  }

  fade({object, materials, casters}, amount) {
    const solid = amount * amount * (3 - 2 * amount);
    object.visible = amount > .01;
    for (const m of materials) m.opacity = solid;
    for (const mesh of casters) mesh.castShadow = amount > .5;
  }

  drop(clip) {
    for (const {object, materials} of this.sets.get(clip).things) {
      object.removeFromParent();
      object.traverse(o => o.geometry?.dispose());
      materials.forEach(m => m.dispose());
    }
    this.sets.delete(clip);
  }

  /** What stands or moves for one movement: each thing, and the parts of it that move by themselves. */
  of(clip) { return (this.sets.get(clip)?.things ?? []).map(({object, moving = [], share}) => ({object, moving, share})); }

  /** Forgets everything, for a body of another shape. */
  clear() { for (const clip of [...this.sets.keys()]) this.drop(clip); }
}

// Gives people the things their movement needs: a chair under them, a phone or a tool in the
// hand. What a movement needs stands in its catalogue entry (`props`, see docs/DATA.md). Sizes
// and places come from the person at hand, by looking through the movement once when it begins.
import {Box3, Euler, MathUtils, Matrix4, Quaternion, Vector3} from 'three/webgpu';
import {Palm} from './grip.js';
import {BOOK, CAN, KNOB, NECK, SHAPES, backrest, ropeEnd} from './prop-shapes.js';

const LOOKS = 24, REACH = .3, FADE = .12; // poses looked at per movement; how far a hand is moved at most; seconds to come and go within one
const FINGERS = ['index', 'middle', 'ring', 'pinky'], SIDES = {hand_r: 'right', hand_l: 'left'};
const GRAVITY = 9.8, FLIGHT = .7, DRAW = .74; // seconds a thrown thing is seen for
const PARTS = {
  seat: ['hips', 'left_leg', 'right_leg'], hips: ['hips'], trunk: ['hips', 'spine_1', 'spine_2', 'spine_3'], head: ['head'], shins: ['left_knee', 'right_knee'],
  arms: ['left', 'right'].flatMap(s => [`${s}_elbow`, `${s}_hand`, ...FINGERS.flatMap(f => [1, 2, 3].map(k => `${s}_hand_${f}_${k}`))])
};

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z), {clamp, smoothstep: soft, degToRad: rad} = MathUtils;
const A = V(), B = V(), C = V(), Q = new Quaternion(), M = new Matrix4();
const ONE = new Quaternion(), T = new Quaternion();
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

const PALMS = new WeakMap(); // Contact, which is made anew for every body -> its two palms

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

  /** Every frame in a share of the movement, for what must meet exactly. */
  frames([from, to] = [0, 1]) {
    const {contact, clip: {duration, meta}, human: {player}} = this, last = duration * meta.fps;
    return contact.unchanged(() => Array.from({length: Math.floor(last * to) - Math.ceil(last * from) + 1}, (_, i) => {
      const time = (Math.ceil(last * from) + i) / meta.fps;
      player.still(this.clip, time);
      return {time, ...this.now(true)};
    }));
  }

  bone(name) { return this.contact.at[name]; }
  palm(side) {
    const known = PALMS.get(this.contact) ?? PALMS.set(this.contact, {}).get(this.contact);
    return known[side] ??= new Palm(this.rig, this.human.vertices, side);
  }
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

/** The hand that holds something, over some poses, in the frame of its own bone. */
class Hand {
  constructor(study, side, poses) {
    const bone = this.bone = study.bone(`${side}_hand`), at = this.at = {};
    this.side = side;
    this.fore = study.bone(`${side}_elbow`);
    this.shape = study.palm(side);
    for (const f of ['thumb', ...FINGERS]) for (const k of [1, 2, 3, 4]) {
      const joint = study.bone(`${side}_hand_${f}_${k}`);
      at[`${f}_${k}`] = mean(poses.map(p => study.toLocal(p, bone, p.pos[joint])));
    }
    const row = this.row = k => mean(FINGERS.map(f => at[`${f}_${k}`].clone()));
    const {out, up, normal} = this.shape;
    Object.assign(this, {out, up, palm: normal});
    this.size = row(1).length() / .078;
    this.centre = mean([1, 2, 3, 4].map(row)); // of a closed fist
    this.axis = at.index_2.clone().add(at.index_3).sub(at.pinky_2).sub(at.pinky_3).normalize();
  }
}

// What the hand closes around (see grip.js), and where that lies from the knuckles, on a hand of usual size.
const GRIP = {
  sword: {body: ['bar', .0135]}, greatsword: {body: ['bar', .0135]}, axe: {body: ['bar', .0142]}, hammer: {body: ['bar', .0125]}, pickaxe: {body: ['bar', .0142]},
  shovel: {body: ['bar', .0145]}, club: {body: ['bar', .012]}, rod: {body: ['bar', .0125]}, staff: {body: ['bar', .0163]}, spear: {body: ['bar', .0125]},
  bow: {body: ['bar', .0165]}, stick: {body: ['bar', .0068]}, microphone: {body: ['bar', .0135]}, can: {body: ['bar', .0095]}, wrench: {body: ['bar', .0085]},
  rope: {body: ['bar', .013]}, trolley: {body: ['bar', .0165]}, wheel: {body: ['bar', .0145]}, strap: {body: ['bar', .011]},
  cup: {body: ['bar', .0365], out: .022}, apple: {body: ['ball', .036], out: .014, up: .012}, ball: {body: ['ball', .045], out: .016, up: .01},
  knob: {body: ['ball', KNOB.r], out: .012, up: .01}, rung: {body: ['bar', .0125]},
  side: {body: ['slab', [.2, .2, .01]], out: .02, flat: true}, // of a box
  neck: {body: ['slab', [.0245, .3, NECK.deep]], out: .014, thumb: V(-.008, .012, -.022)},
  phone: {body: ['slab', [.036, .0745, .0043]], out: .028, flat: true, thumb: V(-.006, -.012, .014)},
  book: {body: ['open', [BOOK.width, BOOK.height / 2, .0035]], along: .086, flat: true, thumb: V(-.006, -.088, .026)}
};
/** Closes a hand around something that runs along `y` in its frame: {p, q} of the thing there, and `turns` of the fingers. */
function close(hand, type, y = hand.axis, [least, most] = [-.2, .6], thumb = GRIP[type].thumb) {
  const {body, out = .004, up = 0, along: far = 0, flat} = GRIP[type], {shape} = hand, tilt = clamp(Math.atan2(y.dot(shape.out), y.dot(shape.up)), least, most);
  const along = shape.up.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(shape.out, Math.sin(tilt));
  return shape.hold(body, {q: facing(along, flat ? shape.normal : shape.out), out: out * shape.size + far * Math.sin(tilt), up: up * shape.size + far * Math.cos(tilt),
    goal: thumb && ((p, q) => thumb.clone().applyQuaternion(q).add(p))});
}

/** A hand that is ready to close around a bar: `grip` as from close(), `y` along the bar towards the thumb. */
function ready(study, side, poses, type, y) {
  const hand = new Hand(study, side, poses);
  hand.grip = close(hand, type, y);
  hand.y = V(0, 1, 0).applyQuaternion(hand.grip.q);
  return hand;
}

const lay = (p, y, z) => ({p: p.clone(), q: facing(y, z)});
/** Which way on what is held, in the frame of the hand, looks upright to the eyes above it. */
const readable = (h, {study, poses}) => mean(poses.map(pose => {
  const head = study.bone('head'), palm = h.palm.clone().applyQuaternion(pose.quat[h.bone]), see = pose.pos[h.bone].clone().sub(study.toWorld(pose, head, study.face.lips)).normalize();
  const up = V(0, 1).applyQuaternion(pose.quat[head]).projectOnPlane(see), way = see.cross(up).cross(palm).normalize();
  return way.multiplyScalar(Math.sign(way.dot(up))).applyQuaternion(Q.copy(pose.quat[h.bone]).conjugate());
}));
/** Things that do not simply stand in the fist. */
const HOLD = {
  pen(h) {
    const tip = h.at.thumb_4.clone().add(h.at.index_4).multiplyScalar(.5);
    return lay(tip, h.at.index_1.clone().add(h.at.thumb_2).multiplyScalar(.5).sub(tip), h.out);
  },
  can(h, {rule}) {
    const grip = close(h, 'can', h.up), tip = rad(rule.tip ?? 0), q = facing(h.out.clone().negate(), V(0, 1, 0).applyQuaternion(grip.q));
    q.multiply(Q.setFromAxisAngle(V(1), tip));
    return {...grip, q, p: grip.p.sub(A.set(0, CAN.y + CAN.r * Math.cos(tip), CAN.z - CAN.r * Math.sin(tip)).applyQuaternion(q))};
  }
};

/** What `push` moves a hand by to bring the spot `local` of its frame to `spot`, while `turn` turns it. */
const bring = (pose, bone, local, spot, turn, push) =>
  push.copy(spot).sub(pose.pos[bone]).sub(A.copy(local).applyQuaternion(pose.quat[bone]).applyQuaternion(turn));

/** The turn that brings direction `from` to `to`, but no further than `most`. */
function swing(from, to, most, out) {
  out.setFromUnitVectors(from, to);
  const angle = 2 * Math.acos(Math.min(1, out.w));
  return angle > most ? out.slerp(ONE, 1 - most / angle) : out;
}

/** Brings a ready hand to a bar that runs through `spot` along `way`; `bend` is how far the wrist may bend around that bar. */
function seize(pose, hand, spot, way, push, turn, bend) {
  swing(C.copy(hand.y).applyQuaternion(pose.quat[hand.bone]), way, 1.2, turn);
  if (bend) {
    const arm = A.copy(spot).sub(pose.pos[hand.fore]).projectOnPlane(way).normalize(), out = B.copy(hand.out).applyQuaternion(pose.quat[hand.bone]).applyQuaternion(turn).projectOnPlane(way).normalize();
    const angle = Math.atan2(C.crossVectors(out, arm).dot(way), out.dot(arm));
    turn.premultiply(Q.setFromAxisAngle(way, angle - clamp(angle, -bend, bend)));
  }
  bring(pose, hand.bone, hand.grip.p, spot, turn, push);
}
const closed = hands => hands.map(({side, grip}) => ({side, turns: grip.turns}));

const DIGS = new Set(['shovel', 'pickaxe', 'club']); // these may go into the ground
const STEPS = 20;
/** The middle of a thing from its low end (y) to its high one, how thick it is, and what height it stays above. */
function extent(object) {
  const box = new Box3(), points = [];
  object.updateWorldMatrix(true, true);
  object.traverse(({isMesh, geometry, matrixWorld, parent}) => {
    if (!isMesh || parent.userData.from) return; // strings do not count
    const {position} = geometry.attributes;
    for (let i = 0; i < position.count; i++) points.push(V().fromBufferAttribute(position, i).applyMatrix4(matrixWorld));
  });
  const {min, max} = box.setFromPoints(points), long = max.y - min.y, line = Array.from({length: STEPS + 1}, () => []);
  for (const point of points) line[Math.round((point.y - min.y) / long * STEPS)].push(point);
  const known = line.map((all, i) => all.length && [i, mean(all)]).filter(Boolean);
  const core = line.map((_, i) => {
    const next = known.findIndex(([k]) => k >= i), [k1, b] = known[next], [k0, a] = known[Math.max(0, next - 1)];
    return a.clone().lerp(b, k1 > k0 ? (i - k0) / (k1 - k0) : 1).setY(min.y + long * i / STEPS);
  });
  return {low: min.y, high: max.y, core, wide: clamp(Math.min(max.x - min.x, max.z - min.z) / 2, .012, .03), ground: DIGS.has(object.name) ? -1e3 : undefined};
}

/** Turns a held thing round `at`, or shifts it (always when `stiff`), until none of it is inside the body or the floor. */
function dodge(contact, at, q, {core, wide, stiff, ground = contact.sole}, turn, shift) {
  const p = V(), arm = V(), way = V(), step = new Quaternion();
  turn.identity();
  shift.set(0, 0, 0);
  for (let pass = 0; pass < 8; pass++) {
    let deepest = .002, spot;
    for (const point of core) {
      p.copy(point).applyQuaternion(q).applyQuaternion(turn).add(at).add(shift);
      const inside = contact.depth(p, wide);
      if (inside > deepest) { deepest = inside; spot = point; way.copy(contact.way); }
      const under = ground + wide - p.y;
      if (under > deepest) { deepest = under; spot = point; way.set(0, 1, 0); }
    }
    if (deepest <= .002) return;
    const lever = spot.length(), axis = p.crossVectors(arm.copy(spot).applyQuaternion(q).applyQuaternion(turn), way), sine = axis.length() / lever;
    if (stiff || lever < .12 || sine < .2) shift.addScaledVector(way, Math.min(deepest, .04));
    else turn.premultiply(step.setFromAxisAngle(axis.normalize(), Math.min(.25, deepest / lever / sine)));
  }
}

const armOf = ({rest, at}, side) => {
  const [upper, fore, hand] = ['arm', 'elbow', 'hand'].map(joint => at[`${side}_${joint}`]), joint = i => V().fromArray(rest, i * 3);
  const U = joint(fore).sub(joint(upper)), F = joint(hand).sub(joint(fore));
  return {parent: at[`${side}_shoulder`], upper, fore, hand, a: U.length(), b: F.length(), hinge: U.cross(V(0, 0, 1)).normalize()};
};

/**
 * Brings a hand to `to`, facing as `turn` says, by bending elbow and shoulder. The elbow stays on the side where the
 * movement has it; with `anew` it hangs down, outside the body, whatever the arm was doing.
 */
function fetch(contact, rig, side, to, turn, share = 1, anew = false) {
  const {quat, pos} = contact, {parent, upper, fore, hand, a, b, hinge} = armOf(rig, side);
  const U = pos[fore].clone().sub(pos[upper]), F = pos[hand].clone().sub(pos[fore]), bent = C.crossVectors(U, F).length() / a / b, axis = hinge.clone().applyQuaternion(quat[upper]);
  axis.lerp(C.normalize(), soft(bent, .15, .45));
  const way = to.clone().sub(pos[upper]), far = clamp(way.length(), Math.abs(a - b) + .03, .99 * (a + b)), along = (a * a - b * b + far * far) / (2 * far), off = Math.sqrt(Math.max(0, a * a - along * along));
  const hang = V(side === 'left' ? 1.2 : -1.2, -1, 0).projectOnPlane(way.normalize()).normalize(), first = V();
  if (!anew) {
    const was = A.addVectors(U, F).normalize();
    hang.lerp(B.copy(U).projectOnPlane(was).normalize().applyQuaternion(Q.setFromUnitVectors(was, way)), soft(bent, .15, .45) * (1 - soft(to.distanceTo(pos[hand]), REACH, .45))).normalize();
  }
  for (let pass = 0; pass < (anew ? 6 : 1); pass++) {
    first.copy(way).multiplyScalar(along).addScaledVector(hang, off);
    if (!anew) break;
    for (const k of [.7, 1]) {
      const deep = contact.depth(B.copy(first).multiplyScalar(k).add(pos[upper]), .055);
      if (deep) hang.addScaledVector(contact.way, 5 * deep);
    }
    hang.projectOnPlane(way).normalize();
  }
  const second = way.multiplyScalar(far).sub(first), plane = first.clone().cross(second);
  // The shortest way there never turns an arm over; from far off it is the elbow's hinge that has to fit.
  const [up, low] = [[U, first, upper], [F, second, fore]].map(([was, is, bone]) =>
    (anew ? facing(is, plane).multiply(facing(was, axis).conjugate()) : new Quaternion().setFromUnitVectors(was.normalize(), is.normalize())).multiply(quat[bone]));
  for (const [bone, above, own] of [[upper, quat[parent], up], [fore, up, low], [hand, low, turn]]) rig.bones[bone].quaternion.slerp(T.copy(above).conjugate().multiply(own), share);
}

/** In one hand: moves with its bone. */
function held(study, rule, poses) {
  const hand = new Hand(study, SIDES[rule.at], poses), {side, bone} = hand, {p, q, turns} = HOLD[rule.type]?.(hand, {study, rule, poses}) ?? close(hand, rule.type);
  const object = SHAPES[rule.type](rule), thing = {object, parent: study.rig.bones[bone], bone, hand, p, q, grips: turns ? [{side, turns}] : []};
  object.name = rule.type;
  const size = rule.type === 'can' ? CAN.body : extent(object), own = new Quaternion(), at = V(), shift = V();
  if (size.high - size.low < .3) return thing;
  if (rule.turn) thing.q.multiply(Q.setFromEuler(new Euler(...rule.turn.map(rad)))); // before it is asked which way it points
  for (const {userData: {from}} of object.children) if (from) for (const share of [.15, .5, .85]) size.core.push(from.clone().setY(share * from.y)); // a bow's string
  return Object.assign(thing, {turned: true, side, guide(pose, push, turn, time) {
    study.toWorld(pose, bone, thing.p, at);
    dodge(pose, at, own.copy(pose.quat[bone]).multiply(thing.q).multiply(thing.roll?.(time) ?? ONE), size, turn, shift);
    bring(pose, bone, thing.p, at.add(shift), turn, push);
  }});
}

/** A phone at the ear stays with the head, and the hand comes along. */
function atEar(study, rule, poses) {
  const hand = new Hand(study, SIDES[rule.at], poses), {ear, wide} = study.face, side = rule.at === 'hand_r' ? -1 : 1, head = study.bone('head'), {bone} = hand;
  const grip = close(hand, 'phone', V(0, 1, 0).applyQuaternion(meanTurn(poses.map(p => p.quat[bone])).conjugate()), [0, .8]);
  // Between ear and mouth, as near to how the hand is held as looks right.
  const held = mean(poses.map(p => V(0, 1, 0).applyQuaternion(grip.q).applyQuaternion(p.quat[bone]).applyQuaternion(Q.copy(p.quat[head]).conjugate())));
  const lean = clamp(Math.atan2(-held.z, held.y), .3, .9);
  const q = facing(V(side * .08, Math.cos(lean), -Math.sin(lean)), V(-side, -.02, .3)), p = V(-side * ear.x, ear.y, ear.z).add(V(side * .009, -.052 * wide, .042 * wide)), at = V();
  return {object: SHAPES.phone(rule), parent: study.rig.bones[head], bone: head, p, q, side: hand.side, grips: [{side: hand.side, turns: grip.turns}],
    guide(pose, push, turn) {
      turn.copy(pose.quat[head]).multiply(q).multiply(Q.copy(grip.q).conjugate()).multiply(Q.copy(pose.quat[bone]).conjugate());
      bring(pose, bone, grip.p, study.toWorld(pose, head, p, at), turn, push);
    }};
}

/** Between two hands that share one handle: `far` is the hand nearer to the working end. */
function pole(study, rule, poses) {
  const [far, near] = (rule.far === 'hand_l' ? ['left', 'right'] : ['right', 'left']).map(side => new Hand(study, side, poses));
  const line = (pose, out) => study.toWorld(pose, far.bone, far.centre, out).sub(study.toWorld(pose, near.bone, near.centre, B));
  for (const hand of [far, near]) {
    // The handle lies in each hand as the movement holds it, as far as a hand can.
    hand.sign = Math.sign(poses.reduce((sum, pose) => sum + line(pose, C).normalize().dot(V().copy(hand.axis).applyQuaternion(pose.quat[hand.bone])), 0)) || 1;
    const apart = poses.filter(pose => line(pose, C).length() > .14), along = apart.map(pose => line(pose, V()).normalize().multiplyScalar(hand.sign).applyQuaternion(Q.copy(pose.quat[hand.bone]).conjugate()));
    hand.grip = close(hand, rule.type, apart.length ? mean(along) : hand.axis);
    hand.y = V(0, hand.sign, 0).applyQuaternion(hand.grip.q);
  }
  const room = .088 * far.shape.size, y = V(), z = V(), d = V(), tip = V(), end = V(), own = V(), shift = V(), bend = new Quaternion(), lies = new Quaternion();
  let aimed = false;
  const aim = pose => {
    study.toWorld(pose, far.bone, far.grip.p, tip);
    d.copy(tip).sub(study.toWorld(pose, near.bone, near.grip.p, end));
    const gap = d.length();
    y.copy(d).multiplyScalar((2.5 * soft(gap, .04, .2) + 12 * soft(gap, .2, .34)) / Math.max(gap, .01));
    for (const hand of [far, near]) y.add(own.copy(hand.y).applyQuaternion(pose.quat[hand.bone]));
    y.normalize();
  };
  const golf = rule.type === 'club', more = {}; // as long as it takes to reach the ground, and its toe points away from the player
  if (golf) more.length = clamp(Math.min(...study.frames().map(pose => { aim(pose); return y.y < -.3 ? (tip.y - study.floor - .014) / -y.y : 9; })), .75, 1.05);
  const ahead = pose => z.copy(far.out).multiplyScalar(golf ? -1 : 1).applyQuaternion(pose.quat[far.bone]);
  const object = SHAPES[rule.type]({...rule, ...more});
  object.name = rule.type;
  const size = extent(object), last = rule.type === 'shovel' ? -.08 : -.045; // room for the bar across a shovel's end
  if (rule.type === 'rod') size.core.push(V(.07, .06, .07)); // the crank of the reel, which passes the ear
  const guide = hand => ({side: hand.side, guide(pose, push, turn) {
    if (hand === far) {
      aim(pose);
      dodge(pose, tip, facing(y, ahead(pose), lies), size, bend, shift);
      y.applyQuaternion(bend);
      tip.add(shift);
      end.copy(tip).addScaledVector(y, -Math.max(room, Math.min(d.dot(y), last - size.low)));
      aimed = true;
    }
    seize(pose, hand, hand === far ? tip : end, y, push, turn);
  }});
  return {object, p: V(), q: new Quaternion(), guides: [guide(far), guide(near)], grips: closed([far, near]),
    place(pose, p, q) { // where the hands got to
      if (aimed) {
        study.toWorld(pose, far.bone, far.grip.p, tip);
        d.copy(tip).sub(study.toWorld(pose, near.bone, near.grip.p, end));
        y.lerp(d.normalize(), soft(tip.distanceTo(end), .1, .2)).normalize();
      } else aim(pose);
      aimed = false;
      p.copy(tip);
      facing(y, ahead(pose), q);
    }
  };
}

/** How far forward a body reaches between two heights. */
function front(poses, part, low, high) {
  let most = -1e3;
  for (const {parts} of poses) for (let i = 0, P = parts[part]; i < P.length; i += 3) if (P[i + 1] > low && P[i + 1] < high) most = Math.max(most, P[i + 2]);
  return most;
}

/** A box that stands on the floor until the hands take it at its sides. */
function lifted(study, rule, poses) {
  const hands = ['left', 'right'].map(side => new Hand(study, side, poses)), {duration} = study.clip, depth = .28;
  for (const hand of hands) hand.grip = close(hand, 'side', hand.up);
  const middleOf = (pose, out) => out.addVectors(...hands.map(h => study.toWorld(pose, h.bone, h.grip.p, V()))).multiplyScalar(.5);
  const taken = middleOf(study.during([rule.waits, rule.waits])[0], V()), grasp = clamp(taken.y - study.floor, .1, .24), height = grasp + .09, width = .36;
  const ahead = clamp(Math.max(...poses.map(pose => front([pose], 'trunk', pose.pos[study.bone('hips')].y - .15, 2) + depth / 2 + .015 - middleOf(pose, C).z)), 0, .2);
  const ground = V(0, study.floor, taken.z + ahead), at = V(), spot = V(), inward = V();
  const box = (pose, time) => middleOf(pose, at).add(V(0, -grasp, ahead)).setX(0).lerp(ground, 1 - soft(time / duration, rule.waits, rule.waits + .12));
  let known = false;
  return {object: SHAPES.parcel({width, depth, height}), p: V(), q: new Quaternion(), grips: closed(hands),
    guides: hands.map(hand => ({side: hand.side, guide(pose, push, turn, time) {
      const x = hand.side === 'left' ? 1 : -1;
      if (x > 0) box(pose, time);
      known = true;
      swing(C.copy(hand.palm).applyQuaternion(pose.quat[hand.bone]), inward.set(-x, 0, 0), 1.3, turn);
      spot.copy(at).add(A.set(x * (width / 2 - .01), grasp, Math.max(-ahead, -.07)));
      bring(pose, hand.bone, hand.grip.p, spot, turn, push);
      const near = soft(time / duration, rule.waits - .14, rule.waits - .03);
      push.multiplyScalar(near);
      turn.slerp(ONE, 1 - near);
    }})),
    place(pose, p, q, time) {
      p.copy(known ? at : box(pose, time));
      known = false;
    }
  };
}

const BOTH = {
  /** On the palms of somebody who carries it. */
  parcel(study, rule, poses) {
    if (rule.waits) return lifted(study, rule, poses);
    const hands = ['left', 'right'].map(side => new Hand(study, side, poses)), spot = hands.map(h => h.centre.clone().addScaledVector(h.palm, .012 * h.size));
    const ends = [V(), V()], place = pose => hands.map((h, i) => study.toWorld(pose, h.bone, spot[i], ends[i]));
    const width = clamp(mean(poses.map(p => { const [l, r] = place(p); return V(l.distanceTo(r)); })).x + .05, .2, .6), depth = .28, height = .22;
    const ahead = Math.max(0, front(poses, 'trunk', .4, 1.3) + depth / 2 + .015 - mean(poses.map(p => mean(place(p)))).z);
    return {object: SHAPES.parcel({width, depth, height}), p: V(), q: new Quaternion(), place(pose, p, q) {
      const [l, r] = place(pose);
      p.addVectors(l, r).multiplyScalar(.5);
      A.subVectors(l, r).setY(0);
      facing(V(0, 1, 0), A.set(-A.z, 0, A.x), q);
      p.addScaledVector(A.normalize(), ahead);
    }};
  },

  /** Lies against the belly; the hands find the strings. */
  guitar(study, rule, poses) {
    const left = new Hand(study, 'left', poses), right = new Hand(study, 'right', poses), bone = study.bone('spine_1');
    const mid = (hand, local) => mean(poses.map(p => study.toWorld(p, hand.bone, local)));
    const strum = mid(right, right.row(4)), neck = mid(left, left.row(2).add(left.at.thumb_3).multiplyScalar(.5));
    const high = Math.max(strum.y, neck.y) + .1, out = front(poses, 'trunk', strum.y - .15, high) + .02;
    const y = neck.clone().sub(strum), z = V(-.12, .16, 1);
    y.z = Math.max(-.05, Math.min(.12, y.z));
    const q = facing(y, z), axis = V(0, 1, 0).applyQuaternion(q), face = V(0, 0, 1).applyQuaternion(q), p = strum.clone().addScaledVector(axis, .02);
    p.addScaledVector(face, (out + .045 - p.z) / face.z);
    const turn = meanTurn(poses.map(pose => pose.quat[bone])).conjugate(), at = mean(poses.map(pose => pose.pos[bone].clone()));
    const local = p.clone().sub(at).applyQuaternion(turn), own = turn.clone().multiply(q);
    const across = V(), here = V(), ownTurn = new Quaternion();
    /** Where a spot of a hand is on the guitar. */
    const on = (pose, hand, spot) => study.toWorld(pose, hand.bone, spot, here).sub(study.toWorld(pose, bone, local, A)).applyQuaternion(ownTurn.copy(pose.quat[bone]).multiply(own).conjugate());
    const grip = close(left, 'neck', mean(poses.map(pose => V(0, 1).applyQuaternion(Q.copy(pose.quat[left.bone]).conjugate().multiply(pose.quat[bone]).multiply(own)))));
    return {object: SHAPES.guitar(), parent: study.rig.bones[bone], bone, p: local, q: own, grips: [{side: 'left', turns: grip.turns}], guides: [
      {side: 'right', guide(pose, push) {
        push.set(0, 0, .066 - on(pose, right, right.row(4)).z).applyQuaternion(ownTurn.conjugate());
      }},
      {side: 'left', guide(pose, push, turn) {
        const {y} = on(pose, left, grip.p);
        ownTurn.conjugate();
        turn.copy(ownTurn).multiply(Q.copy(grip.q).conjugate()).multiply(Q.copy(pose.quat[left.bone]).conjugate());
        bring(pose, left.bone, grip.p, across.set(0, y, NECK.z).applyQuaternion(ownTurn).add(study.toWorld(pose, bone, local, A)), turn, push);
      }}
    ]};
  },

  /** Pulled in hand over hand: the hand that comes back brings the rope with it, the other one goes ahead to take it anew. */
  rope(study, rule, poses) {
    const hands = ['left', 'right'].map(side => ready(study, side, poses, 'rope')), way = V(0, .03, 1).normalize(), {duration} = study.clip;
    const reach = hands.map(h => poses.map(p => study.toWorld(p, h.bone, h.grip.p, A).z)), far = Math.max(...reach.flat()), near = Math.min(...reach.flat());
    const p = mean(poses.flatMap(pose => hands.map(h => study.toWorld(pose, h.bone, h.grip.p)))).setZ(near), spot = V();
    for (const [i, hand] of hands.entries()) {
      const first = poses[reach[i].indexOf(Math.max(...reach[i]))].share; // from here on it pulls, for half the time
      hand.pulls = time => { const t = (time / duration - first + 2) % 1; return soft(t, -.04, .05) * (1 - soft(t, .43, .52)) + soft(t, .96, 1.05); };
    }
    const toes = Math.max(...poses.flatMap(pose => ['left_foot', 'right_foot'].map(foot => pose.pos[study.bone(foot)].z))) + .16, lay = (far - near) / 6;
    const drop = p.y - study.floor, coil = Math.max(.3, toes + .17 - near), q = facing(way, V(0, 1, 0)), body = Object.create(study.contact);
    // The loose end hangs beside the legs, not through them.
    const away = ({aside, off}) => (Math.abs(aside) + off) / 10, some = poses.filter((_, i) => i % 3 === 0);
    let best = {cost: 1e3};
    for (const way of [0, .05, .1, .15, .2].flatMap(x => [0, .05, .1].flatMap(off => [{aside: x, off}, {aside: -x, off}])).sort((a, b) => away(a) - away(b))) {
      if (away(way) >= best.cost) break;
      const spots = ropeEnd({drop, coil, ...way}).getSpacedPoints(40).filter(({z}) => z < -.03 && z > .1 - drop).map(at => at.applyQuaternion(q).add(p));
      const cost = away(way) + Math.max(...some.map(pose => Math.max(...spots.map(at => Object.assign(body, pose).depth(at, .035)))));
      if (cost < best.cost) best = {...way, cost};
    }
    const {aside, off} = best;
    const object = SHAPES.rope({drop, coil, aside, off, lay}), [taut] = object.children;
    const turning = along => 2 * Math.PI * along / lay; // a twisted rope that turns looks like one that moves along
    return {object, p, q, moving: [taut],
      grips: hands.map(h => ({side: h.side, turns: h.grip.turns, hold: time => .35 + .65 * h.pulls(time)})),
      guides: hands.map(hand => ({side: hand.side, guide(pose, push, turn, time) {
        const at = study.toWorld(pose, hand.bone, hand.grip.p, spot).z;
        spot.copy(p).addScaledVector(way, at - p.z).addScaledVector(V(hand.side === 'left' ? .5 : -.5, 1, 0), .03 * (1 - hand.pulls(time)));
        seize(pose, hand, spot, way, push, turn, .6);
      }})),
      each(pose, share) {
        const pulling = hands[0].pulls(share * duration) > .5 ? hands[0] : hands[1];
        taut.rotation.set(0, turning(near - study.toWorld(pose, pulling.bone, pulling.grip.p, A).z), 0);
      }
    };
  }
};

/** Height, depth and width of a seat that fits under somebody, seen in the poses in which they sit. */
export function seatFor(poses, floor, {give = .012} = {}) {
  const reach = (part, k, pick) => poses.map(({parts}) => pick(...parts[part].filter((_, i) => i % 3 === k)));
  const back = middle(reach('hips', 2, Math.min)) - .015, calves = middle(reach('shins', 2, Math.min));
  const wide = middle(reach('hips', 0, Math.max)) - middle(reach('hips', 0, Math.min)), x = middle(reach('hips', 0, Math.max)) - wide / 2;
  const front = clamp(calves - .03, back + .3, back + .46);
  const z = (back + front) / 2;
  // How much the seat falls away to the front, so that it carries hips and thighs alike.
  const fits = poses.map(({parts: {seat: P}}) => {
    const under = (from, to, fall) => { let low = 1e3; for (let i = 0; i < P.length; i += 3) if (P[i + 2] > from && P[i + 2] < to) low = Math.min(low, P[i + 1] + fall * (P[i + 2] - z)); return low; };
    let fall = 0;
    while (fall < .13 && under(z, front, fall) < under(back, z, fall)) fall += .01;
    return {fall, low: under(back, front, fall)};
  });
  const fall = middle(fits.map(f => f.fall)), top = middle(fits.map(f => f.low)) + give;
  return {x, z, seat: top - floor, width: clamp(wide + .06, .42, .8), depth: front - back, fall};
}

/** How high the legs of somebody sitting reach. */
const knees = poses => Math.max(...poses.flatMap(({parts: {seat: P}}) => Array.from({length: P.length / 3}, (_, i) => (P[i * 3 + 2] > .15 ? P[i * 3 + 1] : -1))));

const FLOOR = {
  chair(study, rule, poses) {
    const {x, z, ...size} = seatFor(poses, study.floor), rear = z - size.depth / 2, y0 = study.floor + size.seat;
    // The back leans as the person does, and touches where they reach furthest.
    const points = poses.flatMap(({parts: {trunk: P}}) => Array.from({length: P.length / 3}, (_, i) => [P[i * 3 + 1] - y0, P[i * 3 + 2], P[i * 3] - x])).filter(([y]) => y > .02);
    const low = Math.min(...points.filter(([y]) => y < .2).map(p => p[1])), high = Math.min(...points.filter(([y]) => y > .25 && y < .5).map(p => p[1]));
    const lean = clamp(Math.atan2(low - high, .28), .08, .3), back = clamp(size.seat * .95, .34, .46);
    const gap = Math.max(...points.filter(([y]) => y > .4 * back && y < back + .06).map(([y, at, side]) => rear + backrest(size.width, side) - Math.sin(lean) * y - at));
    let slack = Math.max(-.06, gap);
    const spots = [-.8, -.45, 0, .45, .8].flatMap(u => [.52, .7, .85, 1].map(v => V(u * size.width * .42, v * (back + .03)))), body = Object.create(study.contact);
    for (const {pos, quat} of poses.filter((_, i) => i % 3 === 0)) { // shoulder blades, and what is worn over them
      Object.assign(body, {pos, quat});
      for (let pass = 0; pass < 3; pass++) slack += Math.max(...spots.map(({x: side, y}) => body.depth(A.set(x + side, y0 + y, rear + backrest(size.width, side) - Math.sin(lean) * y - slack), .014)));
    }
    slack = Math.min(slack, .14);
    return {object: SHAPES.chair({...size, depth: size.depth + slack, back, lean}), p: V(x, study.floor, z - slack / 2), q: new Quaternion()};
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
    // A hand lies on the table where the movement would have it reach lower.
    const guides = Object.values(SIDES).map(side => {
      const spots = [['', .026], ...['thumb', ...FINGERS].flatMap(f => [[`_${f}_1`, .015], [`_${f}_2`, .011], [`_${f}_3`, .009], [`_${f}_4`, .007]])].map(([joint, thick]) => [study.bone(`${side}_hand${joint}`), thick]);
      return {side, guide: (pose, push) => push.setY(Math.max(0, ...spots.map(([bone, thick]) => pose.pos[bone].z > near ? top + thick - pose.pos[bone].y : 0)))};
    });
    return {object: SHAPES.table({height: top - study.floor, width: rule.width, depth: rule.depth}), p: V(0, study.floor, near), q: new Quaternion(), guides};
  },
  paper(study, rule, poses) {
    const hand = study.bone('right_hand_middle_4'), p = mean(poses.map(pose => pose.pos[hand].clone()));
    return {object: SHAPES.paper(), p: p.setY(study.top).add(V(.04, 0, .03)), q: new Quaternion().setFromAxisAngle(V(0, 1, 0), .16)};
  },
  /** The bar is where the hands are, but not in front of the face. */
  trolley(study, rule, poses) {
    const hands = ['left', 'right'].map(side => ready(study, side, poses, 'trolley')), spots = poses.flatMap(p => hands.map(h => study.toWorld(p, h.bone, h.grip.p)));
    const bar = mean(spots.map(t => t.clone())), wide = Math.max(...spots.map(t => Math.abs(t.x))) + .12, chest = mean(poses.map(p => p.pos[study.bone('left_arm')].clone())).y;
    bar.set(0, Math.min(bar.y, chest - .14), Math.max(bar.z, front(poses, 'head', 0, 3) + .06));
    const toes = Math.max(...poses.flatMap(p => ['left_foot', 'right_foot'].map(foot => p.pos[study.bone(foot)].z))) + .2, spot = V(), way = V();
    const hold = (hand, pose, push, turn) => {
      spot.copy(bar).setX(study.toWorld(pose, hand.bone, hand.grip.p, A).x);
      seize(pose, hand, spot, way.set(hand.side === 'left' ? -1 : 1, 0, 0), push, turn, .7);
    };
    for (let pass = 0; pass < 4; pass++) for (const hand of hands) for (const pose of poses) { // always within reach
      const {upper, a, b} = armOf(study.rig, hand.side), push = V();
      hold(hand, pose, push, new Quaternion());
      bar.z -= Math.max(0, push.add(pose.pos[hand.bone]).sub(pose.pos[upper]).length() - .97 * (a + b));
    }
    return {object: SHAPES.trolley({width: Math.max(.6, 2 * wide), height: bar.y - study.floor, reach: Math.max(.08, toes - bar.z)}), p: V(0, study.floor, bar.z), q: new Quaternion(), grips: closed(hands),
      guides: hands.map(hand => ({side: hand.side, guide: (pose, push, turn) => hold(hand, pose, push, turn)}))};
  },
  /** Between the knees; the sticks (see HOLD) are lifted until they hit it from above. */
  drum(study, rule, poses) {
    const hands = Object.values(SIDES).map(side => { const h = new Hand(study, side, poses); return mean(poses.map(pose => study.toWorld(pose, h.bone, h.centre))); });
    const p = mean(hands).add(V(0, 0, .27)), height = Math.max(p.y - study.floor - .08, knees(poses) - study.floor + .15);
    p.y = study.floor;
    study.drum = p.clone().setY(study.floor + height);
    return {object: SHAPES.drum({height}), p, q: new Quaternion()};
  },
  /** Held at ten past ten; it goes to and fro a little, as on a straight road. */
  wheel(study, rule, poses) {
    const hands = ['left', 'right'].map(side => ready(study, side, poses, 'wheel')), [l, r] = hands.map(h => mean(poses.map(p => study.toWorld(p, h.bone, h.grip.p))));
    const tilt = .42, radius = .185, at = 1.12, face = new Quaternion().setFromAxisAngle(V(1, 0, 0), tilt), hub = l.add(r).multiplyScalar(.5).setX(0);
    hub.y = Math.max(hub.y - radius * Math.cos(at) * Math.cos(tilt), knees(poses) + radius * Math.cos(tilt) + .035);
    const object = SHAPES.wheel({radius, height: hub.y - study.floor, tilt}), [turning] = object.children, spot = V(), way = V();
    const angle = share => .1 * Math.sin(2 * Math.PI * share);
    return {object, p: hub, q: face, moving: [turning], each: (pose, share) => turning.rotation.set(0, 0, angle(share)), grips: closed(hands),
      guides: hands.map(hand => ({side: hand.side, guide(pose, push, turn, time) {
        const x = hand.side === 'left' ? 1 : -1, a = x * at - angle(time / study.clip.duration);
        spot.set(Math.sin(a), Math.cos(a), 0).multiplyScalar(radius).applyQuaternion(face).add(hub);
        way.set(-x * Math.cos(a), x * Math.sin(a), 0).applyQuaternion(face);
        seize(pose, hand, spot, way, push, turn, .5);
      }}))};
  },
  /** Where the fingertip comes to rest; it goes in as far as the finger presses, and the finger stays on it. */
  button(study, rule) {
    const side = SIDES[rule.hand], bone = study.bone(`${side}_hand_index_4`), rest = study.frames(rule.fit).map(pose => pose.pos[bone]), tip = .008;
    const p = mean(rest.map(at => at.clone())), face = Math.max(...rest.map(at => at.z)) + tip - .006, object = SHAPES.button({height: p.y - study.floor}), cap = object.children.at(-1);
    return {object, p: V(p.x, study.floor, face + .012), q: new Quaternion(), moving: [cap], each: contact => { cap.position.z = clamp(contact.pos[bone].z + tip - face, 0, .008); },
      guides: [{side, guide: (pose, push) => push.copy(p).sub(pose.pos[bone]).setZ(0).multiplyScalar(soft(pose.pos[bone].z, face - .09, face - .03))}]};
  },
  /** Stands where the knuckles reach; the hand never goes through. With `opens` ([takes the knob, lets go of it]) it is pushed open and falls shut again. */
  door(study, rule, poses) {
    const side = SIDES[rule.hand], knuckles = [1, 2, 3].flatMap(k => FINGERS.map(f => study.bone(`${side}_hand_${f}_${k}`))), front = pose => Math.max(...knuckles.map(b => pose.pos[b].z)) + .011;
    const tall = Math.max(2.02, study.contact.pos[study.bone('head')].y - study.floor + .4), width = .84;
    if (!rule.opens) {
      const z = Math.max(...study.frames(rule.fit).map(front));
      return {object: SHAPES.door({width, height: tall}), p: V(0, study.floor, z + .004), q: new Quaternion(), guides: [{side, guide: (pose, push) => push.setZ(Math.min(0, z - front(pose)))}]};
    }
    const {duration} = study.clip, [takes, lets] = rule.opens.map(share => share * duration), hand = new Hand(study, side, poses), grip = hand.grip = close(hand, 'knob'), at = V();
    const held = study.frames(rule.opens).map(pose => study.toWorld(pose, hand.bone, grip.p)), early = held.slice(0, held.length >> 1), knob = mean(early.map(v => v.clone())), radius = width - KNOB.x;
    // How far it is open while the hand pushes; never back before the hand lets go.
    const angles = [];
    for (const {z} of held) angles.push(Math.max(angles.at(-1) ?? 0, Math.asin(clamp((z - knob.z) / radius, 0, .9))));
    const hinge = V(knob.x + radius, study.floor, knob.z + KNOB.z), object = SHAPES.door({width, height: tall, knob: knob.y - study.floor}), leaf = object.children[1];
    const angle = time => time > lets ? angles.at(-1) * (1 - soft(time, lets + .1, lets + 1)) : angles[clamp(Math.round((time - takes) * study.clip.meta.fps), 0, angles.length - 1)];
    const firm = time => soft(time, takes - .2, takes) * (1 - soft(time, lets, lets + .15));
    return {object, p: hinge.clone().setX(hinge.x - width / 2), q: new Quaternion(), moving: [leaf], each: (pose, share) => leaf.rotation.set(0, angle(share * duration), 0),
      grips: [{side, turns: grip.turns, hold: firm}],
      guides: [{side, guide: (pose, push, turn, time) => {
        const a = angle(time);
        at.set(-radius * Math.cos(a) - KNOB.z * Math.sin(a), 0, radius * Math.sin(a) - KNOB.z * Math.cos(a)).add(hinge).setY(knob.y);
        bring(pose, hand.bone, grip.p, at, turn, push).multiplyScalar(firm(time));
      }}]};
  },
  /** Up to the shoulders of somebody upright, and so high that the back of a swimmer is just out of it. */
  water(study, rule, poses) {
    const y = name => mean(poses.map(p => p.pos[study.bone(name)].clone())).y, upright = y('head') - y('hips') > .3, depth = (upright ? y('left_arm') - .03 : (y('hips') + y('spine_3')) / 2 + .03) - study.floor;
    const {x, z} = new Box3().setFromPoints(poses.flatMap(p => p.pos)).getCenter(V()), far = Math.max(...poses.flatMap(p => p.pos.map(at => Math.hypot(at.x - x, at.z - z))));
    return {object: SHAPES.water({depth, radius: far + .2}), p: V(x, study.floor, z), q: new Quaternion()};
  },
  /** Goes down under the climber as fast as the foot that stands on it; each hand holds the rung above the foot of its side. */
  ladder(study) {
    const RUNG = .0125, LEAN = .08, frames = study.frames(), feet = ['left', 'right'].map(side => study.bone(`${side}_toe_base`)), [l, r] = feet;
    const low = Math.min(...frames.flatMap(p => feet.map(b => p.pos[b].y))), step = mean(feet.map(b => V(Math.max(...frames.map(p => p.pos[b].y)) - low))).x;
    /** How much the left foot is the one that stands, and how high above its lowest point the standing one is. */
    const stands = pose => 1 - soft(pose.pos[r].z - pose.pos[l].z, -.04, .04);
    const height = pose => {
      const a = pose.pos[l].y - low, b = pose.pos[r].y - low, much = stands(pose);
      return a * much + (b + step * Math.round((a - b) / step)) * (1 - much);
    };
    const shins = study.poses.flatMap(({parts: {shins: P}}) => Array.from({length: P.length / 3}, (_, i) => P[i * 3 + 2] - (P[i * 3 + 1] - study.floor) * LEAN));
    const z = Math.max(mean(frames.flatMap(p => feet.map(b => V(p.pos[b].z)).filter((_, i) => (i ? 1 - stands(p) : stands(p)) > .9))).x + .03, Math.max(...shins) + RUNG + .003);
    const count = Math.ceil(Math.max(...frames.map(p => p.pos[study.bone('head')].y - study.floor + .25)) / step), object = SHAPES.ladder({step, count, lean: LEAN}), rungs = object.children.at(-1);
    const hands = ['left', 'right'].map((side, i) => {
      const hand = ready(study, side, study.poses.filter(p => (i ? 1 - stands(p) : stands(p)) > .9), 'rung'), mine = frames.filter(p => (i ? 1 - stands(p) : stands(p)) > .9);
      const above = Math.round(mean(mine.map(p => V(study.toWorld(p, hand.bone, hand.grip.p, A).y - p.pos[feet[i]].y))).x / step) * step;
      return Object.assign(hand, {above, much: 0});
    }), spot = V(), way = V();
    return {object, p: V(0, study.floor, z), q: new Quaternion(), moving: [rungs], grips: hands.map(hand => ({side: hand.side, turns: hand.grip.turns, hold: () => hand.much})),
      each: contact => { const y = ((height(contact) % step) + step) % step; rungs.position.set(0, y, y * LEAN); },
      guides: hands.map((hand, i) => ({side: hand.side, guide(pose, push, turn) {
        const y = pose.pos[feet[i]].y - low + hand.above, much = hand.much = i ? 1 - stands(pose) : stands(pose);
        spot.set(study.toWorld(pose, hand.bone, hand.grip.p, A).x, study.floor + y, z + y * LEAN);
        seize(pose, hand, spot, way.set(i ? -1 : 1, 0, 0), push, turn, .7);
        push.x *= much;
        push.z *= much;
        turn.slerp(ONE, 1 - much);
      }}))};
  }
};

/** How the other hand faces something held up to be read: fingers across it, palm down on it. */
function above(study, hand, out, normal) {
  const side = hand.side === 'left' ? 'right' : 'left', s = side === 'left' ? 1 : -1, palm = study.palm(side);
  return {side, s, palm, facing: facing(V(out[0] * s, out[1], out[2]), V(normal[0] * s, normal[1], normal[2])).multiply(facing(palm.out, palm.normal).conjugate())};
}

const OTHERS = {
  /** In front of the eyes. With `taps` the other hand types that many letters. */
  phone(study, rule, poses) {
    const hand = new Hand(study, SIDES[rule.at], poses), {bone, side} = hand, {p, q, turns} = close(hand, 'phone', readable(hand, {study, poses}), [0, .8]);
    const thing = {object: SHAPES.phone(rule), parent: study.rig.bones[bone], bone, p, q, grips: [{side, turns}]};
    if (!rule.taps) return thing;
    const other = above(study, hand, [.8, .45, -.3], [-.2, 0, -1]), finger = other.palm.point(), {duration} = study.clip, screen = new Quaternion(), turn = new Quaternion(), to = V();
    const letter = i => A.set(.021 * Math.sin(i * 2.4 + 1), -.034 + .014 * Math.sin(i * 1.9), 0); // on the lower half of the screen
    thing.grips.push({side: other.side, turns: finger.turns});
    thing.reach = {side: other.side, share: () => 1, place(pose, time) {
      const at = time / duration * rule.taps, i = Math.floor(at), way = soft(at - i, .35, 1);
      to.copy(letter(i)).lerp(letter((i + 1) % rule.taps), way).setZ(.005 + .018 * Math.sin(Math.PI * way));
      turn.copy(screen.copy(pose.quat[bone]).multiply(q)).multiply(other.facing);
      study.toWorld(pose, bone, to.applyQuaternion(q).add(p), to).sub(A.copy(finger.p).applyQuaternion(turn));
      return [to, turn];
    }};
    return thing;
  },
  /** Open in one hand; now and then the other one comes and turns a page. */
  book(study, rule, poses) {
    const hand = new Hand(study, SIDES[rule.at], poses), {bone} = hand, upright = readable(hand, {study, poses}), {side, s, palm, facing: facingPage} = above(study, hand, [.85, .4, -.3], [-.2, -.1, -1]);
    const {p, q, turns} = close(hand, 'book', upright, [1.05, 1.4]), aside = close(hand, 'book', upright, [1.05, 1.4], V(.03, -.14, 0)).turns.slice(-3), fingers = palm.pinch();
    const object = SHAPES.book(), strips = [], {duration} = study.clip, [start, end] = rule.turns;
    for (let o = object; (o = o.children.find(c => c.name.startsWith('leaf')));) strips.push(o);
    const flat = strips.map((_, i) => Math.atan2(BOOK.page(BOOK.strip * (i + 1) / BOOK.width) - BOOK.page(BOOK.strip * i / BOOK.width), BOOK.strip)), late = (end - start) * .3;
    /** How far the strips are up at `share`: from the right page over to the left one, the edge first. */
    const angles = share => flat.map((low, i) => { const k = i / (strips.length - 1); return low + (Math.PI - 2 * low) * soft(share, start + late * (1 - k), end - late * k); });
    const there = share => soft(share, start - .09, start) * (1 - soft(share, end, end + .09)), over = share => soft(share, start - .04, start) * (1 - soft(share, end, end + .04));
    const book = new Quaternion(), turn = new Quaternion(), to = V();
    return {object, parent: study.rig.bones[bone], bone, p, q, moving: strips,
      each: (pose, share) => angles(share).reduce((below, angle, i) => { strips[i].rotation.set(0, below - angle, 0); return angle; }, 0),
      grips: [{side: hand.side, turns}, {side: hand.side, turns: aside, hold: time => over(time / duration)}, {side, turns: fingers.turns, hold: time => there(time / duration)}],
      reach: {side, share: time => there(time / duration), place(pose, time) {
        book.copy(pose.quat[bone]).multiply(q);
        to.set(0, .01, .007);
        for (const angle of angles(clamp(time / duration, start, end))) to.add(A.set(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(BOOK.strip));
        turn.copy(book).multiply(facingPage);
        study.toWorld(pose, bone, to.applyQuaternion(q).add(p), to).sub(A.copy(fingers.p).applyQuaternion(turn));
        to.addScaledVector(A.set(.35 * s, .4, 0), 1 - there(time / duration)); // comes and goes beside the book, not through it
        return [to, turn];
      }}};
  },
  /** Brought over the drum, and pointing to where it hits it when the hand is low. */
  stick(study, rule, poses) {
    const hand = new Hand(study, SIDES[rule.at], poses), {bone, side} = hand, x = side === 'left' ? 1 : -1, grip = close(hand, 'stick'), {drum} = study;
    const low = [...poses].sort((a, b) => a.pos[bone].y - b.pos[bone].y)[poses.length >> 2], was = study.toWorld(low, bone, grip.p);
    const over = V(x * .12, drum.y + .085, drum.z - .25).sub(was), y = study.toLocal(low, bone, V(x * .035, drum.y + .006, drum.z).sub(over)).sub(grip.p);
    const q = facing(y, hand.palm), at = V(), lies = new Quaternion(), shift = V(), size = {core: Array.from({length: 15}, (_, i) => V(0, .02 * i)), wide: .006, ground: drum.y};
    return {object: SHAPES.stick(rule), parent: study.rig.bones[bone], bone, p: grip.p, q, side, grips: [{side, turns: grip.turns}], guide(pose, push, turn) {
      study.toWorld(pose, bone, grip.p, at).add(over);
      at.y = Math.max(at.y, drum.y + .06);
      at.z = Math.max(at.z, drum.z - .33);
      dodge(pose, at, lies.copy(pose.quat[bone]).multiply(q), size, turn, shift);
      bring(pose, bone, grip.p, at.add(shift), turn, push);
    }};
  },
  /** On the forearm, with its bar in the fist. */
  shield(study, rule, poses) {
    const bone = study.bone('left_elbow'), hand = new Hand(study, 'left', poses), own = poses.map(p => p.quat[bone].clone().conjugate());
    const wrist = mean(poses.map(p => study.toLocal(p, bone, p.pos[hand.bone]))), along = wrist.clone().normalize();
    const out = mean(poses.map((_, i) => V(0, .05, 1).applyQuaternion(own[i]))).projectOnPlane(along).normalize(), up = mean(own.map(q => V(0, 1, 0).applyQuaternion(q)));
    const q = facing(up.addScaledVector(out, -up.dot(out)), out), p = wrist.clone().multiplyScalar(.62).addScaledVector(out, .066), back = q.clone().conjugate();
    const grip = close(hand, 'strap'), turn = meanTurn(poses.map((pose, i) => own[i].clone().multiply(pose.quat[hand.bone])));
    const there = v => v.sub(p).applyQuaternion(back).toArray(), fist = grip.p.clone().applyQuaternion(turn).add(wrist), arm = study.contact.arms[0].points[1];
    return {parent: study.rig.bones[bone], bone, p, q, grips: [{side: 'left', turns: grip.turns}], object: SHAPES.shield({size: hand.size,
      fist: [there(fist), V(0, 1, 0).applyQuaternion(grip.q).applyQuaternion(turn).applyQuaternion(back).toArray()],
      strap: [there(wrist.clone().multiplyScalar(.36)), arm.thick * 1.12, along.clone().applyQuaternion(back).toArray()]})};
  },
  /** The string bends to the drawing hand from `draw[0]` to `draw[1]`. */
  bow(study, rule, poses) {
    const drawing = study.during(rule.draw), bow = held(study, rule, drawing), other = new Hand(study, 'right', drawing), strings = bow.object.children.filter(c => c.userData.from);
    const nock = other.at.thumb_4.clone().add(other.at.index_3).multiplyScalar(.5), rest = V(0, 0, -.168), at = V();
    // Upright while the arrow points away.
    const wish = meanTurn(drawing.map(pose => {
      const ahead = study.toWorld(pose, bow.bone, bow.p).sub(study.toWorld(pose, other.bone, nock)).normalize();
      const up = V(-.12, 1, 0);
      return pose.quat[bow.bone].clone().conjugate().multiply(facing(up.addScaledVector(ahead, -up.dot(ahead)), ahead));
    }));
    const {p, q, turns} = close(bow.hand, 'bow', V(0, 1, 0).applyQuaternion(wish)), upright = V(0, 1, 0).applyQuaternion(q);
    Object.assign(bow, {p, q: facing(upright, V(0, 0, 1).applyQuaternion(wish)), grips: [{side: 'left', turns}]});
    const own = bow.q.clone().conjugate(), [start, end] = rule.draw, wood = V(), {duration} = study.clip;
    bow.moving = strings;
    // Before and after, it lies in the fist with the string away from the leg.
    bow.roll = time => Q.setFromAxisAngle(V(0, 1), 1.9 * (1 - soft(time / duration, start * .4, start) * (1 - soft(time / duration, .86, .97))));
    bow.place = (pose, p, q, time) => {
      study.toWorld(pose, bow.bone, bow.p, p);
      q.copy(pose.quat[bow.bone]).multiply(bow.q).multiply(bow.roll(time));
    };
    bow.parent = study.human.group;
    bow.guides = [{side: 'left', guide: bow.guide}, {side: 'right', guide(pose, push, turn, time) { // drawn no further than the arrow is long
      study.toWorld(pose, bow.bone, bow.p, wood).sub(study.toWorld(pose, other.bone, nock, A));
      const share = time / duration, far = wood.length() - DRAW;
      if (far > 0) push.copy(wood).setLength(far * soft(share, start, start + .05) * (1 - soft(share, end, end + .06)));
    }}];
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
    const {p: bow} = close(grip, 'bow'), rest = bow.clone().addScaledVector(grip.up, .054 * grip.size).addScaledVector(grip.palm, -.014), d = V(); // on the index finger, beside the wood
    const shot = V(), end = rule.to * study.clip.duration, way = V();
    return {object: SHAPES.arrow(), parent: study.human.group, p: V(), q: new Quaternion(), place(pose, p, q, time) {
      if (time < end) {
        study.toWorld(pose, pull.bone, nock, p);
        facing(study.toWorld(pose, grip.bone, rest, d).sub(p), V(0, 0, 1), q);
        shot.copy(p);
        way.copy(d).normalize();
      } else p.copy(shot).addScaledVector(way, 30 * (time - end));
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
  return {...thing, side: SIDES[rule.at], most: Math.max(REACH, nearest + .1), guide(pose, push, turn) {
    miss(pose, push);
    const near = 1 - soft(push.length(), nearest + .03, nearest * 1.9 + .2); // a long way is let go slowly, or the arm snaps back
    if (rule.type === 'apple') { // the open side of the hand comes to the mouth, not the thumb
      up.copy(p).applyQuaternion(pose.quat[bone]);
      swing(C.copy(thing.hand.palm).applyQuaternion(pose.quat[bone]), gap.copy(push).normalize(), .9 * near, turn);
      push.add(up).sub(up.applyQuaternion(turn));
    }
    push.multiplyScalar(near);
  }};
}

/** Builds one thing and works out where it belongs. */
function make(study, rule) {
  const poses = study.during(rule.fit ?? [rule.from ?? rule.waits ?? 0, rule.to ?? 1]);
  const kind = rule.at === 'floor' ? FLOOR[rule.type] : rule.touch === 'ear' ? atEar : OTHERS[rule.type] ?? (rule.at === 'both' ? BOTH[rule.type] ?? pole : held);
  let thing = {parent: study.human.group, ...kind(study, rule, poses)};
  if (rule.turn && !thing.turned) thing.q.multiply(Q.setFromEuler(new Euler(...rule.turn.map(rad))));
  if (rule.touch === 'mouth') thing = toMouth(study, rule, thing, poses);
  if (rule.flies) thing = thrown(study, rule, thing);
  const {object} = thing, materials = [], casters = [];
  object.name = rule.type;
  for (const part of thing.moving ?? []) part.name ||= `moving ${rule.type}`;
  object.traverse(o => {
    if (!o.isMesh) return;
    // Always drawn among the see-through things: switching would build the shader anew just when it shows.
    o.material.userData.solid = o.material.opacity;
    o.material.transparent = true;
    materials.push(o.material);
    if (o.castShadow) casters.push(o);
  });
  thing.parent.add(object);
  object.position.copy(thing.p);
  object.quaternion.copy(thing.q);
  const guides = thing.guides ?? (thing.guide ? [{side: thing.side, guide: thing.guide}] : []), {duration} = study.clip;
  const [taken, left] = [rule.waits ?? rule.from ?? 0, rule.to ?? 1].map(share => share * duration); // while the hand holds it
  return {...thing, guides, grips: thing.grips ?? [], taken, left, materials, casters, share: 0, duration, key: `${rule.type} ${rule.at}`, from: (rule.from ?? 0) * duration, to: (rule.to ?? 1) * duration + (thing.last ?? 0)};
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
    const moves = {}, bends = [], reaches = [], {bones} = rig;
    for (const same of shown.values()) for (const {guides, grips, reach, most = REACH, weight, share, time, taken, left, duration} of same) {
      if (!share) continue;
      if (reach?.share(time)) reaches.push({...reach, time, much: reach.share(time) * weight * share});
      const firm = weight * (taken > 0 ? soft(time, taken - FADE, taken) : 1) * (left < duration ? 1 - soft(time, left, left + FADE) : 1);
      for (const {side, guide} of guides) {
        const push = V(), turn = new Quaternion(), move = moves[side] ??= {push: V(), turn: new Quaternion()};
        guide(contact, push, turn, time);
        move.push.addScaledVector(push.clampLength(0, most), weight * share);
        move.turn.premultiply(turn.slerp(ONE, 1 - weight * share));
      }
      if (firm) for (const {turns, hold} of grips) bends.push({turns, firm: firm * (hold?.(time) ?? 1)});
    }
    for (const [side, {push, turn}] of Object.entries(moves)) {
      const hand = rig.at[`${side}_hand`];
      fetch(contact, rig, side, push.add(contact.pos[hand]), turn.multiply(contact.quat[hand]));
    }
    for (const {turns, firm} of bends) for (const [bone, turn] of turns) bones[bone].quaternion.slerp(turn, firm);
    if (reaches.length) contact.solve(rig.root.position);
    for (const {side, place, time, much} of reaches) fetch(contact, rig, side, ...place(contact, time), much, true);
    if (Object.keys(moves).length || bends.length) {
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

  /** What somebody sits on right now, in the world: the middle of its top, its size and turn, and how much it is there. Or null. */
  seat() {
    let best = null;
    for (const {things} of this.sets.values()) for (const {object, weight, share} of things) {
      const {seat} = object.userData, there = weight * share;
      if (!seat || !(there > (best?.share ?? .01))) continue;
      const {x, y, z} = object.getWorldPosition(A), m = object.matrixWorld.elements, l = Math.hypot(m[0], m[8]) || 1;
      best = {x, y: y + seat.height, z, width: seat.width, depth: seat.depth, fall: seat.fall, cos: m[0] / l, sin: m[8] / l, share: there};
    }
    return best;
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
    for (const m of materials) m.opacity = solid * m.userData.solid;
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

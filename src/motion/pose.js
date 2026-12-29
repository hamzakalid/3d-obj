// Turns what a pose tracker sees of a body into a movement of ours. The tracker (MediaPipe's pose landmarker, src/capture) gives 33 points
// in metres about the middle of the hips, as the camera looks at them. Every bone of ours is turned the way theirs points, elbows and knees
// keep their hinges, what the camera cannot see hangs or stands at rest, and whoever stands on a foot stays where that foot is: the hips are
// carried by the feet, since the tracker does not say where in the room somebody is. No three.js and no DOM here.
import {about, add, between, cross, dot, finish, frame, qinv, qmul, qunit, settle, sub, times, told, turn, unit} from './retarget.js';

export const POINTS = 33, FPS = 30, MOST_SECONDS = 60;
/** MediaPipe's numbers for the points that are used. */
export const AT = {nose: 0, left_eye: 2, right_eye: 5, left_ear: 7, right_ear: 8, left_mouth: 9, right_mouth: 10, left_shoulder: 11, right_shoulder: 12,
  left_elbow: 13, right_elbow: 14, left_wrist: 15, right_wrist: 16, left_pinky: 17, right_pinky: 18, left_index: 19, right_index: 20, left_thumb: 21, right_thumb: 22,
  left_hip: 23, right_hip: 24, left_knee: 25, right_knee: 26, left_ankle: 27, right_ankle: 28, left_heel: 29, right_heel: 30, left_toe: 31, right_toe: 32};
/** The point on the other side of the body, for a picture as a mirror shows it. */
const OTHER = [0, 4, 5, 6, 1, 2, 3, 8, 7, 10, 9, ...Array.from({length: 22}, (_, i) => 11 + (i ^ 1))];
const SIDES = ['left', 'right'], UP = [0, 1, 0];
const SEEN = [.3, .7]; // how sure the tracker has to be of a point: below, the limb rests; above, it is believed
const HEAD_TILT = 23;
/** How hands are held, by name: degrees that the three joints of a finger bend, and those of the thumb. */
export const HANDS = {loose: [[16, 26, 16], [8, 10, 8]], fists: [[78, 96, 58], [34, 28, 30]], open: [[0, 0, 0], [0, 0, 0]]}; // degrees by which a head at rest seems to nod, going by eyes, ears and mouth; see calibrate in test/unit/pose.test.js
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const long = v => Math.hypot(v[0], v[1], v[2]);
/** From turn a to turn b, the short way. */
export function slerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  d *= s;
  if (d > .9995) return qunit(a.map((v, i) => v + (s * b[i] - v) * t));
  const angle = Math.acos(d), k = 1 / Math.sin(angle), wa = Math.sin((1 - t) * angle) * k, wb = Math.sin(t * angle) * k * s;
  return a.map((v, i) => v * wa + b[i] * wb);
}
/** The turn of a 4 x 4 matrix as MediaPipe gives it for a face, column after column. */
export const turnOf = m => frame([m[0], m[1], m[2]], [m[4], m[5], m[6]]);

/**
 * Steadies numbers that tremble without making them late when they move fast: the 1 € filter of Casiez, Roussel and Vogel (2012).
 * least: hertz that pass when nothing moves; more: hertz more per unit and second.
 */
export class Steady {
  constructor(n, least = 1.5, more = 4) { Object.assign(this, {x: new Float32Array(n), v: new Float32Array(n), least, more, begun: false}); }

  step(input, dt, out = input) {
    const {x, v} = this, part = hertz => { const r = 2 * Math.PI * hertz * dt; return r / (r + 1); };
    if (!this.begun || !(dt > 0)) { x.set(input); v.fill(0); this.begun = true; if (out !== input) out.set(input); return out; }
    const av = part(1);
    for (let i = 0; i < x.length; i++) {
      v[i] += av * ((input[i] - x[i]) / dt - v[i]);
      x[i] += part(this.least + this.more * Math.abs(v[i])) * (input[i] - x[i]);
      out[i] = x[i];
    }
    return out;
  }
}

/** What of our body the solver needs: how each bone lies at rest, and how limbs hang that nobody sees. body: bodyOf(model). */
export function rigOf(body) {
  if (body.rig) return body.rig;
  const g = body.p, mid = (a, b) => times(add(g(a), g(b)), .5), rest = {}, length = {}, hang = {}, curl = {};
  const centre = mid('left_leg', 'right_leg'), up = sub(mid('left_arm', 'right_arm'), centre);
  rest.hips = frame(sub(g('left_leg'), g('right_leg')), up);
  rest.chest = frame(sub(g('left_arm'), g('right_arm')), up);
  for (const s of SIDES) {
    const j = n => `${s}_${n}`, x = s === 'left' ? 1 : -1, [elbow, knee] = [body.hinge[j('elbow')], body.hinge[j('knee')]];
    rest[j('arm')] = frame(sub(g(j('elbow')), g(j('arm'))), elbow);
    rest[j('elbow')] = rest[j('hand')] = frame(sub(g(j('hand')), g(j('elbow'))), elbow);
    rest[j('leg')] = frame(sub(g(j('knee')), g(j('leg'))), knee);
    rest[j('knee')] = frame(sub(g(j('foot')), g(j('knee'))), knee);
    rest[j('foot')] = frame(body.heading[s], knee);
    length[j('leg')] = long(sub(g(j('knee')), g(j('leg'))));
    length[j('knee')] = long(sub(g(j('foot')), g(j('knee'))));
    // An arm nobody sees hangs at the side, a little bent, the palm to the leg.
    const upper = unit([.1 * x, -1, .02]), fore = unit([.05 * x, -1, .16]), hinge = unit(cross(upper, fore));
    hang[j('arm')] = qmul(frame(upper, hinge), qinv(rest[j('arm')]));
    hang[j('elbow')] = qmul(frame(fore, hinge), qinv(rest[j('elbow')]));
    // Fingers close about the line of the knuckles, a thumb about the line of the fingers; which way round, the side of the body tells.
    curl[s] = [times(unit(sub(g(j('hand_pinky_1')), g(j('hand_index_1')))), x), times(unit(sub(g(j('hand_middle_1')), g(j('hand')))), x)];
  }
  // What is under each foot, against the ankle: a few points of the heel and of the toes.
  const soles = SIDES.map(s => {
    const toe = sub(g(`${s}_toe_base`), g(`${s}_foot`)), all = [...body.soles[s][0], ...body.soles[s][1].map(p => add(p, toe))];
    const along = p => dot(p, body.heading[s]), sorted = [...all].sort((a, b) => along(a) - along(b)), n = sorted.length;
    return [0, .12, .3, .5, .7, .88, 1].flatMap(share => { const i = Math.round(share * (n - 3)); return sorted.slice(i, i + 3).filter((_, k) => k !== 1); });
  });
  return body.rig = {rest, length, hang, curl, soles, centre, toHips: sub(g('hips'), centre), legs: sub(g('left_leg'), centre), ankle: g('left_foot')[1],
    untilt: about([1, 0, 0], -HEAD_TILT * Math.PI / 180)};
}

/**
 * One picture. L: 33 points [x, y, z] in metres as we count them (x to the right of the picture, y up, z to the camera); seen: 33 numbers
 * 0 .. 1; state: what the last picture left, {} at first; head: the turn of the head if a face tracker knows it. Returns G: {joint: turn in
 * the world} for our joints.
 */
export function solve(body, L, seen, state, dt = 1 / FPS, head = null) {
  const {rest, hang, curl} = rigOf(body), P = name => L[AT[name]], mid = (a, b) => times(add(P(a), P(b)), .5), G = {};
  const sure = (...names) => smooth(...SEEN, Math.min(...names.map(n => seen[AT[n]])));
  const w = state.w ??= {}, ease = (name, target) => (w[name] = w[name] === undefined ? target : w[name] + (target - w[name]) * Math.min(1, dt / .2));
  const hinges = state.hinges ??= {};

  // The trunk: hips and chest each lie across, and both stand along the back. What is between them turns by and by.
  const back = sub(mid('left_shoulder', 'right_shoulder'), mid('left_hip', 'right_hip'));
  const chest = qmul(frame(sub(P('left_shoulder'), P('right_shoulder')), back), qinv(rest.chest));
  const legs = ease('legs', Math.max(sure('left_hip', 'left_knee'), sure('right_hip', 'right_knee')));
  // Whoever is seen from the waist up stands upright under their shoulders.
  const ahead = turn(chest, [0, 0, 1]), upright = about(UP, Math.atan2(ahead[0], ahead[2]));
  const hips = slerp(upright, qmul(frame(sub(P('left_hip'), P('right_hip')), back), qinv(rest.hips)), legs);
  G.hips = hips;
  G.spine_1 = slerp(hips, chest, 1 / 3);
  G.spine_2 = slerp(hips, chest, 2 / 3);
  G.spine_3 = chest;
  const face = ease('head', sure('left_ear', 'right_ear', 'nose'));
  const own = head ?? qmul(frame(sub(P('left_ear'), P('right_ear')), sub(mid('left_eye', 'right_eye'), mid('left_mouth', 'right_mouth'))), rigOf(body).untilt);
  G.head = head ? own : slerp(chest, own, face);
  if (state.calm && head) { G.spine_2 = slerp(G.spine_2, head, .07); G.spine_3 = slerp(chest, head, .16); } // only a face is followed: the chest goes a little with it
  G.neck = slerp(G.spine_3, G.head, .45);

  for (const s of SIDES) {
    const j = n => `${s}_${n}`;
    // An arm: the elbow is a hinge across both bones. While the arm is straight, the hinge stays as it was and goes along with the arm.
    {
      const upper = sub(P(j('elbow')), P(j('shoulder'))), fore = sub(P(j('wrist')), P(j('elbow'))), raw = cross(unit(upper), unit(fore)), bent = long(raw);
      const before = hinges[j('elbow')], kept = before ? turn(between(before.along, upper), before.hinge) : unit(cross(upper, long(cross(upper, ahead)) > .3 ? ahead : turn(chest, UP)));
      const flipped = bent < .5 && dot(raw, kept) < -.3 * bent, share = flipped ? 0 : smooth(.1, .35, bent);
      const hinge = unit(sub(mix(kept, unit(raw), share), times(unit(upper), dot(mix(kept, unit(raw), share), unit(upper)))));
      hinges[j('elbow')] = {along: upper, hinge};
      const clear = ease(j('arm'), sure(j('shoulder'), j('elbow'), j('wrist')));
      G[j('arm')] = slerp(qmul(chest, hang[j('arm')]), qmul(frame(upper, hinge), qinv(rest[j('arm')])), clear);
      G[j('elbow')] = slerp(qmul(chest, hang[j('elbow')]), qmul(frame(fore, hinge), qinv(rest[j('elbow')])), clear);
      // The hand goes on as the forearm does, unless its knuckles say otherwise; by more than a wrist can bend they are not believed.
      const knuckles = mid(j('index'), j('pinky')), palm = sub(knuckles, P(j('wrist'))), across = sub(P(j('index')), P(j('pinky')));
      const held = qmul(frame(palm, cross(palm, across)), qinv(rest[j('hand')])), off = qmul(qinv(G[j('elbow')]), held), angle = 2 * Math.acos(Math.min(1, Math.abs(off[3])));
      const hand = ease(j('hand'), clear * sure(j('wrist'), j('index'), j('pinky')) * (long(across) > .02 ? .8 : 0));
      G[j('hand')] = slerp(G[j('elbow')], held, hand * Math.min(1, 1.2 / Math.max(angle, 1e-3)));
      // No pose tracker sees fingers: they are held the way that was asked for.
      const [fingers, thumbs] = HANDS[state.hands ?? 'loose'];
      for (const [finger, more] of [['index', .85], ['middle', 1], ['ring', 1.08], ['pinky', 1.15]]) {
        let all = 0;
        fingers.forEach((degrees, i) => { all += degrees * more; G[j(`hand_${finger}_${i + 1}`)] = qmul(G[j('hand')], about(curl[s][0], all * Math.PI / 180)); });
      }
      let all = 0;
      thumbs.forEach((degrees, i) => { all += degrees; G[j(`hand_thumb_${i + 1}`)] = qmul(G[j('hand')], about(curl[s][1], all * Math.PI / 180)); });
    }
    // A leg: the knee is a hinge too. A straight leg bends the way its foot points.
    {
      const thigh = sub(P(j('knee')), P(j('hip'))), shin = sub(P(j('ankle')), P(j('knee'))), whole = sub(P(j('ankle')), P(j('hip'))), raw = cross(unit(thigh), unit(shin)), bent = long(raw);
      const toes = sub(P(j('toe')), P(j('heel'))), byFoot = cross(unit(toes), unit(whole)), across = turn(hips, [1, 0, 0]);
      const feet = ease(j('foot'), sure(j('ankle'), j('heel'), j('toe')));
      const guess = unit(mix(across, unit(byFoot), feet * smooth(.3, .6, long(byFoot)))), share = dot(raw, guess) > 0 ? smooth(.1, .35, bent) : 0;
      const hinge = unit(mix(guess, unit(raw), share)), clear = ease(j('leg'), sure(j('hip'), j('knee'), j('ankle')));
      const stand = unit(turn(upright, [1, 0, 0])), down = [0, -1, 0];
      G[j('leg')] = slerp(qmul(frame(down, stand), qinv(rest[j('leg')])), qmul(frame(thigh, hinge), qinv(rest[j('leg')])), clear);
      G[j('knee')] = slerp(qmul(frame(down, stand), qinv(rest[j('knee')])), qmul(frame(shin, hinge), qinv(rest[j('knee')])), clear);
      const level = cross(stand, UP);
      G[j('foot')] = slerp(qmul(frame(level, stand), qinv(rest[j('foot')])), qmul(frame(toes, hinge), qinv(rest[j('foot')])), clear * feet);
    }
  }
  return G;
}

/** Where the legs of a posed body are, about the middle between the hips: {ankles: [left, right], soles: [points, points], low: [number, number]}. */
function legsOf(body, G) {
  const rig = rigOf(body), g = body.p, ankles = [], soles = [], low = [];
  SIDES.forEach((s, i) => {
    const j = n => `${s}_${n}`, hip = turn(G.hips, sub(g(j('leg')), rig.centre));
    const knee = add(hip, turn(G[j('leg')], sub(g(j('knee')), g(j('leg'))))), ankle = add(knee, turn(G[j('knee')], sub(g(j('foot')), g(j('knee')))));
    ankles.push(ankle);
    soles.push(rig.soles[i].map(p => add(ankle, turn(G[j('foot')], p))));
    low.push(Math.min(...soles[i].map(p => p[1])));
  });
  return {ankles, soles, low};
}

/** A foot that is near the ground lies on it. near: 0 .. 1. */
function level(body, G, s, near) {
  const foot = `${s}_foot`, toes = turn(G[foot], body.heading[s]), flat = unit([toes[0], 0, toes[2]]);
  if (near <= 0 || Math.abs(toes[1]) > .8) return;
  const across = turn(G[foot], body.hinge[`${s}_knee`]), lying = qmul(frame(flat, [across[0], 0, across[2]]), qinv(rigOf(body).rest[foot]));
  G[foot] = slerp(G[foot], lying, near);
}

/**
 * Somebody followed as they move, picture by picture, for showing at once what a camera sees. step() gives what a Player needs for one
 * pose: {rot: 64 turns against the joints they hang on, root: where the hips are, against their rest and in parts of its height}.
 */
export class Following {
  constructor(body, {mirror = false, hands = 'loose', calm = false} = {}) {
    Object.assign(this, {body, mirror, state: {hands, calm}, steady: new Steady(POINTS * 3, 1.2, 3), spot: [0, 0], last: null, rot: new Float32Array(256), W: Array(64), high: 0});
    for (let i = 3; i < 256; i += 4) this.rot[i] = 1;
  }

  /** world: 33 x [x, y, z, how sure] as MediaPipe counts them, or nothing if nobody is seen; head: the turn of the head, if known. */
  step(world, dt, head = null) {
    const {body, state} = this, rig = rigOf(body);
    if (!world) return {rot: this.rot, root: this.root ?? [0, 0, 0], feet: this.feet ?? [0, 0], seen: false};
    if (head && this.mirror) head = mirrored(head);
    const {points, seen} = pointsOf(world, this.mirror), flatPoints = this.steady.step(Float32Array.from(points.flat()), dt);
    const L = Array.from({length: POINTS}, (_, i) => [...flatPoints.subarray(i * 3, i * 3 + 3)]), G = solve(body, L, seen, state, dt, head);
    let legs = legsOf(body, G);
    const floor = Math.min(...legs.low);
    SIDES.forEach((s, i) => level(body, G, s, 1 - smooth(.02, .09, legs.low[i] - floor)));
    legs = legsOf(body, G);
    // The foot that stands carries the body; nobody walks off the stage, though.
    const ground = Math.min(...legs.low), stands = legs.low[0] <= legs.low[1] ? 0 : 1, foot = legs.ankles[stands];
    if (this.last && this.last.stands === stands) { this.spot[0] -= foot[0] - this.last.foot[0]; this.spot[1] -= foot[2] - this.last.foot[2]; }
    this.last = {stands, foot};
    const ease = Math.exp(-dt / 1.5);
    this.spot = this.spot.map(v => v * ease);
    this.high += (-ground - this.high) * Math.min(1, dt / .06);
    const middle = [this.spot[0], this.high, this.spot[1]], pelvis = add(middle, turn(G.hips, rig.toHips));
    settle(body, G, pelvis, legs.ankles.map(a => add(middle, a)), this.rot, 0, this.W);
    this.root = [pelvis[0] / body.hip, (pelvis[1] - body.p('hips')[1]) / body.hip, pelvis[2] / body.hip];
    this.feet = legs.low.map(low => (low - ground) / body.hip);
    return {rot: this.rot, root: this.root, feet: this.feet, seen: true};
  }
}

/** What a tracker would see of our body as it rests, if it saw the trunk and the head only: for somebody of whom only the face is followed. */
export function standing(body) {
  const g = body.p, out = Array.from({length: POINTS}, () => [0, 0, 0, 0]), set = (name, p, sure) => { out[AT[name]] = [...p, sure]; };
  const head = g('head'), middle = times(add(g('left_leg'), g('right_leg')), .5);
  for (const s of SIDES) {
    const j = n => `${s}_${n}`, x = s === 'left' ? 1 : -1;
    for (const [point, joint, sure] of [['shoulder', 'arm', 1], ['elbow', 'elbow', 0], ['wrist', 'hand', 0], ['hip', 'leg', 1], ['knee', 'knee', 0], ['ankle', 'foot', 0], ['index', 'hand_index_1', 0], ['pinky', 'hand_pinky_1', 0],
      ['thumb', 'hand_thumb_2', 0], ['heel', 'foot', 0], ['toe', 'toe_base', 0]]) set(j(point), g(j(joint)), sure);
    set(j('ear'), add(head, [.075 * x, .07, 0]), 1);
    set(j('eye'), add(head, [.032 * x, .07, .09]), 1);
    set(j('mouth'), add(head, [.025 * x, 0, .06]), 1);
  }
  set('nose', add(head, [0, .035, .12]), 1);
  return out.map(([x, y, z, sure]) => [x - middle[0], middle[1] - y, middle[2] - z, sure]);
}

/** MediaPipe's points as we count them: y up and z to the camera; as a mirror shows them if asked. */
function pointsOf(world, mirror) {
  const points = Array(POINTS), seen = new Float32Array(POINTS);
  for (let i = 0; i < POINTS; i++) {
    const from = mirror ? OTHER[i] : i, p = world[from];
    points[i] = [mirror ? -p[0] : p[0], -p[1], -p[2]];
    seen[i] = p[3] ?? 1;
  }
  return {points, seen};
}

/** The same turn as a mirror shows it. */
export const mirrored = q => [q[0], -q[1], -q[2], q[3]];

/**
 * A whole take, made into a movement of ours.
 * take: {frames: [{t: seconds, world: 33 x [x, y, z, sure] or null, image: 33 x [x, y] in parts of the picture or null, head: turn or null}],
 * aspect: width / height of the pictures}. Options: mirror, loop (null: if it comes back to where it began), hands: a name of HANDS,
 * calm: only the head is followed, and the body stands.
 * Returns {meta, arrays} as public/data/anim/<id>.pak has them, without an id, or throws an Error that says what is wrong.
 */
export function movementOf(body, take, {mirror = false, loop = null, hands = 'loose', calm = false} = {}) {
  const rig = rigOf(body), given = take.frames.filter(f => f.world), all = take.frames;
  if (given.length < 4 || given.length < all.length * .4) throw told('Nobody could be seen well enough in it.');
  const t0 = all[0].t, seconds = Math.min(MOST_SECONDS, all.at(-1).t - t0), frames = Math.max(2, Math.round(seconds * FPS) + 1);
  if (seconds < .3) throw told('That is too short to be a movement.');

  // 1. Every thirtieth of a second: the points between the pictures that have some, and how sure they are.
  const X = new Float32Array(frames * POINTS * 3), S = new Float32Array(frames * POINTS), I = take.frames.some(f => f.image) ? new Float32Array(frames * POINTS * 2).fill(NaN) : null;
  const heads = Array(frames).fill(null);
  for (let f = 0, k = 0; f < frames; f++) {
    const t = t0 + f / FPS;
    while (k < given.length - 2 && given[k + 1].t < t) k++;
    const [a, b] = [given[k], given[Math.min(k + 1, given.length - 1)]], part = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0;
    const [pa, pb] = [pointsOf(a.world, mirror), pointsOf(b.world, mirror)], far = Math.min(Math.abs(t - a.t), Math.abs(t - b.t)) > .5 ? 0 : 1; // nobody for a while: at rest
    for (let i = 0; i < POINTS; i++) {
      X.set(mix(pa.points[i], pb.points[i], part), (f * POINTS + i) * 3);
      S[f * POINTS + i] = (pa.seen[i] + (pb.seen[i] - pa.seen[i]) * part) * far;
      if (I && a.image && b.image) {
        const [ia, ib] = [a.image[mirror ? OTHER[i] : i], b.image[mirror ? OTHER[i] : i]];
        I[(f * POINTS + i) * 2] = ia[0] + (ib[0] - ia[0]) * part;
        I[(f * POINTS + i) * 2 + 1] = ia[1] + (ib[1] - ia[1]) * part;
      }
    }
    if (a.head && b.head) heads[f] = slerp(mirror ? mirrored(a.head) : a.head, mirror ? mirrored(b.head) : b.head, part);
  }

  // 2. Steadied forwards and backwards, so that nothing is late.
  const n = POINTS * 3, there = new Float32Array(X.length), back = new Float32Array(X.length);
  for (const [out, order] of [[there, 1], [back, -1]]) {
    const steady = new Steady(n);
    for (let f = order > 0 ? 0 : frames - 1; f >= 0 && f < frames; f += order) steady.step(X.subarray(f * n, f * n + n), 1 / FPS, out.subarray(f * n, f * n + n));
  }
  for (let i = 0; i < X.length; i++) X[i] = (there[i] + back[i]) / 2;

  // 3. Picture by picture: how the joints are turned, and where the legs are about the hips.
  const state = {hands, calm}, poses = [];
  for (let f = 0; f < frames; f++) {
    const L = Array.from({length: POINTS}, (_, i) => [...X.subarray((f * POINTS + i) * 3, (f * POINTS + i) * 3 + 3)]);
    const G = solve(body, L, S.subarray(f * POINTS, f * POINTS + POINTS), state, 1 / FPS, heads[f]);
    poses.push({G, legs: legsOf(body, G)});
  }

  // 4. How high somebody is in the air: by how far the feet are above where they stand before and after, in the picture.
  const lift = new Float32Array(frames);
  if (I) {
    const low = new Float32Array(frames).fill(NaN), scale = new Float32Array(frames), span = Math.round(1.2 * FPS);
    const body2 = ['left_shoulder', 'right_shoulder', 'left_hip', 'right_hip', 'left_knee', 'right_knee', 'left_elbow', 'right_elbow'].map(name => AT[name]);
    for (let f = 0; f < frames; f++) {
      const at = i => [I[(f * POINTS + i) * 2] * take.aspect, I[(f * POINTS + i) * 2 + 1]], sure = i => S[f * POINTS + i] > .5 && !Number.isNaN(I[(f * POINTS + i) * 2]);
      const feet = ['left_heel', 'right_heel', 'left_toe', 'right_toe'].map(name => AT[name]).filter(sure);
      if (feet.length) low[f] = Math.max(...feet.map(i => at(i)[1]));
      // How many parts of the picture's height a metre is: the spread of the points in the picture against their spread in the room.
      const seen = body2.filter(sure);
      if (seen.length < 4) continue;
      const centre = k => seen.reduce((sum, i) => sum + k(i), 0) / seen.length, [cx, cy, wx, wy] = [i => at(i)[0], i => at(i)[1], i => X[(f * POINTS + i) * 3], i => X[(f * POINTS + i) * 3 + 1]].map(centre);
      let inPicture = 0, inRoom = 0;
      for (const i of seen) { inPicture += (at(i)[0] - cx) ** 2 + (at(i)[1] - cy) ** 2; inRoom += (X[(f * POINTS + i) * 3] - wx) ** 2 + (X[(f * POINTS + i) * 3 + 1] - wy) ** 2; }
      scale[f] = Math.sqrt(inPicture / Math.max(inRoom, 1e-6));
    }
    const most = (from, to) => { let m = -Infinity; for (let f = Math.max(0, from); f <= Math.min(frames - 1, to); f++) if (!Number.isNaN(low[f])) m = Math.max(m, low[f]); return m; };
    for (let f = 0; f < frames; f++) {
      if (Number.isNaN(low[f]) || !scale[f]) continue;
      const ground = Math.min(most(f - span, f), most(f, f + span));
      lift[f] = Math.min(1.5, Math.max(0, (ground - low[f]) / scale[f] - .04));
    }
    for (let f = 1; f < frames - 1; f++) if (!lift[f - 1] && !lift[f + 1]) lift[f] = 0; // one picture alone is no jump
  }

  // 5. Feet near the ground lie on it, and the hips are carried by what stands: points under the feet that are down in two pictures
  // in a row have not moved between them.
  const floor = new Float32Array(frames), near = poses.map(() => [0, 0]);
  poses.forEach((pose, f) => {
    const least = Math.min(...pose.legs.low);
    SIDES.forEach((s, i) => { near[f][i] = lift[f] > .02 ? 0 : 1 - smooth(.02, .09, pose.legs.low[i] - least); level(body, pose.G, s, near[f][i]); });
    pose.legs = legsOf(body, pose.G);
    floor[f] = Math.min(...pose.legs.low);
  });
  const middle = new Float32Array(frames * 3), down = (pose, f) => pose.legs.soles.map(points => points.map(p => lift[f] > .02 ? 0 : 1 - smooth(.012, .045, p[1] - floor[f])));
  let pace = [0, 0], last = down(poses[0], 0);
  middle[1] = -floor[0] + lift[0];
  for (let f = 1; f < frames; f++) {
    const now = down(poses[f], f), step = [0, 0];
    let weight = 0;
    for (let i = 0; i < 2; i++) poses[f].legs.soles[i].forEach((p, k) => {
      const w = now[i][k] * last[i][k], q = poses[f - 1].legs.soles[i][k];
      step[0] -= w * (p[0] - q[0]);
      step[1] -= w * (p[2] - q[2]);
      weight += w;
    });
    pace = weight > .5 ? [step[0] / weight, step[1] / weight] : pace.map(v => v * .985); // in the air, on as before
    middle[f * 3] = middle[f * 3 - 3] + pace[0];
    middle[f * 3 + 1] = -floor[f] + lift[f];
    middle[f * 3 + 2] = middle[f * 3 - 1] + pace[1];
    last = now;
  }

  // 6. A foot that lies on the ground stays where it lies, for as long as it does.
  const ankles = poses.map((pose, f) => pose.legs.ankles.map(a => add([middle[f * 3], middle[f * 3 + 1], middle[f * 3 + 2]], a)));
  for (let i = 0; i < 2; i++) for (let f = 0; f < frames; f++) {
    if (near[f][i] < .9) continue;
    let end = f;
    while (end + 1 < frames && near[end + 1][i] >= .9) end++;
    const mean = [0, 0];
    for (let k = f; k <= end; k++) { mean[0] += ankles[k][i][0] / (end - f + 1); mean[1] += ankles[k][i][2] / (end - f + 1); }
    for (let k = f; k <= end; k++) {
      const hold = Math.min(1, (k - f + 1) / 4, (end - k + 1) / 4);
      ankles[k][i] = [ankles[k][i][0] + (mean[0] - ankles[k][i][0]) * hold, ankles[k][i][1] + (rig.ankle - ankles[k][i][1]) * hold * .8, ankles[k][i][2] + (mean[1] - ankles[k][i][2]) * hold];
    }
    f = end;
  }

  // 7. The legs bent to their ankles, every joint against the one it hangs on, and all of it as a movement of ours.
  const rot = new Float32Array(frames * 256), hips = new Float32Array(frames * 3), W = Array(64);
  poses.forEach(({G}, f) => {
    const pelvis = add([middle[f * 3], middle[f * 3 + 1], middle[f * 3 + 2]], turn(G.hips, rig.toHips));
    settle(body, G, pelvis, ankles[f], rot, f * 256, W);
    hips.set(pelvis, f * 3);
  });
  return finish(body, {rot, hips, frames, fps: FPS}, {loop});
}

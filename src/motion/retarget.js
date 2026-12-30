// Carries a movement from another skeleton over to GNM's 64 joints, in the browser: the same way pipeline/motion.py does it for the
// movements that come with the app. World rotations are taken relative to each skeleton's own standing pose, after lining up the directions
// of the limbs, the hinges of elbows and knees, the palms and the feet. Then the legs are bent again, so that the feet are where the source
// has them although the legs are of another length. No three.js and no DOM here.

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], times = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, flat = v => [v[0], 0, v[2]];
export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qinv = q => [-q[0], -q[1], -q[2], q[3]];
export const qunit = q => { const l = Math.hypot(...q) || 1; return q.map(v => v / l); };
export const turn = (q, v) => { // v turned by q
  const t = times(cross(q, v), 2);
  return add(add(v, times(t, q[3])), cross(q, t));
};
export const about = (axis, angle) => [...times(axis, Math.sin(angle / 2)), Math.cos(angle / 2)];
/** The smallest turn that takes direction a to direction b. */
export function between(a, b) {
  const [x, y] = [unit(a), unit(b)], q = [...cross(x, y), 1 + dot(x, y)];
  return Math.hypot(...q) < 1e-8 ? [0, 0, 1, 0] : qunit(q);
}
/** The turn that takes the axes x, y, z to: along, what is left of side, and what stands on both. */
export function frame(along, side) {
  const x = unit(along), y = unit(sub(side, times(x, dot(side, x)))), z = cross(x, y);
  const m = [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], trace = m[0] + m[4] + m[8];
  if (trace > 0) { const s = .5 / Math.sqrt(trace + 1); return [(m[7] - m[5]) * s, (m[2] - m[6]) * s, (m[3] - m[1]) * s, .25 / s]; }
  if (m[0] > m[4] && m[0] > m[8]) { const s = 2 * Math.sqrt(1 + m[0] - m[4] - m[8]); return [.25 * s, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s]; }
  if (m[4] > m[8]) { const s = 2 * Math.sqrt(1 + m[4] - m[0] - m[8]); return [(m[1] + m[3]) / s, .25 * s, (m[5] + m[7]) / s, (m[2] - m[6]) / s]; }
  const s = 2 * Math.sqrt(1 + m[8] - m[0] - m[4]);
  return [(m[2] + m[6]) / s, (m[5] + m[7]) / s, .25 * s, (m[3] - m[1]) / s];
}
/** The signed angle of a turn about an axis. */
const twist = (q, axis) => { const s = q[3] < 0 ? -1 : 1; return 2 * Math.atan2(s * dot(q, axis), s * q[3]); };

/** An error whose words are for the person who brought the file. */
export const told = words => Object.assign(new Error(words), {told: true});

const SIDES = ['left', 'right'], FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'], UP = [0, 1, 0], AHEAD = [0, 0, 1];
const TORSO = ['hips', 'spine_1', 'spine_2', 'spine_3', 'neck', 'head', 'left_shoulder', 'right_shoulder'];
const MOST_ROLL = 140 * Math.PI / 180, MOST = 1800, SOLE = .012; // of a wrist; frames; what is this near to the ground stands on it, in metres
const CLOSE = 14; // degrees between the first and the last picture of what repeats
/** What a movement needs at least, by GNM's names. */
export const NEEDED = ['hips', 'head', ...SIDES.flatMap(s => ['arm', 'elbow', 'hand', 'leg', 'knee', 'foot'].map(n => `${s}_${n}`))];
// How far from the ground the middle of a joint is when the body lies on it there, in metres on the average body.
const THICK = {hips: .1, spine_1: .1, spine_2: .1, spine_3: .1, head: .1, knee: .055, elbow: .045, hand: .025, shoulder: .07};

/** The average body as the movements are made for it: where its joints rest, and which way its limbs bend. model: BodyModel. */
export function bodyOf(model) {
  const names = model.meta.bones.slice(0, 64), at = Object.fromEntries(names.map((n, i) => [n, i])), J = Array.from({length: 64}, (_, i) => [...model.a.joint.subarray(i * 3, i * 3 + 3)].map(Number));
  const p = name => J[at[name]], hinge = {}, heading = {}, soles = {}, V = model.a.position;
  for (const s of SIDES) {
    hinge[`${s}_elbow`] = unit(cross(sub(p(`${s}_elbow`), p(`${s}_arm`)), sub(p(`${s}_hand`), p(`${s}_elbow`))));
    heading[s] = unit(flat(sub(p(`${s}_toe_base`), p(`${s}_foot`))));
    hinge[`${s}_knee`] = cross(UP, heading[s]);
    // What is under a foot: the points of the skin that touch the ground, moved by the foot and by the toes.
    const [foot, toe] = [p(`${s}_foot`), p(`${s}_toe_base`)], parts = [[], []];
    for (let v = 0; v < V.length; v += 3) {
      if (V[v + 1] >= SOLE || Math.sign(V[v]) !== Math.sign(foot[0])) continue;
      const at = [V[v], V[v + 1], V[v + 2]], front = dot(sub(at, toe), heading[s]) >= 0;
      parts[front ? 1 : 0].push(sub(at, front ? toe : foot));
    }
    soles[s] = parts.map(all => all.filter((_, i) => i % Math.ceil(all.length / 40) === 0));
  }
  return {names, at, J, p, parents: model.meta.parents.slice(0, 64), hinge, heading, soles, hip: J[0][1]};
}

/**
 * Whether a skeleton stands upright with straight arms and legs, as one does that is ready to be moved: only then can its limbs be lined up
 * with ours. P: {GNM joint: where it rests}, after facing(). Returns nothing, or what is wrong, in a few words.
 */
export function standing(P) {
  const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))) * 180 / Math.PI;
  if (P.head[1] <= P.hips[1] || P.hips[1] <= Math.max(P.left_foot[1], P.right_foot[1])) return 'it does not stand upright';
  for (const s of SIDES) {
    const j = n => P[`${s}_${n}`];
    if (angle(sub(j('knee'), j('leg')), [0, -1, 0]) > 22 || angle(sub(j('foot'), j('knee')), sub(j('knee'), j('leg'))) > 22) return 'its legs are not straight';
    if (angle(sub(j('hand'), j('elbow')), sub(j('elbow'), j('arm'))) > 28) return 'its arms are not straight';
    if (sub(j('elbow'), j('arm'))[0] * (s === 'left' ? 1 : -1) <= 0 || j('hand')[1] > P.head[1]) return 'its arms are not at its sides';
  }
  return null;
}

/** The turn about the upright axis after which a skeleton looks along z, as ours does. P: {joint: where it rests}. */
export function facing(P) {
  const ahead = unit(flat(cross(sub(P.left_leg, P.right_leg), UP)));
  return about(UP, Math.atan2(ahead[0], ahead[2]) * -1);
}

/**
 * source: {names: {GNM joint: number of its node}, rest: {P: [[x, y, z]], Q: [[x, y, z, w]]} of the nodes, in the world, as they stand
 * before anything moves; frames, fps; P, Q: Float32Arrays of frames x nodes x 3 and x 4, in the world}. Any size, and it may look any way.
 * Returns {meta, arrays} as public/data/anim/<id>.pak has them (docs/DATA.md), without an id, or throws an Error that says what is missing.
 */
export function retarget(body, source, {loop = null} = {}) {
  const {names} = source, lacking = NEEDED.filter(n => names[n] === undefined);
  if (lacking.length) throw told(`It has no ${lacking[0].replaceAll('_', ' ')}.`);
  const frames = Math.min(source.frames, MOST), nodes = source.rest.P.length, fps = source.fps;
  if (frames < 2) throw told('Nothing moves in it.');
  // Everything is turned so that it looks our way, and stands on our ground.
  const face = facing(Object.fromEntries(['left_leg', 'right_leg'].map(n => [n, source.rest.P[names[n]]])));
  const restP = source.rest.P.map(p => turn(face, p)), restQ = source.rest.Q.map(q => qmul(face, qunit(q)));
  const P = (f, n) => turn(face, source.P.subarray((f * nodes + n) * 3, (f * nodes + n) * 3 + 3)), Q = (f, n) => qmul(face, qunit([...source.Q.subarray((f * nodes + n) * 4, (f * nodes + n) * 4 + 4)]));
  const rest = Object.fromEntries(Object.entries(names).map(([g, n]) => [g, restP[n]])), wrong = standing(rest);
  if (wrong) throw told(`Its skeleton has to rest in a T-pose or an A-pose, and ${wrong}.`);
  const g = body.p, has = n => names[n] !== undefined;
  for (const s of SIDES) if (!has(`${s}_toe_base`)) rest[`${s}_toe_base`] = add(rest[`${s}_foot`], [0, -.6 * (rest[`${s}_foot`][1] - Math.min(rest.left_foot[1], rest.right_foot[1]) + 1e-3), .12 * rest.hips[1]]);
  // How much larger our legs are, and where the source's ground is: its toes rest as high above it as ours do.
  const legs = n => (n.left_leg[1] + n.right_leg[1]) / 2 - (n.left_toe_base[1] + n.right_toe_base[1]) / 2, ours = Object.fromEntries(body.names.map(n => [n, g(n)]));
  const k = legs(ours) / legs(rest), ground = (rest.left_toe_base[1] + rest.right_toe_base[1]) / 2 - (g('left_toe_base')[1] + g('right_toe_base')[1]) / 2 / k;
  const middle = times(add(rest.left_leg, rest.right_leg), .5);

  // 1. How our joints are turned when the source's stand as they rest.
  const align = Object.fromEntries(TORSO.filter(has).map(n => [n, [0, 0, 0, 1]]));
  for (const s of SIDES) {
    const j = n => `${s}_${n}`, limb = (a, b, bend, forward) => {
      const along = sub(rest[b], rest[a]);
      return qmul(frame(along, cross(along, forward)), qinv(frame(sub(g(b), g(a)), body.hinge[bend])));
    };
    align[j('arm')] = limb(j('arm'), j('elbow'), j('elbow'), AHEAD);
    align[j('elbow')] = limb(j('elbow'), j('hand'), j('elbow'), AHEAD);
    align[j('leg')] = limb(j('leg'), j('knee'), j('knee'), [0, 0, -1]);
    align[j('knee')] = limb(j('knee'), j('foot'), j('knee'), [0, 0, -1]);
    const knuckles = FINGERS.slice(1).map(f => j(`hand_${f}_1`)).filter(has);
    if (knuckles.length > 1) {
      const palm = at => { const all = knuckles.map(at); return frame(sub(times(all.reduce(add), 1 / all.length), at(j('hand'))), sub(all[0], all.at(-1))); };
      align[j('hand')] = qmul(palm(n => rest[n]), qinv(palm(g)));
    } else align[j('hand')] = align[j('elbow')];
    for (const f of FINGERS) {
      let last = align[j('hand')];
      for (const i of [1, 2, 3]) {
        const [a, b] = [j(`hand_${f}_${i}`), j(`hand_${f}_${i + 1}`)];
        if (!has(a)) break;
        if (has(b)) {
          // A finger bends about the line of the knuckles; a thumb, which lies any way, is only pointed where the other one points.
          const [ours, theirs] = [sub(g(b), g(a)), sub(rest[b], rest[a])], across = f !== 'thumb' && knuckles.length > 1 && [g, n => rest[n]].map(at => sub(at(knuckles[0]), at(knuckles.at(-1))));
          const square = across && Math.abs(dot(unit(ours), unit(across[0]))) < .85 && Math.abs(dot(unit(theirs), unit(across[1]))) < .85;
          last = square ? qmul(frame(theirs, across[1]), qinv(frame(ours, across[0]))) : qmul(between(turn(last, ours), theirs), last);
        }
        align[a] = last;
      }
    }
    align[j('foot')] = between(body.heading[s], flat(sub(rest[j('toe_base')], rest[j('foot')])));
    if (has(j('toe_base'))) align[j('toe_base')] = align[j('foot')];
  }
  const moved = Object.keys(align), free = Object.fromEntries(moved.map(n => [n, qmul(qinv(restQ[names[n]]), align[n])]));

  // 2. Frame by frame: the turns in the world, the hips, and the legs bent so that the ankles are where the source has them.
  const rot = new Float32Array(frames * 256), hips = new Float32Array(frames * 3), W = Array(64);
  const centre = times(add(g('left_leg'), g('right_leg')), .5), toHips = sub(g('hips'), centre);
  const wider = SIDES.map(s => Math.abs(g(`${s}_leg`)[0] - centre[0]) - k * Math.abs(rest[`${s}_leg`][0] - middle[0])); // our hips are a little wider
  for (let f = 0; f < frames; f++) {
    const G = {};
    for (const n of moved) G[n] = qunit(qmul(Q(f, names[n]), free[n]));
    const mid = times(add(P(f, names.left_leg), P(f, names.right_leg)), .5), pelvis = add([mid[0] * k, (mid[1] - ground) * k, mid[2] * k], turn(G.hips, toHips));
    const side = unit(flat(turn(G.hips, [1, 0, 0])));
    const ankles = SIDES.map((s, i) => {
      const foot = `${s}_foot`, at = P(f, names[foot]);
      return add([at[0] * k, (at[1] - rest[foot][1]) * k + g(foot)[1], at[2] * k], times(side, wider[i] * (i ? -1 : 1)));
    });
    settle(body, G, pelvis, ankles, rot, f * 256, W);
    hips.set(pelvis, f * 3);
  }
  return finish(body, {rot, hips, frames, fps, from: [k * middle[0] + toHips[0], k * middle[2] + toHips[2]]}, {loop});
}

/**
 * One picture of a body whose joints are turned in the world: bends the legs so that the ankles come to where they belong, lets the wrists
 * roll instead of the elbows, and writes how each of the 64 joints is turned against the one it hangs on. G: {joint: turn in the world},
 * changed; pelvis: where the hips are; ankles: [left, right]; rot: 256 numbers from `o` on; W: 64 places to work in.
 */
export function settle(body, G, pelvis, ankles, rot, o = 0, W = Array(64)) {
  const g = body.p;
  SIDES.forEach((s, i) => {
    const [leg, knee, foot] = ['leg', 'knee', 'foot'].map(n => `${s}_${n}`);
    bend(body, G, [leg, knee, foot], body.hinge[knee], add(pelvis, turn(G.hips, sub(g(leg), g('hips')))), ankles[i]);
  });
  // The forearm does not roll at the elbow: what a wrist can turn, it turns.
  for (const s of SIDES) {
    const [arm, elbow, hand] = ['arm', 'elbow', 'hand'].map(n => `${s}_${n}`), axis = unit(sub(g(hand), g(elbow)));
    const plain = qmul(G[elbow], about(axis, -twist(qmul(qinv(G[arm]), G[elbow]), axis))), whole = twist(qmul(qinv(plain), G[hand]), axis);
    G[elbow] = qmul(plain, about(axis, whole - Math.max(-MOST_ROLL, Math.min(MOST_ROLL, whole))));
  }
  // Each joint against the one it hangs on.
  for (let i = 0; i < 64; i++) {
    const p = body.parents[i], own = G[body.names[i]] ?? (p < 0 ? [0, 0, 0, 1] : W[p]);
    W[i] = own;
    rot.set(qunit(p < 0 ? own : qmul(qinv(W[p]), own)), o + i * 4);
  }
}

/**
 * Makes a movement of ours out of pictures of it. rot: frames x 64 turns, each against the joint it hangs on; hips: frames x 3, where the
 * hips are, in metres on the average body; from: [x, z] where it begins, or nothing for where it does. Returns {meta, arrays} as retarget().
 */
export function finish(body, {rot, hips, frames, fps, from: begins = null}, {loop = null} = {}) {
  const g = body.p, W = Array(64);

  // 3. Whether it comes back to where it began. If it does all but a little, that little is spread over the whole of it.
  const at = (f, i) => [...rot.subarray((f * 64 + i) * 4, (f * 64 + i) * 4 + 4)], last = frames - 1;
  const gap = Math.max(...['hips', 'spine_1', 'left_leg', 'right_leg', 'left_knee', 'right_knee', 'left_arm', 'right_arm'].map(n => {
    const a = at(0, body.at[n]), b = at(last, body.at[n]);
    return 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))) * 180 / Math.PI;
  }));
  const closes = gap < CLOSE && Math.abs(hips[last * 3 + 1] - hips[1]) < .06 * body.hip, loops = loop ?? closes;
  const count = loops && closes ? last : frames; // the last picture of one that repeats is its first one again
  const went = [hips[last * 3] - hips[0], hips[last * 3 + 2] - hips[2]];
  if (loops && closes) {
    for (let i = 0; i < 64; i++) {
      const d = qmul(at(0, i), qinv(at(last, i))), sign = d[3] < 0 ? -1 : 1, angle = 2 * Math.acos(Math.min(1, sign * d[3])), axis = unit(times(d, sign));
      if (angle > 1e-4) for (let f = 1; f < last; f++) rot.set(qunit(qmul(about(axis, angle * f / last), at(f, i))), (f * 64 + i) * 4);
    }
    const rise = hips[1] - hips[last * 3 + 1];
    for (let f = 1; f < last; f++) hips[f * 3 + 1] += rise * f / last;
  }

  // 4. What is lowest in every picture, and where the points under each foot are.
  const feet = new Float32Array(count * 2), low = new Float32Array(count), where = Array(64);
  const under = SIDES.map(s => new Float32Array(count * (body.soles[s][0].length + body.soles[s][1].length) * 3));
  for (let f = 0; f < count; f++) {
    stance(body, rot, f, [hips[f * 3], hips[f * 3 + 1], hips[f * 3 + 2]], W, where);
    SIDES.forEach((s, i) => {
      let high = Infinity, o = f * under[i].length / count;
      ['foot', 'toe_base'].forEach((n, part) => {
        const j = body.at[`${s}_${n}`];
        for (const point of body.soles[s][part]) {
          const spot = add(where[j], turn(W[j], point));
          under[i].set(spot, o);
          o += 3;
          high = Math.min(high, spot[1]);
        }
      });
      feet[f * 2 + i] = Math.max(0, high) / body.hip;
    });
    let lowest = Math.min(feet[f * 2], feet[f * 2 + 1]) * body.hip;
    for (let i = 0; i < 64; i++) {
      const thick = THICK[body.names[i]] ?? THICK[body.names[i].replace(/^(left|right)_/, '')];
      if (thick) lowest = Math.min(lowest, where[i][1] - thick);
    }
    low[f] = Math.max(0, lowest) / body.hip;
  }

  // 5. How fast it goes, which is kept apart: what repeats stays over its spot.
  let travel = loops ? went.map(v => v / (last / fps)) : [0, 0];
  if (loops && Math.hypot(...travel) < .08 * body.hip) {
    // A walk on the spot: the foot that stands slides back as fast as the ground would pass. A foot that rolls turns about the point that stays.
    const slide = [0, 0];
    let stands = 0;
    for (const points of under) for (let f = 0, n = points.length / count; f < count; f++) {
      const a = f * n, b = (f + 1) % count * n;
      let least = Infinity, step = null;
      for (let o = 0; o < n; o += 3) {
        if (points[a + o + 1] > SOLE || points[b + o + 1] > SOLE) continue;
        const [x, z] = [points[b + o] - points[a + o], points[b + o + 2] - points[a + o + 2]];
        if (Math.hypot(x, z) < least) [least, step] = [Math.hypot(x, z), [x, z]];
      }
      if (!step) continue;
      slide[0] += step[0];
      slide[1] += step[1];
      stands++;
    }
    const pace = slide.map(v => -v * fps / Math.max(1, stands));
    travel = stands > count / 2 && Math.hypot(...pace) > .25 * body.hip ? pace : [0, 0]; // a step now and then is no walk
    went.fill(0);
  }
  const root = new Float32Array(count * 3), from = begins ? [...begins] : [hips[0], hips[2]], mean = [0, 0];
  if (!loops && Math.hypot(hips[0] - from[0], hips[2] - from[1]) > .6 * body.hip) from.splice(0, 2, hips[0], hips[2]); // one that begins far from where its skeleton rests begins here
  for (let f = 0; f < count; f++) {
    const steady = loops ? went.map(v => v * f / last) : [0, 0];
    root[f * 3] = (hips[f * 3] - from[0] - steady[0]) / body.hip;
    root[f * 3 + 1] = (hips[f * 3 + 1] - g('hips')[1]) / body.hip;
    root[f * 3 + 2] = (hips[f * 3 + 2] - from[1] - steady[1]) / body.hip;
    mean[0] += root[f * 3] / count;
    mean[1] += root[f * 3 + 2] / count;
  }
  if (loops) for (let f = 0; f < count; f++) { root[f * 3] -= mean[0]; root[f * 3 + 2] -= mean[1]; }
  // Nothing turns the long way round from one picture to the next.
  const packed = new Int16Array(count * 256);
  for (let i = 0; i < 64; i++) for (let f = 0, sign = 1; f < count; f++) {
    const o = (f * 64 + i) * 4;
    if (f) { let d = 0; for (let c = 0; c < 4; c++) d += rot[o + c] * rot[o - 256 + c]; if (d * sign < 0) sign = -sign; } else if (rot[o + 3] < 0) sign = -1;
    for (let c = 0; c < 4; c++) packed[o + c] = Math.round(rot[o + c] * sign * 32767);
  }
  return {
    meta: {fps, frames: count, loop: loops, joints: body.names, travel: travel.map(v => Math.round(v / body.hip * 1e4) / 1e4), seconds: Math.round((count - (loops ? 0 : 1)) / fps * 100) / 100},
    arrays: {rot: packed, root, low, feet}
  };
}

/** How the body stands in picture f of turns that each joint makes against the one it hangs on: fills W, its turns in the world, and where, its places. */
export function stance(body, rot, f, hips, W, where) {
  for (let i = 0; i < 64; i++) {
    const p = body.parents[i], own = [...rot.subarray((f * 64 + i) * 4, (f * 64 + i) * 4 + 4)];
    W[i] = p < 0 ? own : qmul(W[p], own);
    where[i] = p < 0 ? hips : add(where[p], turn(W[p], sub(body.J[i], body.J[p])));
  }
}

/**
 * Where the 64 joints are at one moment of a movement, for a small picture of it: [[x, y, z]] in metres on the average body.
 * pak: {meta, arrays} as retarget() returns them; share: 0 .. 1 of its length.
 */
export function poseOf(body, {meta, arrays}, share = .4) {
  const f = Math.min(meta.frames - 1, Math.round(share * meta.frames)), rot = new Float32Array(256), W = Array(64), where = Array(64);
  meta.joints.forEach((name, j) => { for (let c = 0; c < 4; c++) rot[body.at[name] * 4 + c] = arrays.rot[(f * meta.joints.length + j) * 4 + c] / 32767; });
  for (let i = 0; i < 64; i++) if (!meta.joints.includes(body.names[i])) rot[i * 4 + 3] = 1;
  stance(body, rot, 0, [arrays.root[f * 3] * body.hip, body.J[0][1] + arrays.root[f * 3 + 1] * body.hip, arrays.root[f * 3 + 2] * body.hip], W, where);
  return where;
}

/** Bends a limb of two bones so that its end comes to the target; the bend stays on the hinge. G: {joint: turn in the world}, changed. */
function bend(body, G, [upper, lower, end], hinge, base, target) {
  const a = sub(body.p(lower), body.p(upper)), b = sub(body.p(end), body.p(lower));
  const along = sub(b, times(hinge, dot(b, hinge))), across = cross(hinge, b);
  const c0 = dot(a, a) + dot(b, b) + 2 * dot(a, hinge) * dot(b, hinge), cx = 2 * dot(a, along), cy = 2 * dot(a, across), top = Math.hypot(cx, cy), phase = Math.atan2(cy, cx);
  const far = Math.sqrt(c0 + top), soft = .012 * far, start = .987 * far, to = sub(target, base);
  let d = Math.hypot(...to);
  if (d > start) d = start + soft * (1 - Math.exp(-(d - start) / soft)); // a leg that straightens slows down and does not snap
  const fold = about(hinge, phase + Math.acos(Math.max(-1, Math.min(1, (d * d - c0) / top)))), reach = add(a, turn(fold, b));
  G[upper] = qunit(qmul(between(turn(G[upper], reach), to), G[upper]));
  G[lower] = qunit(qmul(G[upper], fold));
}

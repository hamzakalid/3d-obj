// Poses of a gathered character (see gather.js) as plain numbers: posing its bones and meshes,
// giving it another pose to rest in, and merging bones. Quaternions are [x, y, z, w],
// matrices 16 numbers, column after column.

const ONE = [0, 0, 0, 1];

export const times = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const back = q => [-q[0], -q[1], -q[2], q[3]];
export function turned(q, v) {
  const x = 2 * (q[1] * v[2] - q[2] * v[1]), y = 2 * (q[2] * v[0] - q[0] * v[2]), z = 2 * (q[0] * v[1] - q[1] * v[0]);
  return [v[0] + q[3] * x + q[1] * z - q[2] * y, v[1] + q[3] * y + q[2] * x - q[0] * z, v[2] + q[3] * z + q[0] * y - q[1] * x];
}
const plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scaled = (a, s) => a.map(v => v * s), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => scaled(a, 1 / (Math.hypot(...a) || 1));
const isOne = q => Math.abs(q[0]) + Math.abs(q[1]) + Math.abs(q[2]) < 1e-7;

/** The 4 x 4 matrix that turns by q and then moves by p. */
export function matrix(q, p = [0, 0, 0]) {
  const [x, y, z, w] = q;
  return [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 0, 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 0,
    2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y), 0, ...p, 1];
}
export function product(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

/** The turn that takes the direction `d` to `to`, and `side` as near to `toSide` as that allows. */
function aim(d, side, to, toSide) {
  const frame = (a, b) => { const x = unit(a), y = unit(minus(b, scaled(x, dot(x, b)))); return [x, y, cross(x, y)]; };
  const A = frame(d, side), B = frame(to, toSide), m = (r, c) => A[0][c] * B[0][r] + A[1][c] * B[1][r] + A[2][c] * B[2][r];
  const [xx, yy, zz] = [m(0, 0), m(1, 1), m(2, 2)], q = [1 + xx - yy - zz, 1 - xx + yy - zz, 1 - xx - yy + zz, 1 + xx + yy + zz];
  const k = q.indexOf(Math.max(...q)), s = .5 / Math.sqrt(q[k]);
  const [a, b, c] = [m(1, 0) + m(0, 1), m(0, 2) + m(2, 0), m(2, 1) + m(1, 2)], [x, y, z] = [m(2, 1) - m(1, 2), m(0, 2) - m(2, 0), m(1, 0) - m(0, 1)];
  return scaled([[q[0], a, b, x], [a, q[1], c, y], [b, c, q[2], z], [x, y, z, q[3]]][k], s);
}

/**
 * The T-pose: arms straight out to the sides with the palms down, thumbs half forward, legs straight, feet
 * forward. `at(joint)` tells where a GNM joint rests. Returns {joint: its turn in the world}; others keep theirs.
 */
export function tPose(at) {
  const out = {};
  for (const side of ['left', 'right']) {
    const j = name => at(`${side}_${name}`), set = (name, q) => { out[`${side}_${name}`] = q; };
    const s = side === 'left' ? 1 : -1, away = [s, 0, 0], ahead = [0, 0, 1];
    const upper = minus(j('elbow'), j('arm')), fore = minus(j('hand'), j('elbow'));
    const hinge = cross(upper, fore); // elbows bend forwards
    set('arm', aim(upper, hinge, away, [0, -s, 0]));
    set('elbow', aim(fore, hinge, away, [0, -s, 0]));
    const thumbs = minus(j('hand_index_1'), j('hand_pinky_1')), hand = aim(minus(j('hand_middle_1'), j('hand')), thumbs, away, ahead);
    set('hand', hand);
    for (const finger of ['index', 'middle', 'ring', 'pinky']) for (const k of [1, 2, 3]) {
      set(`hand_${finger}_${k}`, aim(minus(j(`hand_${finger}_${k + 1}`), j(`hand_${finger}_${k}`)), thumbs, away, ahead));
    }
    const flat = turned(back(hand), [0, 1, 0]); // the back of the hand
    for (const k of [1, 2, 3]) set(`hand_thumb_${k}`, aim(minus(j(`hand_thumb_${k + 1}`), j(`hand_thumb_${k}`)), flat, [s, 0, 1], [0, 1, 0]));
    set('leg', aim(minus(j('knee'), j('leg')), [1, 0, 0], [0, -1, 0], [1, 0, 0]));
    set('knee', aim(minus(j('foot'), j('knee')), [1, 0, 0], [0, -1, 0], [1, 0, 0]));
    const [x, , z] = minus(j('toe_base'), j('foot')), forward = aim([x, 0, z], [0, 1, 0], ahead, [0, 1, 0]);
    set('foot', forward);
    set('toe_base', forward);
  }
  return out;
}

/** Flips quaternions in place so that each lies on the same side as the one before: nothing spins the long way round. */
export function shortWay(turns) {
  for (let i = 0; i < turns.length; i += 4) {
    const near = i ? turns[i] * turns[i - 4] + turns[i + 1] * turns[i - 3] + turns[i + 2] * turns[i - 2] + turns[i + 3] * turns[i - 1] : turns[3];
    if (near < 0) for (let k = i; k < i + 4; k++) turns[k] = -turns[k];
  }
  return turns;
}

/** Whether a track of n numbers per frame never changes. */
export const still = (values, n, tolerance = 1e-6) => values.every((v, i) => Math.abs(v - values[i % n]) <= tolerance);

/** Where every bone rests, in metres above the floor. All bones rest unturned, so places simply add up. */
export function restPlaces(bones) {
  const out = [];
  for (const {parent, position} of bones) out.push(parent < 0 ? [...position] : plus(out[parent], position));
  return out;
}

/** Turn and place of every bone in the world at one frame of a clip, or at rest without a clip. */
export function posed({bones}, clip = null, frame = 0) {
  const turns = [], places = [], hips = bones.findIndex(b => b.role === 'hips');
  bones.forEach(({parent, position}, i) => {
    const track = clip?.turns[i], own = track ? Array.from(track.subarray(frame * 4, frame * 4 + 4)) : ONE;
    const at = clip && i === hips ? Array.from(clip.hips.subarray(frame * 3, frame * 3 + 3)) : position;
    turns.push(parent < 0 ? own : times(turns[parent], own));
    places.push(parent < 0 ? at : plus(places[parent], turned(turns[parent], at)));
  });
  return {turns, places};
}

/** Vertices and normals of a mesh in a pose from posed(). faces: {morph name: weight}. */
export function deformed(mesh, {bones}, {turns, places}, faces = {}) {
  const n = mesh.positions.length / 3, positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), {joints, weights} = mesh;
  const mats = bones.map((b, i) => product(matrix(turns[i], places[i]), b.inverseBind));
  let P = mesh.positions, N = mesh.normals;
  for (const m of mesh.morphs) {
    const w = faces[m.name];
    if (!w) continue;
    P = P.map((v, i) => v + w * m.positions[i]);
    N = N.map((v, i) => v + w * m.normals[i]);
  }
  for (let v = 0; v < n; v++) {
    const o = v * 3, x = P[o], y = P[o + 1], z = P[o + 2], a = N[o], b = N[o + 1], c = N[o + 2];
    for (let k = v * 4; k < v * 4 + 4; k++) {
      const w = weights[k];
      if (!w) continue;
      const m = mats[joints[k]];
      for (let r = 0; r < 3; r++) {
        positions[o + r] += w * (m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);
        normals[o + r] += w * (m[r] * a + m[4 + r] * b + m[8 + r] * c);
      }
    }
    const l = Math.hypot(normals[o], normals[o + 1], normals[o + 2]) || 1;
    for (let r = 0; r < 3; r++) normals[o + r] /= l;
  }
  return {positions, normals};
}

/** Where the objects of a clip are in the world at one frame: [{prop, position, turn, size}], hidden ones left out. */
export function placed(character, pose, clip, frame = 0) {
  const known = new Map();
  for (const {prop, positions, turns, sizes} of clip?.props ?? []) {
    const {bone, within} = character.props[prop], [p, q, s] = [[positions, 3], [turns, 4], [sizes, 3]].map(([a, n]) => Array.from(a.subarray(frame * n, frame * n + n)));
    const up = within >= 0 ? known.get(within) : {turn: pose.turns[bone] ?? ONE, position: pose.places[bone] ?? [0, 0, 0], size: [1, 1, 1]};
    known.set(prop, {prop, turn: times(up.turn, q), size: s.map((v, i) => v * up.size[i]),
      position: plus(up.position, turned(up.turn, p.map((v, i) => v * up.size[i])))});
  }
  return [...known.values()].filter(p => p.size.some(v => v > .01));
}

/** The character as it stands at one frame, without bones, clips or face shapes; objects stay where they are. */
export function frozen(character, clip, frame = 0) {
  const pose = posed(character, clip, frame);
  return {...character, bones: [], clips: [], springs: {chains: [], colliders: []},
    meshes: character.meshes.map(mesh => ({...mesh, ...deformed(mesh, character, pose), joints: null, weights: null, morphs: []})),
    props: placed(character, pose, clip, frame).map(({prop, position, turn, size}) => ({...character.props[prop], bone: -1, within: -1, position, turn, size, shown: true}))};
}

/**
 * Lets the bones rest in another pose. turns[i]: how bone i is turned in the world in that pose (left out:
 * not at all). Every bone's own axes are chosen anew so that all rest unturned again, and everything is
 * told in them, so each frame of each clip puts every vertex exactly where it was. The meshes stay as
 * they were made: `inverseBind` takes them to the bones, which bends them more softly than baking the pose in.
 */
export function rebind(character, turns) {
  const {bones} = character, own = i => turns[i] ?? ONE, above = i => (bones[i].parent < 0 ? ONE : own(bones[i].parent));
  const next = bones.map((b, i) => ({...b, position: turned(above(i), b.position), inverseBind: product(matrix(own(i)), b.inverseBind)}));
  const feet = list => { const at = restPlaces(list).filter((_, i) => /Foot$/.test(bones[i].role)); return Math.min(...at.map(p => p[1])); };
  const hips = next.find(b => b.role === 'hips'), sunk = feet(bones) - feet(next);
  if (Number.isFinite(sunk)) hips.position = plus(hips.position, [0, sunk, 0]); // straight legs reach further down
  const clips = character.clips.map(clip => {
    const n = clip.times.length, tracks = {};
    bones.forEach((_, i) => {
      const before = above(i), after = back(own(i)), track = clip.turns[i];
      if (isOne(before) && isOne(after)) { if (track) tracks[i] = track; return; }
      const out = new Float32Array(n * 4);
      for (let f = 0; f < n; f++) out.set(times(times(before, track ? track.subarray(f * 4, f * 4 + 4) : ONE), after), f * 4);
      if (track || !isOne(out)) tracks[i] = shortWay(out);
    });
    const things = clip.props.map(p => {
      const {bone, within} = character.props[p.prop], q = own(bone);
      if (within >= 0 || isOne(q)) return p;
      const positions = p.positions.slice(), turnsOf = p.turns.slice();
      for (let f = 0; f < n; f++) {
        positions.set(turned(q, p.positions.subarray(f * 3, f * 3 + 3)), f * 3);
        turnsOf.set(times(q, p.turns.subarray(f * 4, f * 4 + 4)), f * 4);
      }
      return {...p, positions, turns: turnsOf};
    });
    return {...clip, turns: tracks, props: things};
  });
  return {...character, bones: next, clips,
    props: character.props.map(p => (p.within >= 0 ? p : {...p, position: turned(own(p.bone), p.position), turn: times(own(p.bone), p.turn)})),
    springs: {...character.springs, colliders: character.springs.colliders.map(c =>
      ({...c, offset: turned(own(c.bone), c.offset), tail: c.tail && turned(own(c.bone), c.tail)}))}};
}

/**
 * Merges bones: into[i] is the bone that takes over what hangs on bone i (itself: stays). Weights that
 * meet on one bone add up; every vertex keeps at most four, which add up to one, the strongest first.
 */
export function merged(character, into) {
  const {bones} = character, end = i => { while (into[i] !== i) i = into[i]; return i; };
  const kept = bones.map((_, i) => i).filter(i => into[i] === i), to = bones.map((_, i) => kept.indexOf(end(i)));
  if (kept.length === bones.length) return character;
  return {...character,
    bones: kept.map(i => ({...bones[i], parent: bones[i].parent < 0 ? -1 : to[bones[i].parent]})),
    meshes: character.meshes.map(mesh => ({...mesh, ...tidyWeights(mesh, to)})),
    clips: character.clips.map(c => ({...c, turns: Object.fromEntries(kept.filter(i => c.turns[i]).map(i => [to[i], c.turns[i]]))})),
    props: character.props.map(p => ({...p, bone: p.bone < 0 ? -1 : to[p.bone]})),
    springs: {chains: character.springs.chains.map(c => ({...c, bones: c.bones.map(i => to[i])})),
      colliders: character.springs.colliders.map(c => ({...c, bone: to[c.bone]}))}};
}

/**
 * For limbs that lose their twist helpers: gives each half of the roll the helpers had to spread, so that the skin of
 * the whole limb is a little off instead of one end very much. limbs: [{bone, child, axis, own}]: `own`: the roll is
 * the limb's own (upper arms, thighs) and the child takes half of it; otherwise the limb takes half of its child's.
 */
export function sharedRoll(clip, limbs) {
  const turns = {...clip.turns}, n = clip.times.length;
  const track = i => (turns[i] = turns[i]?.slice() ?? Float32Array.from({length: n * 4}, (_, k) => (k % 4 === 3 ? 1 : 0)));
  const work = limbs.map(({bone, child, axis, own}) => {
    const from = clip.turns[own ? bone : child], quarter = new Float32Array(n);
    if (from) for (let f = 0; f < n; f++) {
      const [x, y, z, w] = from.subarray(f * 4, f * 4 + 4), s = w < 0 ? -1 : 1;
      quarter[f] = (own ? -1 : 1) * Math.atan2(s * (x * axis[0] + y * axis[1] + z * axis[2]), s * w) / 2;
    }
    return {bone, child, axis, quarter};
  });
  for (const {bone, child, axis, quarter} of work) {
    const limb = track(bone), next = track(child);
    for (let f = 0, o = 0; f < n; f++, o += 4) {
      const s = Math.sin(quarter[f]), roll = [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(quarter[f])];
      limb.set(times(limb.subarray(o, o + 4), roll), o);
      next.set(times(back(roll), next.subarray(o, o + 4)), o);
    }
  }
  return {...clip, turns};
}

/** Weights of `mesh` with its bones renumbered by `to`. */
export function tidyWeights({joints, weights}, to) {
  const J = new Uint16Array(joints.length), W = new Float32Array(weights.length);
  for (let v = 0; v < joints.length; v += 4) {
    const sum = new Map();
    let total = 0;
    for (let k = v; k < v + 4; k++) if (weights[k] > 0) {
      const j = to[joints[k]];
      sum.set(j, (sum.get(j) ?? 0) + weights[k]);
      total += weights[k];
    }
    [...sum].sort((a, b) => b[1] - a[1]).forEach(([j, w], k) => { J[v + k] = j; W[v + k] = w / total; });
  }
  return {joints: J, weights: W};
}

/** Puts a bone named `name` on the floor above all others, as Unreal wants it. */
export function rooted(character, name = 'root') {
  const up = i => i + 1, bones = character.bones.map(b => ({...b, parent: b.parent + 1}));
  bones.unshift({name, role: null, parent: -1, position: [0, 0, 0], kind: 'root', inverseBind: matrix(ONE)});
  return {...character, bones,
    meshes: character.meshes.map(m => ({...m, joints: m.joints.map((j, i) => (m.weights[i] ? j + 1 : 0))})),
    clips: character.clips.map(c => ({...c, turns: Object.fromEntries(Object.entries(c.turns).map(([i, t]) => [Number(i) + 1, t]))})),
    props: character.props.map(p => ({...p, bone: p.bone < 0 ? -1 : p.bone + 1})),
    springs: {chains: character.springs.chains.map(c => ({...c, bones: c.bones.map(up)})), colliders: character.springs.colliders.map(c => ({...c, bone: c.bone + 1}))}};
}

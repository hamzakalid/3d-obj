import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {inflateRawSync} from 'node:zlib';
import {parsePak} from '../../src/lib/pak.js';
import {boneName, hairName, NAMINGS, ROLES, safeName, twistName, unique} from '../../src/export/names.js';
import {back, deformed, frozen, matrix, merged, placed, posed, product, rebind, restPlaces, rooted, sharedRoll, shortWay, tidyWeights, times, tPose, turned} from '../../src/export/pose.js';
import {hairLayers, seated, Surface, withoutCovered} from '../../src/export/layers.js';
import {compacted, simplified} from '../../src/export/simplify.js';
import {capsule} from '../../src/export/springs.js';
import {savedName, TARGETS} from '../../src/export/targets.js';
import {crc32, zip} from '../../src/export/zip.js';
import {mulberry32} from '../../src/engine/body.js';

const file = await readFile(new URL('../../public/data/body.pak', import.meta.url));
const {meta, arrays} = await parsePak(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
const near = (a, b, most, what = '') => { const far = a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0); assert.ok(far <= most, `${what} is ${far} off`); };
const rest = i => Array.from(arrays.joint.subarray(i * 3, i * 3 + 3)), ONE = [0, 0, 0, 1];

/** For Array.from: random bytes. */
const mulberryBytes = seed => { const rng = mulberry32(seed); return () => rng() * 256; };

/** A turn about a random axis, up to `most` radians. */
const anyTurn = (rng, most) => {
  const axis = [rng() - .5, rng() - .5, rng() - .5], l = Math.hypot(...axis), a = rng() * most / 2;
  return [...axis.map(v => v / l * Math.sin(a)), Math.cos(a)];
};

/** The average body's bones with every 40th vertex of it, moving at random, with something in the hand. */
function sample() {
  const rng = mulberry32(3), n = 6, own = i => (i < meta.joints ? i : meta.parents[i]);
  const bones = meta.bones.map((joint, i) => {
    const parent = meta.parents[i], at = rest(own(i));
    return {name: joint, role: ROLES[joint] ?? null, parent, kind: i < 64 ? 'body' : 'twist',
      position: parent < 0 ? at : at.map((v, k) => v - rest(own(parent))[k]), inverseBind: matrix(ONE, at.map(v => -v))};
  });
  const some = Array.from({length: arrays.position.length / 120 | 0}, (_, i) => i * 40), pick = (a, size) => some.flatMap(v => Array.from(a.subarray(v * size, v * size + size)));
  const mesh = {name: 'Body', kind: 'body', positions: Float32Array.from(pick(arrays.position, 3)), normals: Float32Array.from(some.flatMap(() => [0, 0, 1])),
    ...tidyWeights({joints: pick(arrays.skinIndex, 4), weights: pick(arrays.skinWeight, 4).map(w => w / 65535)}, bones.map((_, i) => i)), morphs: []};
  const turns = Object.fromEntries(bones.map((_, i) => [i, shortWay(Float32Array.from(Array.from({length: n}, () => anyTurn(rng, 1.2)).flat()))]).filter(([i]) => i % 5));
  const track = size => Float32Array.from({length: n * size}, () => rng());
  const clip = {id: 'a', name: 'A', times: Float32Array.from({length: n}, (_, f) => f / 30), hips: track(3), turns,
    props: [{prop: 0, positions: track(3), turns: Float32Array.from(Array.from({length: n}, () => anyTurn(rng, 3)).flat()), sizes: new Float32Array(n * 3).fill(1)}]};
  const hand = meta.bones.indexOf('left_hand');
  return {name: 'Sample', bones, meshes: [mesh], clips: [clip], materials: [], props: [{name: 'Cup', bone: hand, within: -1, position: [0, .1, 0], turn: ONE, size: [1, 1, 1], meshes: []}],
    springs: {chains: [{bones: [5, 6]}], colliders: [{bone: hand, offset: [.1, 0, 0], tail: null, radius: .1}]}};
}
const roles = Object.values(ROLES), at = joint => rest(meta.bones.indexOf(joint));
const turnsOf = pose => Object.fromEntries(Object.entries(pose).map(([joint, q]) => [meta.bones.indexOf(joint), q]));

test('every bone has a name of its own in every engine', () => {
  assert.equal(roles.length, 54);
  for (const joint of Object.keys(ROLES)) assert.ok(meta.bones.includes(joint), joint);
  for (const naming of NAMINGS) {
    const names = [...roles.map(r => boneName(r, naming)), ...['UpperArm', 'UpperLeg'].flatMap(l => [0, 1, 2, 3].flatMap(i => ['left', 'right'].map(s => twistName(s + l, i, 4, naming)))),
      ...['LowerArm', 'LowerLeg'].flatMap(l => [0, 1, 2].flatMap(i => ['left', 'right'].map(s => twistName(s + l, i, 3, naming)))), hairName(0, 0, naming), hairName(0, 1, naming), hairName(1, 0, naming)];
    assert.equal(new Set(names.map(n => n.toLowerCase())).size, 54 + 28 + 3, naming);
    for (const n of names) assert.match(n, /^[A-Za-z][A-Za-z0-9_]*$/);
  }
  const say = (role, ...want) => assert.deepEqual(['unity', 'unreal', 'godot', 'plain'].map(n => boneName(role, n)), want);
  say('hips', 'Hips', 'pelvis', 'Hips', 'Hips');
  say('upperChest', 'UpperChest', 'spine_03', 'UpperChest', 'UpperChest');
  say('leftLowerArm', 'LeftLowerArm', 'lowerarm_l', 'LeftLowerArm', 'LowerArm_L');
  say('rightThumbMetacarpal', 'RightThumbProximal', 'thumb_01_r', 'RightThumbMetacarpal', 'Thumb1_R');
  say('rightThumbProximal', 'RightThumbIntermediate', 'thumb_02_r', 'RightThumbProximal', 'Thumb2_R');
  say('leftLittleDistal', 'LeftLittleDistal', 'pinky_03_l', 'LeftLittleDistal', 'Little3_L');
  say('leftToes', 'LeftToes', 'ball_l', 'LeftToes', 'Toes_L');
  assert.equal(twistName('leftLowerArm', 2, 3, 'unreal'), 'lowerarm_twist_01_l'); // the one at the wrist
});

test('Unity and Unreal find all the bones they know', () => {
  const both = list => ['Left', 'Right'].flatMap(side => list.map(n => side + n)), fingers = (names, parts) => names.flatMap(f => parts.map(p => f + p));
  // UnityEngine.HumanBodyBones without Jaw
  const unity = ['Hips', 'Spine', 'Chest', 'UpperChest', 'Neck', 'Head', ...both(['UpperLeg', 'LowerLeg', 'Foot', 'Shoulder', 'UpperArm', 'LowerArm', 'Hand', 'Toes', 'Eye',
    ...fingers(['Thumb', 'Index', 'Middle', 'Ring', 'Little'], ['Proximal', 'Intermediate', 'Distal'])])];
  assert.deepEqual(roles.map(r => boneName(r, 'unity')).sort(), unity.sort());
  // The mannequin of Unreal Engine 5, as far as it goes; eyes are ours.
  const manny = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', ...['l', 'r'].flatMap(side => ['clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball', 'eye',
    ...fingers(['thumb', 'index', 'middle', 'ring', 'pinky'], ['_01', '_02', '_03'])].map(n => `${n}_${side}`))];
  assert.deepEqual(roles.map(r => boneName(r, 'unreal')).sort(), manny.sort());
});

test('files for different programs have different names', () => {
  assert.deepEqual(TARGETS.map(t => savedName(t.id, 'Anna B.')), ['Anna_B-unity', 'Anna_B-unreal', 'Anna_B-godot', 'Anna_B-blender', 'Anna_B-web', 'Anna_B', 'Anna_B-vrm0', 'Anna_B', 'Anna_B-other']); // the two short ones end in .vrm and .usdz
});

test('the layers of a beard stay soft, hair is cut out', () => {
  const material = (map, transparent) => ({map, transparent}), group = (start, materialIndex) => ({start, count: 3, materialIndex}), [strands, stubble] = ['strands', 'stubble'];
  // As on the stage: the solid parts, then everything with soft edges. The part at 3 lies on the skin, the one at 6 above it.
  const materials = [material(strands, false), material(stubble, false), material(strands, true), material(stubble, true), material(stubble, true)];
  const layers = hairLayers([group(0, 0), group(6, 1), group(0, 2), group(3, 3), group(6, 4)], materials);
  assert.deepEqual(layers.map(g => [g.start, g.materialIndex]), [[3, 3], [6, 3], [0, 0]]);
  assert.deepEqual(hairLayers([group(0, 0), group(0, 2)], materials).map(g => g.materialIndex), [0]);
});

test('names are safe for files and never given twice', () => {
  assert.equal(safeName('Black suit (slim)'), 'Black_suit_slim');
  assert.equal(safeName('  '), 'Character');
  assert.deepEqual(['Con', 'COM1', 'Connie'].map(n => safeName(n)), ['Con_', 'COM1_', 'Connie']); // Windows
  const name = unique(new Set(['hips']));
  assert.deepEqual(['Oak', 'oak', 'Hips', 'Oak'].map(name), ['Oak', 'oak_2', 'Hips_2', 'Oak_3']);
});

test('quaternions take the short way', () => {
  const q = shortWay(Float32Array.from([0, 0, 0, -1, 0, .6, 0, .8, 0, -.8, 0, -.6, 0, .8, 0, .6]));
  near(q, [0, 0, 0, 1, 0, .6, 0, .8, 0, .8, 0, .6, 0, .8, 0, .6], 1e-6);
});

test('in the T-pose arms and fingers point outwards and legs down', () => {
  const pose = tPose(at), along = (a, b, joint) => { const d = turned(pose[joint], at(b).map((v, k) => v - at(a)[k])), l = Math.hypot(...d); return d.map(v => v / l); };
  for (const [side, s] of [['left', 1], ['right', -1]]) {
    const dir = (a, b) => along(`${side}_${a}`, `${side}_${b}`, `${side}_${a}`);
    for (const [a, b] of [['arm', 'elbow'], ['elbow', 'hand'], ['hand', 'hand_middle_1'], ['hand_index_2', 'hand_index_3'], ['hand_pinky_3', 'hand_pinky_4']]) near(dir(a, b), [s, 0, 0], 1e-6, `${side} ${a}`);
    near(dir('hand_thumb_2', 'hand_thumb_3'), [s * Math.SQRT1_2, 0, Math.SQRT1_2], 1e-6, 'thumb');
    for (const [a, b] of [['leg', 'knee'], ['knee', 'foot']]) near(dir(a, b), [0, -1, 0], 1e-6, a);
    near(along(`${side}_hand_pinky_1`, `${side}_hand_index_1`, `${side}_hand`).slice(2), [1], .1, 'the thumb side'); // palms down
    assert.ok(Math.abs(dir('foot', 'toe_base')[0]) < 1e-6);
  }
});

test('in another pose to rest in, every frame puts every vertex where it was', () => {
  const before = sample(), after = rebind(before, turnsOf(tPose(at))), clip = 0;
  near(after.bones.map(b => Math.hypot(...b.position)).slice(1), before.bones.map(b => Math.hypot(...b.position)).slice(1), 1e-6, 'the length of a bone');
  const places = restPlaces(after.bones), y = role => places[after.bones.findIndex(b => b.role === role)][1];
  near([y('leftHand'), y('leftLowerArm')], [y('leftUpperArm'), y('leftUpperArm')], 1e-6, 'the arm');
  assert.ok(Math.abs(Math.min(y('leftFoot'), y('rightFoot')) - Math.min(at('left_foot')[1], at('right_foot')[1])) < 1e-6);
  for (let f = 0; f < 6; f++) {
    const [a, b] = [before, after].map(c => posed(c, c.clips[clip], f));
    const [p, q] = [deformed(before.meshes[0], before, a), deformed(after.meshes[0], after, b)];
    near(q.positions, p.positions, 1e-5, `frame ${f}`);
    near(q.normals, p.normals, 1e-4, `shading in frame ${f}`);
    const [cup, same] = [placed(before, a, before.clips[clip], f)[0], placed(after, b, after.clips[clip], f)[0]];
    near(same.position, cup.position, 1e-6, 'the cup');
    assert.ok(Math.abs(same.turn.reduce((s, v, i) => s + v * cup.turn[i], 0)) > 1 - 1e-6);
  }
  // At rest the bones are unturned, and matrix and inverse meet where the arm has been turned to.
  const elbow = meta.bones.indexOf('left_elbow'), stands = product(matrix(ONE, places[elbow]), after.bones[elbow].inverseBind);
  near(stands.slice(12, 15), places[elbow].map((v, k) => v - turned(tPose(at).left_elbow, at('left_elbow'))[k]), 1e-6);
  for (const t of Object.values(after.clips[clip].turns)) for (let i = 4; i < t.length; i += 4) assert.ok(t[i] * t[i - 4] + t[i + 1] * t[i - 3] + t[i + 2] * t[i - 2] + t[i + 3] * t[i - 1] >= 0);
});

test('merging bones keeps weights whole and moves everything over', () => {
  const before = sample(), into = before.bones.map((b, i) => (b.kind === 'twist' ? b.parent : i)), after = merged(before, into), {joints, weights} = after.meshes[0];
  assert.equal(after.bones.length, 64);
  for (let i = 0; i < weights.length; i += 4) {
    const w = Array.from(weights.subarray(i, i + 4)), used = Array.from(joints.subarray(i, i + 4)).filter((_, k) => w[k]);
    assert.ok(Math.abs(w.reduce((a, b) => a + b) - 1) < 1e-6);
    assert.deepEqual(w, [...w].sort((a, b) => b - a));
    assert.equal(new Set(used).size, used.length);
    assert.ok(used.every(j => j < 64));
  }
  // Helpers that do not move do not matter: then nothing changes.
  for (const c of [before.clips[0], after.clips[0]]) for (const i of Object.keys(c.turns)) if (i > 63) delete c.turns[i];
  near(deformed(after.meshes[0], after, posed(after, after.clips[0], 3)).positions, deformed(before.meshes[0], before, posed(before, before.clips[0], 3)).positions, 1e-6);
  const up = rooted(after), hand = up.bones.findIndex(b => b.role === 'leftHand');
  assert.equal(up.bones[0].name, 'root');
  assert.deepEqual([up.props[0].bone, up.springs.colliders[0].bone, up.springs.chains[0].bones], [hand, hand, [6, 7]]);
  near(deformed(up.meshes[0], up, posed(up, up.clips[0], 3)).positions, deformed(after.meshes[0], after, posed(after, after.clips[0], 3)).positions, 1e-6);
});

test('a shared roll turns the limb but not what hangs on it', () => {
  const before = sample(), bone = meta.bones.indexOf('left_arm'), child = meta.bones.indexOf('left_elbow'), d = before.bones[child].position, l = Math.hypot(...d), axis = d.map(v => v / l);
  const after = {...before, clips: [sharedRoll(before.clips[0], [{bone, child, axis, own: true}])]};
  for (let f = 0; f < 6; f++) {
    const [a, b] = [before, after].map(c => posed(c, c.clips[0], f));
    near(b.places[child], a.places[child], 1e-6);
    near(times(back(a.turns[child]), b.turns[child]).slice(0, 3), [0, 0, 0], 1e-6);
  }
});

test('a frozen figure stands as the clip has it', () => {
  const c = sample(), still = frozen(c, c.clips[0], 2);
  near(still.meshes[0].positions, deformed(c.meshes[0], c, posed(c, c.clips[0], 2)).positions, 0);
  assert.deepEqual([still.bones, still.clips, still.meshes[0].joints], [[], [], null]);
  near(still.props[0].position, placed(c, posed(c, c.clips[0], 2), c.clips[0], 2)[0].position, 0);
});

/** A bent sheet of n x n squares over two bones, with a seam in its texture and one face shape. */
function sheet(n) {
  const positions = [], uvs = [], joints = [], weights = [], moves = [], indices = [], row = n + 2;
  for (let j = 0; j <= n; j++) for (let i = 0; i < row; i++) {
    const x = Math.min(i, i > n / 2 ? i - 1 : i) / n, y = j / n; // the middle column is there twice
    positions.push(x, y, .1 * Math.sin(x * 3) * Math.sin(y * 3));
    uvs.push(i > n / 2 ? x - .5 : x, y);
    joints.push(0, 1, 0, 0);
    weights.push(1 - y, y, 0, 0);
    moves.push(0, 0, Math.exp(-(((x - .5) ** 2 + (y - .5) ** 2) * 60)) * .05);
    if (i < row - 1 && j < n && i !== n / 2) { const v = j * row + i; indices.push(v, v + 1, v + row, v + 1, v + row + 1, v + row); }
  }
  const mesh = {name: 'Sheet', kind: 'wear', positions: Float32Array.from(positions), normals: Float32Array.from(positions.map((_, i) => (i % 3 === 2 ? 1 : 0))), uvs: Float32Array.from(uvs), colors: null,
    indices: Uint32Array.from(indices), groups: [{start: 0, count: indices.length, material: 0}], joints: Uint16Array.from(joints), weights: Float32Array.from(weights),
    morphs: [{name: 'up', positions: Float32Array.from(moves), normals: new Float32Array(moves.length)}]};
  return {bones: [{role: 'hips', parent: -1, position: [0, 0, 0]}, {role: 'spine', parent: 0, position: [0, 1, 0]}], materials: [{kind: 'cloth'}], meshes: [mesh]};
}

test('a lighter mesh keeps to its budget, its seams, weights and face shapes', async () => {
  const from = sheet(40), [mesh] = from.meshes, {meshes: [light]} = await simplified(from, 600), known = new Map();
  for (let v = 0; v < mesh.positions.length / 3; v++) known.set([...mesh.positions.subarray(v * 3, v * 3 + 3), ...mesh.uvs.subarray(v * 2, v * 2 + 2)].join(), v);
  assert.ok(light.indices.length / 3 <= 600 && light.indices.length / 3 > 200, `${light.indices.length / 3} triangles`);
  let seam = 0;
  for (let v = 0; v < light.positions.length / 3; v++) { // every vertex is one of the old ones, with all it had
    const old = known.get([...light.positions.subarray(v * 3, v * 3 + 3), ...light.uvs.subarray(v * 2, v * 2 + 2)].join());
    assert.ok(old !== undefined);
    near(light.weights.subarray(v * 4, v * 4 + 4), mesh.weights.subarray(old * 4, old * 4 + 4), 0);
    near(light.morphs[0].positions.subarray(v * 3, v * 3 + 3), mesh.morphs[0].positions.subarray(old * 3, old * 3 + 3), 0);
    if (light.positions[v * 3] === .5) seam++;
  }
  assert.ok(seam >= 4 && seam % 2 === 0, 'both sides of the seam lost the same vertices');
  assert.ok(Math.max(...light.morphs[0].positions) > .03, 'the shape still shows');
});

test('the skin around the eyes is thinned out last', async () => {
  const from = sheet(80), [mesh] = from.meshes, position = [.15, .15, 0];
  mesh.positions = mesh.positions.map((v, i) => (i % 3 === 2 ? Math.sin(i * 7) / 2000 : v / 5)); // rough skin, 20 cm wide
  const {meshes: [{positions: P, indices}]} = await simplified({bones: [{role: 'head', parent: -1, position: [0, 0, 0]}, {role: 'leftEye', parent: 0, position}], materials: [{kind: 'skin'}], meshes: [{...mesh, joints: mesh.joints.fill(0)}]}, 3000);
  const around = (x, y) => indices.filter((v, i) => i % 3 === 0 && Math.hypot(P[v * 3] - x, P[v * 3 + 1] - y) < .018).length;
  assert.ok(around(.15, .15) > 2 * around(.05, .05), `${around(.15, .15)} and ${around(.05, .05)} triangles`);
  assert.ok(indices.length / 3 <= 3000 && indices.length / 3 > 2500);
});

/** A square of n x n fields, one metre / 10 wide, at height(x, y) over the plane z = 0. */
function plate(n, height) {
  const positions = [], indices = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    positions.push(i / n / 10, j / n / 10, height(i / n, j / n));
    if (i < n && j < n) { const v = j * (n + 1) + i; indices.push(v, v + 1, v + n + 1, v + 1, v + n + 2, v + n + 1); }
  }
  return {positions: Float32Array.from(positions), indices: Uint32Array.from(indices)};
}

test('what lies on the skin stays above it when the skin gets rougher', () => {
  const surface = ({positions, indices}) => new Surface(positions, indices), before = surface(plate(20, () => 0)), now = surface(plate(5, (x, y) => ((x * 5 + y * 5) % 2 ? .0012 : -.0004)));
  near([before.height(.05, .05, .002), before.height(.05, .05, -.003)], [.002, -.003], 1e-7);
  assert.equal(before.height(.05, .05, .02), null);
  const brow = plate(12, () => .0002), under = P => { let n = 0; for (let i = 0; i < P.length; i += 3) if (now.height(P[i], P[i + 1], P[i + 2]) < 0) n++; return n; }, lifted = seated(brow, before, now);
  assert.ok(under(brow.positions) > 30);
  assert.equal(under(lifted), 0);
  assert.ok(lifted.every((v, i) => Math.abs(v - brow.positions[i]) < .002));
  near(seated(plate(12, () => -.001), before, now), plate(12, () => -.001).positions, 0, 'what was under the skin');
});

test('hair under a hat is left out, hair below its edge is not', () => {
  const ball = (r, rows, from, to) => { // rows of a ball from the top (0) down to `to` (1 is the bottom)
    const positions = [], indices = [], n = 24;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) {
      const a = (from + (to - from) * j / rows) * Math.PI, b = i / n * 2 * Math.PI;
      positions.push(r * Math.sin(a) * Math.cos(b), 1 + r * Math.cos(a), r * Math.sin(a) * Math.sin(b));
      if (i < n && j < rows) { const v = j * (n + 1) + i; indices.push(v, v + n + 1, v + 1, v + 1, v + n + 1, v + n + 2); }
    }
    return {positions: Float32Array.from(positions), indices: Uint32Array.from(indices), groups: [{start: 0, count: indices.length, material: 0}]};
  };
  const hair = ball(.1, 20, .02, .9), left = withoutCovered(hair, [ball(.105, 9, 0, .5)], [0, 1, 0]), height = v => hair.positions[v * 3 + 1];
  assert.ok(left.indices.length > hair.indices.length * .3 && left.indices.length < hair.indices.length * .7);
  assert.equal(left.groups[0].count, left.indices.length);
  assert.ok(left.indices.every(v => height(v) < 1.04));
  for (let i = 0, kept = new Set(left.indices); i < hair.positions.length / 3; i++) assert.ok(kept.has(i) || height(i) > .999);
});

test('vertices that nothing uses are left out', () => {
  const [mesh] = sheet(4).meshes, small = compacted({...mesh, indices: mesh.indices.slice(0, 6)});
  assert.equal(small.positions.length, 12);
  small.indices.forEach((v, i) => near(small.positions.subarray(v * 3, v * 3 + 3), mesh.positions.subarray(mesh.indices[i] * 3, mesh.indices[i] * 3 + 3), 0));
  assert.deepEqual([small.weights.length, small.uvs.length, small.morphs[0].positions.length, small.colors], [16, 8, 12, null]);
});

test('capsules fit what is round', () => {
  const ball = Array.from({length: 60}, (_, i) => { const z = 1 - i / 29.5, a = i * 2.4, r = Math.sqrt(1 - z * z); return {at: [r * Math.cos(a) * .1, r * Math.sin(a) * .1 + 1, z * .1], radius: .02}; });
  const {offset, radius} = capsule(ball);
  near(offset, [0, 1, 0], .02);
  assert.ok(radius > .08 && radius < .13);
  const {offset: a, tail: b} = capsule(Array.from({length: 80}, (_, i) => ({at: [i / 80, Math.cos(i * 2.4) * .05, Math.sin(i * 2.4) * .05], radius: .01})));
  assert.ok(Math.abs(Math.abs(a[0] - b[0]) - .9) < .05);
});

test('a ZIP file gives back what went in', async () => {
  const text = 'Größe\r\n'.repeat(40), noise = Uint8Array.from({length: 900}, mulberryBytes(4));
  const bytes = Buffer.from(await (await zip([{path: 'Textures/é.bin', bytes: noise}, {path: 'README.txt', bytes: text}])).arrayBuffer());
  const end = bytes.length - 22, files = {};
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  for (let i = 0, at = bytes.readUInt32LE(end + 16); i < bytes.readUInt16LE(end + 10); i++) {
    const [how, sum, packed, size] = [bytes.readUInt16LE(at + 10), bytes.readUInt32LE(at + 16), bytes.readUInt32LE(at + 20), bytes.readUInt32LE(at + 24)];
    const name = bytes.toString('utf8', at + 46, at + 46 + bytes.readUInt16LE(at + 28)), local = bytes.readUInt32LE(at + 42), from = local + 30 + bytes.readUInt16LE(local + 26);
    const body = bytes.subarray(from, from + packed), file = how ? inflateRawSync(body) : body;
    assert.deepEqual([file.length, crc32(file)], [size, sum]);
    files[name] = file;
    at += 46 + bytes.readUInt16LE(at + 28);
  }
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  assert.deepEqual(new Uint8Array(files['Textures/é.bin']), noise);
  assert.equal(files['README.txt'].toString(), text);
});

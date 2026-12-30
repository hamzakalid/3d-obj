// A movement from another skeleton, carried over to ours: src/motion. The source here is our own body with another standing pose, other
// names, another size and bones that lie any way, so that what comes out can be held against what went in.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {BodyModel} from '../../src/engine/body.js';
import {tPose} from '../../src/export/pose.js';
import {parsePak} from '../../src/lib/pak.js';
import {kindOf, namesFor} from '../../src/motion/read.js';
import {bodyOf, NEEDED, poseOf, qmul, retarget, turn} from '../../src/motion/retarget.js';

const open = path => new URL(`../../public/data/${path}`, import.meta.url), pak = path => parsePak(new Uint8Array(readFileSync(open(path))).buffer);
const model = new BodyModel(await pak('body.pak')), body = bodyOf(model), ONE = [0, 0, 0, 1];
const add = (a, b) => a.map((v, i) => v + b[i]), sub = (a, b) => a.map((v, i) => v - b[i]);
/** Degrees between two turns. */
const apart = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, v, i) => s + v * b[i], 0)) / Math.hypot(...a) / Math.hypot(...b))) * 180 / Math.PI;
const dice = seed => () => ((seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0) >>> 0) / 2 ** 32;

/** Mixamo's names for our joints. */
const MIXAMO = {hips: 'Hips', spine_1: 'Spine', spine_2: 'Spine1', spine_3: 'Spine2', neck: 'Neck', head: 'Head',
  ...Object.fromEntries(['left', 'right'].flatMap(s => { const S = s[0].toUpperCase() + s.slice(1); return [
    ...Object.entries({shoulder: 'Shoulder', arm: 'Arm', elbow: 'ForeArm', hand: 'Hand', leg: 'UpLeg', knee: 'Leg', foot: 'Foot', toe_base: 'ToeBase'}).map(([j, n]) => [`${s}_${j}`, S + n]),
    ...['thumb', 'index', 'middle', 'ring', 'pinky'].flatMap(f => [1, 2, 3, 4].map(i => [`${s}_hand_${f}_${i}`, `${S}Hand${f[0].toUpperCase()}${f.slice(1)}${i}`]))]; }))};

/** The movement of a pack as every joint is turned against the one it hangs on, for all 64: [frame][joint]. */
function turnsOf({meta, arrays}) {
  return Array.from({length: meta.frames}, (_, f) => body.names.map(name => {
    const j = meta.joints.indexOf(name);
    return j < 0 ? ONE : [0, 1, 2, 3].map(c => arrays.rot[(f * meta.joints.length + j) * 4 + c] / 32767);
  }));
}
/** Our body as a file from elsewhere would have it: resting in a T-pose, `size` times as large, its bones lying any way, turned by `yaw`. */
function sourceOf(clip, {size = 100, yaw = 0, rest = null, again = true, spot = false} = {}) {
  const {meta, arrays} = clip, local = turnsOf(clip), roll = dice(7), joints = body.names.filter(n => MIXAMO[n]), names = Object.fromEntries(joints.map((n, i) => [n, i]));
  const lying = joints.map(() => { const q = [roll() - .5, roll() - .5, roll() - .5, roll() - .5], l = Math.hypot(...q); return q.map(v => v / l); });
  const spin = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], t = tPose(body.p), frames = meta.frames + (again && meta.loop ? 1 : 0);
  /** Where the joints are and how they are turned in the world, for turns in the world or against their parents. */
  const pose = (turns, hips, own) => {
    const W = [], at = [];
    body.names.forEach((name, i) => {
      const p = body.parents[i];
      W[i] = own ? turns[i] : p < 0 ? turns[i] : qmul(W[p], turns[i]);
      at[i] = p < 0 ? hips : add(at[p], turn(W[p], sub(body.J[i], body.J[p])));
    });
    return {P: joints.map(n => turn(spin, at[body.at[n]].map(v => v * size))), Q: joints.map((n, j) => qmul(spin, qmul(W[body.at[n]], lying[j])))};
  };
  const stand = rest ?? pose(body.names.map(n => t[n] ?? ONE), body.p('hips'), true);
  const P = new Float32Array(frames * joints.length * 3), Q = new Float32Array(frames * joints.length * 4);
  for (let f = 0; f < frames; f++) {
    const k = f % meta.frames, hips = [0, 1, 2].map(c => body.p('hips')[c] + (arrays.root[k * 3 + c] + (c === 1 || spot ? 0 : meta.travel[c / 2] * f / meta.fps)) * body.hip);
    const now = pose(local[k], hips, false);
    now.P.forEach((p, j) => P.set(p, (f * joints.length + j) * 3));
    now.Q.forEach((q, j) => Q.set(q, (f * joints.length + j) * 4));
  }
  return {source: {names, rest: stand, frames, fps: meta.fps, P, Q}, local, pose};
}

for (const id of ['wave-friendly', 'walk-formal']) test(`${id}: what comes over is what went in, on feet that stand where they stood`, async () => {
  const clip = await pak(`anim/${id}.pak`), {source, local} = sourceOf(clip), {meta, arrays} = retarget(body, source);
  assert.deepEqual([meta.frames, meta.loop, meta.fps, meta.joints.length], [clip.meta.frames, clip.meta.loop, clip.meta.fps, 64]);
  meta.travel.forEach((v, k) => assert.ok(Math.abs(v - clip.meta.travel[k]) < .02, `goes ${meta.travel}, not ${clip.meta.travel}`));
  const worst = {};
  for (let f = 0; f < meta.frames; f++) body.names.forEach((name, i) => {
    if (!MIXAMO[name] || /_4$/.test(name)) return;
    const part = /thumb/.test(name) ? 'thumbs' : /hand_/.test(name) ? 'fingers' : /leg|knee|foot|toe/.test(name) ? 'legs' : 'rest';
    worst[part] = Math.max(worst[part] ?? 0, apart(local[f][i], [0, 1, 2, 3].map(c => arrays.rot[(f * 64 + i) * 4 + c] / 32767)));
  });
  // A leg that is all but straight is bent a little, as it is for the movements that come with the app; which way a thumb lies about itself, no skeleton tells.
  assert.ok(worst.rest < .5 && worst.fingers < .5 && worst.legs < 12 && worst.thumbs < 20, JSON.stringify(worst));
  for (let f = 0; f < meta.frames; f++) {
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(arrays.root[f * 3 + c] - clip.arrays.root[f * 3 + c]) < .012, `hips of picture ${f}: ${arrays.root.slice(f * 3, f * 3 + 3)}`);
    for (let k = 0; k < 2; k++) assert.ok(Math.abs(arrays.feet[f * 2 + k] - clip.arrays.feet[f * 2 + k]) < .035, `foot ${k} of picture ${f}: ${arrays.feet[f * 2 + k]} for ${clip.arrays.feet[f * 2 + k]}`);
    assert.ok(arrays.low[f] <= Math.min(arrays.feet[f * 2], arrays.feet[f * 2 + 1]) + 1e-6);
  }
});

test('it does not matter how large the other skeleton is or which way it looks', async () => {
  const clip = await pak('anim/wave-friendly.pak'), a = retarget(body, sourceOf(clip).source), b = retarget(body, sourceOf(clip, {size: 1.7, yaw: 2.1}).source);
  for (let i = 0; i < a.arrays.rot.length; i += 4) assert.ok(apart([0, 1, 2, 3].map(c => a.arrays.rot[i + c] / 32767), [0, 1, 2, 3].map(c => b.arrays.rot[i + c] / 32767)) < .5, `joint ${i / 4 % 64}`);
  a.arrays.root.forEach((v, i) => assert.ok(Math.abs(v - b.arrays.root[i]) < 2e-3));
});

test('one that does not come back to where it began is played once, from where the person stands', async () => {
  const clip = await pak('anim/walk-formal.pak'), half = {meta: {...clip.meta, frames: clip.meta.frames >> 1, loop: false}, arrays: clip.arrays};
  const {meta, arrays} = retarget(body, sourceOf(half).source);
  assert.deepEqual([meta.loop, meta.frames, meta.travel], [false, half.meta.frames, [0, 0]]);
  assert.ok(Math.hypot(arrays.root[0], arrays.root[2]) < .05, 'they begin where they stand');
  assert.ok(Math.abs(arrays.root.at(-1)) > .1, 'they walk away');
  assert.equal(retarget(body, sourceOf(half).source, {loop: true}).meta.loop, true);
});

test('a walk on the spot tells how fast the ground would pass, and what all but repeats is made to', async () => {
  const clip = await pak('anim/walk-formal.pak'), {meta} = retarget(body, sourceOf(clip, {spot: true}).source);
  assert.equal(meta.loop, true);
  meta.travel.forEach((v, k) => assert.ok(Math.abs(v - clip.meta.travel[k]) < .12 * Math.hypot(...clip.meta.travel), `passes at ${meta.travel}, not ${clip.meta.travel}`));
  assert.deepEqual(retarget(body, sourceOf(await pak('anim/wave-friendly.pak'), {spot: true}).source).meta.travel, [0, 0]);
  // The last picture is a little off: a hand higher, the hips lower.
  const {source} = sourceOf(clip), n = Object.keys(source.names).length, last = source.frames - 1, bent = [Math.sin(.06), 0, 0, Math.cos(.06)];
  for (const name of ['left_arm', 'spine_1']) source.Q.set(qmul(bent, [...source.Q.subarray((last * n + source.names[name]) * 4, (last * n + source.names[name]) * 4 + 4)]), (last * n + source.names[name]) * 4);
  const closed = retarget(body, source), plain = retarget(body, sourceOf(clip).source), at = (pak, f, name) => [0, 1, 2, 3].map(c => pak.arrays.rot[(f * 64 + body.at[name]) * 4 + c] / 32767);
  assert.deepEqual([closed.meta.loop, closed.meta.frames], [true, clip.meta.frames]);
  assert.ok(apart(at(closed, 0, 'left_arm'), at(plain, 0, 'left_arm')) < .01, 'it begins as it did');
  const end = apart(at(closed, clip.meta.frames - 1, 'left_arm'), at(plain, clip.meta.frames - 1, 'left_arm')), half = apart(at(closed, clip.meta.frames >> 1, 'left_arm'), at(plain, clip.meta.frames >> 1, 'left_arm'));
  assert.ok(end > 5 && end < 7.1 && half > 2.5 && half < 4.5, `the arm is off by ${half} degrees half way and by ${end} at the end`);
});

test('a small picture can be drawn of it', async () => {
  const made = retarget(body, sourceOf(await pak('anim/wave-friendly.pak')).source), at = poseOf(body, made), j = name => at[body.at[name]];
  assert.equal(at.length, 64);
  assert.ok(j('head')[1] > j('hips')[1] + .4 && j('hips')[1] > j('left_knee')[1] && j('left_knee')[1] > j('left_foot')[1] && j('left_foot')[1] > 0 && j('left_foot')[1] < .15);
  assert.ok(Math.max(j('left_hand')[1], j('right_hand')[1]) > j('spine_3')[1], 'a hand is up');
});

test('a skeleton that does not rest in a T-pose, or lacks a limb, is turned away in plain words', async () => {
  const clip = await pak('anim/wave-friendly.pak'), {source, local, pose} = sourceOf(clip);
  assert.throws(() => retarget(body, {...source, rest: pose(local[clip.meta.frames >> 1], body.p('hips'), false)}), /has to rest in a T-pose or an A-pose, and its arms are not/);
  const {left_knee: _, ...names} = source.names;
  assert.throws(() => retarget(body, {...source, names}), /It has no left knee\./);
  assert.throws(() => retarget(body, {...source, frames: 1}), /Nothing moves/);
});

test('the joints are found by the names that Mixamo, Unity, Unreal Engine and this app give them', () => {
  const bare = name => name.replace(/[^a-z0-9]/gi, '').toLowerCase(), known = names => namesFor(new Set(names.map(bare)));
  const mixamo = known(Object.values(MIXAMO));
  assert.deepEqual(Object.keys(mixamo).sort(), Object.keys(MIXAMO).sort());
  assert.deepEqual([mixamo.left_leg, mixamo.left_knee, mixamo.spine_3, mixamo.right_hand_pinky_2], ['leftupleg', 'leftleg', 'spine2', 'righthandpinky2']);
  const unity = known(['Hips', 'Spine', 'Chest', 'UpperChest', 'Neck', 'Head', 'LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot', 'LeftToes', 'RightUpperArm', 'RightLowerArm', 'RightHand', 'RightLittleProximal', 'LeftThumbProximal']);
  assert.deepEqual([unity.left_leg, unity.spine_2, unity.right_elbow, unity.right_hand_pinky_1, unity.left_hand_thumb_1, unity.left_toe_base], ['leftupperleg', 'chest', 'rightlowerarm', 'rightlittleproximal', 'leftthumbproximal', 'lefttoes']);
  assert.equal(known(['hips', 'leftUpperLeg', 'leftThumbMetacarpal', 'leftThumbProximal']).left_hand_thumb_2, 'leftthumbproximal');
  const unreal = known(['pelvis', 'spine_01', 'spine_03', 'thigh_l', 'calf_r', 'ball_l', 'clavicle_r', 'index_02_l']);
  assert.deepEqual([unreal.hips, unreal.spine_3, unreal.left_leg, unreal.right_knee, unreal.left_toe_base, unreal.right_shoulder, unreal.left_hand_index_2], ['pelvis', 'spine03', 'thighl', 'calfr', 'balll', 'clavicler', 'index02l']);
  const own = known(['Hips', 'UpperChest', 'UpperLeg_L', 'LowerLeg_R', 'Toes_L', 'Little1_R', 'Thumb3_L']);
  assert.deepEqual([own.left_leg, own.right_knee, own.left_toe_base, own.right_hand_pinky_1, own.left_hand_thumb_3], ['upperlegl', 'lowerlegr', 'toesl', 'little1r', 'thumb3l']);
  assert.equal(known(['Bone', 'Bone.001', 'Tail']), null);
  assert.ok(NEEDED.every(n => mixamo[n]));
});

test('a file is known by how it begins, whatever a phone calls it', () => {
  const bytes = text => new TextEncoder().encode(text).buffer;
  assert.equal(kindOf(bytes('glTF\x02\x00\x00\x00 and more'), 'document'), 'glb');
  assert.equal(kindOf(bytes('Kaydara FBX Binary  \x00\x1a\x00'), '1000012345'), 'fbx');
  assert.equal(kindOf(bytes('; FBX 7.4.0 project file'), 'walk'), 'fbx');
  assert.equal(kindOf(bytes('glTF\x02\x00\x00\x00'), 'wrongly named.fbx'), 'glb');
  assert.equal(kindOf(bytes('something else'), 'Walk.FBX'), 'fbx');
  assert.equal(kindOf(bytes('something else'), 'notes.txt'), null);
  assert.equal(kindOf(bytes(''), ''), null);
});

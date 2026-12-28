// The GLB, VRM and USDZ writers, checked with what three.js makes of their files.
import assert from 'node:assert/strict';
import test from 'node:test';
import {AnimationMixer, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {mulberry32} from '../../src/engine/body.js';
import {writeGlb} from '../../src/export/glb.js';
import {withTones} from '../../src/export/locks.js';
import {deformed, matrix, placed, posed, restPlaces, shortWay} from '../../src/export/pose.js';
import {writeUsdz} from '../../src/export/usdz.js';
import {swinging, writeVrm} from '../../src/export/vrm.js';
import {crc32} from '../../src/export/zip.js';

const ONE = [0, 0, 0, 1], FRAMES = 7;
const BONES = [['Hips', 'hips', -1, [0, .9, 0]], ['Spine', 'spine', 0, [0, .2, .01]], ['Head', 'head', 1, [0, .4, 0]], ['LeftEye', 'leftEye', 2, [.03, .08, .1]], ['RightEye', 'rightEye', 2, [-.03, .08, .1]],
  ['LeftUpperArm', 'leftUpperArm', 1, [.2, .3, 0]], ['LeftUpperArmTwist1', null, 5, [.1, 0, 0]], ['LeftLowerArm', 'leftLowerArm', 5, [.3, 0, 0]], ['Hair_01_01', null, 2, [.09, 0, -.02]], ['Hair_01_02', null, 8, [.01, -.1, 0]], ['Hair_01_03', null, 9, [0, -.1, -.05]]];

/** Somebody small with everything a character can have: a clip, a cup in the hand with a spoon in it, face shapes, swinging hair. */
function sample() {
  const rng = mulberry32(5), many = (n, make) => Float32Array.from({length: n}, make), turn = most => { const v = [rng() - .5, rng() - .5, rng() - .5], l = Math.hypot(...v), a = rng() * most / 2; return [...v.map(x => x / l * Math.sin(a)), Math.cos(a)]; };
  const bones = BONES.map(([name, role, parent, position]) => ({name, role, parent, position, kind: name.includes('Twist') ? 'twist' : role ? 'body' : 'hair'}));
  restPlaces(bones).forEach((p, i) => { bones[i].inverseBind = matrix(ONE, p.map(v => -v)); });
  const mesh = (name, kind, n, from, material, more = {}) => {
    const positions = many(n * 3, (_, i) => (i % 3 === 1 ? .7 + rng() : rng() - .5)), joints = Uint16Array.from({length: n * 4}, (_, i) => (i % 4 < 2 ? from[Math.floor(rng() * from.length)] : 0));
    return {name, kind, positions, normals: many(n * 3, (_, i) => (i % 3 === 2 ? 1 : 0)), uvs: many(n * 2, (_, i) => ((i >> 1) * 7 + i % 2 * 3 + .5) / 1024), colors: null, indices: Uint32Array.from({length: n}, (_, i) => i),
      groups: [{start: 0, count: n, material}], joints, weights: many(n * 4, (_, i) => [180 / 255, 75 / 255, 0, 0][i % 4]), morphs: [], ...more};
  };
  const face = ['happy', 'relaxed', 'blink', 'laughing'].map((name, k) => ({name, positions: many(90, (_, i) => (i % 9 === k ? .01 : 0)), normals: new Float32Array(90)})), thing = {...mesh('cup', 'object', 6, [0], 2), joints: null, weights: null};
  const roll = () => { const a = rng(); return [Math.sin(a), 0, 0, Math.cos(a)]; }; // twist helpers only roll about their limb
  const track = (n, value) => many(FRAMES * n, value), turns = i => shortWay(Float32Array.from(Array.from({length: FRAMES}, () => (i === 6 ? roll() : turn(3))).flat()));
  const paint = (name, kind, more) => ({name, kind, color: [.5, .4, .3], opacity: 1, roughness: .6, metalness: 0, map: null, normalMap: null, ormMap: null, emissive: null, alpha: 'opaque', cutoff: 0, doubleSided: false, coat: null, sheen: null, ior: 1.5, specular: 1, ...more});
  return {name: 'Ann-1', height: 1.7, credits: ['Body: "someone", CC0'], bones,
    meshes: [mesh('Body', 'body', 30, [0, 1, 2, 5, 6, 7], 0, {morphs: face}), mesh('Curls', 'hair', 60, [8, 9, 10], 1, {colors: many(180, (_, i) => .3 + .7 * Math.floor(i / 9) / 20)})],
    materials: [paint('Skin', 'skin'), paint('Curls', 'hair', {doubleSided: true, shade: [.6, .6, .6]}), paint('China', 'object')],
    clips: [{id: 'wave', name: 'Wave', loop: true, fps: 30, seconds: (FRAMES - 1) / 30, times: track(1, (_, f) => f / 30), hips: track(3, () => rng()), turns: Object.fromEntries([0, 1, 2, 5, 6, 7, 8, 9].map(i => [i, turns(i)])),
      props: [{prop: 0, positions: track(3, () => rng()), turns: turns(), sizes: track(3, () => 1)}, {prop: 1, positions: track(3, () => rng()), turns: turns(), sizes: track(3, () => 1)}]},
    {id: 'stand', name: 'Stand', loop: false, fps: 30, seconds: (FRAMES - 1) / 30, times: track(1, (_, f) => f / 30), hips: track(3, (_, i) => [0, .9, 0][i % 3]), turns: {}, props: []}],
    props: [{name: 'Cup', bone: 7, within: -1}, {name: 'Spoon', bone: -1, within: 0}].map(p => ({...p, type: 'cup', position: [0, .1, 0], turn: ONE, size: [1, 1, 1], shown: false, meshes: [thing]})),
    springs: {chains: [{bones: [8, 9, 10], stiffness: .1, drag: 3, gravity: 9.8, radius: .02, beside: null}], colliders: [{bone: 2, offset: [0, .05, 0], tail: [0, .1, 0], radius: .2}]}, expression: {relaxed: .7}};
}

const parts = bytes => { const n = new DataView(bytes.buffer).getUint32(12, true); return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + n))); };
const load = bytes => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(0), '');

for (const [axes, small, most] of [['blender', false, 3e-5], ['godot', false, 3e-5], ['web', true, 6e-4]]) test(`a GLB for ${axes} moves as recorded`, async () => {
  const character = sample(), {scene, animations} = await load(await writeGlb(character, {axes, small})), mixer = new AnimationMixer(scene), p = new Vector3();
  assert.deepEqual(animations.map(a => a.name), ['Wave', 'Stand']);
  for (const [c, clip] of [...character.clips, character.clips[0]].entries()) {
    mixer.stopAllAction();
    mixer.clipAction(animations[c % 2]).play();
    for (const f of [0, 3, FRAMES - 2]) {
      mixer.setTime(f / 30);
      scene.updateMatrixWorld(true);
      const pose = posed(character, clip, f), seen = placed(character, pose, clip, f);
      for (const mesh of character.meshes) {
        const want = deformed(mesh, character, pose).positions, got = scene.getObjectByName(mesh.name), {uv} = got.geometry.attributes;
        for (let v = 0; v < uv.count; v++) { // a small file orders its vertices anew
          const from = Math.round((uv.getX(v) * 1024 - .5) / 7);
          got.getVertexPosition(v, p).applyMatrix4(got.matrixWorld);
          assert.ok(p.distanceTo(new Vector3(...want.subarray(from * 3, from * 3 + 3))) < most, `${mesh.name} ${from} is ${p.distanceTo(new Vector3(...want.subarray(from * 3, from * 3 + 3)))} off`);
        }
      }
      for (const [i, {name}] of character.props.entries()) {
        const o = scene.getObjectByName(name), want = seen.find(s => s.prop === i);
        if (want) assert.ok(o.getWorldPosition(p).distanceTo(new Vector3(...want.position)) < most);
        else assert.ok(o.matrixWorld.getMaxScaleOnAxis() < .001);
      }
    }
  }
});

test('bones rest as the programs want them', async () => {
  const character = sample(), node = (json, name) => json.nodes.find(n => n.name === name), godot = parts(await writeGlb(character, {axes: 'godot'})), blender = parts(await writeGlb(character, {axes: 'blender'}));
  assert.equal(node(blender, 'Ann-1').children.length, 3);
  assert.equal(node(godot, 'Ann-1'), undefined); // Godot calls its scene like that
  assert.deepEqual(node(godot, 'LeftUpperArm').rotation, [.5, .5, -.5, .5]);
  assert.ok(node(godot, 'Cup').scale.every(v => v > 0));
  assert.deepEqual(node(blender, 'LeftUpperArmTwist1').translation, [0, 0, 0]);
  near(node(blender, 'LeftLowerArm').translation, [0, .3, 0]); // y runs along the limb
  assert.deepEqual(blender.meshes[0].extras.targetNames, ['happy', 'relaxed', 'blink', 'laughing']);
});
const near = (a, b, most = 1e-6) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= most, `${a} instead of ${b}`));

test('tones instead of colours keep every triangle and the brightness', () => {
  const {meshes: [, curls], materials} = withTones(sample()), before = sample().meshes[1];
  assert.equal(curls.colors, null);
  assert.deepEqual([...curls.indices].sort((a, b) => a - b), [...before.indices]);
  assert.equal(new Set(materials.map(m => m.name)).size, materials.length);
  for (const g of curls.groups) for (let i = g.start; i < g.start + g.count; i++) near([before.colors[curls.indices[i] * 3] * .5], [materials[g.material].color[0]], .07);
});

test('a VRM avatar has bones, faces and swinging hair', async () => {
  const {extensions: {VRMC_vrm: vrm, VRMC_springBone: hair}, nodes, meshes} = parts(await writeVrm(sample(), {}));
  for (const [, role] of BONES.filter(b => b[1])) assert.equal(nodes[vrm.humanoid.humanBones[role].node].name.toLowerCase(), role.toLowerCase());
  assert.ok(nodes.every(n => !n.rotation && !n.scale));
  assert.deepEqual(vrm.expressions.preset.neutral.morphTargetBinds, [{node: nodes.findIndex(n => n.name === 'Body'), index: 1, weight: .7}]);
  assert.deepEqual(Object.keys(vrm.expressions.custom), ['laughing']);
  near(vrm.lookAt.offsetFromHeadBone, [0, .08, .1]);
  assert.deepEqual(hair.springs[0].joints.map(j => nodes[j.node].name), ['Hair_01_01', 'Hair_01_02', 'Hair_01_03']);
  assert.ok(meshes[1].primitives.every(p => !p.attributes.COLOR_0));
});

test('a VRM 0 avatar looks the other way', async () => {
  const character = sample(), {extensions: {VRM: vrm}, nodes} = parts(await writeVrm(character, {version: 0})), node = name => nodes.find(n => n.name === name);
  near(node('LeftUpperArm').translation, [-.2, .3, 0]);
  near(node('LeftEye').translation, [-.03, .08, -.1]);
  assert.equal(nodes[vrm.humanoid.humanBones.find(b => b.bone === 'leftLowerArm').node].name, 'LeftLowerArm');
  assert.deepEqual(vrm.blendShapeMaster.blendShapeGroups.map(g => g.presetName), ['neutral', 'joy', 'fun', 'blink', 'unknown']);
  assert.equal(vrm.secondaryAnimation.boneGroups.length, 1);
});

test('hair does not rest inside what it bumps into', () => {
  const {springs, bones} = sample(), {colliders, chains: [chain]} = swinging(springs, bones), places = restPlaces(bones);
  assert.equal(colliders.length, 2);
  assert.ok(colliders[1].radius < .2 && chain.colliders[0] === 1);
  assert.ok(chain.joints.every(j => j.radius >= 0 && j.radius <= .02 && j.drag > 0 && j.drag < 1));
  const {offset, radius} = colliders[1], head = places[2];
  for (const b of chain.bones.slice(1)) assert.ok(Math.hypot(...places[b].map((v, k) => v - head[k] - offset[k])) >= radius);
});

test('the files in a USDZ start at multiples of 64 bytes', async () => {
  const character = {...sample(), bones: [], clips: []}, plain = m => ({...m, joints: null, weights: null, morphs: []});
  const bytes = await writeUsdz({...character, meshes: character.meshes.map(plain), props: character.props.map((p, i) => ({...p, bone: -1, shown: !i}))}), view = new DataView(bytes.buffer), end = bytes.length - 22;
  let at = view.getUint32(end + 16, true), first = null;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  for (let i = 0; i < view.getUint16(end + 10, true); i++) {
    const start = view.getUint32(at + 42, true), size = view.getUint32(at + 24, true), from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true), body = bytes.subarray(from, from + size);
    assert.equal(from % 64, 0);
    assert.equal(view.getUint16(at + 10, true), 0); // not compressed
    assert.equal(view.getUint32(at + 16, true), crc32(body));
    first ??= new TextDecoder().decode(body);
    at += 46 + view.getUint16(at + 28, true);
  }
  assert.ok(first.startsWith('#usda 1.0') && first.includes('defaultPrim = "Ann_1"') && first.includes('def Xform "Cup"') && !first.includes('def Xform "Spoon"'));
  assert.ok(first.includes('Body: \\"someone\\", CC0'));
  const faces = [...first.matchAll(/faceVertexCounts = \[([^\]]*)\]/g)].map(m => m[1].split(',').length);
  assert.equal(faces.reduce((a, b) => a + b), 10 + 20 * 2 + 2); // hair also from behind
});

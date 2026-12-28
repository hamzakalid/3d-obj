import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {parsePak} from '../../src/lib/pak.js';

globalThis.self ??= globalThis; // three.js expects a browser
const THREE = await import('three/webgpu');
const {BodyModel} = await import('../../src/engine/body.js');
const {Build} = await import('../../src/engine/build.js');
const {pack, unpack} = await import('../../src/engine/parcel.js');
const {Rig} = await import('../../src/engine/rig.js');

const pak = async path => {
  const file = await readFile(new URL(`../../public/data/${path}`, import.meta.url));
  return parsePak(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
};
const model = new BodyModel(await pak('body.pak'));
const map = Object.assign(new THREE.DataTexture(new Uint8Array(4), 1, 1), {userData: {top: .5}});
const paint = {skin: {material: null, mouth: null, tongue: null}, eyes: {material: null}};

async function build(spec, hair) {
  const it = new Build(model, spec, new Rig(model), {current: null});
  const wear = await Promise.all(['tshirt', 'jeans'].map(async id => ({id, materials: [], pak: await pak(`wear/${id}.pak`)})));
  await it.dress({wear, hair: [{id: hair, maps: Array(4).fill(map), pak: await pak(`hair/${hair}.pak`)}], ...paint});
  return it;
}
const far = (a, b) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0);

test('a figure that is only reshaped is close to one built anew', async () => {
  const from = {seed: 4, gender: 0, weight: 0, wear: [], hair: []}, to = {...from, weight: .4, heightCm: 176};
  const quick = await build(from, 'long-straight'), slow = await build(to, 'long-straight');
  quick.reshape(to);
  const at = b => [b.body, ...b.worn.map(w => w.mesh), ...b.hair.map(h => h.mesh)].map(m => m.geometry.attributes.position.array);
  const [[body, ...cloth], [body2, ...cloth2]] = [at(quick), at(slow)];
  assert.ok(far(body, body2) < 1e-6);
  cloth.forEach((P, i) => assert.ok(far(P, cloth2[i]) < .03, `part ${i} is ${far(P, cloth2[i])} m off`));
  const [a, b] = [quick, slow].map(it => it.hair[0].mesh.skeleton);
  a.boneInverses.forEach((m, i) => assert.ok(far(m.elements, b.boneInverses[i].elements) < 1e-6, `bone ${i}`));
  assert.ok(far(quick.hair[0].swing.rest, slow.hair[0].swing.rest) < 1e-6);
});

test('a build can be called off on the way', async () => {
  const it = new Build(model, {seed: 1, gender: 1, wear: []}, new Rig(model), {current: null});
  assert.equal(await it.dress({wear: [], hair: [], ...paint}, async () => {}, () => true), false);
  it.dispose();
  assert.equal(it.group.children.filter(o => o.isMesh).length, 0);
});

test('materials survive the way out of a worker', async () => {
  const shared = Object.assign(new THREE.DataTexture(new Uint8Array([1, 2, 3, 4]), 1, 1), {colorSpace: THREE.SRGBColorSpace, userData: {shared: true}});
  const material = new THREE.MeshPhysicalMaterial({map: shared, roughnessMap: shared, color: '#804020', sheen: .3, clearcoat: .5, normalScale: new THREE.Vector2(1, -1), alphaTest: .4, side: THREE.DoubleSide});
  const sent = new Set(), got = new Map(), post = async v => unpack(structuredClone(await pack(v, sent)), got);
  const [one, {two}] = [await post([material]), await post({two: material})];
  for (const m of [one[0], two]) {
    assert.ok(m.isMeshPhysicalMaterial);
    for (const k of ['roughness', 'sheen', 'clearcoat', 'alphaTest', 'side']) assert.equal(m[k], material[k], k);
    assert.equal(m.color.getHex(), material.color.getHex());
    assert.deepEqual(m.normalScale.toArray(), [1, -1]);
    assert.equal(m.map, m.roughnessMap);
    assert.equal(m.map.colorSpace, THREE.SRGBColorSpace);
    assert.deepEqual([...m.map.image.data], [1, 2, 3, 4]);
  }
  assert.equal(one[0].map, two.map, 'a shared texture is made once');
});

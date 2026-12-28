import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {parsePak} from '../../src/lib/pak.js';

globalThis.self ??= globalThis; // three.js expects a browser
const THREE = await import('three/webgpu');
const {BodyModel} = await import('../../src/engine/body.js');
const {Build} = await import('../../src/engine/build.js');
const {together} = await import('../../src/engine/cloth.js');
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

/** Somebody in these clothes, all of one grey cloth. */
async function wearing(...ids) {
  const it = new Build(model, {seed: 4, gender: 0}, new Rig(model), {current: null});
  const wear = together(await Promise.all(ids.map(async id => ({id, pak: await pak(`wear/${id}.pak`)}))));
  await it.dress({wear: wear.map(w => ({...w, materials: w.pak.meta.groups.map(() => new THREE.MeshPhysicalMaterial({map}))})), hair: [], ...paint});
  return it;
}

test('a coat falls the way the skirt below it does, and the skirt is no wider for the coat', async () => {
  const [bare, coated] = [await wearing('tshirt_tucked', 'skirt_maxi'), await wearing('tshirt_tucked', 'skirt_maxi', 'rb_coat_winter_women')];
  const {skirts: [skirt], worn} = coated, mesh = id => worn.find(w => w.mesh.name === id).mesh;
  assert.equal(mesh('rb_coat_winter_women').skeleton, skirt.skeleton);
  assert.notEqual(mesh('tshirt_tucked').skeleton, skirt.skeleton);
  assert.ok(far(...[skirt, bare.skirts[0]].map(s => s.limbs.map(l => l.ra))) < .005);
  const {position, skinIndex, skinWeight} = mesh('rb_coat_winter_women').geometry.attributes, v = (position.array.findIndex((y, i) => i % 3 === 1 && y < skirt.top - .3) - 1) / 3;
  const strings = [0, 1, 2, 3].reduce((sum, k) => sum + (skinIndex.array[v * 4 + k] >= coated.rig.bones.length ? skinWeight.array[v * 4 + k] : 0), 0);
  assert.ok(strings > 60000, 'its hem hangs on the strings of the skirt');
});

test('a jacket shows its own shirt, down to the trousers, until something else is worn below it', async () => {
  const groups = it => it.body.geometry.groups.map(g => g.materialIndex), shirtLining = model.meta.groups.length + 1;
  const alone = await wearing('rb_jacket_denim', 'rb_jeans_blue'), over = await wearing('rb_jacket_denim', 'rb_jeans_blue', 'tshirt');
  const size = it => it.cloth.find(w => w.id === 'rb_jacket_denim').pak.arrays.index.length;
  assert.ok(size(over) < size(alone) * .95);
  assert.ok(groups(alone).includes(shirtLining) && !groups(over).includes(shirtLining));
});

/** Small three-cornered holes in cloth, by the places of their corners. */
function holes({arrays: {position: P, index}}) {
  const at = v => [0, 1, 2].map(k => Math.round(P[v * 3 + k] * 1e5)).join(), long = (a, b) => far(a.split(','), b.split(',')) / 1e5;
  const cloth = new Set(), edges = new Map(), next = new Map(), found = new Set();
  for (let t = 0; t < index.length; t += 3) {
    const corners = [0, 1, 2].map(k => at(index[t + k])).sort();
    cloth.add(corners.join('|'));
    for (const e of new Set([[0, 1], [1, 2], [0, 2]].map(([i, j]) => `${corners[i]}|${corners[j]}`))) edges.set(e, (edges.get(e) ?? 0) + 1);
  }
  for (const [e, n] of edges) {
    const [a, b] = e.split('|');
    if (n === 1 && a !== b) for (const [x, y] of [[a, b], [b, a]]) next.set(x, (next.get(x) ?? new Set()).add(y));
  }
  for (const [a, to] of next) for (const b of to) for (const c of next.get(b)) {
    const corners = [a, b, c].sort().join('|');
    if (to.has(c) && !cloth.has(corners) && Math.max(long(a, b), long(b, c), long(c, a)) < .05) found.add(corners);
  }
  return found.size;
}

test('one cannot look through the seams of a jacket that goes without its shirt', async () => {
  const shirt = {pak: await pak('wear/rb_shirt_white.pak')}, items = JSON.parse(await readFile(new URL('../../public/data/wear/index.json', import.meta.url)));
  for (const {id} of items.filter(i => i.shirt)) {
    const [, jacket] = together([shirt, {pak: await pak(`wear/${id}.pak`)}]);
    assert.ok(holes(jacket.pak) < 3, `${id}: ${holes(jacket.pak)}`);
  }
});

test('a robe under a jacket has no wide sleeves, a dress keeps its narrow ones', async () => {
  const size = (it, id) => it.cloth.find(w => w.id === id).pak.arrays.index.length;
  const [alone, below, dress, under] = [await wearing('robe_monk'), await wearing('robe_monk', 'rb_coat_winter'), await wearing('dress_maxi'), await wearing('dress_maxi', 'rb_coat_winter')];
  assert.ok(size(below, 'robe_monk') < size(alone, 'robe_monk') * .97);
  assert.equal(size(under, 'dress_maxi'), size(dress, 'dress_maxi'));
  const {position: P, index} = below.cloth.find(w => w.id === 'robe_monk').pak.arrays;
  assert.ok(Math.max(...[...index].map(v => Math.abs(P[v * 3]))) < Math.max(...[...alone.cloth[0].pak.arrays.index].map(v => Math.abs(P[v * 3]))) - .1);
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

test('skin beside what clothes hide sinks under the cloth, but not where the cloth ends', async () => {
  const at = async id => {
    const it = await wearing(id, 'jeans'), sunk = it.edges([it.worn.find(w => w.mesh.name === id).pak]), P = model.a.position;
    return {sunk, most: (from, to) => Math.max(0, ...[...sunk].filter(([v]) => P[v * 3 + 1] > from && P[v * 3 + 1] < to && Math.abs(P[v * 3]) < .12).map(([, by]) => by))};
  };
  const [vest, polo] = [await at('rb_tank_sport'), await at('roll_neck')];
  assert.ok([...vest.sunk.values()].every(by => by > 0 && by <= .0101) && vest.most(1.2, 1.5) > .005, 'the skin at the armholes makes room');
  assert.ok(polo.most(1.4, 1.6) < .004, 'nobody looks in between a high collar and the neck');
});

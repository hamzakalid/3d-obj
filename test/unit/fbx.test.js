import assert from 'node:assert/strict';
import test from 'node:test';
import {inflateSync} from 'node:zlib';
import {angles, astray, bestOrder, ORDERS, quaternion} from '../../src/export/euler.js';
import {real, titled, toBytes} from '../../src/export/fbx-file.js';
import {writeFbx} from '../../src/export/fbx.js';
import {matrix, times, turned} from '../../src/export/pose.js';
import {readme} from '../../src/export/readme.js';
import {scriptName, unityScript} from '../../src/export/unity-script.js';
import {TARGETS} from '../../src/export/targets.js';
import {mulberry32} from '../../src/engine/body.js';

const about = (axis, degrees) => { const a = degrees * Math.PI / 360, l = Math.hypot(...axis); return [...axis.map(v => v / l * Math.sin(a)), Math.cos(a)]; };
const apart = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, v, i) => s + v * b[i], 0)))) * 180 / Math.PI;
const near = (a, b, most, what = '') => { assert.equal(a.length, b.length, what); a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= most, `${what} ${i}: ${v} is not ${b[i]}`)); };

/** A reader of its own for these files: {name, values, nodes}. */
function read(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), text = (at, n) => new TextDecoder().decode(bytes.subarray(at, at + n));
  const ARRAYS = {f: Float32Array, d: Float64Array, i: Int32Array, l: BigInt64Array, b: Uint8Array};
  const value = at => {
    const type = text(at, 1), size = view.getUint32(at + 1, true);
    if (type === 'S' || type === 'R') return [type === 'S' ? text(at + 5, size) : bytes.slice(at + 5, at + 5 + size), at + 5 + size];
    if (ARRAYS[type]) {
      const packed = view.getUint32(at + 5, true), length = view.getUint32(at + 9, true), body = bytes.slice(at + 13, at + 13 + length);
      const plain = packed ? new Uint8Array(inflateSync(body)) : body;
      assert.equal(plain.length, size * ARRAYS[type].BYTES_PER_ELEMENT);
      return [new ARRAYS[type](plain.buffer, 0, size), at + 13 + length];
    }
    return {I: () => [view.getInt32(at + 1, true), at + 5], L: () => [view.getBigInt64(at + 1, true), at + 9], D: () => [view.getFloat64(at + 1, true), at + 9], C: () => [view.getUint8(at + 1) === 1, at + 2]}[type]();
  };
  const node = at => {
    const [end, count, length] = [0, 4, 8].map(o => view.getUint32(at + o, true)), named = bytes[at + 12], name = text(at + 13, named), values = [], nodes = [];
    if (!end) return [null, at + 13];
    let here = at + 13 + named;
    const from = here;
    for (let i = 0; i < count; i++) { const [v, next] = value(here); values.push(v); here = next; }
    assert.equal(here - from, length, name);
    while (here < end) { const [child, next] = node(here); here = next; if (child) nodes.push(child); else assert.equal(here, end, name); }
    return [{name, values, nodes, get: n => nodes.find(c => c.name === n)}, end];
  };
  assert.equal(text(0, 20), 'Kaydara FBX Binary  ');
  const nodes = [];
  for (let at = 27; ;) { const [n, next] = node(at); if (!n) break; nodes.push(n); at = next; }
  return {version: view.getUint32(23, true), get: n => nodes.find(c => c.name === n)};
}

test('angles give back the turns, in every order, without jumps', () => {
  const rng = mulberry32(5), any = () => [rng() - .5, rng() - .5, rng() - .5];
  ORDERS.forEach((_, order) => {
    const free = Array.from({length: 200}, () => about(any(), rng() * 360));
    const straight = [90, -90, 89.9999, -89.9999].flatMap(b => [[20, b, 40], [b, 20, 40], [40, 20, b], [b, b, b]]).map(a => quaternion(...a, order)); // where two axes fall together
    for (const q of [...free, ...straight]) assert.ok(apart(quaternion(...angles(q, order), order), q) < .02, `order ${order}: ${q}`);
    // Round and round about one axis, with a slow sway: the numbers must run on past 180.
    const turning = Array.from({length: 120}, (_, i) => times(about([0, 1, 0], Math.sin(i / 20) * 10), about([1, 0, 0], i * 12))), track = angles(turning.flat(), order);
    turning.forEach((q, i) => assert.ok(apart(quaternion(...track.subarray(i * 3, i * 3 + 3), order), q) < .02));
    for (let i = 3; i < track.length; i++) assert.ok(Math.abs(track[i] - track[i - 3]) < 90, `order ${order} jumps from ${track[i - 3]} to ${track[i]}`);
  });
});

test('the best order keeps straight lines between frames near the real way', () => {
  const swing = Array.from({length: 40}, (_, i) => times(about([0, 1, 0], 88 + Math.sin(i / 3) * 6), about([1, 0, 1], i * 7))).flat();
  const ways = ORDERS.map((_, order) => astray(swing, order));
  assert.ok(ways[0] > 1 && ways[bestOrder([swing])] <= .25);
  assert.equal(ways[bestOrder([swing], 0)], Math.min(...ways));
  assert.equal(bestOrder([[...about([1, 0, 0], 3), ...about([1, 0, 0], 5)]]), 0, 'the usual order where it is good enough');
});

test('what is written can be read', async () => {
  const long = Float32Array.from({length: 3000}, (_, i) => i / 7), bytes = await toBytes([['A', [1, -5n, real(.5), true, 'Zoë', new Uint8Array([1, 2]), Int32Array.of(3, 4), long], [['B', [titled('Body', 'Model')]], ['C', [], []]]]], 'test');
  const {version, get} = read(bytes), a = get('A');
  assert.equal(version, 7400);
  assert.deepEqual(a.values.slice(0, 5), [1, -5n, .5, true, 'Zoë']);
  assert.deepEqual([...a.values[5], ...a.values[6]], [1, 2, 3, 4]);
  assert.deepEqual(a.values[7], long);
  assert.equal(a.get('B').values[0], 'Body\0\x01Model');
  assert.ok(bytes.length < 12000, 'long lists are packed');
});

/** Two bones, a ribbon with a face shape on them, and a cup in the hand. */
function sample() {
  const ONE = [0, 0, 0, 1], n = 5, own = (name, role, parent, position, at) => ({name, role, parent, position, kind: 'body', inverseBind: matrix(ONE, at.map(v => -v))});
  const flat = {normals: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), uvs: Float32Array.from([0, 0, 1, 0, 1, 1, 0, 1]), indices: Uint32Array.from([0, 1, 2, 0, 2, 3]), colors: null, groups: [{start: 0, count: 6, material: 0}]};
  const mesh = {name: 'Body', kind: 'body', ...flat, positions: Float32Array.from([0, 1, 0, 1, 1, 0, 1, 2, 0, 0, 2, 0]), joints: Uint16Array.from([0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0]),
    weights: Float32Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, .25, .75, 0, 0]), morphs: [{name: 'blink', positions: Float32Array.from([0, 0, 0, 0, .1, 0, 0, 0, 0, 0, 0, 0]), normals: new Float32Array(12)}]};
  const material = name => ({name, kind: 'cloth', color: [.5, .5, .5], opacity: 1, roughness: .5, metalness: 0, map: null, normalMap: null, ormMap: null, emissive: null, alpha: 'opaque', cutoff: 0, doubleSided: true, specular: 1});
  const clip = {id: 'wave', name: 'Friendly wave', loop: true, fps: 30, seconds: (n - 1) / 30, travel: [0, 1.5], times: Float32Array.from({length: n}, (_, f) => f / 30), hips: Float32Array.from({length: n * 3}, (_, i) => (i % 3 === 1 ? 1 + i / 100 : 0)),
    turns: {1: Float32Array.from(Array.from({length: n}, (_, f) => about([0, 0, 1], f * 10)).flat())}, props: [{prop: 0, positions: Float32Array.from({length: n * 3}, () => .1), turns: Float32Array.from(Array.from({length: n}, () => ONE).flat()), sizes: new Float32Array(n * 3).fill(1)}]};
  return {name: 'Sample', height: 2, credits: ['Body: somebody'], bones: [own('Hips', 'hips', -1, [0, 1, 0], [0, 1, 0]), own('Hand', 'leftHand', 0, [1, 0, 0], [1, 1, 0])], meshes: [mesh], materials: [material('Cloth')],
    clips: [clip, {...clip, id: 'still', name: 'Standing still', loop: false, travel: [0, 0], turns: {}, props: []}],
    props: [{name: 'Cup', type: 'cup', bone: 1, within: -1, position: [.1, .1, .1], turn: ONE, size: [1, 1, 1], shown: false, meshes: [{name: 'Cup', ...flat, positions: mesh.positions}]}]};
}
const objects = file => { const all = file.get('Objects').nodes, links = file.get('Connections').nodes.map(c => c.values); return {of: kind => all.filter(o => o.name === kind), links, named: (kind, name) => all.find(o => o.name === kind && o.values[1].startsWith(`${name}\0`))}; };
const property = (node, name) => node.get('Properties70').nodes.find(p => p.values[0] === name)?.values.slice(4);

test('an FBX file holds the bones, the mesh, its shape and the movements', async () => {
  const {file, textures} = await writeFbx(sample()), fbx = read(file), {of, links, named} = objects(fbx);
  assert.deepEqual(textures, []);
  const ids = new Set([0n, ...fbx.get('Objects').nodes.map(o => o.values[0])]);
  assert.equal(ids.size, fbx.get('Objects').nodes.length + 1, 'every number is given once');
  for (const [, from, to] of links) assert.ok(ids.has(from) && ids.has(to));
  near(property(named('Model', 'Hips'), 'Lcl Translation'), [0, 100, 0], 1e-4);
  near(of('Geometry').find(g => g.values[2] === 'Mesh').get('Vertices').values[0], [0, 100, 0, 100, 100, 0, 100, 200, 0, 0, 200, 0], 1e-4);
  const skins = of('Deformer').filter(d => d.values[2] === 'Cluster'), hand = skins.find(d => d.values[1].startsWith('Hand\0') || d.values[1].includes('Hand'));
  near([...hand.get('Weights').values[0]], [1, 1, .75], 1e-6);
  near([...hand.get('TransformLink').values[0]].slice(12, 15), [100, 100, 0], 1e-4);
  assert.deepEqual(of('AnimationStack').map(s => s.values[1].split('\0')[0]), ['Friendly wave', 'Standing still']);
  // The movement that does not turn the hand still says so, or the hand would stay as the other one left it.
  const curves = clip => { const stack = named('AnimationStack', clip).values[0], layers = links.filter(l => l[2] === stack).map(l => l[1]); return links.filter(l => layers.includes(l[2])).map(l => l[1]); };
  const drives = (clip, node, what) => links.find(l => l[3] === what && l[2] === named('Model', node).values[0] && curves(clip).includes(l[1]))?.[1];
  for (const clip of ['Friendly wave', 'Standing still']) assert.ok(drives(clip, 'Hand', 'Lcl Rotation'), clip);
  const last = (clip, node, what, axis) => { const id = links.find(l => l[2] === drives(clip, node, what) && l[3] === `d|${axis}`)[1]; const curve = of('AnimationCurve').find(c => c.values[0] === id); return [Number(curve.get('KeyTime').values[0].at(-1)), curve.get('KeyValueFloat').values[0].at(-1)]; };
  const [when, turn] = last('Friendly wave', 'Hand', 'Lcl Rotation', 'Z');
  assert.equal(when, 4 * 46186158000 / 30);
  near([turn], [40], 1e-3);
  near([last('Friendly wave', 'Cup', 'Lcl Scaling', 'X')[1]], [1], 1e-6);
  assert.ok(last('Standing still', 'Cup', 'Lcl Scaling', 'X')[1] < .001, 'an object that is not used is not to be seen');
});

test('glass is written as clear, everything else as solid', async () => {
  const see = async change => {
    const character = sample();
    Object.assign(character.materials[0], change);
    const cloth = objects(read((await writeFbx(character)).file)).named('Material', 'Cloth');
    return [...property(cloth, 'TransparencyFactor'), ...property(cloth, 'Opacity')]; // Unity reads the second
  };
  near(await see({}), [0, 1], 1e-6);
  near(await see({alpha: 'blend', opacity: .25}), [.75, .25], 1e-6);
});

test('units, axes and back sides follow the program', async () => {
  const metres = objects(read((await writeFbx(sample(), {unit: 'm'})).file));
  near(property(metres.named('Model', 'Hips'), 'Lcl Translation'), [0, 1, 0], 1e-6);
  const {file} = await writeFbx(sample(), {up: 'z', objects: 'bones', backs: true, blink: true}), fbx = read(file), {of, named} = objects(fbx), setting = name => fbx.get('GlobalSettings').get('Properties70').nodes.find(p => p.values[0] === name).values[4];
  assert.deepEqual(['UpAxis', 'UpAxisSign', 'FrontAxis', 'FrontAxisSign', 'CoordAxis', 'CoordAxisSign', 'UnitScaleFactor'].map(setting), [2, 1, 1, -1, 0, 1, 1]);
  near(property(named('Model', 'Hips'), 'Lcl Translation'), [0, 0, 100], 1e-4);
  assert.equal(named('Model', 'Cup').values[2], 'LimbNode');
  assert.ok(named('Model', 'Cup_Mesh'));
  assert.equal(of('Geometry').find(g => g.values[2] === 'Mesh').get('PolygonVertexIndex').values[0].length, 12, 'both sides');
  const bare = objects(read((await writeFbx(sample(), {meshes: false, clips: []})).file));
  assert.equal(bare.of('Geometry').length + bare.of('AnimationStack').length, 0);
  assert.ok(bare.named('Model', 'Hand'));
});

test('writing can be stopped', async () => {
  const stop = new AbortController(), writing = writeFbx(sample(), {signal: stop.signal});
  stop.abort();
  await assert.rejects(writing, {name: 'AbortError'});
});

test('every ZIP explains itself', () => {
  for (const id of ['unity', 'unreal', 'other']) {
    const text = readme(TARGETS.find(t => t.id === id), sample(), {file: 'Sample', script: 'CharacterSetup_1', cutoff: .3, files: ['Sample.fbx']});
    for (const line of text.split('\r\n')) assert.ok(line.length <= 96, line);
    for (const part of ['Sample', 'Friendly wave: 0.1 seconds, repeats, goes 1.50 metres per second', 'Body: somebody', 'Cup']) assert.ok(text.includes(part), `${id}: ${part}`);
    assert.doesNotMatch(text, /undefined|NaN|null|\n\n\n/);
  }
});

test('the script for Unity has a name of its own and quotes what people typed', () => {
  assert.notEqual(scriptName(new Uint8Array([1])), scriptName(new Uint8Array([2])));
  const text = unityScript({name: 'CharacterSetup_1', model: 'a"b\\.fbx', repeats: ['Çay'], cut: [], cutoff: .3, masks: {Skin: 'Textures/Skin_Mask.png'}});
  assert.ok(text.includes('Model = "a\\"b\\\\.fbx"') && text.includes('"\\u00c7ay"') && text.includes('{ "Skin", "Textures/Skin_Mask.png" }'));
  assert.equal(text.split('{').length, text.split('}').length);
});

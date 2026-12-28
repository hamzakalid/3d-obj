import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parsePak} from '../../src/lib/pak.js';

globalThis.self ??= globalThis; // three.js expects a browser
const {BufferAttribute, BufferGeometry} = await import('three/webgpu');
const {BodyModel} = await import('../../src/engine/body.js');
const {Hair} = await import('../../src/engine/hair.js');

const read = file => readFileSync(new URL(`../../public/data/hair/${file}`, import.meta.url));
const items = JSON.parse(read('index.json')), hair = items.filter(i => i.kind === 'hair' && i.length !== 'bald');
const pak = async id => { const file = read(`${id}.pak`); return parsePak(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)); };

/** Whether any triangle lies in front of a point of the face, seen straight from the front. */
function covers({position: p, index}, x, y, z) {
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
    if (Math.max(p[a + 2], p[b + 2], p[c + 2]) < z) continue;
    const side = (m, n) => (p[n] - p[m]) * (y - p[m + 1]) - (p[n + 1] - p[m + 1]) * (x - p[m]);
    const s = side(a, b), t = side(b, c), u = side(c, a);
    if ((s > 0 && t > 0 && u > 0) || (s < 0 && t < 0 && u < 0)) return true;
  }
  return false;
}

/** Points seen from the left side as if from the front. */
const turned = p => p.map((_, i) => i % 3 === 0 ? -p[i + 2] : i % 3 === 1 ? p[i] : p[i - 2]);

test('no hairstyle hides an eye', async () => {
  for (const {id} of hair) {
    const {arrays} = await pak(id);
    for (const x of [-.0315, .0315]) assert.ok(!covers(arrays, x, 1.605, .07), `${id} lies over an eye`);
  }
});

test('hair that hangs over the ears still does under a hat', async () => {
  const shape = ({position, index}) => new BufferGeometry().setAttribute('position', new BufferAttribute(position.slice(), 3)).setIndex(new BufferAttribute(index, 1));
  const model = new BodyModel(await pak('../body')), V = model.a.position;
  for (const [id, cap] of [['bob', 'rb_beret'], ['long-waves', 'rb_cap'], ['long-straight', 'beanie'], ['curls-long', 'beanie']]) {
    const [item, hat] = [await pak(id), await pak(`../wear/${cap}`)], geometry = shape(item.arrays);
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(item.arrays.position.length), 3));
    const worn = {userData: {wear: {pak: hat}}, geometry: shape(hat.arrays)};
    const wearer = Object.assign(Object.create(Hair.prototype), {human: {model, group: {children: [worn]}}, item: {pak: item}, geometry});
    wearer.clearHead(V, true);
    const seen = [geometry, worn.geometry].map(g => ({position: turned(g.attributes.position.array), index: g.index.array}));
    const ear = model.headSkin.filter(v => V[v * 3] > .08 && V[v * 3 + 1] > 1.55 && V[v * 3 + 1] < 1.615 && V[v * 3 + 2] < .07);
    const bare = ear.filter(v => !seen.some(g => covers(g, ...turned(V.subarray(v * 3, v * 3 + 3)))));
    assert.ok(bare.length < ear.length * .1, `${id} with ${cap}: ${bare.length} of ${ear.length} points of the ear stick out`);
  }
});

test('an afro stands up all round above a headband', async () => {
  const shape = ({position, index}) => new BufferGeometry().setAttribute('position', new BufferAttribute(position.slice(), 3)).setIndex(new BufferAttribute(index, 1));
  const model = new BodyModel(await pak('../body')), item = await pak('afro'), geometry = shape(item.arrays);
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(item.arrays.position.length), 3));
  const worn = {userData: {wear: {pak: await pak('../wear/headband')}}, geometry: shape((await pak('../wear/headband')).arrays)};
  const wearer = Object.assign(Object.create(Hair.prototype), {human: {model, group: {children: [worn]}}, item: {pak: item}, geometry});
  wearer.clearHead(model.a.position, true);
  const P = geometry.attributes.position.array;
  let left = 0, right = 0;
  for (let i = 0; i < P.length; i += 3) if (P[i + 1] > 1.74) { left = Math.min(left, P[i]); right = Math.max(right, P[i]); }
  assert.ok(right > .08 && left < -.08, `${left.toFixed(3)} to ${right.toFixed(3)} wide above the band`);
});

test('braids, locs, twists and curls have bumps, swing, and stay light', async () => {
  const ropes = hair.filter(({id}) => /braids|locs|twists|cornrows|curls/.test(id));
  assert.ok(ropes.length >= 15);
  for (const {id, length} of ropes) {
    const {meta, arrays} = await pak(id);
    assert.ok(meta.groups[0].normal < meta.images.length, `${id} has no normal map`);
    assert.ok(arrays.index.length / 3 < 33000, `${id} has ${arrays.index.length / 3} triangles`);
    if (length !== 'short') assert.ok(meta.chains?.length > 3, `${id} does not swing`);
  }
});

test('hair files stay small', () => {
  const size = items.reduce((sum, {id}) => sum + read(`${id}.pak`).length, 0);
  assert.ok(size < 22.5e6, `${(size / 1e6).toFixed(1)} MB`);
});

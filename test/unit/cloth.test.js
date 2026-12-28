import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {parsePak} from '../../src/lib/pak.js';

globalThis.self ??= globalThis; // three.js expects a browser
const {BodyModel, normalsOf} = await import('../../src/engine/body.js');
const {boundGeometry} = await import('../../src/engine/bound.js');
const {recolour, separate} = await import('../../src/engine/cloth.js');
const {bodyControls, faceWeights} = await import('../../src/engine/figure.js');
const {trim} = await import('../../src/engine/build.js');

const pak = async path => {
  const file = await readFile(new URL(`../../public/data/${path}`, import.meta.url));
  return parsePak(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
};
const model = new BodyModel(await pak('body.pak'));

async function dress(spec, ids) {
  const {V} = model.shape({controls: bodyControls(model, spec), face: faceWeights(model, spec)});
  const garments = await Promise.all(ids.map(async id => ({id, pak: await pak(`wear/${id}.pak`)})));
  garments.sort((a, b) => a.pak.meta.layer - b.pak.meta.layer);
  garments.forEach((g, i) => {
    g.geometry = boundGeometry(g.pak, model, V);
    trim(g.geometry, g.pak, garments.slice(i + 1).map(o => o.pak.arrays.cover));
  });
  return {V, garments};
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The direction away from the body at every vertex of a garment. */
function outward({pak: {arrays: {bindIndex, bindWeight}}}, N) {
  const k = bindIndex.shape[1];
  return Array.from({length: bindIndex.shape[0]}, (_, v) => {
    const n = [0, 0, 0];
    for (let j = v * k; j < v * k + k; j++) for (let c = 0; c < 3; c++) n[c] += bindWeight[j] * N[bindIndex[j] * 3 + c];
    const l = Math.hypot(...n);
    return n.map(x => x / l);
  });
}

/** How far one in `every` of the visible points of `inner` stand out above `outer`, up to `reach`, for those that do (or lie below it, if way is 1), and which. */
function pokes(inner, outer, V, way = -1, every = 6, reach = .03) {
  const N = normalsOf(V, model.triangles), out = outward(inner, N), faces = outward(outer, N);
  const P = inner.geometry.attributes.position.array, Q = outer.geometry.attributes.position.array, index = outer.geometry.index.array;
  const points = [...new Set(inner.geometry.index.array)].filter((_, i) => i % every === 0), found = [], at = [];
  for (const v of points) {
    const p = [...P.subarray(v * 3, v * 3 + 3)], d = out[v].map(x => x * way);
    let depth = 0;
    for (let i = 0; i < index.length; i += 3) {
      const o = index[i] * 3;
      if (Math.abs(Q[o] - p[0]) + Math.abs(Q[o + 1] - p[1]) + Math.abs(Q[o + 2] - p[2]) > .1 + reach) continue;
      if (dot(faces[index[i]], out[v]) < .3) continue; // the far side of a limb
      const [a, b, c] = [0, 1, 2].map(j => [0, 1, 2].map(x => Q[index[i + j] * 3 + x] - p[x]));
      const s = [dot(d, cross(b, c)), dot(d, cross(c, a)), dot(d, cross(a, b))], sum = s[0] + s[1] + s[2];
      if (Math.abs(sum) < 1e-12 || Math.min(...s.map(x => x / sum)) < 0) continue;
      const h = dot(a, cross(b, c)) / sum;
      if (h > 0 && h < reach) depth = Math.max(depth, h);
    }
    if (!depth) continue;
    found.push(depth);
    at.push(v);
  }
  return {found, at, of: points.length};
}

const bodies = [{seed: 5, gender: 0, weight: 2.8}, {seed: 6, gender: 1, muscle: 1.5}, {seed: 8, gender: 0, heightCm: 148}];
const outfits = [['tshirt', 'jeans'], ['shirt_denim', 'trousers_wool'], ['tshirt', 'jacket_field'], ['dress_plain', 'tights'], ['abaya', 'hijab']];

test('outer clothes end up outside inner ones on every body', async () => {
  for (const spec of bodies) for (const ids of outfits) {
    const {V, garments} = await dress(spec, ids), [inner, outer] = garments;
    separate(garments, V, model);
    const {found, of} = pokes(inner, outer, V);
    assert.ok(found.length <= Math.max(3, of * .02), `${ids} on ${JSON.stringify(spec)}: ${found.length} of ${of} points`);
    for (const g of garments) assert.ok(g.geometry.attributes.position.array.every(Number.isFinite));
  }
});

/** Moves points (4 bones each) as the left leg does when somebody sits. y, z: its hip joint. */
function lift(P, bones, weights, [, y, z]) {
  for (let v = 0; v < P.length / 3; v++) {
    let w = 0;
    for (let k = v * 4; k < v * 4 + 4; k++) if (/^left_(leg|knee|foot|toe)/.test(model.meta.bones[bones[k]])) w += weights[k] / 65535;
    const a = P[v * 3 + 1] - y, b = P[v * 3 + 2] - z;
    P[v * 3 + 1] += w * (b - a);
    P[v * 3 + 2] -= w * (a + b);
  }
}

test('a waistband stays under a loose shirt when a leg is lifted', async () => {
  for (const spec of bodies) {
    const {V, garments} = await dress(spec, ['tshirt', 'jeans']), [inner, outer] = garments, own = inner.pak.arrays.skinIndex.slice();
    const {J} = model.shape({controls: bodyControls(model, spec), face: faceWeights(model, spec)}), hip = J.subarray(model.meta.bones.indexOf('left_leg') * 3);
    separate(garments, V, model);
    const under = new Set(pokes(inner, outer, V, 1, 1).at);
    assert.ok(under.size > 50);
    lift(V, model.a.skinIndex, model.a.skinWeight, hip);
    for (const {geometry: {attributes: {position, skinIndex, skinWeight}}} of garments) lift(position.array, skinIndex.array, skinWeight.array, hip);
    const {found, at} = pokes(inner, outer, V, -1, 1), through = found.filter((d, i) => d > .012 && under.has(at[i]));
    // In the crease of the hip, where the shirt folds over itself, a few points always meet its other half.
    assert.ok(through.length <= 6, `${JSON.stringify(spec)}: ${through}`);
    assert.deepEqual(inner.pak.arrays.skinIndex.slice(), own, 'the file itself is left alone');
  }
});

/** Moves points as the left arm does when it goes down by a quarter turn. x, y: its shoulder joint. */
function lower(P, bones, weights, [x, y]) {
  for (let v = 0; v < P.length / 3; v++) {
    let w = 0;
    for (let k = v * 4; k < v * 4 + 4; k++) if (/^left_(arm|elbow|hand)/.test(model.meta.bones[bones[k]])) w += weights[k] / 65535;
    const a = P[v * 3] - x, b = P[v * 3 + 1] - y;
    P[v * 3] += w * (b - a);
    P[v * 3 + 1] -= w * (a + b);
  }
}

test('the shoulder of a robe moves along with the jacket over it', async () => {
  const {V, garments} = await dress(bodies[1], ['rb_thobe', 'rb_blazer_navy']), [inner, outer] = garments, before = inner.geometry.attributes.position.array.slice();
  separate(garments, V, model);
  const {position: P} = inner.pak.arrays, high = [...new Set(pokes(inner, outer, V, 1, 1).at)].filter(v => Math.abs(P[v * 3]) > .12 && P[v * 3 + 1] > 1.4);
  assert.ok(high.length > 50);
  const share = ({geometry: {attributes: {skinIndex, skinWeight}}}, v) => [0, 1, 2, 3].reduce((sum, k) => sum + (/_arm/.test(model.meta.bones[skinIndex.array[v * 4 + k]]) ? skinWeight.array[v * 4 + k] / 65535 : 0), 0);
  const Q = outer.geometry.attributes.position.array, R = inner.geometry.attributes.position.array, used = [...new Set(outer.geometry.index.array)];
  const apart = high.map(v => {
    const far = u => Math.hypot(...[0, 1, 2].map(k => Q[u * 3 + k] - R[v * 3 + k]));
    return Math.abs(share(inner, v) - share(outer, used.reduce((best, u) => (far(u) < far(best) ? u : best))));
  });
  assert.ok(Math.max(...apart) < .1, `the arm holds ${Math.max(...apart)} more of one than of the other`);
});

test('a headscarf does not press a loose tunic flat', async () => {
  const {V, garments} = await dress({seed: 11, gender: 0, weight: -1.6}, ['rb_shalwar_kameez', 'hijab']), P = garments[0].geometry.attributes.position.array, before = P.slice();
  separate(garments, V, model);
  const most = Math.max(...P.map((x, i) => Math.abs(x - before[i])));
  assert.ok(most < .02, `${most} m`);
});

test('a stethoscope lies on a headscarf all the way round', async () => {
  for (const spec of bodies.filter(b => !b.gender)) for (const scarf of ['hijab', 'hijab_short']) {
    const {V, garments} = await dress(spec, ['rb_scrubs', scarf, 'rb_stethoscope']), [, cloth, tube] = garments;
    separate(garments, V, model);
    const {found, of} = pokes(tube, cloth, V, 1, 1, .12), deep = found.filter(d => d > .008);
    assert.ok(deep.length < of * .03, `${scarf} on ${JSON.stringify(spec)}: ${deep.length} of ${of} points lie under it`);
  }
});

test('new colours keep light and shade, and leave the rest of the picture alone', () => {
  const tones = [40, 60, 80, 60], data = new Uint8ClampedArray(32).fill(255), mask = new Uint8ClampedArray(32);
  tones.forEach((t, i) => {
    data.set([t, t, t + 30, 255], i * 4);
    mask.set([255, 0, 0, 255], i * 4);
  });
  for (const [tint, near] of [['#e8e8e8', 232], ['#c01020', 80], ['#101012', 17]]) {
    const {data: out} = recolour({data: data.slice(), width: 8, height: 1}, {data: mask}, [tint]);
    const sum = i => out[i * 4] + out[i * 4 + 1] + out[i * 4 + 2];
    assert.ok(sum(0) < sum(1) && sum(1) <= sum(2), `${tint} keeps its shading`);
    assert.ok(Math.abs(sum(1) / 3 - near) < 12, `${tint}: ${sum(1) / 3}`);
    assert.deepEqual([...out.subarray(16)], Array(16).fill(255));
  }
});

test('where a red jacket meets its white stripe, no red stays when it turns blue', () => {
  const red = [120, 30, 30, 255], white = [250, 250, 250, 255], both = red.map((v, k) => (v + white[k]) / 2);
  const data = new Uint8ClampedArray([red, red, red, both, white, white].flat()), mask = new Uint8ClampedArray([255, 255, 255, 128, 0, 0].flatMap(v => [v, 0, 0, 255]));
  const {data: out} = recolour({data, width: 6, height: 1}, {data: mask}, ['#20408a']), at = i => [...out.subarray(i * 4, i * 4 + 3)];
  const [blue, seam] = [at(0), at(3)];
  assert.ok(blue[2] > blue[0] + 60, `${blue}`);
  seam.forEach((v, k) => assert.ok(Math.abs(v - (blue[k] + 250) / 2) < 25, `${seam} lies between ${blue} and white`));
});

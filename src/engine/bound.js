// Clothes, hair, brows, lashes and beards: meshes stored on GNM's average body, tied
// to its vertices. They follow every body shape, pose and (on request) expression.
import * as THREE from 'three/webgpu';
import {normalsOf} from './body.js';

/** Adds the interpolated body displacement `D` (GNM order, xyz) to `out`. */
export function follow(pak, D, out) {
  const {bindIndex: at, bindWeight: w} = pak.arrays, k = at.shape[1];
  for (let i = 0; i < out.length / 3; i++) {
    let x = 0, y = 0, z = 0;
    for (let j = i * k; j < i * k + k; j++) {
      const s = w[j] / 65535, o = at[j] * 3;
      x += s * D[o]; y += s * D[o + 1]; z += s * D[o + 2];
    }
    out[i * 3] += x; out[i * 3 + 1] += y; out[i * 3 + 2] += z;
  }
  return out;
}

/** Rest positions of a bound mesh on the body whose vertices are `V`. */
export function fitTo(pak, model, V) {
  const T = model.a.position, D = new Float32Array(V.length);
  for (let i = 0; i < V.length; i++) D[i] = V[i] - T[i];
  return follow(pak, D, new Float32Array(pak.arrays.position));
}

export function weld(P) {
  const seen = new Map(), out = new Uint32Array(P.length / 3);
  for (let i = 0; i < out.length; i++) {
    const key = `${Math.round(P[i * 3] * 2e4)},${Math.round(P[i * 3 + 1] * 2e4)},${Math.round(P[i * 3 + 2] * 2e4)}`;
    if (!seen.has(key)) seen.set(key, i);
    out[i] = seen.get(key);
  }
  return out;
}

/** The vertices along its open edges: hems, cuffs, the collar. */
export function rimOf(pak) {
  return pak.rim ??= (() => {
    const same = pak.weld ??= weld(pak.arrays.position), {index} = pak.arrays, sides = new Map();
    for (let i = 0; i < index.length; i++) {
      const v = same[index[i]], w = same[index[i % 3 < 2 ? i + 1 : i - 2]], key = Math.min(v, w) * same.length + Math.max(v, w);
      if (v !== w) sides.set(key, !sides.has(key));
    }
    const rim = new Set();
    for (const [key, open] of sides) if (open) rim.add(key % same.length).add(Math.floor(key / same.length));
    return [...rim];
  })();
}

/** Normals of the whole garment (also of parts left out of the drawing); uv seams share one. */
export function finishNormals(geometry, pak) {
  const P = geometry.attributes.position.array, {index} = pak.arrays;
  const same = pak.weld ??= weld(pak.arrays.position), tri = new Uint32Array(index.length);
  for (let i = 0; i < tri.length; i++) tri[i] = same[index[i]];
  const N = normalsOf(P, tri);
  for (let i = 0; i < same.length; i++) if (same[i] !== i) N.set(N.subarray(same[i] * 3, same[i] * 3 + 3), i * 3);
  geometry.setAttribute('normal', new THREE.BufferAttribute(N, 3));
}

/** Geometry with uv, normals, skin attributes and material groups. */
export function boundGeometry(pak, model, V) {
  const {arrays: a, meta} = pak;
  const P = fitTo(pak, model, V);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(P, 3));
  if (a.normal) geometry.setAttribute('normal', new THREE.BufferAttribute(a.normal, 3)); // hairs that were grown on this very body
  else finishNormals(geometry, pak);
  if (a.color) geometry.setAttribute('color', new THREE.BufferAttribute(a.color, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(a.uv, 2, a.uv instanceof Uint16Array));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(a.skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(a.skinWeight, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(a.index, 1));
  (meta.groups ?? [{start: 0, count: a.index.length}]).forEach((g, i) => geometry.addGroup(g.start, g.count, i));
  return geometry;
}

/** Face-movement morphs for meshes that sit on the face (brows, lashes, beards). */
export function addFaceMorphs(geometry, pak, offsets) {
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = offsets.map(D =>
    new THREE.BufferAttribute(follow(pak, D, new Float32Array(pak.arrays.position.length)), 3));
}

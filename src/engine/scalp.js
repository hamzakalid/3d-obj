// The hair-bearing skin of a head: where strands can root, on any person.
import * as THREE from 'three/webgpu';
import {partScalp} from 'tuft-three';
import {mulberry32, normalsOf} from './body.js';

export const SKULL = [0, .0795, .003]; // middle of the skull, from the head joint, on the average body
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const ease = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const chance = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7 + 9.3) * 43758.5453; return x - Math.floor(x); };

/** The point of a triangle at shares `w` of its corners `from`, out of a flat xyz list. */
export const blend = (list, from, w) => [0, 1, 2].map(k =>
  w[0] * list[from[0] * 3 + k] + w[1] * list[from[1] * 3 + k] + w[2] * list[from[2] * 3 + k]);

/** White, as see-through as `data` says: tinted by the hair's colour when drawn. */
export function shadeMap(alpha, width, height) {
  const data = new Uint8Array(width * height * 4).fill(255);
  for (let i = 0; i < width * height; i++) data[i * 4 + 3] = 255 * clamp(alpha(i % width, Math.floor(i / width)));
  const map = new THREE.DataTexture(data, width, height);
  Object.assign(map, {colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, needsUpdate: true});
  map.userData.shared = true;
  return map;
}

/**
 * The scalp of the average head, cut along the hairline of scalp.pak. Each of its points is
 * a share of two body vertices, so it can be found on anybody. Roots are {from, w, a, edge, own}:
 * a triangle of scalp points and shares of it, the place on the average head seen from the
 * head joint, metres from the hairline, and a number of its own from 0 to 1.
 */
export class Scalp {
  constructor(model, {arrays: a, meta}) {
    this.outer = a.outer;
    this.head = model.jointIndex.get('head');
    const from = [], share = [], edge = [], index = [], seen = new Map();
    const add = (i, j, s) => { // the point s of the way from vertex i to vertex j
      if (i > j) [i, j, s] = [j, i, 1 - s];
      const key = i === j ? `${i}` : `${i},${j}`;
      if (!seen.has(key)) {
        seen.set(key, edge.length);
        from.push(a.vertex[i], a.vertex[j]);
        share.push(1 - s, s);
        edge.push(i === j ? a.edge[i] * meta.edgeUnit : 0);
      }
      return seen.get(key);
    };
    for (let t = 0; t < a.index.length; t += 3) {
      const poly = [];
      for (let k = 0; k < 3; k++) {
        const i = a.index[t + k], j = a.index[t + (k + 1) % 3], hi = a.edge[i], hj = a.edge[j];
        if (hi > 0) poly.push(add(i, i, 0));
        if (hi > 0 !== hj > 0) poly.push(add(i, j, hi / (hi - hj)));
      }
      for (let k = 1; k + 1 < poly.length; k++) index.push(poly[0], poly[k], poly[k + 1]);
    }
    this.count = edge.length;
    this.from = Uint16Array.from(from);
    this.share = Float32Array.from(share);
    this.edge = Float32Array.from(edge);
    this.index = Uint32Array.from(index);
    this.bindSkin(model.a);
    this.made = new Map();
    const {position: T, joint} = model.a;
    this.average = this.lay(T, normalsOf(T, model.triangles), joint.subarray(this.head * 3, this.head * 3 + 3));
  }

  bindSkin({skinIndex, skinWeight}) {
    this.skinIndex = new Uint8Array(this.count * 4);
    this.skinWeight = new Float32Array(this.count * 4);
    for (let i = 0; i < this.count; i++) {
      const sum = new Map();
      for (let q = i * 2; q < i * 2 + 2; q++) for (let k = 0; k < 4; k++) {
        const o = this.from[q] * 4 + k;
        sum.set(skinIndex[o], (sum.get(skinIndex[o]) ?? 0) + skinWeight[o] * this.share[q]);
      }
      const top = [...sum].sort((x, y) => y[1] - x[1]).slice(0, 4), all = top.reduce((s, t) => s + t[1], 0);
      top.forEach(([bone, w], k) => { this.skinIndex[i * 4 + k] = bone; this.skinWeight[i * 4 + k] = w / all; });
    }
  }

  /** Places and normals of the scalp's points on the body V with normals N, seen from the point J. */
  lay(V, N, J) {
    const n = this.count, position = new Float32Array(n * 3), normal = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let q = i * 2; q < i * 2 + 2; q++) {
      const v = this.from[q] * 3, s = this.share[q];
      for (let k = 0; k < 3; k++) {
        position[i * 3 + k] += s * (V[v + k] - J[k]);
        normal[i * 3 + k] += s * N[v + k];
      }
    }
    return {position, normal};
  }

  /** What is worked out once is the same for everybody. */
  once(key, make) {
    if (!this.made.has(key)) this.made.set(key, make());
    return this.made.get(key);
  }

  /** The scalp parted into sections: {plan, roots, shade}, one root each. `sections` as in partScalp. */
  parted(sections) {
    return this.once(JSON.stringify(sections), () => {
      const plan = partScalp({...this.average, index: this.index, edge: this.edge, centre: SKULL, ...sections});
      const {data, size} = plan.picture(1024);
      return {plan, roots: plan.roots.map((r, i) => ({from: r.from, w: r.w, a: r.at, edge: r.edge, own: chance(i, 21), lock: i})),
        shade: {map: shadeMap((x, y) => data[(y * size + x) * 4 + 1] / 255, size, size), uv: plan.uv(this.average.position)}};
    });
  }

  /** `much` of the skin hidden everywhere, less toward the hairline. */
  dense(much) {
    return this.once(`dense ${much}`, () => {
      const rnd = mulberry32(9), uv = new Float32Array(this.count * 2), {position: P} = this.average;
      this.edge.forEach((e, i) => { uv[i * 2] = Math.min(.99, e / .03); uv[i * 2 + 1] = (P[i * 3] + P[i * 3 + 2]) * 9; });
      return {map: shadeMap(x => much * ease(-.03, .3, x / 128 - .16 * rnd()), 128, 128), uv};
    });
  }

  /** The root seen from the middle of the skull in a direction, or null where no hair grows. */
  toward(x, y, z) {
    const {index, average: {position: P}} = this;
    const C = this.once('corners', () => Float32Array.from({length: index.length * 3}, (_, i) => P[index[Math.floor(i / 3)] * 3 + i % 3] - SKULL[i % 3]));
    const side = (p, q) => x * (C[p + 1] * C[q + 2] - C[p + 2] * C[q + 1]) + y * (C[p + 2] * C[q] - C[p] * C[q + 2]) + z * (C[p] * C[q + 1] - C[p + 1] * C[q]);
    for (let a = 0; a < C.length; a += 9) {
      const u = side(a + 3, a + 6);
      if (u < 0) continue;
      const v = side(a + 6, a), w = side(a, a + 3);
      if (v < 0 || w < 0) continue;
      const from = [...index.subarray(a / 3, a / 3 + 3)], all = u + v + w, share = [u / all, v / all, w / all];
      return {from, w: share, a: blend(P, from, share), edge: from.reduce((s, q, k) => s + share[k] * this.edge[q], 0)};
    }
    return null;
  }

  /** `count` evenly spread roots, always the same ones. */
  scattered(count) {
    return this.once(`scattered ${count}`, () => {
      const {index, average: {position: P}} = this, sum = [];
      let total = 0;
      for (let t = 0; t < index.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map(k => new THREE.Vector3().fromArray(P, index[t + k] * 3));
        sum.push(total += b.sub(a).cross(c.sub(a)).length());
      }
      const roots = [], rnd = mulberry32(5);
      for (let i = 0, t = 0; i < count; i++) {
        const x = (i + rnd()) / count * total;
        while (sum[t] < x) t++;
        let u = (i * .7548776662) % 1, v = (i * .5698402910) % 1;
        if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const from = [index[t * 3], index[t * 3 + 1], index[t * 3 + 2]], w = [1 - u - v, u, v];
        roots.push({from, w, a: blend(P, from, w), edge: from.reduce((s, q, k) => s + w[k] * this.edge[q], 0), own: chance(i, 21)});
      }
      return roots;
    });
  }

  /** Scattered roots in `locks` groups: `lock` is a root's group and `to` the way to its middle. */
  gathered(count, locks) {
    return this.once(`gathered ${count} ${locks}`, () => {
      const middles = this.scattered(locks).map(r => r.a);
      return this.scattered(count).map(r => {
        const [x, y, z] = r.a;
        let lock = 0, near = Infinity;
        for (let i = 0; i < locks; i++) {
          const m = middles[i], d = (m[0] - x) ** 2 + (m[1] - y) ** 2 + (m[2] - z) ** 2;
          if (d < near) { near = d; lock = i; }
        }
        return {...r, lock, to: middles[lock].map((v, k) => v - r.a[k])};
      });
    });
  }
}

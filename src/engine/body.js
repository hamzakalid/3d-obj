// Evaluates Google's GNM Body from the packed controls (see pipeline/s02_pack_body.py).
// No three.js here, so it also runs in tests and workers.

export function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(rng) {
  let u = 0;
  while (u === 0) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

export class BodyModel {
  constructor({meta, arrays}) {
    this.meta = meta;
    this.a = arrays;
    this.count = arrays.position.length / 3;
    this.controls = new Map(meta.controls.map((name, i) => [name, i]));
    this.expressions = new Map(meta.expressions.map((name, i) => [name, i]));
    this.strong = new Map(meta.strong.map((name, i) => [name, i]));
    this.jointIndex = new Map(meta.bones.map((name, i) => [name, i]));
    // Triangles in GNM vertex numbers, for normals across uv seams.
    const {index, vmap} = arrays;
    this.triangles = new Uint32Array(index.length);
    for (let i = 0; i < index.length; i++) this.triangles[i] = vmap[index[i]];
  }

  /**
   * Google's semantic face sampler. gender 0 female .. 1 male, ancestry = weights in
   * the order of meta.ancestries. variation scales how far from the group mean to go.
   */
  sampleFace(rng, gender, ancestry, variation = 1) {
    const x = new Float64Array(70);
    for (let i = 0; i < 64; i++) x[i] = gaussian(rng) * variation;
    x[64] = 1 - gender;
    x[65] = gender;
    const total = ancestry.reduce((a, b) => a + b, 0) || 1;
    ancestry.forEach((w, i) => { x[66 + i] = w / total; });
    let input = x;
    for (let layer = 0; layer < 5; layer++) {
      const k = this.a[`dec_k${layer}`], b = this.a[`dec_b${layer}`], scale = this.a[`dec_s${layer}`][0];
      const n = b.length, out = new Float64Array(n);
      for (let i = 0; i < input.length; i++) {
        const v = input[i] * scale;
        if (v !== 0) for (let o = 0; o < n; o++) out[o] += v * k[i * n + o];
      }
      for (let o = 0; o < n; o++) {
        out[o] += b[o];
        if (layer < 4 && out[o] < 0) out[o] = 0;
      }
      input = out;
    }
    return input;
  }

  /** The same face seen in a mirror, as face weights. */
  mirrorFace(face) {
    const n = this.meta.faceComps, m = this.a.mirror, out = new Float64Array(n);
    for (let i = 0; i < n; i++) for (let o = 0; o < n; o++) out[o] += face[i] * m[i * n + o];
    return out;
  }

  /**
   * Vertices (GNM order) and joints of a person standing on y = 0.
   * controls: {gender: -1..1, weight, muscle_female, tall, ...}; face: weights or null;
   * strong: {nose_long: 1, ...} (meta.strong); expression: {happy: 1, ...}
   */
  shape({controls = {}, face = null, strong = {}, expression = {}} = {}) {
    const {a, count} = this;
    const V = new Float32Array(a.position), J = new Float32Array(a.joint);
    const n = count * 3;
    for (const [name, w] of Object.entries(controls)) {
      const c = this.controls.get(name);
      if (c === undefined) throw new Error(`Unknown body control ${name}`);
      if (!w) continue;
      const s = w * a.bodyScale[c], move = a.body.subarray(c * n, c * n + n);
      for (let i = 0; i < n; i++) V[i] += s * move[i];
      for (let i = 0; i < 192; i++) J[i] += w * a.bodyJoint[c * 192 + i];
    }
    if (face) {
      const {move, joints} = this.faceShift(face), verts = a.faceVerts;
      for (let i = 0; i < verts.length; i++) {
        const o = verts[i] * 3;
        V[o] += move[i * 3];
        V[o + 1] += move[i * 3 + 1];
        V[o + 2] += move[i * 3 + 2];
      }
      for (let i = 0; i < 192; i++) J[i] += joints[i];
    }
    this.addShapes(V, strong, this.strong, a.strongVerts, a.strong, a.strongScale);
    this.addExpression(V, expression);
    let low = Infinity;
    for (let i = 1; i < n; i += 3) if (V[i] < low) low = V[i];
    for (let i = 1; i < n; i += 3) V[i] -= low;
    for (let i = 1; i < 192; i += 3) J[i] -= low;
    return {V, J};
  }

  /** What face weights do to the vertices in faceVerts and to the joints. Kept for the last face, whose body may change next. */
  faceShift(face) {
    if (this.shift?.face === face) return this.shift;
    const {a} = this, m = a.faceVerts.length * 3, split = this.meta.faceComps16, move = new Float32Array(m), joints = new Float32Array(192);
    for (let c = 0; c < face.length; c++) {
      const wide = c < split, k = wide ? c : c - split;
      const s = face[c] * (wide ? a.faceAScale : a.faceBScale)[k], from = (wide ? a.faceA : a.faceB).subarray(k * m, k * m + m);
      for (let i = 0; i < m; i++) move[i] += s * from[i];
      for (let i = 0; i < 192; i++) joints[i] += face[c] * a.faceJoint[c * 192 + i];
    }
    return this.shift = {face, move, joints};
  }

  /** Adds {name: weight} expression offsets to a GNM-order vertex array in place. */
  addExpression(V, expression) {
    const {exprVerts, expr, exprScale} = this.a;
    return this.addShapes(V, expression, this.expressions, exprVerts, expr, exprScale);
  }

  addShapes(V, weights, names, verts, moves, scales) {
    const m = verts.length * 3;
    for (const [name, w] of Object.entries(weights)) {
      const c = names.get(name);
      if (c === undefined) throw new Error(`Unknown face shape ${name}`);
      if (!w) continue;
      const s = w * scales[c], at = c * m;
      for (let i = 0; i < verts.length; i++) {
        const o = verts[i] * 3, p = at + i * 3;
        V[o] += s * moves[p];
        V[o + 1] += s * moves[p + 1];
        V[o + 2] += s * moves[p + 2];
      }
    }
    return V;
  }

  /** Enclosed volume in cubic metres (skin only); times about 1000 gives kilograms. */
  volume(V) {
    const {start, count} = this.meta.groups[0], t = this.triangles;
    let sum = 0;
    for (let i = start; i < start + count; i += 3) {
      const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3;
      sum += V[a] * (V[b + 1] * V[c + 2] - V[b + 2] * V[c + 1])
        + V[a + 1] * (V[b + 2] * V[c] - V[b] * V[c + 2])
        + V[a + 2] * (V[b] * V[c + 1] - V[b + 1] * V[c]);
    }
    return sum / 6;
  }
}

/** Area-weighted vertex normals. */
export function normalsOf(V, triangles) {
  const N = new Float32Array(V.length);
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i] * 3, b = triangles[i + 1] * 3, c = triangles[i + 2] * 3;
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2];
    const vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    N[a] += x; N[a + 1] += y; N[a + 2] += z;
    N[b] += x; N[b + 1] += y; N[b + 2] += z;
    N[c] += x; N[c + 1] += y; N[c + 2] += z;
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    N[i] /= l; N[i + 1] /= l; N[i + 2] /= l;
  }
  return N;
}

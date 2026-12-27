// What strand hair bumps into: signed distances to the head and to the dressed upper
// body, sampled on a small 3D grid that rides on a bone (tuft-three's field collider).
import * as THREE from 'three/webgpu';

/** Closest point of triangle a,b,c to p, as shares of its corners. */
function closest(px, py, pz, P, a, b, c, out) {
  const ax = P[a], ay = P[a + 1], az = P[a + 2];
  const ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az, vx = P[c] - ax, vy = P[c + 1] - ay, vz = P[c + 2] - az;
  const wx = px - ax, wy = py - ay, wz = pz - az;
  const d1 = ux * wx + uy * wy + uz * wz, d2 = vx * wx + vy * wy + vz * wz;
  const uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz;
  const det = uu * vv - uv * uv;
  let s = det > 1e-18 ? (vv * d1 - uv * d2) / det : -1, t = det > 1e-18 ? (uu * d2 - uv * d1) / det : -1;
  if (s < 0 || t < 0 || s + t > 1) {
    const e1 = uu > 0 ? Math.min(1, Math.max(0, d1 / uu)) : 0, e2 = vv > 0 ? Math.min(1, Math.max(0, d2 / vv)) : 0;
    const kx = vx - ux, ky = vy - uy, kz = vz - uz, kk = kx * kx + ky * ky + kz * kz;
    const e3 = kk > 0 ? Math.min(1, Math.max(0, ((wx - ux) * kx + (wy - uy) * ky + (wz - uz) * kz) / kk)) : 0;
    const far = (i, j) => (wx - i * ux - j * vx) ** 2 + (wy - i * uy - j * vy) ** 2 + (wz - i * uz - j * vz) ** 2;
    const f1 = far(e1, 0), f2 = far(0, e2), f3 = far(1 - e3, e3);
    if (f1 <= f2 && f1 <= f3) { s = e1; t = 0; } else if (f2 <= f3) { s = 0; t = e2; } else { s = 1 - e3; t = e3; }
  }
  out[0] = 1 - s - t;
  out[1] = s;
  out[2] = t;
}

const NEAR = [];
for (let z = -1; z < 2; z++) for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) {
  if (z < 0 || (z === 0 && (y < 0 || (y === 0 && x < 0)))) NEAR.push([x, y, z, Math.hypot(x, y, z)]);
}

/**
 * Distances to one shell. `position` and `normal` are relative to the bone; `index` lists
 * the triangles; the sign comes from the normals, so the shell may be open. `thick` is how
 * far in it is solid: clothes are, a little way; bodies all through. `lift` is how far off
 * hair is kept, so that folds finer than the grid do not poke through it.
 */
function shell({position: P, normal: N, index, thick = Infinity, lift = 0}, {min, dim, cell}) {
  const [nx, ny, nz] = dim, D = new Float32Array(nx * ny * nz).fill(Infinity), w = [0, 0, 0], reach = 1.3 * cell;
  const first = (v, k) => Math.max(0, Math.ceil((v - reach - min[k]) / cell - .5));
  const last = (v, k) => Math.min(dim[k] - 1, Math.floor((v + reach - min[k]) / cell - .5));
  for (let q = 0; q < index.length; q += 3) {
    const a = index[q] * 3, b = index[q + 1] * 3, c = index[q + 2] * 3;
    const x0 = first(Math.min(P[a], P[b], P[c]), 0), x1 = last(Math.max(P[a], P[b], P[c]), 0);
    const y0 = first(Math.min(P[a + 1], P[b + 1], P[c + 1]), 1), y1 = last(Math.max(P[a + 1], P[b + 1], P[c + 1]), 1);
    const z0 = first(Math.min(P[a + 2], P[b + 2], P[c + 2]), 2), z1 = last(Math.max(P[a + 2], P[b + 2], P[c + 2]), 2);
    for (let k = z0; k <= z1; k++) for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const x = min[0] + (i + .5) * cell, y = min[1] + (j + .5) * cell, z = min[2] + (k + .5) * cell;
      closest(x, y, z, P, a, b, c, w);
      const dx = x - w[0] * P[a] - w[1] * P[b] - w[2] * P[c], dy = y - w[0] * P[a + 1] - w[1] * P[b + 1] - w[2] * P[c + 1];
      const dz = z - w[0] * P[a + 2] - w[1] * P[b + 2] - w[2] * P[c + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const at = (k * ny + j) * nx + i;
      if (d >= Math.abs(D[at])) continue;
      const out = dx * (w[0] * N[a] + w[1] * N[b] + w[2] * N[c]) + dy * (w[0] * N[a + 1] + w[1] * N[b + 1] + w[2] * N[c + 1])
        + dz * (w[0] * N[a + 2] + w[1] * N[b + 2] + w[2] * N[c + 2]);
      D[at] = out < 0 ? -d : d;
    }
  }
  // Further off, stepping from cell to cell is near enough.
  for (const way of [1, -1]) {
    for (let e = 0, n = D.length; e < n; e++) {
      const at = way > 0 ? e : n - 1 - e, i = at % nx, j = Math.floor(at / nx) % ny, k = Math.floor(at / nx / ny);
      for (const [x, y, z, step] of NEAR) {
        const I = i + way * x, J = j + way * y, K = k + way * z;
        if (I < 0 || J < 0 || K < 0 || I >= nx || J >= ny || K >= nz) continue;
        const from = D[(K * ny + J) * nx + I], d = Math.abs(from) + step * cell;
        if (d < Math.abs(D[at])) D[at] = from < 0 ? -d : d;
      }
    }
  }
  for (let i = 0; i < D.length; i++) D[i] = D[i] < -thick ? 1 : D[i] - lift;
  return D;
}

/** A collider that rides on `bone`: inside any of the shells counts as inside. */
export function bakeField(bone, shells, {min, max}, cell) {
  const dim = max.map((v, k) => Math.max(4, Math.ceil((v - min[k]) / cell)));
  const grids = shells.filter(s => s.index.length).map(s => shell(s, {min, dim, cell}));
  const far = new Float32Array(dim[0] * dim[1] * dim[2]).fill(1), data = new Uint16Array(far.length);
  for (const g of grids) for (let i = 0; i < far.length; i++) far[i] = Math.min(far[i], g[i]);
  for (let i = 0; i < data.length; i++) data[i] = THREE.DataUtils.toHalfFloat(Math.max(-1, far[i]));
  const texture = new THREE.Data3DTexture(data, ...dim);
  texture.format = THREE.RedFormat;
  texture.type = THREE.HalfFloatType;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const unit = new THREE.Matrix4().makeScale(...dim.map(n => 1 / (n * cell)))
    .multiply(new THREE.Matrix4().makeTranslation(...min.map(v => -v)));
  /** The same distance on this side, the point as seen from the bone: 1 outside the grid, as on the graphics card. */
  const [nx, ny, nz] = dim, nxy = nx * ny;
  const distance = (x, y, z) => {
    const X = (x - min[0]) / cell - .5, Y = (y - min[1]) / cell - .5, Z = (z - min[2]) / cell - .5;
    if (X < 0 || Y < 0 || Z < 0 || X >= nx - 1 || Y >= ny - 1 || Z >= nz - 1) return 1;
    const i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z);
    const f = X - i, g = Y - j, h = Z - k, a = k * nxy + j * nx + i, b = a + nxy;
    const low = (far[a] * (1 - f) + far[a + 1] * f) * (1 - g) + (far[a + nx] * (1 - f) + far[a + nx + 1] * f) * g;
    const high = (far[b] * (1 - f) + far[b + 1] * f) * (1 - g) + (far[b + nx] * (1 - f) + far[b + nx + 1] * f) * g;
    return low * (1 - h) + high * h;
  };
  return {type: 'field', object: bone, texture, unit, distance, dispose: () => texture.dispose()};
}

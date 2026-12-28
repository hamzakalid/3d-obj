// Brows, lashes, beards, caps and the like lie closer to the skin than the mistakes of a lighter mesh are large.
// This lifts them out again where the thinned skin would show through.

const CELL = .006, NEAR = .005, CLEAR = .0006; // metres
/** Where a triangle is looked at: its corners, the middles of its sides and its centre, as shares of the corners. */
const SPOTS = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [.5, .5, 0], [0, .5, .5], [.5, 0, .5], [1 / 3, 1 / 3, 1 / 3]];

/** Triangles sorted into a grid, to ask how far a point is from them. */
export class Surface {
  constructor(positions, indices) {
    Object.assign(this, {P: positions, indices, cells: new Map(), out: [0, 0, 0]});
    for (let t = 0; t < indices.length; t += 3) {
      const [lo, hi] = [Math.min, Math.max].map((most, side) => [0, 1, 2].map(k =>
        Math.floor((most(...[0, 1, 2].map(i => positions[indices[t + i] * 3 + k])) + (side ? NEAR : -NEAR)) / CELL)));
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
        const key = this.key(x, y, z), list = this.cells.get(key);
        if (list) list.push(t); else this.cells.set(key, [t]);
      }
    }
  }

  key(x, y, z) { return ((x + 512) * 1024 + y + 512) * 1024 + z + 512; }

  /** Metres from the surface, below zero behind it, or null when it is further than NEAR. `out` is then the way outwards. */
  height(x, y, z) {
    const list = this.cells.get(this.key(Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL)));
    if (!list) return null;
    let best = NEAR * NEAR, side = 0;
    const {P, indices, out} = this;
    for (const t of list) {
      const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const wx = x - P[a], wy = y - P[a + 1], wz = z - P[a + 2], uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz;
      const wu = wx * ux + wy * uy + wz * uz, wv = wx * vx + wy * vy + wz * vz, area = uu * vv - uv * uv;
      if (area < 1e-18) continue;
      let s = (vv * wu - uv * wv) / area, r = (uu * wv - uv * wu) / area;
      if (s < 0 || r < 0 || s + r > 1) { // beside the triangle: the nearest place is on one of its sides
        const clamp = n => Math.max(0, Math.min(1, n)), edge = clamp((wv - wu + uu - uv) / (uu - 2 * uv + vv));
        const far = (s, r) => (wx - s * ux - r * vx) ** 2 + (wy - s * uy - r * vy) ** 2 + (wz - s * uz - r * vz) ** 2;
        [s, r] = [[clamp(wu / uu), 0], [0, clamp(wv / vv)], [1 - edge, edge]].reduce((a, b) => (far(...b) < far(...a) ? b : a));
      }
      const dx = wx - s * ux - r * vx, dy = wy - s * uy - r * vy, dz = wz - s * uz - r * vz, d = dx * dx + dy * dy + dz * dz;
      if (d >= best) continue;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(area);
      best = d;
      side = dx * nx + dy * ny + dz * nz < 0 ? -1 : 1;
      out[0] = nx / l; out[1] = ny / l; out[2] = nz / l;
    }
    return side ? side * Math.sqrt(best) : null;
  }
}

/**
 * Returns the positions of the thinned `mesh`, lifted off the thinned skin `now` by as much as they were above the
 * skin `before`, at most CLEAR. What was behind the skin stays there.
 */
export function seated({positions, indices}, before, now) {
  const P = positions.slice(), n = P.length / 3, want = new Float32Array(n), push = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) want[v] = Math.min(CLEAR, before.height(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]) ?? CLEAR);
  for (let round = 0; round < 6; round++) {
    push.fill(0);
    let sunk = false;
    for (let t = 0; t < indices.length; t += 3) {
      const corners = [indices[t], indices[t + 1], indices[t + 2]], least = Math.min(...corners.map(v => want[v]));
      if (least <= 0) continue;
      for (const spot of SPOTS) {
        const [x, y, z] = [0, 1, 2].map(k => corners.reduce((sum, v, i) => sum + P[v * 3 + k] * spot[i], 0)), high = now.height(x, y, z);
        if (high === null || high > least - 2e-5) continue;
        sunk = true;
        const by = (least - high) / Math.max(...spot);
        corners.forEach((v, i) => {
          const [dx, dy, dz] = now.out.map(k => k * by * spot[i]), o = v * 3;
          if (Math.hypot(dx, dy, dz) > Math.hypot(push[o], push[o + 1], push[o + 2])) push.set([dx, dy, dz], o);
        });
      }
    }
    if (!sunk) break;
    for (let i = 0; i < P.length; i++) P[i] += push[i];
  }
  return P;
}

/**
 * The stage draws hair twice, solid and then with soft edges. Returns the `groups` of its geometry that go into a file, each part once:
 * solid if it can be, soft where it lies on the skin. The layers of a beard close above the skin show the same picture as the
 * one on it and go with it: cut out by their clear parts, they would be a crust of flakes.
 */
export function hairLayers(groups, materials) {
  const look = g => materials[g.materialIndex], solid = groups.filter(g => !look(g).transparent);
  const skin = groups.filter(g => look(g).transparent && !solid.some(s => s.start === g.start)), above = [], cut = [];
  for (const g of solid) {
    const under = skin.find(s => look(s).map === look(g).map);
    if (under) above.push({...g, materialIndex: under.materialIndex}); else cut.push(g);
  }
  return [...skin, ...above, ...cut];
}

const UNDER = [-.004, .02], RIM = .006; // metres: how far outside or inside of the hat hair may be; what stays above its edge

/** Leaves out hair that is wholly under one of the `hats`, as seen from the middle of the head. */
export function withoutCovered(mesh, hats, [cx, cy, cz]) {
  const {positions: P, indices} = mesh, sides = [];
  for (const {positions, indices} of hats) for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map(k => { const o = indices[t + k] * 3; return [positions[o] - cx, positions[o + 1] - cy, positions[o + 2] - cz]; });
    const m = a.map((v, k) => (v + b[k] + c[k]) / 3), l = Math.hypot(...m), u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]);
    const wide = Math.max(...[a, b, c].map(p => Math.hypot(...p.map((w, k) => w - m[k]))));
    sides.push({a, u, v, n: [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], m: m.map(w => w / l), near: Math.sqrt(Math.max(0, 1 - (wide / l) ** 2))});
  }
  const covered = (x, y, z) => {
    const r = Math.hypot(x, y, z), dx = x / r, dy = y / r, dz = z / r;
    return sides.some(({a, u, v, n, m, near}) => {
      if (dx * m[0] + dy * m[1] + dz * m[2] < near) return false;
      const down = dx * n[0] + dy * n[1] + dz * n[2], h = (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) / down; // where the ray meets the plane
      if (!(h > r + UNDER[0] && h < r + UNDER[1])) return false;
      const w = [dx * h - a[0], dy * h - a[1], dz * h - a[2]], nn = n[0] ** 2 + n[1] ** 2 + n[2] ** 2;
      const s = (n[0] * (w[1] * v[2] - w[2] * v[1]) + n[1] * (w[2] * v[0] - w[0] * v[2]) + n[2] * (w[0] * v[1] - w[1] * v[0])) / nn;
      const t = (n[0] * (u[1] * w[2] - u[2] * w[1]) + n[1] * (u[2] * w[0] - u[0] * w[2]) + n[2] * (u[0] * w[1] - u[1] * w[0])) / nn;
      return s > -.01 && t > -.01 && s + t < 1.01;
    });
  };
  const hidden = Array.from({length: P.length / 3}, (_, i) => {
    const [x, y, z] = [P[i * 3] - cx, P[i * 3 + 1] - cy, P[i * 3 + 2] - cz];
    return covered(x, y, z) && covered(x, y - RIM, z);
  });
  const keep = [], groups = mesh.groups.map(g => {
    const start = keep.length;
    for (let i = g.start; i < g.start + g.count; i += 3) if (!(hidden[indices[i]] && hidden[indices[i + 1]] && hidden[indices[i + 2]])) keep.push(indices[i], indices[i + 1], indices[i + 2]);
    return {...g, start, count: keep.length - start};
  }).filter(g => g.count);
  return {...mesh, indices: Uint32Array.from(keep), groups};
}

// How far a ball gets on a straight way through the town. A line finds gaps that no camera fits through, and grazes corners; a ball does not.

/** solids: core/solids.js; a, b: {x, y, z}; r: radius of the ball; counts(solid): false for what does not matter. 0..1 of the way. */
export function sweep(solids, a, b, r, counts = null) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; let first = solids.ray(a, b, r, NOTHING); // the ground
  solids.near(Math.min(a.x, b.x) - r, Math.min(a.z, b.z) - r, Math.max(a.x, b.x) + r, Math.max(a.z, b.z) + r, s => {
    if (counts && !counts(s)) return;
    const [t0, t1] = across(s, a.x, a.z, dx, dz, r); if (t0 > t1 || t0 >= first) return;
    // While it is over the outline it must not be at the height of the thing.
    let from = Math.max(0, t0), to = Math.min(1, t1); const low = s.from - r, high = s.to + r;
    if (dy) { const u = (low - a.y) / dy, v = (high - a.y) / dy; from = Math.max(from, Math.min(u, v)); to = Math.min(to, Math.max(u, v)); } else if (a.y <= low || a.y >= high) return;
    if (from <= to && from < first && !(from === 0 && leaves(s, a, dx, dz))) first = from;
  });
  return first;
}
const NOTHING = () => false;
/** Between which shares of the way from a to b one is nearer than r to a thing, seen from above; the first is larger when never. */
export const span = (s, a, b, r) => across(s, a.x, a.z, b.x - a.x, b.z - a.z, r);
/** Whether a post, a pillar or a wall is nearer to a place than r. */
export function touches(s, x, z, r) { const [from, to] = across(s, x, z, 0, 0, r); return from <= to; }

/** Between which shares of the way the middle of the ball is nearer than r to an outline, or in it. */
function across(s, x, z, dx, dz, r) {
  if (!s.p) return disc(x - s.x, z - s.z, dx, dz, r + s.r);
  const {p} = s; let from = 1e9, to = -1e9; const add = ([u, v]) => { if (u <= v) { from = Math.min(from, u); to = Math.max(to, v); } };
  let odd = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const ex = p[i] - p[j], ez = p[i + 1] - p[j + 1], l = Math.hypot(ex, ez) || 1, ux = ex / l, uz = ez / l, fx = x - p[j], fz = z - p[j + 1];
    add(disc(fx, fz, dx, dz, r)); // the corner
    let u = -1e9, v = 1e9; // the strip along the side
    for (const [f, d, low, high] of [[fx * ux + fz * uz, dx * ux + dz * uz, 0, l], [fx * uz - fz * ux, dx * uz - dz * ux, -r, r]]) { if (Math.abs(d) < 1e-12) { if (f < low || f > high) u = 1e9; continue; } const m = (low - f) / d, n = (high - f) / d; u = Math.max(u, Math.min(m, n)); v = Math.min(v, Math.max(m, n)); }
    add([u, v]);
    if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) odd = !odd;
  }
  if (odd) from = Math.min(from, 0); // it begins inside
  return [from, to];
}
function disc(fx, fz, dx, dz, r) { const a = dx * dx + dz * dz, b = fx * dx + fz * dz, c = fx * fx + fz * fz - r * r, q = b * b - a * c; if (!a) return c < 0 ? [-1e9, 1e9] : [1, 0]; if (q < 0) return [1, 0]; const w = Math.sqrt(q); return [(-b - w) / a, (-b + w) / a]; }

/** Whoever leans on a wall and looks along it or away from it is not in its way. */
function leaves(s, {x, z}, dx, dz) {
  if (!s.p) { const fx = x - s.x, fz = z - s.z; return fx * fx + fz * fz > s.r * s.r && fx * dx + fz * dz >= 0; }
  const {p} = s; let best = Infinity, bx = 0, bz = 0, odd = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const ex = p[i] - p[j], ez = p[i + 1] - p[j + 1], t = Math.min(1, Math.max(0, ((x - p[j]) * ex + (z - p[j + 1]) * ez) / (ex * ex + ez * ez || 1))), qx = x - p[j] - ex * t, qz = z - p[j + 1] - ez * t, d = qx * qx + qz * qz;
    if (d < best) { best = d; bx = qx; bz = qz; }
    if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) odd = !odd;
  }
  return !odd && bx * dx + bz * dz >= -1e-9;
}

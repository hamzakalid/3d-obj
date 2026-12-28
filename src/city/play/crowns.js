// The leaves of trees and bushes as round things: the camera keeps out of them, feet need not.
const GRID = 14, key = (x, z) => `${Math.floor(x / GRID)},${Math.floor(z / GRID)}`;
/** Middle above the ground and radius of a crown at scale 1. */
const CROWN = {tree: [5.5, 2.9], bigtree: [8.7, 6], pine: [10, 4.2], olive: [3.2, 2.1], bush: [.55, .85]};

export class Crowns {
  constructor(plan) {
    this.cells = new Map();
    for (const {kind, at: [x, z], scale = 1} of plan.things) {
      const crown = CROWN[kind]; if (!crown) continue;
      const k = key(x, z); if (!this.cells.has(k)) this.cells.set(k, []);
      this.cells.get(k).push({x, y: plan.ground(x, z) + crown[0] * scale, z, r: crown[1] * scale});
    }
  }

  /** How much of the way from a to b is free: 0..1. A crown that one already stands in does not count. */
  ray(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = dx * dx + dy * dy + dz * dz, i0 = Math.floor(Math.min(a.x, b.x) / GRID) - 1, i1 = Math.floor(Math.max(a.x, b.x) / GRID) + 1, j0 = Math.floor(Math.min(a.z, b.z) / GRID) - 1, j1 = Math.floor(Math.max(a.z, b.z) / GRID) + 1; let first = 1;
    if (l) for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const s of this.cells.get(`${i},${j}`) ?? []) first = Math.min(first, entry(a.x - s.x, a.y - s.y, a.z - s.z, dx, dy, dz, l, s.r));
    return first;
  }
}

/** Where a line that starts at f (seen from the middle of a ball) and goes by d comes into the ball. */
export function entry(fx, fy, fz, dx, dy, dz, l, r) {
  const b = fx * dx + fy * dy + fz * dz, c = fx * fx + fy * fy + fz * fz - r * r, q = b * b - l * c;
  return c < 0 || b >= 0 || q < 0 ? 1 : Math.min(1, Math.max(0, (-b - Math.sqrt(q)) / l));
}

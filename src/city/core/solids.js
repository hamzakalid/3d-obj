// What one bumps into and stands on: outlines on the ground with a lowest and a highest point, in a grid. Enough for houses, steps,
// low walls, benches, lamp posts, parked cars. No physics engine needed.

const GRID = 6, key = (i, j) => (i + 4096) * 8192 + j + 4096;

export class Solids {
  /** ground(x, z): height of the ground where nothing stands. */
  constructor(ground) { this.ground = ground; this.cells = new Map(); this.count = 0; this.look = 0; }

  /** outline: [[x, z], ...] going round, or {at: [x, z], r} for something round. from, to: heights. Returns a handle for remove(). */
  add({outline, at, r, from = -Infinity, to = Infinity, tag = null}) {
    const s = {from, to, tag, seen: 0, cells: []};
    if (outline) {
      let area = 0; for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) area += outline[j][0] * outline[i][1] - outline[i][0] * outline[j][1];
      s.p = new Float32Array((area < 0 ? [...outline].reverse() : outline).flat()); s.box = [1e9, 1e9, -1e9, -1e9];
      for (let i = 0; i < s.p.length; i += 2) { s.box[0] = Math.min(s.box[0], s.p[i]); s.box[1] = Math.min(s.box[1], s.p[i + 1]); s.box[2] = Math.max(s.box[2], s.p[i]); s.box[3] = Math.max(s.box[3], s.p[i + 1]); }
    } else { s.x = at[0]; s.z = at[1]; s.r = r; s.box = [at[0] - r, at[1] - r, at[0] + r, at[1] + r]; }
    for (let i = Math.floor(s.box[0] / GRID); i <= Math.floor(s.box[2] / GRID); i++) for (let j = Math.floor(s.box[1] / GRID); j <= Math.floor(s.box[3] / GRID); j++) { const k = key(i, j); let list = this.cells.get(k); if (!list) this.cells.set(k, list = []); list.push(s); s.cells.push(k); }
    this.count++;
    return s;
  }

  remove(s) { for (const k of s.cells) { const list = this.cells.get(k), i = list?.indexOf(s) ?? -1; if (i >= 0) { list[i] = list.at(-1); list.pop(); } } this.count--; }

  /** Calls see(solid) once for everything whose box comes near a rectangle. see returns true to stop. */
  near(x0, z0, x1, z1, see) {
    const mark = ++this.look;
    for (let i = Math.floor(x0 / GRID); i <= Math.floor(x1 / GRID); i++) for (let j = Math.floor(z0 / GRID); j <= Math.floor(z1 / GRID); j++) {
      const list = this.cells.get(key(i, j)); if (!list) continue;
      for (const s of list) { if (s.seen === mark) continue; s.seen = mark; if (s.box[0] > x1 || s.box[2] < x0 || s.box[1] > z1 || s.box[3] < z0) continue; if (see(s)) return true; }
    }
    return false;
  }

  /** Height one stands on at a place: the ground or the highest top that is not above `reach`. */
  floor(x, z, reach = Infinity) {
    let y = this.ground(x, z);
    this.near(x, z, x, z, s => { if (s.to > y && s.to <= reach && has(s, x, z)) y = s.to; });
    return y;
  }

  /**
   * Moves somebody upright, `r` wide and `tall` high, by dx, dz; slides along what is in the way, walks up to `step` high.
   * at: {x, y, z} with y at the feet; changed in place. Returns true when something was in the way.
   */
  move(at, dx, dz, {r = .28, tall = 1.75, step = .42} = {}) {
    const parts = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * .7))); let hit = false;
    for (let n = 0; n < parts; n++) {
      at.x += dx / parts; at.z += dz / parts;
      for (let again = 0; again < 4; again++) {
        let deepest = 0, px = 0, pz = 0;
        this.near(at.x - r, at.z - r, at.x + r, at.z + r, s => { if (s.to <= at.y + step || s.from >= at.y + tall) return; const d = push(s, at.x, at.z, r); if (d && PUSH[2] > deepest) { deepest = PUSH[2]; px = PUSH[0]; pz = PUSH[1]; } });
        if (!deepest) break;
        at.x += px * deepest; at.z += pz * deepest; hit = true;
      }
    }
    return hit;
  }

  /** How far one sees from a to b ({x, y, z}): 1 all the way, less when a wall is between. For the camera and for people who look. counts(solid): false for what does not matter. */
  ray(a, b, wide = 0, counts = null) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; let first = 1;
    this.near(Math.min(a.x, b.x) - wide, Math.min(a.z, b.z) - wide, Math.max(a.x, b.x) + wide, Math.max(a.z, b.z) + wide, s => {
      if (counts && !counts(s)) return;
      const t = s.p ? edge(s.p, a.x, a.z, dx, dz, first) : round(s, a.x, a.z, dx, dz, wide), y = a.y + dy * t; if (t < first && y > s.from && y < s.to) first = t;
      const u = dy ? ((dy < 0 ? s.to : a.y < s.from - wide ? s.from - wide : s.from) - a.y) / dy : -1; if (u > 1e-6 && u < first && has(s, a.x + dx * u, a.z + dz * u)) first = u; // through the roof, or up through an awning
    });
    const below = t => this.ground(a.x + dx * t, a.z + dz * t) > a.y + dy * t - wide;
    if (dy < 0) for (let i = 1; i <= 8; i++) if (below(first * i / 8)) { // and there exactly, or the camera would go in jumps
      let free = first * (i - 1) / 8, not = first * i / 8;
      for (let n = 0; n < 6; n++) { const t = (free + not) / 2; if (below(t)) not = t; else free = t; }
      return free;
    }
    return first;
  }
}

const PUSH = [0, 0, 0]; // direction and depth of the last push
function has(s, x, z) {
  if (!s.p) return (x - s.x) ** 2 + (z - s.z) ** 2 < s.r * s.r;
  let odd = false; for (let p = s.p, i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) odd = !odd;
  return odd;
}
function push(s, x, z, r) {
  if (!s.p) { const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz); if (d >= r + s.r) return false; PUSH[0] = d ? dx / d : 1; PUSH[1] = d ? dz / d : 0; PUSH[2] = r + s.r - d; return PUSH[2] > 1e-5; }
  let best = Infinity, bx = 0, bz = 0; const p = s.p;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const ex = p[i] - p[j], ez = p[i + 1] - p[j + 1], t = Math.min(1, Math.max(0, ((x - p[j]) * ex + (z - p[j + 1]) * ez) / (ex * ex + ez * ez || 1))), qx = x - p[j] - ex * t, qz = z - p[j + 1] - ez * t, d = qx * qx + qz * qz;
    if (d < best) { best = d; bx = qx; bz = qz; if (d < 1e-10) { const l = Math.hypot(ex, ez) || 1; bx = ez / l * 1e-5; bz = -ex / l * 1e-5; } }
  }
  const inside = has(s, x, z), d = Math.sqrt(best); if (!inside && d >= r) return false;
  const l = Math.hypot(bx, bz) || 1, sign = inside ? -1 : 1; PUSH[0] = bx / l * sign; PUSH[1] = bz / l * sign; PUSH[2] = inside ? d + r : r - d;
  return PUSH[2] > 1e-5;
}
function edge(p, x, z, dx, dz, first) {
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const ex = p[i] - p[j], ez = p[i + 1] - p[j + 1], d = dx * ez - dz * ex; if (Math.abs(d) < 1e-9) continue;
    const t = ((p[j] - x) * ez - (p[j + 1] - z) * ex) / d, u = ((p[j] - x) * dz - (p[j + 1] - z) * dx) / d; if (t >= 0 && t < first && u >= 0 && u <= 1) first = t;
  }
  return first;
}
function round(s, x, z, dx, dz, wide) { const r = s.r + wide, fx = x - s.x, fz = z - s.z, a = dx * dx + dz * dz, b = fx * dx + fz * dz, c = fx * fx + fz * fz - r * r, q = b * b - a * c; if (q < 0 || !a || c < 0) return 1; const t = (-b - Math.sqrt(q)) / a; return t >= 0 && t <= 1 ? t : 1; }

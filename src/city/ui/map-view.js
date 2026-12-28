// Which part of the town a map shows: from metres to pixels and back. No screen here.
export const BOUNDS = [-570, -430, 520, 510]; // west, north, east, south: the town with its piers
export const NEAREST = 9; // pixels per metre

export class MapView {
  /** x, z: the place in the middle; scale: pixels per metre; w, h: size of the map in pixels. */
  constructor({x = 0, z = 0, scale = 1, w = 100, h = 100} = {}) { Object.assign(this, {x, z, scale, w, h}); this.keep(); }

  /** The whole town fits. */
  get least() { const [x0, z0, x1, z1] = BOUNDS; return Math.max(.05, Math.min(this.w / (x1 - x0), this.h / (z1 - z0))); }

  toScreen(x, z) { return [(x - this.x) * this.scale + this.w / 2, (z - this.z) * this.scale + this.h / 2]; }
  toWorld(px, py) { return [(px - this.w / 2) / this.scale + this.x, (py - this.h / 2) / this.scale + this.z]; }

  resize(w, h) { Object.assign(this, {w: Math.max(1, w), h: Math.max(1, h)}); return this.keep(); }
  pan(dx, dy) { this.x -= dx / this.scale; this.z -= dy / this.scale; return this.keep(); }
  /** Nearer or further; what is under the pixel (px, py) stays there. */
  zoom(factor, px = this.w / 2, py = this.h / 2) {
    const [x, z] = this.toWorld(px, py);
    this.scale = Math.min(NEAREST, Math.max(this.least, this.scale * factor));
    this.x = x - (px - this.w / 2) / this.scale; this.z = z - (py - this.h / 2) / this.scale;
    return this.keep();
  }
  look(x, z, scale = this.scale) { Object.assign(this, {x, z, scale}); return this.keep(); }

  /** Never out of the town: where there is more town than window the edges stay outside, else it stands in the middle. */
  keep() {
    const [x0, z0, x1, z1] = BOUNDS;
    this.scale = Math.min(NEAREST, Math.max(this.least, this.scale));
    const hold = (v, a, b, half) => (b - a <= 2 * half ? (a + b) / 2 : Math.min(b - half, Math.max(a + half, v)));
    this.x = hold(this.x, x0, x1, this.w / 2 / this.scale); this.z = hold(this.z, z0, z1, this.h / 2 / this.scale);
    return this;
  }
}

/** Where something shows on a round map turned so that `heading` is up: [x, y] from its middle in pixels, and whether it lies beyond the rim (then it stands on it). */
export function onRound({x, z}, at, heading, scale, r) {
  const dx = x - at.x, dz = z - at.z, c = Math.cos(heading), s = Math.sin(heading);
  // ahead of heading h is (sin h, cos h), to its right (-cos h, sin h)
  let px = (-dx * c + dz * s) * scale, py = -(dx * s + dz * c) * scale;
  const far = Math.hypot(px, py), out = far > r;
  if (out) { px *= r / far; py *= r / far; }
  return [px, py, out];
}

/** The street, or null, that runs past (x, z) at most `far` metres away. */
export function streetAt(streets, x, z, far = 14) {
  let best = null, least = far;
  for (const s of streets) for (let i = 1; i < s.line.length; i++) {
    const [ax, az] = s.line[i - 1], [bx, bz] = s.line[i], dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < least) { least = d; best = s; }
  }
  return best;
}

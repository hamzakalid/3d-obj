// Writes walls, boxes and roofs into arrays for the graphics card. Knows nothing of three.js, so that it can run in a worker.
//
// Everything of the city uses one layout, 32 bytes a corner:
//   position 3 x float32
//   normal   4 x int8     (the fourth is empty: WebGPU wants multiples of four bytes)
//   uv       2 x float32  metres on a surface; bays and floors on KIND.facade and KIND.pane; see surface-material.js
//   tint     4 x uint8    colour (as in CSS) the surface is multiplied with; the fourth is how much sky and bounced light arrives here (0..255)
//   look     4 x uint8    surface (layer of the texture arrays), kind, row in the table of windows, seed

/** What the material does with a corner. */
export const KIND = {surface: 0, facade: 1, pane: 2, sign: 3, ground: 4, glow: 5};

const FRONT = 1, BACK = 2, LEFT = 4, RIGHT = 8, TOP = 16, BOTTOM = 32;
export const SIDES = {FRONT, BACK, LEFT, RIGHT, TOP, BOTTOM, ALL: 63, SHELF: FRONT | LEFT | RIGHT | TOP | BOTTOM, ON: FRONT | BACK | LEFT | RIGHT | TOP};

const smooth = t => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };

export class Shape {
  constructor(corners = 2048) {
    this.n = 0; // corners written
    this.k = 0; // indices written
    this.room(corners);
    this.indices = new Uint32Array(corners * 2);
    this.at(0, 0, 1, 0, 0);
    this.paint(0, [1, 1, 1]);
    this.light(0, 1);
  }

  room(corners) {
    const old = this.positions ? this : null, grow = (Type, size, from) => { const a = new Type(corners * size); if (from) a.set(from); return a; };
    this.positions = grow(Float32Array, 3, old?.positions);
    this.normals = grow(Int8Array, 4, old?.normals);
    this.uvs = grow(Float32Array, 2, old?.uvs);
    this.tints = grow(Uint8Array, 4, old?.tints);
    this.looks = grow(Uint8Array, 4, old?.looks);
    this.size = corners;
  }

  /** The place to write from: a point on the ground, the direction of u on it, a height. v goes up, w towards the viewer who sees u run to the right. */
  at(x, z, dx, dz, y) { this.ox = x; this.oz = z; this.dx = dx; this.dz = dz; this.oy = y; return this; }

  /** What the next faces are made of: a layer of the surfaces, a colour [r, g, b] 0..1 as in CSS. */
  paint(layer, color = [1, 1, 1], kind = KIND.surface, row = 0, seed = 0) {
    this.layer = layer; this.r = color[0] * 255; this.g = color[1] * 255; this.b = color[2] * 255; this.kind = kind; this.row = row; this.seed = seed;
    return this;
  }

  /** How the light of the sky reaches down: `ground` is the height of the street, `open` how many metres above it nothing is in the way any more. */
  light(ground, open, shade = 1) { this.ground = ground; this.open = open; this.shade = shade; return this; }
  sky(y) {
    const h = y - this.ground;
    return this.shade * (.5 + .5 * smooth(h / this.open)) * (.68 + .32 * smooth(h / .55 + .15));
  }

  /** One corner in the world. Returns its number. */
  corner(x, y, z, nx, ny, nz, s, t, sky = this.sky(y)) {
    if (this.n === this.size) this.room(this.size * 2);
    const i = this.n++, a = i * 3, b = i * 4, c = i * 2;
    this.positions[a] = x; this.positions[a + 1] = y; this.positions[a + 2] = z;
    this.normals[b] = nx * 127; this.normals[b + 1] = ny * 127; this.normals[b + 2] = nz * 127;
    this.uvs[c] = s; this.uvs[c + 1] = t;
    this.tints[b] = this.r; this.tints[b + 1] = this.g; this.tints[b + 2] = this.b; this.tints[b + 3] = sky * 255;
    this.looks[b] = this.layer; this.looks[b + 1] = this.kind; this.looks[b + 2] = this.row; this.looks[b + 3] = this.seed;
    return i;
  }

  tri(a, b, c) {
    if (this.k + 3 > this.indices.length) { const old = this.indices; this.indices = new Uint32Array(old.length * 2); this.indices.set(old); }
    this.indices[this.k++] = a; this.indices[this.k++] = b; this.indices[this.k++] = c;
  }

  /** A corner given in u, v, w of the present place, with the normal in the same terms. */
  put(u, v, w, nu, nv, nw, s, t, sky) {
    const {dx, dz} = this; // w points to (-dz, dx)
    return this.corner(this.ox + dx * u - dz * w, this.oy + v, this.oz + dz * u + dx * w, dx * nu - dz * nw, nv, dz * nu + dx * nw, s, t, sky);
  }

  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }

  /** An upright rectangle facing the viewer. [s0, t0, s1, t1]: what stands on its corners instead of metres. */
  wall(u0, v0, u1, v1, w = 0, uv = null) {
    const [s0, t0, s1, t1] = uv ?? [u0, v0, u1, v1];
    this.quad(this.put(u0, v0, w, 0, 0, 1, s0, t0), this.put(u1, v0, w, 0, 0, 1, s1, t0), this.put(u1, v1, w, 0, 0, 1, s1, t1), this.put(u0, v1, w, 0, 0, 1, s0, t1));
  }

  /** A box; `sides` says which faces are worth drawing. */
  box(u0, u1, v0, v1, w0, w1, sides = SIDES.SHELF) {
    const put = (u, v, w, a, b, c, s, t) => this.put(u, v, w, a, b, c, s, t);
    if (sides & FRONT) this.quad(put(u0, v0, w1, 0, 0, 1, u0, v0), put(u1, v0, w1, 0, 0, 1, u1, v0), put(u1, v1, w1, 0, 0, 1, u1, v1), put(u0, v1, w1, 0, 0, 1, u0, v1));
    if (sides & BACK) this.quad(put(u1, v0, w0, 0, 0, -1, -u1, v0), put(u0, v0, w0, 0, 0, -1, -u0, v0), put(u0, v1, w0, 0, 0, -1, -u0, v1), put(u1, v1, w0, 0, 0, -1, -u1, v1));
    if (sides & LEFT) this.quad(put(u0, v0, w0, -1, 0, 0, w0, v0), put(u0, v0, w1, -1, 0, 0, w1, v0), put(u0, v1, w1, -1, 0, 0, w1, v1), put(u0, v1, w0, -1, 0, 0, w0, v1));
    if (sides & RIGHT) this.quad(put(u1, v0, w1, 1, 0, 0, -w1, v0), put(u1, v0, w0, 1, 0, 0, -w0, v0), put(u1, v1, w0, 1, 0, 0, -w0, v1), put(u1, v1, w1, 1, 0, 0, -w1, v1));
    if (sides & TOP) this.quad(put(u0, v1, w1, 0, 1, 0, u0, -w1), put(u1, v1, w1, 0, 1, 0, u1, -w1), put(u1, v1, w0, 0, 1, 0, u1, -w0), put(u0, v1, w0, 0, 1, 0, u0, -w0));
    if (sides & BOTTOM) this.quad(put(u0, v0, w0, 0, -1, 0, u0, w0), put(u1, v0, w0, 0, -1, 0, u1, w0), put(u1, v0, w1, 0, -1, 0, u1, w1), put(u0, v0, w1, 0, -1, 0, u0, w1));
  }

  /** Any flat piece with four corners [u, v, w], anticlockwise as seen; metres on it are measured along its first side. */
  sheet(a, b, c, d, stretch = 1) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], le = Math.hypot(...e) || 1;
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], ln = Math.hypot(...n) || 1, x = e.map(v => v / le), m = n.map(v => v / ln);
    const y = [m[1] * x[2] - m[2] * x[1], m[2] * x[0] - m[0] * x[2], m[0] * x[1] - m[1] * x[0]];
    const ids = [a, b, c, d].map(p => { const q = [p[0] - a[0], p[1] - a[1], p[2] - a[2]]; return this.put(...p, ...m, a[0] + (q[0] * x[0] + q[1] * x[1] + q[2] * x[2]) * stretch, a[1] + (q[0] * y[0] + q[1] * y[1] + q[2] * y[2]) * stretch); });
    this.quad(...ids);
  }

  /** An upright round body, open below. */
  tube(u, w, v0, v1, r0, r1 = r0, sides = 8, cap = true) {
    const ring = [];
    for (let i = 0; i <= sides; i++) {
      const a = i / sides * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), t = i / sides * 2 * Math.PI * r0;
      ring.push(this.put(u + c * r0, v0, w - s * r0, c, 0, -s, t, v0), this.put(u + c * r1, v1, w - s * r1, c, 0, -s, t, v1));
    }
    for (let i = 0; i < sides; i++) this.quad(ring[2 * i], ring[2 * i + 2], ring[2 * i + 3], ring[2 * i + 1]);
    if (!cap || r1 < .01) return;
    const top = []; for (let i = 0; i < sides; i++) { const a = i / sides * 2 * Math.PI; top.push(this.put(u + Math.cos(a) * r1, v1, w - Math.sin(a) * r1, 0, 1, 0, Math.cos(a) * r1, Math.sin(a) * r1)); }
    for (let i = 2; i < sides; i++) this.tri(top[0], top[i - 1], top[i]);
  }

  /** A level piece of ground or roof with any outline [[x, z], ...] of positive area; `height` a number or a function of x and z. */
  floor(outline, height, {sky = null, edge = null, up = true} = {}) {
    const h = typeof height === 'function' ? height : () => height;
    const ids = outline.map(([x, z], i) => { const y = h(x, z); return this.corner(x, y, z, 0, up ? 1 : -1, 0, x, z, edge ? edge(i) : sky ?? this.sky(y + 1)); });
    for (const [a, b, c] of earcut(outline)) up ? this.tri(ids[a], ids[c], ids[b]) : this.tri(ids[a], ids[b], ids[c]);
  }

  /** The finished arrays, cut to size. Everything can be handed over between threads without copying. */
  done() {
    const {n, k} = this, cut = (a, m) => a.slice(0, m);
    return n && k ? {corners: n, positions: cut(this.positions, n * 3), normals: cut(this.normals, n * 4), uvs: cut(this.uvs, n * 2), tints: cut(this.tints, n * 4), looks: cut(this.looks, n * 4),
      indices: n < 65536 ? Uint16Array.from(this.indices.subarray(0, k)) : cut(this.indices, k)} : null;
  }
}

/** Triangles of a polygon without holes, as triples of numbers of its corners. Small outlines, so the plain way will do. */
export function earcut(p) {
  const left = p.map((_, i) => i), out = [], turn = (a, b, c) => (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]);
  let tries = 0;
  while (left.length > 3 && tries < left.length) {
    let best = -1, width = 1e9; // the shortest cut first gives well-shaped triangles
    for (let i = 0; i < left.length; i++) {
      const a = left[(i + left.length - 1) % left.length], b = left[i], c = left[(i + 1) % left.length];
      if (turn(a, b, c) <= 1e-9) continue;
      const d = Math.hypot(p[a][0] - p[c][0], p[a][1] - p[c][1]);
      if (d < width && !left.some(q => q !== a && q !== b && q !== c && turn(a, b, q) >= 0 && turn(b, c, q) >= 0 && turn(c, a, q) >= 0)) { best = i; width = d; }
    }
    if (best < 0) { tries = left.length; break; }
    out.push([left[(best + left.length - 1) % left.length], left[best], left[(best + 1) % left.length]]);
    left.splice(best, 1);
  }
  if (left.length === 3) out.push([...left]);
  return out;
}

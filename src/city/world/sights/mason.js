// The tools the sights are built with, on top of Shape: places within places, round bodies, arches, stairs, railings, and at the same
// time what one bumps into, sits on and what gives light. Local words: u to the right, v up, w towards whoever looks at the front.
import {CUT, SHOWS} from '../ground.js';
import {S, SURFACES, W, css} from '../looks.js';
import {KIND, SIDES, Shape, earcut} from '../shape.js';

export {CUT, KIND, SIDES, S, W, css};
const {FRONT, BACK, LEFT, RIGHT, TOP, BOTTOM, ON, SHELF, ALL} = SIDES;
export const TAU = 2 * Math.PI;

/** What sights are made of: [surface, colour]. */
const WHITE = [1, 1, 1], of = (name, colour = WHITE) => [S[name], typeof colour === 'string' ? css(colour) : colour];
export const LOOK = {
  sandstone: of('sandstone_ashlar', '#fbf3e2'), sandstoneDark: of('sandstone_ashlar', '#d3ab86'), carved: of('stone_cladding', '#e6d2aa'), limestone: of('stone_cladding', '#e9e1d0'), smooth: of('plaster_fine', '#ece4d3'), marble: of('marble', '#fbf8f2'),
  granite: of('granite', '#c9c5bf'), slabs: of('slabs_stone', '#fff8ea'), cobbles: of('cobbles'), rock: of('rock'), white: of('plaster_fine', '#f3f0e8'), lime: of('plaster_lime', '#efe9dc'), concrete: of('concrete_smooth', '#c4c0b8'),
  zellige: of('zellige'), turquoise: of('tiles_turquoise'), wood: of('boards_warm', '#ffe9c9'), darkwood: of('boards_warm', '#c9a88c'), deck: of('boards_grey', '#ece2d4'), slats: of('slats_wood'),
  steel: of('metal_painted', '#e9ecec'), iron: of('metal_painted', '#24282a'), bronze: of('metal_brushed', '#8a6a48'), gold: of('metal_brushed', '#d9a83f'), chrome: of('metal_brushed', '#d5d9da'), copper: of('metal_painted', '#7fa593'), lead: of('metal_painted', '#8d9598'), tin: of('corrugated', '#7d8a8c'),
  tiles: of('roof_tiles_barrel'), grass: of('grass_lawn'), hedge: of('hedge'), sand: of('sand_dry'), gravel: of('roof_gravel'), canvas: of('canvas', '#efe8da')
};
export const tinted = ([surface, colour], by) => [surface, typeof by === 'string' ? css(by) : colour.map(v => Math.min(1, v * by))];

export function random(a) { return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(c => c / l); };

/** The empty sheets a sight is drawn on. solid, cut: as for houses; paint: things that turn (their own material); water; light: soft glows added at night. */
export const sheets = near => ({solid: new Shape(near ? 40000 : 4000), cut: new Shape(near ? 1500 : 64), water: new Shape(64), light: new Shape(64), solids: [], seats: [], glows: [], lifts: [], scopes: [], parts: {}});

/** The curve of a pointed arch from its left foot to its right one: [u, v] with the feet at v = 0. rise 0 gives a flat top, rise = half a round one. */
export function archOf(half, rise, steps = 5) {
  if (!rise) return [[-half, 0], [half, 0]];
  const r = (half * half + rise * rise) / (2 * half), most = Math.asin(Math.min(1, rise / r)), left = Array.from({length: steps + 1}, (_, i) => { const a = most * i / steps; return [r - half - r * Math.cos(a), r * Math.sin(a)]; });
  left[steps] = [0, rise];
  return [...left, ...left.slice(0, -1).reverse().map(([u, v]) => [-u, v])];
}

export class Mason {
  /** site: {at: [x, z], turn, y}: the origin on the ground and where w points. */
  constructor({id, at, turn = 0, y = 0}, near, out) {
    Object.assign(this, {id, near, out, s: out.solid, frame: {x: at[0], z: at[1], a: turn, y}});
    this.set(); this.sky(0, 8);
  }
  set() { const {x, z, a, y} = this.frame, c = Math.cos(a), s = Math.sin(a); for (const shape of ['solid', 'cut', 'water', 'light']) this.out[shape].at(x, z, c, -s, y); }
  /** Builds something in a place of its own: at u, v, w, turned. */
  within(u, v, w, turn, make) { const old = this.frame, [x, z] = this.place(u, w); this.frame = {x, z, a: old.a + turn, y: old.y + v}; this.set(); make(this); this.frame = old; this.set(); return this; }
  /** Builds something at a place of the world, turned; heights stay those of the sight. */
  abroad(x, z, turn, make) { const old = this.frame; this.frame = {x, z, a: turn, y: old.y}; this.set(); make(this); this.frame = old; this.set(); return this; }
  /** Four sides of something: make(k) with w pointing outwards. */
  around(n, u, w, make, first = 0) { for (let k = 0; k < n; k++) this.within(u, 0, w, first + k / n * TAU, () => make(k)); return this; }
  place(u, w) { const {x, z, a} = this.frame, c = Math.cos(a), s = Math.sin(a); return [x + c * u + s * w, z - s * u + c * w]; }

  /** How open the sky is: from height v up to so many metres above; shade: under a roof. */
  sky(v, open, shade = 1) { for (const k of ['solid', 'cut']) this.out[k].light(this.frame.y + v, open, shade); return this; }
  shaded(by, make) { const old = this.s.shade; this.s.shade = old * by; make(); this.s.shade = old; return this; }
  /** Grass that is worn in patches, like that of the town round it. */
  lawn() { this.s.paint(S.grass_lawn, WHITE, KIND.surface, S.grass_dry, SHOWS.patches); return this; }
  paint([surface, colour], k = 1) { this.s.paint(surface, k === 1 ? colour : colour.map(v => Math.min(1, v * k))); return this; }
  /** Something that shines at night; keep the colour dark for windows, so that they are dark by day. */
  glow(colour) { this.s.paint(LOOK.smooth[0], typeof colour === 'string' ? css(colour) : colour, KIND.glow, 0, 255); return this; }
  window(row, wall = LOOK.steel, seed = 7) { this.s.paint(wall[0], wall[1], KIND.pane, W[row], seed); return this; }
  facade(row, wall, seed = 7) { this.s.paint(wall[0], wall[1], KIND.facade, W[row], seed); return this; }

  // --- What one bumps into, sits on, and light ---
  stand(points, v0, v1, tag = null) { this.out.solids.push({outline: points.map(([u, w]) => this.place(u, w)), from: this.frame.y + v0, to: this.frame.y + v1, tag}); return this; }
  bump(u0, u1, v0, v1, w0, w1) { return this.stand([[u0, w0], [u1, w0], [u1, w1], [u0, w1]], v0, v1); }
  post(u, w, r, v0, v1) { this.out.solids.push({at: this.place(u, w), r, from: this.frame.y + v0, to: this.frame.y + v1}); return this; }
  seat(u, v, w, turn = 0, kind = 'bench', around = {}) { const [x, z] = this.place(u, w); this.out.seats.push({id: `${this.id}-${this.out.seats.length}`, at: [x, this.frame.y + v, z], heading: this.frame.a + turn, kind, ...around}); return this; }
  /** Light on the ground, as from a street lamp. */
  lamp(u, w, reach, power = .8, colour = [1, .76, .46]) { this.out.glows.push([...this.place(u, w), reach, colour, power]); return this; }
  /** A door one goes through to somewhere else: where it is, and where one stands before it, looking away. */
  door(u, v, w, turn = 0, before = 1.1) { const y = this.frame.y + v, a = this.frame.a + turn, [x, z] = this.place(u, w); return {door: [x, y, z], at: [x + Math.sin(a) * before, y, z + Math.cos(a) * before], heading: a}; }
  /** A telescope that one can look through: where one stands behind it, where the eye is when one looks through (beyond the railing) and where it points. */
  scope(v, behind, before) { const {frame} = this, [x, z] = this.place(0, -behind), [a, b] = this.place(0, before); this.out.scopes.push({at: [x, frame.y, z], lens: [a, frame.y + v, b], heading: frame.a}); return this; }
  lift(below, above) { this.out.lifts.push({below, above}); return this; }
  /** A sheet of drawing for something that moves; make() draws on it round an origin of its own. */
  part(name, make) { const old = this.s, frame = this.frame; this.s = this.out.solid = this.out.parts[name] = new Shape(this.near ? 6000 : 800); this.frame = {x: 0, z: 0, a: 0, y: 0}; this.set(); this.sky(-1e3, 1); make(); this.out.solid = this.s = old; this.frame = frame; this.set(); return this; }
  /** Light painted on a floor that no street lamp reaches: up on a roof, on a dock. half: how far that floor goes to both sides; light does not lie on the air beside it. */
  pool(u, v, w, r, power = .5, half = Infinity) {
    const l = this.out.light, n = 14, at = (x, z) => l.put(x, v, z, 0, 1, 0, Math.hypot(x - u, z - w) / r, power, 1);
    l.paint(0, [1, .78, .5]);
    const mid = at(u, w), ring = Array.from({length: n}, (_, i) => at(Math.max(-half, Math.min(half, u + Math.sin(i / n * TAU) * r)), w + Math.cos(i / n * TAU) * r));
    ring.forEach((p, i) => l.tri(mid, p, ring[(i + 1) % n])); return this;
  }

  // --- Flat things ---
  box(u0, u1, v0, v1, w0, w1, sides = ON) { this.s.box(u0, u1, v0, v1, w0, w1, sides); return this; }
  /** A box that is also in the way. */
  block(u0, u1, v0, v1, w0, w1, sides = ON) { this.bump(u0, u1, v0, v1, w0, w1); return this.box(u0, u1, v0, v1, w0, w1, sides); }
  wall(u0, v0, u1, v1, w = 0, uv = null) { this.s.wall(u0, v0, u1, v1, w, uv); return this; }
  /** Seen from behind. */
  rear(u0, v0, u1, v1, w = 0) { this.s.box(u0, u1, v0, v1, w, w, BACK); return this; }
  /** A flat outline [[u, v], ...] going round anticlockwise, standing upright and facing w. */
  sheet(points, w) { const {s} = this, ids = points.map(([u, v]) => s.put(u, v, w, 0, 0, 1, u, v)); for (const t of earcut(points)) s.tri(ids[t[0]], ids[t[1]], ids[t[2]]); return this; }
  /** The same with an edge of its own: something laid on a wall. */
  tablet(points, w, thick) {
    this.sheet(points, w + thick);
    points.forEach(([u, v], i) => { const [a, b] = points[(i + 1) % points.length], l = Math.hypot(a - u, b - v) || 1, nu = (b - v) / l, nv = (u - a) / l; this.s.quad(this.s.put(u, v, w + thick, nu, nv, 0, 0, w), this.s.put(u, v, w, nu, nv, 0, thick, w), this.s.put(a, b, w, nu, nv, 0, thick, l), this.s.put(a, b, w + thick, nu, nv, 0, 0, l)); });
    return this;
  }
  /** A level outline [[u, w], ...]; down: seen from below. */
  floor(points, v, {down = false, sky = null} = {}) { this.s.floor(turnRight(points.map(([u, w]) => this.place(u, w))), this.frame.y + v, {up: !down, sky}); return this; }
  /** An upright body with any outline, its sides and its top. */
  prism(points, v0, v1, {top = true, bottom = false, solid = true} = {}) {
    if (solid) this.stand(points, v0, v1);
    this.sides(points, v0, v1); if (top) this.floor(points, v1); if (bottom) this.floor(points, v0, {down: true});
    return this;
  }
  sides(points, v0, v1) {
    const {s} = this, p = turnRight(points), n = p.length; let run = 0;
    for (let i = n; i > 0; i--) { const a = p[i % n], b = p[i - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nu = -(b[1] - a[1]) / l, nw = (b[0] - a[0]) / l; s.quad(s.put(a[0], v0, a[1], nu, 0, nw, run, v0), s.put(b[0], v0, b[1], nu, 0, nw, run + l, v0), s.put(b[0], v1, b[1], nu, 0, nw, run + l, v1), s.put(a[0], v1, a[1], nu, 0, nw, run, v1)); run += l; }
    return this;
  }

  // --- Round and slanting things ---
  /** Any curved face: at(a, b) -> [u, v, w] with a to the right and b upwards as seen from outside, both 0..1; metres(a, b) -> what lies on it. */
  grid(na, nb, at, metres) {
    const {s} = this, ids = [], e = 1e-3, sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
    for (let j = 0; j <= nb; j++) for (let i = 0; i <= na; i++) {
      const a = i / na, b = j / nb, p = at(a, b), n = unit(cross(sub(at(a + e, b), at(a - e, b)), sub(at(a, Math.min(1, b + e)), at(a, Math.max(0, b - e))))), [x, y] = metres(a, b);
      ids.push(s.put(...p, ...n, x, y));
    }
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) { const k = j * (na + 1) + i; s.quad(ids[k], ids[k + 1], ids[k + na + 2], ids[k + na + 1]); }
    return this;
  }
  /** A round body from its outline [[r, v], ...] from bottom to top. smooth: one curve, otherwise each piece has its own edge. wave: share by which the radius changes round it, a -> 0..1. */
  lathe(u, w, line, sides = 24, {smooth = false, wave = null} = {}) {
    const wide = Math.max(...line.map(p => p[0])), size = SURFACES[this.s.layer]?.[1] ?? 1, around = Math.max(1, Math.round(TAU * wide / size)) * size, radius = (r, a) => (wave ? r * wave(a) : r);
    const point = (a, r, v) => { const k = radius(r, a); return [u + Math.sin(a * TAU) * k, v, w + Math.cos(a * TAU) * k]; };
    if (smooth) {
      const sum = [0]; for (let i = 1; i < line.length; i++) sum.push(sum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
      const n = line.length - 1, on = b => { const t = Math.min(n - 1e-9, Math.max(0, b * n)), i = Math.floor(t), f = t - i; return [line[i][0] + (line[i + 1][0] - line[i][0]) * f, line[i][1] + (line[i + 1][1] - line[i][1]) * f, sum[i] + (sum[i + 1] - sum[i]) * f]; };
      return this.grid(sides, n, (a, b) => { const [r, v] = on(b); return point(a, Math.max(r, .002), v); }, (a, b) => [a * around, on(b)[2]]);
    }
    for (let i = 1; i < line.length; i++) { const [r0, v0] = line[i - 1], [r1, v1] = line[i], l = Math.hypot(r1 - r0, v1 - v0); if (l > 1e-4) this.grid(sides, 1, (a, b) => point(a, Math.max(r0 + (r1 - r0) * b, .002), v0 + (v1 - v0) * b), (a, b) => [a * around, v0 + b * l]); }
    return this;
  }
  /** A straight bar between two points [u, v, w]. */
  beam(a, b, wide = .1, high = wide, caps = true) {
    const {s} = this, d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), x = Math.abs(d[1]) > .97 ? [1, 0, 0] : unit(cross(d, [0, 1, 0])), y = cross(x, d), h = wide / 2, k = high / 2;
    const at = (p, i, j) => p.map((v, c) => v + x[c] * i + y[c] * j), face = (n, p, q) => { const m = Math.hypot(q[0] - p[0], q[1] - p[1]); s.quad(s.put(...at(a, ...p), ...n, 0, 0), s.put(...at(a, ...q), ...n, 0, m), s.put(...at(b, ...q), ...n, l, m), s.put(...at(b, ...p), ...n, l, 0)); };
    const less = v => v.map(c => -c);
    face(y, [-h, k], [h, k]); face(less(y), [h, -k], [-h, -k]); face(x, [h, k], [h, -k]); face(less(x), [-h, -k], [-h, k]);
    if (caps) for (const [p, n, m] of [[b, d, 1], [a, less(d), -1]]) s.quad(...[[-h * m, -k], [-h * m, k], [h * m, k], [h * m, -k]].map(q => s.put(...at(p, ...q), ...n, ...q)));
    return this;
  }
  /** A round bar along points; at the bends its pieces meet without a gap. */
  pipe(points, r = .03, sides = 6, closed = false) {
    const {s} = this, n = points.length, last = closed ? n : n - 1, dir = Array.from({length: last}, (_, i) => unit(points[(i + 1) % n].map((v, k) => v - points[i][k])));
    let x = unit(cross(dir[0], Math.abs(dir[0][1]) > .97 ? [1, 0, 0] : [0, 1, 0])), run = 0, before = null;
    for (let i = 0; i <= last; i++) {
      const p = points[i % n], d = i < last ? dir[i] : dir[closed ? 0 : last - 1], from = i ? dir[i - 1] : dir[closed ? last - 1 : 0], t = unit(d.map((v, k) => v + from[k]));
      if (i) { const v = cross(from, d), w = cross(v, x), u = cross(v, w); x = unit(x.map((q, k) => q + w[k] + u[k] / (1 + dot(from, d)))); run += Math.hypot(...p.map((q, k) => q - points[i - 1][k])); }
      const y = cross(x, d), ring = [];
      for (let k = 0; k <= sides; k++) { const a = k / sides * TAU, c = Math.cos(a), e = Math.sin(a), m = x.map((v, j) => v * c + y[j] * e), slant = -dot(m, t) / Math.max(.3, dot(d, t)); ring.push(s.put(...p.map((v, j) => v + (m[j] + d[j] * slant) * r), ...m, a * r, run)); }
      if (before) for (let k = 0; k < sides; k++) s.quad(before[k], ring[k], ring[k + 1], before[k + 1]);
      before = ring;
    }
    return this;
  }
  ball(u, v, w, r, sides = 12) { return this.lathe(u, w, Array.from({length: sides / 2 + 1}, (_, i) => { const a = i / (sides / 2) * Math.PI; return [Math.sin(a) * r, v - Math.cos(a) * r]; }), sides, {smooth: true}); }
  /** A boulder. */
  rock(u, v, w, r, seed, fine = this.near) {
    const rng = random(seed), k = Array.from({length: 6}, () => rng() * 6), n = fine ? 9 : 5, sx = .8 + rng() * .5, sy = .55 + rng() * .3, sz = .8 + rng() * .5;
    const bulge = (a, b) => 1 + .16 * Math.sin(a * TAU + k[0]) + .12 * Math.sin(a * TAU * 2 + k[1] + b * 5) + .1 * Math.sin(b * 9 + k[2]) + .08 * Math.sin(a * TAU * 3 + k[3] - b * 7);
    return this.grid(n, Math.ceil(n * .6), (a, b) => { const p = b * Math.PI, m = r * (a >= 1 ? bulge(a - 1, b) : bulge(a, b)), q = Math.sin(p) * m; return [u + Math.sin(a * TAU) * q * sx, v - Math.cos(p) * m * sy, w + Math.cos(a * TAU) * q * sz]; }, (a, b) => [a * r * 5, b * r * 3]);
  }

  // --- Parts of buildings ---
  /**
   * A wall between w0 and w1 with holes: [{u, half, sill, spring, rise}] (heights from v0). ends: draw its short sides; back: its other side;
   * trim: colours of the stones round the arches.
   */
  pierced(u0, u1, v0, v1, w0, w1, holes, {back = true, ends = false, solid = false, steps = this.near ? 5 : 2, ring = null, wide = .3} = {}) {
    const {s} = this, plain = (a, c, b, d) => { if (b - a < .002 || d - c < .002) return; s.wall(a, c, b, d, w1); if (back) this.rear(a, c, b, d, w0); };
    // Between the holes the wall has its corners at the same heights as they do, or the light would shine through hairlines there.
    const levels = [...new Set([v0, v1, ...holes.flatMap(h => [v0 + (h.sill ?? 0), v0 + h.spring])])].sort((a, b) => a - b);
    const pier = (a, b) => { for (let i = 1; i < levels.length; i++) plain(a, levels[i - 1], b, levels[i]); if (solid && b - a > .002) this.bump(a, b, v0, v1, w0, w1); };
    const deep = back ? w0 : w0 + .02; let edge = u0; // a wall that somebody else closes behind: the reveals must not end in its very surface
    for (const {u, half, sill = 0, spring, rise = 0} of holes) {
      const top = archOf(half, rise, steps), base = v0 + spring;
      pier(edge, u - half);
      if (sill) { if (solid) this.bump(u - half, u + half, v0, v0 + sill, w0, w1); plain(u - half, v0, u + half, v0 + sill); s.box(u - half, u + half, v0 + sill, v0 + sill, deep, w1, TOP); }
      for (let i = 1; i < top.length; i++) {
        const [a, c] = top[i - 1], [b, d] = top[i], l = Math.hypot(b - a, d - c) || 1, nu = (d - c) / l, nv = (a - b) / l;
        s.quad(s.put(u + a, base + c, w1, 0, 0, 1, u + a, base + c), s.put(u + b, base + d, w1, 0, 0, 1, u + b, base + d), s.put(u + b, v1, w1, 0, 0, 1, u + b, v1), s.put(u + a, v1, w1, 0, 0, 1, u + a, v1));
        if (back) s.quad(s.put(u + b, base + d, w0, 0, 0, -1, -u - b, base + d), s.put(u + a, base + c, w0, 0, 0, -1, -u - a, base + c), s.put(u + a, v1, w0, 0, 0, -1, -u - a, v1), s.put(u + b, v1, w0, 0, 0, -1, -u - b, v1));
        this.shaded(.72, () => s.quad(s.put(u + a, base + c, w1, nu, nv, 0, w1, u + a), s.put(u + a, base + c, deep, nu, nv, 0, deep, u + a), s.put(u + b, base + d, deep, nu, nv, 0, deep, u + b), s.put(u + b, base + d, w1, nu, nv, 0, w1, u + b)));
      }
      this.shaded(.8, () => { s.box(u - half, u - half, v0 + sill, base, deep, w1, RIGHT); s.box(u + half, u + half, v0 + sill, base, deep, w1, LEFT); });
      if (solid) this.bump(u - half, u + half, base + rise * .8, v1, w0, w1);
      edge = u + half;
    }
    pier(edge, u1);
    if (ends) s.box(u0, u1, v0, v1, w0, w1, LEFT | RIGHT);
    return this;
  }
  /** The stones round an arch, light and dark in turn, a little in front of the wall at w. */
  voussoirs(u, spring, half, rise, w, colours, {wide = .32, thick = .05, steps = 6} = {}) {
    const line = archOf(half, rise, steps), {s} = this, out = line.map((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return i === steps ? [p[0], p[1] + wide * 1.25] : [p[0] - (b[1] - a[1]) / l * wide, p[1] + (b[0] - a[0]) / l * wide]; });
    for (let i = 1; i < line.length; i++) { this.paint(colours[(i > steps ? line.length - i : i) % colours.length]); this.tablet([line[i - 1], line[i], out[i], out[i - 1]].map(([a, b]) => [u + a, spring + b]), w, thick); }
    return this;
  }
  /** A screen of crossing bars, as in old wooden windows; it fills a rectangle and the hole in front gives it its shape. */
  lattice(u0, u1, v0, v1, w, step = .3, bar = .035) {
    const {s} = this, nu = Math.max(1, Math.round((u1 - u0) / step)), nv = Math.max(1, Math.round((v1 - v0) / step)), a = (u1 - u0) / nu, b = (v1 - v0) / nv, h = bar / 2, SIDE = FRONT | LEFT | RIGHT, LEVEL = FRONT | TOP | BOTTOM;
    for (let i = 0; i <= nu; i++) s.box(u0 + i * a - h, u0 + i * a + h, v0, v1, w - .04, w, SIDE);
    for (let j = 0; j <= nv; j++) s.box(u0, u1, v0 + j * b - h, v0 + j * b + h, w - .04, w - .004, LEVEL);
    const slant = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), x = -(q[1] - p[1]) / l * h * .8, y = (q[0] - p[0]) / l * h * .8; s.quad(...[[p[0] - x, p[1] - y], [q[0] - x, q[1] - y], [q[0] + x, q[1] + y], [p[0] + x, p[1] + y]].map(([c, d]) => s.put(c, d, w - .012, 0, 0, 1, c, d))); };
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const x = u0 + i * a, y = v0 + j * b; for (const [p, q] of [[[x + a / 2, y], [x + a, y + b / 2]], [[x + a, y + b / 2], [x + a / 2, y + b]], [[x + a / 2, y + b], [x, y + b / 2]], [[x, y + b / 2], [x + a / 2, y]]]) slant(p, q); }
    return this;
  }
  /** Steps from low in front (w1) up to v1 at w0. */
  stairs(u0, u1, v0, v1, w0, w1, n = Math.round((v1 - v0) / .155), sides = true) {
    const rise = (v1 - v0) / n, run = (w1 - w0) / n;
    for (let i = 0; i < n; i++) { const a = w1 - (i + 1) * run, b = w1 - i * run, top = v0 + (i + 1) * rise; this.s.box(u0, u1, top - rise, top, a, b, FRONT | TOP); if (sides) this.s.box(u0, u1, v0, top, a, b, LEFT | RIGHT); this.bump(u0, u1, v0 - 1, top, a, b); }
    return this;
  }
  /** A railing along [[u, w], ...]. fill: a layer of CUT; tall: how high it stops people (nobody can jump over 1.25). */
  rail(points, v, {high = 1.08, fill = CUT.bars, colour = LOOK.iron, cut = '#2a2e30', tall = 1.6, every = 1.6, closed = false, post = .05, top = .07, solid = true} = {}) {
    const {cut: c} = this.out, line = closed ? [...points, points[0]] : points; let run = 0;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = Math.max(1, Math.round(l / every));
      if (solid) { const k = .07; this.stand([[a[0] - d[0] * k - d[1] * k, a[1] - d[1] * k + d[0] * k], [b[0] + d[0] * k - d[1] * k, b[1] + d[1] * k + d[0] * k], [b[0] + d[0] * k + d[1] * k, b[1] + d[1] * k - d[0] * k], [a[0] - d[0] * k + d[1] * k, a[1] - d[1] * k - d[0] * k]], v - .4, v + tall); }
      this.paint(colour); this.beam([a[0], v + high, a[1]], [b[0], v + high, b[1]], top, top * .7);
      if (this.near) for (let k = i > 1 ? 1 : 0; k <= n - (closed && i === line.length - 1 ? 1 : 0); k++) { const u = a[0] + (b[0] - a[0]) * k / n, w = a[1] + (b[1] - a[1]) * k / n; this.beam([u, v, w], [u, v + high, w], post, post, false); }
      c.paint(fill, css(cut), KIND.surface, 0, 1);
      for (const [p, q, m, f] of [[a, b, 1, [run, run + l]], [b, a, -1, [run + l, run]]]) { const nu = -d[1] * m, nw = d[0] * m; c.quad(c.put(p[0], v, p[1], nu, 0, nw, f[0], 0, .9), c.put(q[0], v, q[1], nu, 0, nw, f[1], 0, .9), c.put(q[0], v + high, q[1], nu, 0, nw, f[1], high, .9), c.put(p[0], v + high, p[1], nu, 0, nw, f[0], high, .9)); }
      run += l;
    }
    return this;
  }
  /** Colour laid on a floor: lines of a pitch, marks on a quay. */
  mark(points, v, colour = '#f2f2ee') {
    if (!this.near) return this.paint(tinted(LOOK.smooth, colour), .72).floor(points, v + .02);
    const {cut} = this.out; cut.paint(CUT.paint, css(colour)); cut.floor(turnRight(points.map(([u, w]) => this.place(u, w))), this.frame.y + v); return this;
  }
  /** A net between four corners, each [u, v, w], from the lower left round; seen from both sides. */
  net(a, b, c, d, colour = '#e8eaea', fine = 1) {
    const {cut} = this.out, wide = Math.hypot(...b.map((v, i) => v - a[i])) * fine, high = Math.hypot(...d.map((v, i) => v - a[i])) * fine, n = unit(cross(b.map((v, i) => v - a[i]), d.map((v, i) => v - a[i])));
    cut.paint(CUT.bars, css(colour), KIND.surface, 0, 1);
    for (const m of [1, -1]) for (const turned of [false, true]) { const uv = [[0, 0], [wide, 0], [wide, high], [0, high]].map(([x, y]) => (turned ? [y * .01 + .3, x] : [x * .01 + .3, y])), ids = [a, b, c, d].map((p, i) => cut.put(...p, ...n.map(v => v * m), ...uv[i], .9)); if (m > 0) cut.quad(...ids); else cut.quad(ids[1], ids[0], ids[3], ids[2]); }
    return this;
  }
  /** Level ground made on a slope: outline(t) gives its edge moved outwards by t metres; grass falls away from it, half as steep as it is wide, until it vanishes in the ground. */
  bank(outline, v, drop, {slope = 2} = {}) {
    const n = this.near ? 5 : 2, rise = .11, rings = Array.from({length: n + 1}, (_, k) => outline(drop * slope * k / n)), {s} = this; this.lawn();
    for (let k = 0; k < n; k++) rings[k].forEach((_, i) => {
      const j = (i + 1) % rings[k].length, y0 = v - drop * k / n, y1 = v - drop * (k + 1) / n, p = [rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]], e = [p[1][0] - p[0][0], p[1][1] - p[0][1]], l = Math.hypot(...e) || Math.hypot(p[2][0] - p[3][0], p[2][1] - p[3][1]) || 1, f = Math.hypot(...e) ? e : [p[2][0] - p[3][0], p[2][1] - p[3][1]], way = Math.sign(turning(rings[k])) || 1, up = 1 / Math.hypot(1, 1 / slope), nu = -f[1] / l * way * up / slope, nw = f[0] / l * way * up / slope;
      const ids = p.map(([a, b], c) => { const [x, z] = this.place(a, b); return s.put(a, c < 2 ? y0 : y1, b, nu, up, nw, x, z); }); if (way > 0) s.quad(ids[3], ids[2], ids[1], ids[0]); else s.quad(ids[0], ids[1], ids[2], ids[3]);
    });
    for (let y = rise / 2; y < drop; y += rise) this.stand(outline((y + rise / 2) * slope), v - drop - 1, v - y);
    return this;
  }
  /** Soft darkness on the ground along the foot of an outline [[u, w], ...]. */
  foot(points, v = 0, wide = .8) {
    if (!this.near) return this;
    const {cut: c} = this.out, p = turnRight(points), n = p.length; c.paint(CUT.shade, [0, 0, 0]);
    const outer = p.map((q, i) => { const a = p[(i + n - 1) % n], b = p[(i + 1) % n], d = unit([q[0] - a[0], q[1] - a[1]]), e = unit([b[0] - q[0], b[1] - q[1]]), k = Math.max(.35, 1 + d[0] * e[0] + d[1] * e[1]); return [q[0] + (d[1] + e[1]) / k * wide, q[1] - (d[0] + e[0]) / k * wide]; });
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; c.quad(c.put(p[j][0], v + .012, p[j][1], 0, 1, 0, 0, 1, 1), c.put(p[i][0], v + .012, p[i][1], 0, 1, 0, 0, 1, 1), c.put(outer[i][0], v + .012, outer[i][1], 0, 1, 0, 0, 0, 1), c.put(outer[j][0], v + .012, outer[j][1], 0, 1, 0, 0, 0, 1)); }
    return this;
  }
  /** A bench without a back, seats along it; it looks along w. */
  bench(u, w, long = 2, turn = 0, {high = .46, deep = .46, leg = LOOK.concrete, top = LOOK.wood, v = 0} = {}) {
    return this.within(u, v, w, turn, () => {
      const h = long / 2; this.bump(-h, h, 0, high, -deep / 2, deep / 2);
      this.paint(leg); for (const k of [-h + .25, h - .25]) this.box(k - .09, k + .09, 0, high - .07, -deep / 2 + .05, deep / 2 - .05, FRONT | BACK | LEFT | RIGHT);
      this.paint(top); const n = this.near ? 4 : 1; for (let i = 0; i < n; i++) { const a = -deep / 2 + i * deep / n; this.box(-h, h, high - .07, high, a, a + deep / n - (n > 1 ? .015 : 0), ALL); }
      const count = Math.max(1, Math.floor(long / .75)); for (let i = 0; i < count; i++) this.seat((i + .5) / count * long - h, high, .03, 0);
    });
  }
}

const turning = p => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return -a; };
/** A rectangle with round corners, moved outwards by t. */
export const rounded = (hu, hw, r, cu = 0, cw = 0, n = 5) => (t = 0) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].flatMap(([a, b], k) => Array.from({length: n + 1}, (_, i) => { const x = (k + i / n) * TAU / 4; return [cu + a * (hu - r) + Math.sin(x) * (r + t), cw + b * (hw - r) + Math.cos(x) * (r + t)]; }));
/** Outlines in the direction that floors and sides expect. */
export function turnRight(p) { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a < 0 ? [...p].reverse() : p; }
export const ngon = (n, r, turn = 0, u = 0, w = 0) => Array.from({length: n}, (_, i) => { const a = (i + turn) / n * TAU; return [u + Math.sin(a) * r, w + Math.cos(a) * r]; });
export const star = (n, r, inner, u = 0, v = 0) => Array.from({length: n * 2}, (_, i) => { const a = i / n * Math.PI, k = i % 2 ? inner : r; return [u + Math.sin(-a) * k, v + Math.cos(a) * k]; });
export {FRONT, BACK, LEFT, RIGHT, TOP, BOTTOM, ON, SHELF, ALL};

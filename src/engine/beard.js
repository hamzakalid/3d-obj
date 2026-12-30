// Beards and moustaches of single hairs. They are grown on the very skin of whoever wears them, as a mesh like the others in
// public/data/hair (docs/DATA.md), so they follow the face and go into files. No three.js here.
import {densityOf, partsAt} from '../lib/beard-map.js';
import {normalsOf} from './body.js';

const PER = .46; // hairs on a square millimetre of a dense beard: a little fewer than in life, and thicker
const THICK = .00017, FINE = .00011; // metres: how wide a hair is, near the skin; the thinnest
const CELL = .005; // metres, of the grid in which the skin next to a hair is looked up
const MOST = 26000;

/** Random numbers that are the same every time. */
function dice(seed) {
  let a = seed * 2654435761 >>> 0 || 1;
  return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/** The triangles of the head in the sheet where facial hair can grow: once for all people. */
function groundOf(model) {
  return model.beardGround ??= (() => {
    const {uv, vmap, index} = model.a, {start, count} = model.meta.groups[0], tris = [];
    for (let i = start; i < start + count; i += 3) {
      const t = [index[i], index[i + 1], index[i + 2]], at = t.map(d => [uv[d * 2] / 32767.5, uv[d * 2 + 1] / 32767.5]);
      if (at.some(([u, v]) => u > 1 || v > 1)) continue;
      const u = (at[0][0] + at[1][0] + at[2][0]) / 3, v = (at[0][1] + at[1][1] + at[2][1]) / 3;
      if (u < .16 || u > .84 || v < .24 || v > .84) continue;
      tris.push({v: t.map(d => vmap[d]), at});
    }
    const near = new Set(); // the skin that hair may lie on or hang over
    const T = model.a.position;
    for (const v of model.triangles.subarray(start, start + count)) if (T[v * 3 + 1] > 1.3 && T[v * 3 + 1] < 1.64 && T[v * 3 + 2] > -.06 && Math.abs(T[v * 3]) < .16) near.add(v);
    return {tris, near: [...near]};
  })();
}

/** How far a point is from the skin, and which way out: looks at the nearest corners of its mesh. */
class Ground {
  constructor(near, V, N) {
    Object.assign(this, {V, N, cells: new Map(), n: [0, 0, 0]});
    for (const v of near) {
      const key = this.key(V[v * 3], V[v * 3 + 1], V[v * 3 + 2]), list = this.cells.get(key);
      if (list) list.push(v); else this.cells.set(key, [v]);
    }
  }

  key(x, y, z) { return ((Math.floor(x / CELL) + 512) * 1024 + Math.floor(y / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512; }

  /** Metres above the skin, or null when there is none close by. `n` is then the way out. */
  height(x, y, z) {
    const {V, N, n} = this;
    let sum = 0, high = 0;
    n[0] = n[1] = n[2] = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const list = this.cells.get(this.key(x + a * CELL, y + b * CELL, z + c * CELL));
      if (list) for (const v of list) {
        const dx = x - V[v * 3], dy = y - V[v * 3 + 1], dz = z - V[v * 3 + 2], w = 1 / (dx * dx + dy * dy + dz * dz + 4e-7) ** 2;
        sum += w;
        high += w * (dx * N[v * 3] + dy * N[v * 3 + 1] + dz * N[v * 3 + 2]);
        for (let k = 0; k < 3; k++) n[k] += w * N[v * 3 + k];
      }
    }
    if (!sum) return null;
    const l = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) n[k] /= l;
    return high / sum;
  }
}

const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Soft hills and valleys, -1 .. 1, `size` metres wide. */
const waves = (x, y, z, size, by) => (Math.sin(x / size * 6.3 + by) * Math.cos(y / size * 5.1 - by * 1.7) + Math.sin(z / size * 5.7 + y / size * 2.9 + by * 2.3)) / 2;

/** Which way hair lies at a place of the sheet: out to the sides on the lip, down everywhere else. x: metres from the middle of the face. */
function wayAt(x, parts, all) {
  const lip = parts[0] / all, neck = parts[4] / all, side = Math.max(-1, Math.min(1, x / .012));
  return [side * (1.15 * lip + .06) - x * 3.2 * (1 - lip), -(.62 * lip + 1 * (1 - lip)), .1 * (1 - lip) + .25 * neck];
}

/**
 * Grows a beard on a body: {meta, arrays} like a pack of public/data/hair. beard: as in the spec, own: {map, ...} from a photo or null
 * (lib/beard-map.js); V: all vertices of the body. shades(t, grey): the colour (linear) of a hair, t from its darkest to its palest, 0 .. 1.
 */
export function growBeard(model, V, beard, own, shades, {seed = 1, share = 1} = {}) {
  const {tris, near} = groundOf(model), {a} = model, T = a.position, N = normalsOf(V, model.triangles), ground = new Ground(near, V, N), roll = dice(seed + 77), density = densityOf(beard, own), parts = [0, 0, 0, 0, 0];
  const {length = 6, lip_length: lipLength = 6, curl = .25, grey = 0} = beard, roots = [];
  // 1. Where hairs stand.
  for (const {v: [a0, b0, c0], at} of tris) {
    const [a, b, c] = [a0 * 3, b0 * 3, c0 * 3], u = [V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]], w = [V[c] - V[a], V[c + 1] - V[a + 1], V[c + 2] - V[a + 2]];
    const area = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2 * 1e6;
    for (let n = area * PER * share + roll(); n >= 1; n--) {
      let q = roll(), r = roll();
      if (q + r > 1) { q = 1 - q; r = 1 - r; }
      const p = 1 - q - r, x = p * at[0][0] + q * at[1][0] + r * at[2][0], y = p * at[0][1] + q * at[1][1] + r * at[2][1], d = density(x, y);
      if (d < .02 || roll() > d) continue;
      roots.push({v: [a0, b0, c0], w: [p, q, r], u: x, y, d});
    }
  }
  if (roots.length > MOST) roots.length = MOST;
  // 2. How each one lies. Every 13th is a leader that those around it lean towards.
  const shapeOf = root => {
    const {v, w, u, y} = root, at = [0, 0, 0], n = [0, 0, 0], rest = [0, 0, 0];
    for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) { at[k] += w[i] * V[v[i] * 3 + k]; n[k] += w[i] * N[v[i] * 3 + k]; rest[k] += w[i] * T[v[i] * 3 + k]; }
    unit(n);
    partsAt(u, y, parts);
    const all = parts[0] + parts[1] + parts[2] + parts[3] + parts[4] + .001, lip = parts[0] / all, way = wayAt(rest[0], parts, all);
    // The beard is shorter towards its edges: up the cheeks, in front of the ears and down the neck.
    const long = lip * lipLength + (1 - lip) * length * (.32 + .68 * (parts[1] + parts[2] * smooth(.42, .56, y)) / all) * (1 - (.35 + .3 * smooth(25, 60, length)) * smooth(.06, .26, Math.abs(u - .5)));
    const L = Math.max(.0004, long * .001 * (.72 + .42 * roll()) * (.55 + .45 * smooth(.05, .5, root.d)));
    const segments = L < .0025 ? 1 : L < .006 ? 2 : L < .014 ? 3 : L < .03 ? 5 : 7;
    // Along the skin first, lifted off it by as much as short hair stands up.
    const turn = .38 * waves(rest[0], rest[1], rest[2], .03, 1.3) + .5 * (roll() - .5), side = [n[1] * way[2] - n[2] * way[1], n[2] * way[0] - n[0] * way[2], n[0] * way[1] - n[1] * way[0]];
    for (let k = 0; k < 3; k++) way[k] += side[k] * turn;
    const out = way[0] * n[0] + way[1] * n[1] + way[2] * n[2];
    for (let k = 0; k < 3; k++) way[k] -= n[k] * out;
    unit(way);
    const lift = (L < .004 ? .8 : .62 - .2 * lip) + .35 * (roll() - .5), d = unit([0, 1, 2].map(k => way[k] + n[k] * lift)), points = [at.slice()], step = L / segments, hang = .85 * Math.min(1, L / .03);
    const phase = roll() * 6.3, wide = curl * Math.min(.0016, L * .09), turns = 2.2 + 2.6 * curl;
    const p = at.slice(), across = unit([d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]]);
    for (let s = 1; s <= segments; s++) {
      const t = s / segments;
      d[1] -= hang / segments * 1.3; // it gives way to its weight
      d[0] -= Math.max(-.6, Math.min(.6, p[0] * 14)) * hang / segments * smooth(.02, .05, L); // and a long beard comes together below the chin
      unit(d);
      for (let k = 0; k < 3; k++) p[k] += d[k] * step;
      const high = ground.height(...p), least = .00025 + Math.min(.006, t * L * (.16 + .3 * root.d * roll()));
      if (high !== null && high < least) for (let k = 0; k < 3; k++) { p[k] += ground.n[k] * (least - high); d[k] += ground.n[k] * .12; }
      const c = Math.sin(phase + t * turns * 3) * wide * t, e = Math.cos(phase + t * turns * 3) * wide * t;
      points.push([0, 1, 2].map(k => p[k] + across[k] * c + n[k] * e));
    }
    return Object.assign(root, {points, n, L, segments, lip});
  };
  const leaders = new Map(), size = .0042, cell = ([x, y, z]) => `${Math.floor(x / size)},${Math.floor(y / size)},${Math.floor(z / size)}`;
  roots.forEach((root, i) => { shapeOf(root); if (i % 13 === 0 && root.L > .005) { const key = cell(root.points[0]); leaders.set(key, [...leaders.get(key) ?? [], root]); } });
  for (const root of roots) {
    if (root.L < .006) continue;
    const [x, y, z] = root.points[0];
    let best = null, least = size * size;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const other of leaders.get(cell([x + a * size, y + b * size, z + c * size])) ?? []) {
      const [p, q, r] = other.points[0], d = (p - x) ** 2 + (q - y) ** 2 + (r - z) ** 2;
      if (d < least) { least = d; best = other; }
    }
    if (!best || best === root) continue;
    const much = .62 * (.6 + .4 * roll());
    for (let s = 1; s <= root.segments; s++) {
      const t = s / root.segments, at = t * best.segments, i = Math.min(best.segments - 1, at | 0), f = at - i, pull = much * t ** 1.3;
      for (let k = 0; k < 3; k++) root.points[s][k] += (best.points[i][k] * (1 - f) + best.points[i + 1][k] * f - root.points[s][k]) * pull;
    }
  }
  // 3. Ribbons that taper to a point and are lit like round hairs in a soft mass.
  const corners = roots.reduce((s, r) => s + r.segments * 2 + 1, 0), faces = roots.reduce((s, r) => s + r.segments * 2 - 1, 0);
  const position = new Float32Array(corners * 3), normal = new Float32Array(corners * 3), color = new Float32Array(corners * 3), uv = new Float32Array(corners * 2), index = new Uint32Array(faces * 3);
  const bindIndex = new Uint16Array(corners * 3), bindWeight = new Uint16Array(corners * 3), skinIndex = new Uint8Array(corners * 4), skinWeight = new Uint16Array(corners * 4), c = [0, 0, 0];
  let o = 0, f = 0;
  for (const {points, n, segments, v, w, L, d, y, lip} of roots) {
    const first = o, pale = roll(), white = roll() < grey * (1.15 - .5 * lip) * (y > .54 ? 1.15 : .8), wide = (FINE + (THICK - FINE) * roll()) * (L < .003 ? .9 : 1), twist = (roll() - .5) * 1.4;
    const most = w[0] >= w[1] && w[0] >= w[2] ? v[0] : w[1] >= w[2] ? v[1] : v[2], bi = [Math.round(w[0] * 65535), Math.round(w[1] * 65535)];
    const back = [0, 1, 2].map(k => { let s = 0; for (let i = 0; i < 3; i++) s += w[i] * (V[v[i] * 3 + k] - T[v[i] * 3 + k]); return s; }); // from this body to the average one
    for (let s = 0; s <= segments; s++) {
      const p = points[s], q = points[Math.min(segments, s + 1)], r = points[Math.max(0, s - 1)], t = s / segments, along = unit([q[0] - r[0], q[1] - r[1], q[2] - r[2]]);
      let sx = along[1] * n[2] - along[2] * n[1], sy = along[2] * n[0] - along[0] * n[2], sz = along[0] * n[1] - along[1] * n[0], l = Math.hypot(sx, sy, sz);
      if (l < .15) { sx = along[1]; sy = -along[0]; sz = 0; l = Math.hypot(sx, sy) || 1; }
      sx /= l; sy /= l; sz /= l;
      const fx = sy * along[2] - sz * along[1], fy = sz * along[0] - sx * along[2], fz = sx * along[1] - sy * along[0], ct = Math.cos(twist), st = Math.sin(twist); // turned a little about its length
      const ax = sx * ct + fx * st, ay = sy * ct + fy * st, az = sz * ct + fz * st, half = wide / 2 * (1 - .55 * t);
      shades(Math.min(1, Math.max(0, .42 + .6 * (pale - .5) + .42 * t)), white, c);
      const deep = L < .003 ? .95 : .5 + .5 * Math.min(1, t * 1.25 + .25 * (1 - d)); // less light reaches the skin
      for (const side of s === segments ? [0] : [-1, 1]) {
        position.set([p[0] + ax * half * side - back[0], p[1] + ay * half * side - back[1], p[2] + az * half * side - back[2]], o * 3);
        const out = unit([n[0] * .75 + p[0] * 2.2 + ax * side * .55 + along[0] * .12, n[1] * .75 + ay * side * .55 + along[1] * .12 + .1, n[2] * .75 + az * side * .55 + .3]);
        normal.set(out, o * 3);
        color.set([c[0] * deep, c[1] * deep, c[2] * deep], o * 3);
        uv.set([side / 2 + .5, t], o * 2);
        bindIndex.set(v, o * 3);
        bindWeight.set([bi[0], bi[1], 65535 - bi[0] - bi[1]], o * 3);
        for (let k = 0; k < 4; k++) { skinIndex[o * 4 + k] = a.skinIndex[most * 4 + k]; skinWeight[o * 4 + k] = a.skinWeight[most * 4 + k]; }
        o++;
      }
      if (s < segments) {
        const e = first + s * 2;
        index.set([e, e + 1, e + 2], f);
        f += 3;
        if (s < segments - 1) { index.set([e + 1, e + 3, e + 2], f); f += 3; }
      }
    }
  }
  bindIndex.shape = bindWeight.shape = [corners, 3];
  return {meta: {id: 'beard', kind: 'beard', grown: true, followFace: true, groups: [{start: 0, count: index.length}], images: [], hairs: roots.length, long: Math.max(length, lipLength)},
    arrays: {position, normal, color, uv, index, bindIndex, bindWeight, skinIndex, skinWeight}};
}

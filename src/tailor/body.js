// The average body as a tailor sees it: its skin, its limbs, how far cloth stands off its hollows and how wide a taut
// loop around it is. Clothes are made on this body and tied to it; the engine fits them to anybody. No three.js here.
import {normalsOf} from '../engine/body.js';

export const SIDES = [['left', 1], ['right', -1]];
const LIMBS = {arm: /_arm|elbow|hand/, leg: /leg|knee|foot|toe/};
const REACH = .045, SPREAD = .025, NEAR = 48; // metres within which cloth spans a hollow, and how many skin points it rests on

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Points in cells, for asking what is near. `ids`: which of the points P (x, y, z in a row) to keep. */
export class Cells {
  constructor(P, ids, cell) {
    Object.assign(this, {P, cell, map: new Map()});
    for (const i of ids) {
      const key = this.key(Math.floor(P[i * 3] / cell), Math.floor(P[i * 3 + 1] / cell), Math.floor(P[i * 3 + 2] / cell));
      const list = this.map.get(key);
      if (list) list.push(i); else this.map.set(key, [i]);
    }
  }

  key(x, y, z) { return (x + 512) * 1048576 + (y + 512) * 1024 + z + 512; }

  /** Calls visit(i, squared distance) for every point within r of (x, y, z). */
  near(x, y, z, r, visit) {
    const {P, cell, map} = this, r2 = r * r;
    const [x0, y0, z0, x1, y1, z1] = [x - r, y - r, z - r, x + r, y + r, z + r].map(v => Math.floor(v / cell));
    for (let a = x0; a <= x1; a++) for (let b = y0; b <= y1; b++) for (let c = z0; c <= z1; c++) {
      const list = map.get(this.key(a, b, c));
      if (!list) continue;
      for (const i of list) {
        const dx = P[i * 3] - x, dy = P[i * 3 + 1] - y, dz = P[i * 3 + 2] - z, d = dx * dx + dy * dy + dz * dz;
        if (d <= r2) visit(i, d);
      }
    }
  }

  /** The k nearest within r as [[i, distance], ...], the nearest first. */
  nearest(x, y, z, r, k) {
    const found = [];
    this.near(x, y, z, r, (i, d) => found.push([i, d]));
    found.sort((a, b) => a[1] - b[1]);
    if (found.length > k) found.length = k;
    for (const f of found) f[1] = Math.sqrt(f[1]);
    return found;
  }
}

/** The convex outline of points [x, z, x, z, ...], counter-clockwise, as [[x, z], ...]. */
export function hull(points) {
  const p = [];
  for (let i = 0; i < points.length; i += 2) p.push([points[i], points[i + 1]]);
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = list => {
    const out = [];
    for (const q of list) {
      while (out.length > 1 && cross(out.at(-2), out.at(-1), q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half(p.reverse())];
}

export class Body {
  /** model: the BodyModel of engine/body.js. */
  constructor(model) {
    const {a, meta} = model, n = this.count = model.count, skin = meta.groups.find(g => g.name === 'skin');
    this.V = a.position;
    this.F = model.triangles.subarray(skin.start, skin.start + skin.count);
    this.N = normalsOf(this.V, this.F);
    this.bones = meta.bones;
    this.weights = {index: a.skinIndex, weight: a.skinWeight};
    this.joints = a.joint;
    const ext = this.ext = new Uint8Array(n);
    for (const v of this.F) ext[v] = 1;

    // who moves what: helper bones count for the joint they help
    const owner = meta.bones.map((_, i) => { while (i >= meta.joints) i = meta.parents[i]; return i; }), {skinIndex, skinWeight} = a;
    const of = (side, limb) => meta.bones.map(name => name.startsWith(side) && LIMBS[limb].test(name));
    const sets = Object.fromEntries(SIDES.flatMap(([side]) => ['arm', 'leg'].map(limb => [`${side} ${limb}`, of(side, limb)])));
    const share = Object.fromEntries(Object.keys(sets).map(k => [k, new Float32Array(n)])), most = new Uint8Array(n), sum = new Float32Array(meta.bones.length);
    for (let v = 0; v < n; v++) {
      let best = 0;
      for (let k = v * 4; k < v * 4 + 4; k++) {
        const w = skinWeight[k] / 65535, bone = skinIndex[k], o = owner[bone];
        for (const key in sets) if (sets[key][bone]) share[key][v] += w;
        if ((sum[o] += w) > sum[best]) best = o;
      }
      most[v] = best;
      for (let k = v * 4; k < v * 4 + 4; k++) sum[owner[skinIndex[k]]] = 0;
    }
    const head = meta.bones.indexOf('head');
    this.armShare = Float32Array.from(share['left arm'], (w, v) => w + share['right arm'][v]);
    this.arm = Object.fromEntries(SIDES.map(([side]) => [side, Uint8Array.from(ext, (e, v) => e && share[`${side} arm`][v] > .5)]));
    this.leg = Object.fromEntries(SIDES.map(([side]) => [side, Uint8Array.from(ext, (e, v) => e && sets[`${side} leg`][most[v]])]));
    this.arms = Uint8Array.from(ext, (_, v) => this.arm.left[v] | this.arm.right[v]);
    this.legs = Uint8Array.from(ext, (_, v) => this.leg.left[v] | this.leg.right[v]);
    this.head = Uint8Array.from(ext, (e, v) => e && most[v] === head);
    this.crotch = -Infinity;
    for (let v = 0; v < n; v++) if (this.leg.left[v] && Math.abs(this.V[v * 3]) < .03) this.crotch = Math.max(this.crotch, this.V[v * 3 + 1]);

    // neighbours along the skin
    const pairs = new Set(), {F} = this;
    for (let i = 0; i < F.length; i += 3) for (let k = 0; k < 3; k++) {
      const p = F[i + k], q = F[i + (k + 1) % 3];
      if (p !== q) pairs.add(p < q ? p * n + q : q * n + p);
    }
    const count = new Uint32Array(n + 1);
    for (const key of pairs) { count[key % n + 1]++; count[Math.floor(key / n) + 1]++; }
    for (let v = 0; v < n; v++) count[v + 1] += count[v];
    const fill = count.slice(0, n), next = new Uint32Array(pairs.size * 2);
    for (const key of pairs) { const p = Math.floor(key / n), q = key % n; next[fill[p]++] = q; next[fill[q]++] = p; }
    this.ring = {start: count, next};
    this.cells = new Cells(this.V, [...ext.keys()].filter(v => ext[v]), .03);
  }

  joint(name) {
    const i = this.bones.indexOf(name);
    return [this.joints[i * 3], this.joints[i * 3 + 1], this.joints[i * 3 + 2]];
  }

  /** Metres from joint a in the direction of joint b, for every point of the skin. */
  along(side, a, b) {
    const A = this.joint(`${side}_${a}`), B = this.joint(`${side}_${b}`), d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], l = Math.hypot(...d), {V} = this;
    return Float32Array.from({length: this.count}, (_, v) => ((V[v * 3] - A[0]) * d[0] + (V[v * 3 + 1] - A[1]) * d[1] + (V[v * 3 + 2] - A[2]) * d[2]) / l);
  }

  /** Metres down the arm from the shoulder joint, along both of its bones. */
  sleeve(side) {
    return (this.sleeves ??= {})[side] ??= (() => {
      const upper = this.along(side, 'arm', 'elbow'), lower = this.along(side, 'elbow', 'hand'), A = this.joint(`${side}_arm`), E = this.joint(`${side}_elbow`);
      const bend = Math.hypot(E[0] - A[0], E[1] - A[1], E[2] - A[2]);
      return upper.map((u, v) => (lower[v] > 0 ? bend + lower[v] : Math.min(u, bend)));
    })();
  }

  /** For the points of the skin in `mask`, the points within reach that cloth spanning a hollow rests on, and how much on each. */
  spans(mask) {
    const {V, count, cells} = this, rests = this.rests ??= {at: new Int32Array(count * NEAR).fill(-1), w: new Float32Array(count * NEAR), known: new Uint8Array(count)}, {at, w, known} = rests;
    for (let v = 0; v < count; v++) {
      if (!mask[v] || known[v]) continue;
      known[v] = 1;
      const found = cells.nearest(V[v * 3], V[v * 3 + 1], V[v * 3 + 2], REACH, NEAR);
      let sum = 0;
      found.forEach(([, d]) => { sum += Math.exp(-((d / SPREAD) ** 2)); });
      found.forEach(([i, d], k) => { at[v * NEAR + k] = i; w[v * NEAR + k] = Math.exp(-((d / SPREAD) ** 2)) / sum; });
    }
    return rests;
  }

  /**
   * How far cloth stands off the skin where it spans hollows: navel, spine, between the breasts. inside: a byte for each
   * point of the skin that the cloth lies on; rounds: how taut it is drawn.
   */
  bridged(inside, rounds) {
    const {V, N, count} = this, {at, w} = this.spans(inside), S = new Float32Array(V), T = new Float32Array(V.length), lift = new Float32Array(count);
    const blur = (from, to, size) => {
      for (let v = 0; v < count; v++) {
        if (!inside[v]) continue;
        for (let c = 0; c < size; c++) {
          let sum = 0;
          for (let k = v * NEAR; k < v * NEAR + NEAR && at[k] >= 0; k++) sum += w[k] * from[at[k] * size + c];
          to[v * size + c] = sum;
        }
      }
    };
    for (let r = 0; r < rounds; r++) {
      blur(S, T, 3);
      for (let v = 0; v < count; v++) if (inside[v]) for (let c = v * 3; c < v * 3 + 3; c++) S[c] += (T[c] - S[c]) * .7;
    }
    for (let v = 0; v < count; v++) if (inside[v]) lift[v] = Math.max(0, (S[v * 3] - V[v * 3]) * N[v * 3] + (S[v * 3 + 1] - V[v * 3 + 1]) * N[v * 3 + 1] + (S[v * 3 + 2] - V[v * 3 + 2]) * N[v * 3 + 2]);
    const other = new Float32Array(count);
    blur(lift, other, 1);
    blur(other, lift, 1);
    return lift;
  }

  /** The triangles all of whose corners are in `mask`, with the heights they span: for outlines. */
  slab(mask) {
    const {F, V} = this, tri = [];
    for (let i = 0; i < F.length; i += 3) if (mask[F[i]] && mask[F[i + 1]] && mask[F[i + 2]]) tri.push(i);
    const low = Float32Array.from(tri, i => Math.min(V[F[i] * 3 + 1], V[F[i + 1] * 3 + 1], V[F[i + 2] * 3 + 1]));
    const high = Float32Array.from(tri, i => Math.max(V[F[i] * 3 + 1], V[F[i + 1] * 3 + 1], V[F[i + 2] * 3 + 1]));
    return {tri, low, high};
  }

  /**
   * Radius of a taut loop around the body at the heights y and angles `turn` (0 in front, a quarter turn at its left):
   * heights x angles in one row. mask: the skin it goes around; centre(y) gives [x, z].
   */
  outline(y, turn, mask, centre) {
    const {F, V} = this, slab = typeof mask.tri === 'object' ? mask : this.slab(mask), out = new Float32Array(y.length * turn.length);
    const sin = turn.map(Math.sin), cos = turn.map(Math.cos);
    y.forEach((h, row) => {
      const points = [];
      slab.tri.forEach((i, t) => {
        if (slab.low[t] > h || slab.high[t] < h) return;
        for (let k = 0; k < 3; k++) {
          const p = F[i + k] * 3, q = F[i + (k + 1) % 3] * 3, a = V[p + 1] - h, b = V[q + 1] - h;
          if (a > 0 === b > 0) continue;
          const s = a / (a - b);
          points.push(V[p] + (V[q] - V[p]) * s, V[p + 2] + (V[q + 2] - V[p + 2]) * s);
        }
      });
      if (points.length < 16) {
        if (row) out.copyWithin(row * turn.length, (row - 1) * turn.length, row * turn.length);
        return;
      }
      const loop = hull(points), [cx, cz] = centre(h);
      for (let k = 0; k < turn.length; k++) {
        let r = Infinity;
        for (let e = 0; e < loop.length; e++) {
          const [ax, az] = loop[e], [bx, bz] = loop[(e + 1) % loop.length];
          const nx = bz - az, nz = ax - bx, ray = sin[k] * nx + cos[k] * nz; // the edge's outward side
          if (ray > 1e-9) r = Math.min(r, ((ax - cx) * nx + (az - cz) * nz) / ray);
        }
        out[row * turn.length + k] = Number.isFinite(r) ? Math.max(r, 0) : 0;
      }
    });
    return out;
  }
}

const made = new WeakMap();
/** One Body for each model. */
export function bodyOf(model) {
  if (!made.has(model)) made.set(model, new Body(model));
  return made.get(model);
}

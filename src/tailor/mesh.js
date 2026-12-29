// Scissors and needle: cloth is {P: points, F: triangles, values: {name: a number for each point}}. A piece is cut from the
// skin of the body, its edges are found, turned in, joined and smoothed. No three.js here.
import {normalsOf} from '../engine/body.js';

export const FAR = 9;
const DOUBLE = .0004; // metres between the two points of an edge that is turned in: each side keeps its own direction

/**
 * The skin where field (metres from the edge, for each point of the body) is above 0, moved out by `offset` metres (one
 * number, or one for each point). bridge: how taut it spans hollows, 0 for skin-tight; inside: it rests on the skin down
 * to this value of the field; values: {name: numbers over the body} to bring along. Also gives `from`: the two points of
 * the body each new point lies between, and where.
 */
export function cut(body, field, offset, {bridge = 8, inside = -.03, values = {}} = {}) {
  const {V, N, F, count} = body, lift = bridge ? body.bridged(Uint8Array.from(field, f => f > inside), bridge) : null;
  const out = (v, c) => V[v * 3 + c] + N[v * 3 + c] * ((offset.length ? offset[v] : offset) + (lift ? lift[v] : 0));
  const ids = new Map(), A = [], B = [], T = [], faces = [];
  const point = (i, j) => {
    const [a, b] = i < j ? [i, j] : [j, i], key = a * count + b;
    let id = ids.get(key);
    if (id === undefined) {
      ids.set(key, id = A.length);
      A.push(a);
      B.push(b);
      T.push(a === b ? 0 : field[a] / (field[a] - field[b]));
    }
    return id;
  };
  for (let t = 0; t < F.length; t += 3) {
    if (!(field[F[t]] > 0 || field[F[t + 1]] > 0 || field[F[t + 2]] > 0)) continue;
    const poly = [];
    for (let k = 0; k < 3; k++) {
      const i = F[t + k], j = F[t + (k + 1) % 3];
      if (field[i] >= 0) poly.push(point(i, i));
      if ((field[i] > 0 && field[j] < 0) || (field[i] < 0 && field[j] > 0)) poly.push(point(i, j));
    }
    for (let k = 1; k < poly.length - 1; k++) if (poly[0] !== poly[k] && poly[k] !== poly[k + 1] && poly[k + 1] !== poly[0]) faces.push(poly[0], poly[k], poly[k + 1]);
  }
  const n = A.length, P = new Float32Array(n * 3), carried = {};
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) P[i * 3 + c] = out(A[i], c) * (1 - T[i]) + out(B[i], c) * T[i];
  for (const [name, list] of Object.entries(values)) carried[name] = Float32Array.from(A, (a, i) => list[a] * (1 - T[i]) + list[B[i]] * T[i]);
  return used({P, F: Uint32Array.from(faces), values: carried, from: {a: Uint32Array.from(A), b: Uint32Array.from(B), t: Float32Array.from(T)}});
}

/** Without the points that no triangle uses. */
export function used(mesh) {
  const {P, F, values, from} = mesh, n = P.length / 3, to = new Int32Array(n).fill(-1);
  let m = 0;
  for (const v of F) if (to[v] < 0) to[v] = m++;
  if (m === n) return mesh;
  const pick = (list, size = 1) => { const out = new list.constructor(m * size); for (let v = 0; v < n; v++) if (to[v] >= 0) for (let c = 0; c < size; c++) out[to[v] * size + c] = list[v * size + c]; return out; };
  return {...mesh, P: pick(P, 3), F: F.map(v => to[v]), values: Object.fromEntries(Object.entries(values).map(([k, list]) => [k, pick(list)])),
    ...(from ? {from: {a: pick(from.a), b: pick(from.b), t: pick(from.t)}} : {})};
}

/** The open edges as [from, to, the third corner of their triangle], in the direction their triangle runs. */
export function rims({P, F}) {
  const n = P.length / 3, sides = new Map();
  for (let t = 0; t < F.length; t += 3) for (let k = 0; k < 3; k++) sides.set(F[t + k] * n + F[t + (k + 1) % 3], F[t + (k + 2) % 3]);
  const out = [];
  for (const [key, third] of sides) {
    const p = Math.floor(key / n), q = key % n;
    if (!sides.has(q * n + p)) out.push([p, q, third]);
  }
  return out;
}

/** Open edges joined into closed rings of points. */
export function loops(edges) {
  const next = new Map(edges.map(([p, q]) => [p, q])), out = [];
  while (next.size) {
    const [first] = next.keys(), ring = [];
    for (let p = first; next.has(p);) {
      ring.push(p);
      const q = next.get(p);
      next.delete(p);
      p = q;
    }
    out.push(ring);
  }
  return out;
}

/** Of several rings, the one around `centre` ([x, z]), turned so that it starts in front and runs on to the left side. */
export function ringOf(P, rings, centre = [0, .025]) {
  const off = ring => Math.hypot(ring.reduce((s, v) => s + P[v * 3], 0) / ring.length - centre[0], ring.reduce((s, v) => s + P[v * 3 + 2], 0) / ring.length - centre[1]);
  let best = [...rings].sort((a, b) => off(a) - off(b))[0];
  const turn = v => Math.atan2(P[v * 3] - centre[0], P[v * 3 + 2] - centre[1]);
  let sum = 0;
  best.forEach((v, k) => { const d = turn(best[(k + 1) % best.length]) - turn(v); sum += Math.atan2(Math.sin(d), Math.cos(d)); });
  if (sum < 0) best = [...best].reverse();
  const start = best.reduce((at, v, k) => (Math.abs(turn(v)) < Math.abs(turn(best[at])) ? k : at), 0);
  return [...best.slice(start), ...best.slice(0, start)];
}

/**
 * Turns open edges in, `depth` metres deep and `thick` below the cloth, so that it does not look like paper. edges: some
 * of rims(mesh). The new points take the values of the edge; `turned` says which they are.
 */
export function lip(mesh, edges, {depth = .014, thick = .003} = {}) {
  const {P, F, values} = mesh, n = P.length / 3, N = normalsOf(P, F), inward = new Map();
  for (const [p, q, third] of edges) {
    const along = [0, 1, 2].map(c => P[q * 3 + c] - P[p * 3 + c]), m = [0, 1, 2].map(c => N[p * 3 + c] + N[q * 3 + c]);
    const side = [m[1] * along[2] - m[2] * along[1], m[2] * along[0] - m[0] * along[2], m[0] * along[1] - m[1] * along[0]], l = Math.hypot(...side) || 1;
    const sign = Math.sign(side.reduce((s, v, c) => s + v * (P[third * 3 + c] - P[p * 3 + c]), 0)) || 1, long = Math.hypot(...along);
    for (const v of [p, q]) {
      const sum = inward.get(v) ?? inward.set(v, [0, 0, 0]).get(v);
      side.forEach((s, c) => { sum[c] += s * sign / l * long; });
    }
  }
  const edge = [...inward.keys()], first = new Map(edge.map((v, k) => [v, n + k])), m = edge.length;
  const Q = new Float32Array((n + 2 * m) * 3);
  Q.set(P);
  edge.forEach((v, k) => {
    const d = inward.get(v), normal = [0, 1, 2].map(c => N[v * 3 + c]), dot = d[0] * normal[0] + d[1] * normal[1] + d[2] * normal[2];
    const flat = d.map((x, c) => x - normal[c] * dot), l = Math.hypot(...flat) || 1;
    for (let c = 0; c < 3; c++) {
      Q[(n + k) * 3 + c] = P[v * 3 + c] - normal[c] * DOUBLE;
      Q[(n + m + k) * 3 + c] = P[v * 3 + c] - normal[c] * thick + flat[c] / l * depth;
    }
  });
  const more = [];
  for (const [p, q] of edges) {
    const a0 = first.get(p), a1 = first.get(q), b0 = a0 + m, b1 = a1 + m;
    more.push(q, p, a0, q, a0, a1, a1, a0, b0, a1, b0, b1);
  }
  const grown = list => { const out = new Float32Array(n + 2 * m); out.set(list); edge.forEach((v, k) => { out[n + k] = out[n + m + k] = list[v]; }); return out; };
  const turned = new Float32Array(n + 2 * m);
  turned.fill(1, n);
  const {from, ...rest} = mesh;
  return {...rest, P: Q, F: Uint32Array.from([...F, ...more]), values: {...Object.fromEntries(Object.entries(values).map(([k, list]) => [k, grown(list)])), turned: mesh.values.turned ? grown(mesh.values.turned).fill(1, n) : turned}};
}

/** Several pieces as one. A value that a piece does not have is `far` there. */
export function join(parts, far = FAR) {
  const n = parts.map(p => p.P.length / 3), total = n.reduce((a, b) => a + b, 0), names = new Set(parts.flatMap(p => Object.keys(p.values)));
  const P = new Float32Array(total * 3), F = new Uint32Array(parts.reduce((s, p) => s + p.F.length, 0)), values = Object.fromEntries([...names].map(k => [k, new Float32Array(total).fill(far)]));
  let at = 0, f = 0;
  parts.forEach((p, i) => {
    P.set(p.P, at * 3);
    for (const v of p.F) F[f++] = v + at;
    for (const [k, list] of Object.entries(p.values)) values[k].set(list, at);
    at += n[i];
  });
  return {P, F, values};
}

/** One point for each place: what lies within `cell` metres of each other becomes one, with the least of each of their values. Triangles that shrink to nothing go. */
export function weld(mesh, cell = 2e-5) {
  const {P, F, values} = mesh, n = P.length / 3, seen = new Map(), to = new Uint32Array(n), keep = [];
  for (let v = 0; v < n; v++) {
    const key = `${Math.round(P[v * 3] / cell)},${Math.round(P[v * 3 + 1] / cell)},${Math.round(P[v * 3 + 2] / cell)}`;
    if (!seen.has(key)) { seen.set(key, keep.length); keep.push(v); }
    to[v] = seen.get(key);
  }
  const faces = [];
  for (let t = 0; t < F.length; t += 3) {
    const [a, b, c] = [to[F[t]], to[F[t + 1]], to[F[t + 2]]];
    if (a !== b && b !== c && c !== a) faces.push(a, b, c);
  }
  const points = new Float32Array(keep.length * 3);
  keep.forEach((v, i) => points.set(P.subarray(v * 3, v * 3 + 3), i * 3));
  const least = list => { const out = new Float32Array(keep.length).fill(Infinity); for (let v = 0; v < n; v++) out[to[v]] = Math.min(out[to[v]], list[v]); return out; };
  return {P: points, F: Uint32Array.from(faces), values: Object.fromEntries(Object.entries(values).map(([k, list]) => [k, least(list)]))};
}

/** For each point the points it shares an edge with: {start, next}, those of point v are next[start[v]] to next[start[v + 1]]. */
export function neighbours({P, F}) {
  const n = P.length / 3, pairs = new Set();
  for (let t = 0; t < F.length; t += 3) for (let k = 0; k < 3; k++) {
    const p = F[t + k], q = F[t + (k + 1) % 3];
    if (p !== q) pairs.add(p < q ? p * n + q : q * n + p);
  }
  const start = new Uint32Array(n + 1);
  for (const key of pairs) { start[key % n + 1]++; start[Math.floor(key / n) + 1]++; }
  for (let v = 0; v < n; v++) start[v + 1] += start[v];
  const fill = start.slice(0, n), next = new Uint32Array(pairs.size * 2);
  for (const key of pairs) { const p = Math.floor(key / n), q = key % n; next[fill[p]++] = q; next[fill[q]++] = p; }
  return {start, next};
}

/** Evens out creases where share (0 to 1, for each point) says so; out and back, which keeps the size. */
export function smooth(mesh, share, rounds = 12) {
  const {start, next} = neighbours(mesh), P = new Float32Array(mesh.P), n = P.length / 3, mean = new Float32Array(P.length);
  for (let r = 0; r < rounds; r++) for (const step of [.6, -.61]) {
    for (let v = 0; v < n; v++) {
      if (!share[v]) continue;
      const count = start[v + 1] - start[v];
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let k = start[v]; k < start[v + 1]; k++) sum += P[next[k] * 3 + c];
        mean[v * 3 + c] = count ? sum / count : P[v * 3 + c];
      }
    }
    for (let v = 0; v < n; v++) if (share[v]) for (let c = v * 3; c < v * 3 + 3; c++) P[c] += share[v] * step * (mean[c] - P[c]);
  }
  return {...mesh, P};
}

/**
 * Cuts the triangles in which `field` (a number for each point) changes its sign, so that the line where it is 0 runs
 * along edges. Values are carried along; one that is FAR at either end of a cut edge stays FAR.
 */
export function split(mesh, field) {
  const {P, F, values} = mesh, n = P.length / 3, f = Float32Array.from(field, x => (Math.abs(x) < 1e-6 ? 0 : x)), cuts = [], known = new Map(), faces = [];
  const between = (a, b) => {
    const key = a < b ? a * n + b : b * n + a;
    if (!known.has(key)) { known.set(key, n + cuts.length); cuts.push([a, b, f[a] / (f[a] - f[b])]); }
    return known.get(key);
  };
  for (let t = 0; t < F.length; t += 3) {
    const v = [F[t], F[t + 1], F[t + 2]], s = v.map(i => Math.sign(f[i]));
    if (!(s.includes(1) && s.includes(-1))) { faces.push(...v); continue; }
    const zero = s.indexOf(0);
    if (zero >= 0) { // the line runs through a corner
      const a = v[zero], b = v[(zero + 1) % 3], c = v[(zero + 2) % 3], m = between(b, c);
      faces.push(a, b, m, a, m, c);
    } else {
      const k = s[0] === s[1] ? 2 : s[1] === s[2] ? 0 : 1, a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3], ab = between(a, b), ca = between(c, a);
      faces.push(a, ab, ca, ab, b, c, ab, c, ca);
    }
  }
  if (!cuts.length) return mesh;
  const m = n + cuts.length, Q = new Float32Array(m * 3), far = FAR / 2;
  Q.set(P);
  cuts.forEach(([a, b, t], k) => { for (let c = 0; c < 3; c++) Q[(n + k) * 3 + c] = P[a * 3 + c] + (P[b * 3 + c] - P[a * 3 + c]) * t; });
  const grown = list => {
    const out = new Float32Array(m);
    out.set(list);
    cuts.forEach(([a, b, t], k) => { out[n + k] = Math.abs(list[a]) >= far || Math.abs(list[b]) >= far ? (Math.abs(list[a]) > Math.abs(list[b]) ? list[a] : list[b]) : list[a] + (list[b] - list[a]) * t; });
    return out;
  };
  const {from, ...rest} = mesh;
  return {...rest, P: Q, F: Uint32Array.from(faces), values: Object.fromEntries(Object.entries(values).map(([k, list]) => [k, grown(list)]))};
}

// Lines and polygons on the ground. A point is [x, z] in metres: x east, z south. Polygons run so that their area is positive.

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const unit = ([x, z]) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
/** The direction to the inside of a polygon from a side that runs along `d`. */
export const inward = ([x, z]) => [-z, x];

export function area(poly) {
  let sum = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) sum += cross(poly[j], poly[i]);
  return sum / 2;
}

export function middle(poly) {
  let x = 0, z = 0, sum = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const c = cross(poly[j], poly[i]);
    x += (poly[j][0] + poly[i][0]) * c;
    z += (poly[j][1] + poly[i][1]) * c;
    sum += c;
  }
  return [x / (3 * sum), z / (3 * sum)];
}

export function box(points) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, z] of points) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z); }
  return b;
}

export function inside([x, z], poly) {
  let is = false;
  for (let i = 0, n = poly.length, b = poly[n - 1]; i < n; i++) { // asked so often that it must not leave garbage behind
    const a = poly[i], az = a[1], bz = b[1];
    if (az > z !== bz > z && x < (b[0] - a[0]) * (z - az) / (bz - az) + a[0]) is = !is;
    b = a;
  }
  return is;
}

/** The point of the segment a-b nearest to p: {at, t, far}. */
export function nearest(p, a, b) {
  const d = sub(b, a), l = d[0] * d[0] + d[1] * d[1];
  const t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l)) : 0, at = mix(a, b, t);
  return {at, t, far: far(p, at)};
}

/** The point of a line nearest to p: {at, along, far, dir}; `along` in metres from its start. */
export function onLine(p, line, closed = false) {
  let best = {far: Infinity}, run = 0;
  for (let i = 1; i < line.length + (closed ? 1 : 0); i++) {
    const a = line[i - 1], b = line[i % line.length], n = nearest(p, a, b), l = far(a, b);
    if (n.far < best.far) best = {...n, along: run + n.t * l, dir: unit(sub(b, a))};
    run += l;
  }
  return best;
}

export function lengthOf(line) {
  let sum = 0;
  for (let i = 1; i < line.length; i++) sum += far(line[i - 1], line[i]);
  return sum;
}

/** The place `along` metres from the start of a line: {at, dir}. */
export function along(line, metres) {
  for (let i = 1; i < line.length; i++) {
    const l = far(line[i - 1], line[i]);
    if (metres <= l || i === line.length - 1) return {at: mix(line[i - 1], line[i], l ? metres / l : 0), dir: unit(sub(line[i], line[i - 1]))};
    metres -= l;
  }
  return {at: line[0], dir: [1, 0]};
}

/** The part of a line between two distances from its start. */
export function part(line, from, to) {
  const out = [along(line, from).at];
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    run += far(line[i - 1], line[i]);
    if (run > from + .01 && run < to - .01) out.push(line[i]);
  }
  out.push(along(line, to).at);
  return out;
}

/** The same line with a point about every `step` metres. */
export function resample(line, step) {
  const all = lengthOf(line), n = Math.max(1, Math.round(all / step));
  return Array.from({length: n + 1}, (_, i) => along(line, all * i / n).at);
}

/** An open line moved sideways, to the side of inward(). */
export function shift(line, by) {
  return line.map((p, i) => {
    const a = i ? unit(sub(p, line[i - 1])) : null, b = i < line.length - 1 ? unit(sub(line[i + 1], p)) : null;
    const n = inward(unit(a && b ? [a[0] + b[0], a[1] + b[1]] : a ?? b)), stretch = a && b ? 1 / Math.max(.5, inward(a)[0] * n[0] + inward(a)[1] * n[1]) : 1;
    return [p[0] + n[0] * by * stretch, p[1] + n[1] * by * stretch];
  });
}

/** Where the segments a-b and c-d cross, or null: {at, t, u}. */
export function crossing(a, b, c, d) {
  const r = sub(b, a), s = sub(d, c), k = cross(r, s);
  if (Math.abs(k) < 1e-9) return null;
  const t = cross(sub(c, a), s) / k, u = cross(sub(c, a), r) / k;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? {at: mix(a, b, t), t, u} : null;
}

/** Joins lines, each running into the next, to one polygon; where two of them cross the ends beyond are cut off. */
export function joined(lines) {
  const LONG = 40, n = lines.length;
  const reach = lines.map(line => {
    const a = unit(sub(line[0], line[1])), b = unit(sub(line.at(-1), line.at(-2)));
    return [[line[0][0] + a[0] * LONG, line[0][1] + a[1] * LONG], ...line, [line.at(-1)[0] + b[0] * LONG, line.at(-1)[1] + b[1] * LONG]];
  });
  const meets = reach.map((one, i) => {
    const two = reach[(i + 1) % n], corner = mix(lines[i].at(-1), lines[(i + 1) % n][0], .5);
    let best = null;
    for (let a = 1; a < one.length; a++) for (let b = 1; b < two.length; b++) {
      const hit = crossing(one[a - 1], one[a], two[b - 1], two[b]);
      if (hit && (!best || far(hit.at, corner) < far(best.at, corner))) best = {at: hit.at, a: a - 1 + hit.t, b: b - 1 + hit.u};
    }
    return best ?? {at: corner, a: one.length - 2, b: 1};
  });
  const sides = reach.map((line, i) => {
    const from = meets[(i + n - 1) % n], to = meets[i], out = [from.at];
    for (let k = Math.ceil(from.b + 1e-6); k < to.a - 1e-6; k++) if (far(out.at(-1), line[k]) > .05) out.push(line[k]);
    if (far(out.at(-1), to.at) < .05 && out.length > 1) out.pop();
    out.push(to.at);
    return out;
  });
  return {sides, corners: meets.map(m => m.at)};
}

export const ring = sides => sides.flatMap(side => side.slice(0, -1));

/** A polygon given by its sides with every corner rounded; radius(i): of the corner between side i and the next. */
export function rounded(sides, radius) {
  const n = sides.length, out = [];
  sides.forEach((side, i) => {
    const last = (i + n - 1) % n, l = lengthOf(side), next = sides[(i + 1) % n], a = Math.min(cut(sides[last], side, radius(last)), l * .45), b = Math.min(cut(side, next, radius(i)), l * .45);
    const free = part(side, a, l - b), c = Math.min(cut(side, next, radius(i)), lengthOf(next) * .45), after = along(next, c).at, corner = side.at(-1);
    out.push(...free);
    for (let k = 1; k < 6; k++) { const t = k / 6; out.push(mix(mix(free.at(-1), corner, t), mix(corner, after, t), t)); }
  });
  return out;
}

function cut(one, two, radius) {
  const a = unit(sub(one.at(-1), one.at(-2))), b = unit(sub(two[1], two[0])), turn = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1])));
  return radius * Math.tan(Math.min(turn, 2.4) / 2);
}

/** A closed polygon moved to its inside by `by` metres (outside if negative); for gentle outlines. */
export function inset(poly, by) {
  const n = poly.length;
  return poly.map((p, i) => {
    const a = unit(sub(p, poly[(i + n - 1) % n])), b = unit(sub(poly[(i + 1) % n], p)), m = unit([inward(a)[0] + inward(b)[0], inward(a)[1] + inward(b)[1]]);
    const k = by / Math.max(.4, m[0] * inward(a)[0] + m[1] * inward(a)[1]);
    return [p[0] + m[0] * k, p[1] + m[1] * k];
  });
}

/** Points on a grid of cells, for asking what is near without looking at everything. */
export class Grid {
  constructor(cell) { this.cell = cell; this.cells = new Map(); }
  key(i, j) { return i * 65536 + j; }
  /** Files `item` under every cell that the box [x0, z0, x1, z1] touches. */
  add([x0, z0, x1, z1], item) {
    const {cell} = this;
    for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) for (let j = Math.floor(z0 / cell); j <= Math.floor(z1 / cell); j++) {
      const key = this.key(i + 512, j + 512), list = this.cells.get(key);
      if (list) list.push(item); else this.cells.set(key, [item]);
    }
  }
  at(x, z) { return this.cells.get(this.key(Math.floor(x / this.cell) + 512, Math.floor(z / this.cell) + 512)) ?? NONE; }
}
const NONE = [];

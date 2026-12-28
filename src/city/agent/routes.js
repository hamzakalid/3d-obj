// How the boss finds his way: on foot along the pavements of plan.walks, in a car along the lanes. Shortest ways, nothing else.
const between = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The nearest point of a line to p: {at, s: metres along it, far}. */
export function nearestOn(line, p) {
  let best = {far: Infinity}, s = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz, l = Math.sqrt(l2), t = l2 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0, at = [a[0] + dx * t, a[1] + dz * t], far = between(at, p);
    if (far < best.far) best = {at, s: s + l * t, far, dx: l ? dx / l : 0, dz: l ? dz / l : 1};
    s += l;
  }
  return best;
}
/** The part of a line between two lengths, backwards when s0 > s1. */
export function cut(line, s0, s1) {
  const [a, b] = s0 < s1 ? [s0, s1] : [s1, s0], out = []; let s = 0;
  for (let i = 1; i < line.length; i++) {
    const p = line[i - 1], q = line[i], l = between(p, q), on = t => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    if (s + l >= a && s <= b && l) { if (!out.length) out.push(on(Math.max(0, (a - s) / l))); if (s + l >= b) { out.push(on((b - s) / l)); break; } out.push([...q]); }
    s += l;
  }
  return s0 < s1 ? out : out.reverse();
}

/** The one with the least cost first. */
class Queue {
  constructor() { this.list = []; }
  put(cost, what) { const {list} = this; let i = list.push({cost, what}) - 1; while (i) { const up = i - 1 >> 1; if (list[up].cost <= list[i].cost) break; [list[up], list[i]] = [list[i], list[up]]; i = up; } }
  take() {
    const {list} = this, first = list[0], last = list.pop(); if (!list.length) return first?.what;
    list[0] = last;
    for (let i = 0; ;) { const l = i * 2 + 1, r = l + 1, s = r < list.length && list[r].cost < list[l].cost ? r : l; if (s >= list.length || list[s].cost >= list[i].cost) break; [list[s], list[i]] = [list[i], list[s]]; i = s; }
    return first.what;
  }
  get empty() { return !this.list.length; }
}

export class Ways {
  constructor(plan) { this.nodes = plan.walks.nodes; this.edges = plan.walks.edges; this.lanes = plan.lanes; }

  nearest(list, p, cost = () => 0) {
    let best = null, least = Infinity;
    for (const e of list) { const {line} = e; if (!line) continue; const on = nearestOn(line, p), c = on.far + cost(e, on); if (c < least) { least = c; best = {e, ...on}; } }
    return best;
  }

  /** On foot from one place to another ([x, z]): the points to walk through, the last one is the goal itself. */
  walk(from, to) {
    const {edges, nodes} = this, a = this.nearest(edges, from), b = this.nearest(edges, to), end = [...to]; if (!a || !b) return [end];
    if (between(from, to) < 9) return [end];
    if (a.e === b.e) return [...cut(a.e.line, a.s, b.s), end];
    const cost = new Map(), back = new Map(), queue = new Queue(), see = (node, c, via) => { if (c < (cost.get(node) ?? Infinity)) { cost.set(node, c); back.set(node, via); queue.put(c + between(nodes[node].at, b.at), node); } };
    see(a.e.a, a.s, null); see(a.e.b, a.e.length - a.s, null);
    let best = Infinity, last = null; const done = new Set();
    while (!queue.empty) {
      const node = queue.take(); if (done.has(node)) continue; done.add(node);
      const c = cost.get(node); if (c >= best) break;
      if (node === b.e.a && c + b.s < best) { best = c + b.s; last = node; } if (node === b.e.b && c + b.e.length - b.s < best) { best = c + b.e.length - b.s; last = node; }
      for (const i of nodes[node].edges) { const e = edges[i], other = e.a === node ? e.b : e.a; if (!done.has(other)) see(other, c + e.length * (e.kind === 'crossing' ? 1.15 : 1), {node, e}); }
    }
    if (last === null) return [end]; // another island: straight on, and see how far one gets
    const parts = [cut(b.e.line, last === b.e.a ? 0 : b.e.length, b.s)]; let node = last;
    for (let via = back.get(node); via; via = back.get(node)) { parts.unshift(cut(via.e.line, via.e.a === via.node ? 0 : via.e.length, via.e.a === via.node ? via.e.length : 0)); ({node} = via); }
    parts.unshift(cut(a.e.line, a.s, node === a.e.a ? 0 : a.e.length));
    return tidy([...parts.flat(), end]);
  }

  /** By car: from where it stands and looks to the lane nearest to the goal. {line, speeds: allowed at each point}, or null. */
  drive(from, heading, to) {
    const {lanes} = this, hx = Math.sin(heading), hz = Math.cos(heading), long = lanes.filter(l => l.junction === undefined), a = this.nearest(long, from, (l, on) => (1 - on.dx * hx - on.dz * hz) * 7), b = this.nearest(long, to); if (!a || !b) return null;
    if (a.e === b.e && b.s > a.s) return {line: cut(a.e.line, a.s, b.s), far: b.s - a.s};
    const cost = new Map([[a.e.id, 0]]), back = new Map(), queue = new Queue(), done = new Set(); let found = false;
    for (const id of a.e.next) { cost.set(id, a.e.length - a.s); back.set(id, null); queue.put(a.e.length - a.s, id); }
    while (!queue.empty) {
      const id = queue.take(); if (done.has(id)) continue; done.add(id);
      if (id === b.e.id) { found = true; break; }
      for (const next of lanes[id].next) { const c = cost.get(id) + lanes[id].length; if (c < (cost.get(next) ?? Infinity) || next === a.e.id && !back.has(next)) { cost.set(next, c); back.set(next, id); queue.put(c, next); } }
    }
    if (!found) return null;
    const line = cut(b.e.line, 0, b.s); let far = b.s;
    for (let id = back.get(b.e.id); id !== null && id !== undefined; id = back.get(id)) { line.unshift(...lanes[id].line); far += lanes[id].length; }
    line.unshift(...cut(a.e.line, a.s, a.e.length)); far += a.e.length - a.s;
    return {line: tidy(line), far};
  }
}

/** Without points that lie on each other. */
export const tidy = line => line.filter((p, i) => !i || between(p, line[i - 1]) > .05 || i === line.length - 1);

/** Follows a line: where the next goal is, `ahead` metres on. */
export class Follow {
  constructor(line) { this.line = line; this.i = 0; this.sums = [0]; for (let i = 1; i < line.length; i++) this.sums.push(this.sums[i - 1] + between(line[i - 1], line[i])); this.length = this.sums.at(-1); this.s = 0; }
  /** p: where one is; gives {at: [x, z], left: metres to the end, off: metres beside the line}. */
  next(p, ahead) {
    const {line, sums} = this; if (line.length < 2) return {at: line[0], left: between(p, line[0]), off: 0};
    let best = Infinity; // never back by more than a little, never further on than one can have come
    for (let i = Math.max(1, this.i); i < line.length && sums[i - 1] < this.s + 14; i++) { const on = nearestOn([line[i - 1], line[i]], p), s = sums[i - 1] + on.s, c = on.far + Math.max(0, s - this.s - 3) * .25; if (c < best) { best = c; this.i = i; this.s = Math.max(this.s - .5, s); this.off = on.far; } }
    return {at: this.at(this.s + ahead), left: this.length - this.s, off: this.off};
  }
  at(s) { const {line, sums} = this; if (s >= this.length) return line.at(-1); let i = 1; while (sums[i] < s) i++; const t = (s - sums[i - 1]) / (sums[i] - sums[i - 1] || 1), a = line[i - 1], b = line[i]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
  /** How much the way turns in the next metres: radians. */
  bend(from, to) { const a = this.at(this.s + from), b = this.at(this.s + (from + to) / 2), c = this.at(this.s + to), u = Math.atan2(b[0] - a[0], b[1] - a[1]), v = Math.atan2(c[0] - b[0], c[1] - b[1]); return Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u))); }
}

const CELL = .4, STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.42], [1, -1, 1.42], [-1, 1, 1.42], [-1, -1, 1.42]];
/**
 * A way on foot around what stands about, for a few metres: a car, a table, a fence. floor(x, z, y): how high one stands there coming from the height y, or null where nobody fits.
 * from: {x, y, z}; to: {x, z}. Gives points up to the place nearest to `to` that can be reached, and whether that is `there`.
 */
export function around(floor, from, to, {near = .6, most = 2600} = {}) {
  const key = (i, j) => (i + 512) * 1024 + j + 512, left = (i, j) => Math.hypot(from.x + i * CELL - to.x, from.z + j * CELL - to.z), seen = new Map([[key(0, 0), {i: 0, j: 0, y: from.y, cost: 0, back: null, left: left(0, 0)}]]), queue = new Queue(); let best = seen.get(key(0, 0)), n = 0;
  queue.put(best.left, best);
  while (!queue.empty && n++ < most) {
    const one = queue.take(); if (one.done) continue; one.done = true; if (one.left < best.left) best = one; if (one.left <= near) break;
    for (const [di, dj, far] of STEPS) {
      const i = one.i + di, j = one.j + dj; if (Math.abs(i) > 60 || Math.abs(j) > 60) continue; const k = key(i, j), old = seen.get(k), cost = one.cost + far * CELL; if (old && (old.done || old.cost <= cost)) continue;
      const y = old ? old.y : floor(from.x + i * CELL, from.z + j * CELL, one.y); if (y === null) { seen.set(k, {done: true, cost: 0}); continue; }
      const next = {i, j, y, cost, back: one, left: left(i, j)}; seen.set(k, next); queue.put(cost + next.left * 1.05, next);
    }
  }
  const line = []; for (let o = best; o; o = o.back) line.unshift([from.x + o.i * CELL, from.z + o.j * CELL]);
  const there = best.left <= near; if (there) line.push([to.x, to.z]);
  return {line, there, left: best.left};
}

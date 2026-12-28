// Where passers-by walk and why they stop: along plan.walks around the player, over crossings when they may, round whoever stands in the way.
// Only numbers here; people.js shows them.
import {mayWalk} from '../plan/lanes.js';

export const randomOf = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

/** A line that can be asked for the place after so many metres. */
export class Path {
  constructor(line) { this.line = line; this.sum = [0]; for (let i = 1; i < line.length; i++) this.sum.push(this.sum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])); this.length = this.sum.at(-1); }
  /** out: {x, z, dx, dz}. */
  at(s, out) {
    const {line, sum} = this; let a = 0, b = sum.length - 1;
    while (b - a > 1) { const m = a + b >> 1; if (sum[m] <= s) a = m; else b = m; }
    const l = sum[b] - sum[a] || 1, t = Math.min(1, Math.max(0, (s - sum[a]) / l)), p = line[a], q = line[b];
    out.x = p[0] + (q[0] - p[0]) * t; out.z = p[1] + (q[1] - p[1]) * t; out.dx = (q[0] - p[0]) / l; out.dz = (q[1] - p[1]) / l;
    return out;
  }
}
const A = {x: 0, z: 0, dx: 0, dz: 1};

export class Passers {
  constructor(plan, {around = 90, seed = 9} = {}) {
    Object.assign(this, {plan, around, rng: randomOf(seed), edges: plan.walks.edges.map(e => ({...e, path: new Path(e.line)})), nodes: plan.walks.nodes, junctions: new Map(plan.junctions.map(j => [j.index, j])), people: []});
  }

  /** More or fewer people; come(p) and go(p) are told. */
  resize(count, viewer, come, go) {
    while (this.people.length > count) go(this.people.pop());
    while (this.people.length < count) {
      const p = {id: this.next = (this.next ?? 0) + 1, x: 0, z: 0, dx: 0, dz: 1, speed: 0, pace: 1.02 + this.rng() * .4, side: this.rng() * 1.6 - .8, edge: null, s: 0, back: false, crossing: null, wait: 0};
      if (!this.place(p, viewer, .05, 80)) return;
      this.people.push(p); come(p);
    }
  }
  arrive(viewer) { for (const p of this.people) this.place(p, viewer, .03, 300); }
  /** Puts somebody on a way at the edge of what is seen; `from`: share of the reach that stays free around the viewer. */
  place(p, viewer, from = .7, tries = 40) {
    for (let k = 0; k < tries; k++) {
      const e = this.edges[Math.floor(this.rng() * this.edges.length)]; if (e.crossing !== undefined) continue;
      const s = this.rng() * e.length, at = e.path.at(s, {}), d = Math.hypot(at.x - viewer.x, at.z - viewer.z); if (d < this.around * from || d > this.around) continue;
      Object.assign(p, {edge: e, s, back: this.rng() < .5, crossing: null, on: null, fresh: true}); this.step(p, 0);
      return true;
    }
    return false;
  }
  step(p, dt) {
    const {edge: e} = p, at = e.path.at(p.back ? e.length - p.s : p.s, A), sign = p.back ? -1 : 1, off = p.side * Math.min(e.half * .8, 1.6), x = at.x - at.dz * off, z = at.z + at.dx * off, k = dt ? Math.min(1, dt * 6) : 1;
    p.x += (x - p.x) * k; p.z += (z - p.z) * k; p.dx = at.dx * sign; p.dz = at.dz * sign;
  }
  /** time: seconds all players share, for the lights; bodies: [{x, z}] not to walk through; cars: [{x, z, dx, dz, speed}]. */
  update(seconds, time, viewer, bodies = [], cars = []) {
    const dt = Math.min(seconds, .1);
    for (const p of this.people) {
      const e = p.edge, left = e.length - p.s; let want = p.stop ? 0 : p.pace;
      for (const b of bodies) { const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz); if (d < 1.3 && dx * p.dx + dz * p.dz > 0) { if (d < .8) want = 0; p.side += (dz * p.dx - dx * p.dz > 0 ? -1 : 1) * dt * 1.3; } }
      p.side = Math.min(1, Math.max(-1, p.side));
      if (left < .5 && !p.on) p.on = this.choose(p);
      if (left < .5 && p.on?.edge.crossing !== undefined) { // at the kerb: wait for the light, or for a car that can no longer stop
        const c = this.plan.crossings[p.on.edge.crossing], j = this.junctions.get(c.junction);
        const danger = cars.some(k => { const dx = c.at[0] - k.x, dz = c.at[1] - k.z, f = dx * k.dx + dz * k.dz; return f > -2 && f < 2 + k.speed * k.speed / 5 && k.speed > 1.5 && Math.abs(dz * k.dx - dx * k.dz) < c.half; });
        if (!mayWalk(c, j, time) || danger) want = 0;
      }
      p.speed += (want - p.speed) * Math.min(1, dt * 5); p.s += p.speed * dt; p.wait = p.speed < .1 ? p.wait + dt : 0;
      if (p.s >= e.length && p.on) { p.edge = p.on.edge; p.back = p.on.back; p.s = 0; p.on = null; p.crossing = p.edge.crossing ?? null; } else p.s = Math.min(p.s, e.length);
      this.step(p, dt);
      if (Math.hypot(p.x - viewer.x, p.z - viewer.z) > this.around * 1.15) this.place(p, viewer);
    }
  }
  choose(p) {
    const node = p.back ? p.edge.a : p.edge.b, ways = this.nodes[node].edges.filter(i => i !== p.edge.id), list = ways.length ? ways : [p.edge.id], edge = this.edges[list[Math.floor(this.rng() * list.length)]];
    return {edge, back: edge.b === node};
  }
}

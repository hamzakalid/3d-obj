// Where people walk: around every block, over the crossings, through the park, along the sea.
import {along, far, joined, lengthOf, mix, onLine, part, resample, ring, shift} from './flat.js';

class Net {
  constructor() { this.nodes = []; this.edges = []; }
  node(at, more = {}) { this.nodes.push({id: this.nodes.length, at, edges: [], ...more}); return this.nodes.length - 1; }
  edge(a, b, line, more) {
    const e = {id: this.edges.length, a, b, line, length: lengthOf(line), ...more};
    this.edges.push(e);
    this.nodes[a].edges.push(e.id);
    this.nodes[b].edges.push(e.id);
    return e;
  }
}

/** {nodes: [{at, edges}], edges: [{a, b, line, half, kind, crossing}]}; `half`: how far to either side one may walk. */
export function walksOf(plan) {
  const {net, blocks, crossings, land, paths, piers, coastPath} = plan, walks = new Net();
  // Loops around the blocks, and one along the outer side of the ring of streets.
  const loops = [...blocks.map(b => ({block: b, face: b.face})), {block: null, face: land.face}].map(({block, face}) => {
    const {sides} = joined(face.map(({edge, line}) => shift(line, edge.drive ? edge.half + edge.walk * .55 : Math.max(edge.half - 1.3, edge.half * .45))));
    const line = ring(sides);
    let run = 0;
    const joints = sides.map((side, i) => { const at = side[0], from = run; run += lengthOf(side); return {at, along: from, node: face[i].forth ? face[i].edge.a : face[i].edge.b}; });
    return {block, line: [...line, line[0]], length: run, spots: [], joints, edges: face.map(f => f.edge), sides};
  });
  delete land.face;

  const spot = (loop, at) => {
    const n = onLine(at, loop.line), old = loop.spots.find(s => Math.abs(s.along - n.along) < .8);
    if (old) return old.node;
    const node = walks.node(n.at);
    loop.spots.push({along: n.along, node});
    return node;
  };
  const closest = (at, list = loops) => list.reduce((best, loop) => { const n = onLine(at, loop.line); return n.far < best.far ? {loop, far: n.far} : best; }, {far: Infinity});

  for (const c of crossings) {
    const [a, b] = c.ends.map(end => ({end, loop: closest(end).loop}));
    if (a.loop === b.loop) continue;
    walks.edge(spot(a.loop, a.end), spot(b.loop, b.end), [onLine(a.end, a.loop.line).at, ...c.ends, onLine(b.end, b.loop.line).at], {half: c.wide / 2 - .4, kind: 'crossing', crossing: c.id});
  }
  // From one side of an alley to the other, wherever alleys meet something.
  for (const node of net.nodes) for (const arm of node.arms) if (!arm.edge.drive) {
    const beside = loops.filter(l => l.edges.includes(arm.edge)), line = arm.out ? arm.edge.line : [...arm.edge.line].reverse(), p = along(line, Math.min(9, arm.edge.length / 3)).at;
    if (beside.length === 2) walks.edge(spot(beside[0], p), spot(beside[1], p), [onLine(p, beside[0].line).at, onLine(p, beside[1].line).at], {half: 1, kind: 'link'});
  }
  // Paths of the park; where two of them share a point they meet.
  const byPoint = new Map(), pathNode = at => { const key = at.map(v => v.toFixed(1)).join(); if (!byPoint.has(key)) byPoint.set(key, walks.node(at)); return byPoint.get(key); };
  const shared = new Map();
  for (const {line} of paths) for (const p of line) { const key = p.map(v => v.toFixed(1)).join(); shared.set(key, (shared.get(key) ?? 0) + 1); }
  for (const {line, half} of paths) {
    const stops = line.map((p, i) => (i === 0 || i === line.length - 1 || shared.get(p.map(v => v.toFixed(1)).join()) > 1 ? i : -1)).filter(i => i >= 0);
    for (let k = 1; k < stops.length; k++) walks.edge(pathNode(line[stops[k - 1]]), pathNode(line[stops[k]]), line.slice(stops[k - 1], stops[k] + 1), {half: half - .4, kind: 'path'});
    for (const end of [line[0], line.at(-1)]) {
      const near = closest(end);
      if (near.far < 34 && shared.get(end.map(v => v.toFixed(1)).join()) === 1) walks.edge(pathNode(end), spot(near.loop, end), [end, onLine(end, near.loop.line).at], {half: half - .4, kind: 'path'});
    }
  }
  // Over the open squares.
  for (const block of blocks) if (['square', 'market'].includes(block.use)) {
    const loop = loops.find(l => l.block === block), mid = block.use === 'square' ? null : walks.node(block.at), gates = loop.joints.map(j => spot(loop, j.at));
    const inner = block.use === 'square' ? ringNodes(walks, block.at, 11, 8) : null;
    gates.forEach(g => {
      const at = walks.nodes[g].at, to = inner ? inner.reduce((a, b) => (far(walks.nodes[a].at, at) < far(walks.nodes[b].at, at) ? a : b)) : mid;
      walks.edge(g, to, [at, walks.nodes[to].at], {half: 1.6, kind: 'square'});
    });
  }
  // The promenade above the beach, the piers and the mole.
  const coastLoop = loops.at(-1), prom = resample(shift(land.beach, -4.5), 8), ends = [prom[0], prom.at(-1)], stations = [];
  for (let s = 0, l = lengthOf(prom); s <= l; s += 62) stations.push(Math.min(l, s));
  const promNodes = stations.map(s => walks.node(along(prom, s).at));
  for (let i = 1; i < promNodes.length; i++) walks.edge(promNodes[i - 1], promNodes[i], part(prom, stations[i - 1], stations[i]), {half: 2.6, kind: 'promenade'});
  promNodes.forEach(n => { const at = walks.nodes[n].at; walks.edge(n, spot(coastLoop, at), [at, onLine(at, coastLoop.line).at], {half: 2, kind: 'promenade'}); });
  for (const p of piers) {
    const a = walks.node(p.from), b = walks.node(mix(p.from, p.to, .97)), near = promNodes.reduce((x, y) => (far(walks.nodes[x].at, p.from) < far(walks.nodes[y].at, p.from) ? x : y));
    walks.edge(a, b, [p.from, walks.nodes[b].at], {half: p.half - .7, kind: 'pier'});
    const to = far(walks.nodes[near].at, p.from) < onLine(p.from, coastLoop.line).far ? near : spot(coastLoop, p.from);
    walks.edge(a, to, [p.from, walks.nodes[to].at], {half: 1.2, kind: 'pier'});
  }
  // The path along the wild coast, tied to the pavement every now and then.
  const turns = coastPath.map((_, i) => i).filter(i => i % 3 === 0 || i === coastPath.length - 1), pathNodes = turns.map(i => walks.node(coastPath[i]));
  for (let k = 1; k < turns.length; k++) walks.edge(pathNodes[k - 1], pathNodes[k], coastPath.slice(turns[k - 1], turns[k] + 1), {half: 1.1, kind: 'path'});
  for (const n of pathNodes) { const at = walks.nodes[n].at; walks.edge(n, spot(coastLoop, at), [at, onLine(at, coastLoop.line).at], {half: 1.1, kind: 'path'}); }
  // Now the loops themselves, from one spot to the next.
  for (const loop of loops) {
    const {spots, line, length} = loop;
    if (spots.length < 2) for (const j of loop.joints.slice(0, 3)) spot(loop, j.at);
    spots.sort((a, b) => a.along - b.along);
    spots.forEach((s, i) => {
      const next = spots[(i + 1) % spots.length], way = next.along > s.along ? part(line, s.along, next.along) : [...part(line, s.along, length), ...part(line, 0, next.along).slice(1)];
      const {edge} = sideAt(loop, (s.along + (next.along > s.along ? next.along : next.along + length)) / 2 % length);
      walks.edge(s.node, next.node, way, {half: edge.drive ? edge.walk * .3 : Math.min(1.2, edge.half * .4), kind: edge.drive ? 'pavement' : edge.kind, block: loop.block?.id ?? null});
    });
  }
  return {nodes: walks.nodes, edges: walks.edges, coast: {promenade: prom, ends}};
}

function ringNodes(walks, at, radius, n) {
  const ids = Array.from({length: n}, (_, i) => walks.node([at[0] + radius * Math.cos(i / n * 2 * Math.PI), at[1] + radius * Math.sin(i / n * 2 * Math.PI)]));
  ids.forEach((a, i) => { const b = ids[(i + 1) % n]; walks.edge(a, b, [walks.nodes[a].at, walks.nodes[b].at], {half: 1.5, kind: 'square'}); });
  return ids;
}

function sideAt(loop, s) {
  for (let i = 0; i < loop.sides.length; i++) { const l = lengthOf(loop.sides[i]); if (s <= l) return {edge: loop.edges[i]}; s -= l; }
  return {edge: loop.edges.at(-1)};
}

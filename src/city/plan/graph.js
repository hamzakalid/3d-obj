// The streets as a net: nodes where they meet, edges between, and the faces that they enclose.
import {joined, lengthOf, shift, sub} from './flat.js';
import {KINDS, STREETS, bend} from './layout.js';

const angle = ([x, z]) => Math.atan2(z, x);

export function makeNet() {
  const nodes = [], edges = [], byKey = new Map();
  const node = p => {
    const key = p.join();
    if (!byKey.has(key)) { byKey.set(key, nodes.length); nodes.push({id: nodes.length, at: bend(p), arms: []}); }
    return nodes[byKey.get(key)];
  };
  for (const [kind, name, arabic, points] of STREETS) {
    for (let i = 1; i < points.length; i++) {
      const [p, q] = [points[i - 1], points[i]], steps = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 9));
      const line = Array.from({length: steps + 1}, (_, k) => bend([p[0] + (q[0] - p[0]) * k / steps, p[1] + (q[1] - p[1]) * k / steps]));
      const a = node(p), b = node(q), edge = {id: edges.length, kind, ...KINDS[kind], name, arabic, a: a.id, b: b.id, line, length: lengthOf(line), drive: KINDS[kind].lanes > 0};
      edges.push(edge);
      a.arms.push({edge, out: true, angle: angle(sub(line[1], line[0]))});
      b.arms.push({edge, out: false, angle: angle(sub(line.at(-2), line.at(-1)))});
    }
  }
  for (const n of nodes) n.arms.sort((a, b) => a.angle - b.angle);
  return {nodes, edges};
}

/** The faces between the edges that `keep` lets through; each a list of sides {edge, line} walked so that the face lies on the side of inward(). */
export function faces({nodes, edges}, keep = () => true) {
  const seen = new Set(), out = [];
  for (const edge of edges) if (keep(edge)) for (const forth of [true, false]) {
    if (seen.has(`${edge.id}${forth}`)) continue;
    const sides = [];
    let at = {edge, forth};
    while (!seen.has(`${at.edge.id}${at.forth}`)) {
      seen.add(`${at.edge.id}${at.forth}`);
      sides.push({edge: at.edge, forth: at.forth, line: at.forth ? at.edge.line : [...at.edge.line].reverse(), end: at.forth ? at.edge.b : at.edge.a});
      // The next side is the first one met when turning towards the inside.
      const arms = nodes[sides.at(-1).end].arms.filter(a => keep(a.edge)), here = arms.findIndex(a => a.edge === at.edge && a.out !== at.forth);
      const next = arms[(here + arms.length - 1) % arms.length];
      at = {edge: next.edge, forth: next.out};
    }
    out.push(sides);
  }
  return out;
}

/** The sides of a face moved inwards by what `by(edge)` says, joined at the corners. */
export function drawn(face, by) {
  return joined(face.map(({edge, line}) => shift(line, by(edge))));
}

/**
 * Streets for cars from one junction to the next, whatever alleys come out on them.
 * A junction is where three of them meet, or where one turns sharply.
 */
export function roads({nodes, edges}) {
  const drive = n => n.arms.filter(a => a.edge.drive);
  const goesOn = n => { const arms = drive(n); return arms.length === 2 && Math.cos(arms[0].angle - arms[1].angle) < -.8 && arms[0].edge.kind === arms[1].edge.kind; };
  const out = [], done = new Set();
  for (const start of nodes) if (drive(start).length && !goesOn(start)) for (const arm of drive(start)) {
    if (done.has(arm.edge)) continue;
    const parts = [];
    let {edge, out: forth} = arm, node = start;
    for (;;) {
      done.add(edge);
      parts.push({edge, forth});
      node = nodes[forth ? edge.b : edge.a];
      if (!goesOn(node)) break;
      const on = drive(node).find(a => a.edge !== edge);
      edge = on.edge;
      forth = on.out;
    }
    const line = [], marks = [];
    let run = 0;
    for (const p of parts) {
      const l = p.forth ? p.edge.line : [...p.edge.line].reverse();
      line.push(...(line.length ? l.slice(1) : l));
      run += p.edge.length;
      if (p !== parts.at(-1)) marks.push({node: p.forth ? p.edge.b : p.edge.a, along: run});
    }
    const {kind, half, walk, lanes, lane, median, parking, speed, name, arabic} = parts[0].edge;
    out.push({id: out.length, kind, half, walk, lanes, lane, median, parking, speed, name, arabic, a: start.id, b: node.id, line, length: run, marks, edges: parts.map(p => p.edge.id)});
  }
  return out;
}

// Divides a block into the plots that houses stand on.
import {mulberry32} from '../../engine/body.js';
import {along, far, lengthOf, mix, shift, sub, unit, inward, cross, middle} from './flat.js';

/** deep: of a house from the street. wide: of its front. gap: chance of an opening to the courtyard. */
const ROWS = {
  centre: {deep: 13, wide: [12, 20], gap: .04},
  flats: {deep: 14, wide: [18, 27], gap: .16},
  seafront: {deep: 17, wide: [22, 34], gap: .12},
  terrace: {deep: 10.5, wide: [7, 11], gap: .06},
  offices: {deep: 18, wide: [24, 38], gap: .14},
  old: {deep: 8.5, wide: [6.5, 11], gap: .05}
};

const pick = (rng, [a, b]) => a + (b - a) * rng();
const whole = (rng, [a, b]) => Math.floor(pick(rng, [a, b + .999]));

/** Shops on the ground floor, by how lively the street in front is. */
const SHOPS = {avenue: .75, street: .45, local: .12, walk: .95, souk: 1, alley: .15};

/**
 * block: {id, use, floors, sides: [{line, edge}], corners}. Returns plots:
 * {id, block, use, poly, sides: ['front' | 'side' | 'back'], streets: [edge or null], floors, ground: 'shop' | 'home' | 'lobby', seed}
 */
export function parcels(block, seed) {
  const rng = mulberry32(seed * 7919 + block.id * 104729 + 13), {use} = block;
  const out = use === 'towers' || use === 'offices-tall' ? lots(block, rng, towers) : use === 'houses' ? lots(block, rng, houses) : ROWS[use] ? rows(block, ROWS[use], rng) : [];
  return out.map((p, i) => ({id: `${block.id}-${i}`, block: block.id, use, seed: Math.floor(rng() * 2 ** 31), ...p}));
}

/** Houses wall to wall around a courtyard. */
function rows({sides, floors, use}, {deep, wide, gap}, rng) {
  const chains = turns(sides), out = [], n = chains.length;
  // Corners first: a house of its own where two streets meet.
  const ends = chains.map((chain, i) => {
    const next = chains[(i + 1) % n], a = unit(sub(chain.line.at(-1), chain.line.at(-2))), b = unit(sub(next.line[1], next.line[0]));
    const turn = cross(a, b);
    if (turn < .3) return {cut: 0, start: 0, turn}; // a corner that points inwards has no house of its own
    const depth = Math.min(deep, lengthOf(chain.line) * .42, lengthOf(next.line) * .42);
    return {cut: depth * (1 + Math.max(0, a[0] * b[0] + a[1] * b[1])), turn};
  });
  chains.forEach((chain, i) => {
    const {cut, turn} = ends[i], next = chains[(i + 1) % n];
    if (!cut) return;
    const l = lengthOf(chain.line), one = along(chain.line, l - cut), two = along(next.line, cut), corner = chain.line.at(-1);
    const ia = inward(one.dir), ib = inward(two.dir), k = cross(sub(two.at, one.at), ib) / (cross(ia, ib) || 1), inner = turn > .5 ? [one.at[0] + ia[0] * k, one.at[1] + ia[1] * k] : mix(one.at, two.at, .5);
    const ok = far(inner, corner) < cut * 2.2;
    out.push(plot(ok ? [one.at, corner, two.at, inner] : [one.at, corner, two.at], ok ? ['front', 'front', 'side', 'side'] : ['front', 'front', 'back'], ok ? [chain.edgeAt(l - cut / 2), next.edgeAt(cut / 2), null, null] : [chain.edgeAt(l), next.edgeAt(0), null], true));
  });
  chains.forEach((chain, i) => {
    const l = lengthOf(chain.line), from = ends[(i + n - 1) % n].cut, to = l - ends[i].cut, back = shift(chain.line, deep);
    const inner = s => { const p = param(chain.line, s); return mix(back[p.i], back[p.i + 1], p.t); };
    const count = Math.max(1, Math.round((to - from) / pick(rng, wide)));
    if (to - from < wide[0] * .5) return;
    const cuts = Array.from({length: count + 1}, (_, k) => from + (to - from) * k / count);
    for (let k = 1; k < count; k++) cuts[k] += (to - from) / count * (rng() - .5) * .3;
    for (let k = 0; k < count; k++) {
      const a = cuts[k], b = cuts[k + 1];
      if (count > 2 && k && k < count - 1 && rng() < gap) continue;
      const A = along(chain.line, a).at, B = along(chain.line, b).at, depth = use === 'old' ? 1 : .86 + .14 * rng();
      out.push(plot([A, B, mix(B, inner(b), depth), mix(A, inner(a), depth)], ['front', 'side', 'back', 'side'], [chain.edgeAt((a + b) / 2), null, null, null]));
    }
  });
  return out;

  function plot(poly, kinds, streets, corner = false) {
    const lively = Math.max(...streets.map(e => (e ? SHOPS[e.kind] : 0)));
    return {poly, sides: kinds, streets, corner, floors: whole(rng, floors), ground: rng() < lively ? 'shop' : use === 'offices' ? 'lobby' : 'home'};
  }
}

/** Joins sides that run on almost straight. */
function turns(sides) {
  const n = sides.length, bent = i => {
    const a = sides[(i + n - 1) % n].line, b = sides[i].line, u = unit(sub(a.at(-1), a.at(-2))), v = unit(sub(b[1], b[0]));
    return u[0] * v[0] + u[1] * v[1] < .86;
  };
  const start = sides.findIndex((_, i) => bent(i)), out = [];
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n, {line, edge} = sides[i];
    if (!k || bent(i)) out.push({line: [...line], parts: [{edge, until: lengthOf(line)}]});
    else {
      const chain = out.at(-1);
      chain.line.push(...line.slice(1));
      chain.parts.push({edge, until: chain.parts.at(-1).until + lengthOf(line)});
    }
  }
  for (const chain of out) chain.edgeAt = s => (chain.parts.find(p => s <= p.until) ?? chain.parts.at(-1)).edge;
  return out;
}

function param(line, s) {
  for (let i = 0; i < line.length - 1; i++) {
    const l = far(line[i], line[i + 1]);
    if (s <= l + 1e-6 || i === line.length - 2) return {i, t: Math.min(1, s / (l || 1))};
    s -= l;
  }
}

/** Divides a block with four corners into a pattern of lots; `at(u, v)` runs from 0 to 1 along and across it. */
function lots(block, rng, make) {
  const chains = turns(block.sides);
  if (chains.length !== 4) return [];
  // u along the longer pair of sides
  const long = lengthOf(chains[0].line) + lengthOf(chains[2].line) >= lengthOf(chains[1].line) + lengthOf(chains[3].line) ? 0 : 1;
  const [top, right, bottom, left] = [0, 1, 2, 3].map(k => chains[(k + long) % 4]);
  const on = (chain, t) => along(chain.line, lengthOf(chain.line) * t).at;
  // Coons patch: follows all four bent sides.
  const [a, b, c, d] = [top.line[0], right.line[0], bottom.line[0], left.line[0]];
  const at = (u, v) => {
    const p = mix(on(top, u), on(bottom, 1 - u), v), q = mix(on(left, 1 - v), on(right, v), u), r = mix(mix(a, b, u), mix(d, c, u), v);
    return [p[0] + q[0] - r[0], p[1] + q[1] - r[1]];
  };
  const size = [(lengthOf(top.line) + lengthOf(bottom.line)) / 2, (lengthOf(left.line) + lengthOf(right.line)) / 2];
  const edges = {top: top.edgeAt(lengthOf(top.line) / 2), right: right.edgeAt(lengthOf(right.line) / 2), bottom: bottom.edgeAt(lengthOf(bottom.line) / 2), left: left.edgeAt(lengthOf(left.line) / 2)};
  return make({block, at, size, edges, rng});
}

const quad = (at, u0, v0, u1, v1) => [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];

/** Towers on low bases with room to walk between them. */
function towers({block, at, size: [w, h], edges, rng}) {
  const out = [], one = block.landmark, cols = one ? 1 : 2, two = !one && h > 76 ? 2 : 1, gap = 9;
  for (let j = 0; j < two; j++) for (let i = 0; i < cols; i++) {
    if (cols * two === 4 && i + j === 1 && rng() < .3) continue; // a small open place instead
    const u0 = (i ? gap / 2 / w : 3 / w) + i / cols, u1 = (i + 1) / cols - (i < cols - 1 ? gap / 2 / w : 3 / w), v0 = (j ? gap / 2 / h : 3 / h) + j / two, v1 = (j + 1) / two - (j < two - 1 ? gap / 2 / h : 3 / h);
    const pu = one ? .2 : (.04 + .1 * rng()), pv = one ? .16 : (.04 + .1 * rng());
    const poly = one ? quad(at, .14, .34, .86, .95) : quad(at, u0, v0, u1, v1);
    const tower = one ? quad(at, .34, .46, .66, .84) : quad(at, u0 + (u1 - u0) * pu, v0 + (v1 - v0) * pv, u1 - (u1 - u0) * pu, v1 - (v1 - v0) * pv);
    out.push({poly, tower, landmark: one ?? undefined, sides: ['front', 'front', 'front', 'front'], corner: true, base: 1 + Math.floor(rng() * 3), ground: rng() < .6 ? 'shop' : 'lobby',
      floors: one ? 42 : whole(rng, block.floors), streets: [j === 0 ? edges.top : null, i === cols - 1 ? edges.right : null, j === two - 1 ? edges.bottom : null, i === 0 ? edges.left : null]});
  }
  return out;
}

/** Houses with gardens, back to back. */
function houses({block, at, size: [w, h], edges, rng}) {
  const out = [], n = Math.max(2, Math.round(w / 19)), rowsOf = h > 46 ? 2 : 1;
  for (let j = 0; j < rowsOf; j++) for (let i = 0; i < n; i++) {
    const u0 = i / n, u1 = (i + 1) / n, v0 = j / rowsOf, v1 = (j + 1) / rowsOf, lot = quad(at, u0, v0, u1, v1);
    const lw = w / n, lh = h / rowsOf, front = 5 + 2 * rng(), long = Math.min(lh - front - 9, 10 + 4 * rng()), side = 2 + rng() * 1.5, other = 2 + rng() * 2.5;
    const a = u0 + side / lw / n, b = u1 - other / lw / n, near = (front / lh) / rowsOf, deep = (long / lh) / rowsOf;
    const poly = j ? quad(at, a, v1 - near - deep, b, v1 - near) : quad(at, a, v0 + near, b, v0 + near + deep);
    out.push({poly, lot, sides: j ? ['back', 'side', 'front', 'side'] : ['front', 'side', 'back', 'side'], corner: false, streets: j ? [null, null, edges.bottom, null] : [edges.top, null, null, null], floors: whole(rng, block.floors), ground: 'home'});
  }
  return out;
}

export const doorOf = ({poly, sides}) => {
  const i = sides.indexOf('front'), a = poly[i], b = poly[(i + 1) % poly.length], d = unit(sub(b, a)), out = inward(d);
  return {at: mix(a, b, .5), out: [-out[0], -out[1]], middle: middle(poly)};
};

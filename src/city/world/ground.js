// The ground of one cell: carriageway, pavements with their kerbs, courtyards and squares, painted lines, dark feet of walls.
// Everything is cut into squares of a grid, so that it follows the hills and neighbours fit together.
import {KIND, SIDES} from './shape.js';
import {S, css} from './looks.js';
import {inset, random} from './house.js';

const STEP = 16, KERB = .14, STONE = .17;
/** Layers of the transparent mesh (`cut`), see cut-material in surface-material.js. */
export const CUT = {iron: 1, bars: 2, glass: 3, paint: 4, shade: 5};

/** What lies on a block, by its use: surface, colour, metres of light around. */
const YARD = {
  towers: [S.granite, '#cfc9be'], offices: [S.paving, '#c9c4ba'], centre: [S.cobbles, '#c2b8a8'], flats: [S.grass, '#e8efd8'], seafront: [S.paving, '#ddd2bd'], terrace: [S.grass, '#e6e8d0'], houses: [S.grass, '#eef2dc'], old: [S.cobbles, '#d8c7a4'],
  square: [S.granite, '#dccfb8'], market: [S.cobbles, '#d9c6a0'], mosque: [S.paving, '#ead9b8'], museum: [S.granite, '#e2dccf'], park: [S.grass, '#e6efd2'], sports: [S.grass, '#e6efd2'], open: [S.sand, '#e9dcc0']
};
const PAVEMENT = {old: [S.cobbles, '#cdb996'], market: [S.cobbles, '#cdb996'], mosque: [S.cobbles, '#cdb996'], centre: [S.paving, '#d6cab6'], square: [S.paving, '#d6cab6']};

/** The part of a polygon on one side of a line: where nx * x + nz * z <= c. Corners nearer than a tenth of a millimetre count as on the line. */
function half(poly, nx, nz, c) {
  const out = [], near = 1e-4 * Math.hypot(nx, nz), far = ([x, z]) => { const d = nx * x + nz * z - c; return Math.abs(d) < near ? 0 : d; };
  for (let i = 0, n = poly.length; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], da = far(a), db = far(b);
    if (da <= 0) out.push(a);
    if (da * db < 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
const square = (poly, [x0, z0, x1, z1]) => half(half(half(half(poly, -1, 0, -x0), 1, 0, x1), 0, -1, -z0), 0, 1, z1);
const size = p => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a / 2; };
const apart = (a, b) => a[0] > b[2] || a[2] < b[0] || a[1] > b[3] || a[3] < b[1];
const boxOf = p => { const b = [1e9, 1e9, -1e9, -1e9]; for (const [x, z] of p) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z); } return b; };

/** Takes a convex piece out of polygons; what is left comes in several. */
function without(pieces, tri) {
  const out = [];
  for (const piece of pieces) {
    let rest = piece;
    for (let i = 0; i < 3 && rest.length > 2; i++) {
      const a = tri[i], b = tri[(i + 1) % 3], nx = b[1] - a[1], nz = a[0] - b[0], c = nx * a[0] + nz * a[1]; // inside is where it is less
      const gone = half(rest, -nx, -nz, -c);
      if (gone.length > 2 && size(gone) > .002) out.push(gone);
      rest = half(rest, nx, nz, c);
    }
  }
  return out;
}

/** Things of the plan that every cell needs again, worked out once. `triangles`: earcut() of shape.js. */
export function prepareGround(plan, triangles) {
  const right = poly => (size(poly) < 0 ? [...poly].reverse() : poly), ring = right(plan.coastRing), pieces = poly => triangles(poly).map(t => { const p = t.map(i => poly[i]); return {p, box: boxOf(p)}; });
  return {
    islands: plan.islands.map(i => ({id: i.id, kerb: i.kerb, box: i.box, inner: inset(i.kerb, STONE)})),
    blocks: plan.blocks.map(b => ({use: b.use, island: b.island, poly: b.poly, box: b.box, pieces: pieces(b.poly)})),
    ring: {poly: ring, pieces: pieces(ring), box: boxOf(ring)}, coast: right(plan.coast), streets: plan.streets.map(s => ({...s, box: grow(boxOf(s.line), s.half + 2)})), crossings: plan.crossings, junctions: plan.junctions,
    kerbStone: css('#b9b4ab')
  };
}
const grow = (b, by) => [b[0] - by, b[1] - by, b[2] + by, b[3] + by];

/** land(x, z): height of the ground without kerbs. */
export function buildGround(plan, made, cell, land, out, near) {
  const {solid: s, cut} = out, [cx0, cz0, cx1, cz1] = cell.box, islands = made.islands.filter(i => !apart(i.box, cell.box)), blocks = made.blocks.filter(b => !apart(b.box, cell.box));
  // Level enough for one large piece? The middles of the edges count too, or cracks open towards neighbours cut finer.
  const flat = ([x0, z0, x1, z1]) => { const h = land(x0, z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; return [[x1, z0], [x0, z1], [x1, z1], [mx, mz], [mx, z0], [mx, z1], [x0, mz], [x1, mz]].every(p => Math.abs(land(...p) - h) < .004); };
  const raised = (x, z) => land(x, z) + KERB;
  const lay = (box, depth) => {
    if (depth && !flat(box)) { const [a, b, c, d] = box, mx = (a + c) / 2, mz = (b + d) / 2; for (const q of [[a, b, mx, mz], [mx, b, c, mz], [a, mz, mx, d], [mx, mz, c, d]]) lay(q, depth - 1); return; }
    const own = [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]], all = size(own);
    const road = square(made.ring.poly, box);
    let covered = 0;
    for (const island of islands) {
      if (apart(island.box, box)) continue;
      const top = square(island.inner, box); if (top.length < 3) continue;
      covered += size(top);
      let left = [top];
      for (const b of blocks) if (b.island === island.id && !apart(b.box, box)) for (const t of b.pieces) if (!apart(t.box, box)) left = without(left, t.p);
      const block = blocks.find(b => b.island === island.id), [surface, color] = PAVEMENT[block?.use] ?? [S.paving, '#cbc6bb'];
      s.paint(surface, css(color)); for (const piece of left) s.floor(piece, raised, {sky: .82});
    }
    for (const b of blocks) { if (apart(b.box, box)) continue; const p = square(b.poly, box); if (p.length > 2 && size(p) > .01) { const [surface, color] = YARD[b.use] ?? YARD.open; s.paint(surface, css(color)); s.floor(p, raised, {sky: b.use === 'park' || b.use === 'square' ? .95 : .7}); } }
    if (road.length > 2 && covered < all * .97) { s.paint(S.asphalt, [1, 1, 1]); s.floor(road, land, {sky: .88}); }
    if (size(road) < all - .01) { let outer = [square(made.coast, box)].filter(p => p.length > 2); for (const t of made.ring.pieces) if (!apart(t.box, box)) outer = without(outer, t.p); s.paint(S.sand, css('#efe6d2')); for (const p of outer) s.floor(p, raised, {sky: 1}); }
  };
  for (let x = cx0; x < cx1; x += STEP) for (let z = cz0; z < cz1; z += STEP) lay([x, z, x + STEP, z + STEP], 1);

  // Kerb stones.
  s.at(0, 0, 1, 0, 0).paint(S.granite, made.kerbStone);
  for (const {kerb, inner} of islands) for (let i = 0, run = 0; i < kerb.length; i++) {
    const a = kerb[i], b = kerb[(i + 1) % kerb.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    if (mx < cx0 || mx >= cx1 || mz < cz0 || mz >= cz1 || l < .01) { run += l; continue; }
    const c = inner[i], d = inner[(i + 1) % inner.length], nx = (b[1] - a[1]) / l, nz = (a[0] - b[0]) / l, ya = raised(a[0], a[1]), yb = raised(b[0], b[1]), t0 = run, t1 = run += l;
    s.quad(s.corner(b[0], yb - .24, b[1], nx, 0, nz, t1, 0, .55), s.corner(a[0], ya - .24, a[1], nx, 0, nz, t0, 0, .55), s.corner(a[0], ya, a[1], nx, 0, nz, t0, KERB, .8), s.corner(b[0], yb, b[1], nx, 0, nz, t1, KERB, .8));
    s.quad(s.corner(b[0], yb, b[1], 0, 1, 0, t1, 0, .85), s.corner(a[0], ya, a[1], 0, 1, 0, t0, 0, .85), s.corner(c[0], raised(...c), c[1], 0, 1, 0, t0, STONE, .85), s.corner(d[0], raised(...d), d[1], 0, 1, 0, t1, STONE, .85));
  }
  if (near) marks(made, cell, land, cut);
}

/** Paint on the carriageway: lines between lanes, zebra crossings, lines to stop at. */
function marks(made, cell, land, cut) {
  const [x0, z0, x1, z1] = cell.box, here = (x, z) => x >= x0 && x < x1 && z >= z0 && z < z1, WHITE = [.93, .92, .88], YELLOW = [.93, .74, .25];
  const strip = (line, from, to, offset, wide, step = 6) => { // a painted band that follows a street
    const n = Math.max(1, Math.ceil((to - from) / step)); let last = null;
    for (let k = 0; k <= n; k++) {
      const {at: [x, z], dir: [dx, dz]} = along(line, from + (to - from) * k / n), p = [x - dz * (offset - wide / 2), z + dx * (offset - wide / 2)], q = [x - dz * (offset + wide / 2), z + dx * (offset + wide / 2)];
      const now = [p, q].map(([a, b], i) => cut.corner(a, land(a, b) + .012, b, 0, 1, 0, a, b, 1));
      if (last && here(x, z)) cut.quad(last[0], last[1], now[1], now[0]);
      last = now;
    }
  };
  cut.light(0, 1).paint(CUT.paint, WHITE);
  for (const s of made.streets) {
    if (!s.lanes || apart(s.box, cell.box)) continue;
    const arm = end => made.junctions.flatMap(j => j.arms).find(a => a.street === s.id && a.end === end), a = arm('a')?.stop ?? 6, b = s.length - (arm('b')?.stop ?? 6), {half: h, median, lane, lanes, parking, line} = s;
    if (median) for (const side of [-1, 1]) {
      cut.paint(CUT.paint, YELLOW); strip(line, a, b, side * (median / 2 + .12), .12);
      cut.paint(CUT.paint, WHITE); for (let t = a; t < b - 3; t += 9) strip(line, t, t + 3, side * (median / 2 + lane), .12, 3);
    } else if (lanes === 1 && h > 4) { cut.paint(CUT.paint, WHITE); for (let t = a; t < b - 2; t += 7) strip(line, t, t + 2.6, 0, .12, 3); }
    if (parking) { cut.paint(CUT.paint, WHITE); for (const side of [-1, 1]) for (let t = a + 3; t < b - 3; t += 6) { const {at: [x, z], dir: [dx, dz]} = along(line, t); if (!here(x, z)) continue; band(x - dz * side * (h - 1.1), z + dx * side * (h - 1.1), -dz, dx, 1.9, .1); } }
    for (const [end, stop] of [['a', a], ['b', b]]) if (arm(end)) { const {at: [x, z], dir: [dx, dz]} = along(line, end === 'a' ? stop : stop), side = end === 'a' ? -1 : 1, mid = side * (median / 2 + lanes * lane / 2); if (here(x, z)) { cut.paint(CUT.paint, WHITE); band(x - dz * mid, z + dx * mid, -dz, dx, lanes * lane - .3, .4); } }
  }
  cut.paint(CUT.paint, WHITE);
  for (const c of made.crossings) {
    if (!here(...c.at)) continue;
    const [dx, dz] = c.dir, n = Math.floor((c.half * 2 - .6) / 1.0);
    for (let k = 0; k < n; k++) { const o = (k - (n - 1) / 2) * 1.0; band(c.at[0] - dz * o, c.at[1] + dx * o, dx, dz, c.wide - .4, .5); }
  }
  function band(x, z, dx, dz, long, wide) { // centre, direction, size
    const l = long / 2, w = wide / 2, p = [[-l, -w], [l, -w], [l, w], [-l, w]].map(([a, b]) => [x + dx * a - dz * b, z + dz * a + dx * b]).map(([a, b]) => cut.corner(a, land(a, b) + .012, b, 0, 1, 0, a, b, 1));
    cut.quad(p[3], p[2], p[1], p[0]);
  }
}

/** Soft darkness on the pavement along the foot of a house: contact with the ground, without any effect after drawing. */
export function footShade(poly, kinds, ground, cut) {
  const outer = inset(poly, -.9), n = poly.length;
  cut.light(0, 1).paint(CUT.shade, [0, 0, 0]);
  for (let i = 0; i < n; i++) {
    if (kinds[i] === 'side') continue;
    const a = poly[i], b = poly[(i + 1) % n], c = outer[(i + 1) % n], d = outer[i], put = ([x, z], t) => cut.corner(x, ground(x, z) + .012, z, 0, 1, 0, 0, t, 1);
    cut.quad(put(b, 1), put(a, 1), put(d, 0), put(c, 0));
  }
}

export function along(line, metres) {
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], l = Math.hypot(bx - ax, bz - az);
    if (metres <= l || i === line.length - 1) { const t = l ? metres / l : 0; return {at: [ax + (bx - ax) * t, az + (bz - az) * t], dir: [(bx - ax) / (l || 1), (bz - az) / (l || 1)]}; }
    metres -= l;
  }
  return {at: line[0], dir: [1, 0]};
}

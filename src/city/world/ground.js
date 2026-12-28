// The ground of one cell: carriageway, pavements with their kerbs, courtyards, park and beach, rocks and quays at the coast, painted lines, what lies on the street.
// Everything is cut into squares of a grid, so that it follows the hills and neighbours fit together.
import {KIND} from './shape.js';
import {S} from './looks.js';
import {inset, random} from './house.js';
import {NORTH, shoreAt} from './shores.js';

const STEP = 16, KERB = .14, STONE = .17;
/** Layers of the transparent mesh (`cut`), see cutMaterial in surface-material.js. */
export const CUT = {iron: 1, bars: 2, glass: 3, paint: 4, shade: 5, thing: 6};
/** Where the second surface of the ground shows, see surfaceMaterial. patches: here and there; path: as the map of the land says; tide: near the water; hard: like path, with a sharp edge; road: worn and mended. */
export const SHOWS = {patches: 1, path: 2, tide: 3, hard: 4, road: 5};

const W = [1, 1, 1], LAWN = [S.grass_lawn, W, S.grass_dry, SHOWS.patches];
/** What lies on a block, by its use: surface, colour, second surface, where that shows. */
const YARD = {
  towers: [S.slabs_mixed, W], offices: [S.slabs_concrete, W], centre: [S.cobbles, [.96, .95, .93]], flats: LAWN, seafront: [S.slabs_mixed, [1, .98, .94]], terrace: LAWN, houses: LAWN, old: [S.cobbles, [1, .97, .9]],
  square: [S.slabs_mixed, W], market: [S.cobbles, [1, .97, .9]], mosque: [S.slabs_stone, [1, .97, .9]], museum: [S.slabs_mixed, [1, 1, .98]], park: [S.grass_lawn, W, S.gravel_path, SHOWS.path], sports: LAWN, open: [S.grass_dry, W, S.earth, SHOWS.patches]
};
const PAVEMENT = {old: [S.cobbles, [1, .97, .9]], market: [S.cobbles, [1, .97, .9]], mosque: [S.cobbles, [1, .97, .9]], centre: [S.slabs_mixed, W], square: [S.slabs_mixed, W], usual: [S.slabs_concrete, W]};
/** What lies between the outer street and the sea. */
const OUTSIDE = {wild: [S.grass_dry, W, S.gravel_path, SHOWS.path], harbour: [S.grass_dry, W, S.slabs_concrete, SHOWS.hard], promenade: [S.pavers_promenade, W], beach: [S.sand_dry, W, S.sand_wet, SHOWS.tide]};
const lie = (s, [surface, color, second = 0, shows = 0]) => s.paint(surface, color, KIND.ground, second, shows);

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

/** A little larger all round: pieces that lie side by side overlap by a hair, or the sky would sparkle through the seams. */
function wider(poly, by = .006) {
  const n = poly.length, out = poly.map((p, i) => { const q = poly[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, (p[0] - q[0]) / l]; });
  return poly.map(([x, z], i) => { const a = out[(i + n - 1) % n], b = out[i], u = a[0] + b[0], v = a[1] + b[1], l = Math.max(.5, (u * u + v * v) / 2); return [x + u / l * by, z + v / l * by]; });
}

/** Things of the plan that every cell needs again, worked out once. `triangles`: earcut() of shape.js. */
export function prepareGround(plan, triangles) {
  const right = poly => (size(poly) < 0 ? [...poly].reverse() : poly), ring = right(plan.coastRing), pieces = poly => triangles(poly).map(t => { const p = t.map(i => poly[i]); return {p, box: boxOf(p)}; });
  const {beach} = plan.land, wide = inset(ring, -STONE), sand = [...beach, [beach.at(-1)[0], beach.at(-1)[1] + 70], [beach[0][0], beach[0][1] + 70]];
  const kerbs = [...plan.islands.map(i => ({kerb: i.kerb, inner: inset(i.kerb, STONE)})), {kerb: [...ring].reverse(), inner: [...wide].reverse()}];
  return {
    islands: plan.islands.map((i, k) => ({id: i.id, box: i.box, inner: kerbs[k].inner})), kerbs,
    blocks: plan.blocks.map(b => { const poly = inset(right(b.poly), .1); return {use: b.use, island: b.island, poly, box: b.box, pieces: pieces(poly)}; }), // the pavement goes on under the fronts of the houses, or a green line shows along them
    ring: {poly: ring, pieces: pieces(wide)}, coast: right(plan.coast), sand: {pieces: pieces(sand), box: boxOf(sand), line: beach, ends: [beach[0], beach.at(-1)].map(([x]) => plan.coast.find(p => p[0] === x))},
    // Straight borders between promenade, harbour and the wild side.
    south: Math.min(ring.reduce((a, p) => (p[0] - p[1] < a[0] - a[1] ? p : a))[1], ring.reduce((a, p) => (p[0] + p[1] > a[0] + a[1] ? p : a))[1]) - 6, west: -380,
    streets: plan.streets.map(s => ({...s, box: grow(boxOf(s.line), s.half + 2)})), crossings: plan.crossings, junctions: plan.junctions, parked: plan.parked ?? [], trees: (plan.things ?? []).filter(t => t.kind === 'tree' || t.kind === 'bigtree')
  };
}
const grow = (b, by) => [b[0] - by, b[1] - by, b[2] + by, b[3] + by];

/** land(x, z): height of the ground without kerbs. */
export function buildGround(plan, made, cell, land, out, near) {
  const {solid: s, cut} = out, [cx0, cz0, cx1, cz1] = cell.box, islands = made.islands.filter(i => !apart(i.box, cell.box)), blocks = made.blocks.filter(b => !apart(b.box, cell.box)), {sand} = made;
  // Level enough for one large piece? The middles of the edges count too, or cracks open towards neighbours cut finer.
  const flat = ([x0, z0, x1, z1]) => { const h = land(x0, z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; return [[x1, z0], [x0, z1], [x1, z1], [mx, mz], [mx, z0], [mx, z1], [x0, mz], [x1, mz]].every(p => Math.abs(land(...p) - h) < .004); };
  const raised = (x, z) => land(x, z) + KERB, shore = (x, z) => land(Math.min(sand.box[2] - 1e-4, Math.max(sand.box[0] + 1e-4, x)), z);
  // The shore of the lake is cut finest, hills finer than what is level.
  const fine = ([x0, z0, x1]) => { const d = plan.land.toLake((x0 + x1) / 2, z0 + (x1 - x0) / 2); return d > -14 && d < 12 ? 3 : 2; };
  const lay = (box, depth) => {
    if (depth < 3 && depth < fine(box) && !flat(box)) { const [a, b, c, d] = box, mx = (a + c) / 2, mz = (b + d) / 2; for (const q of [[a, b, mx, mz], [mx, b, c, mz], [a, mz, mx, d], [mx, mz, c, d]]) lay(q, depth + 1); return; }
    const own = [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]], all = size(own), road = square(made.ring.poly, box);
    let covered = 0;
    for (const island of islands) {
      if (apart(island.box, box)) continue;
      const top = square(island.inner, box); if (top.length < 3) continue;
      covered += size(top);
      let left = [top];
      for (const b of blocks) if (b.island === island.id && !apart(b.box, box)) for (const t of b.pieces) if (!apart(t.box, box)) left = without(left, t.p);
      lie(s, PAVEMENT[blocks.find(b => b.island === island.id)?.use] ?? PAVEMENT.usual); for (const piece of left) s.floor(wider(piece), raised, {sky: .82});
    }
    for (const b of blocks) { if (apart(b.box, box)) continue; const p = square(b.poly, box); if (p.length > 2 && size(p) > .01) { lie(s, YARD[b.use] ?? YARD.open); s.floor(wider(p), raised, {sky: b.use === 'park' || b.use === 'square' ? .95 : .7}); } }
    if (road.length > 2 && covered < all * .97) { lie(s, [S.asphalt_worn, W, S.asphalt_fresh, SHOWS.road]); s.floor(wider(road), land, {sky: .88}); }
    if (size(road) < all - .01) outside(box);
  };
  const outside = box => {
    let left = [square(made.coast, box)].filter(p => p.length > 2);
    for (const t of made.ring.pieces) if (!apart(t.box, box)) left = without(left, t.p);
    if (!apart(sand.box, box)) {
      lie(s, OUTSIDE.beach); for (const t of sand.pieces) if (!apart(t.box, box)) for (const p of left) { const q = clip(p, t.p); if (q.length > 2 && size(q) > .002) s.floor(wider(q), shore, {sky: 1}); }
      for (const t of sand.pieces) if (!apart(t.box, box)) left = without(left, t.p);
    }
    const put = (zone, pieces, high) => { lie(s, OUTSIDE[zone]); for (const p of pieces) if (p.length > 2 && size(p) > .002) s.floor(wider(p), high, {sky: 1}); };
    const even = (x, z) => (plan.land.sand(x, z) > 0 ? KERB : raised(x, z)); // beside the beach the promenade does not go down with it
    put('promenade', left.map(p => half(p, 0, -1, -made.south)), even);
    const rest = left.map(p => half(p, 0, 1, made.south)).filter(p => p.length > 2), west = rest.map(p => half(p, 1, 0, made.west)).filter(p => p.length > 2);
    put('harbour', west.map(p => half(p, 0, -1, -NORTH)), raised);
    put('wild', [...west.map(p => half(p, 0, 1, NORTH)), ...rest.map(p => half(p, -1, 0, -made.west))], raised);
  };
  for (let x = cx0; x < cx1; x += STEP) for (let z = cz0; z < cz1; z += STEP) lay([x, z, x + STEP, z + STEP], 0);

  const here = (x, z) => x >= cx0 && x < cx1 && z >= cz0 && z < cz1;
  kerbStones(made, here, raised, flat, s);
  edgeOfBeach(plan, made, here, s);
  coast(plan, made, here, out, near);
  marks(made, cell, land, near ? cut : s, near);
  if (near) litter(plan, made, here, land, cut);
}

/** The part of a polygon inside a triangle. */
function clip(poly, tri) { for (let i = 0; i < 3 && poly.length > 2; i++) { const a = tri[i], b = tri[(i + 1) % 3], nx = b[1] - a[1], nz = a[0] - b[0]; poly = half(poly, nx, nz, nx * a[0] + nz * a[1]); } return poly; }

function kerbStones({kerbs}, here, raised, flat, s) {
  s.at(0, 0, 1, 0, 0).paint(S.granite, [.98, .96, .93]);
  for (const {kerb, inner} of kerbs) for (let i = 0, run = 0; i < kerb.length; i++) {
    const j = (i + 1) % kerb.length, l = Math.hypot(kerb[j][0] - kerb[i][0], kerb[j][1] - kerb[i][1]), from = run; run += l;
    if (l < .01) continue;
    const nx = (kerb[j][1] - kerb[i][1]) / l, nz = (kerb[i][0] - kerb[j][0]) / l, at = (p, t) => [p[i][0] + (p[j][0] - p[i][0]) * t, p[i][1] + (p[j][1] - p[i][1]) * t];
    const parts = flat(grow(boxOf([kerb[i], kerb[j]]), .1)) ? Math.ceil(l / 48) : Math.ceil(l / 4); // on slopes it follows the ground
    for (let k = 0; k < parts; k++) {
      const a = at(kerb, k / parts), b = at(kerb, (k + 1) / parts), c = at(inner, k / parts), d = at(inner, (k + 1) / parts), ya = raised(...a), yb = raised(...b), t0 = from + l * k / parts, t1 = from + l * (k + 1) / parts;
      if (!here((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue;
      s.quad(s.corner(b[0], yb - .24, b[1], nx, 0, nz, t1, -.24, .5), s.corner(a[0], ya - .24, a[1], nx, 0, nz, t0, -.24, .5), s.corner(a[0], ya, a[1], nx, 0, nz, t0, 0, .8), s.corner(b[0], yb, b[1], nx, 0, nz, t1, 0, .8));
      s.quad(s.corner(b[0], yb, b[1], 0, 1, 0, t1, 0, .85), s.corner(a[0], ya, a[1], 0, 1, 0, t0, 0, .85), s.corner(c[0], raised(...c), c[1], 0, 1, 0, t0, STONE, .85), s.corner(d[0], raised(...d), d[1], 0, 1, 0, t1, STONE, .85));
    }
  }
}

/** An upright band and a flat stone on top along a line; low(x, z), high: heights; the open side lies to the left of the line as seen from above with x to the right and z downwards. */
function wallAlong(line, here, s, {low, high, stone, wide, lip = .06, face, cap, solids}) {
  for (let i = 1, run = 0; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < .01) continue;
    const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, t0 = run, t1 = run += l;
    if (!here((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue;
    solids?.push({outline: [a, b, [b[0] - dz * wide, b[1] + dx * wide], [a[0] - dz * wide, a[1] + dx * wide]], from: low(...a), to: high}); // one steps up onto it
    // u runs from b to a, so that the face looks to the left of the line.
    s.at(b[0], b[1], -dx, -dz, 0).paint(...face);
    const y0 = Math.min(low(...a), low(...b)), top = high - stone, put = (u, y, w, nu, nv, nw, t, v, sky) => s.put(u, y, w, nu, nv, nw, t, v, sky);
    s.quad(put(0, y0, 0, 0, 0, 1, -t1, y0, .6), put(l, y0, 0, 0, 0, 1, -t0, y0, .6), put(l, top, 0, 0, 0, 1, -t0, top, .95), put(0, top, 0, 0, 0, 1, -t1, top, .95));
    s.paint(...cap);
    s.quad(put(0, top, lip, 0, 0, 1, -t1, 0, .9), put(l, top, lip, 0, 0, 1, -t0, 0, .9), put(l, high, lip, 0, 0, 1, -t0, stone, 1), put(0, high, lip, 0, 0, 1, -t1, stone, 1));
    s.quad(put(0, high, lip, 0, 1, 0, -t1, -lip, 1), put(l, high, lip, 0, 1, 0, -t0, -lip, 1), put(l, high, -wide, 0, 1, 0, -t0, wide, 1), put(0, high, -wide, 0, 1, 0, -t1, wide, 1));
    s.quad(put(l, KERB - .02, -wide, 0, 0, -1, t0, KERB, .8), put(0, KERB - .02, -wide, 0, 0, -1, t1, KERB, .8), put(0, high, -wide, 0, 0, -1, t1, high, .9), put(l, high, -wide, 0, 0, -1, t0, high, .9));
  }
}
const pointsOn = (line, step) => line.flatMap((b, i) => { if (!i) return [b]; const a = line[i - 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({length: n}, (_, k) => [a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n]); });

/** The stone edge between promenade and sand, and the walls where the beach ends at both sides. */
function edgeOfBeach({land, sea}, {sand: {line, ends}}, here, s) {
  const look = {stone: .12, wide: .34, lip: .03, high: KERB + .02, face: [S.limestone_rough, [.95, .92, .87]], cap: [S.granite, [1, .97, .92]]}, down = (x, dir) => (_, z) => Math.max(land.height(x + dir * .02, z), sea - 1.4) - .4;
  wallAlong(pointsOn(line, 8).reverse(), here, s, {...look, low: () => -.7});
  wallAlong(pointsOn([line[0], ends[0]], 4), here, s, {...look, low: down(line[0][0], 1)});
  wallAlong(pointsOn([ends[1], line.at(-1)], 4), here, s, {...look, low: down(line.at(-1)[0], -1)});
}

/** Quays of stone along the harbour, rocks along the wild side. */
function coast(plan, {coast: line}, here, {solid: s, solids}, near) {
  const n = line.length, {sea} = plan, start = line.findIndex((p, i) => shoreAt(plan, mid(line[(i + n - 1) % n], p)) !== shoreAt(plan, mid(p, line[(i + 1) % n])));
  for (let i = 0, run = null; i <= n; i++) { // runs of one kind of shore
    const a = line[(start + i) % n], b = line[(start + i + 1) % n], kind = i < n ? shoreAt(plan, mid(a, b)) : null;
    if (run && run.kind !== kind) {
      if (run.kind === 'quay') wallAlong(pointsOn(run.line, 8), here, s, {solids, low: () => sea - 1.5, high: KERB + .1, stone: .32, wide: .55, face: [S.limestone_rough, [.86, .84, .8]], cap: [S.granite, [.95, .93, .9]]});
      if (run.kind === 'rock') rocks(run.line, here, plan.land, s, solids, near);
      run = null;
    }
    if (kind) { run ??= {kind, line: [a]}; run.line.push(b); }
  }
}
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

const ROWS = [[-1.3, -.14, 1], [.1, .16, 1], [1.3, .24, .97], [2.5, -.12, .8], [3.7, -.8, .5], [5, -1.5, .2], [6.8, -2.1, 0], [9.2, -3.1, 0]]; // metres out to the sea, height, share of the height of the land there
/** From the edge of the land down into the water: a rumpled band with boulders on it. */
function rocks(line, here, land, s, solids, near) {
  const dense = pointsOn(line, 1.7), n = dense.length, high = dense.map(p => land.height(...p)), noise = (i, j, k) => { const v = Math.sin(i * 12.9898 + j * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
  const out = dense.map((p, i) => { const a = dense[Math.max(0, i - 2)], b = dense[Math.min(n - 1, i + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, (a[0] - b[0]) / l]; });
  const at = (i, j) => {
    const [x, z] = dense[i], [ox, oz] = out[i], [w, level, share] = ROWS[j], y = level + high[i] * share, big = Math.sin(i * .55 + j * 1.7) * Math.sin(i * .21 + j * .6), end = Math.min(1, Math.min(i, n - 1 - i) / 3), d = w + (noise(i, j, 1) - .5) * 1.1 * end, t = (noise(i, j, 2) - .5) * .9 * end;
    return [x + ox * d - oz * t, j ? y + (j === 1 ? .2 : .55) * (noise(i, j, 3) - .25) * end + big * .4 * end * (j > 1 ? 1 : .3) : KERB + y, z + oz * d + ox * t];
  };
  for (let i = 0; i + 1 < n; i++) {
    if (!here((dense[i][0] + dense[i + 1][0]) / 2, (dense[i][1] + dense[i + 1][1]) / 2)) continue;
    for (let j = 1; j < 6; j++) if (noise(i, j, 7) < .62) { const [x, y, z] = at(i, j), size = .45 + 1.05 * noise(i, j, 8) ** 2; boulder(s, x, y - size * .16, z, size, i * 7 + j, near); if (j < 3) solids.push({at: [x, z], r: size, from: y - 1, to: y + size * .6}); }
    s.paint(S.rock, [.74, .71, .67]);
    for (let j = 0; j + 1 < ROWS.length; j++) for (const [a, b, c] of [[[i, j], [i, j + 1], [i + 1, j + 1]], [[i, j], [i + 1, j + 1], [i + 1, j]]]) { // faces of their own, so that edges stay hard
      const p = [a, b, c].map(q => at(...q)), u = p[1].map((v, k) => v - p[0][k]), v = p[2].map((q, k) => q - p[0][k]), m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...m) || 1, up = m[1] < 0 ? -1 : 1;
      const ids = p.map((q, k) => { const [ii, jj] = [a, b, c][k]; return s.corner(...q, up * m[0] / l, up * m[1] / l, up * m[2] / l, ii * 1.7, -jj * 1.6, Math.min(1, Math.max(.35, 1 + (q[1] - KERB) * .22))); });
      up > 0 ? s.tri(ids[0], ids[1], ids[2]) : s.tri(ids[0], ids[2], ids[1]);
    }
  }
}

const G = (1 + Math.sqrt(5)) / 2, BALL = [[-1, G, 0], [1, G, 0], [-1, -G, 0], [1, -G, 0], [0, -1, G], [0, 1, G], [0, -1, -G], [0, 1, -G], [G, 0, -1], [G, 0, 1], [-G, 0, -1], [-G, 0, 1]].map(p => p.map(v => v / Math.hypot(1, G)));
const SIDES = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
/** One stone with broken faces; near ones have four times as many. */
function boulder(s, x, y, z, size, seed, near) {
  const rng = random(seed * 131 + 17), turn = rng() * 6.3, c = Math.cos(turn), d = Math.sin(turn), long = 1 + rng() * .5, high = .62 + rng() * .3, cuts = Array.from({length: 7}, () => { const a = rng() * 6.3, b = rng() * 1.7 - .5, l = Math.hypot(1, b); return [Math.cos(a) / l, b / l, Math.sin(a) / l, .62 + rng() * .3]; }), grey = .72 + rng() * .26;
  const place = v => { // a ball with slices cut off
    let r = 1; for (const [a, b, e, far] of cuts) { const t = v[0] * a + v[1] * b + v[2] * e; if (t > .05) r = Math.min(r, far / t); }
    const p = v[0] * r * long, q = v[2] * r; return [x + (p * c - q * d) * size, y + v[1] * r * high * size, z + (p * d + q * c) * size];
  };
  const middle = (a, b) => { const m = a.map((v, k) => v + b[k]), l = Math.hypot(...m); return m.map(v => v / l); };
  s.paint(S.rock, [grey, grey * .98, grey * .94]);
  const face = (a, b, e) => {
    const [p, q, r] = [a, b, e].map(place), u = q.map((v, k) => v - p[k]), w = r.map((v, k) => v - p[k]), m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...m); if (l < 1e-5) return;
    const [i, j] = Math.abs(m[1]) > Math.abs(m[0]) && Math.abs(m[1]) > Math.abs(m[2]) ? [0, 2] : Math.abs(m[0]) > Math.abs(m[2]) ? [2, 1] : [0, 1];
    // Lit half as a broken face, half as part of a round stone.
    s.tri(...[p, q, r].map(v => { const o = [v[0] - x, (v[1] - y) * 1.6, v[2] - z], d = Math.hypot(...o) || 1, n = m.map((c, k) => c / l + o[k] / d), e = Math.hypot(...n); return s.corner(...v, n[0] / e, n[1] / e, n[2] / e, v[i], v[j], Math.min(1, Math.max(.45, .8 + (v[1] - y) / size * .4))); }));
  };
  for (const side of SIDES) { const [a, b, e] = side.map(i => BALL[i]); if (!near) { face(a, b, e); continue; } const f = middle(a, b), g = middle(b, e), h = middle(e, a); face(a, f, h); face(b, g, f); face(e, h, g); face(f, g, h); }
}

/** Paint on the carriageway: lines between lanes, zebra crossings, lines to stop at. Far cells have it as thin plates in the one solid mesh. */
function marks(made, cell, land, out, near) {
  const [x0, z0, x1, z1] = cell.box, here = (x, z) => x >= x0 && x < x1 && z >= z0 && z < z1, WHITE = [.93, .92, .88], YELLOW = [.93, .74, .25], lift = near ? .012 : .045;
  // Thin lines would sparkle from afar: there they are broader and paler, which looks the same.
  const color = (c, thin = false) => (near ? out.paint(CUT.paint, c) : out.paint(S.plaster_fine, c.map(v => v * (thin ? .58 : .8)))), broad = near ? 1 : 2.6;
  const strip = (line, from, to, offset, thin, step = near ? 4 : 12) => { // a painted band that follows a street
    const wide = thin * broad;
    const n = Math.max(1, Math.ceil((to - from) / step)); let last = null;
    for (let k = 0; k <= n; k++) {
      const {at: [x, z], dir: [dx, dz]} = along(line, from + (to - from) * k / n), p = [x - dz * (offset - wide / 2), z + dx * (offset - wide / 2)], q = [x - dz * (offset + wide / 2), z + dx * (offset + wide / 2)];
      const now = [p, q].map(([a, b]) => out.corner(a, land(a, b) + lift, b, 0, 1, 0, a, b, 1));
      if (last && here(x, z)) out.quad(last[0], last[1], now[1], now[0]);
      last = now;
    }
  };
  out.light(0, 1); color(WHITE);
  for (const s of made.streets) {
    if (!s.lanes || apart(s.box, cell.box)) continue;
    const arm = end => made.junctions.flatMap(j => j.arms).find(a => a.street === s.id && a.end === end), a = arm('a')?.stop ?? 6, b = s.length - (arm('b')?.stop ?? 6), {half: h, median, lane, lanes, parking, line} = s;
    if (median) for (const side of [-1, 1]) {
      color(YELLOW, true); strip(line, a, b, side * (median / 2 + .12), .12);
      color(WHITE, true); for (let t = a; t < b - 3; t += 9) strip(line, t, t + 3, side * (median / 2 + lane), .12, 3);
    } else if (lanes === 1 && h > 4) { color(WHITE, true); for (let t = a; t < b - 2; t += 7) strip(line, t, t + 2.6, 0, .12, 3); }
    if (parking) { color(WHITE, true); for (const side of [-1, 1]) for (let t = a + 3; t < b - 3; t += 6) { const {at: [x, z], dir: [dx, dz]} = along(line, t); if (!here(x, z)) continue; band(x - dz * side * (h - 1.1), z + dx * side * (h - 1.1), -dz, dx, 1.9, .1 * broad); } }
    for (const [end, stop] of [['a', a], ['b', b]]) if (arm(end)) { const {at: [x, z], dir: [dx, dz]} = along(line, stop), side = end === 'a' ? -1 : 1, mid = side * (median / 2 + lanes * lane / 2); if (here(x, z)) { color(WHITE); band(x - dz * mid, z + dx * mid, -dz, dx, lanes * lane - .3, .4); } }
  }
  color(WHITE);
  for (const c of made.crossings) {
    if (!here(...c.at)) continue;
    const [dx, dz] = c.dir, n = Math.floor((c.half * 2 - .6) / 1.0);
    for (let k = 0; k < n; k++) { const o = (k - (n - 1) / 2) * 1.0; band(c.at[0] - dz * o, c.at[1] + dx * o, dx, dz, c.wide - .4, .5); }
  }
  function band(x, z, dx, dz, long, wide) { // centre, direction, size
    const l = long / 2, w = wide / 2, p = [[-l, -w], [l, -w], [l, w], [-l, w]].map(([a, b]) => [x + dx * a - dz * b, z + dz * a + dx * b]).map(([a, b]) => out.corner(a, land(a, b) + lift, b, 0, 1, 0, a, b, 1));
    out.quad(p[3], p[2], p[1], p[0]);
  }
}

/** Pictures in public/city/surfaces/decals.webp: left, top, size in 1024ths, metres. */
const THINGS = {manhole: [0, 0, 512, .78], leaves: [0, 512, 512, 1.6], grate: [512, 512, 256, .45], crack: [768, 512, 256, 2.2], stain: [512, 768, 256, 1.1], patch: [768, 768, 256, 2.4]};
/** What lies on the streets, sparingly: covers, drains, mended places, cracks, oil where cars stand, a few leaves under trees. */
function litter(plan, made, here, land, cut) {
  cut.light(0, 1).paint(CUT.thing, [1, 1, 1]);
  /** dx, dz: the way the picture's right side points; fade: how much of it one sees. */
  const lay = (name, x, z, dx, dz, {big = 1, long = 1, up = 0, fade = 1} = {}) => {
    const [px, py, side, metres] = THINGS[name], w = metres * big / 2, l = w * long, k = 1 / 1024, e = 3 * k, u0 = px * k + e, v0 = py * k + e, u1 = (px + side) * k - e, v1 = (py + side) * k - e;
    const p = [[-w, -l, u0, v0], [w, -l, u1, v0], [w, l, u1, v1], [-w, l, u0, v1]].map(([a, b, u, v]) => { const X = x + dx * a - dz * b, Z = z + dz * a + dx * b; return cut.corner(X, land(X, Z) + up + .009, Z, 0, 1, 0, u, v, fade); });
    cut.quad(p[3], p[2], p[1], p[0]);
  };
  for (const s of made.streets) {
    if (!s.lanes) continue;
    const rng = random(s.id * 7907 + 11), spot = (t, off) => { const {at: [x, z], dir: [dx, dz]} = along(s.line, t); return [x - dz * off, z + dx * off, dx, dz]; }, put = (name, t, off, more, turn = false) => { const [x, z, dx, dz] = spot(t, off); if (here(x, z)) turn ? lay(name, x, z, -dz, dx, more) : lay(name, x, z, dx, dz, more); };
    for (let t = 16 + rng() * 14; t < s.length - 12; t += 34 + rng() * 22) put('manhole', t, (rng() < .5 ? -1 : 1) * (s.median / 2 + s.lane * .5));
    for (let t = 13; t < s.length - 10; t += 27) for (const side of [-1, 1]) put('grate', t, side * (s.half - .3));
    for (let t = 20 + rng() * 60; t < s.length - 14; t += 60 + rng() * 70) put('patch', t, (rng() - .5) * s.half, {big: .7 + rng() * .5, long: 1 + rng() * 1.6}, rng() < .5);
    for (let t = 10 + rng() * 30; t < s.length - 10; t += 30 + rng() * 50) put('crack', t, (rng() - .5) * s.half * 1.4, {big: .8 + rng() * .7, fade: .5 + rng() * .4}, rng() < .5);
  }
  made.parked.forEach(({at: [x, z], turn, seed}) => { const r = random(seed), f = .6 + r() * 1.1; if (here(x, z) && r() < .55) lay('stain', x + Math.sin(turn) * f, z + Math.cos(turn) * f, Math.cos(r() * 6), Math.sin(r() * 6), {big: .6 + r() * .6, fade: .75}); });
  for (const {id, at: [x, z]} of made.trees) {
    if (!here(x, z)) continue;
    const r = random(id * 31 + 7), up = plan.onRoad(x, z) ? 0 : KERB;
    if (r() < .5) for (let k = 0; k < 2; k++) { const a = r() * 6.28; lay('leaves', x + Math.cos(a) * (.8 + r()), z + Math.sin(a) * (.8 + r()), Math.cos(a * 3), Math.sin(a * 3), {big: 1 + r() * .5, up, fade: .5 + r() * .5}); }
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

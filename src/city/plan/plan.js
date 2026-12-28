// The whole city as data: what is where, without a single triangle. The same for everybody who plays.
import {area, box, Grid, inside, middle, onLine, ring, rounded, far, nearest} from './flat.js';
import {drawn, faces, makeNet, roads} from './graph.js';
import {Land} from './height.js';
import {COAST_PATH, PARK, PIERS, PLACES, QUARTERS, SEA, bend} from './layout.js';
import {furnish} from './furnish.js';
import {lanesOf} from './lanes.js';
import {parcels} from './parcels.js';
import {walksOf} from './walks.js';

export const KERB = .14; // metres that pavements lie above the street

const quarterOf = (raw, poly) => QUARTERS.find(q => (q.at ? inside(bend(q.at), poly) : raw[0] > q.within[0] && raw[0] < q.within[2] && raw[1] > q.within[1] && raw[1] < q.within[3]));

/** Undoes bend(), well enough to find a quarter. */
function straight([x, z]) {
  let p = [x, z];
  for (let i = 0; i < 6; i++) { const b = bend(p); p = [p[0] + x - b[0], p[1] + z - b[1]]; }
  return p;
}

export function makePlan(seed = 1) {
  const net = makeNet(), land = new Land(), streets = roads(net);

  // Islands: everything raised above the carriageway, each inside a kerb.
  const islands = [];
  let coastRing;
  for (const face of faces(net, e => e.drive)) {
    const {sides, corners} = drawn(face, e => e.half), kerb = tidy(rounded(sides, i => 1.15 * Math.min(face[i].edge.walk, face[(i + 1) % face.length].edge.walk)));
    if (area(kerb) < 0) coastRing = {kerb, corners, sides};
    else islands.push({id: islands.length, kerb, box: box(kerb), corners});
  }

  // Blocks: what lies between the pavements and the paths for walkers.
  const blocks = [];
  for (const face of faces(net)) {
    const back = e => e.half + e.walk, made = drawn(face, back), poly = tidy(ring(made.sides));
    if (area(poly) < 0) { land.face = face; continue; }
    const at = middle(poly), quarter = quarterOf(straight(at), poly) ?? {use: 'open'};
    blocks.push({
      id: blocks.length, face, use: quarter.use, floors: quarter.floors, name: quarter.name, arabic: quarter.arabic, landmark: quarter.landmark, at, poly, box: box(poly), corners: made.corners,
      sides: made.sides.map((line, i) => ({line, edge: face[i].edge})), island: islands.findIndex(i => inside(at, i.kerb))
    });
  }
  const plots = blocks.flatMap(b => parcels(b, seed));

  const plan = {
    seed, net, streets, islands, blocks, plots, land, coast: land.coast, coastRing: coastRing.kerb, sea: SEA,
    lake: land.lake, beach: land.beach, piers: PIERS.map(p => ({...p, from: bend(p.from), to: bend(p.to)})),
    paths: PARK.paths.map(p => ({...p, line: p.line.map(bend)})),
    coastPath: COAST_PATH.map(bend),
    places: PLACES.map(p => ({...p, at: bend(p.at), look: bend(p.look)})),
    spawn: bend([-95, 46])
  };
  plan.box = box(plan.coast);
  Object.assign(plan, lanesOf(plan));
  plan.walks = walksOf(plan);

  const kerbs = new Grid(32);
  for (const island of islands) kerbs.add(island.box, island);
  /** True on the carriageway of a street for cars. Asked hundreds of times a frame: squares that no kerb crosses answer at once. */
  plan.onRoad = evenly(plan.box, [plan.coastRing, ...islands.map(i => i.kerb)], (x, z) => inside([x, z], plan.coastRing) && !kerbs.at(x, z).some(i => inside([x, z], i.kerb)));
  const piers = plan.piers.map(p => ({...p, box: box([p.from, p.to]).map((v, i) => v + (i < 2 ? -6 : 6))}));
  plan.onPier = (x, z) => piers.find(p => x > p.box[0] && z > p.box[1] && x < p.box[2] && z < p.box[3] && onLine([x, z], [p.from, p.to]).far < p.half);
  /** The height of what one stands on outside of houses. */
  plan.ground = (x, z) => {
    if (plan.onPier(x, z)) return KERB;
    const y = land.height(x, z);
    return plan.onRoad(x, z) || land.sand(x, z) > .3 || land.toLake(x, z) > -5 ? y : y + KERB;
  };
  Object.assign(plan, furnish(plan));
  return plan;
}

/** The same as is(x, z), which changes only on the lines of `rings`, but remembered for every square that none of them crosses. */
function evenly([x0, z0, x1, z1], rings, is, side = 4) {
  const wide = Math.ceil((x1 - x0) / side), high = Math.ceil((z1 - z0) / side), known = new Uint8Array(wide * high), near = side * Math.SQRT1_2 + 1e-6, UNKNOWN = 0, CROSSED = 3; // 1: no, 2: yes
  for (const ring of rings) for (let k = 0; k < ring.length; k++) {
    const a = ring[k], b = ring[(k + 1) % ring.length], from = (u, v, w) => Math.max(0, Math.floor((Math.min(u, v) - w) / side)), to = (u, v, w, most) => Math.min(most - 1, Math.floor((Math.max(u, v) - w) / side));
    for (let j = from(a[1], b[1], z0); j <= to(a[1], b[1], z0, high); j++) for (let i = from(a[0], b[0], x0); i <= to(a[0], b[0], x0, wide); i++)
      if (nearest([x0 + (i + .5) * side, z0 + (j + .5) * side], a, b).far <= near) known[j * wide + i] = CROSSED;
  }
  return (x, z) => {
    const i = Math.floor((x - x0) / side), j = Math.floor((z - z0) / side); if (!(i >= 0 && j >= 0 && i < wide && j < high)) return is(x, z);
    const at = j * wide + i; if (known[at] === UNKNOWN) known[at] = is(x0 + (i + .5) * side, z0 + (j + .5) * side) ? 2 : 1;
    return known[at] === CROSSED ? is(x, z) : known[at] === 2;
  };
}

const tidy = poly => poly.filter((p, i) => far(p, poly[(i + 1) % poly.length]) > .06);


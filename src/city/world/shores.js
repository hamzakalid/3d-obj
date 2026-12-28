// Where the land ends: rounds the edges of lake and coast that the plan draws with a ruler, says how deep the water is, and paints a small map of the town
// from above that the ground and the water read: paths, depth of the water, distance to the kerb.
import {inside, mix} from '../plan/flat.js';

const DEEP = 2.6; // metres under the water beyond the coast: too deep to walk
/** North of this z the harbour ends and the rocks begin. */
export const NORTH = -190;

/** A closed line with every corner rounded, starting at most `most` metres before it. */
function soft(line, most, steps = 5) {
  return line.flatMap((p, i) => {
    const a = line[(i + line.length - 1) % line.length], b = line[(i + 1) % line.length], cut = q => Math.min(.48, most / Math.hypot(q[0] - p[0], q[1] - p[1])), from = mix(p, a, cut(a)), to = mix(p, b, cut(b));
    return Array.from({length: steps + 1}, (_, k) => { const t = k / steps; return mix(mix(from, p, t), mix(p, to, t), t); });
  });
}

/** Adds a point where a closed line passes a value of x (axis 0) or z (1), in the part that `there` names. */
const split = (line, axis, value, there) => line.flatMap((p, i) => { const a = line[(i + line.length - 1) % line.length], t = (value - a[axis]) / (p[axis] - a[axis]), q = mix(a, p, t); if (!(t > 0 && t < 1) || !there(q)) return [p]; q[axis] = value; return [q, p]; });

/** Changes the plan in place, before anybody asks it for heights: the page and the worker both do this first. */
export function softShores(plan) {
  const {land} = plan, below = plan.ground;
  plan.lake = land.lake = soft(land.lake, 16);
  // Points exactly where one kind of shore changes into another.
  plan.coast = land.coast = split(split(split(soft(land.coast, 18), 0, land.beach[0][0], p => p[1] > 300), 0, land.beach.at(-1)[0], p => p[1] > 300), 1, NORTH, p => p[0] < -400);
  const xs = plan.coastRing.map(p => p[0]), zs = plan.coastRing.map(p => p[1]), town = [Math.min(...xs) + 40, Math.min(...zs) + 40, Math.max(...xs) - 40, Math.max(...zs) - 40];
  plan.ground = (x, z) => (x > town[0] && z > town[1] && x < town[2] && z < town[3] || plan.onPier(x, z) || inside([x, z], plan.coast) ? below(x, z) : plan.sea - DEEP);
  return plan;
}

/** What the coast is made of between two of its points: 'beach' | 'quay' | 'rock'. */
export function shoreAt(plan, [x, z]) {
  const {beach} = plan.land;
  if (z > 300) return x > beach[0][0] && x < beach.at(-1)[0] ? 'beach' : 'quay';
  return x < -400 && z > NORTH ? 'quay' : 'rock';
}

/** The map: box, size, and bytes. r: metres into paths and paving (128: the edge, 16 a metre); g: height of the ground under water, -3.5..0.5; b: nearness of a kerb, 0 at four metres. */
export const MAP = {size: 1024, margin: 24, edge: 16, low: -3.5, high: .5, kerb: 4};
export function mapOfLand(plan, islands) {
  const {size, margin, edge, low, high, kerb} = MAP, [x0, z0, x1, z1] = plan.box, side = Math.max(x1 - x0, z1 - z0) + 2 * margin, k = size / side, bytes = new Uint8Array(size * size * 4), at = i => (i + .5) / k;
  const left = x0 - margin, top = z0 - margin, {land, sea} = plan, depth = y => 255 * Math.min(1, Math.max(0, (y - low) / (high - low)));
  for (let i = 0; i < bytes.length; i += 4) { bytes[i + 1] = bytes[i + 3] = 255; }
  /** Calls see(byte, metres from the segment, x, z) for every pixel near a piece of a line. */
  const along = (a, b, reach, see) => {
    const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - reach - left) * k)), i1 = Math.min(size - 1, Math.ceil((Math.max(a[0], b[0]) + reach - left) * k)), j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - reach - top) * k)), j1 = Math.min(size - 1, Math.ceil((Math.max(a[1], b[1]) + reach - top) * k));
    const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = left + at(i), z = top + at(j), t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / l)), d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
      if (d < reach) see((j * size + i) * 4, d, x, z);
    }
  };
  const lines = (line, closed, reach, see) => { for (let i = closed ? 0 : 1; i < line.length; i++) along(line[(i + line.length - 1) % line.length], line[i], reach, see); };
  const hard = half => (o, d) => { bytes[o] = Math.max(bytes[o], Math.min(255, 128 + (half - d) * edge)); };
  for (const p of plan.paths) lines(p.line, false, p.half + 8, hard(p.half));
  lines(plan.coastPath, false, 9.2, hard(1.2));
  for (const e of plan.walks.edges) if (e.kind === 'path' || e.kind === 'pier') lines(e.line, false, e.half + 8, hard(e.half + .1)); // what ties them to the pavements
  const {coast} = plan;
  coast.forEach((b, i) => {
    const a = coast[(i + coast.length - 1) % coast.length], kind = shoreAt(plan, mix(a, b, .5));
    if (kind === 'quay' && b[1] < 300) along(a, b, 19, hard(11));
    if (kind !== 'beach') along(a, b, 14, (o, d, x, z) => { if (!inside([x, z], coast)) bytes[o + 1] = Math.max(bytes[o + 1] === 255 ? 0 : bytes[o + 1], depth(kind === 'rock' ? sea + .12 - Math.max(0, d - 4.6) * .35 : sea - .25 - d * 2)); });
  });
  for (let j = 0; j < size; j++) {
    const z = top + at(j), shore = []; // where this row crosses the coast
    for (let i = 0, h = coast.length - 1; i < coast.length; h = i++) if (coast[i][1] > z !== coast[h][1] > z) shore.push(coast[i][0] + (coast[h][0] - coast[i][0]) * (z - coast[i][1]) / (coast[h][1] - coast[i][1]));
    const from = Math.min(...shore), to = Math.max(...shore);
    for (let i = 0; i < size; i++) {
      const x = left + at(i), o = (j * size + i) * 4 + 1;
      if (z < z1 + 9 && (land.sand(x, z) > 0 || land.toLake(x, z) > -6)) bytes[o] = depth(land.height(x, z));
      else if (bytes[o] === 255 && !(x > from && x < to)) bytes[o] = 0;
    }
  }
  for (const line of islands) lines(line, true, kerb, (o, d) => { bytes[o + 2] = Math.max(bytes[o + 2], 255 * (1 - d / kerb)); });
  return {bytes, size, box: [left, top, left + side, top + side]};
}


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

/** Metres from the edge of the lake, positive in the water, as Land.toLake says; but every foot near the lake asks several times a picture, so this makes no arrays on the way. */
function lakeAt(lake) {
  const n = lake.length, xs = Float64Array.from(lake, p => p[0]), zs = Float64Array.from(lake, p => p[1]), x0 = Math.min(...xs) - 75, x1 = Math.max(...xs) + 75, z0 = Math.min(...zs) - 75, z1 = Math.max(...zs) + 75;
  return (x, z) => {
    if (x < x0 || x > x1 || z < z0 || z > z1) return -99;
    let best = Infinity, wet = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = xs[j], az = zs[j], bx = xs[i], bz = zs[i], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l)) : 0, px = x - ax - dx * t, pz = z - az - dz * t, d = px * px + pz * pz;
      if (d < best) best = d;
      if (bz > z !== az > z && x < (ax - bx) * (z - bz) / (az - bz) + bx) wet = !wet;
    }
    return wet ? Math.sqrt(best) : -Math.sqrt(best);
  };
}

/** Changes the plan in place, before anybody asks it for heights: the page and the worker both do this first. */
export function softShores(plan) {
  const {land} = plan, below = plan.ground;
  plan.lake = land.lake = soft(land.lake, 16);
  // Points exactly where one kind of shore changes into another.
  plan.coast = land.coast = split(split(split(soft(land.coast, 18), 0, land.beach[0][0], p => p[1] > 300), 0, land.beach.at(-1)[0], p => p[1] > 300), 1, NORTH, p => p[0] < -400);
  land.toLake = lakeAt(land.lake);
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
  for (const {poly} of plan.plots) lines(poly, true, OPEN, (o, d) => { bytes[o + 3] = Math.min(bytes[o + 3], 255 * Math.sqrt(d / OPEN)); }); // how much of the sky houses leave free, see amongHouses() of surface-material.js
  return {bytes, size, box: [left, top, left + side, top + side]};
}
const OPEN = 13; // metres from a wall at which it takes nothing of the sky away any more


/** The picture that only the water reads. margin: metres beyond the coast; low, high: of the ground under water; reach: metres up to which solid things are told; slope: of the beach at the water's edge. */
export const BED = {size: 1024, margin: 62, low: -9, high: 1, reach: 8, slope: .056};
const ROCKY = [[-9, 1], [0, 0], [2.5, -.3], [3.7, -.95], [5, -1.6], [6.8, -2.2], [9.2, -3.2]]; // metres out from the edge of the land, height: the middle of ROWS in ground.js
const ramp = (line, x) => { const i = line.findIndex(p => p[0] >= x); if (i < 1) return line[i < 0 ? line.length - 1 : 0][1]; const [a, u] = line[i - 1], [b, v] = line[i]; return u + (v - u) * (x - a) / (b - a); };

/** The square that map covers: corner and side in metres. */
export function bedBox({coast, piers}) {
  const all = [...coast, ...piers.flatMap(p => [p.from, p.to])], [x0, x1, z0, z1] = [[0, Math.min], [0, Math.max], [1, Math.min], [1, Math.max]].map(([axis, pick]) => pick(...all.map(p => p[axis]))), side = Math.max(x1 - x0, z1 - z0) + 2 * BED.margin;
  return {left: (x0 + x1 - side) / 2, top: (z0 + z1 - side) / 2, side};
}

/** What stands in the sea or holds it back: [{a, b, r}], round-ended pieces r thick. */
export function standing(plan) {
  const out = [], {coast} = plan;
  coast.forEach((b, i) => { const a = coast[(i + coast.length - 1) % coast.length]; if (shoreAt(plan, mix(a, b, .5)) === 'quay') out.push({a, b, r: .06}); });
  for (const {id, from, to, half} of plan.piers) {
    const l = Math.hypot(to[0] - from[0], to[1] - from[1]), d = [(to[0] - from[0]) / l, (to[1] - from[1]) / l], at = (w, s) => [from[0] + d[0] * w - d[1] * s, from[1] + d[1] * w + d[0] * s];
    if (id === 'mole') { out.push({a: from, b: at(l + 3, 0), r: half + 1.6}, {a: at(l + 6.5, 0), b: at(l + 6.6, 0), r: 9}); continue; }
    // Rows of posts as deck() of sights/deck.js sets them; the head of the long pier is wider.
    const rows = (a, b, wide, every) => { const n = Math.max(1, Math.round((b - a) / every)); for (let k = 0; k <= n; k++) for (const s of [-1, 1]) { const p = at(Math.min(b - .15, Math.max(a + .15, a + (b - a) * k / n)), s * (wide - .02)); out.push({a: p, b: p, r: .16}); } };
    if (id === 'pier') { rows(-8.4, l, half, 5); rows(l - 15, l, 8.5, 5); } else rows(0, l + half, half, 4.8);
  }
  for (const t of plan.things) if (t.kind === 'boat') { const s = Math.sin(t.turn) * 1.7, c = Math.cos(t.turn) * 1.7; out.push({a: [t.at[0] - s, t.at[1] - c], b: [t.at[0] + s, t.at[1] + c], r: .8}); }
  return out;
}

/** The map for the water: bytes, r and g: height of the ground under it in two bytes, b: metres to what stands in it, a: how much of a beach it washes. */
export function mapOfWater(plan) {
  const {size, low, high, reach, slope} = BED, {left, top, side} = bedBox(plan), step = side / size, {land, sea, coast} = plan, {beach} = land, bytes = new Uint8Array(size * size * 4), n = coast.length;
  const xs = Float64Array.from(coast, p => p[0]), zs = Float64Array.from(coast, p => p[1]), kinds = coast.map((b, i) => ['beach', 'quay', 'rock'].indexOf(shoreAt(plan, mix(coast[(i + n - 1) % n], b, .5)))), d = [0, 0, 0];
  /** Height of the ground and share of beach at a place on or off the land. */
  const look = (x, z, o) => {
    let wet = true; d[0] = d[1] = d[2] = Infinity;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = xs[j], az = zs[j], dx = xs[i] - ax, dz = zs[i] - az, l = dx * dx + dz * dz, t = l ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l)) : 0, px = x - ax - dx * t, pz = z - az - dz * t, q = px * px + pz * pz, k = kinds[i];
      if (q < d[k]) d[k] = q;
      if (zs[i] > z !== az > z && x < (ax - xs[i]) * (z - zs[i]) / (az - zs[i]) + xs[i]) wet = !wet;
    }
    const sign = wet ? 1 : -1, [db, dq, dr] = d.map(q => Math.sqrt(q)), sand = land.sand(x, z);
    if (sand > 0 && !wet) { o[0] = land.height(x, z); o[1] = 1; return; }
    const near = Math.min(db, dq, dr), [wb, wq, wr] = [db, dq, dr].map(q => ((near + 1) / (q + 1)) ** 5);
    // The sand goes on under the sea where the land's own ends.
    const down = sand > 0 ? sand : 56 + db, yb = down < 62 ? (sea - 1.6) * (down / 62) ** 1.15 : sea - 1.6 - (down - 62) * slope, yq = sea - 1.45 - Math.max(0, dq) * .07, yr = dr > 9.2 && wet ? -3.2 - (dr - 9.2) * .07 : ramp(ROCKY, sign * dr);
    o[0] = (yb * wb + yq * wq + yr * wr) / (wb + wq + wr); o[1] = wet || near < 6 ? wb / (wb + wq + wr) : 0; o[2] = near;
  };
  const o = [0, 0, 0], coarse = 8, m = size / coarse + 1, far = new Float32Array(m * m * 3), put = (k, y, b) => { const v = Math.round(65535 * Math.min(1, Math.max(0, (y - low) / (high - low)))); bytes[k] = v >> 8; bytes[k + 1] = v & 255; bytes[k + 2] = 255; bytes[k + 3] = Math.round(255 * Math.min(1, Math.max(0, b))); };
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { look(left + (i * coarse + .5) * step, top + (j * coarse + .5) * step, o); far.set(o, (j * m + i) * 3); }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { // exactly near the shore, in between far from it
    const u = i / coarse, v = j / coarse, a = Math.floor(u), b = Math.floor(v), fu = u - a, fv = v - b, c = (b * m + a) * 3, e = Math.min(a + 1, m - 1) * 3 + b * m * 3, f = c + m * 3, g = e + m * 3, q = k => (far[c + k] * (1 - fu) + far[e + k] * fu) * (1 - fv) + (far[f + k] * (1 - fu) + far[g + k] * fu) * fv;
    const x = left + (i + .5) * step, z = top + (j + .5) * step, lake = land.toLake(x, z), k = (j * size + i) * 4;
    if (lake > -12) put(k, lake > 4 ? -1.9 - (lake - 4) * .14 : land.height(x, z), 0); // the water may be deeper than the bowl that is built
    else { const sand = land.sand(x, z); if (sand > 0 && sand < 50 && q(1) > .97) put(k, land.height(x, z), 1); else if (q(2) < 14 || sand > 0 && q(2) < 26) { look(x, z, o); put(k, o[0], o[1]); } else put(k, q(0), q(1)); }
  }
  for (const {a, b, r} of standing(plan)) {
    const [x0, x1, z0, z1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])], grow = r + reach, cell = (v, o) => Math.min(size - 1, Math.max(0, Math.floor((v - o) / step))), dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1;
    for (let j = cell(z0 - grow, top); j <= cell(z1 + grow, top); j++) for (let i = cell(x0 - grow, left); i <= cell(x1 + grow, left); i++) {
      const x = left + (i + .5) * step - a[0], z = top + (j + .5) * step - a[1], t = Math.min(1, Math.max(0, (x * dx + z * dz) / l)), away = Math.hypot(x - dx * t, z - dz * t) - r, k = (j * size + i) * 4 + 2;
      if (away < reach) bytes[k] = Math.min(bytes[k], Math.max(0, Math.round(255 * away / reach)));
    }
  }
  return {bytes, size, box: [left, top, left + side, top + side]};
}

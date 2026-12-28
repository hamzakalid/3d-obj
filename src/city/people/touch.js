// Light people whose arms know how thick the body is: forearms and hands stay out of trunk and thighs, and a hand that rests in the lap of somebody who sits lies on
// the thigh, palm down. The shape is worked out once for each figure from its finest mesh; the reach of an arm is a few hundred sums. No three.js here.
import {AT, N, PARTS} from './bones.js';

const SLICE = .025, RAYS = 24, FADE = .05; // metres between two cross-sections, directions round a bone, and how softly a part ends at both ends
const GIVE = .004, LAID = .003, MOST = .16; // how far flesh and cloth yield to an arm, and to a hand that lies there; deeper than this nothing is believed
const PASSES = 5, BENT = 1.45; // radians that thighs are raised by in the second shape, that of somebody who sits
const BOX = 2.4, LOW = [-1.2, -.1, -1.2]; // see bake.js
const CORE = ['hips', 'spine_1', 'spine_2', 'spine_3', 'left_leg', 'right_leg', 'head'], THIGH = 4, HEAD = 6;
const ALONG = [.02, .3, .6, .88]; // of the forearm, from the elbow to the wrist: balls that must stay outside
const NO_PART = 255, PIECE = new Uint8Array(N).fill(NO_PART); CORE.forEach((b, i) => { PIECE[AT[b]] = i; });
const SIDES = ['left', 'right'].map((s, i) => ({upper: AT[`${s}_arm`], fore: AT[`${s}_elbow`], hand: AT[`${s}_hand`], leg: AT[`${s}_leg`], knee: AT[`${s}_knee`], thigh: THIGH + i, out: i ? -1 : 1}));
const SHOULDER = [AT.left_shoulder, AT.right_shoulder];
export const ARMS = 25; // six turns, and whether they are of use yet
const WANTED = Uint8Array.from({length: N}, (_, b) => (PIECE[b] !== NO_PART || SIDES.some(s => b === s.fore || b === s.hand) ? 1 : 0));
const ENDS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1])];
const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Points spread evenly over all triangles, `step` apart, with the bone that holds each: see(x, y, z, bone, part, how much of 255 the shoulders and upper arms hold). seated: thighs raised, everything told in the frame of its bone. */
function spread({position, skinIndex, skinWeight, look, index}, rest, step, seated, see) {
  const n = position.length / 4, P = new Float32Array(n * 3), sum = new Float32Array(N), legs = SIDES.map(o => new Set([o.leg, o.knee, o.knee + 1, o.knee + 2])), s = Math.sin(BENT), c = Math.cos(BENT);
  for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) P[v * 3 + k] = position[v * 4 + k] / 65535 * BOX + LOW[k];
  if (seated) for (let v = 0; v < n; v++) {
    let x = 0, y = 0, z = 0;
    for (let k = v * 4; k < v * 4 + 4; k++) {
      const w = skinWeight[k] / 255, b = skinIndex[k], side = legs[0].has(b) ? SIDES[0] : legs[1].has(b) ? SIDES[1] : null; if (!w) continue;
      if (!side) { x += w * P[v * 3]; y += w * P[v * 3 + 1]; z += w * P[v * 3 + 2]; continue; }
      const h = side.leg * 3, g = side.knee * 3, turns = b === side.leg, dy = (turns ? P[v * 3 + 1] : rest[g + 1]) - rest[h + 1], dz = (turns ? P[v * 3 + 2] : rest[g + 2]) - rest[h + 2]; // shins only go along
      x += w * P[v * 3]; y += w * (rest[h + 1] + dy * c + dz * s + (turns ? 0 : P[v * 3 + 1] - rest[g + 1])); z += w * (rest[h + 2] - dy * s + dz * c + (turns ? 0 : P[v * 3 + 2] - rest[g + 2]));
    }
    P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z;
  }
  // Which bone holds a vertex most, and how much of it the shoulders and upper arms hold.
  const main = new Uint8Array(n), sleeve = new Uint16Array(n);
  for (let v = 0; v < n; v++) { sum.fill(0); let best = skinIndex[v * 4]; for (let k = v * 4; k < v * 4 + 4; k++) sum[skinIndex[k]] += skinWeight[k]; for (let k = v * 4; k < v * 4 + 4; k++) if (sum[skinIndex[k]] > sum[best]) best = skinIndex[k]; main[v] = best; sleeve[v] = sum[SIDES[0].upper] + sum[SIDES[1].upper] + sum[SHOULDER[0]] + sum[SHOULDER[1]]; }
  const long = (p, q) => Math.sqrt((P[p] - P[q]) ** 2 + (P[p + 1] - P[q + 1]) ** 2 + (P[p + 2] - P[q + 2]) ** 2);
  for (let i = 0; i < index.length; i += 3) {
    const v0 = index[i], v1 = index[i + 1], v2 = index[i + 2], part = look[v0 * 4]; if (part === PARTS.hair || !(WANTED[main[v0]] || WANTED[main[v1]] || WANTED[main[v2]])) continue;
    const a = v0 * 3, b = v1 * 3, d = v2 * 3, m = Math.min(24, Math.ceil(Math.max(long(a, b), long(b, d), long(d, a)) / step));
    for (let u = 0; u <= m; u++) for (let w = 0; w <= m - u; w++) {
      const f = u / m, g = w / m, h = 1 - f - g, v = f >= g && f >= h ? v0 : g >= h ? v1 : v2, bone = main[v]; if (!WANTED[bone]) continue; // a point goes with the corner it is nearest to
      let x = f * P[a] + g * P[b] + h * P[d], y = f * P[a + 1] + g * P[b + 1] + h * P[d + 1], z = f * P[a + 2] + g * P[b + 2] + h * P[d + 2];
      if (seated && (bone === SIDES[0].leg || bone === SIDES[1].leg)) { const o = bone * 3, dy = y - rest[o + 1], dz = z - rest[o + 2]; y = rest[o + 1] + dy * c - dz * s; z = rest[o + 2] + dy * s + dz * c; }
      see(x, y, z, bone, part, sleeve[v]);
    }
  }
}

/** Cells that no point fell into take the mean of their neighbours. */
function closed(radius, count) {
  for (let pass = 0; pass < 4; pass++) {
    const from = radius.slice();
    for (let r = 0; r < count; r++) for (let k = 0; k < RAYS; k++) {
      if (from[r * RAYS + k]) continue;
      let sum = 0, n = 0;
      for (const i of [r * RAYS + (k + 1) % RAYS, r * RAYS + (k + RAYS - 1) % RAYS, (r - 1) * RAYS + k, (r + 1) * RAYS + k]) if (from[i]) { sum += from[i]; n++; }
      if (n) radius[r * RAYS + k] = sum / n;
    }
  }
  return radius;
}

/**
 * How thick a figure ({levels: [finest, ...], rest}) is: for trunk, thighs and head the way from the bone to the outside by height and direction, once for legs that
 * stand and once for legs that sit; for each forearm balls along the bone; for each hand the outermost points, where its fingers go and where its palm looks.
 */
export function shapeOf({levels: [mesh], rest}) {
  const core = CORE.map((name, i) => { const b = AT[name], next = i === THIGH ? SIDES[0].knee : i === THIGH + 1 ? SIDES[1].knee : -1, long = next < 0 ? 1 : rest[next * 3 + 1] - rest[b * 3 + 1];
    return {bone: b, low: 9, high: -9, y: rest[b * 3 + 1], x: rest[b * 3] * (next < 0 ? 0 : 1), z: rest[b * 3 + 2], dx: next < 0 ? 0 : (rest[next * 3] - rest[b * 3]) / long, dz: next < 0 ? 0 : (rest[next * 3 + 2] - rest[b * 3 + 2]) / long}; });
  const arms = SIDES.map(() => ({fore: ALONG.map(() => []), hand: [], cloth: []})), seen = [[], []];
  for (const seated of [0, 1]) spread(mesh, rest, .02, seated, (x, y, z, bone, part, sleeve) => {
    const p = PIECE[bone];
    // Sleeves and scarves that hang from the shoulders go with the arm: the chest is no wider than where the arms begin.
    if (p !== NO_PART) { if (p === HEAD ? part !== PARTS.skin : sleeve > 50) return; if (p === 2 || p === 3) { const most = Math.abs(rest[SIDES[0].upper * 3]) + (p === 2 ? .03 : -.005); x = Math.max(-most, Math.min(most, x)); } const c = core[p]; if (y < c.low) c.low = y; if (y > c.high) c.high = y; seen[seated].push(p, x, y, z); return; }
    const i = seated ? -1 : SIDES.findIndex(s => s.fore === bone || s.hand === bone); if (i < 0) return;
    const e = SIDES[i].fore * 3, h = SIDES[i].hand * 3;
    if (bone === SIDES[i].hand) { arms[i][part === PARTS.skin ? 'hand' : 'cloth'].push([x - rest[h], y - rest[h + 1], z - rest[h + 2]]); return; }
    const a = [rest[h] - rest[e], rest[h + 1] - rest[e + 1], rest[h + 2] - rest[e + 2]], d = [x - rest[e], y - rest[e + 1], z - rest[e + 2]], l2 = a[0] * a[0] + a[1] * a[1] + a[2] * a[2], t = (a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) / l2;
    ALONG.forEach((at, k) => { if (Math.abs(t - at) < .16) arms[i].fore[k].push(Math.hypot(d[0] - a[0] * t, d[1] - a[1] * t, d[2] - a[2] * t)); });
  });
  for (const c of core) { c.count = Math.max(2, Math.ceil((c.high - c.low) / SLICE) + 1); c.radius = [new Float32Array(c.count * RAYS), new Float32Array(c.count * RAYS)]; }
  seen.forEach((list, seated) => { for (let i = 0; i < list.length; i += 4) {
    const c = core[list[i]], y = list[i + 2], x = list[i + 1] - c.x - c.dx * (y - c.y), z = list[i + 3] - c.z - c.dz * (y - c.y), o = Math.round((y - c.low) / SLICE) * RAYS + Math.round((Math.atan2(x, z) / Math.PI + 1) * RAYS / 2) % RAYS;
    c.radius[seated][o] = Math.max(c.radius[seated][o], Math.sqrt(x * x + z * z));
  } });
  for (const c of core) { c.ox = rest[c.bone * 3] - c.x; [c.stand, c.sits] = c.radius.map(r => closed(r, c.count)); delete c.radius; c.wide = Math.max(...c.stand, ...c.sits); c.reach = (Math.hypot((c.high - c.low) / 2, c.wide) + .1) ** 2; }
  return {core, rest, arms: SIDES.map(({upper, fore, hand}, i) => {
    const bone = (a, b) => [0, 1, 2].map(k => rest[b * 3 + k] - rest[a * 3 + k]), a = bone(fore, hand), balls = [], thick = arms[i].fore.map(l => { l.sort((x, y) => x - y); return l.length ? l[Math.floor(l.length * .6)] : .035; });
    ALONG.forEach((t, k) => balls.push(a[0] * t, a[1] * t, a[2] * t, thick[k]));
    return {a: Math.hypot(...bone(upper, fore)), b: Math.hypot(...a), axis: a.map(x => x / Math.hypot(...a)), balls: Float32Array.from(balls), ...handOf(arms[i].hand.length ? arms[i].hand : arms[i].cloth, a, i ? -1 : 1, arms[i].cloth)};
  })};
}

/** Of the points of a hand, told from its joint: the outermost ones, the way the fingers go, and the way the palm looks, so that heel and finger tips lie in one plane. */
function handOf(points, along, side, cuff) {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); }, less = (a, b, t) => a.map((x, k) => x - b[k] * t), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  if (!points.length) points = [[0, 0, 0], along.map(x => x / Math.hypot(...along) * .12)];
  if (points.length > 600) { const each = Math.ceil(points.length / 600); points = points.filter((_, i) => i % each === 0); }
  const far = Math.max(...points.map(p => Math.hypot(...p))), mean = list => list.reduce((s, p) => s.map((x, k) => x + p[k] / list.length), [0, 0, 0]);
  const finger = unit(mean(points.filter(p => Math.hypot(...p) > far * .72))), want = unit([finger[1] * side, -finger[0] * side, 0]);
  // The thumb is in front while the arms hang, so the palm looks inwards and down; just where to tells the thin way through the knuckles.
  const u = unit(cross(finger, Math.abs(finger[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), v = cross(finger, u), flat = points.filter(p => { const t = dot(p, finger) / far; return t > .35 && t < .8; }); let palm = want, least = 9;
  for (let k = 0; k < 36; k++) { const t = k * Math.PI / 36, d = u.map((x, j) => x * Math.cos(t) + v[j] * Math.sin(t)), all = flat.map(p => dot(p, d)), wide = Math.max(...all) - Math.min(...all); if (wide < least && Math.abs(dot(d, want)) > .8) { least = wide; palm = d; } }
  if (dot(palm, want) < 0) palm = palm.map(x => -x);
  const reach = (from, to, d) => points.reduce((m, p) => { const t = dot(p, finger) / far; return t >= from && t <= to ? Math.max(m, dot(p, d)) : m; }, -9), slope = (reach(.7, 1, palm) - reach(.05, .4, palm)) / (far * .62), lies = unit(less(palm, finger, slope)), goes = unit(less(finger, lies, dot(finger, lies)));
  // A narrow cuff counts too, but may be pressed in by a centimetre; wide sleeves of robes lie down by themselves.
  points = points.concat(cuff.flatMap(p => { const o = less(p, finger, dot(p, finger)), far = Math.hypot(...o); return far > .012 && far < .055 ? [p.map((x, k) => x - o[k] / far * .01)] : []; }));
  const hull = [], used = new Set();
  for (const d of ENDS) { let best = points[0], most = -9; for (const p of points) { const r = dot(p, d); if (r > most) { most = r; best = p; } } if (!used.has(best)) { used.add(best); hull.push(...best); } }
  // The side that lies on something has its own points: along the palm, from the heel to the tips.
  for (const at of [.15, .4, .65, .9]) { let best = null, most = -9; for (const p of points) if (Math.abs(dot(p, finger) / far - at) < .13 && dot(p, lies) > most) { most = dot(p, lies); best = p; } if (best && !used.has(best)) { used.add(best); hull.push(...best); } }
  return {hull: Float32Array.from(hull), goes, palm: lies, middle: far * .5};
}

// What is being worked on: turns and places of all bones as poseInto() has them, and the shape.
let W, P, shape, eased = null, ease = 1, raised = 0, bench = -9, seat = 0;
const RAISED = new Float32Array(CORE.length), MIDDLE = new Float32Array(CORE.length * 3), TURN = new Float32Array(CORE.length * 9), OUT = new Float32Array(3), WAY = new Float32Array(3), V = new Float32Array(3), S = new Float32Array(3), E = new Float32Array(3), H = new Float32Array(3), PUSH = new Float32Array(3), LIFT = new Float32Array(3), GOAL = new Float32Array(3), UP = new Float32Array(3);
const QU = new Float32Array(4), QF = new Float32Array(4), QH = new Float32Array(4), QT = new Float32Array(4), QR = new Float32Array(4), QC = new Float32Array(4), M9 = new Float32Array(9);

/** out = the vector (x, y, z) turned by the quaternion at q[o]. */
function turned(out, q, o, x, y, z) {
  const ax = q[o], ay = q[o + 1], az = q[o + 2], w = q[o + 3], tx = 2 * (ay * z - az * y), ty = 2 * (az * x - ax * z), tz = 2 * (ax * y - ay * x);
  out[0] = x + w * tx + ay * tz - az * ty; out[1] = y + w * ty + az * tx - ax * tz; out[2] = z + w * tz + ax * ty - ay * tx;
}
/** out = a * b at the places given. */
function times(out, a, i, b, j) {
  const ax = a[i], ay = a[i + 1], az = a[i + 2], aw = a[i + 3], bx = b[j], by = b[j + 1], bz = b[j + 2], bw = b[j + 3];
  out[0] = aw * bx + ax * bw + ay * bz - az * by; out[1] = aw * by - ax * bz + ay * bw + az * bx; out[2] = aw * bz + ax * by - ay * bx + az * bw; out[3] = aw * bw - ax * bx - ay * by - az * bz;
}
/** out = the shortest turn from one direction to another; neither need be of length one. */
function between(out, ax, ay, az, bx, by, bz) {
  const l = Math.sqrt((ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz)) || 1; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, w = l + ax * bx + ay * by + az * bz;
  const n = 1 / (Math.sqrt(x * x + y * y + z * z + w * w) || 1); out[0] = x * n; out[1] = y * n; out[2] = z * n; out[3] = w * n;
}
/** a becomes a mix of a and b[at], by t. */
function mixed(a, b, at, t) {
  const s = a[0] * b[at] + a[1] * b[at + 1] + a[2] * b[at + 2] + a[3] * b[at + 3] < 0 ? -t : t; let l = 0;
  for (let k = 0; k < 4; k++) { a[k] = a[k] * (1 - t) + b[at + k] * s; l += a[k] * a[k]; }
  l = 1 / Math.sqrt(l || 1); for (let k = 0; k < 4; k++) a[k] *= l;
}

/** How each part is turned now, and where its middle is: most questions are answered by how far that is away. */
function middles() {
  for (let i = 0; i < CORE.length; i++) {
    const c = shape.core[i], b = c.bone, o = b * 4, m = i * 9, x = W[o], y = W[o + 1], z = W[o + 2], w = W[o + 3], up = (c.low + c.high) / 2 - c.y, out = c.dx * up - c.ox, ahead = c.dz * up;
    TURN[m] = 1 - 2 * (y * y + z * z); TURN[m + 1] = 2 * (x * y - w * z); TURN[m + 2] = 2 * (x * z + w * y); TURN[m + 3] = 2 * (x * y + w * z); TURN[m + 4] = 1 - 2 * (x * x + z * z); TURN[m + 5] = 2 * (y * z - w * x); TURN[m + 6] = 2 * (x * z - w * y); TURN[m + 7] = 2 * (y * z + w * x); TURN[m + 8] = 1 - 2 * (x * x + y * y);
    for (let k = 0; k < 3; k++) MIDDLE[i * 3 + k] = P[b * 3 + k] + TURN[m + k * 3] * out + TURN[m + k * 3 + 1] * up + TURN[m + k * 3 + 2] * ahead;
  }
}

/** Metres that a ball lies inside of one part of the body (below zero: outside of it); the way out is left in OUT. */
function inside(i, x, y, z, thick) {
  const c = shape.core[i], ax = x - MIDDLE[i * 3], ay = y - MIDDLE[i * 3 + 1], az = z - MIDDLE[i * 3 + 2]; if (ax * ax + ay * ay + az * az > c.reach) return -1;
  const m = i * 9, b = c.bone * 3, dx = x - P[b], dy = y - P[b + 1], dz = z - P[b + 2], ly = TURN[m + 1] * dx + TURN[m + 4] * dy + TURN[m + 7] * dz + c.y, row = (ly - c.low) / SLICE, past = Math.max(-row, row - c.count + 1, 0) * SLICE;
  if (past >= FADE) return -1;
  const lx = TURN[m] * dx + TURN[m + 3] * dy + TURN[m + 6] * dz + c.ox - c.dx * (ly - c.y), lz = TURN[m + 2] * dx + TURN[m + 5] * dy + TURN[m + 8] * dz - c.dz * (ly - c.y), far = Math.sqrt(lx * lx + lz * lz);
  if (far > c.wide + .1 || far < .004) return -1;
  const r = Math.max(0, Math.min(c.count - 1.001, row)), r0 = Math.floor(r), u = r - r0, k = (Math.atan2(lx, lz) / Math.PI + 1) * RAYS / 2, f = Math.floor(k), v = k - f, a = r0 * RAYS + f % RAYS, d = r0 * RAYS + (f + 1) % RAYS;
  const {stand, sits} = c, up = RAISED[i], wide = (((stand[a] * (1 - v) + stand[d] * v) * (1 - u) + (stand[a + RAYS] * (1 - v) + stand[d + RAYS] * v) * u) * (1 - up) + ((sits[a] * (1 - v) + sits[d] * v) * (1 - u) + (sits[a + RAYS] * (1 - v) + sits[d + RAYS] * v) * u) * up);
  if (wide < .01) return -1;
  const deep = wide + thick - far; if (deep <= 0) return deep;
  for (let k = 0; k < 3; k++) OUT[k] = (TURN[m + k * 3] * lx + TURN[m + k * 3 + 2] * lz) / far;
  return deep * (1 - past / FADE);
}

/** The same for the whole body and the seat below it: metres, never below zero; the way out is left in WAY, weighted by how deep the ball is in each part. thigh: how much thighs count. */
function depth(x, y, z, thick, thigh, own) {
  let most = 0, sum = 0; WAY[0] = WAY[1] = WAY[2] = 0;
  for (let i = 0; i < CORE.length; i++) {
    const deep = Math.min(MOST, inside(i, x, y, z, thick - GIVE)) * (i === own ? thigh : 1); if (deep <= 0) continue;
    if (deep > most) most = deep;
    sum += deep; for (let k = 0; k < 3; k++) WAY[k] += OUT[k] * deep;
  }
  if (seat > 0) { // a hand beside the hips lies on the seat
    const deep = (bench + thick - y) * seat * (1 - smooth(Math.abs(x - P[0]), .34, .44)) * (1 - smooth(z - P[2], .24, .34)); if (deep > 0) { if (deep > most) most = deep; sum += deep; WAY[1] += deep; }
  }
  if (sum) for (let k = 0; k < 3; k++) WAY[k] /= sum;
  return most;
}

/**
 * Moves the arms in the pose W (turns, 4 numbers a bone) and P (places, 3 a bone), told in the frame of the person, out of the body of `form`.
 * much 0..1: how much of it is done; sits 0..1: whether hands that are near a thigh lie down on it; high: where the top of the seat is in that frame, or null;
 * left, right 0..1: how free each arm is of something else to do; kept: ARMS numbers of this person, zeros at first, for arms that never jump; dt: seconds since the last time.
 */
export function touch(w, p, form, much, sits, high, left = 1, right = 1, kept = null, dt = 0) {
  W = w; P = p; shape = form; raised = 0; eased = kept; ease = kept?.[ARMS - 1] ? 1 - Math.exp(-15 * dt) : 1;
  for (let i = 0; i < 2; i++) { const {leg, knee, thigh} = SIDES[i], x = P[knee * 3] - P[leg * 3], y = P[knee * 3 + 1] - P[leg * 3 + 1], z = P[knee * 3 + 2] - P[leg * 3 + 2]; raised += RAISED[thigh] = 1 - smooth(-y / Math.sqrt(x * x + y * y + z * z), .3, .85); }
  RAISED[0] = RAISED[1] = RAISED[2] = RAISED[3] = raised / 2; seat = high === null ? 0 : sits; bench = high ?? -9; middles();
  one(0, much, sits * left); one(1, much, sits * right);
  if (kept) kept[ARMS - 1] = 1;
}

function one(i, much, sits) {
  const {upper, fore, hand, leg, knee, thigh, out} = SIDES[i], arm = shape.arms[i], {a, b, balls, hull, goes, palm, middle, axis} = arm, u3 = upper * 3, f3 = fore * 3, h3 = hand * 3, l3 = leg * 3, sx = P[u3], sy = P[u3 + 1], sz = P[u3 + 2];
  // Where the hand would lie: on the upper side of the thigh, not too near to the belly, fingers forwards and a little inwards.
  let rest = 0, nx = 0, ny = 1, nz = 0;
  for (let k = 0; k < 4; k++) QT[k] = W[hand * 4 + k];
  S[0] = sx; S[1] = sy; S[2] = sz; E[0] = P[f3]; E[1] = P[f3 + 1]; E[2] = P[f3 + 2]; H[0] = P[h3]; H[1] = P[h3 + 1]; H[2] = P[h3 + 2];
  if (sits > .001) {
    let dx = P[knee * 3] - P[l3], dy = P[knee * 3 + 1] - P[l3 + 1], dz = P[knee * 3 + 2] - P[l3 + 2]; const long = Math.sqrt(dx * dx + dy * dy + dz * dz); dx /= long; dy /= long; dz /= long;
    let ux = -dy * dx, uy = 1 - dy * dy, uz = -dy * dz; const ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1; ux /= ul; uy /= ul; uz /= ul; // upwards from the thigh
    const ox = (uy * dz - uz * dy) * out, oy = (uz * dx - ux * dz) * out, oz = (ux * dy - uy * dx) * out; // to the outer side
    turned(V, W, hand * 4, goes[0], goes[1], goes[2]);
    const mx = H[0] + V[0] * middle - P[l3], my = H[1] + V[1] * middle - P[l3 + 1], mz = H[2] + V[2] * middle - P[l3 + 2], t = mx * dx + my * dy + mz * dz, s = mx * ox + my * oy + mz * oz, r = mx * ux + my * uy + mz * uz;
    rest = sits * (1 - smooth(r, .15, .22)) * (1 - smooth(Math.abs(s), .2, .3)) * smooth(ul, .3, .7);
    if (rest > .001) {
      const at = long * (.56 + .22 * Math.tanh((t / long - .56) / .3)), across = .028 * Math.tanh(s / .08), sin = across / .085, cos = Math.sqrt(1 - sin * sin);
      nx = ux * cos + ox * sin; ny = uy * cos + oy * sin; nz = uz * cos + oz * sin;
      const go = V[0] * dx + V[1] * dy + V[2] * dz, in_ = -(V[0] * ox + V[1] * oy + V[2] * oz); let fx = dx * (.75 + .4 * go) - ox * (.22 + .3 * in_), fy = dy * (.75 + .4 * go) - oy * (.22 + .3 * in_), fz = dz * (.75 + .4 * go) - oz * (.22 + .3 * in_);
      const dot = fx * nx + fy * ny + fz * nz; fx -= nx * dot; fy -= ny * dot; fz -= nz * dot; const fl = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1; fx /= fl; fy /= fl; fz /= fl;
      facing(QR, goes, palm, fx, fy, fz, -nx, -ny, -nz);
      mixed(QT, QR, 0, rest);
      GOAL[0] = P[l3] + dx * at + ox * across + nx * .09 - fx * middle; GOAL[1] = P[l3 + 1] + dy * at + oy * across + ny * .09 - fy * middle; GOAL[2] = P[l3 + 2] + dz * at + oz * across + nz * .09 - fz * middle;
      for (let k = 0; k < 3; k++) H[k] += (GOAL[k] - H[k]) * rest;
      lies(hull, H, thigh, nx, ny, nz, rest);
    }
  }
  // Which way the elbow stands off the line from shoulder to wrist; whoever rests lets it hang outwards and back.
  UP[0] = E[0] - sx + out * .05 * rest; UP[1] = E[1] - sy; UP[2] = E[2] - sz - .05 * rest;
  bend(sx, sy, sz, a, b);
  // A bent arm reaches further by opening the elbow, a hanging one swings out as it is.
  const long = Math.sqrt((H[0] - sx) ** 2 + (H[1] - sy) ** 2 + (H[2] - sz) ** 2), corner = (a * a + b * b - long * long) / (2 * a * b), swings = (1 - smooth(Math.sqrt(Math.max(0, 1 - corner * corner)), .4, .85)) * (corner < 0 ? 1 : 0) * (1 - rest);
  for (let pass = 0; pass < PASSES; pass++) {
    PUSH[0] = PUSH[1] = PUSH[2] = LIFT[0] = LIFT[1] = LIFT[2] = 0;
    let sum = 0, most = 0, lifted = 0;
    fold(QF, fore, f3, h3, H, E);
    for (let k = 0; k < balls.length; k += 4) {
      turned(V, QF, 0, balls[k], balls[k + 1], balls[k + 2]);
      const deep = depth(E[0] + V[0], E[1] + V[1], E[2] + V[2], balls[k + 3], 1, thigh), near = 1 - ALONG[k / 4]; if (!deep) continue;
      if (deep > most) most = deep;
      sum += deep * (1 - near); lifted += deep * near;
      for (let j = 0; j < 3; j++) { PUSH[j] += WAY[j] * deep * deep * (1 - near); LIFT[j] += WAY[j] * deep * deep * near; }
    }
    for (let k = 0; k < hull.length; k += 3) {
      turned(V, QT, 0, hull[k], hull[k + 1], hull[k + 2]);
      const deep = depth(H[0] + V[0], H[1] + V[1], H[2] + V[2], 0, 1 - rest, thigh); if (!deep) continue;
      if (deep > most) most = deep;
      sum += deep; for (let j = 0; j < 3; j++) PUSH[j] += WAY[j] * deep * deep;
    }
    if (most < .0008) break;
    // A mean and not the single deepest point, which would change from one frame to the next.
    if (sum) for (let j = 0; j < 3; j++) H[j] += PUSH[j] * 1.35 / sum;
    if (lifted) {
      const straight = 1 - smooth(Math.sqrt(UP[0] * UP[0] + UP[1] * UP[1] + UP[2] * UP[2]), .04, .12);
      for (let j = 0; j < 3; j++) { const by = LIFT[j] * 1.35 / lifted; UP[j] += by * 1.6; H[j] += by * 1.5 * straight * (1 - rest); }
    }
    if (swings) { const l = 1 + swings * (long / Math.sqrt((H[0] - sx) ** 2 + (H[1] - sy) ** 2 + (H[2] - sz) ** 2) - 1); H[0] = sx + (H[0] - sx) * l; H[1] = sy + (H[1] - sy) * l; H[2] = sz + (H[2] - sz) * l; }
    if (rest > .001) lies(hull, H, thigh, nx, ny, nz, rest);
    bend(sx, sy, sz, a, b);
  }
  // From places back to turns: each bone by the shortest way, and the forearm takes half of what the hand is rolled more than before.
  fold(QU, upper, u3, f3, E, S); fold(QF, fore, f3, h3, H, E);
  const roll = roller(W, fore * 4, W, hand * 4, axis), now = roller(QF, 0, QT, 0, axis); let more = now - roll; more -= 2 * Math.PI * Math.round(more / (2 * Math.PI)); more /= 2;
  const s = Math.sin(more / 2); QR[0] = axis[0] * s; QR[1] = axis[1] * s; QR[2] = axis[2] * s; QR[3] = Math.cos(more / 2); times(QH, QF, 0, QR, 0); QF.set(QH);
  if (eased) { const o = i * 12; follow(QU, upper * 4, o); follow(QF, fore * 4, o + 4); follow(QT, hand * 4, o + 8); }
  if (much < 1) { mixed(QU, W, upper * 4, 1 - much); mixed(QF, W, fore * 4, 1 - much); mixed(QT, W, hand * 4, 1 - much); }
  W.set(QU, upper * 4); W.set(QF, fore * 4); W.set(QT, hand * 4);
  const r = shape.rest;
  turned(V, W, upper * 4, r[f3] - r[u3], r[f3 + 1] - r[u3 + 1], r[f3 + 2] - r[u3 + 2]); for (let k = 0; k < 3; k++) P[f3 + k] = P[u3 + k] + V[k];
  turned(V, W, fore * 4, r[h3] - r[f3], r[h3 + 1] - r[f3 + 1], r[h3 + 2] - r[f3 + 2]); for (let k = 0; k < 3; k++) P[h3 + k] = P[f3 + k] + V[k];
}

/** What an arm is turned by against the movement goes softly from one frame to the next: where a wide robe gives two ways out, a hand would jump from one to the other. */
function follow(q, at, o) {
  QC[0] = -W[at]; QC[1] = -W[at + 1]; QC[2] = -W[at + 2]; QC[3] = W[at + 3]; times(QR, q, 0, QC, 0);
  if (ease < 1) { for (let k = 0; k < 4; k++) QC[k] = eased[o + k]; mixed(QC, QR, 0, ease); } else QC.set(QR);
  for (let k = 0; k < 4; k++) eased[o + k] = QC[k];
  times(q, QC, 0, W, at);
}
/** Moves the hand along (nx, ny, nz) until its deepest point just touches the thigh: down when it floats, up when it is in it. */
function lies(hull, H, thigh, nx, ny, nz, rest) {
  for (let pass = 0; pass < 2; pass++) {
    let deep = -1;
    for (let k = 0; k < hull.length; k += 3) { turned(V, QT, 0, hull[k], hull[k + 1], hull[k + 2]); const d = inside(thigh, H[0] + V[0], H[1] + V[1], H[2] + V[2], -LAID); if (d > deep) deep = d; }
    if (deep <= -1) return;
    const by = Math.max(-.12, Math.min(.12, deep)) * rest; H[0] += nx * by; H[1] += ny * by; H[2] += nz * by;
  }
}
/** The elbow for the wrist in H, on the side where UP points to; UP becomes the way from the line between shoulder and wrist to it. */
function bend(sx, sy, sz, a, b) {
  let x = H[0] - sx, y = H[1] - sy, z = H[2] - sz; const now = Math.sqrt(x * x + y * y + z * z) || 1, want = Math.min(.996 * (a + b), Math.max(Math.abs(a - b) + .03, now)); x /= now; y /= now; z /= now;
  H[0] = sx + x * want; H[1] = sy + y * want; H[2] = sz + z * want;
  const t = (a * a + want * want - b * b) / (2 * want), high = Math.sqrt(Math.max(0, a * a - t * t)), d = UP[0] * x + UP[1] * y + UP[2] * z; UP[0] -= x * d; UP[1] -= y * d; UP[2] -= z * d;
  const l = Math.sqrt(UP[0] * UP[0] + UP[1] * UP[1] + UP[2] * UP[2]) || 1; for (let k = 0; k < 3; k++) UP[k] *= high / l;
  E[0] = sx + x * t + UP[0]; E[1] = sy + y * t + UP[1]; E[2] = sz + z * t + UP[2];
}
/** out = how bone `b` is turned when it goes from `from` to `to`, by the shortest way from how it was (its joints stand at P[i] and P[j]). */
function fold(out, b, i, j, to, from) { between(QR, P[j] - P[i], P[j + 1] - P[i + 1], P[j + 2] - P[i + 2], to[0] - from[0], to[1] - from[1], to[2] - from[2]); times(out, QR, 0, W, b * 4); }
/** Radians that turn b is rolled about `axis` against turn a. */
function roller(a, i, b, j, axis) {
  const x = -a[i], y = -a[i + 1], z = -a[i + 2], w = a[i + 3], bx = b[j], by = b[j + 1], bz = b[j + 2], bw = b[j + 3];
  return 2 * Math.atan2((w * bx + x * bw + y * bz - z * by) * axis[0] + (w * by - x * bz + y * bw + z * bx) * axis[1] + (w * bz + x * by - y * bx + z * bw) * axis[2], w * bw - x * bx - y * by - z * bz);
}
/** out = the turn that brings the directions f and m (at right angles) to (ax, ay, az) and (bx, by, bz). */
function facing(out, f, m, ax, ay, az, bx, by, bz) {
  const gx = f[1] * m[2] - f[2] * m[1], gy = f[2] * m[0] - f[0] * m[2], gz = f[0] * m[1] - f[1] * m[0], cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
  M9[0] = ax * f[0] + bx * m[0] + cx * gx; M9[1] = ax * f[1] + bx * m[1] + cx * gy; M9[2] = ax * f[2] + bx * m[2] + cx * gz;
  M9[3] = ay * f[0] + by * m[0] + cy * gx; M9[4] = ay * f[1] + by * m[1] + cy * gy; M9[5] = ay * f[2] + by * m[2] + cy * gz;
  M9[6] = az * f[0] + bz * m[0] + cz * gx; M9[7] = az * f[1] + bz * m[1] + cz * gy; M9[8] = az * f[2] + bz * m[2] + cz * gz;
  const a = M9[0], b = M9[1], c = M9[2], d = M9[3], e = M9[4], g = M9[5], h = M9[6], i = M9[7], j = M9[8], t = a + e + j; let x, y, z, w;
  if (t > 0) { const s = 2 * Math.sqrt(t + 1); w = s / 4; x = (i - g) / s; y = (c - h) / s; z = (d - b) / s; } else if (a > e && a > j) { const s = 2 * Math.sqrt(1 + a - e - j); w = (i - g) / s; x = s / 4; y = (b + d) / s; z = (c + h) / s; } else if (e > j) { const s = 2 * Math.sqrt(1 + e - a - j); w = (c - h) / s; x = (b + d) / s; y = s / 4; z = (g + i) / s; } else { const s = 2 * Math.sqrt(1 + j - a - e); w = (d - b) / s; x = (c + h) / s; y = (g + i) / s; z = s / 4; }
  out[0] = x; out[1] = y; out[2] = z; out[3] = w;
}

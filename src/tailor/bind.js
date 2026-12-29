// Ties cloth that was made on the average body to that body: for each of its points the skin it follows when the body
// has another shape, the bones that move it, and the skin it hides. Sleeves follow arms only, each trouser leg its own leg.
// No three.js here.
import {Cells, SIDES, smoothstep} from './body.js';
import {neighbours} from './mesh.js';

const SPACING = .032, PATCH = 12, WIDTH = .6 * SPACING; // metres between the points of skin that cloth follows; how many of them; how fast the nearer ones count for more
const ARMS = /_arm|elbow|hand|shoulder/;

/** Which cloth lies on which skin: [[a byte for each point of the cloth, a byte for each point of the body], ...]. sleeve, legs: 1 left, -1 right, 0 neither, for each point; skirt: it hangs below the hips, so the insides of the legs do not count. */
function zones(body, P, {sleeve = null, legs = null, skirt = false} = {}) {
  const {V, N, ext, arms, arm, leg, count} = body, n = P.length / 3, rest = new Uint8Array(n).fill(1), out = [];
  for (const [side, sign] of SIDES) {
    const other = side === 'left' ? 'right' : 'left';
    if (sleeve) out.push([Uint8Array.from(sleeve, s => s === sign), Uint8Array.from({length: count}, (_, v) => arm[side][v] || (ext[v] && sign * V[v * 3] > .1 && V[v * 3 + 1] > 1.2))]);
    if (legs) out.push([Uint8Array.from(legs, s => s === sign), Uint8Array.from({length: count}, (_, v) => ext[v] && !arms[v] && !leg[other][v])]);
    for (let i = 0; i < n; i++) if ((sleeve && sleeve[i] === sign) || (legs && legs[i] === sign)) rest[i] = 0;
  }
  const trunk = Uint8Array.from({length: count}, (_, v) => ext[v] && (!arms[v] || V[v * 3 + 1] > 1.3) && !(skirt && V[v * 3 + 1] < body.crotch + .04 && N[v * 3] * Math.sign(V[v * 3]) < .1));
  return [...out, [rest, trunk]].filter(([part]) => part.includes(1));
}

/** Some of the points of the skin in `mask`, roughly SPACING apart, in cells for asking which are near. Kept for each mask. */
function anchorsOf(body, mask) {
  const known = body.anchors ??= new Map(), key = hash(mask);
  if (!known.has(key)) {
    const {V} = body, kept = new Cells(V, [], SPACING), chosen = [];
    for (let v = 0; v < mask.length; v++) {
      if (!mask[v]) continue;
      let free = true;
      kept.near(V[v * 3], V[v * 3 + 1], V[v * 3 + 2], SPACING, () => { free = false; });
      if (!free) continue;
      chosen.push(v);
      const cell = kept.key(...[0, 1, 2].map(c => Math.floor(V[v * 3 + c] / SPACING))), list = kept.map.get(cell);
      if (list) list.push(v); else kept.map.set(cell, [v]);
    }
    known.set(key, new Cells(V, chosen, .06));
  }
  return known.get(key);
}

function hash(mask) {
  let h = 2166136261;
  for (let i = 0; i < mask.length; i++) h = Math.imul(h ^ (mask[i] ? i + 1 : 0), 16777619);
  return `${mask.length}:${h >>> 0}`;
}

/** For each point of the cloth the skin it follows: lists of [point of the body, weight], the weights of each adding up to 1. */
function follow(body, P, parts) {
  const n = P.length / 3, rows = new Array(n);
  for (const [part, mask] of parts) {
    const anchors = anchorsOf(body, mask);
    for (let i = 0; i < n; i++) {
      if (!part[i]) continue;
      let found = [];
      for (let reach = .12; !found.length && reach < 2; reach *= 2) found = anchors.nearest(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], reach, PATCH);
      const last = found.length === PATCH ? Math.exp(-((found.at(-1)[1] / WIDTH) ** 2) / 2) : 0;
      let sum = 0;
      const row = found.map(([v, d]) => { const w = Math.exp(-((d / WIDTH) ** 2) / 2) - last + 1e-9; sum += w; return [v, w]; });
      for (const pair of row) pair[1] /= sum;
      rows[i] = row;
    }
  }
  return rows;
}

/** The k largest of [[index, weight], ...] as weights that add up to 255 * 257. fade: lessened by the first one left out, so that neighbours never differ by a jump. */
function top(row, k, index, weight, at, fade = false) {
  row.sort((a, b) => b[1] - a[1]);
  const left = fade && row.length > k ? row[k][1] : 0, kept = row.slice(0, k).map(([i, w]) => [i, w - left]), sum = kept.reduce((s, [, w]) => s + w, 0) || 1;
  const q = kept.map(([, w]) => Math.round(w / sum * 255));
  q[0] += 255 - q.reduce((a, b) => a + b, 0);
  for (let j = 0; j < k; j++) {
    index[at + j] = (kept[j] ?? kept[0])[0];
    weight[at + j] = (q[j] ?? 0) * 257;
  }
}

/**
 * {bindIndex, bindWeight, skinIndex, skinWeight} of cloth P, F as docs/DATA.md has them. sleeve, legs: for each point 1 left,
 * -1 right, 0 neither; skirt: it hangs around both legs; swing (0 to 1): how much each side of a skirt goes along with its own leg.
 */
export function bind(body, mesh, {sleeve = null, legs = null, skirt = false, swing = 1} = {}) {
  const {P} = mesh, n = P.length / 3, parts = zones(body, P, {sleeve, legs, skirt}), {bones} = body, B = bones.length;
  let rows = follow(body, P, parts);
  if (skirt) { // what hangs from the hips is as wide as the hips ask for
    const hips = body.joint('hips')[1] - .04, Q = Float32Array.from(P, (x, i) => (i % 3 === 1 ? hips + (Math.min(x, hips) - hips) * .1 : x)), high = follow(body, Q, parts);
    rows = rows.map((row, i) => {
      const share = .55 * smoothstep(0, .2, hips - P[i * 3 + 1]) * smoothstep(0, .5, P[i * 3 + 1] + .1), both = new Map();
      for (const [v, w] of row) both.set(v, w * (1 - share));
      for (const [v, w] of high[i]) both.set(v, (both.get(v) ?? 0) + w * share);
      return [...both];
    });
  }
  // the bones of the skin below, evened out along the cloth
  let S = new Float32Array(n * B), T = new Float32Array(n * B);
  const {index, weight} = body.weights, {start, next} = neighbours(mesh);
  rows.forEach((row, i) => { for (const [v, w] of row) for (let k = v * 4; k < v * 4 + 4; k++) S[i * B + index[k]] += w * weight[k] / 65535; });
  for (let round = 0; round < 8; round++) {
    for (let i = 0; i < n; i++) {
      const count = start[i + 1] - start[i];
      for (let b = 0; b < B; b++) {
        let sum = 0;
        for (let k = start[i]; k < start[i + 1]; k++) sum += S[next[k] * B + b];
        T[i * B + b] = count ? .5 * S[i * B + b] + .5 * sum / count : S[i * B + b];
      }
    }
    [S, T] = [T, S];
  }
  if (skirt) sway(body, P, S, swing);
  const links = {bindIndex: new Uint16Array(n * PATCH), bindWeight: new Uint16Array(n * PATCH), skinIndex: new Uint8Array(n * 4), skinWeight: new Uint16Array(n * 4)};
  for (let i = 0; i < n; i++) {
    top(rows[i], PATCH, links.bindIndex, links.bindWeight, i * PATCH);
    const row = [];
    for (let b = 0; b < B; b++) if (S[i * B + b] > 1e-4) row.push([b, S[i * B + b]]);
    top(row, 4, links.skinIndex, links.skinWeight, i * 4, true);
  }
  links.bindIndex.shape = links.bindWeight.shape = [n, PATCH];
  links.skinIndex.shape = links.skinWeight.shape = [n, 4];
  return links;
}

/**
 * Below the hips a skirt swings with both thighs, evenly from one side to the other, and follows the shins. Copied from
 * the legs themselves, its weights would tear at the middle with every step. S: shares of the bones for each point, in place.
 */
function sway(body, P, S, share) {
  const {bones} = body, B = bones.length, n = P.length / 3, hip = body.joint('left_leg')[1], knee = body.joint('left_knee')[1], arms = bones.map(b => ARMS.test(b));
  const at = name => bones.indexOf(name);
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    let held = 0;
    for (let b = 0; b < B; b++) if (arms[b]) held += S[i * B + b];
    const low = held < .3 ? 1 - smoothstep(hip - .15, hip + .03, y) : 0;
    if (!low) continue;
    // in front, cloth falls from the knees of somebody who sits; behind, it goes along with the calf that is lifted with every step
    const left = .5 + (smoothstep(-.18, .18, x) - .5) * share, front = smoothstep(-.12, .12, z), shin = (.85 + .1 * front) * (1 - smoothstep(knee - .12, knee + .1, y));
    for (let b = 0; b < B; b++) S[i * B + b] *= 1 - low;
    for (const [side, part] of [['left', left], ['right', 1 - left]]) {
      S[i * B + at(`${side}_leg`)] += low * part * (1 - shin);
      S[i * B + at(`${side}_knee`)] += low * (part + (.5 - part) * .5 * front) * shin;
    }
  }
}

/** One bit for each point of the body: set where `under` (metres in from the edge of the cloth, over the body) says the cloth hides it for good. */
export function cover(body, under, rim = .025) {
  const out = new Uint8Array(Math.ceil(body.count / 8));
  for (let v = 0; v < body.count; v++) if (body.ext[v] && under[v] > rim) out[v >> 3] |= 1 << (v & 7);
  return out;
}

/** Lifts cloth that dips closer than `gap` metres to the skin right below it. */
export function clear(body, P, gap = .003) {
  const {V, N, cells} = body, out = new Float32Array(P);
  for (let i = 0; i < P.length; i += 3) {
    let best = -1, least = Infinity;
    cells.near(P[i], P[i + 1], P[i + 2], .02, (v, d) => { if (d < least) { least = d; best = v; } });
    if (best < 0) continue;
    const off = (P[i] - V[best * 3]) * N[best * 3] + (P[i + 1] - V[best * 3 + 1]) * N[best * 3 + 1] + (P[i + 2] - V[best * 3 + 2]) * N[best * 3 + 2];
    if (off < gap && off > -.02 && least - off * off < 1.5e-4) for (let c = 0; c < 3; c++) out[i + c] += N[best * 3 + c] * (gap - off);
  }
  return out;
}

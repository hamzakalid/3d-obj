// What a light person wears, layer by layer, before anything is thinned out: which garment lies over which, the hem of a top bends as the trousers below it do,
// and what lies hidden below another layer is left out. No three.js here.
import {compacted} from '../../export/simplify.js';

const EDGE = 1e-4; // so that no ray slips through between two triangles
const CELL = .04, UNDER = .06, HEM = .03, WAIST = .1; // metres: of the grid; how far a layer may stand off the one below; how far from its hem the lower one goes on, and a skirt, which moves another way than the jacket over it
const GAP = .004, SUNK = .012, YIELD = .009; // metres: a layer lies at least that far over the one below, also where it was made to lie up to so far inside it; and what lies below gives way by so much, as pockets and seams would come through once both have fewer triangles
const LAP = [.07, .2]; // metres over the joints of the hips between which a top stops to bend with what is below it
const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The triangles of several meshes in a grid, to ask what a short ray meets first. */
class Sheets {
  constructor(meshes) {
    Object.assign(this, {meshes, cells: new Map(), hit: {t: 0, mesh: 0, at: 0, u: 0, v: 0, front: false}});
    meshes.forEach(({positions: P, indices}, m) => { for (let i = 0; i < indices.length; i += 3) {
      const lo = [0, 1, 2].map(k => Math.floor(Math.min(P[indices[i] * 3 + k], P[indices[i + 1] * 3 + k], P[indices[i + 2] * 3 + k]) / CELL)), hi = [0, 1, 2].map(k => Math.floor(Math.max(P[indices[i] * 3 + k], P[indices[i + 1] * 3 + k], P[indices[i + 2] * 3 + k]) / CELL));
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const key = this.key(x, y, z), list = this.cells.get(key); if (list) list.push(m, i); else this.cells.set(key, [m, i]); }
    } });
  }
  key(x, y, z) { return ((x + 128) * 256 + y + 128) * 256 + z + 128; }

  /** The first triangle on the way from (x, y, z) along d, at most `far` away and not of mesh `own`: {t, mesh, at, u, v, front: met from its outer side}, or null. */
  first(x, y, z, d, far, own, may = null) {
    const {meshes, cells, hit} = this; let best = far, found = false; const seen = [];
    for (let s = 0; s <= far + CELL / 2; s += CELL / 2) {
      const key = this.key(Math.floor((x + d[0] * Math.min(s, far)) / CELL), Math.floor((y + d[1] * Math.min(s, far)) / CELL), Math.floor((z + d[2] * Math.min(s, far)) / CELL)); if (seen.includes(key)) continue; seen.push(key);
      const list = cells.get(key); if (!list) continue;
      for (let n = 0; n < list.length; n += 2) {
        const m = list[n], i = list[n + 1]; if (m === own || may && !may(m)) continue;
        const {positions: P, indices} = meshes[m], a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3, ex = P[b] - P[a], ey = P[b + 1] - P[a + 1], ez = P[b + 2] - P[a + 2], fx = P[c] - P[a], fy = P[c + 1] - P[a + 1], fz = P[c + 2] - P[a + 2];
        const px = d[1] * fz - d[2] * fy, py = d[2] * fx - d[0] * fz, pz = d[0] * fy - d[1] * fx, det = ex * px + ey * py + ez * pz; if (Math.abs(det) < 1e-12) continue;
        const sx = x - P[a], sy = y - P[a + 1], sz = z - P[a + 2], u = (sx * px + sy * py + sz * pz) / det; if (u < -EDGE || u > 1 + EDGE) continue;
        const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (v < -EDGE || u + v > 1 + EDGE) continue;
        const t = (fx * qx + fy * qy + fz * qz) / det; if (t < 2e-4 || t >= best) continue;
        best = t; found = true; hit.t = t; hit.mesh = m; hit.at = i; hit.u = u; hit.v = v; hit.front = det > 0;
      }
    }
    return found ? hit : null;
  }
}

/** Vertices at the same place are one, whatever the seams of the picture: gives for each vertex the first one there, and who its neighbours are. */
function welded({positions: P, indices}) {
  const n = P.length / 3, spots = new Map(), at = new Uint32Array(n), next = Array.from({length: n}, () => []);
  for (let v = 0; v < n; v++) { const k = `${Math.round(P[v * 3] * 2e4)},${Math.round(P[v * 3 + 1] * 2e4)},${Math.round(P[v * 3 + 2] * 2e4)}`; at[v] = spots.get(k) ?? spots.set(k, v).get(k); }
  for (let i = 0; i < indices.length; i += 3) for (let k = 0; k < 3; k++) { const a = at[indices[i + k]], b = at[indices[i + (k + 1) % 3]]; if (a !== b) { next[a].push(b); next[b].push(a); } }
  return {at, next};
}

/** A suit of tunic and trousers in one file becomes two garments: pieces that hang together and are taller than 30 cm go by themselves, the rest stays with the largest. */
function pieces(mesh) {
  const {at, next} = welded(mesh), {positions: P} = mesh, of = new Int32Array(at.length).fill(-1), found = [];
  for (let v = 0; v < at.length; v++) {
    if (at[v] !== v || of[v] >= 0) continue;
    const piece = {n: 0, low: 9, high: -9}, list = [v]; of[v] = found.length; found.push(piece);
    while (list.length) { const a = list.pop(); piece.n++; piece.low = Math.min(piece.low, P[a * 3 + 1]); piece.high = Math.max(piece.high, P[a * 3 + 1]); for (const b of next[a]) if (of[b] < 0) { of[b] = of[v]; list.push(b); } }
  }
  const large = found.map((p, i) => i).filter(i => found[i].high - found[i].low > .3 && found[i].n > 80).sort((a, b) => found[b].n - found[a].n); if (large.length < 2) return [mesh];
  return large.map((own, k) => {
    const indices = [], groups = mesh.groups.map(g => { const start = indices.length; for (let i = g.start; i < g.start + g.count; i += 3) { const p = of[at[mesh.indices[i]]]; if (p === own || k === 0 && !large.includes(p)) indices.push(mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 2]); } return {...g, start, count: indices.length - start}; }).filter(g => g.count);
    return compacted({...mesh, indices: Uint32Array.from(indices), groups});
  });
}

/**
 * character: as gather() gives it, with the few bones of light people; hips: height of their joints; arms: which bones are arms and hands; loose: names of skirts, which move by rules of their own;
 * elbows: [{at, from, to: places of elbow, shoulder and wrist, arm, fore: their bones}].
 * Gives the meshes anew: `rank` says how many layers lie below each.
 */
export function layered({meshes, materials}, {hips, arms, heads, loose, elbows}) {
  const hair = meshes.filter(m => m.kind === 'hair'), kind = g => materials[g.material].kind, all = meshes.flatMap(m => (m.kind === 'wear' && !loose.has(m.name) ? pieces(m) : [m])), worn = all.map((m, i) => i).filter(i => all[i].kind === 'wear'), sheets = new Sheets(all.map(m => (m.kind === 'wear' ? m : {positions: m.positions, indices: []})));
  const share = (m, v, set) => { let s = 0; for (let k = v * 4; k < v * 4 + 4; k++) if (set.has(m.joints[k])) s += m.weights[k]; return s; };
  // Hidden is whatever has a garment over it, also a little further up, down and to both sides.
  const covers = all.map((m, i) => {
    if (m.kind !== 'wear' && m.kind !== 'body') return null;
    const {positions: P, normals: N} = m, n = P.length / 3, far = loose.has(m.name) ? WAIST : HEM, by = new Int16Array(n).fill(-1), use = new Uint8Array(n); for (const g of m.groups) if (['skin', 'cloth'].includes(kind(g))) for (let k = g.start; k < g.start + g.count; k++) use[m.indices[k]] = 1;
    for (let v = 0; v < n; v++) {
      if (!use[v] || share(m, v, heads) > .5) continue;
      const o = v * 3, d = [N[o], N[o + 1], N[o + 2]], over = (x, y, z) => { const hit = sheets.first(P[o] + x, P[o + 1] + y, P[o + 2] + z, d, UNDER, i); return hit && !hit.front ? hit.mesh : -1; }, one = over(0, 0, 0); if (one < 0) continue;
      const flat = Math.hypot(d[0], d[2]) || 1, sx = d[2] / flat, sz = -d[0] / flat, ux = d[1] * sz, uy = d[2] * sx - d[0] * sz, uz = -d[1] * sx; // sideways, and up along the cloth
      by[v] = [[sx, 0, sz], [-sx, 0, -sz], [ux, uy, uz], [-ux, -uy, -uz]].every(([x, y, z]) => over(x * far, y * far, z * far) >= 0) ? one : -2 - one;
    }
    return by;
  });
  const on = all.map(() => new Float64Array(all.length)); covers.forEach((by, i) => by?.forEach(b => { if (b !== -1) on[i][b < 0 ? -2 - b : b]++; }));
  const above = (a, b) => on[b][a] > 12 && on[b][a] > on[a][b] * 1.5, rank = all.map(() => 0); // a lies over b
  for (let pass = 0; pass < 4; pass++) for (const a of worn) for (const b of all.keys()) if (above(a, b)) rank[a] = Math.max(rank[a], Math.min(4, rank[b] + 1));
  const bends = all.map((m, i) => (m.kind === 'wear' && !loose.has(m.name) ? bent(m, all, sheets, a => a !== i && all[a].kind === 'wear' && above(i, a), a => a === i, {hips, arms, share}) : m)).map(m => (['wear', 'body'].includes(m.kind) ? rounded(m, elbows) : m)).map(m => (m.kind === 'wear' ? flat(m, elbows) : m.kind === 'body' && hair.length ? tucked(m, hair, v => share(m, v, heads) > .5) : m));
  return bends.map((m, i) => {
    const by = covers[i], own = {...m, rank: rank[i]}; if (!by || !by.some(b => b !== -1)) return own;
    const cover = v => by[v] !== -1 && above(by[v] < 0 ? -2 - by[v] : by[v], i);
    own.positions = m.positions.slice(); for (let v = 0; v < by.length; v++) if (cover(v)) for (let k = 0; k < 3; k++) own.positions[v * 3 + k] -= m.normals[v * 3 + k] * (m.kind === 'wear' ? YIELD : GAP);
    const hidden = v => by[v] >= 0 && above(by[v], i), indices = [], groups = m.groups.map(g => { const start = indices.length, soft = ['skin', 'cloth'].includes(kind(g)); for (let k = g.start; k < g.start + g.count; k += 3) { const a = m.indices[k], b = m.indices[k + 1], c = m.indices[k + 2]; if (!soft || !(hidden(a) && hidden(b) && hidden(c))) indices.push(a, b, c); } return {...g, start, count: indices.length - start}; }).filter(g => g.count);
    return compacted({...own, indices: Uint32Array.from(indices), groups});
  }).filter(m => m.indices.length);
}

/** The mesh with the weights of what lies right below it near lap and hips, softly from vertex to vertex, so that both fold alike when somebody sits down. */
function bent(mesh, all, sheets, below, itself, {hips, arms, share}) {
  const {positions: P, normals: N, joints, weights} = mesh, n = P.length / 3, B = 22, {at, next} = welded(mesh), take = new Float32Array(n), out = new Float32Array(n), to = new Float32Array(n * B), todo = [];
  for (let v = 0; v < n; v++) {
    if (at[v] !== v || P[v * 3 + 1] > hips + LAP[1] || share(mesh, v, arms) > .3) continue;
    todo.push(v);
    const look = (out, may) => { const hit = sheets.first(P[v * 3] + N[v * 3] * out, P[v * 3 + 1] + N[v * 3 + 1] * out, P[v * 3 + 2] + N[v * 3 + 2] * out, [-N[v * 3], -N[v * 3 + 1], -N[v * 3 + 2]], UNDER, -1, may); return hit?.front ? hit : null; };
    let hit = look(SUNK, below); if (hit) out[v] = Math.max(0, SUNK + GAP - hit.t); else hit = look(-.002, itself); // a suit of one piece lies over itself
    if (!hit) continue;
    const {joints: J, weights: W, indices: I} = all[hit.mesh]; take[v] = 1;
    [1 - hit.u - hit.v, hit.u, hit.v].forEach((s, c) => { const o = I[hit.at + c] * 4; for (let k = 0; k < 4; k++) to[v * B + J[o + k]] += s * W[o + k]; });
  }
  if (!take.some(t => t)) return mesh;
  // Where nothing lies below, the neighbours tell; twice over all of it takes the steps out.
  for (let pass = 0; pass < 8; pass++) { const had = take.slice(), was = to.slice(); for (const v of todo) {
    if (pass < 6 && had[v]) continue;
    let sum = pass < 6 ? 0 : had[v]; const mix = new Float32Array(B); if (sum) for (let b = 0; b < B; b++) mix[b] = was[v * B + b] * sum; let much = sum, count = pass < 6 ? 0 : 1;
    for (const w of next[v]) { count++; if (!had[w]) continue; sum += had[w]; much += had[w]; for (let b = 0; b < B; b++) mix[b] += was[w * B + b] * had[w]; }
    if (!sum) continue;
    for (let b = 0; b < B; b++) to[v * B + b] = mix[b] / sum;
    take[v] = pass < 6 ? Math.min(1, much / count * 1.4) : much / count;
  } }
  const J = joints.slice(), W = weights.slice(), Q = P.slice(), mix = new Float32Array(B);
  for (let v = 0; v < n; v++) {
    const o = at[v]; for (let k = 0; k < 3; k++) Q[v * 3 + k] += N[o * 3 + k] * out[o];
    const much = take[o] * (1 - smooth(P[v * 3 + 1], hips + LAP[0], hips + LAP[1])); if (much < .01) continue;
    mix.fill(0); for (let k = v * 4; k < v * 4 + 4; k++) mix[joints[k]] += weights[k] * (1 - much); for (let b = 0; b < B; b++) mix[b] += to[o * B + b] * much;
    const best = Array.from(mix.keys()).sort((a, b) => mix[b] - mix[a]).slice(0, 4), total = best.reduce((s, b) => s + mix[b], 0);
    best.forEach((b, k) => { J[v * 4 + k] = b; W[v * 4 + k] = mix[b] / total; });
  }
  return {...mesh, positions: Q, joints: J, weights: W};
}

const LIES = .026, FLAT = .1, SLEEVE = [.3, .7]; // metres below the middle of a forearm where cloth starts to be flat; how much of what is farther out is left; between which shares of the way to the wrist
/** Wide sleeves are flat on the side of the palm: around a hand that lies on a lap the cuff of a robe would stand through the thigh. */
function flat(mesh, elbows) {
  const P = mesh.positions.slice(), {joints: J, weights: W} = mesh; let any = false;
  for (const {at, to, fore} of elbows) {
    const long = Math.hypot(...to.map((x, k) => x - at[k])), f = to.map((x, k) => (x - at[k]) / long), l = Math.hypot(f[0], f[1]) || 1, side = Math.sign(f[0]) || 1, n = [f[1] / l * side, -f[0] / l * side, 0]; // arms hang a little outwards while they rest: the palm looks inwards and down
    for (let v = 0; v < P.length / 3; v++) {
      const d = [0, 1, 2].map(k => P[v * 3 + k] - at[k]), t = (d[0] * f[0] + d[1] * f[1] + d[2] * f[2]) / long, off = d[0] * n[0] + d[1] * n[1]; if (t < SLEEVE[0] || t > 1.4 || off < LIES || off > .2) continue;
      let own = 0; for (let k = v * 4; k < v * 4 + 4; k++) if (J[k] === fore || J[k] === fore + 1) own += W[k]; if (own < .5) continue;
      const by = (off - LIES) * (1 - FLAT) * smooth(t, ...SLEEVE); for (let k = 0; k < 3; k++) P[v * 3 + k] -= n[k] * by; any = true;
    }
  }
  return any ? {...mesh, positions: P} : mesh;
}

const DEEP = .012, CLOSE = .02; // metres that hair lies over the skin of the head at least; how far to all sides there has to be hair
/** The skin of the head below hair gives way: once both have fewer triangles it would come through as bald spots. */
function tucked(mesh, hair, on) {
  const sheets = new Sheets(hair), {positions: P, normals: N} = mesh, out = P.slice();
  for (let v = 0; v < P.length / 3; v++) if (on(v)) {
    const o = v * 3, d = [N[o], N[o + 1], N[o + 2]], over = (x, y, z) => sheets.first(P[o] + x, P[o + 1] + y, P[o + 2] + z, d, UNDER, -1), t = over(0, 0, 0)?.t ?? 9; if (t >= DEEP) continue;
    const l = Math.hypot(d[0], d[2]) || 1, sx = d[2] / l * CLOSE, sz = -d[0] / l * CLOSE; if (![[sx, 0, sz], [-sx, 0, -sz], [0, CLOSE, 0], [0, -CLOSE, 0]].every(w => over(...w))) continue;
    for (let k = 0; k < 3; k++) out[o + k] -= d[k] * (DEEP - t);
  }
  return {...mesh, positions: out};
}

const BEND = .06; // metres before and behind the elbow over which an arm bends
/** Elbows that bend over a longer way: people who rest their hands on their lap bend them by a right angle, and a short bend folds a sleeve into itself. */
function rounded(mesh, elbows) {
  const {positions: P, joints: J} = mesh, W = mesh.weights.slice();
  for (const {at, from, to, arm, fore} of elbows) {
    const unit = (a, b) => { const d = a.map((x, k) => x - b[k]), l = Math.hypot(...d); return d.map(x => x / l); }, u = unit(at, from), f = unit(to, at), d = unit(u.map((x, k) => x + f[k]), [0, 0, 0]);
    for (let v = 0; v < P.length / 3; v++) {
      const t = (P[v * 3] - at[0]) * d[0] + (P[v * 3 + 1] - at[1]) * d[1] + (P[v * 3 + 2] - at[2]) * d[2]; if (Math.abs(t) > BEND * 1.6) continue;
      let a = -1, b = -1; for (let k = v * 4; k < v * 4 + 4; k++) { if (J[k] === arm && W[k]) a = k; if (J[k] === fore && W[k]) b = k; }
      if (a < 0 || b < 0) continue;
      const sum = W[a] + W[b]; W[b] = sum * smooth(t, -BEND, BEND); W[a] = sum - W[b];
    }
  }
  return {...mesh, weights: W};
}

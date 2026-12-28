// Fewer triangles for games and phones. Triangles are saved where they are missed least: every part is thinned
// out in steps, and the step that harms least is always taken next. Vertices are left out but keep all they had, so
// texture seams, weights and face shapes stay exact; only what lies close on the skin is lifted a little at the end.
import {MeshoptSimplifier} from 'meshoptimizer/simplifier';
import {mulberry32} from '../engine/body.js';
import {Surface, seated} from './layers.js';
import {restPlaces} from './pose.js';

/** Triangles for a whole dressed person. */
export const BUDGET = {game: 35000, light: 12000};

const STEP = .72, LEAST = 24; // each step keeps this share of a part; parts this small stay as they are
/** How much a mistake of one millimetre counts, by kind of material; faces are looked at most. */
const CARE = {lids: 8, lips: 5, face: 2.4, skin: 1, eye: 8, mouth: 5, cloth: 1, hair: .6, object: 1, brows: 4, lashes: 8, beard: 1.6, hat: 2};
const LOST = .04; // metres of mistake that losing all of its surface would count as: thinned locks bare the head
const ROOT = .004; // metres: hair that ends this close to the skin grows there
const LIDS = .021, LIPS = .03; // metres around the middle of an eye and of the front teeth: talking and blinking show every mistake there
const LEVER = .15, REACH = .02; // metres: how far from its joints a vertex lies, and the usual length of an edge

/** Leaves out vertices that no triangle uses. */
export function compacted(mesh) {
  const n = mesh.positions.length / 3, to = new Int32Array(n).fill(-1), from = [];
  const indices = mesh.indices.map(v => (to[v] < 0 ? (to[v] = from.push(v) - 1) : to[v]));
  const pick = (a, size) => {
    if (!a) return a;
    const out = new a.constructor(from.length * size);
    from.forEach((v, i) => { for (let k = 0; k < size; k++) out[i * size + k] = a[v * size + k]; });
    return out;
  };
  return {...mesh, indices, positions: pick(mesh.positions, 3), normals: pick(mesh.normals, 3), uvs: pick(mesh.uvs, 2), colors: pick(mesh.colors, 3),
    joints: pick(mesh.joints, 4), weights: pick(mesh.weights, 4),
    morphs: mesh.morphs.map(m => ({...m, positions: pick(m.positions, 3), normals: pick(m.normals, 3)}))};
}

/** Many numbers per vertex told in few, so that vertices that differ in many still differ in these. */
class Digest {
  constructor(count, size, seed) {
    const rng = mulberry32(seed);
    Object.assign(this, {size, values: new Float32Array(count * size), rows: [], row: i => (this.rows[i] ??= Array.from({length: size}, () => (rng() < .5 ? -1 : 1) / Math.sqrt(size)))});
  }
  add(vertex, i, value) { if (value) { const row = this.row(i); for (let k = 0; k < this.size; k++) this.values[vertex * this.size + k] += value * row[k]; } }
}

const surface = (P, indices) => {
  let sum = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3], [u, v] = [b, c].map(o => [P[o] - P[a], P[o + 1] - P[a + 1], P[o + 2] - P[a + 2]]);
    sum += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
  }
  return sum;
};

/** What must not smear when triangles go: shading, texture, bending and face shapes, with what each counts. */
function traits(mesh) {
  const {positions: P, uvs, normals, joints, weights, morphs, indices} = mesh, n = P.length / 3;
  const bend = new Digest(n, 4, 5), face = new Digest(n, 5, 9);
  if (joints) for (let i = 0; i < joints.length; i++) bend.add(i >> 2, joints[i], weights[i]);
  morphs.forEach(({positions}, m) => { for (let i = 0; i < positions.length; i++) face.add(i / 3 | 0, m * 3 + i % 3, positions[i]); });
  let wide = 0, drawn = 0; // metres of cloth per width of the picture
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b] = [indices[i], indices[i + 1]];
    wide += Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    drawn += Math.hypot(uvs[a * 2] - uvs[b * 2], uvs[a * 2 + 1] - uvs[b * 2 + 1]);
  }
  const size = 14, values = new Float32Array(n * size);
  for (let v = 0; v < n; v++) {
    values.set(normals.subarray(v * 3, v * 3 + 3), v * size);
    values.set(uvs.subarray(v * 2, v * 2 + 2), v * size + 3);
    values.set(bend.values.subarray(v * 4, v * 4 + 4), v * size + 5);
    values.set(face.values.subarray(v * 5, v * 5 + 5), v * size + 9);
  }
  const uv = .3 * wide / (drawn || 1) / REACH;
  return {values, size, counts: [.6, .6, .6, uv, uv, ...Array(4).fill(LEVER / REACH / 2), ...Array(5).fill(1 / REACH)]};
}

/** Splits a mesh into parts that are thinned out one by one; vertices on the lines between them are locked. */
function partsOf(mesh, {materials, bones}) {
  const {indices, positions: P, groups} = mesh, parts = [], heads = new Set(bones.flatMap((b, i) => (['head', 'neck', 'leftEye', 'rightEye'].includes(b.role) ? [i] : [])));
  const inHead = v => { let sum = 0; for (let k = v * 4; k < v * 4 + 4; k++) if (heads.has(mesh.joints[k])) sum += mesh.weights[k]; return sum > .5; };
  const places = restPlaces(bones), eyes = bones.flatMap(({role}, i) => (/Eye$/.test(role) ? [places[i]] : [])), at = v => P.subarray(v * 3, v * 3 + 3);
  const teeth = groups.filter(g => materials[g.material].kind === 'mouth').flatMap(g => Array.from(indices.subarray(g.start, g.start + g.count))).reduce((a, b) => (a < 0 || P[b * 3 + 2] > P[a * 3 + 2] ? b : a), -1);
  const close = (v, middle, most) => Math.hypot(...at(v).map((x, k) => x - middle[k])) < most;
  const area = v => (!inHead(v) ? 'skin' : eyes.some(e => close(v, e, LIDS)) ? 'lids' : teeth >= 0 && close(v, at(teeth), LIPS) ? 'lips' : 'face');
  groups.forEach((g, group) => {
    const all = indices.subarray(g.start, g.start + g.count), {kind, alpha} = materials[g.material];
    if (kind !== 'skin') return parts.push({group, care: CARE[mesh.kind] ?? CARE[kind === 'cloth' && all.every(inHead) ? 'hat' : kind === 'hair' && alpha === 'blend' ? 'brows' : kind], indices: Uint32Array.from(all)});
    const areas = {};
    for (let i = 0; i < all.length; i += 3) (areas[area(all[i])] ??= []).push(all[i], all[i + 1], all[i + 2]);
    for (const [name, list] of Object.entries(areas)) parts.push({group, care: CARE[name], indices: Uint32Array.from(list)});
  });
  const lock = new Uint8Array(P.length / 3);
  if (parts.length > 1) {
    const at = new Map(), key = v => `${P[v * 3]},${P[v * 3 + 1]},${P[v * 3 + 2]}`, shared = new Set();
    parts.forEach((part, i) => { for (const v of part.indices) { const k = key(v), other = at.get(k); if (other === undefined) at.set(k, i); else if (other !== i) shared.add(k); } });
    if (shared.size) for (let v = 0; v < lock.length; v++) if (shared.has(key(v))) lock[v] = 1;
  }
  return {parts, lock, inHead};
}

/** Locks the open edges of a mesh where `matters(vertex)`. */
function lockEdges({positions: P, indices}, lock, matters) {
  const spots = new Map(), at = Array.from(lock, (_, v) => { const k = `${P[v * 3]},${P[v * 3 + 1]},${P[v * 3 + 2]}`; return spots.get(k) ?? spots.set(k, v).get(k); }), sides = new Map(), open = new Set();
  const side = (a, b) => { const [i, j] = [Math.min(at[a], at[b]), Math.max(at[a], at[b])], key = i * lock.length + j; sides.set(key, sides.has(key) ? null : [i, j]); };
  for (let i = 0; i < indices.length; i += 3) { side(indices[i], indices[i + 1]); side(indices[i + 1], indices[i + 2]); side(indices[i + 2], indices[i]); }
  for (const pair of sides.values()) for (const v of pair ?? []) if (matters(v)) open.add(v);
  at.forEach((v, i) => { if (open.has(v)) lock[i] = 1; });
}

/** The back of an eyeball never shows. middle: how far forward the eyes' centres are. */
export function withoutEyeBacks(mesh, materials, middle) {
  const {indices, positions: P} = mesh, keep = [];
  const groups = mesh.groups.map(g => {
    const start = keep.length, eye = materials[g.material].kind === 'eye';
    for (let i = g.start; i < g.start + g.count; i += 3) {
      const t = indices.subarray(i, i + 3);
      if (!eye || t.some(v => P[v * 3 + 2] > middle - .002)) keep.push(...t);
    }
    return {...g, start, count: keep.length - start};
  });
  return {...mesh, indices: Uint32Array.from(keep), groups};
}

/** Thins out all meshes of a character together until they keep to `budget` triangles. pause: awaited between meshes. */
export async function simplified(character, budget, pause = () => {}) {
  await MeshoptSimplifier.ready;
  const skin = ({positions, indices, groups}) => new Surface(positions, groups.filter(g => character.materials[g.material].kind === 'skin').flatMap(g => Array.from(indices.subarray(g.start, g.start + g.count))));
  const body = character.meshes.find(m => m.kind === 'body'), before = body && skin(body), work = [];
  for (const mesh of character.meshes) {
    const {parts, lock, inHead} = partsOf(mesh, character), {values, size, counts} = traits(mesh);
    // Partings would grow wide and hairlines retreat, and a headscarf would open over what is worn below it.
    if (body && mesh.kind === 'hair') lockEdges(mesh, lock, v => { const high = before.height(...mesh.positions.subarray(v * 3, v * 3 + 3)); return high !== null && high < ROOT; });
    if (mesh.kind === 'wear') lockEdges(mesh, lock, inHead);
    for (const part of parts) {
      const steps = part.steps = [{indices: part.indices, harm: 0}], whole = surface(mesh.positions, part.indices);
      while (steps.at(-1).indices.length > LEAST * 3) {
        const last = steps.at(-1), goal = Math.floor(last.indices.length * STEP / 3) * 3;
        const [indices, error] = MeshoptSimplifier.simplifyWithAttributes(last.indices, mesh.positions, 3, values, size, counts, lock, goal, 1,
          ['ErrorAbsolute', 'Sparse', 'RegularizeLight']);
        if (indices.length > last.indices.length * .93) break; // it will not go further
        steps.push({indices, harm: Math.max(last.harm, (error + LOST * Math.abs(1 - surface(mesh.positions, indices) / whole)) * part.care)});
      }
      part.at = 0;
    }
    work.push({mesh, parts});
    await pause();
  }
  const all = work.flatMap(w => w.parts), size = (p, step) => p.steps[step].indices.length / 3, next = (list, worth) => list.reduce((a, b) => (a && worth(a) >= worth(b) ? a : b), null);
  let total = all.reduce((sum, p) => sum + size(p, 0), 0);
  while (total > budget) {
    const p = next(all.filter(p => p.at < p.steps.length - 1), p => -p.steps[p.at + 1].harm);
    if (!p) break;
    total -= size(p, p.at) - size(p, ++p.at);
  }
  for (;;) { // the last step may have saved far more than was needed
    const p = next(all.filter(p => p.at && total + size(p, p.at - 1) - size(p, p.at) <= budget), p => p.steps[p.at].harm);
    if (!p) break;
    total += size(p, p.at - 1) - size(p, p.at--);
  }
  const meshes = work.map(({mesh, parts}) => {
    const out = [], groups = mesh.groups.map((g, i) => {
      const start = out.length;
      for (const p of parts) if (p.group === i) for (const v of p.steps[p.at].indices) out.push(v);
      return {...g, start, count: out.length - start};
    }).filter(g => g.count);
    return compacted({...mesh, indices: Uint32Array.from(out), groups});
  }).filter(m => m.indices.length);
  await pause();
  if (!body) return {...character, meshes};
  const thin = meshes.find(m => m.kind === 'body'), now = skin(thin);
  return {...character, meshes: meshes.map(m => (m === thin ? m : {...m, positions: seated(m, before, now)}))};
}

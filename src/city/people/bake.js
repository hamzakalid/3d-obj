// Makes a light person: the dressed, painted person of the engine as one mesh in four levels, 22 bones and one picture.
// The same code bakes the passers-by at build time (tools/bake-cast.mjs) and other players at run time (bake-worker.js).
import {gather} from '../../export/gather.js';
import {compacted, simplified, withoutEyeBacks} from '../../export/simplify.js';
import {deformed, merged, posed, restPlaces} from '../../export/pose.js';
import {ROLES, safeName} from '../../export/names.js';
import {hangs} from '../../engine/skirt.js';
import {MeshoptSimplifier} from 'meshoptimizer/simplifier';
import {atlasOf} from './atlas.js';
import {AT, BONES, keeper, PARTS} from './bones.js';
import {layered} from './garments.js';
import {LIFT, partOfLevel} from './pack.js';

export const LEVELS = [10500, 4600, 1200, 320]; // triangles
const JOINT = Object.fromEntries(Object.entries(ROLES).map(([joint, role]) => [role, joint]));
const FORE = new Set(['left_elbow', 'left_hand', 'right_elbow', 'right_hand'].map(b => AT[b]));
const KINDS = ['skin', 'hair', 'cloth', 'eye', 'mouth', 'object'];
const ROUGH = {skin: .58, hair: .62, cloth: .9, eye: .25, mouth: .5, object: .6};
/** Metres by which a vertex is drawn nearer to the eye than it is, by how many layers lie below it and by how much it belongs to forearm or hand: what lies on top wins where two nearly touch. */
const LAYER = .007, ARM = .014;
const BOX = [2.4, 2.4, 2.4], LOW = [-1.2, -.1, -1.2]; // metres that 16 bits stretch over

/** Fingers as a hand at rest holds them, from the first moment of the idle movement; everything else as it is. */
function easyHands(character, clip) {
  const turns = {};
  character.bones.forEach((b, i) => {
    const joint = JOINT[b.role], k = joint && /_hand_/.test(joint) ? clip.meta.joints.indexOf(joint) : -1;
    if (k >= 0) { const q = Array.from(clip.rot.slice(k * 4, k * 4 + 4)), l = Math.hypot(...q); turns[i] = Float32Array.from(q, v => v / l); }
  });
  const hips = character.bones.findIndex(b => b.role === 'hips'), pose = posed(character, {turns, hips: Float32Array.from(character.bones[hips].position)});
  return {...character, meshes: character.meshes.map(m => ({...m, ...deformed(m, character, pose)}))};
}

/** All meshes as one, with a number for what each vertex belongs to. */
function together(character, partOf, owners) {
  const {meshes, materials} = character, count = meshes.reduce((n, m) => n + m.positions.length / 3, 0), own = new Map(), out = {
    positions: new Float32Array(count * 3), normals: new Float32Array(count * 3), uvs: new Float32Array(count * 2), joints: new Uint8Array(count * 4), weights: new Float32Array(count * 4),
    part: new Uint8Array(count), kind: new Uint8Array(count), rough: new Uint8Array(count), tone: new Uint8Array(count).fill(255), owner: new Uint16Array(count), head: new Uint8Array(count), scalp: new Uint8Array(count), lift: new Uint8Array(count)
  };
  let at = 0;
  const layers = {solid: [], late: []};
  for (const [i, m] of meshes.entries()) {
    out.owner.set(owners[i], at);
    for (let v = 0; v < m.positions.length / 3; v++) { let arm = 0; for (let k = v * 4; k < v * 4 + 4; k++) if (FORE.has(m.joints[k])) arm += m.weights[k]; out.lift[at + v] = Math.min(255, Math.round(((m.rank ?? 0) * LAYER + arm * ARM) / LIFT)); }
    if (m.kind === 'hair') out.scalp.fill(1, at, at + m.positions.length / 3);
    out.positions.set(m.positions, at * 3); out.normals.set(m.normals, at * 3); out.uvs.set(m.uvs, at * 2); out.joints.set(m.joints, at * 4); out.weights.set(m.weights, at * 4);
    for (const g of m.groups) {
      const {kind, alpha, name} = materials[g.material], part = PARTS[partOf(m, kind, name ?? '')] ?? PARTS.other;
      for (const v of m.indices.subarray(g.start, g.start + g.count)) { out.part[at + v] = part; out.kind[at + v] = KINDS.indexOf(kind); out.rough[at + v] = 255 * (ROUGH[kind] ?? .8); }
      const list = alpha === 'opaque' ? layers.solid : layers.late;
      for (const v of m.indices.subarray(g.start, g.start + g.count)) list.push(at + v);
    }
    if (m.colors) for (let v = 0; v < m.colors.length / 3; v++) own.set(at + v, (m.colors[v * 3] + m.colors[v * 3 + 1] + m.colors[v * 3 + 2]) / 3);
    at += m.positions.length / 3;
  }
  for (const [v, c] of own) out.tone[v] = Math.round(255 * Math.min(1, c));
  out.indices = Uint32Array.from([...layers.solid, ...layers.late]);
  return out;
}

/**
 * Curls are hundreds of loose strips. With most of them left out, people get bald, so a shell of the same colour is laid below them, and in place of them further away.
 * hair: meshes as they were before anything was left out; middle: of the head; [rows, around]: how fine; out: which share of the points lies inside the shell;
 * inset: how much smaller it is than that; dark: its tone; rough: how uneven, as a share of its width.
 */
function shell(hair, middle, [rows, around], {out, inset = 1, dark = 1, rough = 0}, [u0, v0, u1, v1]) {
  const cells = Array.from({length: rows * around}, () => []), points = hair.flatMap((m, i) => Array.from({length: m.positions.length / 3}, (_, v) => { const x = m.positions[v * 3] - middle[0], z = m.positions[v * 3 + 2] - middle[2]; return {i, v, y: m.positions[v * 3 + 1], far: Math.hypot(x, z), turn: (Math.atan2(x, z) / Math.PI + 1) / 2 * around}; }));
  const high = points.reduce((a, p) => Math.max(a, p.y), -9), low = points.reduce((a, p) => Math.min(a, p.y), 9), step = (high - low + 1e-6) / rows;
  for (const p of points) cells[Math.floor((high - p.y) / step) * around + Math.floor(p.turn) % around].push(p);
  const mesh = {positions: [], normals: [], uvs: [], joints: [], weights: [], part: [], rough: [], tone: [], lift: [], indices: []}, least = points.length / cells.length / 8;
  const depth = list => list.reduce((s, {i, v}) => { const c = hair[i].colors; return s + (c ? (c[v * 3] + c[v * 3 + 1] + c[v * 3 + 2]) / 3 : 1); }, 0) / list.length; // hair is darker than its picture, by a colour of each point
  const add = (x, y, z, {i, v}, tone, u, w) => {
    const n = [x - middle[0], (y - middle[1]) * .8, z - middle[2]], l = Math.hypot(...n) || 1;
    mesh.positions.push(x, y, z); mesh.normals.push(...n.map(c => c / l)); mesh.uvs.push(u0 + (u1 - u0) * u, v0 + (v1 - v0) * w); mesh.joints.push(...hair[i].joints.subarray(v * 4, v * 4 + 4)); mesh.weights.push(...hair[i].weights.subarray(v * 4, v * 4 + 4));
    mesh.part.push(PARTS.hair); mesh.rough.push(230); mesh.lift.push(0); mesh.tone.push(Math.round(255 * Math.min(1, dark * tone)));
    return mesh.positions.length / 3 - 1;
  };
  const at = cells.map((c, i) => {
    const row = Math.floor(i / around), side = Math.abs((i % around + .5) / around * 2 - 1); // 0 in front, 1 behind
    if (c.length < least || side < .3 && high - (row + .5) * step < middle[1] - .07) return -1; // the throat stays free
    c.sort((a, b) => a.far - b.far);
    const last = !(cells[i + around]?.length >= least), p = c[Math.floor((c.length - 1) * out)], turn = ((i % around + .5) / around * 2 - 1) * Math.PI, far = p.far * inset * (1 + rough * (((i * 13 + row * 5) % 7) / 3 - 1));
    const y = last ? c.reduce((a, q) => Math.min(a, q.y), 9) + .01 : high - (row + .5) * step;
    return add(middle[0] + Math.sin(turn) * far, y, middle[2] + Math.cos(turn) * far, p, depth(c) * (.78 + .22 * ((i * 7 + row * 3) % 5) / 4), side, Math.min(1, (row + 1) / rows));
  }), top = add(middle[0], high - (1 - inset) * .2 - .004, middle[2], points.find(p => p.y === high), depth(points), .5, 0), face = (a, b, c) => { if (a >= 0 && b >= 0 && c >= 0) mesh.indices.push(a, b, c); };
  const upper = k => [k, k + around, k + 2 * around].map(i => at[i]).find(v => v >= 0) ?? -1; // hair is seldom highest in the middle: no hole on top
  for (let k = 0; k < around; k++) {
    const next = (k + 1) % around;
    face(top, upper(k), upper(next));
    for (let r = 0; r + 1 < rows; r++) { const [a, b, c, d] = [at[r * around + k], at[r * around + next], at[(r + 1) * around + k], at[(r + 1) * around + next]]; if (a >= 0 && d >= 0) { face(a, c, d); face(a, d, b); } else { face(a, c, b); face(b, c, d); } }
  }
  return mesh;
}
/** Two meshes as one. */
function joined(mesh, more) {
  const out = {}, n = mesh.positions.length / 3;
  for (const key of ['positions', 'normals', 'uvs', 'joints', 'weights', 'part', 'rough', 'tone', 'lift']) { out[key] = new mesh[key].constructor(mesh[key].length + more[key].length); out[key].set(mesh[key]); out[key].set(more[key], mesh[key].length); }
  out.indices = Uint32Array.from([...more.indices.map(v => v + n), ...mesh.indices]);
  return out;
}
/** How many separate pieces a list of triangles has. */
function loose(list) {
  const up = new Map(), find = v => { while (up.get(v) !== v) { up.set(v, up.get(up.get(v))); v = up.get(v); } return v; };
  let pieces = 0;
  for (const v of list) if (!up.has(v)) { up.set(v, v); pieces++; }
  for (let i = 0; i < list.length; i += 3) for (const o of [list[i + 1], list[i + 2]]) { const a = find(list[i]), b = find(o); if (a !== b) { up.set(a, b); pieces--; } }
  return pieces;
}
/** Which share of a far level the head may have; clothes and limbs divide the rest by size. */
const SHARE = {head: .2, hair: .28, beard: .08, eye: .05, glasses: .04}, SMALL = .03; // square metres: if no more than that is worn on the head, it is glasses. By their many triangles they would take those of shirt and trousers
/** Triangles of the skin that lie inside the mouth: far levels do without, or the dark inside would spread over the lips. */
function mouths(mesh) {
  if (mesh.inside) return mesh.inside;
  const {positions: P, indices, kind} = mesh, low = [9, 9, 9], high = [-9, -9, -9], skin = [], out = mesh.inside = new Set();
  for (let v = 0; v < kind.length; v++) if (KINDS[kind[v]] === 'mouth') for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k], P[v * 3 + k] - .012); high[k] = Math.max(high[k], P[v * 3 + k] + .012); }
  const at = v => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let i = 0; i < indices.length; i += 3) {
    if (KINDS[kind[indices[i]]] !== 'skin') continue;
    const [a, b, c] = [at(indices[i]), at(indices[i + 1]), at(indices[i + 2])], m = [0, 1, 2].map(k => (a[k] + b[k] + c[k]) / 3);
    if (m.every((x, k) => x > low[k] - .02 && x < high[k] + .02)) skin.push({i, a, e: sub(b, a), f: sub(c, a), m, near: m.every((x, k) => x > low[k] && x < high[k])});
  }
  for (const t of skin) if (t.near) {
    const n = cross(t.e, t.f), l = Math.hypot(...n) || 1, d = n.map(x => x / l), from = t.m.map((x, k) => x + d[k] * 5e-4);
    if (skin.some(o => { if (o === t) return false; const p = cross(d, o.f), det = dot(o.e, p); if (Math.abs(det) < 1e-12) return false; const s = sub(from, o.a), u = dot(s, p) / det; if (u < 0 || u > 1) return false; const q = cross(s, o.e), v = dot(d, q) / det; if (v < 0 || u + v > 1) return false; const far = dot(o.f, q) / det; return far > 0 && far < .05; })) out.add(t.i);
  }
  return out;
}
/**
 * Fewer triangles for somebody further away, from the finest level as together() gives it. Here seams of the picture may move and small loose parts
 * may go, which the simplifier of the exports never does: it stops at about 1,300 triangles.
 */
function farther(mesh, budget, shelled) {
  const {normals, uvs, joints, weights, part, owner} = mesh, n = mesh.positions.length / 3, size = 9, values = new Float32Array(n * size), near = budget < 600 ? .5 : 1, positions = mesh.positions.slice();
  for (let v = 0; v < n; v++) {
    values.set(normals.subarray(v * 3, v * 3 + 3), v * size);
    values.set(uvs.subarray(v * 2, v * 2 + 2), v * size + 3);
    let side = 0, limb = 0, bend = 0, trunk = 0;
    for (let k = v * 4; k < v * 4 + 4; k++) {
      const j = joints[k], w = weights[k], place = j < 6 ? -1 : (j - 6) % 8;
      side += w * (j < 6 ? 0 : j < 14 ? 1 : -1); limb += w * (place >= 4 ? 1 : 0); bend += w * (j < 6 ? j / 6 : place % 4 / 4); if (j < 5 || !place) trunk += w;
    }
    values.set([side, limb, bend, part[v] / 5], v * size + 5);
    // Skin at the edge of clothes sinks in, or it would show through the coarser cloth.
    if (KINDS[mesh.kind[v]] === 'skin' && trunk > .3) for (let k = 0; k < 3; k++) positions[v * 3 + k] -= normals[v * 3 + k] * (budget < 600 ? .014 : .006) * trunk;
  }
  // Everything that is of one kind is thinned by itself, so that no leg takes the colour of the hem above it.
  const lists = new Map(), inside = mouths(mesh), size3 = (a, b, c) => { const e = [b, c].map(o => [0, 1, 2].map(k => positions[o * 3 + k] - positions[a * 3 + k])); return Math.hypot(e[0][1] * e[1][2] - e[0][2] * e[1][1], e[0][2] * e[1][0] - e[0][0] * e[1][2], e[0][0] * e[1][1] - e[0][1] * e[1][0]) / 2; };
  let area = 0, count = 0, hard = 0;
  const onHead = v => ['object', 'cloth'].includes(KINDS[mesh.kind[v]]) && mesh.head[v]; for (let i = 0; i < mesh.indices.length; i += 3) if (onHead(mesh.indices[i])) hard += size3(...mesh.indices.subarray(i, i + 3));
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const t = mesh.indices.subarray(i, i + 3), kind = KINDS[mesh.kind[t[0]]], glasses = hard < SMALL && onHead(t[0]);
    if (glasses && budget < 600 || shelled && kind === 'hair' && mesh.scalp[t[0]] || kind === 'mouth' || kind === 'eye' && budget < 600 || inside.has(i)) continue;
    const key = kind === 'skin' && t.every(v => mesh.head[v]) ? 'head' : kind === 'hair' ? (mesh.scalp[t[0]] ? 'hair' : 'beard') : glasses ? 'glasses' : kind === 'eye' ? kind : `${kind}${part[t[0]]}`, own = lists.get(key) ?? lists.set(key, {list: [], area: 0}).get(key), here = size3(...t);
    own.list.push(...t);
    if (!SHARE[key]) { own.area += here; area += here; count++; }
  }
  const total = mesh.indices.length / 3, share = key => { const l = lists.get(key); return l ? Math.min(SHARE[key], SHARE[key] * 3 * l.list.length / 3 / total * 2) : 0; }, fixed = Object.keys(SHARE).reduce((s, k) => s + share(k), 0);
  const indices = Uint32Array.from([...lists].sort(([a], [b]) => /hair|beard/.test(a) - /hair|beard/.test(b)).flatMap(([key, l]) => {
    const goal = budget * (SHARE[key] ? share(key) : (1 - fixed) * (l.area / area + l.list.length / 3 / count) / 2);
    return [...MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(l.list), positions, 3, values, size, [.02, .02, .02, .25, .25, .06, .06, .06, .04].map((c, i) => c * (i < 5 ? near : 1)), null, Math.round(goal) * 3, 1, ['ErrorAbsolute', 'Permissive', 'Prune'])[0]];
  }));
  // Large triangles need the light of their own surface, not that of the one point that was kept: a folded hem would darken a whole skirt.
  const light = new Float32Array(n * 3);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3], u = [0, 1, 2].map(k => positions[b + k] - positions[a + k]), w = [0, 1, 2].map(k => positions[c + k] - positions[a + k]);
    const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (const o of [a, b, c]) for (let k = 0; k < 3; k++) light[o + k] += f[k];
  }
  const spots = new Map(), spot = v => `${Math.round(positions[v * 3] * 500)},${Math.round(positions[v * 3 + 1] * 500)},${Math.round(positions[v * 3 + 2] * 500)},${mesh.kind[v]}`;
  for (const v of new Set(indices)) { const s = spots.get(spot(v)) ?? spots.set(spot(v), [0, 0, 0]).get(spot(v)); for (let k = 0; k < 3; k++) s[k] += light[v * 3 + k]; }
  const lit = normals.slice();
  for (const v of new Set(indices)) if (KINDS[mesh.kind[v]] === 'cloth') { const s = spots.get(spot(v)), l = Math.hypot(...s); if (l > 1e-9) for (let k = 0; k < 3; k++) lit[v * 3 + k] = s[k] / l; }
  // A triangle whose corners come from different pieces of the picture would show everything that lies between them: it takes the colour of one corner.
  const from = [], colour = [], seen = new Map(), next = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i += 3) {
    const t = [indices[i], indices[i + 1], indices[i + 2]], one = t.find(v => t.filter(o => owner[o] === owner[v]).length > 1) ?? t[0], mixed = t.some(v => owner[v] !== owner[t[0]]);
    t.forEach((v, k) => { const c = mixed && owner[v] !== owner[one] ? one : v, key = v * 131072 + c; let at = seen.get(key); if (at === undefined) { at = from.push(v) - 1; colour.push(c); seen.set(key, at); } next[i + k] = at; });
  }
  const pick = (a, k, list = from) => { const out = new a.constructor(list.length * k); list.forEach((v, i) => { for (let c = 0; c < k; c++) out[i * k + c] = a[v * k + c]; }); return out; };
  return {positions: pick(positions, 3), normals: pick(lit, 3), uvs: pick(uvs, 2, colour), joints: pick(joints, 4), weights: pick(weights, 4), part: pick(part, 1, colour), rough: pick(mesh.rough, 1, colour), tone: pick(mesh.tone, 1, colour), lift: pick(mesh.lift, 1), indices: next};
}

/** The thinning of the exports looks at faces most. Here clothes, forearms and hands count as much: nobody else is told from their hands, but these people sit beside one. For that they go in under the names of two kinds that simplified() looks at closely, and get their own ones back. */
function cared({meshes, materials}, arms) {
  const all = [...materials], twin = new Map(), hand = g => twin.get(g.material) ?? twin.set(g.material, all.push({...materials[g.material], kind: 'eye'}) - 1).get(g.material), headed = m => m.hat && m.groups.some(g => materials[g.material].kind === 'cloth'); // not glasses: their thin frames would go first
  const out = meshes.map(m => {
    if (m.kind === 'wear') return headed(m) ? m : {...m, kind: 'lids', worn: true};
    if (m.kind !== 'body') return m;
    const indices = [], groups = m.groups.flatMap(g => {
      if (materials[g.material].kind !== 'skin') { const start = indices.length; for (let i = g.start; i < g.start + g.count; i++) indices.push(m.indices[i]); return [{...g, start}]; }
      const lists = [[], []]; for (let i = g.start; i < g.start + g.count; i += 3) { const v = m.indices[i] * 4; let sum = 0; for (let k = v; k < v + 4; k++) if (arms.has(m.joints[k])) sum += m.weights[k]; lists[sum > .5 ? 1 : 0].push(m.indices[i], m.indices[i + 1], m.indices[i + 2]); }
      return lists.map((l, k) => { const start = indices.length; for (const v of l) indices.push(v); return {...g, material: k ? hand(g) : g.material, start, count: l.length}; }).filter(o => o.count);
    });
    return {...m, indices: Uint32Array.from(indices), groups};
  }), own = new Map([...twin].map(([from, to]) => [to, from]));
  return {given: {meshes: out, materials: all}, back: list => list.map(m => { // one group for each material again, or the picture would fall apart where two meet
    const lists = new Map(), indices = []; for (const g of m.groups) { const to = own.get(g.material) ?? g.material, l = lists.get(to) ?? lists.set(to, []).get(to); for (let i = g.start; i < g.start + g.count; i++) l.push(m.indices[i]); }
    const groups = [...lists].map(([material, l]) => { const start = indices.length; for (const v of l) indices.push(v); return {material, start, count: l.length}; });
    return {...m, ...(m.worn && {kind: 'wear'}), indices: Uint32Array.from(indices), groups};
  })};
}

/** The second level draws from the vertices of the first and needs no others: only a shorter list of triangles. */
function sparser(mesh, budget) {
  const {normals, uvs, joints, weights} = mesh, n = mesh.positions.length / 3, size = 8, values = new Float32Array(n * size), lists = new Map(), P = mesh.positions;
  for (let v = 0; v < n; v++) {
    values.set(normals.subarray(v * 3, v * 3 + 3), v * size); values.set(uvs.subarray(v * 2, v * 2 + 2), v * size + 3);
    let side = 0, limb = 0, bend = 0; for (let k = v * 4; k < v * 4 + 4; k++) { const j = joints[k], w = weights[k], place = j < 6 ? -1 : (j - 6) % 8; side += w * (j < 6 ? 0 : j < 14 ? 1 : -1); limb += w * (place >= 4 ? 1 : 0); bend += w * (j < 6 ? j / 6 : place % 4 / 4); }
    values.set([side, limb, bend], v * size + 5);
  }
  let area = 0, count = 0;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const t = mesh.indices.subarray(i, i + 3), v = t[0], kind = KINDS[mesh.kind[v]] ?? 'hair', head = mesh.head[v], hand = !head && kind === 'skin', key = kind === 'hair' ? (mesh.scalp[v] ? 'hair' : 'beard') : head && kind !== 'cloth' ? (kind === 'skin' ? 'head' : 'eye') : hand ? 'hand' : `${kind}${mesh.owner[v]}${mesh.part[v]}`, own = lists.get(key) ?? lists.set(key, {list: [], area: 0}).get(key), e = [t[1], t[2]].map(o => [0, 1, 2].map(k => P[o * 3 + k] - P[v * 3 + k]));
    own.list.push(...t); if (!NEARER[key]) { const a = Math.hypot(e[0][1] * e[1][2] - e[0][2] * e[1][1], e[0][2] * e[1][0] - e[0][0] * e[1][2], e[0][0] * e[1][1] - e[0][1] * e[1][0]) * (hand ? 2.5 : 1); own.area += a; area += a; count += t.length / 3; }
  }
  const fixed = [...lists.keys()].reduce((s, k) => s + (NEARER[k] ? Math.min(NEARER[k], lists.get(k).list.length / 3 / budget) : 0), 0);
  return Uint32Array.from([...lists].sort(([a], [b]) => /hair|beard/.test(a) - /hair|beard/.test(b)).flatMap(([key, l]) => {
    const goal = budget * (NEARER[key] ?? (1 - fixed) * (l.area / area + l.list.length / 3 / count) / 2); if (goal * 3 >= l.list.length) return l.list;
    return [...MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(l.list), P, 3, values, size, [.02, .02, .02, .1, .1, .06, .06, .06], null, Math.round(goal) * 3, 1, key === 'hair' ? ['ErrorAbsolute', 'Prune'] : ['ErrorAbsolute', 'LockBorder'])[0]];
  }));
}
/** Vertices that two materials share become two: each material has a place of its own on the page. */
function parted(mesh) {
  const n = mesh.positions.length / 3, of = new Int16Array(n).fill(-1), indices = mesh.indices.slice(), more = [];
  mesh.groups.forEach(({start, count}, g) => { const twin = new Map(); for (let i = start; i < start + count; i++) { const v = indices[i]; if (of[v] < 0) of[v] = g; else if (of[v] !== g) { if (!twin.has(v)) twin.set(v, n + more.push(v) - 1); indices[i] = twin.get(v); } } });
  if (!more.length) return mesh;
  const grown = {}; for (const [key, width] of Object.entries({positions: 3, normals: 3, uvs: 2, joints: 4, weights: 4})) { const a = grown[key] = new mesh[key].constructor((n + more.length) * width); a.set(mesh[key]); more.forEach((v, i) => a.set(mesh[key].subarray(v * width, (v + 1) * width), (n + i) * width)); }
  return {...mesh, ...grown, indices};
}

/** Which share of the second level the head may have. */
const NEARER = {head: .22, hair: .24, beard: .06, eye: .05};

/** Legs that a skirt hides are left out: they would come through when it is moved by two bones only. */
function underSkirts({bones, meshes, materials}, skirts) {
  const over = meshes.filter(m => skirts.has(m.name));
  if (!over.length) return meshes;
  const legs = new Set(bones.flatMap((b, i) => (/Leg$/.test(b.role ?? '') ? [i] : []))), top = restPlaces(bones)[bones.findIndex(b => b.role === 'hips')][1] - .02;
  // The highest place of the hem, looked for in 16 directions, so that an uneven one counts too.
  const hem = Math.max(...over.map(m => { const low = new Array(16).fill(Infinity); for (let v = 0; v < m.positions.length; v += 3) { const k = Math.floor((Math.atan2(m.positions[v], m.positions[v + 2]) / Math.PI + 1) * 7.99); low[k] = Math.min(low[k], m.positions[v + 1]); } return Math.max(...low.filter(y => y < top - .1)); })) + .16;
  return meshes.map(m => {
    if (skirts.has(m.name) || !Number.isFinite(hem)) return m;
    const hidden = v => { let sum = 0; for (let k = v * 4; k < v * 4 + 4; k++) if (legs.has(m.joints[k])) sum += m.weights[k]; return sum > .5 && m.positions[v * 3 + 1] > hem && m.positions[v * 3 + 1] < top; }, indices = [], groups = [];
    for (const g of m.groups) {
      const start = indices.length, skin = ['skin', 'cloth'].includes(materials[g.material].kind);
      for (let i = g.start; i < g.start + g.count; i += 3) { const t = m.indices.subarray(i, i + 3); if (!skin || !t.every(hidden)) indices.push(...t); }
      if (indices.length > start) groups.push({...g, start, count: indices.length - start});
    }
    return indices.length === m.indices.length ? m : compacted({...m, indices: Uint32Array.from(indices), groups});
  });
}

const LAID = .095, BETWEEN = .14; // metres from the joints of the hips up to cloth that lies on a thigh; from the middle of the body to where cloth goes with one leg only
/** Skirts without strings of bones: the hem follows a bent knee only in part, or it would flick up behind at every step. In front it follows further, and what stands off
 * the thighs there goes with the hips by just so much that it comes down onto the lap of somebody who sits: a wide dress would stand open like a bell. hip: place of the joint of a leg. */
export function calmSkirts(mesh, skirt, hip) {
  if (!skirt) return mesh;
  // Robes down to the ground go with the lower leg, or the foot behind would step out through the cloth.
  let hem = 9; for (let v = 1; v < mesh.positions.length; v += 3) hem = Math.min(hem, mesh.positions[v]);
  const BEHIND = .4 + .5 * Math.min(1, Math.max(0, (.4 - hem) / .25)), FRONT = Math.max(BEHIND, .82);
  const joints = mesh.joints.slice(), weights = mesh.weights.slice(), knee = {[AT.left_knee]: AT.left_leg, [AT.right_knee]: AT.right_leg, [AT.left_foot]: AT.left_leg, [AT.right_foot]: AT.right_leg};
  for (let v = 0; v < joints.length; v += 4) {
    const off = mesh.positions[v / 4 * 3 + 2] - hip[2], down = hip[1] - mesh.positions[v / 4 * 3 + 1], stays = down > 0 ? Math.max(0, off - LAID) / (off + down) : 0, ahead = Math.min(1, Math.max(0, off / .12)), KNEE = BEHIND + (FRONT - BEHIND) * ahead;
    const sum = new Map(), add = (j, w) => sum.set(j, (sum.get(j) ?? 0) + w);
    for (let k = v; k < v + 4; k++) if (weights[k]) { const up = knee[joints[k]]; if (up === undefined) add(joints[k], weights[k]); else { add(joints[k], weights[k] * KNEE); add(up, weights[k] * (1 - KNEE)); } }
    // Cloth that hangs between the legs goes with both, or one side of the hem would step past the other wherever knees cross.
    const x = Math.abs(mesh.positions[v / 4 * 3]); if (x < BETWEEN) for (const [l, r] of [[AT.left_leg, AT.right_leg], [AT.left_knee, AT.right_knee]]) { const a = sum.get(l) ?? 0, b = sum.get(r) ?? 0, even = (b - a) / 2 * (1 - x / BETWEEN); if (a + b) { sum.set(l, a + even); sum.set(r, b - even); } }
    if (stays) { for (const [j, w] of sum) sum.set(j, w * (1 - stays)); add(AT.hips, stays); }
    const best = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), total = best.reduce((s, [, w]) => s + w, 0);
    for (let k = 0; k < 4; k++) { joints[v + k] = best[k]?.[0] ?? 0; weights[v + k] = (best[k]?.[1] ?? 0) / total; }
  }
  return {...mesh, joints, weights};
}

/** Numbers in few bytes: 28 per vertex. */
function packed({positions: P, normals, uvs, joints, weights, part, rough, tone, lift, indices}) {
  const n = P.length / 3, position = new Uint16Array(n * 4), normal = new Int8Array(n * 4), uv = new Uint16Array(n * 2), look = new Uint8Array(n * 4), skinIndex = new Uint8Array(n * 4), skinWeight = new Uint8Array(n * 4);
  for (let v = 0; v < n; v++) {
    for (let k = 0; k < 3; k++) { position[v * 4 + k] = Math.round(65535 * Math.min(1, Math.max(0, (P[v * 3 + k] - LOW[k]) / BOX[k]))); normal[v * 4 + k] = Math.round(127 * normals[v * 3 + k]); }
    position[v * 4 + 3] = 65535;
    for (let k = 0; k < 2; k++) uv[v * 2 + k] = Math.round(65535 * Math.min(1, Math.max(0, uvs[v * 2 + k])));
    look.set([part[v], rough[v], tone[v], lift[v]], v * 4);
    // The strongest bone first: levels further away use the first two only.
    const best = [0, 1, 2, 3].sort((a, b) => weights[v * 4 + b] - weights[v * 4 + a]), w = best.map(k => Math.round(255 * weights[v * 4 + k]));
    w[0] += 255 - w[0] - w[1] - w[2] - w[3];
    skinWeight.set(w, v * 4); skinIndex.set(best.map(k => joints[v * 4 + k]), v * 4);
  }
  return {position, normal, uv, look, skinIndex, skinWeight, index: n > 65535 ? indices : Uint16Array.from(indices)};
}
export const UNPACK = {box: BOX, low: LOW};

/** The names that gather() gives to the skirts and dresses of a person. */
async function skirtNames(library, spec, wear) {
  const out = new Set();
  for (const {id} of spec.wear ?? []) if (hangs(await library.pak(`wear/${id}.pak`))) out.add(safeName(wear.find(w => w.id === id)?.name ?? id));
  return out;
}

/**
 * options: page: pixels of the picture; levels: triangles; partOf(mesh, kind): see PARTS; signal: AbortSignal.
 * Gives {name, sex, height, hip, rest: 22 places, soles: [heel, ball, tip of both feet, from their bones], levels: [arrays], pixels, page}.
 */
export async function bakeFigure(library, spec, {page = 512, levels = LEVELS, partOf = (mesh, kind) => (kind === 'hair' ? 'hair' : 'other'), name = 'person', signal = null, onTime = () => {}} = {}) {
  let t = performance.now(); const lap = what => { onTime(what, performance.now() - t); t = performance.now(); };
  const [clip, wear] = await Promise.all([library.clip(`idle-${(spec.gender ?? 0) < .5 ? 'female' : 'male'}`), library.index('wear')]);
  let character = await gather(library, {...spec, props: false}, {clips: [], pose: 'rest', twist: 'fold', detail: 'full', name, signal});
  lap('gather');
  character.meshes = character.meshes.map(m => ({...m, morphs: []}));
  const hand = character.bones.findIndex(b => b.role === 'leftEye');
  character.meshes[0] = withoutEyeBacks(character.meshes[0], character.materials, restPlaces(character.bones)[hand][2]);
  character = easyHands(character, clip);
  const index = joint => character.bones.findIndex(b => JOINT[b.role] === joint);
  character = merged(character, character.bones.map((b, i) => { const joint = JOINT[b.role]; if (!joint) return b.parent; const to = index(keeper(joint)); return to; }));
  const skirts = await skirtNames(library, spec, wear);
  character.meshes = underSkirts(character, skirts);
  const roles = test => new Set(character.bones.flatMap((b, i) => (test.test(BONES[AT[JOINT[b.role]]]) ? [i] : [])));
  const order = character.bones.map(b => AT[JOINT[b.role]]), rest = new Float32Array(BONES.length * 3);
  restPlaces(character.bones).forEach((p, i) => rest.set(p, order[i] * 3));
  const heads = new Set(character.bones.flatMap((b, i) => (b.role === 'head' || b.role === 'neck' ? [i] : [])));
  const isHead = (mesh, v) => { let sum = 0; for (let k = v * 4; k < v * 4 + 4; k++) if (heads.has(mesh.joints[k])) sum += mesh.weights[k]; return sum > .5; };
  lap('prepare');
  const arms = roles(/elbow|hand/);
  character.meshes = layered(character, {elbows: ['left', 'right'].map(s => { const at = l => [0, 1, 2].map(k => rest[AT[`${s}_${l}`] * 3 + k]), own = l => order.indexOf(AT[`${s}_${l}`]); return {at: at('elbow'), from: at('arm'), to: at('hand'), arm: own('arm'), fore: own('elbow')}; }), hips: rest[AT.left_leg * 3 + 1], arms: roles(/shoulder|arm|elbow|hand/), heads, loose: skirts}).map(m => ({...m, hat: isHead(m, 0) || Array.from({length: Math.ceil(m.positions.length / 60)}, (_, i) => i * 20).some(v => isHead(m, v))}));
  lap('layers');
  const steps = [];
  // Loose curls are remembered as they are, for the shell; their bones by our own numbers.
  const hairy = character.meshes.filter(m => m.kind === 'hair'), curls = hairy.length && hairy.reduce((n, m) => n + loose(m.indices), 0) > 60 ? hairy.map(m => ({...m, joints: m.joints.map((j, i) => (m.weights[i] ? order[j] : 0))})) : null;
  const {given, back} = cared(character, arms);
  let now = await simplified({...character, ...given}, levels[0] - (curls ? 250 : 0));
  now = {...now, materials: character.materials, meshes: back(now.meshes).map(parted)};
  lap('thin 1');
  const {uvs, owners, patch, pixels, pieces, density} = atlasOf(now, isHead, page, {strands: curls && now.materials[hairy[0].groups[0].material].map ? now.materials[hairy[0].groups[0].material] : null});
  now = {...now, meshes: now.meshes.map((m, i) => ({...m, uvs: uvs[i]}))};
  lap('picture');
  const finest = together({...now, meshes: now.meshes.map(m => calmSkirts({...m, joints: m.joints.map((j, i) => (m.weights[i] ? order[j] : 0))}, skirts.has(m.name), [0, 1, 2].map(k => rest[AT.left_leg * 3 + k])))}, partOf, owners);
  for (let v = 0; v < finest.head.length; v++) { let sum = 0; for (let k = v * 4; k < v * 4 + 4; k++) if (finest.joints[k] === AT.head) sum += finest.weights[k]; finest.head[v] = sum > .6 ? 1 : 0; }
  const low = [9, 9, 9], high = [-9, -9, -9];
  if (patch) for (let v = 0; v < finest.head.length; v++) if (finest.head[v] && KINDS[finest.kind[v]] === 'skin') for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k], finest.positions[v * 3 + k]); high[k] = Math.max(high[k], finest.positions[v * 3 + k]); }
  const middle = low.map((v, k) => (v + high[k]) / 2), around = (grid, look) => shell(curls, middle, grid, look, patch);
  // Of an afro next to nothing is left: it is all shell, as uneven as such hair is.
  const left = now.meshes.reduce((n, m) => n + (m.kind === 'hair' ? m.indices.length / 3 : 0), 0), ball = patch && left < 2.5 * curls.reduce((n, m) => n + loose(m.indices), 0);
  const first = patch ? joined(finest, ball ? around([9, 18], {out: .9, dark: .95, rough: .05}) : around([9, 16], {out: .6, inset: .85})) : finest;
  const grown = (key, v) => { const out = new finest[key].constructor(first.part.length).fill(v); out.set(finest[key]); return out; }; // the shell belongs to the hair
  steps.push(packed(first));
  steps.push(partOfLevel(steps[0], sparser({...first, kind: grown('kind', KINDS.indexOf('hair')), head: grown('head', 1), scalp: grown('scalp', 1), owner: grown('owner', 65535)}, levels[1])));
  lap('thin 2');
  for (const [i, budget] of levels.slice(2).entries()) {
    signal?.throwIfAborted();
    const far = patch && around([[9, 16], [5, 9]][i], {out: .85});
    steps.push(packed(far ? joined(farther(finest, budget - far.indices.length / 3, true), far) : farther(finest, budget)));
    lap(`thin ${steps.length}`);
  }
  // Where the soles touch the ground: the lowest points of the finest level below heel, ball and toes.
  const soles = [], whole = steps[0], at = (v, k) => whole.position[v * 4 + k] / 65535 * BOX[k] + LOW[k];
  for (const side of ['left', 'right']) {
    const foot = AT[`${side}_foot`], toe = AT[`${side}_toe_base`], own = [];
    for (let v = 0; v < whole.position.length / 4; v++) { const b = whole.skinIndex[v * 4]; if ((b === foot || b === toe) && at(v, 1) < .06) own.push([at(v, 0), at(v, 1), at(v, 2)]); }
    const z = own.map(p => p[2]), back = Math.min(...z), front = Math.max(...z), ball = rest[toe * 3 + 2];
    for (const [bone, from, to] of [[foot, back, back + .06], [toe, ball - .02, ball + .04], [toe, front - .05, front]]) {
      const some = own.filter(p => p[2] >= from && p[2] <= to), low = Math.min(...some.map(p => p[1])), mean = k => some.reduce((s, p) => s + p[k], 0) / some.length;
      soles.push(mean(0) - rest[bone * 3], low - rest[bone * 3 + 1], (bone === foot ? back + .015 : some === own ? ball : (from + to) / 2) - rest[bone * 3 + 2]);
    }
  }
  lap('pack');
  return {name, sex: (spec.gender ?? 0) < .5 ? 'female' : 'male', height: character.height, hip: rest[1], rest, soles: Float32Array.from(soles), levels: steps, pixels, page, pieces, density,
    triangles: steps.map(s => s.index.length / 3), vertices: steps.map(s => s.position.length / 4), credits: character.credits};
}

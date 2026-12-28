// Skirts, dresses and robes: finds the part of a garment that hangs around both legs, gives it
// strings of bones and lets drape.js move them. Everything stays an ordinary skinned mesh, so
// files for other programs only need the bones and their turns.
import * as THREE from 'three/webgpu';
import {Drape} from './drape.js';

const CREASE = .115; // metres from the hip joint up to where strings begin: above the crease of a bent hip
const FORK = .82, SHORTEST = .08, UNEVEN = .12; // height of the fork on the average body; what ends less than this below it is a top; how far a hem may go up and down
const ARM = /_(arm|elbow|hand|shoulder)/;
const HOLD = .07; // metres below its upper edge within which a waistband holds on to the body
const LINK = .14, ACROSS = .125, MOST_BONES = 160; // metres between the points of the drape
const INNER = .72; // of the way out to the oval: cloth further in is a flap or a lining
const TURN = 2 * Math.PI, PIECES = 5, SETTLED = 1; // seconds until cloth hangs still
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const soft = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** True if cloth runs around both legs down to the hem, in front and behind. The legs of trousers meet too, but only at the fork. */
export function hangs(pak) {
  return pak.hangs ??= (() => {
    const {position: P, index} = pak.arrays;
    let front = Infinity, back = Infinity, hem = Infinity;
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3], low = Math.min(P[a + 1], P[b + 1], P[c + 1]);
      hem = Math.min(hem, low);
      if (Math.min(P[a], P[b], P[c]) > 0 || Math.max(P[a], P[b], P[c]) < 0) continue;
      if (P[a + 2] + P[b + 2] + P[c + 2] > .06) front = Math.min(front, low); else back = Math.min(back, low);
    }
    return Math.max(front, back) < Math.min(FORK - SHORTEST, hem + UNEVEN);
  })();
}

/** A byte for each point that hangs on bones with such names. Sleeves may reach as low as a skirt. */
export function heldBy({bones}, {skinIndex, skinWeight}, names, least = .3) {
  const those = bones.map(b => names.test(b.name)), out = new Uint8Array(skinIndex.length / 4);
  for (let v = 0; v < out.length; v++) {
    let share = 0;
    for (let k = v * 4; k < v * 4 + 4; k++) if (those[skinIndex[k]]) share += skinWeight[k] / 65535;
    if (share > least) out[v] = 1;
  }
  return out;
}

/** Which points of a shape {position, skinIndex, skinWeight, use} are around the hips and which belong to each part of the legs. Fits the shape at any size. */
function partsOf(rig, {position: P, skinIndex, skinWeight, use}) {
  const {at, parents, joints} = rig, owner = rig.bones.map((_, i) => { while (i >= joints) i = parents[i]; return i; });
  const names = {hips: ['hips', 'spine_1', 'spine_2', 'left_leg', 'right_leg']}, share = new Float32Array(rig.bones.length), out = {};
  for (const side of ['left', 'right']) Object.assign(names, {[`${side}_leg`]: [`${side}_leg`], [`${side}_knee`]: [`${side}_knee`], [`${side}_foot`]: [`${side}_foot`, `${side}_toe_base`]});
  const sets = Object.entries(names).map(([name, bones]) => [out[name] = [], bones.map(b => at[b]), name === 'hips' ? .2 : .5]);
  for (let v = 0; v < P.length / 3; v++) {
    if (use && !use[v]) continue;
    for (let k = v * 4; k < v * 4 + 4; k++) share[owner[skinIndex[k]]] += skinWeight[k] / 65535;
    for (const [list, bones, least] of sets) if (bones.reduce((sum, b) => sum + share[b], 0) >= least) list.push(v);
    for (let k = v * 4; k < v * 4 + 4; k++) share[owner[skinIndex[k]]] = 0;
  }
  return out;
}

/** Round pieces along both legs and across hips and belly, as thick as the skin and what is worn next to it. */
export function limbsOf(rig, shapes) {
  const {at, rest} = rig, joint = name => Array.from(rest.subarray(at[name] * 3, at[name] * 3 + 3)), out = [];
  for (const s of shapes) s.parts ??= partsOf(rig, s);
  for (const [up, name] of [[-.02, 'hips'], [.05, 'hips'], [.11, 'hips'], [.17, 'spine_1'], [.24, 'spine_2']]) {
    const y = joint('left_leg')[1] + up, lo = [1e3, 1e3], hi = [-1e3, -1e3];
    for (const {position: P, parts} of shapes) for (const v of parts.hips) {
      if (Math.abs(P[v * 3 + 1] - y) > .02) continue;
      for (let k = 0; k < 2; k++) { lo[k] = Math.min(lo[k], P[v * 3 + k * 2]); hi[k] = Math.max(hi[k], P[v * 3 + k * 2]); }
    }
    const r = (hi[1] - lo[1]) / 2, x = (hi[0] + lo[0]) / 2, z = (hi[1] + lo[1]) / 2, half = Math.max(.01, (hi[0] - lo[0]) / 2 - r);
    if (r > 0) out.push({bone: at[name], a: [x - half, y, z], b: [x + half, y, z], ra: r, rb: r, at: joint(name)});
  }
  for (const side of ['left', 'right']) {
    const [hip, knee, ankle, toe] = ['leg', 'knee', 'foot', 'toe_base'].map(name => joint(`${side}_${name}`));
    const tip = toe.map((v, k) => v + (v - ankle[k]) * .55), heel = ankle.map((v, k) => v - (toe[k] - ankle[k]) * .35);
    heel[1] = tip[1] = toe[1] + .02;
    for (const [name, a, b, pieces, from] of [['leg', hip, knee, PIECES, hip], ['knee', knee, ankle, PIECES, knee], ['foot', heel, tip, 3, ankle]]) {
      const d = b.map((v, k) => v - a[k]), long = Math.hypot(...d), way = d.map(v => v / long), bone = at[`${side}_${name}`];
      const box = Array.from({length: pieces + 1}, () => ({lo: [1e3, 1e3, 1e3], hi: [-1e3, -1e3, -1e3], points: []}));
      for (const {position: P, parts} of shapes) for (const v of parts[`${side}_${name}`]) {
        const p = [P[v * 3] - a[0], P[v * 3 + 1] - a[1], P[v * 3 + 2] - a[2]], t = p[0] * way[0] + p[1] * way[1] + p[2] * way[2];
        const s = box[clamp(Math.round(t / long * pieces), 0, pieces)];
        for (let j = 0; j < 3; j++) { p[j] -= t * way[j]; s.lo[j] = Math.min(s.lo[j], p[j]); s.hi[j] = Math.max(s.hi[j], p[j]); }
        s.points.push(p);
      }
      const rings = box.map(({lo, hi, points}, k) => {
        if (points.length < 6) return null;
        const [x, y, z] = lo.map((v, j) => (v + hi[j]) / 2), far = Float32Array.from(points, q => Math.hypot(q[0] - x, q[1] - y, q[2] - z)).sort();
        return {at: [x, y, z].map((v, j) => a[j] + d[j] * k / pieces + v), r: far[Math.floor(far.length * .9)]};
      });
      for (let k = 0; k < pieces; k++) {
        const p = rings[k] ?? rings[k + 1], q = rings[k + 1] ?? rings[k];
        if (p && p !== q) out.push({bone, a: p.at, b: q.at, ra: p.r, rb: q.r, at: from});
      }
    }
  }
  return out;
}

export class Skirt {
  /** geometry: the fitted garment, whose bones are replaced; limbs: from limbsOf(). */
  constructor(rig, {id, pak, geometry}, limbs) {
    Object.assign(this, {rig, id, pak, geometry, limbs});
    this.cut();
    this.string();
    this.hang();
  }

  /** Follows its garment, which was fitted to another body. */
  refit(limbs) {
    const P = this.geometry.attributes.position.array, {points, near} = this;
    near.forEach(([v, x, y, z], i) => points.set([P[v * 3] + x, P[v * 3 + 1] + y, P[v * 3 + 2] + z], i * 3));
    this.limbs = limbs;
    this.hang();
  }

  /** Lays strings of points over the cloth and ties every vertex to the links around it. */
  cut() {
    const {rig: {rest, at}, pak, geometry} = this, P = geometry.attributes.position.array, n = P.length / 3, free = heldBy(this.rig, pak.arrays, ARM);
    const top = this.top = rest[at.left_leg * 3 + 1] + CREASE;
    let hem = Infinity;
    for (let v = 0; v < n; v++) if (!free[v]) hem = Math.min(hem, P[v * 3 + 1]);
    const loose = v => !free[v] && P[v * 3 + 1] < top + LINK / 2, wide = v => P[v * 3 + 1] < hem + .06;
    const rows = this.rows = Math.max(2, Math.round((top - hem) / LINK)), high = (top - hem) / rows, count = rows + 1;
    // Every height has its own oval, about which the strings are spread evenly.
    const lo = [new Float32Array(count).fill(9), new Float32Array(count).fill(9)], hi = lo.map(a => a.map(() => -9)), ovals = [];
    let across = 0;
    for (let v = 0; v < n; v++) {
      if (!loose(v)) continue;
      const row = clamp(Math.round((top - P[v * 3 + 1]) / high), 0, rows);
      for (let k = 0; k < 2; k++) {
        lo[k][row] = Math.min(lo[k][row], P[v * 3 + k * 2]);
        hi[k][row] = Math.max(hi[k][row], P[v * 3 + k * 2]);
      }
      if (wide(v)) across = Math.max(across, Math.abs(P[v * 3] - rest[0]));
    }
    const band = hi[0].findIndex((v, r) => v > lo[0][r]); // a skirt with a low waist begins further down
    for (let i = 0; i < count; i++) {
      const r = Math.max(i, band);
      ovals.push(hi[0][r] < lo[0][r] ? ovals[r - 1] : [(hi[0][r] - lo[0][r]) / 2, (hi[1][r] - lo[1][r]) / 2, (hi[0][r] + lo[0][r]) / 2, (hi[1][r] + lo[1][r]) / 2]);
    }
    const oval = w => { const s = clamp(w, 0, rows), r = Math.min(rows - 1, Math.floor(s)); return ovals[r].map((v, k) => v + (ovals[r + 1][k] - v) * (s - r)); };
    const columns = this.columns = Math.min(Math.floor(MOST_BONES / rows), Math.max(rows > 4 ? 18 : 14, Math.round(TURN * across * .85 / ACROSS)));
    /** Where a point lies: how far around in strings, how far down in links, and how far out. */
    this.place = (P, v) => {
      const w = (top - P[v * 3 + 1]) / high, [a, b, x0, z0] = oval(w), x = (P[v * 3] - x0) / a, z = (P[v * 3 + 2] - z0) / b;
      return [((Math.atan2(x, z) / TURN + 1) % 1) * columns, w, Math.hypot(x, z)];
    };
    // The strings run along the inside of folds, so nothing can come through between them.
    const R = new Float32Array(columns * count).fill(Infinity);
    for (let v = 0; v < n; v++) {
      if (!loose(v)) continue;
      const [u, w, r] = this.place(P, v), row = clamp(Math.round(w), 0, rows);
      if (r < INNER) continue;
      for (const c of new Set([Math.floor(u - .1), Math.ceil(u + .1), Math.round(u)])) {
        const i = ((c % columns) + columns) % columns * count + row;
        R[i] = Math.min(R[i], r);
      }
    }
    for (let i = 0; i < R.length; i++) if (R[i] === Infinity) R[i] = i % count > band ? R[i - 1] : R[i - i % count + band] < Infinity ? R[i - i % count + band] : .9;
    const points = this.points = new Float32Array(R.length * 3);
    for (let c = 0; c < columns; c++) for (let r = 0; r <= rows; r++) {
      const i = c * count + r, turn = c / columns * TURN, [a, b, x0, z0] = ovals[r];
      points.set([x0 + Math.sin(turn) * a * R[i], top - r * high, z0 + Math.cos(turn) * b * R[i]], i * 3);
    }
    // refit() moves each point with the vertex next to it.
    this.near = Array.from(R, (_, i) => {
      const [x, y, z] = points.subarray(i * 3, i * 3 + 3);
      let best = 0, least = Infinity;
      for (let v = 0; v < n; v++) {
        const d = (P[v * 3] - x) ** 2 + (P[v * 3 + 1] - y) ** 2 + (P[v * 3 + 2] - z) ** 2;
        if (d < least && loose(v)) { least = d; best = v; }
      }
      return [best, x - P[best * 3], y - P[best * 3 + 1], z - P[best * 3 + 2]];
    });
    this.waist = new Float32Array(columns);
    for (let v = 0; v < n; v++) if (!free[v]) {
      const c = Math.round(this.place(P, v)[0]) % columns;
      this.waist[c] = Math.max(this.waist[c], P[v * 3 + 1]);
    }
    this.tie(geometry);
  }

  /** Ties the points of a garment, this one or one worn over it, to the links around them. The higher up, the more they keep of the bones they had. */
  tie(geometry) {
    const {position: {array: P}, skinIndex: {array: skinIndex}, skinWeight: {array: skinWeight}} = geometry.attributes;
    const {rig, rows, columns, waist} = this, n = P.length / 3, free = heldBy(rig, {skinIndex, skinWeight}, ARM);
    const index = new Uint8Array(n * 4), weight = new Uint16Array(n * 4), first = rig.bones.length;
    for (let v = 0; v < n; v++) {
      const [u, w] = this.place(P, v), left = Math.floor(u) % columns, all = new Map();
      const edge = waist[left] + (waist[(left + 1) % columns] - waist[left]) * (u % 1), share = free[v] ? 0 : soft(-.35, .5, w) * soft(0, HOLD, edge - P[v * 3 + 1]);
      const add = (bone, amount) => { if (amount > 0) all.set(bone, (all.get(bone) ?? 0) + amount); };
      for (let k = v * 4; k < v * 4 + 4; k++) add(skinIndex[k], skinWeight[k] / 65535 * (1 - share));
      if (share) {
        const a = u % 1, s = clamp(w - .5, 0, rows - 1), r = Math.min(rows - 1, Math.floor(s)), b = s - r;
        for (const [col, x] of [[left, 1 - a], [(left + 1) % columns, a]]) {
          add(first + col * rows + r, share * x * (1 - b));
          add(first + col * rows + Math.min(rows - 1, r + 1), share * x * b);
        }
      }
      const best = [...all].sort((a, b) => b[1] - a[1]), rest = best[4]?.[1] ?? 0, four = best.slice(0, 4).map(([bone, x]) => [bone, x - rest]);
      const sum = four.reduce((t, [, x]) => t + x, 0);
      four.forEach(([bone, x], k) => { index[v * 4 + k] = bone; weight[v * 4 + k] = Math.round(x / sum * 65535); });
    }
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
  }

  /** The bones: one for every link, each string held by the hips. */
  string() {
    const {rig, rows, columns, id} = this;
    this.chains = Array.from({length: columns}, (_, c) => {
      const bones = Array.from({length: rows}, (_, r) => Object.assign(new THREE.Bone(), {name: `${id}_${c}_${r}`}));
      bones.forEach((bone, r) => (r ? bones[r - 1] : rig.root).add(bone));
      return {bones};
    });
    const all = this.chains.flatMap(c => c.bones);
    this.skeleton = rig.skeleton(all, all.map(() => new THREE.Matrix4()));
    this.matrices = rig.bones.map(b => b.matrixWorld.elements);
  }

  /** Lays bones and drape along the points. */
  hang() {
    const {rig: {rest, at, bones: {length: first}}, points, rows, columns, limbs, chains, skeleton} = this, hips = Array.from(rest.subarray(0, 3));
    const half = (name, k) => (rest[at[`left_${name}`] * 3 + k] + (k ? 1 : -1) * rest[at[`right_${name}`] * 3 + k]) / 2;
    this.drape = new Drape({rest: points, rows, hips, limbs, legs: ['leg', 'knee', 'foot'].map(name => [half(name, 0), half(name, 1)])});
    this.moving = [...new Set([0, at.left_leg, at.right_leg, at.left_knee, at.right_knee, ...limbs.map(l => l.bone)])];
    this.last = null;
    this.frames = [];
    for (let c = 0; c < columns; c++) for (let r = 0; r < rows; r++) {
      const o = (c * (rows + 1) + r) * 3, from = r ? points.subarray(o - 3, o) : hips;
      chains[c].bones[r].position.set(points[o] - from[0], points[o + 1] - from[1], points[o + 2] - from[2]);
      skeleton.boneInverses[first + c * rows + r].makeTranslation(-points[o], -points[o + 1], -points[o + 2]);
      this.frames.push(this.frame(points, c, r, new THREE.Quaternion()).invert());
    }
  }

  /** How the piece of cloth around one link lies. */
  frame(x, c, r, out) {
    const {rows, columns} = this, step = rows + 1, o = (c * step + r) * 3, n = ((c + 1) % columns * step + r) * 3, p = ((c + columns - 1) % columns * step + r) * 3;
    Y.set(x[o] - x[o + 3], x[o + 1] - x[o + 4], x[o + 2] - x[o + 5]).normalize();
    X.set(0, 0, 0);
    for (let k = 0; k < 2; k++) X.add(Z.set(x[n + k * 3] - x[p + k * 3], x[n + k * 3 + 1] - x[p + k * 3 + 1], x[n + k * 3 + 2] - x[p + k * 3 + 2]));
    X.addScaledVector(Y, -X.dot(Y)).normalize();
    Z.crossVectors(X, Y);
    return out.setFromRotationMatrix(M.makeBasis(X, Y, Z));
  }

  /** Call after posing the body. seat: what somebody sits on, or null; see props.js. dt: seconds since the last time, or 0 for a pose of its own. */
  update(seat = null, dt = 0) {
    const {drape, rig: {at}, matrices: m, chains, rows, columns, frames, moving} = this;
    const pose = Float32Array.from([...moving.flatMap(i => [...m[i]]), ...Object.values(seat ?? {})]);
    this.still = this.last?.length === pose.length && pose.every((v, i) => v === this.last[i]) ? this.still + dt : 0;
    if (this.last && this.still && (!dt || this.still > SETTLED)) return;
    this.last = pose;
    drape.solve(m[0], [m[at.left_leg], m[at.right_leg]], [m[at.left_knee], m[at.right_knee]], m, seat, dt);
    ROOT.setFromRotationMatrix(M.fromArray(m[0]));
    for (let c = 0; c < columns; c++) {
      Q.copy(ROOT);
      for (let r = 0; r < rows; r++) {
        this.frame(drape.x, c, r, F).multiply(frames[c * rows + r]);
        chains[c].bones[r].quaternion.copy(Q.invert()).multiply(F);
        Q.copy(F);
      }
      chains[c].bones[0].updateMatrixWorld(true);
    }
  }

  /** Lets `job` lay the skirt in other poses; afterwards it hangs and swings on as before. */
  unchanged(job) {
    const {drape, last, still, chains} = this, {x, speed, was} = drape, kept = [x.slice(), speed.slice()];
    const turns = chains.map(({bones}) => bones.map(b => b.quaternion.clone()));
    try {
      return job();
    } finally {
      x.set(kept[0]);
      speed.set(kept[1]);
      drape.was = was;
      Object.assign(this, {last, still});
      chains.forEach(({bones}, c) => {
        bones.forEach((b, r) => b.quaternion.copy(turns[c][r]));
        bones[0].updateMatrixWorld(true);
      });
    }
  }

  dispose() {
    for (const {bones} of this.chains) bones[0].removeFromParent();
    this.skeleton.dispose();
  }
}

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
const Q = new THREE.Quaternion(), F = new THREE.Quaternion(), ROOT = new THREE.Quaternion();

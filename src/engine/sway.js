// Loose cloth of clothes that were made in the studio (src/tailor): hems, wide sleeves and legs lag behind, swing and fold
// as the person moves. Every point of loose cloth is a small weight. It is drawn to where the bones alone would carry it and
// may be only so far from there; the cloth between two points keeps its length; nothing goes through the body or the floor.
// What comes out is written back into the garment as it stands at rest, so that the same bones still draw it.
import * as THREE from 'three/webgpu';
import {weld} from './bound.js';

const GRAVITY = 9.8, ROUNDS = 3, LEAST = 6; // of 255: cloth that is looser than this moves
const G = new THREE.Matrix4(), B = new THREE.Matrix4();

export class Sway {
  /**
   * mesh: the garment as it is worn; pak: its pack, with `loose` (how freely, 0 to 255) and `room` (millimetres to the skin)
   * for each vertex and meta.sway {flow, reach, stiff}; rig, limbs: the bones and the round pieces along them (skirt.js), for cloth
   * that hangs around the legs.
   */
  constructor(mesh, pak, rig = null, limbs = []) {
    Object.assign(this, {mesh, pak, rig, limbs, started: false, last: 0});
    this.legs = rig ? ['left_leg', 'left_knee', 'right_leg', 'right_knee'].map(name => rig.at[name]) : [];
    this.cut();
  }

  /** Finds the points that move, the cloth between them and the bones that carry them. */
  cut() {
    const {mesh: {geometry}, pak} = this, {loose, room, index} = pak.arrays, same = pak.weld ??= weld(pak.arrays.position), n = loose.length, {flow = .5, reach = .07} = pak.meta.sway ?? {};
    const moves = v => loose[same[v]] > LEAST, wanted = new Uint8Array(n), id = new Int32Array(n).fill(-1), first = [];
    for (let t = 0; t < index.length; t += 3) {
      const corners = [same[index[t]], same[index[t + 1]], same[index[t + 2]]];
      if (corners.some(moves)) for (const v of corners) wanted[v] = 1;
    }
    for (let v = 0; v < n; v++) if (wanted[v] && same[v] === v) { id[v] = first.length; first.push(v); }
    const count = this.count = first.length, edges = [], seen = new Set(), faces = [];
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [id[same[index[t]]], id[same[index[t + 1]]], id[same[index[t + 2]]]];
      if (a < 0 || b < 0 || c < 0 || a === b || b === c || c === a) continue;
      faces.push(a, b, c);
      for (const [p, q] of [[a, b], [b, c], [c, a]]) {
        const key = p < q ? p * count + q : q * count + p;
        if (!seen.has(key)) { seen.add(key); edges.push(p, q); }
      }
    }
    const {skinIndex, skinWeight} = geometry.attributes, free = new Float32Array(count), far = new Float32Array(count), back = new Float32Array(count);
    const bones = new Uint16Array(count * 4), shares = new Float32Array(count * 4);
    first.forEach((v, i) => {
      free[i] = moves(v) ? loose[v] / 255 : 0;
      far[i] = free[i] * reach;
      back[i] = Math.min(far[i], Math.max(.002, room[v] / 1000 - .003)); // no further in than there is air
      let sum = 0;
      for (let k = 0; k < 4; k++) { bones[i * 4 + k] = skinIndex.array[v * 4 + k]; sum += shares[i * 4 + k] = skinWeight.array[v * 4 + k]; }
      for (let k = 0; k < 4; k++) shares[i * 4 + k] /= sum || 1;
    });
    const own = [];
    for (let v = 0; v < n; v++) if (id[same[v]] >= 0 && free[id[same[v]]] > 0) own.push(v, id[same[v]]);
    Object.assign(this, {
      first: Uint32Array.from(first), edges: Uint32Array.from(edges), faces: Uint32Array.from(faces), own: Uint32Array.from(own), free, far, back, bones, shares,
      used: [...new Set(bones)], carried: new Float32Array(mesh_bones(this.mesh) * 12), matrix: new Float32Array(count * 12), lengths: new Float32Array(edges.length / 2),
      home: new Float32Array(count * 3), out: new Float32Array(count * 3), goal: new Float32Array(count * 3), before: new Float32Array(count * 3), x: new Float32Array(count * 3), prev: new Float32Array(count * 3),
      normal: new Float32Array(count * 3), drag: 2 + 6 * (1 - flow), carry: 1 - (.2 + .5 * flow), hold: .02 + .1 * (1 - flow), squeeze: .08 + .3 * (1 - flow),
      rest: {position: geometry.attributes.position.array.slice(), normal: geometry.attributes.normal.array.slice()}
    });
    this.refit(this.limbs, false);
  }

  /** After the garment was laid onto another body: the cloth is measured anew, and hangs still. */
  refit(limbs = this.limbs, again = true) {
    const {mesh: {geometry}, first, edges, lengths, home, out, rest} = this, P = geometry.attributes.position.array, N = geometry.attributes.normal.array;
    if (again) { rest.position.set(P); rest.normal.set(N); }
    first.forEach((v, i) => { for (let c = 0; c < 3; c++) { home[i * 3 + c] = P[v * 3 + c]; out[i * 3 + c] = N[v * 3 + c]; } });
    for (let e = 0; e < lengths.length; e++) { const a = edges[e * 2] * 3, b = edges[e * 2 + 1] * 3; lengths[e] = Math.hypot(home[a] - home[b], home[a + 1] - home[b + 1], home[a + 2] - home[b + 2]); }
    Object.assign(this, {limbs: limbs.filter(l => l.ra > 0 && this.legs.includes(l.bone)), started: false});
    let low = -Infinity;
    for (const l of this.limbs) low = Math.max(low, l.a[1] + l.ra, l.b[1] + l.rb);
    this.low = Uint8Array.from(first, (v, i) => (home[i * 3 + 1] < low + .05 ? 1 : 0)); // only what hangs at the height of the legs can meet them
  }

  /** The garment as it stands without any swing: for measuring it, and for files. */
  still() {
    const {mesh: {geometry: {attributes: {position, normal}}}, rest} = this;
    if (!this.started) return;
    position.array.set(rest.position);
    normal.array.set(rest.normal);
    position.needsUpdate = normal.needsUpdate = true;
    this.started = false;
  }

  /** dt: seconds since the last time. The bones are where they are drawn (their world matrices are up to date). */
  update(dt) {
    const {count, mesh} = this;
    if (!count || !(dt > 0)) return;
    const {used, carried, matrix, bones, shares, home, out, goal, before, x, prev, normal, free, far, back, edges, lengths, faces, own} = this, {skeleton} = mesh;
    G.copy(mesh.matrixWorld).invert();
    for (const b of used) { // each bone as it carries the cloth, in the person's own room: three rows of four
      const e = B.multiplyMatrices(G, skeleton.bones[b].matrixWorld).multiply(skeleton.boneInverses[b]).elements, o = b * 12;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) carried[o + r * 4 + c] = e[c * 4 + r];
    }
    let jump = 0;
    for (let i = 0; i < count; i++) {
      const m = i * 12, p = i * 3;
      for (let k = 0; k < 12; k++) matrix[m + k] = shares[i * 4] * carried[bones[i * 4] * 12 + k] + shares[i * 4 + 1] * carried[bones[i * 4 + 1] * 12 + k] + shares[i * 4 + 2] * carried[bones[i * 4 + 2] * 12 + k] + shares[i * 4 + 3] * carried[bones[i * 4 + 3] * 12 + k];
      for (let r = 0; r < 3; r++) {
        before[p + r] = goal[p + r];
        goal[p + r] = matrix[m + r * 4] * home[p] + matrix[m + r * 4 + 1] * home[p + 1] + matrix[m + r * 4 + 2] * home[p + 2] + matrix[m + r * 4 + 3];
        normal[p + r] = matrix[m + r * 4] * out[p] + matrix[m + r * 4 + 1] * out[p + 1] + matrix[m + r * 4 + 2] * out[p + 2];
      }
      const l = Math.hypot(normal[p], normal[p + 1], normal[p + 2]) || 1;
      normal[p] /= l; normal[p + 1] /= l; normal[p + 2] /= l;
      jump = Math.max(jump, Math.abs(goal[p] - before[p]), Math.abs(goal[p + 1] - before[p + 1]), Math.abs(goal[p + 2] - before[p + 2]));
    }
    if (!this.started || jump > .3) { // somebody new, or a leap to another place: the cloth is there already
      x.set(goal); prev.set(goal); before.set(goal);
      this.started = true;
      this.last = 0;
    }
    const steps = dt > 1 / 40 ? 2 : 1, h = Math.min(dt, .05) / steps, {carry, hold, squeeze} = this, limbs = this.pieces();
    for (let step = 0; step < steps; step++) {
      const keep = Math.max(0, 1 - this.drag * h) * (this.last ? h / this.last : 0), fall = GRAVITY * h * h;
      this.last = h;
      for (let i = 0; i < count; i++) {
        const p = i * 3;
        if (!free[i]) { x[p] = prev[p] = goal[p]; x[p + 1] = prev[p + 1] = goal[p + 1]; x[p + 2] = prev[p + 2] = goal[p + 2]; continue; }
        const along = 1 - free[i] * (1 - carry), m = i * 12; // how much of the body's own way the cloth goes along with at once
        // The cloth was cut as it hangs on somebody who stands. Its weight only moves it where it is turned away from that: a sleeve on a raised arm.
        const weight = fall * free[i], down = [matrix[m + 1] * weight, (matrix[m + 5] - 1) * weight, matrix[m + 9] * weight];
        for (let c = 0; c < 3; c++) {
          const moved = (goal[p + c] - before[p + c]) * along, speed = (x[p + c] - prev[p + c]) * keep;
          prev[p + c] = x[p + c] + moved;
          x[p + c] += moved + speed + down[c];
        }
      }
      for (let round = 0; round < ROUNDS; round++) {
        for (let e = 0; e < lengths.length; e++) { // the cloth between two points keeps its length, and gives way sooner when pushed together
          const a = edges[e * 2], b = edges[e * 2 + 1], pa = a * 3, pb = b * 3, dx = x[pb] - x[pa], dy = x[pb + 1] - x[pa + 1], dz = x[pb + 2] - x[pa + 2], l = Math.hypot(dx, dy, dz) || 1e-9;
          const wa = free[a] ? 1 : 0, wb = free[b] ? 1 : 0, w = wa + wb;
          if (!w) continue;
          const s = (l - lengths[e]) / l * (l < lengths[e] ? squeeze : 1) / w;
          x[pa] += dx * s * wa; x[pa + 1] += dy * s * wa; x[pa + 2] += dz * s * wa;
          x[pb] -= dx * s * wb; x[pb + 1] -= dy * s * wb; x[pb + 2] -= dz * s * wb;
        }
        for (let i = 0; i < count; i++) {
          if (!free[i]) continue;
          const p = i * 3;
          let dx = x[p] - goal[p], dy = x[p + 1] - goal[p + 1], dz = x[p + 2] - goal[p + 2];
          const pull = 1 - hold * (1.2 - free[i]); // it wants back to its own shape, held cloth more so
          dx *= pull; dy *= pull; dz *= pull;
          const inward = -(dx * normal[p] + dy * normal[p + 1] + dz * normal[p + 2]) - back[i];
          if (inward > 0) { dx += normal[p] * inward; dy += normal[p + 1] * inward; dz += normal[p + 2] * inward; } // the body is behind it
          const l = Math.hypot(dx, dy, dz);
          if (l > far[i]) { const s = far[i] / l; dx *= s; dy *= s; dz *= s; }
          x[p] = goal[p] + dx; x[p + 1] = goal[p + 1] + dy; x[p + 2] = goal[p + 2] + dz;
          if (this.low[i] && round === ROUNDS - 1) for (const [ax, ay, az, bx, by, bz, ra, rb] of limbs) { // legs push it aside
            const ex = bx - ax, ey = by - ay, ez = bz - az, t = Math.min(1, Math.max(0, ((x[p] - ax) * ex + (x[p + 1] - ay) * ey + (x[p + 2] - az) * ez) / (ex * ex + ey * ey + ez * ez)));
            const qx = x[p] - ax - ex * t, qy = x[p + 1] - ay - ey * t, qz = x[p + 2] - az - ez * t, d = Math.hypot(qx, qy, qz), r = ra + (rb - ra) * t + .004;
            if (d < r && d > 1e-6) { const s = r / d - 1; x[p] += qx * s; x[p + 1] += qy * s; x[p + 2] += qz * s; }
          }
          if (x[p + 1] < .004) x[p + 1] = .004; // the floor
        }
      }
      before.set(goal); // the second half of a long step: the body has arrived
    }
    this.write(matrix, x, faces, own, free);
  }

  /** The round pieces of the legs where they are now: [ax, ay, az, bx, by, bz, radius at a, radius at b]. */
  pieces() {
    const {limbs, rig} = this, moved = new Map(), point = new THREE.Vector3();
    return limbs.map(({bone, a, b, ra, rb}) => {
      if (!moved.has(bone)) moved.set(bone, new THREE.Matrix4().multiplyMatrices(G, rig.bones[bone].matrixWorld).multiply(rig.inverses[bone]));
      return [...point.fromArray(a).applyMatrix4(moved.get(bone)).toArray(), ...point.fromArray(b).applyMatrix4(moved.get(bone)).toArray(), ra, rb];
    });
  }

  /** Writes the cloth back as it would stand at rest to be drawn there by its bones, with the way it faces. */
  write(matrix, x, faces, own, free) {
    const {count, mesh: {geometry: {attributes: {position, normal}}}} = this, sum = this.faced ??= new Float32Array(count * 3), back = this.inverse ??= new Float32Array(count * 9);
    sum.fill(0);
    for (let t = 0; t < faces.length; t += 3) {
      const a = faces[t] * 3, b = faces[t + 1] * 3, c = faces[t + 2] * 3, ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2], vx = x[c] - x[a], vy = x[c + 1] - x[a + 1], vz = x[c + 2] - x[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const p of [a, b, c]) { sum[p] += nx; sum[p + 1] += ny; sum[p + 2] += nz; }
    }
    for (let i = 0; i < count; i++) { // each point's own bones, turned round
      if (!free[i]) continue;
      const m = i * 12, o = i * 9, [a, b, c, , d, e, f, , g, h, k] = matrix.subarray(m, m + 11), det = a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g) || 1;
      back[o] = (e * k - f * h) / det; back[o + 1] = (c * h - b * k) / det; back[o + 2] = (b * f - c * e) / det;
      back[o + 3] = (f * g - d * k) / det; back[o + 4] = (a * k - c * g) / det; back[o + 5] = (c * d - a * f) / det;
      back[o + 6] = (d * h - e * g) / det; back[o + 7] = (b * g - a * h) / det; back[o + 8] = (a * e - b * d) / det;
    }
    const P = position.array, N = normal.array;
    for (let j = 0; j < own.length; j += 2) {
      const v = own[j] * 3, i = own[j + 1], p = i * 3, m = i * 12, o = i * 9, dx = x[p] - matrix[m + 3], dy = x[p + 1] - matrix[m + 7], dz = x[p + 2] - matrix[m + 11];
      for (let r = 0; r < 3; r++) P[v + r] = back[o + r * 3] * dx + back[o + r * 3 + 1] * dy + back[o + r * 3 + 2] * dz;
      const nx = back[o] * sum[p] + back[o + 1] * sum[p + 1] + back[o + 2] * sum[p + 2], ny = back[o + 3] * sum[p] + back[o + 4] * sum[p + 1] + back[o + 5] * sum[p + 2], nz = back[o + 6] * sum[p] + back[o + 7] * sum[p + 1] + back[o + 8] * sum[p + 2];
      const l = Math.hypot(nx, ny, nz);
      if (l > 1e-12) { N[v] = nx / l; N[v + 1] = ny / l; N[v + 2] = nz / l; }
    }
    position.needsUpdate = normal.needsUpdate = true;
  }
}

const mesh_bones = mesh => mesh.skeleton.bones.length;

// Finds the head that a photo shows: turns the points that Google's landmark model marks in it into weights of GNM's
// directions, by least squares with a prior, as Google's own fitter does (gnm/prediction). The head is the same in all
// photos of somebody; camera, pose and what the face does are each photo's own. No DOM and no three.js in here.

const N = 7; // of a photo: turn (3), place across (2), distance and focal length as logarithms
const USUAL_FOCAL = .62; // of the diagonal: the front camera of a phone, about 27 mm on film
const LEAST_ERROR = 1.6, CUT = 2.5; // of 448 pixels: how well a point is known at best; misses beyond CUT errors count ever less
const FACE = 3; // how much less likely a face at work is than another head
const TOGETHER = 4; // neighbouring points err alike, so this many tell as much as one
const STARTS = [0, 35, -35, 65, -65]; // degrees
const FEW = 2, MANY = 120; // from more photos than this on, so many of the movements of the face have to do: whoever is filmed keeps a calm face
const REACH = .5, CLOSEST = .32; // metres from a camera to the middle of a head: as far as an arm holds it, and as near as anybody does

/** Rotation matrix (rows) for a turn vector. */
export function turned([x, y, z]) {
  const a = Math.hypot(x, y, z);
  if (a < 1e-9) return [1, -z, y, z, 1, -x, -y, x, 1];
  const c = Math.cos(a), s = Math.sin(a), [i, j, k] = [x / a, y / a, z / a], d = 1 - c;
  return [c + i * i * d, i * j * d - k * s, i * k * d + j * s, j * i * d + k * s, c + j * j * d, j * k * d - i * s, k * i * d - j * s, k * j * d + i * s, c + k * k * d];
}
const times = (A, B) => Array.from({length: 9}, (_, i) => A[i - i % 3] * B[i % 3] + A[i - i % 3 + 1] * B[i % 3 + 3] + A[i - i % 3 + 2] * B[i % 3 + 6]);

/** Solves A x = b for a symmetric A (n x n, the lower half is read and overwritten) and several b (n x m). */
export function solve(A, b, n, m = 1) {
  for (let j = 0; j < n; j++) {
    const row = j * n;
    let d = A[row + j];
    for (let k = 0; k < j; k++) d -= A[row + k] ** 2;
    A[row + j] = d = Math.sqrt(Math.max(d, 1e-12));
    for (let i = j + 1; i < n; i++) {
      const at = i * n;
      let s = A[at + j];
      for (let k = 0; k < j; k++) s -= A[at + k] * A[row + k];
      A[at + j] = s / d;
    }
  }
  for (let i = 0; i < n; i++) { // whole rows of b at a time, which lie together
    const at = i * m, d = A[i * n + i];
    for (let k = 0; k < i; k++) { const x = A[i * n + k], from = k * m; if (x) for (let c = 0; c < m; c++) b[at + c] -= x * b[from + c]; }
    for (let c = 0; c < m; c++) b[at + c] /= d;
  }
  for (let i = n - 1; i >= 0; i--) {
    const at = i * m, d = A[i * n + i];
    for (let k = i + 1; k < n; k++) { const x = A[k * n + i], from = k * m; if (x) for (let c = 0; c < m; c++) b[at + c] -= x * b[from + c]; }
    for (let c = 0; c < m; c++) b[at + c] /= d;
  }
  return b;
}

/** What points.pak holds, ready to work with: {n, zones, zone, slot, verts, eye, head: {names, D}, face: {names, D}}, D in metres (names x points x 3). */
export function basisOf({meta, arrays}) {
  const n = arrays.verts.length, grow = (moves, scale) => Float32Array.from(moves, (x, i) => x * scale[Math.floor(i / (n * 3))]);
  return {n, zones: arrays.zones, zone: meta.zones, slot: arrays.slot, verts: arrays.verts, eye: arrays.eye,
    head: {names: meta.head, D: grow(arrays.head, arrays.head_scale)}, face: {names: meta.face, D: grow(arrays.face, arrays.face_scale)}};
}

/** Those `count` directions that move the points most. */
function largest({names, D}, n, count) {
  const size = n * 3, far = names.map((name, k) => { let s = 0; for (let i = k * size; i < k * size + size; i++) s += D[i] * D[i]; return s; });
  const best = names.map((name, k) => k).sort((a, b) => far[b] - far[a]).slice(0, count), out = new Float32Array(best.length * size);
  best.forEach((k, i) => out.set(D.subarray(k * size, k * size + size), i * size));
  return {names: best.map(k => names[k]), D: out};
}

/** The points of one photo that the basis knows: seen = {points (729 x 2, pixels), sigma (729, of 448), scale (pixels of the photo per pixel of 448), width, height, focal}. */
function viewOf({slot, eye, n}, {points, sigma, scale, width, height, focal}) {
  const xy = new Float64Array(n * 2), w = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    xy[i * 2] = points[slot[i] * 2] - width / 2;
    xy[i * 2 + 1] = points[slot[i] * 2 + 1] - height / 2;
    w[i] = eye[i] ? 0 : 1 / (scale * Math.hypot(sigma[slot[i]], LEAST_ERROR)); // eyeballs turn by themselves
  }
  return {xy, w, focal: focal ?? USUAL_FOCAL * Math.hypot(width, height), near: focal ? CLOSEST : REACH, sure: focal ? .05 : .25};
}

/**
 * Which way a head looks in a picture, at a glance: [to the side, up, tilted] in degrees. To the side counts towards the right of the picture,
 * up towards its top. base: the average head's vertices (n x 3) for the points that the basis knows; points: 729 x 2, in pixels.
 * A camera far away is assumed, which is a few degrees off for one at arm's length: enough to sort pictures, not to fit a head.
 */
export function poseOf({n, slot, eye}, base, points) {
  const P = [0, 0, 0], p = [0, 0];
  let count = 0;
  for (let i = 0; i < n; i++) if (!eye[i]) { count++; for (let k = 0; k < 3; k++) P[k] += base[i * 3 + k]; p[0] += points[slot[i] * 2]; p[1] += points[slot[i] * 2 + 1]; }
  for (let k = 0; k < 3; k++) P[k] /= count;
  p[0] /= count; p[1] /= count;
  const A = new Float64Array(9), b = [new Float64Array(3), new Float64Array(3)];
  for (let i = 0; i < n; i++) if (!eye[i]) {
    const q = [base[i * 3] - P[0], base[i * 3 + 1] - P[1], base[i * 3 + 2] - P[2]];
    for (let j = 0; j < 3; j++) {
      for (let k = 0; k < 3; k++) A[j * 3 + k] += q[j] * q[k];
      b[0][j] += q[j] * (points[slot[i] * 2] - p[0]);
      b[1][j] += q[j] * (points[slot[i] * 2 + 1] - p[1]);
    }
  }
  const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
  const r1 = unit([...solve(Float64Array.from(A), b[0], 3)]), raw = [...solve(Float64Array.from(A), b[1], 3)], along = r1[0] * raw[0] + r1[1] * raw[1] + r1[2] * raw[2];
  const r2 = unit(raw.map((x, k) => x - along * r1[k])), r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]], deg = 180 / Math.PI;
  return [Math.atan2(r1[2], -r3[2]) * deg, Math.asin(Math.max(-1, Math.min(1, -r2[2]))) * deg, Math.atan2(r1[1], -r2[1]) * deg];
}

/** Where the camera of a photo sees vertices: V (n x 3) -> [x, y] in pixels from its middle, and how far away. */
export function project({R, at, middle}, V, i) {
  const x = V[i * 3] - middle[0], y = V[i * 3 + 1] - middle[1], z = V[i * 3 + 2] - middle[2], far = Math.exp(at[2]), f = Math.exp(at[3]);
  const X = R[0] * x + R[1] * y + R[2] * z + at[0] * far, Y = R[3] * x + R[4] * y + R[5] * z + at[1] * far, Z = R[6] * x + R[7] * y + R[8] * z + far;
  return [f * X / Z, f * Y / Z, Z];
}

/**
 * base: the vertices (n x 3) of the average head that the weights are added to; seen: one or more photos, see viewOf().
 * Resolves with {head: {name: weight}, photos: [{R, at, middle, face: {name: weight}, error (pixels of 448)}]}.
 * pause(): awaited between steps, so that the page can draw.
 */
export async function fitHead(basis, base, seen, {pause = () => {}, steps = 9} = {}) {
  const {n, head} = basis, face = seen.length > FEW ? largest(basis.face, n, MANY) : basis.face, H = head.names.length, E = face.names.length, middle = [0, 1, 2].map(k => { let s = 0; for (let i = 0; i < n; i++) s += base[i * 3 + k]; return s / n; });
  const views = seen.map(s => viewOf(basis, s)), h = new Float64Array(H), Q = Float64Array.from(base);
  const placeOf = (R, {xy, w, focal, near}) => { // from the size and the middle of the points
    let sw = 0, mx = 0, my = 0, qx = 0, qy = 0, a = 0, b = 0;
    const P = i => { const x = base[i * 3] - middle[0], y = base[i * 3 + 1] - middle[1], z = base[i * 3 + 2] - middle[2]; return [R[0] * x + R[1] * y + R[2] * z, R[3] * x + R[4] * y + R[5] * z]; };
    for (let i = 0; i < n; i++) { const [x, y] = P(i); sw += w[i]; mx += w[i] * xy[i * 2]; my += w[i] * xy[i * 2 + 1]; qx += w[i] * x; qy += w[i] * y; }
    mx /= sw; my /= sw; qx /= sw; qy /= sw;
    for (let i = 0; i < n; i++) { const [x, y] = P(i); a += w[i] * ((xy[i * 2] - mx) ** 2 + (xy[i * 2 + 1] - my) ** 2); b += w[i] * ((x - qx) ** 2 + (y - qy) ** 2); }
    const size = Math.sqrt(a / b), f = Math.max(focal, near * size), far = f / size; // whoever seems too near was cut out of a larger photo
    return [mx / f - qx / far, my / f - qy / far, Math.log(far), Math.log(f)];
  };

  /** Errors and how they change: rows of `out` are pixels in units of what is expected. J: columns of the photo's own values, the head's, the movements'. */
  function look(view, e, whole) {
    const {R, at, xy, w} = view, V = view.V ??= new Float64Array(n * 3), far = Math.exp(at[2]), f = Math.exp(at[3]), wide = whole ? N + H + E : N, J = new Float32Array(n * 2 * wide), r = new Float64Array(n * 2);
    V.set(Q);
    for (let k = 0; k < E; k++) if (e[k]) for (let i = 0, o = k * n * 3; i < n * 3; i++) V[i] += e[k] * face.D[o + i];
    let cost = 0, sum = 0, all = 0;
    for (let i = 0; i < n; i++) {
      if (!w[i]) continue;
      const x = V[i * 3] - middle[0], y = V[i * 3 + 1] - middle[1], z = V[i * 3 + 2] - middle[2];
      const a = R[0] * x + R[1] * y + R[2] * z, b = R[3] * x + R[4] * y + R[5] * z, c = R[6] * x + R[7] * y + R[8] * z;
      const X = a + at[0] * far, Y = b + at[1] * far, Z = c + far, u = X / Z, v = Y / Z, du = f * u - xy[i * 2], dv = f * v - xy[i * 2 + 1];
      const miss = Math.hypot(du, dv) * w[i], trust = 1 / (1 + (miss / CUT) ** 2), s = w[i] * Math.sqrt(trust / TOGETHER), g = s * f / Z, row = i * 2 * wide, next = row + wide;
      cost += CUT ** 2 * Math.log(1 + (miss / CUT) ** 2) / TOGETHER;
      sum += trust * Math.hypot(du, dv);
      all += trust;
      r[i * 2] = s * du;
      r[i * 2 + 1] = s * dv;
      const put = (col, dx, dy, dz) => { J[row + col] = g * (dx - u * dz); J[next + col] = g * (dy - v * dz); };
      put(0, 0, -c, b);
      put(1, c, 0, -a);
      put(2, -b, a, 0);
      put(3, far, 0, 0);
      put(4, 0, far, 0);
      put(5, at[0] * far, at[1] * far, far);
      J[row + 6] = s * f * u;
      J[next + 6] = s * f * v;
      if (whole) for (const [D, from, count] of [[head.D, N, H], [face.D, N + H, E]]) for (let k = 0, o = i * 3; k < count; k++, o += n * 3) {
        const dx = D[o], dy = D[o + 1], dz = D[o + 2];
        put(from + k, R[0] * dx + R[1] * dy + R[2] * dz, R[3] * dx + R[4] * dy + R[5] * dz, R[6] * dx + R[7] * dy + R[8] * dz);
      }
    }
    return {J, r, wide, cost: cost + ((at[3] - view.usual) / view.sure) ** 2 + FACE * e.reduce((s, x) => s + x * x, 0), error: sum / all};
  }
  /** J'J and J'r, with the prior of the photo's own values; the lower half. */
  function normal({J, r, wide}, view, e) {
    const A = new Float64Array(wide * wide), b = new Float64Array(wide);
    for (let from = 0; from < n * 2; from += 4) { // two points at a time: that touches A half as often
      if (!view.w[from >> 1] && !view.w[(from >> 1) + 1]) continue;
      const last = Math.min(from + 3, n * 2 - 1), p = from * wide, q = Math.min(from + 1, last) * wide, s = Math.min(from + 2, last) * wide, t = last * wide, some = last - from === 3 ? 1 : 0;
      for (let i = 0; i < wide; i++) {
        const x = J[p + i], y = J[q + i], z = J[s + i] * some, u = J[t + i] * some, o = i * wide;
        if (!x && !y && !z && !u) continue;
        b[i] -= x * r[from] + y * r[from + 1] + (some ? z * r[from + 2] + u * r[from + 3] : 0);
        for (let k = 0; k <= i; k++) A[o + k] += x * J[p + k] + y * J[q + k] + z * J[s + k] + u * J[t + k];
      }
    }
    if (wide > N) for (let k = 0, i = N + H; k < E; k++, i++) { A[i * wide + i] += FACE; b[i] -= FACE * e[k]; }
    A[6 * wide + 6] += 1 / view.sure ** 2;
    b[6] -= (view.at[3] - view.usual) / view.sure ** 2;
    return {A, b};
  }
  const move = ({R, at}, d) => ({R: times(turned([d[0], d[1], d[2]]), R), at: [at[0] + d[3], at[1] + d[4], at[2] + Math.max(-.4, Math.min(.4, d[5])), at[3] + Math.max(-.3, Math.min(.3, d[6]))]});

  // First only where the head is and how it is turned, from several sides.
  const none = new Float64Array(E);
  for (const view of views) {
    let best = null;
    for (const yaw of STARTS) {
      const a = yaw * Math.PI / 180, R = times([1, 0, 0, 0, -1, 0, 0, 0, -1], turned([0, a, 0]));
      const at = placeOf(R, view);
      Object.assign(view, {R, at, usual: at[3]});
      let now = look(view, none);
      for (let step = 0, damp = 1e-3; step < 12; step++) {
        const {A, b} = normal(now, view, none), {R, at} = view;
        for (let i = 0; i < N; i++) A[i * N + i] *= 1 + damp;
        Object.assign(view, move(view, solve(A, b, N)));
        const next = look(view, none);
        if (next.cost < now.cost) { now = next; damp /= 4; } else { Object.assign(view, {R, at}); damp *= 8; }
      }
      if (!best || now.cost < best.cost) best = {cost: now.cost, R: view.R, at: view.at, usual: view.usual};
    }
    Object.assign(view, best, {e: new Float64Array(E)});
    await pause();
  }

  // Then everything together. What belongs to one photo is taken out of its equations first, so that only the head is left.
  const setHead = weights => { Q.set(base); for (let k = 0; k < H; k++) if (weights[k]) for (let i = 0, o = k * n * 3; i < n * 3; i++) Q[i] += weights[k] * head.D[o + i]; };
  const own = N + E;
  let last = Infinity;
  for (let step = 0, damp = 1e-3; step < steps; step++) {
    const S = new Float64Array(H * H), t = new Float64Array(H), kept = [];
    let cost = h.reduce((s, x) => s + x * x, 0);
    for (let k = 0; k < H; k++) { S[k * H + k] = 1; t[k] = -h[k]; }
    for (const view of views) {
      const now = look(view, view.e, true), {A, b} = normal(now, view, view.e), {wide} = now, of = i => (i < N ? i : i + H), full = (i, k) => A[Math.max(i, k) * wide + Math.min(i, k)];
      cost += now.cost;
      view.error = now.error;
      const C = new Float64Array(own * own), B = new Float64Array(own * (H + 1));
      for (let i = 0; i < own; i++) {
        for (let k = 0; k <= i; k++) C[i * own + k] = full(of(i), of(k)) * (i === k && i < N ? 1 + damp : 1);
        for (let k = 0; k < H; k++) B[i * (H + 1) + k] = full(of(i), N + k);
        B[i * (H + 1) + H] = b[of(i)];
      }
      const X = solve(C, Float64Array.from(B), own, H + 1);
      for (let i = 0; i < H; i++) {
        for (let k = 0; k <= i; k++) {
          let s = 0;
          for (let q = 0; q < own; q++) s += B[q * (H + 1) + i] * X[q * (H + 1) + k];
          S[i * H + k] += full(N + i, N + k) - s;
        }
        let s = 0;
        for (let q = 0; q < own; q++) s += B[q * (H + 1) + i] * X[q * (H + 1) + H];
        t[i] += b[N + i] - s;
      }
      kept.push(X);
      await pause();
    }
    if (last - cost < (views.length > FEW ? .004 : .002) * last && step > 2) break;
    last = cost;
    const d = solve(S, t, H);
    for (let k = 0; k < H; k++) h[k] += d[k];
    setHead(h);
    views.forEach((view, i) => {
      const X = kept[i], own1 = Float64Array.from({length: own}, (_, q) => { let s = X[q * (H + 1) + H]; for (let k = 0; k < H; k++) s -= X[q * (H + 1) + k] * d[k]; return s; });
      Object.assign(view, move(view, own1));
      for (let k = 0; k < E; k++) view.e[k] += own1[N + k];
    });
  }
  const named = (names, w) => Object.fromEntries(names.map((name, i) => [name, w[i]]));
  return {head: named(head.names, h), photos: views.map(({R, at, e, error}, i) => ({R, at, middle, face: named(face.names, e), error: error / seen[i].scale}))};
}

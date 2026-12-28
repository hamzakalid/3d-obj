// Turns quaternions into three angles per frame, as FBX files keep them, without jumps from one frame to the next.
//
// The three turns happen one after the other about fixed axes, in one of six orders. Every order has a pose in which two
// of its axes fall together; near it the angles race and what lies between two frames goes astray. So each bone gets the
// order that suits its own movements.

/** In the numbering of FBX: 0 turns about x first, then y, then z. */
export const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 2, 0], [1, 0, 2], [2, 0, 1], [2, 1, 0]];
const TURN = 2 * Math.PI, DEGREES = 180 / Math.PI, STEEP = 1e-5;
const near = (angle, to) => angle + TURN * Math.round((to - angle) / TURN);

/** quats: xyzw per frame. Returns the angles about x, y and z in degrees, three per frame. */
export function angles(quats, order = 0) {
  const n = quats.length / 4, out = new Float32Array(n * 3), [a, b, c] = ORDERS[order], e = (b - a + 3) % 3 === 1 ? 1 : -1;
  let A = 0, B = 0, C = 0;
  for (let f = 0; f < n; f++) {
    const q = [quats[f * 4], quats[f * 4 + 1], quats[f * 4 + 2]], w = quats[f * 4 + 3], l = 2 / (q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + w * w);
    // One number of the matrix that the quaternion stands for.
    const m = (r, k) => (r === k ? 1 - l * (q[(r + 1) % 3] ** 2 + q[(r + 2) % 3] ** 2) : l * (q[r] * q[k] + ((k - r + 3) % 3 === 1 ? -1 : 1) * w * q[3 - r - k]));
    const s = -e * m(c, a), cos = Math.hypot(m(a, a), m(b, a));
    let next;
    if (cos < STEEP) {
      const middle = Math.sign(s) * Math.PI / 2; // two axes are one: keep the first, let the last do the rest
      next = [A, near(middle, B), near(e * Math.sign(s) * A + Math.atan2(-e * m(a, b), m(b, b)), C)];
    } else {
      const first = Math.atan2(e * m(c, b), m(c, c)), middle = Math.atan2(s, cos), last = Math.atan2(e * m(b, a), m(a, a));
      const ways = [[first, middle, last], [first + Math.PI, Math.PI - middle, last + Math.PI]].map(([x, y, z]) => [near(x, A), near(y, B), near(z, C)]);
      const far = ([x, y, z]) => Math.abs(x - A) + Math.abs(y - B) + Math.abs(z - C);
      next = far(ways[0]) <= far(ways[1]) ? ways[0] : ways[1];
    }
    [A, B, C] = next;
    out[f * 3 + a] = A * DEGREES;
    out[f * 3 + b] = B * DEGREES;
    out[f * 3 + c] = C * DEGREES;
  }
  return out;
}

/** The quaternion of three angles in degrees. */
export function quaternion(x, y, z, order = 0) {
  let q = [0, 0, 0, 1];
  for (const axis of ORDERS[order]) {
    const half = [x, y, z][axis] / DEGREES / 2, s = Math.sin(half), c = Math.cos(half), t = [0, 0, 0], [i, j, k] = [axis, (axis + 1) % 3, (axis + 2) % 3];
    t[i] = c * q[i] + s * q[3];
    t[j] = c * q[j] - s * q[k];
    t[k] = c * q[k] + s * q[j];
    q = [...t, c * q[3] - s * q[i]];
  }
  return q;
}

/** How far, in degrees, the pose halfway between two frames is from where the quaternions have it, at worst. */
export function astray(quats, order) {
  const E = angles(quats, order);
  let worst = 0;
  for (let f = 1; f < quats.length / 4; f++) {
    const [o, p] = [f * 3, f * 4], [x, y, z] = [0, 1, 2].map(k => (E[o + k] + E[o + k - 3]) / 2), q = quaternion(x, y, z, order);
    let dot = 0, length = 0;
    for (let k = 0; k < 4; k++) { const v = quats[p + k] + quats[p + k - 4]; dot += v * q[k]; length += v * v; }
    worst = Math.max(worst, 2 * Math.acos(Math.min(1, Math.abs(dot) / Math.sqrt(length))) * DEGREES);
  }
  return worst;
}

/** The order that keeps all these tracks smoothest. The usual one, if it is good enough. */
export function bestOrder(tracks, enough = .25) {
  let best = 0, least = Infinity;
  for (let order = 0; order < 6; order++) {
    let worst = 0;
    for (const t of tracks) if ((worst = Math.max(worst, astray(t, order))) >= least) break;
    if (worst < least) [best, least] = [order, worst];
    if (least <= enough) break;
  }
  return best;
}

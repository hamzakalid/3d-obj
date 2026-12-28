// The recorded jog limps: one step is higher than the other and the hips jerk. Here both steps become the mean of the two, and the hips go up and down as they do when somebody runs:
// highest in the air, lowest in the middle of a step, where the knee gives way. Everything else is played as it was recorded.
const REACH = [.942, .964, .968, .948, .928, .922, .869, .82, .855, .907]; // height of the hips over the lower foot in each picture of one step, in hip heights
const FLIGHT = 7, HIGH = .92, BOUNCE = .035, EVEN = .945; // the picture in the middle of the air; how high the hips are, and how far they go up and down

/** The movement `id` as the town plays it. legs: whoever plays it bends the knees over the ground, and asks `hips` how high they are (body.js); light people do not, so their hips stay level. */
export function steady(id, clip, {legs = true} = {}) {
  if (id !== 'jog' || clip.steady) return clip;
  const {meta: {frames: n, joints}} = clip, many = joints.length, half = n / 2, rot = new Float32Array(clip.rot.length), root = new Float32Array(n * 3), low = new Float32Array(n), q = [0, 0, 0, 0];
  const other = joints.map(name => joints.indexOf(name.replace(/^(left|right)_/, (_, side) => (side === 'left' ? 'right_' : 'left_')))), mix = [[0, 2], [1, 1], [n - 1, 1]];
  const read = (f, j, mirrored) => { const o = (f % n * many + j) * 4, s = mirrored ? -1 : 1; let l = 0; for (let k = 0; k < 4; k++) { q[k] = clip.rot[o + k] * (k === 1 || k === 2 ? s : 1); l += q[k] * q[k]; } l = Math.sqrt(l); for (let k = 0; k < 4; k++) q[k] /= l; return q; };
  for (let f = 0; f < n; f++) {
    for (let j = 0; j < many; j++) {
      const o = (f * many + j) * 4, base = [...read(f, j, false)];
      for (const [by, w] of mix) for (const twin of [false, true]) { read(f + by + (twin ? half : 0), twin ? other[j] : j, twin); const s = q[0] * base[0] + q[1] * base[1] + q[2] * base[2] + q[3] * base[3] < 0 ? -w : w; for (let k = 0; k < 4; k++) rot[o + k] += s * q[k]; }
      const l = Math.hypot(rot[o], rot[o + 1], rot[o + 2], rot[o + 3]); for (let k = 0; k < 4; k++) rot[o + k] /= l;
    }
    for (const [by, w] of mix) for (let k = 0; k < 3; k++) root[f * 3 + k] += w / 8 * (clip.root[(f + by) % n * 3 + k] + (k ? 1 : -1) * clip.root[(f + by + half) % n * 3 + k]);
    low[f] = Math.max(0, EVEN - REACH[f % half]);
  }
  return Object.assign(Object.create(Object.getPrototypeOf(clip)), clip, {rot, root, low, steady: true, ...(legs && {hips: time => HIGH + BOUNCE * Math.cos(4 * Math.PI * (time / clip.duration - FLIGHT / n))})});
}

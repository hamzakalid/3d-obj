// Looks at a photo: finds the faces in it, marks the points of the clearest one, and tells hair, skin and clothes apart.
// run(model, input): what a model of public/data/photo makes of its input, see worker.js. No DOM in here.

const EDGE = 448, MARGIN = 1.2; // of the points' picture, and how much more than the head it shows
const ROUNDS = 5, STILL = .95; // how often to look closer at most, and how much two looks must agree for it to be enough
export const AREAS = 256, KINDS = ['nothing', 'hair', 'body', 'face', 'clothes', 'things'];
const FACES = 128, SURE = .6;

/** A square part [x0, y0, x1, y1] of a picture {data (RGBA), width, height} as size x size x 3 bytes; black where the picture ends. */
export function cut({data, width: w, height: h}, [x0, y0, x1], size, out = new Uint8Array(size * size * 3)) {
  const step = (x1 - x0) / size, n = Math.max(1, Math.ceil(step)); // so many looks per pixel to a side
  for (let y = 0, o = 0; y < size; y++) for (let x = 0; x < size; x++, o += 3) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = x0 + (x + (i + .5) / n) * step - .5, v = y0 + (y + (j + .5) / n) * step - .5, a = Math.floor(u), c = Math.floor(v), p = u - a, q = v - c;
      for (let k = 0; k < 4; k++) {
        const X = a + (k & 1), Y = c + (k >> 1);
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const s = (k & 1 ? p : 1 - p) * (k >> 1 ? q : 1 - q), at = (Y * w + X) * 4;
        r += s * data[at];
        g += s * data[at + 1];
        b += s * data[at + 2];
      }
    }
    out[o] = r / n / n + .5;
    out[o + 1] = g / n / n + .5;
    out[o + 2] = b / n / n + .5;
  }
  return out;
}

const whole = ({width: w, height: h}) => { const s = Math.max(w, h); return [(w - s) / 2, (h - s) / 2, (w + s) / 2, (h + s) / 2]; };
const around = (x, y, size) => [x - size / 2, y - size / 2, x + size / 2, y + size / 2];
const size = box => box[2] - box[0];
const common = (a, b) => {
  const i = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  return i / (size(a) * (a[3] - a[1]) + size(b) * (b[3] - b[1]) - i);
};

/** Where MediaPipe's short-range detector looks for faces: two in each of 16 x 16 fields, six in each of 8 x 8. */
const SPOTS = [[16, 2], [8, 6]].flatMap(([n, times]) => Array.from({length: n * n * times}, (_, i) => { const k = Math.floor(i / times); return [(k % n + .5) / n, (Math.floor(k / n) + .5) / n]; }));

/** The faces in a picture, the largest first: [{box, sure}]. */
export async function findFaces(run, picture, frame = whole(picture)) {
  const input = Float32Array.from(cut(picture, frame, FACES), v => v / 127.5 - 1), {regressors: R, classificators: C} = await run('faces', input), found = [], s = size(frame);
  for (let i = 0; i < SPOTS.length; i++) {
    const sure = 1 / (1 + Math.exp(-C[i]));
    if (sure < SURE) continue;
    const x = SPOTS[i][0] + R[i * 16] / FACES, y = SPOTS[i][1] + R[i * 16 + 1] / FACES, d = Math.max(R[i * 16 + 2], R[i * 16 + 3]) / FACES;
    found.push({sure, box: around(frame[0] + x * s, frame[1] + y * s, d * s)});
  }
  found.sort((a, b) => b.sure - a.sure);
  const apart = [];
  for (const f of found) if (!apart.some(a => common(a.box, f.box) > .3)) apart.push(f);
  return apart.sort((a, b) => size(b.box) - size(a.box));
}

/** Google's 729 points of the head in `box`, looking closer until it sits right: {points (x, y in pixels), sigma (of 448), scale, box}. */
export async function markPoints(run, picture, box, rounds = ROUNDS) {
  let last;
  for (let round = 0; round < rounds; round++) {
    const {landmarks_pixel: P, landmarks_variances: S} = await run('points', cut(picture, box, EDGE)), scale = size(box) / EDGE;
    const points = Float32Array.from(P, (v, i) => box[i & 1] + v * scale), lo = [1e9, 1e9], hi = [-1e9, -1e9];
    points.forEach((v, i) => { lo[i & 1] = Math.min(lo[i & 1], v); hi[i & 1] = Math.max(hi[i & 1], v); });
    last = {points, sigma: Float32Array.from(S, Math.sqrt), scale, box};
    const next = around((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, Math.max(hi[0] - lo[0], hi[1] - lo[1]) * MARGIN);
    if (common(next, box) > STILL) break;
    box = next;
  }
  return last;
}

/**
 * Follows a head from one picture of a film to the next, with one look where it was: box, from the picture before, or null to search for it.
 * Resolves with {points, sigma, box: where to look next, sure: the middle one of its doubts, tall: pixels from chin to crown}, or null where no face is.
 */
export async function follow(run, picture, box = null) {
  let rounds = 1;
  if (!box) {
    const [face] = await findFaces(run, picture);
    if (!face) return null;
    box = around((face.box[0] + face.box[2]) / 2, (face.box[1] + face.box[3]) / 2 - size(face.box) * .12, size(face.box) * 1.7);
    rounds = 2;
  }
  const {points, sigma} = await markPoints(run, picture, box, rounds), sure = Float32Array.from(sigma).sort()[sigma.length >> 1];
  if (sure > UNSURE) return null;
  const lo = [1e9, 1e9], hi = [-1e9, -1e9];
  points.forEach((v, i) => { lo[i & 1] = Math.min(lo[i & 1], v); hi[i & 1] = Math.max(hi[i & 1], v); });
  const tall = Math.max(hi[0] - lo[0], hi[1] - lo[1]);
  return {points, sigma, sure, tall, box: around((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, tall * MARGIN)};
}

const SHARPER = 2; // than the model's own doubts, which are large even in the middle of a cheek

/** What is where, around the head: {box, share: bytes, AREAS x AREAS x KINDS}. */
export async function tellAreas(run, picture, head) {
  const d = size(head), box = around((head[0] + head[2]) / 2, (head[1] + head[3]) / 2 + d * .25, d * 2.2), input = Float32Array.from(cut(picture, box, AREAS), v => v / 255);
  const all = (await run('areas', input)).Identity, n = KINDS.length, share = new Uint8Array(all.length);
  for (let i = 0; i < all.length; i += n) {
    let top = -1e9, sum = 0;
    for (let k = 0; k < n; k++) top = Math.max(top, all[i + k] * SHARPER);
    for (let k = 0; k < n; k++) sum += Math.exp(all[i + k] * SHARPER - top);
    for (let k = 0; k < n; k++) share[i + k] = 255 * Math.exp(all[i + k] * SHARPER - top) / sum + .5;
  }
  return {box, share};
}

/** (x, y) => how much of `kinds` is there, 0 .. 1, between the looks of tellAreas(). */
export function areaAt({box, share}, ...kinds) {
  const step = size(box) / AREAS, of = kinds.map(k => KINDS.indexOf(k)), n = KINDS.length;
  const at = (x, y) => { const o = (Math.min(AREAS - 1, Math.max(0, y)) * AREAS + Math.min(AREAS - 1, Math.max(0, x))) * n; let s = 0; for (const k of of) s += share[o + k]; return s; };
  return (x, y) => {
    const u = (x - box[0]) / step - .5, v = (y - box[1]) / step - .5, a = Math.floor(u), b = Math.floor(v), p = u - a, q = v - b;
    return ((at(a, b) * (1 - p) + at(a + 1, b) * p) * (1 - q) + (at(a, b + 1) * (1 - p) + at(a + 1, b + 1) * p) * q) / 255;
  };
}

const LIDS = [[170, 179], [541, 550]], LIPS = [[320, 311], [233, 226]]; // points above and below the gap
/** {shut: both eyes are closed, wide: the mouth stands open}, from the points of a face. */
export function gapsOf(points) {
  const far = (a, b) => Math.hypot(points[a * 2] - points[b * 2], points[a * 2 + 1] - points[b * 2 + 1]), apart = far(179, 550); // from eye to eye
  return {shut: Math.max(...LIDS.map(([a, b]) => far(a, b))) < .045 * apart, wide: Math.min(...LIPS.map(([a, b]) => far(a, b))) > .18 * apart};
}

const TOO_SMALL = 90, UNSURE = 4.2; // pixels from chin to crown; of 448 pixels, for the middle one of the points
const DARK = 28; // of 255

/** Everything that is to be known of a photo, or {trouble: 'none' | 'small' | 'dark'}: no face, too few pixels of it, too little light. */
export async function look(run, picture) {
  let faces = await findFaces(run, picture);
  const {width: w, height: h} = picture, short = Math.min(w, h);
  if (!faces.length && short < Math.max(w, h) * .8) for (const at of [0, .5, 1]) { // small in a long picture
    const x = (w - short) * at, y = (h - short) * at;
    faces = faces.length ? faces : await findFaces(run, picture, [x, y, x + short, y + short]);
  }
  const [face] = faces, start = face ? around((face.box[0] + face.box[2]) / 2, (face.box[1] + face.box[3]) / 2 - size(face.box) * .12, size(face.box) * 1.7) : whole(picture);
  const marked = await markPoints(run, picture, start), middle = Float32Array.from(marked.sigma).sort()[marked.sigma.length >> 1];
  if (middle > UNSURE) return {trouble: 'none'};
  if (size(marked.box) / MARGIN < TOO_SMALL) return {trouble: 'small'};
  const areas = await tellAreas(run, picture, marked.box), skin = areaAt(areas, 'face'), light = [];
  for (let i = 0; i < marked.points.length; i += 2) {
    const x = Math.round(marked.points[i]), y = Math.round(marked.points[i + 1]);
    if (x >= 0 && y >= 0 && x < w && y < h && skin(x, y) > .7) light.push(picture.data[(y * w + x) * 4 + 1]);
  }
  if (light.length < 60) return {trouble: 'none'};
  light.sort((a, b) => a - b);
  if (light[light.length * .8 | 0] < DARK) return {trouble: 'dark'};
  const large = size(face?.box ?? marked.box);
  return {...marked, ...gapsOf(marked.points), areas, sigmaMiddle: middle, width: w, height: h, others: faces.filter(f => f !== face && size(f.box) > large * .5).length};
}

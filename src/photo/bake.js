// Lays photos on the skin of the head that was fitted to them (fit.js), takes the light out of them, and keeps what
// is left as the difference to the face's average colour, as the painted skins are kept. No DOM and no three.js here.
import {project, solve} from './fit.js';

export const PART = .5; // of the skin's sheet, from its upper left corner: the head
const FACING = [.18, .5], BELOW = [.02, .25]; // cosines between which a photo goes from unseen to seen; and for what only a face from the front shows, like lips
const REACH = .011; // metres over which neighbouring points agree on where the photo has them

/** Differences of logarithms, up to 3 (a brow on fair skin is 2.8 darker), and finer the smaller they are, as the signed bytes of a picture. */
const RANGE = 3;
export const toByte = x => 127.5 + 127.5 * Math.sign(x) * Math.min(1, Math.abs(x) / RANGE) ** (2 / 3);
export const fromByte = v => RANGE * Math.sign(v - 127.5) * Math.abs(v / 127.5 - 1) ** 1.5;

export const toLinear = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
export const LINEAR = Float32Array.from({length: 256}, (_, i) => toLinear(i / 255));
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const middleOf = list => { const s = Float64Array.from(list).sort(); return s.length ? s[s.length >> 1] : 0; };

/** The part of the body that shows on the sheet's head part: {corners: drawn vertices of its triangles (n x 3), u, v}. */
function headOf({uv, vmap, index}) {
  const top = PART * 65535, corners = [];
  for (let i = 0; i < index.length; i += 3) {
    let inside = true;
    for (let k = 0; k < 3; k++) inside &&= uv[index[i + k] * 2] < top && uv[index[i + k] * 2 + 1] < top;
    if (inside) corners.push(index[i], index[i + 1], index[i + 2]);
  }
  return {corners, vmap, uv};
}

/** Calls put(x, y, a, b, c) for every pixel whose middle lies in a triangle, with the shares of its corners. */
function fill(x0, y0, x1, y1, x2, y2, w, h, put) {
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (Math.abs(area) < 1e-9) return;
  const left = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - .5)), right = Math.min(w - 1, Math.floor(Math.max(x0, x1, x2) - .5));
  const top = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - .5)), bottom = Math.min(h - 1, Math.floor(Math.max(y0, y1, y2) - .5));
  for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
    const px = x + .5, py = y + .5, b = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / area, c = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / area, a = 1 - b - c;
    if (a >= -1e-6 && b >= -1e-6 && c >= -1e-6) put(x, y, a, b, c);
  }
}

/** Smears values over their neighbours, as far as `share` says there are any: three times a running mean of 2 r + 1. */
export function blur(values, share, w, h, r) {
  let A = Float32Array.from(values, (x, i) => x * share[i]), S = Float32Array.from(share);
  const run = (from, count, step, lines, next) => {
    const to = new Float32Array(from.length);
    for (let l = 0; l < lines; l++) {
      const o = l * next;
      let sum = 0;
      for (let i = 0; i <= r && i < count; i++) sum += from[o + i * step];
      for (let i = 0; i < count; i++) {
        to[o + i * step] = sum / (2 * r + 1);
        if (i + r + 1 < count) sum += from[o + (i + r + 1) * step];
        if (i - r >= 0) sum -= from[o + (i - r) * step];
      }
    }
    return to;
  };
  for (let k = 0; k < 3; k++) for (const [count, step, lines, next] of [[w, 1, h, w], [h, w, w, 1]]) { A = run(A, count, step, lines, next); S = run(S, count, step, lines, next); }
  return A.map((x, i) => (S[i] > 1e-5 ? x / S[i] : 0));
}

/** The light from all sides that a surface looking along (x, y, z) gets, in nine parts. */
const LIGHT = (x, y, z) => [1, x, y, z, x * y, y * z, 3 * z * z - 1, x * z, x * x - y * y];

/**
 * What one photo shows of the head, on a sheet of size x size texels: {rgb (linear), alpha, normal, view (alpha as if all were skin), hair}.
 * geometry: {uv, vmap, index}; V, normals: all vertices as they are in the photo; photo: from fitHead();
 * below: 1 for each texel that is looked at from the front only; picture: {data (RGBA), width, height}; points: [{vertex, x, y, sure}] in its pixels; skin(x, y), hair(x, y): how much there is skin of the face and hair, 0 .. 1.
 */
export function unwrap(geometry, V, normals, photo, {picture, points, skin, hair, below}, size) {
  const {corners, vmap, uv} = headOf(geometry), {data, width: w, height: h} = picture, used = new Set(corners.map(c => vmap[c])), X = new Map();
  const shown = points.map(({vertex, x, y, sure}) => { const [px, py] = project(photo, V, vertex); return {vertex, dx: x - w / 2 - px, dy: y - h / 2 - py, sure}; });
  const eye = [0, 1, 2].map(k => { const {R, at, middle} = photo, far = Math.exp(at[2]), T = [at[0] * far, at[1] * far, far]; return middle[k] - (R[k] * T[0] + R[3 + k] * T[1] + R[6 + k] * T[2]); });
  for (const v of used) {
    const [px, py, far] = project(photo, V, v), p = [V[v * 3], V[v * 3 + 1], V[v * 3 + 2]];
    let sum = .02, dx = 0, dy = 0;
    for (const s of shown) {
      const d = ((p[0] - V[s.vertex * 3]) ** 2 + (p[1] - V[s.vertex * 3 + 1]) ** 2 + (p[2] - V[s.vertex * 3 + 2]) ** 2) / REACH ** 2;
      if (d > 12) continue;
      const k = Math.exp(-d / 2) * s.sure;
      sum += k;
      dx += k * s.dx;
      dy += k * s.dy;
    }
    const to = eye.map((e, k) => e - p[k]), l = Math.hypot(...to), n = [normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]];
    X.set(v, {x: px + w / 2 + dx / sum, y: py + h / 2 + dy / sum, far, n, facing: (to[0] * n[0] + to[1] * n[1] + to[2] * n[2]) / l});
  }
  // How near the nearest part of the head is, for each pixel of a smaller picture.
  const small = Math.min(1, 400 / Math.max(w, h)), dw = Math.ceil(w * small), dh = Math.ceil(h * small), near = new Float32Array(dw * dh).fill(1e9);
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = [X.get(vmap[corners[i]]), X.get(vmap[corners[i + 1]]), X.get(vmap[corners[i + 2]])];
    fill(a.x * small, a.y * small, b.x * small, b.y * small, c.x * small, c.y * small, dw, dh, (x, y, p, q, r) => {
      const far = p * a.far + q * b.far + r * c.far, o = y * dw + x;
      if (far < near[o]) near[o] = far;
    });
  }
  const n = size * size, rgb = [0, 1, 2].map(() => new Float32Array(n)), alpha = new Float32Array(n), view = new Float32Array(n), hairy = new Float32Array(n), normal = [0, 1, 2].map(() => new Float32Array(n)), scale = size / PART / 65535;
  for (let i = 0; i < corners.length; i += 3) {
    const t = [0, 1, 2].map(k => corners[i + k]), [a, b, c] = t.map(d => X.get(vmap[d]));
    if (Math.max(a.facing, b.facing, c.facing) < BELOW[0]) continue;
    const at = t.flatMap(d => [uv[d * 2] * scale, uv[d * 2 + 1] * scale]);
    fill(...at, size, size, (x, y, p, q, r) => {
      const o = y * size + x, px = p * a.x + q * b.x + r * c.x - .5, py = p * a.y + q * b.y + r * c.y - .5;
      if (px < 1 || py < 1 || px > w - 3 || py > h - 3) return;
      const far = p * a.far + q * b.far + r * c.far, nx = Math.min(dw - 1, (px + .5) * small | 0), ny = Math.min(dh - 1, (py + .5) * small | 0);
      const seen = smooth(...(below[o] ? BELOW : FACING), p * a.facing + q * b.facing + r * c.facing) * (1 - smooth(.006, .014, far - near[ny * dw + nx]));
      const x0 = px | 0, y0 = py | 0, fx = px - x0, fy = py - y0, j = (y0 * w + x0) * 4, k = j + w * 4;
      if (!seen) return;
      view[o] = seen;
      alpha[o] = seen * skin(px, py);
      hairy[o] = hair(px, py);
      for (let m = 0; m < 3; m++) {
        rgb[m][o] = (LINEAR[data[j + m]] * (1 - fx) + LINEAR[data[j + 4 + m]] * fx) * (1 - fy) + (LINEAR[data[k + m]] * (1 - fx) + LINEAR[data[k + 4 + m]] * fx) * fy;
        normal[m][o] = p * a.n[m] + q * b.n[m] + r * c.n[m];
      }
    });
  }
  return {rgb, alpha, normal, view, hair: hairy};
}

/**
 * Takes the light out of an unwrapped photo: finds the soft light from all sides that explains best why skin of one
 * colour looks different on different sides. plain: how much each texel is bare skin, 0 .. 1. Changes sheet.rgb
 * into logarithms relative to the skin's colour and returns that colour (linear), as an evenly lit face would have it.
 */
export function unlight({rgb, alpha, normal}, plain) {
  const n = alpha.length, K = 9, use = [];
  for (let i = 0; i < n; i += 3) if (alpha[i] * plain[i] > .5 && rgb[1][i] > .002) use.push(i);
  if (use.length < 500) return null;
  const basis = use.map(i => { const l = Math.hypot(normal[0][i], normal[1][i], normal[2][i]) || 1; return LIGHT(normal[0][i] / l, normal[1][i] / l, normal[2][i] / l); });
  const weights = new Float32Array(use.length).fill(1), found = [];
  for (let round = 0; round < 4; round++) {
    for (let c = 0; c < 3; c++) {
      const A = new Float64Array(K * K), b = new Float64Array(K);
      basis.forEach((B, q) => {
        const y = Math.log(rgb[c][use[q]] + .002), s = weights[q];
        for (let i = 0; i < K; i++) { b[i] += s * B[i] * y; for (let k = 0; k <= i; k++) A[i * K + k] += s * B[i] * B[k]; }
      });
      for (let i = 1; i < K; i++) A[i * K + i] += (i < 4 ? .004 : .02) * use.length;
      found[c] = solve(A, b, K);
    }
    basis.forEach((B, q) => { // what is no plain skin after all, or in a cast shadow, counts less
      const miss = Math.log(rgb[1][use[q]] + .002) - B.reduce((s, x, i) => s + x * found[1][i], 0);
      weights[q] = 1 / (1 + (miss / .12) ** 2);
    });
  }
  // Cameras set their exposure for the side of a face that has light.
  const bare = use.map((i, q) => [.3 * rgb[0][i] + .6 * rgb[1][i] + .1 * rgb[2][i], i, weights[q]]).filter(([, , w]) => w > .5).sort(([a], [b]) => a - b), lit = bare.slice(bare.length * .5 | 0, bare.length * .85 | 0);
  const colour = [0, 1, 2].map(c => middleOf(lit.map(([, i]) => rgb[c][i])));
  for (let i = 0; i < n; i++) {
    if (!alpha[i]) continue;
    const l = Math.hypot(normal[0][i], normal[1][i], normal[2][i]) || 1, B = LIGHT(normal[0][i] / l, normal[1][i] / l, normal[2][i] / l);
    for (let c = 0; c < 3; c++) rgb[c][i] = Math.log(rgb[c][i] + .002) - Math.max(found[c][0] - 1.6, Math.min(found[c][0] + 1.6, B.reduce((s, x, k) => s + x * found[c][k], 0)));
  }
  return colour;
}

const COARSE = 4; // texels to a side that slow changes are looked at in

/** Slow changes of several fields, as far as `share` says there is anything: smeared over `reach` texels, as functions of a texel's place. */
function slowly(fields, share, size, reach) {
  const n = size / COARSE, S = new Float32Array(n * n), F = fields.map(() => new Float32Array(n * n));
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) if (share[i]) {
    const o = (y / COARSE | 0) * n + (x / COARSE | 0);
    S[o] += share[i];
    F.forEach((f, c) => { f[o] += share[i] * fields[c][i]; });
  }
  for (const f of F) for (let o = 0; o < f.length; o++) if (S[o]) f[o] /= S[o];
  return F.map(f => {
    const g = blur(f, S, n, n, Math.max(1, Math.round(reach / COARSE)));
    return (x, y) => {
      const u = Math.min(n - 1.001, Math.max(0, (x + .5) / COARSE - .5)), v = Math.min(n - 1.001, Math.max(0, (y + .5) / COARSE - .5)), a = u | 0, b = v | 0, p = u - a, q = v - b, o = b * n + a;
      return (g[o] * (1 - p) + g[o + 1] * p) * (1 - q) + (g[o + n] * (1 - p) + g[o + n + 1] * p) * q;
    };
  });
}

const SHADE = .12, DEEP = .22; // how much darker than the other side of the face a spot may be, and from where on it is a shadow

/**
 * Puts several sheets together, each where it sees the skin best, and writes them as bytes: RGBA, see toByte().
 * keep: how much each texel differs by itself and not by its light, 0 .. 1: lips, brows, eyes, beard.
 * even, colour: how much of the slow changes of brightness and of colour goes, which are shadows more often than skin.
 * soft: how much stays of the fine ones in brightness, which are creases in the light of the photo as much as marks.
 * What lies in a deep shadow or out of sight is taken from the other side of the face.
 */
export function join(sheets, size, keep, {even = .75, colour = .8, soft = .55} = {}) {
  const n = size * size, sum = new Float32Array(n), out = [0, 1, 2, 3].map(() => new Float32Array(n)), most = new Float32Array(n);
  for (const {rgb, alpha} of sheets) for (let i = 0; i < n; i++) {
    const w = alpha[i] ** 3;
    if (!w) continue;
    sum[i] += w;
    most[i] = Math.max(most[i], alpha[i]);
    for (let c = 0; c < 3; c++) out[c][i] += w * rgb[c][i];
  }
  for (let i = 0; i < n; i++) if (sum[i]) {
    for (let c = 0; c < 3; c++) out[c][i] /= sum[i];
    out[3][i] = .3 * out[0][i] + .6 * out[1][i] + .1 * out[2][i];
  }
  const [bright] = slowly([out[3]], most, size, size * .012), lit = new Float32Array(n), mirrored = i => i - i % size + size - 1 - i % size;
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) if (most[i]) {
    const other = mirrored(i), darker = most[other] > .3 ? bright(size - 1 - x, y) - bright(x, y) - SHADE : 0;
    lit[i] = most[i] * (darker > 0 ? Math.exp(-((darker / DEEP) ** 2)) : 1);
  }
  const both = out.map(f => { const g = new Float32Array(n); for (let i = 0; i < n; i++) { const m = mirrored(i), a = lit[i], b = (1 - a) * lit[m]; g[i] = a + b > .001 ? (a * f[i] + b * f[m]) / (a + b) : f[i]; } return g; });
  const seen = most.map((a, i) => Math.max(a, lit[mirrored(i)]));
  const slow = slowly(both, seen.map((a, i) => a * (1 - .97 * keep[i])), size, size * .016), all = new Float32Array(n).fill(1);
  const [own] = slowly([keep], all, size, 6), [edge] = slowly([seen], all, size, size * .008), bytes = new Uint8ClampedArray(n * 4);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) if (seen[i]) {
    const calm = 1 - own(x, y), light = slow[3](x, y), crease = (1 - soft) * (both[3][i] - light), mild = 1 - .15 * calm;
    for (let c = 0; c < 3; c++) bytes[i * 4 + c] = toByte((both[c][i] - calm * (even * light + colour * (slow[c](x, y) - light) + crease)) * mild);
    bytes[i * 4 + 3] = 255 * Math.min(seen[i], smooth(.5, 1, edge(x, y))); // fades out over some texels, into what is painted
  }
  return bytes;
}

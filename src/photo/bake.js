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
 * Where a photo shows the head: {picture, corners, uv, vmap, X: vertex -> {x, y, far, n, facing}, hidden(x, y, far): 0 .. 1, sharp: pixels
 * of the photo for each texel of a sheet of 1024, the middle one}.
 * geometry: {uv, vmap, index}; V, normals: all vertices as they are in the photo; photo: from fitHead();
 * picture: {data (RGBA), width, height}; points: [{vertex, x, y, sure}] in its pixels.
 */
export function place(geometry, V, normals, photo, picture, points) {
  const {corners, vmap, uv} = headOf(geometry), {width: w, height: h} = picture, used = new Set(corners.map(c => vmap[c])), X = new Map();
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
  const small = Math.min(1, 400 / Math.max(w, h)), dw = Math.ceil(w * small), dh = Math.ceil(h * small), near = new Float32Array(dw * dh).fill(1e9), sizes = [];
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = [X.get(vmap[corners[i]]), X.get(vmap[corners[i + 1]]), X.get(vmap[corners[i + 2]])];
    fill(a.x * small, a.y * small, b.x * small, b.y * small, c.x * small, c.y * small, dw, dh, (x, y, p, q, r) => {
      const far = p * a.far + q * b.far + r * c.far, o = y * dw + x;
      if (far < near[o]) near[o] = far;
    });
    if (i % 21 || Math.min(a.facing, b.facing, c.facing) < .7) continue;
    const [d, e, f] = [0, 1, 2].map(k => [uv[corners[i + k] * 2], uv[corners[i + k] * 2 + 1]]), drawn = Math.abs((e[0] - d[0]) * (f[1] - d[1]) - (f[0] - d[0]) * (e[1] - d[1])) * (1024 / PART / 65535) ** 2;
    if (drawn > .01) sizes.push(Math.sqrt(Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / drawn));
  }
  const hidden = (x, y, far) => smooth(.006, .014, far - near[Math.min(dh - 1, Math.max(0, (y + .5) * small | 0)) * dw + Math.min(dw - 1, Math.max(0, (x + .5) * small | 0))]);
  return {picture, corners, uv, vmap, X, hidden, sharp: middleOf(sizes)};
}

/** Calls put(o, x, y, share of the corners, corners) for all texels of a sheet of size x size whose place in the photo is inside of it. */
function lay({picture: {width: w, height: h}, corners, uv, vmap, X}, size, put) {
  const scale = size / PART / 65535;
  for (let i = 0; i < corners.length; i += 3) {
    const t = [corners[i], corners[i + 1], corners[i + 2]], [a, b, c] = t.map(d => X.get(vmap[d]));
    if (Math.max(a.facing, b.facing, c.facing) < BELOW[0]) continue;
    fill(uv[t[0] * 2] * scale, uv[t[0] * 2 + 1] * scale, uv[t[1] * 2] * scale, uv[t[1] * 2 + 1] * scale, uv[t[2] * 2] * scale, uv[t[2] * 2 + 1] * scale, size, size, (x, y, p, q, r) => {
      const px = p * a.x + q * b.x + r * c.x - .5, py = p * a.y + q * b.y + r * c.y - .5;
      if (px >= 1 && py >= 1 && px <= w - 3 && py <= h - 3) put(y * size + x, px, py, p, q, r, a, b, c);
    });
  }
}

/**
 * What one photo shows of the head, on a sheet of size x size texels: {rgb (linear), alpha, straight: how squarely it is looked at, normal,
 * view (alpha as if all were skin), hair}. placed: from place(); below: 1 for each texel that is looked at from the front only;
 * skin(x, y, texel), hair(x, y): how much there is skin of the head and hair, 0 .. 1.
 */
export function unwrap(placed, {skin, hair, below}, size) {
  const {data, width: w} = placed.picture, n = size * size, [alpha, straight, view, hairy] = Array.from({length: 4}, () => new Float32Array(n)), [rgb, normal] = [0, 1].map(() => [0, 1, 2].map(() => new Float32Array(n)));
  lay(placed, size, (o, px, py, p, q, r, a, b, c) => {
    const facing = p * a.facing + q * b.facing + r * c.facing, seen = smooth(...(below[o] ? BELOW : FACING), facing) * (1 - placed.hidden(px, py, p * a.far + q * b.far + r * c.far));
    if (!seen) return;
    const x0 = px | 0, y0 = py | 0, fx = px - x0, fy = py - y0, j = (y0 * w + x0) * 4, k = j + w * 4;
    view[o] = seen;
    alpha[o] = seen * skin(px, py, o);
    straight[o] = facing;
    hairy[o] = hair(px, py);
    for (let m = 0; m < 3; m++) {
      rgb[m][o] = (LINEAR[data[j + m]] * (1 - fx) + LINEAR[data[j + 4 + m]] * fx) * (1 - fy) + (LINEAR[data[k + m]] * (1 - fx) + LINEAR[data[k + 4 + m]] * fx) * fy;
      normal[m][o] = p * a.n[m] + q * b.n[m] + r * c.n[m];
    }
  });
  return {rgb, alpha, straight, normal, view, hair: hairy};
}

/** Adds to `out` (2 size x 2 size) what a photo shows between two sizes of a sheet: brightness (as logarithms) that is too fine for size x size. mine(texel of the smaller one): whether it is this photo's turn there. */
export function finer(placed, size, mine, out) {
  const {data, width: w} = placed.picture, wide = size * 2, Y = new Float32Array(wide * wide), half = new Float32Array(size * size);
  lay(placed, wide, (o, px, py) => {
    const x0 = px | 0, y0 = py | 0, fx = px - x0, fy = py - y0, j = (y0 * w + x0) * 4, k = j + w * 4, at = i => .3 * LINEAR[data[i]] + .6 * LINEAR[data[i + 1]] + .1 * LINEAR[data[i + 2]];
    Y[o] = Math.log((at(j) * (1 - fx) + at(j + 4) * fx) * (1 - fy) + (at(k) * (1 - fx) + at(k + 4) * fx) * fy + .002);
  });
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const o = y * 2 * wide + x * 2, [a, b, c, d] = [Y[o], Y[o + 1], Y[o + wide], Y[o + wide + 1]];
    half[i] = a && b && c && d ? (a + b + c + d) / 4 : 0; // 0: not wholly in sight
  }
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
    const i = y * size + x;
    if (!mine(i)) continue;
    let whole = 1;
    for (let b = -size; b <= size; b += size) for (let a = -1; a <= 1; a++) if (!half[i + a + b]) whole = 0;
    if (whole) for (let k = 0; k < 4; k++) {
      const dx = k & 1 ? 1 : -1, dy = k > 1 ? size : -size, o = (y * 2 + (k >> 1)) * wide + x * 2 + (k & 1);
      out[o] = Y[o] - (9 * half[i] + 3 * half[i + dx] + 3 * half[i + dy] + half[i + dx + dy]) / 16;
    }
  }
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
const FINE = 7; // texels: what is smaller than that comes from one photo alone, or it would blur

/**
 * Puts several sheets together: slow changes from all of them, fine ones from the one that looks at a place most squarely.
 * Returns {rgb and brightness (4 fields), most: how well each texel is seen, best: number of the sheet that shows it best, or 255}.
 */
export function merge(sheets, size) {
  const n = size * size, out = [0, 1, 2, 3].map(() => new Float32Array(n)), most = new Float32Array(n), first = new Float32Array(n), best = new Uint8Array(n).fill(255), sum = new Float32Array(n), fine = new Float32Array(n);
  sheets.forEach(({alpha, straight}, s) => { for (let i = 0; i < n; i++) if (alpha[i]) {
    const w = alpha[i] * straight[i];
    most[i] = Math.max(most[i], alpha[i]);
    if (w > first[i]) { first[i] = w; best[i] = s; }
  } });
  const lows = sheets.length > 1 ? [0, 1, 2].map(() => new Float32Array(n)) : null;
  for (const {rgb, alpha, straight} of sheets) {
    const slow = lows && slowly(rgb, alpha, size, FINE);
    for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
      if (!alpha[i]) continue;
      const w = alpha[i] * straight[i], wide = w ** 3, sharp = (w / first[i]) ** 24;
      sum[i] += wide;
      fine[i] += sharp;
      for (let c = 0; c < 3; c++) {
        const low = lows ? slow[c](x, y) : 0;
        if (lows) lows[c][i] += wide * low;
        out[c][i] += sharp * (rgb[c][i] - low);
      }
    }
  }
  for (let i = 0; i < n; i++) if (sum[i]) {
    for (let c = 0; c < 3; c++) out[c][i] = out[c][i] / fine[i] + (lows ? lows[c][i] / sum[i] : 0);
    out[3][i] = .3 * out[0][i] + .6 * out[1][i] + .1 * out[2][i];
  }
  return {fields: out, most, best};
}

const SIZES = [1.3, 2.1, 3.4, 5.4]; // texels of 1024: how wide moles, freckles and spots are, as the spread of a bell

/**
 * Finds the small dark or red spots of a skin: places that are darker than what is around them on all sides, which a crease or a hair is not.
 * Returns [{x, y (texels), r, much: how much darker (as logarithms)}], the clearest first. where(texel): 0 .. 1, how likely there are any.
 */
export function findMarks(green, most, size, where, {least = .045, count = 400} = {}) {
  const n = size * size, seen = most.map(a => (a > .3 ? 1 : 0)), found = [];
  for (const s of SIZES) {
    const r = Math.max(1, Math.round(s * .72)), g = blur(green, seen, size, size, r), e = Math.max(1, Math.round(s)), much = new Float32Array(n), all = [];
    const k = s * s / e / e, edge = Math.ceil(3 * e);
    for (let y = edge; y < size - edge; y++) for (let x = edge; x < size - edge; x++) {
      const i = y * size + x;
      if (!seen[i] || !seen[i - edge] || !seen[i + edge] || !seen[i - edge * size] || !seen[i + edge * size]) continue;
      const xx = g[i - e] + g[i + e] - 2 * g[i], yy = g[i - e * size] + g[i + e * size] - 2 * g[i];
      if (xx <= 0 || yy <= 0) continue;
      const xy = (g[i - e - e * size] + g[i + e + e * size] - g[i - e + e * size] - g[i + e - e * size]) / 4, half = (xx + yy) / 2, d = Math.hypot((xx - yy) / 2, xy);
      much[i] = Math.max(0, half - 1.6 * d) * k; // round ones only
      if (i % 7 === 0 && where(i) > .5) all.push(much[i]);
    }
    const usual = Math.max(least, 4.5 * all.sort((a, b) => a - b)[all.length * .8 | 0] || 0);
    for (let y = edge; y < size - edge; y++) for (let x = edge; x < size - edge; x++) {
      const i = y * size + x, m = much[i] * where(i);
      if (m < usual) continue;
      let top = true;
      for (let b = -e; b <= e && top; b++) for (let a = -e; a <= e; a++) if (much[i + b * size + a] > much[i]) { top = false; break; }
      if (top) found.push({x: x + .5, y: y + .5, r: 1.6 * s, much: m});
    }
  }
  const apart = [];
  for (const f of found.sort((a, b) => b.much - a.much)) if (apart.length < count && !apart.some(a => Math.hypot(a.x - f.x, a.y - f.y) < a.r + f.r * .5)) apart.push(f);
  return apart;
}

/** 0 .. 1: how much each texel belongs to one of the marks. */
export function markedBy(marks, size) {
  const out = new Float32Array(size * size);
  for (const {x, y, r} of marks) {
    const wide = Math.ceil(r * 2.2);
    for (let b = Math.max(0, Math.floor(y - wide)); b < Math.min(size, y + wide); b++) for (let a = Math.max(0, Math.floor(x - wide)); a < Math.min(size, x + wide); a++) {
      const i = b * size + a;
      out[i] = Math.max(out[i], 1 - smooth(1.2, 2.1, Math.hypot(a + .5 - x, b + .5 - y) / r));
    }
  }
  return out;
}

/**
 * Cleans what merge() put together and writes it as bytes: RGBA, see toByte(); twice as large if there is `extra` (from finer()).
 * keep: how much each texel differs by itself and not by its light, 0 .. 1: lips, brows, eyes, beard; marked: the same for small marks, which end sharply.
 * even, colour: how much of the slow changes of brightness and of colour goes, which are shadows more often than skin.
 * soft: how much stays of the fine ones in brightness, which are creases in the light of the photo as much as marks.
 * What lies in a deep shadow or out of sight is taken from the other side of the face.
 */
export function finish({fields: out, most}, size, keep, {even = .75, colour = .8, soft = .55, marked = null, extra = null} = {}) {
  const n = size * size;
  const [bright] = slowly([out[3]], most, size, size * .012), lit = new Float32Array(n), mirrored = i => i - i % size + size - 1 - i % size;
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) if (most[i]) {
    const other = mirrored(i), darker = most[other] > .3 ? bright(size - 1 - x, y) - bright(x, y) - SHADE : 0;
    lit[i] = most[i] * (darker > 0 ? Math.exp(-((darker / DEEP) ** 2)) : 1);
  }
  const both = out.map(f => { const g = new Float32Array(n); for (let i = 0; i < n; i++) { const m = mirrored(i), a = lit[i], b = (1 - a) * lit[m]; g[i] = a + b > .001 ? (a * f[i] + b * f[m]) / (a + b) : f[i]; } return g; });
  const seen = most.map((a, i) => Math.max(a, lit[mirrored(i)]));
  const slow = slowly(both, seen.map((a, i) => a * (1 - .97 * keep[i])), size, size * .016), all = new Float32Array(n).fill(1);
  const [own] = slowly([keep], all, size, 6), [edge] = slowly([seen], all, size, size * .008), clear = new Float32Array(n), much = new Float32Array(n);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) if (seen[i]) {
    const calm = 1 - own(x, y), light = slow[3](x, y), crease = (1 - soft) * (both[3][i] - light) * (1 - (marked?.[i] ?? 0));
    much[i] = 1 - (1 - soft) * calm * (1 - (marked?.[i] ?? 0));
    for (let c = 0; c < 3; c++) both[c][i] -= calm * (even * light + colour * (slow[c](x, y) - light) + crease);
    clear[i] = Math.min(seen[i], smooth(.5, 1, edge(x, y))); // fades out over some texels, into what is painted
  }
  if (!extra) {
    const bytes = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) if (clear[i]) { for (let c = 0; c < 3; c++) bytes[i * 4 + c] = toByte(both[c][i]); bytes[i * 4 + 3] = 255 * clear[i]; }
    return bytes;
  }
  const wide = size * 2, bytes = new Uint8ClampedArray(wide * wide * 4), table = Float32Array.from({length: 6145}, (_, i) => toByte((i - 3072) / 1024));
  for (let y = 0, o = 0; y < wide; y++) for (let x = 0; x < wide; x++, o++) {
    const i = (y >> 1) * size + (x >> 1);
    if (!clear[i]) continue;
    // Between the middles of four texels, of which the unseen ones do not count.
    const j = Math.min(n - 1, Math.max(0, i + (x & 1 ? 1 : -1))), k = Math.min(n - 1, Math.max(0, i + (y & 1 ? size : -size))), l = Math.min(n - 1, Math.max(0, k + j - i));
    const p = 9 * clear[i], q = 3 * clear[j], r = 3 * clear[k], s = clear[l], sum = p + q + r + s, more = extra[o] * much[i];
    for (let c = 0; c < 3; c++) bytes[o * 4 + c] = table[Math.min(6144, Math.max(0, Math.round((((p * both[c][i] + q * both[c][j] + r * both[c][k] + s * both[c][l]) / sum) + more) * 1024) + 3072))];
    bytes[o * 4 + 3] = 255 * sum / 16;
  }
  return bytes;
}

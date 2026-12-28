// Pictures of water by calculation: slopes of waves out of a spectrum, the net of light they throw on the ground, foam. All of them join at
// their edges. Knows nothing of three.js: it runs in a worker (wave-worker.js) and in the tests.

const TAU = 2 * Math.PI;
const random = a => () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const byte = v => Math.min(255, Math.max(0, Math.round(v * 255)));
export const REACH = 4; // slopes and heights are kept up to so many times their usual size (root of the mean square, per axis)
export const BRIGHT = 5; // the net of light is kept up to so many times its mean

/** Fourier transform of a square picture in place, both ways round; n a power of two. */
export function fourier(re, im, n) {
  const cos = new Float32Array(n / 2), sin = new Float32Array(n / 2), a = new Float32Array(n), b = new Float32Array(n), back = new Uint16Array(n), bits = Math.log2(n);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(TAU * i / n); sin[i] = Math.sin(TAU * i / n); }
  for (let i = 0; i < n; i++) { let r = 0; for (let k = 0; k < bits; k++) r |= (i >> k & 1) << bits - 1 - k; back[i] = r; }
  const line = (from, step) => {
    for (let i = 0; i < n; i++) { const o = from + back[i] * step; a[i] = re[o]; b[i] = im[o]; }
    for (let half = 1; half < n; half *= 2) { const turn = n / (2 * half); for (let i = 0; i < n; i += 2 * half) for (let k = 0; k < half; k++) { const p = i + k, q = p + half, c = cos[k * turn], s = sin[k * turn], x = a[q] * c - b[q] * s, y = a[q] * s + b[q] * c; a[q] = a[p] - x; b[q] = b[p] - y; a[p] += x; b[p] += y; } }
    for (let i = 0; i < n; i++) { const o = from + i * step; re[o] = a[i]; im[o] = b[i]; }
  };
  for (let i = 0; i < n; i++) line(i * n, 1);
  for (let i = 0; i < n; i++) line(i, n);
}

/**
 * A square of water. Waves between `from` and `to` to a side, each octave as steep as the next (so it is in nature between the longest and the finest waves).
 * spread: 0 all run along +x .. 1 in every direction; sharp: how far crests are pushed together. Returns height and slopes for one side = 1, slopes with a mean square of 1 per axis.
 */
export function seaway(n, {from = 3, to = 40, spread = .3, sharp = .6, seed = 5} = {}) {
  const rng = random(seed), normal = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(TAU * rng()), size = n * n, zero = () => new Float32Array(size);
  const hr = zero(), hi = zero(), xr = zero(), xi = zero(), zr = zero(), zi = zero();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const kx = i < n / 2 ? i : i - n, kz = j < n / 2 ? j : j - n, k = Math.hypot(kx, kz), a = normal(), b = normal(); if (!k || k > to * 1.6) continue;
    const band = Math.exp(-((from / k) ** 4) - (k / to) ** 4), away = Math.acos(kx / k) / Math.PI, side = spread >= 1 ? 1 : Math.exp(-((away / Math.max(.02, spread)) ** 2)), much = Math.sqrt(band * side) / (k * k), o = j * n + i;
    hr[o] = a * much; hi[o] = b * much;
    xr[o] = -b * much * kx / k; xi[o] = a * much * kx / k; zr[o] = -b * much * kz / k; zi[o] = a * much * kz / k; // a quarter of a wave ahead: towards the crest
  }
  fourier(hr, hi, n); fourier(xr, xi, n); fourier(zr, zi, n);
  // How far a point may move before crests fold over: a share of what the steepest place allows.
  let most = 1e-9; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * n + i, d = (xr[o] - xr[j * n + (i + 1) % n]) + (zr[o] - zr[(j + 1) % n * n + i]); if (d > most) most = d; }
  const push = sharp / most, read = (f, x, y) => { x = (x % n + n) % n; y = (y % n + n) % n; const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, i1 = (i + 1) % n, a = j % n * n, b = (j + 1) % n * n, i0 = i % n; return (f[a + i0] * (1 - u) + f[a + i1] * u) * (1 - v) + (f[b + i0] * (1 - u) + f[b + i1] * u) * v; };
  const height = zero(), sx = zero(), sz = zero();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let x = i, y = j; for (let k = 0; k < 4; k++) { const dx = read(xr, x, y) * push, dz = read(zr, x, y) * push; x = i - dx; y = j - dz; } height[j * n + i] = read(hr, x, y); }
  let sum = 0, sum2 = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const at = (a, b) => height[(j + b + n) % n * n + (i + a + n) % n], o = j * n + i;
    sx[o] = (8 * (at(1, 0) - at(-1, 0)) - (at(2, 0) - at(-2, 0))) / 12 * n; sz[o] = (8 * (at(0, 1) - at(0, -1)) - (at(0, 2) - at(0, -2))) / 12 * n; sum += sx[o] ** 2 + sz[o] ** 2; sum2 += height[o] ** 2;
  }
  const k = 1 / Math.sqrt(sum / size / 2); for (let o = 0; o < size; o++) { sx[o] *= k; sz[o] *= k; height[o] *= k; }
  return {height, sx, sz, tall: Math.sqrt(sum2 / size) * k};
}

/** Where the light goes that falls through such water on a ground: every point sends its share to where its slope bends it. deep: how far a slope of 1 moves it, in sides of the square. Mean 1. */
export function netOfLight(n, waves, deep, fine = 3) {
  const m = Math.sqrt(waves.sx.length), out = new Float32Array(n * n), share = 1 / (fine * fine), read = (f, x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = j % m * m, b = (j + 1) % m * m, i0 = i % m, i1 = (i + 1) % m; return (f[a + i0] * (1 - u) + f[a + i1] * u) * (1 - v) + (f[b + i0] * (1 - u) + f[b + i1] * u) * v; };
  for (let j = 0; j < n * fine; j++) for (let i = 0; i < n * fine; i++) {
    const u = (i + .5) / (n * fine), v = (j + .5) / (n * fine), x = (u + read(waves.sx, u * m, v * m) * deep) * n + 4 * n, y = (v + read(waves.sz, u * m, v * m) * deep) * n + 4 * n;
    const a = Math.floor(x), b = Math.floor(y), p = x - a, q = y - b, r = b % n * n, s = (b + 1) % n * n, a0 = a % n, a1 = (a + 1) % n;
    out[r + a0] += (1 - p) * (1 - q) * share; out[r + a1] += p * (1 - q) * share; out[s + a0] += (1 - p) * q * share; out[s + a1] += p * q * share;
  }
  return out;
}

/** Distances to the nearest and the second nearest of count x count scattered points, in units of their usual gap. */
function cells(n, count, seed) {
  const rng = random(seed), px = Float32Array.from({length: count * count}, rng), py = Float32Array.from({length: count * count}, rng), first = new Float32Array(n * n), second = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i / n * count, y = j / n * count, cx = Math.floor(x), cy = Math.floor(y); let a = 9, b = 9;
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const o = (cy + q + count) % count * count + (cx + p + count) % count, d = Math.hypot(cx + p + px[o] - x, cy + q + py[o] - y); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    first[j * n + i] = a; second[j * n + i] = b;
  }
  return {first, second};
}

/** Soft patches 0..1. */
function patches(n, coarse, octaves, seed) {
  const out = new Float32Array(n * n); let most = 0;
  for (let k = 0; k < octaves; k++) {
    const g = coarse << k, rng = random(seed + k), grid = Float32Array.from({length: g * g}, rng), w = .55 ** k, ease = t => t * t * (3 - 2 * t); most += w;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i / n * g, y = j / n * g, a = Math.floor(x), b = Math.floor(y), u = ease(x - a), v = ease(y - b), a1 = (a + 1) % g, b1 = (b + 1) % g; out[j * n + i] += w * ((grid[b * g + a] * (1 - u) + grid[b * g + a1] * u) * (1 - v) + (grid[b1 * g + a] * (1 - u) + grid[b1 * g + a1] * u) * v); }
  }
  for (let o = 0; o < out.length; o++) out[o] /= most;
  return out;
}

/** Spreads values evenly over 0..1 while their order stays: foam that covers a share s of the water is what lies above 1 - s. */
export function evenly(f) { const order = Array.from(f.keys()).sort((a, b) => f[a] - f[b]), out = new Float32Array(f.length); order.forEach((o, i) => { out[o] = i / (f.length - 1); }); return out; }

/** Foam: `cover` says in which order places turn white (threads between bubbles first, then all), `bubbles` how light each bubble is. */
export function foam(n, seed = 11) {
  const big = cells(n, 8, seed), small = cells(n, 23, seed + 1), fine = cells(n, 60, seed + 2), wide = patches(n, 4, 5, seed + 3), pull = [patches(n, 6, 3, seed + 4), patches(n, 6, 3, seed + 5)], cover = new Float32Array(n * n), bubbles = new Float32Array(n * n), wall = (c, o, thin) => Math.exp(-(((c.second[o] - c.first[o]) / thin) ** 2));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = j * n + i, x = Math.round(i + (pull[0][o] - .5) * n * .22 + n) % n, y = Math.round(j + (pull[1][o] - .5) * n * .22 + n) % n, q = y * n + x; // the water has drawn the threads out of shape
    const threads = Math.max(wall(big, q, .1 + .25 * wide[o]) * .9, .75 * wall(small, q, .12 + .3 * wide[q])), froth = wall(fine, o, .3);
    cover[o] = wide[o] * 2.1 + threads * .5 + froth * .16; bubbles[o] = .5 + .5 * Math.min(1, .55 * wall(small, o, .3) + .6 * froth);
  }
  return {cover: evenly(cover), bubbles};
}

/**
 * The two pictures, n x n x 4 bytes. waves: slopes x and z (half is flat, the ends are REACH), the square of the slope / REACH² x 2, height / its usual size / REACH.
 * light: the net of light / BRIGHT, foam's cover, its bubbles, soft patches.
 */
export function makeWaves(n = 256) {
  const w = seaway(n, {from: 4, to: 42, spread: .24, sharp: .75, seed: 5}), waves = new Uint8Array(n * n * 4), light = new Uint8Array(n * n * 4);
  for (let o = 0; o < n * n; o++) { const x = w.sx[o] / REACH, z = w.sz[o] / REACH; waves[o * 4] = byte(x / 2 + .5); waves[o * 4 + 1] = byte(z / 2 + .5); waves[o * 4 + 2] = byte((x * x + z * z) * 2); waves[o * 4 + 3] = byte(w.height[o] / w.tall / REACH / 2 + .5); }
  const net = netOfLight(n, seaway(n, {from: 4, to: 11, spread: 1, sharp: .2, seed: 23}), .021), white = foam(n), soft = patches(n, 5, 4, 77);
  for (let o = 0; o < n * n; o++) { light[o * 4] = byte(net[o] / BRIGHT); light[o * 4 + 1] = byte(white.cover[o]); light[o * 4 + 2] = byte(white.bubbles[o]); light[o * 4 + 3] = byte(soft[o]); }
  return {n, waves, light};
}

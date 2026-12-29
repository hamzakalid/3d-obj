// Cloth that hangs: a tube that is drawn taut around the body, falls straight from the widest place above and may widen
// or fold; and cloth that already lies on the body, moved out to such a tube. No three.js here.
import {clamp, smoothstep} from './body.js';

const TURN = 2 * Math.PI;
const at = (value, y) => (typeof value === 'function' ? value(y) : value);

/** A quantity given at some heights: ramp([height, value], ...) gives a function of height. */
export function ramp(...points) {
  const p = [...points].sort((a, b) => a[0] - b[0]);
  return y => {
    if (y <= p[0][0]) return p[0][1];
    for (let k = 1; k < p.length; k++) if (y <= p[k][0]) return p[k - 1][1] + (p[k][1] - p[k - 1][1]) * (y - p[k - 1][0]) / (p[k][0] - p[k - 1][0] || 1);
    return p.at(-1)[1];
  };
}

/** Heights from high to low, closer together above the hips, and exactly at the stops. */
export function heights(high, low, stops = [], fine = .02, coarse = .045) {
  const y = [high];
  while (y.at(-1) > low + 1e-6) y.push(Math.max(low, y.at(-1) - (coarse + (fine - coarse) * clamp((y.at(-1) - .7) / .25, 0, 1))));
  if (y.length > 2 && y.at(-2) - y.at(-1) < fine * .5) y.splice(-2, 1);
  const kept = y.filter(h => stops.every(s => Math.abs(h - s) > .006));
  return [...kept, ...stops].filter(h => h <= high + 1e-9 && h >= low - 1e-9).sort((a, b) => b - a);
}

const seeded = seed => { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0) / 4294967296); };

/** Uneven waves around a skirt, from -1 to 1, as a function of the angle. */
export function folds(count, seed) {
  const r = seeded(seed + 1), [a, b, c] = [r() * 6, r() * 6, r() * 6];
  return turn => {
    const warp = turn + .12 * Math.sin(turn * 2 + a) + .07 * Math.sin(turn * 3 + b);
    return (.62 * Math.cos(warp * count) + .38 * Math.cos(warp * (count + 3) + 1.3)) * (1 + .25 * Math.sin(turn * 2 + c));
  };
}

/** Sharp knife pleats. */
export function pleats(count) {
  return turn => { const x = ((turn * count / TURN) % 1 + 1) % 1; return (x < .75 ? x / .75 : (1 - x) / .25) * 2 - 1; };
}

/**
 * Radii of hanging cloth from those of a taut one (rows x columns in one row, the highest row first), in place. It comes
 * back in by at most `taper` metres for each metre of height and widens by at least `flare`; all three may differ by height.
 */
export function fall(R, y, columns, ease, taper, flare) {
  for (let k = 0; k < y.length; k++) {
    const e = at(ease, y[k]), t = at(taper, y[k]), f = at(flare, y[k]), d = k ? y[k - 1] - y[k] : 0;
    for (let j = 0; j < columns; j++) {
      let r = R[k * columns + j] + e;
      if (k) {
        const above = R[(k - 1) * columns + j];
        r = Math.max(r, above - t * d);
        if (f) r = Math.max(r, above + f * d);
      }
      R[k * columns + j] = r;
    }
  }
  return R;
}

const GRID = 180;
const sample = (row, turn) => { const x = ((turn % TURN + TURN) % TURN) / TURN * GRID, i = Math.floor(x) % GRID, u = x - Math.floor(x); return row[i] * (1 - u) + row[(i + 1) % GRID] * u; };

/**
 * A tube of cloth with rows at the heights y (falling). start: the points it hangs from, [x, y, z] each, in front first
 * and on to the left, or null for a free upper edge at y[0]. wave: [function of the angle, depth by height]; bands:
 * [[from, to, thickness]], belts and waistbands that stand out. Gives the cloth with, for each point, `turn` (its angle), `row`,
 * `column`, `around` (metres of cloth from the front to it, of `girth` all the way round) and `down` (metres of cloth from the upper edge).
 */
export function hang(body, y, start, {mask = null, centre = [0, .025], ease = .008, taper = .2, flare = 0, wave = null, columns = 132, join = .05, hem = .008, bands = []} = {}) {
  mask ??= body.ext.map((e, v) => e && !body.arms[v]);
  const n = start ? start.length : columns, turn0 = new Float64Array(n);
  if (start) {
    start.forEach((p, k) => { turn0[k] = Math.atan2(p[0] - centre[0], p[2] - centre[1]); });
    for (let k = 1; k < n; k++) turn0[k] += TURN * Math.round((turn0[k - 1] - turn0[k]) / TURN); // unwrapped
  } else for (let k = 0; k < n; k++) turn0[k] = TURN * k / n;
  let shift = 0;
  for (let k = 0; k < n; k++) shift += turn0[k] - (turn0[0] + TURN * k / n);
  const even = turn0.map((_, k) => turn0[0] + TURN * k / n + shift / n);
  const grid = Float64Array.from({length: GRID}, (_, k) => TURN * k / GRID), R = body.outline(y, grid, mask, () => centre);
  if (start) { // the first row is where the cloth above ends
    const there = start.map(p => Math.hypot(p[0] - centre[0], p[2] - centre[1])), order = [...turn0.keys()].sort((a, b) => ((turn0[a] % TURN + TURN) % TURN) - ((turn0[b] % TURN + TURN) % TURN));
    const angle = k => (turn0[order[(k + n) % n]] % TURN + TURN) % TURN + (k >= n ? TURN : k < 0 ? -TURN : 0);
    let k = 0;
    for (let g = 0; g < GRID; g++) {
      while (k < n && angle(k) <= grid[g]) k++;
      const a = angle(k - 1), b = angle(k), u = (grid[g] - a) / (b - a || 1);
      R[g] = there[order[(k - 1 + n) % n]] * (1 - u) + there[order[k % n]] * u - at(ease, y[0]);
    }
  }
  fall(R, y, GRID, ease, taper, flare);
  for (let round = 0; round < 3; round++) { // smooth from height to height and around
    for (let k = y.length - 2; k > 0; k--) for (let g = 0; g < GRID; g++) R[k * GRID + g] = Math.max(R[k * GRID + g], (R[(k - 1) * GRID + g] + 2 * R[k * GRID + g] + R[(k + 1) * GRID + g]) / 4);
    for (let k = 0; k < y.length; k++) {
      const row = R.slice(k * GRID, k * GRID + GRID);
      for (let g = 0; g < GRID; g++) R[k * GRID + g] = (row[(g + GRID - 1) % GRID] + 2 * row[g] + row[(g + 1) % GRID]) / 4;
    }
  }
  const rows = y.length + (hem ? 2 : 0), P = new Float32Array(rows * n * 3), values = Object.fromEntries(['turn', 'row', 'column', 'around', 'down', 'girth'].map(k => [k, new Float32Array(rows * n)]));
  y.forEach((h, k) => {
    const s = start ? smoothstep(0, .14, y[0] - h) : 1, row = R.subarray(k * GRID, k * GRID + GRID);
    const thick = bands.reduce((sum, [from, to, t]) => sum + (from - 1e-6 < h && h < to + 1e-6 ? t : 0), 0);
    for (let j = 0; j < n; j++) {
      const turn = turn0[j] + (even[j] - turn0[j]) * s, o = (k * n + j) * 3;
      const r = sample(row, turn) + (wave ? at(wave[1], h) * (wave[0](turn) + 1) * .5 : 0) + thick;
      P[o] = centre[0] + r * Math.sin(turn);
      P[o + 1] = h;
      P[o + 2] = centre[1] + r * Math.cos(turn);
      values.turn[k * n + j] = turn;
    }
  });
  if (start) { // drawn to the points it hangs from, less so further down
    const first = Float32Array.from({length: n * 3}, (_, i) => start[Math.floor(i / 3)][i % 3] - P[i]);
    y.forEach((h, k) => { const close = 1 - smoothstep(0, join, y[0] - h); if (close) for (let i = 0; i < n * 3; i++) P[k * n * 3 + i] += first[i] * close; });
  }
  if (hem) { // turned in; the edge itself is double
    const last = (y.length - 1) * n;
    for (let j = 0; j < n; j++) {
      const p = (last + j) * 3, dx = P[p] - centre[0], dz = P[p + 2] - centre[1], l = Math.hypot(dx, dz) || 1;
      [[.0004, 0], [.0015, hem]].forEach(([inward, up], extra) => {
        const o = (last + (extra + 1) * n + j) * 3;
        P[o] = P[p] - dx / l * inward;
        P[o + 1] = P[p + 1] + up;
        P[o + 2] = P[p + 2] - dz / l * inward;
        values.turn[last + (extra + 1) * n + j] = values.turn[last + j];
      });
    }
  }
  // how much cloth lies between the points: around and down
  const gap = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
  for (let k = 0; k < rows; k++) {
    const real = Math.min(k, y.length - 1), extra = k - real; // the rows of a hem that is turned in lie just past the edge, then back up
    let sum = 0, step = 0;
    if (k && !extra) for (let j = 0; j < n; j++) step += gap(k * n + j, (k - 1) * n + j) / n;
    for (let j = 0; j < n; j++) {
      const i = k * n + j;
      values.row[i] = k;
      values.column[i] = j;
      values.around[i] = extra ? values.around[real * n + j] : sum;
      values.down[i] = extra ? values.down[real * n + j] + (extra === 1 ? .0004 : -hem) : k ? values.down[i - n] + step : 0;
      sum += gap(real * n + j, real * n + (j + 1) % n);
    }
    values.girth.fill(sum, k * n, k * n + n);
  }
  const F = new Uint32Array((rows - 1) * n * 6);
  for (let k = 0, f = 0; k < rows - 1; k++) for (let j = 0; j < n; j++) {
    const a = k * n + j, b = k * n + (j + 1) % n, c = a + n, d = b + n;
    F.set([a, c, b, b, c, d], f);
    f += 6;
  }
  const turned = new Float32Array(rows * n);
  if (hem) turned.fill(1, y.length * n);
  return {P, F, values: {...values, turned}, rows: y.length, columns: n};
}

/**
 * Moves points out to a taut loop around the body plus `ease`, by `share` (0 to 1, for each point). centre: function
 * of height giving [x, z]. What fall() knows of taper and flare holds from the top down.
 */
export function loosen(body, P, share, mask, centre, ease, taper, flare = 0, step = .02) {
  let high = -Infinity, low = Infinity;
  for (let v = 0; v < share.length; v++) if (share[v] > 0) { high = Math.max(high, P[v * 3 + 1]); low = Math.min(low, P[v * 3 + 1]); }
  if (high < low) return P;
  const y = [];
  for (let h = high + step; h > low - step; h -= step) y.push(h);
  y.push(y.at(-1) - step);
  const GRID2 = 120, grid = Float64Array.from({length: GRID2}, (_, k) => TURN * k / GRID2), R = fall(body.outline(y, grid, mask, centre), y, GRID2, ease, taper, flare), out = new Float32Array(P);
  for (let v = 0; v < share.length; v++) {
    if (!(share[v] > 0)) continue;
    const h = P[v * 3 + 1], [cx, cz] = centre(h), dx = P[v * 3] - cx, dz = P[v * 3 + 2] - cz, r = Math.hypot(dx, dz);
    const a = ((Math.atan2(dx, dz) % TURN + TURN) % TURN) / TURN * GRID2, b = (y[0] - h) / step, i = Math.floor(a) % GRID2, j = clamp(Math.floor(b), 0, y.length - 2), u = a - Math.floor(a), w = clamp(b - j, 0, 1);
    const goal = (R[j * GRID2 + i] * (1 - u) + R[j * GRID2 + (i + 1) % GRID2] * u) * (1 - w) + (R[(j + 1) * GRID2 + i] * (1 - u) + R[(j + 1) * GRID2 + (i + 1) % GRID2] * u) * w;
    const k = 1 + share[v] * Math.max(goal / Math.max(r, 1e-6) - 1, 0);
    out[v * 3] = cx + dx * k;
    out[v * 3 + 2] = cz + dz * k;
  }
  return out;
}

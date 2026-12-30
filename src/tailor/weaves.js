// What cloth is made of: for each fabric how it shines, how its threads lie (a small relief that repeats) and how it moves.
// No three.js here.

export const TILE = .05, DOTS = 256; // metres of cloth that the relief shows before it repeats, and its dots a side

/**
 * look: the name the engine knows its shine by (engine/cloth.js); weave: the relief; flow (0 to 1): how freely it swings
 * and folds; grain: how uneven its colour is.
 */
export const FABRICS = {
  jersey: {name: 'Jersey', look: 'cotton', weave: 'jersey', flow: .55, grain: .02},
  cotton: {name: 'Cotton', look: 'cotton', weave: 'plain', flow: .45, grain: .025},
  linen: {name: 'Linen', look: 'canvas', weave: 'slub', flow: .4, grain: .06},
  denim: {name: 'Denim', look: 'denim', weave: 'twill', flow: .2, grain: .07},
  silk: {name: 'Silk', look: 'silk', weave: 'satin', flow: .95, grain: .01},
  wool: {name: 'Wool', look: 'wool', weave: 'felt', flow: .35, grain: .04},
  knit: {name: 'Knit', look: 'knit', weave: 'knit', flow: .4, grain: .03},
  leather: {name: 'Leather', look: 'leather', weave: 'grain', flow: .08, grain: .05}
};

const hash = (x, y, seed) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** Soft unevenness that repeats after `period` cells: about -1 to 1. */
export function noise(x, y, period, seed = 1) {
  const x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), at = (a, b) => hash(((a % period) + period) % period, ((b % period) + period) % period, seed);
  return ((at(x0, y0) * (1 - s) + at(x0 + 1, y0) * s) * (1 - t) + (at(x0, y0 + 1) * (1 - s) + at(x0 + 1, y0 + 1) * s) * t) * 2 - 1;
}

/** Height of the threads at (x, y), each 0 to 1 across the piece that repeats. */
const HEIGHTS = {
  plain: (x, y) => { const X = x * 56, Y = y * 56, over = (Math.floor(X) + Math.floor(Y)) & 1; return (over ? Math.sin(Math.PI * (X % 1)) : Math.sin(Math.PI * (Y % 1))) * .8 + .2 * Math.sin(Math.PI * (X % 1)) * Math.sin(Math.PI * (Y % 1)); },
  slub: (x, y) => { const X = x * 40, Y = y * 40, over = (Math.floor(X) + Math.floor(Y)) & 1; return (over ? Math.sin(Math.PI * (X % 1)) : Math.sin(Math.PI * (Y % 1))) * (.75 + .35 * noise(x * 6, y * 64, 64, 3)) + .15 * noise(x * 64, y * 5, 5, 4); },
  jersey: (x, y) => { const u = x * 40 % 1, v = y * 52; return Math.abs(Math.cos(Math.PI * (v + Math.abs(u - .5) * 1.1))) ** .8 * Math.sin(Math.PI * u) ** .5 * .8; },
  knit: (x, y) => { const u = x * 12 % 1, v = y * 16; return Math.abs(Math.cos(Math.PI * (v + Math.abs(u - .5) * 1.1))) ** .8 * Math.sin(Math.PI * u) ** .5 * (.55 + .45 * Math.min(1, Math.abs(u - .5) * 9)); },
  rib: x => Math.abs(Math.sin(Math.PI * x * 12)) ** .6,
  twill: (x, y) => Math.abs(Math.sin(Math.PI * (x * 48 + y * 24))) ** .7 * (.7 + .3 * Math.abs(Math.sin(Math.PI * y * 96))),
  satin: (x, y) => .25 * Math.abs(Math.sin(Math.PI * (x * 96 + y * 24))) + .1 * noise(x * 32, y * 32, 32, 5),
  felt: (x, y) => .5 + .3 * noise(x * 48, y * 48, 48, 6) + .2 * noise(x * 14, y * 14, 14, 7),
  grain: (x, y) => { // small cells with creases between them
    const X = x * 22, Y = y * 22;
    let near = 9, next = 9;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const cx = Math.floor(X) + a, cy = Math.floor(Y) + b, d = Math.hypot(cx + hash(((cx % 22) + 22) % 22, ((cy % 22) + 22) % 22, 8) - X, cy + hash(((cx % 22) + 22) % 22, ((cy % 22) + 22) % 22, 9) - Y);
      if (d < near) [near, next] = [d, near]; else if (d < next) next = d;
    }
    return Math.min(1, (next - near) * 3) * .8 + .1 * noise(x * 60, y * 60, 60, 10);
  }
};
const DEPTH = {plain: .55, slub: .8, jersey: .5, knit: 1.1, rib: 1.4, twill: .8, satin: .25, felt: .6, grain: .9};

const made = new Map();
/** The relief of a weave as a picture of directions (RGBA, DOTS a side), as the engine's normal maps are. */
export function relief(weave) {
  if (!made.has(weave)) {
    const n = DOTS, height = new Float32Array(n * n), f = HEIGHTS[weave] ?? HEIGHTS.plain, depth = DEPTH[weave] ?? 1.5, out = new Uint8ClampedArray(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) height[y * n + x] = f(x / n, y / n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = (height[y * n + (x + 1) % n] - height[y * n + (x + n - 1) % n]) * depth * 4, dy = (height[((y + 1) % n) * n + x] - height[((y + n - 1) % n) * n + x]) * depth * 4, l = Math.hypot(dx, dy, 1), o = (y * n + x) * 4;
      out[o] = (-dx / l) * 127.5 + 127.5;
      out[o + 1] = (dy / l) * 127.5 + 127.5;
      out[o + 2] = (1 / l) * 127.5 + 127.5;
      out[o + 3] = 255;
    }
    made.set(weave, out);
  }
  return made.get(weave);
}

/** How much lighter or darker (about 1) cloth of a fabric is at u, v metres on its piece: slubs, wear and the like, no single threads. */
export function shade(fabric, u, v) {
  const {grain, weave} = FABRICS[fabric] ?? FABRICS.cotton;
  const coarse = noise(u * 90, v * 90, 4096, 11) * .6 + noise(u * 300, v * 300, 4096, 12) * .4;
  if (weave === 'twill') return 1 + grain * (.5 * coarse + .9 * noise(u * 700, v * 30, 4096, 13)); // threads of uneven thickness run down the cloth
  if (weave === 'slub') return 1 + grain * (.4 * coarse + .5 * noise(u * 40, v * 600, 4096, 14) + .5 * noise(u * 600, v * 40, 4096, 15));
  if (weave === 'knit') return 1 + grain * coarse + .03 * Math.sin(v / (TILE / 16) * 2 * Math.PI);
  return 1 + grain * coarse;
}

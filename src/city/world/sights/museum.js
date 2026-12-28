// City Museum: broad steps, a portico of eight fluted columns under a pediment, two wings with tall windows and banners.
import {BACK, BOTTOM, FRONT, LEFT, LOOK, ON, RIGHT, TAU, TOP, random, tinted} from './mason.js';

const FLOOR = 1.65, C = 9.4, W = 15.2, FRONTW = 13, WING = 27, BACKW = -19, HALL = 6.4, WINGW = 4.6; // floor above the street, height of the columns, half widths and depths
const STONE = tinted(LOOK.limestone, '#f3dfb9'), TRIM = tinted(LOOK.smooth, '#f8e8ca'), SHAFT = tinted(LOOK.smooth, '#f6e4c2'), PLINTH = LOOK.granite;

export function buildMuseum(m) {
  const {near} = m;
  m.sky(0, 9);
  // The plinth, and the steps between two low walls.
  const base = [[-WING - .5, BACKW - .4], [WING + .5, BACKW - .4], [WING + .5, WINGW + .5], [W + 1.9, WINGW + .5], [W + 1.9, FRONTW], [-W - 1.9, FRONTW], [-W - 1.9, WINGW + .5], [-WING - .5, WINGW + .5]];
  m.stand(base, -1, FLOOR); m.paint(tinted(STONE, .93)).sides(base, -.3, FLOOR - .18); m.paint(TRIM); m.sides(grow(base, .08), FLOOR - .18, FLOOR); m.paint(LOOK.slabs).floor(grow(base, .08), FLOOR); m.foot(base, 0, 1.1);
  m.paint(tinted(LOOK.limestone, '#ddd0b8')).stairs(-W, W, 0, FLOOR, FRONTW, FRONTW + 3.85, 11, false);
  for (const s of [-1, 1]) {
    const a = Math.min(s * W, s * (W + 1.9)), b = Math.max(s * W, s * (W + 1.9)), c = (a + b) / 2;
    m.paint(STONE); m.block(a, b, -.3, FLOOR + .05, FRONTW, FRONTW + 4.3); m.paint(TRIM).box(a - .08, b + .08, FLOOR + .05, FLOOR + .22, FRONTW - .06, FRONTW + 4.38, ON | BOTTOM); m.bump(a, b, 0, FLOOR + .22, FRONTW, FRONTW + 4.3);
    // A bronze sphere, open like a shell, on each of them.
    m.paint(PLINTH).box(c - .55, c + .55, FLOOR + .22, FLOOR + .8, FRONTW + 2.1, FRONTW + 3.2, ON); m.post(c, FRONTW + 2.65, .8, 0, FLOOR + 2.6);
    m.within(c, FLOOR + 1.62, FRONTW + 2.65, s * .5, () => { m.paint(LOOK.bronze); for (let k = 0; k < 7; k++) m.within(0, 0, 0, k / 7 * Math.PI, () => { const n = near ? 28 : 10; m.pipe(Array.from({length: n}, (_, i) => { const t = i / n * TAU; return [Math.sin(t) * .78, Math.cos(t) * .78, 0]; }), .045, near ? 7 : 4, true); }); m.paint(LOOK.gold).ball(0, 0, 0, .3, near ? 16 : 8); });
  }
  portico(m); wings(m); front(m);
}
const grow = (p, by) => { const n = p.length; return p.map((q, i) => { const a = p[(i + n - 1) % n], b = p[(i + 1) % n], d = [Math.sign(q[0] - a[0]), Math.sign(q[1] - a[1])], e = [Math.sign(b[0] - q[0]), Math.sign(b[1] - q[1])]; return [q[0] + (d[1] + e[1]) * by, q[1] - (d[0] + e[0]) * by]; }); };

/** A column with flutes and a scroll on each side of its head. */
function column(m, u, w, r = .56) {
  const {near} = m, n = near ? 80 : 12, k = r / .56; m.post(u, w, r + .12, 0, FLOOR + C);
  m.paint(TRIM); m.box(u - r - .2, u + r + .2, FLOOR, FLOOR + .16, w - r - .2, w + r + .2, ON); m.lathe(u, w, [[r + .18, .16], [r + .2, .24], [r + .16, .33], [r + .06, .36], [r + .1, .44], [r + .06, .5], [r, .52]].map(([a, v]) => [a, v + FLOOR]), near ? 28 : 10);
  const shaft = [0, .33, .66, 1].map(t => [r * (1 - .15 * t ** 1.6), FLOOR + .52 + (C - 1.12) * t]);
  m.paint(SHAFT).lathe(u, w, shaft, n, {smooth: true, wave: near ? a => 1 - .055 * Math.sin((a * 20 % 1 + 1) % 1 * Math.PI) ** .8 : null});
  m.paint(TRIM).lathe(u, w, [[r * .85, C - .6], [r * .9, C - .56], [r * .86, C - .5], [r * 1.12, C - .28]].map(([a, v]) => [a, v + FLOOR]), near ? 28 : 10);
  if (near) for (const s of [-1, 1]) for (const e of [-1, 1]) { const cu = u + s * r * 1.12, cv = FLOOR + C - .42; m.within(cu, cv, w, 0, () => { for (const [q, d] of [[.27, 0], [.19, .03], [.1, .06]]) { const line = Array.from({length: 16}, (_, i) => { const a = i / 16 * TAU; return [Math.sin(-a) * q * k, Math.cos(a) * q * k]; }); if (e > 0) m.tablet(line, r * .72, .12 + d); else m.within(0, 0, 0, Math.PI, () => m.tablet(line, r * .72, .12 + d)); } }); if (e > 0) m.box(cu - .2, cu + .2, cv - .2, cv + .2, w - r * .72, w + r * .72, LEFT | RIGHT | TOP | BOTTOM); }
  m.box(u - r * 1.36, u + r * 1.36, FLOOR + C - .2, FLOOR + C, w - r * 1.2, w + r * 1.2, ON | BOTTOM);
}

function portico(m) {
  const {near} = m, w = FRONTW - 1.15, gap = (2 * W - 2.4) / 7, top = FLOOR + C;
  for (let i = 0; i < 8; i++) column(m, -W + 1.2 + i * gap, w);
  for (const s of [-1, 1]) column(m, s * (W - 1.2), HALL + 1.2 + (w - HALL - 1.2) * .28, .5);
  // The beam above: three bands, a frieze with small blocks, teeth, a cornice.
  const beam = (v0, v1, out, look = STONE) => m.paint(look).box(-W + .5 - out, W - .5 + out, top + v0, top + v1, HALL, w + .62 + out, FRONT | LEFT | RIGHT | TOP | BOTTOM);
  beam(0, .3, 0); beam(.3, .62, .05); beam(.62, .72, .14, TRIM); beam(.72, 1.42, .02); beam(1.42, 1.52, .16, TRIM); beam(1.66, 1.86, .55, TRIM); beam(1.86, 1.98, .66, TRIM); m.paint(STONE).box(-W + .5, W - .5, top + 1.52, top + 1.66, HALL, w + .7, FRONT | LEFT | RIGHT);
  if (near) { m.paint(TRIM); for (let u = -W + .7; u < W - .5; u += .42) m.box(u, u + .22, top + 1.5, top + 1.66, w + .7, w + 1.0, FRONT | LEFT | RIGHT | BOTTOM); for (let u = -W + 1.2; u < W - 1; u += gap / 2) { m.paint(TRIM).box(u - .24, u + .24, top + .76, top + 1.42, w + .64, w + .72, FRONT | LEFT | RIGHT | BOTTOM); m.paint(STONE, .8); for (const k of [-.1, .1]) m.box(u + k - .025, u + k + .025, top + .8, top + 1.38, w + .72, w + .724, FRONT); } }
  // Pediment: a triangle with a round shield in it, framed by sloping cornices.
  const y = top + 1.98, half = W + .1, rise = 3.5, face = w + .55;
  m.paint(STONE).sheet([[-half, y], [half, y], [0, y + rise]], face - .25);
  m.paint(TRIM); for (const s of [-1, 1]) { m.beam([s * (half + .5), y + .06, face + .1], [0, y + rise + .17, face + .1], .85, .3); m.beam([s * (half + .3), y - .06, face], [0, y + rise + .02, face], .5, .16); }
  if (near) { const disc = (r, n = 32) => Array.from({length: n}, (_, i) => { const a = -i / n * TAU; return [Math.sin(a) * r, y + 1.35 + Math.cos(a) * r]; }); m.paint(TRIM).tablet(disc(1.05), face - .25, .14); m.paint(STONE).tablet(disc(.9), face - .11, .03); m.paint(TRIM); for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; m.beam([Math.sin(a) * .3, y + 1.35 + Math.cos(a) * .3, face - .04], [Math.sin(a) * .8, y + 1.35 + Math.cos(a) * .8, face - .04], .1, .06); } m.tablet(disc(.3, 20), face - .08, .12);
    for (const s of [-1, 1]) for (let k = 0; k < 6; k++) { const u = s * (2 + k * 1.75), h = (rise - .7) * (1 - Math.abs(u) / half) - .2; if (h > .3) m.paint(TRIM).box(u - .5, u + .5, y + .16, y + .16 + h, face - .25, face - .12, FRONT | LEFT | RIGHT | TOP); } }
  // Its roof runs back over the hall, with a ridge of glass.
  m.sky(top - 4, 6); m.paint(tinted(LOOK.copper, '#9db0a4')); for (const s of [1, -1]) m.s.sheet(...(s > 0 ? [[0, y + rise + .2, face + .3], [half + .6, y + .1, face + .3], [half + .6, y + .1, BACKW], [0, y + rise + .2, BACKW]] : [[-half - .6, y + .1, face + .3], [0, y + rise + .2, face + .3], [0, y + rise + .2, BACKW], [-half - .6, y + .1, BACKW]]));
  m.paint(TRIM); for (const s of [-1, 1]) m.box(Math.min(s * (half - .4), s * (half + .6)), Math.max(s * (half - .4), s * (half + .6)), y - .15, y + .1, BACKW, HALL + .2, LEFT | RIGHT | BOTTOM | BACK);
  if (near) { m.paint(tinted(LOOK.copper, '#8ea296')); for (const s of [-1, 1]) for (let z = BACKW + .6; z < face; z += .9) m.beam([s * (half + .6), y + .13, z], [0, y + rise + .23, z], .05, .05, false); }
  m.within(0, 0, 0, Math.PI, () => m.paint(STONE).sheet([[-half, y], [half, y], [0, y + rise]], -BACKW));
  m.bump(-W, W, top + .1, y + 2, HALL, w + .6); m.sky(0, 9);
  // The ceiling of the portico: deep fields of plaster, lamps between them.
  const c = top - .02; m.shaded(.62, () => {
    m.paint(TRIM); m.floor([[-W + .5, HALL], [W - .5, HALL], [W - .5, w + .6], [-W + .5, w + .6]], c, {down: true, sky: .42});
    if (near) { for (let u = -W + .7; u < W; u += gap / 2) m.box(u - .14, u + .14, c - .3, c, HALL, w + .5, LEFT | RIGHT | BOTTOM); for (const z of [HALL + 1.5, HALL + 3.2]) m.box(-W + .5, W - .5, c - .28, c, z - .14, z + .14, FRONT | BACK | BOTTOM); }
  });
  for (const u of [-2.5 * gap, -.5 * gap * 0, 2.5 * gap]) { m.paint(LOOK.bronze).beam([u, c, w - 2.6], [u, c - 2.6, w - 2.6], .03, .03, false); m.glow('#ffd9a0').lathe(u, w - 2.6, [[.05, c - 3.4], [.28, c - 3.3], [.34, c - 2.8], [.28, c - 2.65]], 8); m.paint(LOOK.bronze).lathe(u, w - 2.6, [[.36, c - 2.8], [.38, c - 2.72], [.05, c - 2.5]], 8); m.lamp(u, w - 2, 9, .9); }
  m.lamp(0, FRONTW + 5, 13, .8); m.lamp(-10, FRONTW + 5, 12, .6); m.lamp(10, FRONTW + 5, 12, .6);
}

/** The wall behind the columns: a great door and two windows, stone benches between them. */
function front(m) {
  const {near} = m, w = HALL, top = FLOOR + C, list = [-10.2, 0, 10.2], half = [1.15, 1.7, 1.15];
  m.stand([[-W + .4, BACKW], [W - .4, BACKW], [W - .4, w - .3], [-W + .4, w - .3]], 0, top + 2); for (const [a, b] of [[-W + .4, -1.7], [1.7, W - .4]]) m.bump(a, b, 0, top, w - .4, w); m.bump(-1.7, 1.7, FLOOR + 5.4, top, w - .4, w);
  m.paint(STONE).pierced(-W + .4, W - .4, FLOOR, top, w - .45, w, list.map((u, i) => ({u, half: half[i], sill: i === 1 ? 0 : 1.1, spring: i === 1 ? 5.4 : 5.2})), {back: false});
  list.forEach((u, i) => {
    const h = half[i], v0 = FLOOR + (i === 1 ? 0 : 1.1), v1 = FLOOR + (i === 1 ? 5.4 : 5.2);
    m.window('lobby', LOOK.bronze, 40 + i).wall(u - h, v0 + (i === 1 ? .9 : 0), u + h, v1, w - .4, [i * 2 + .04, .16, i * 2 + .96, .8]);
    m.paint(TRIM); m.box(u - h - .32, u - h, v0 - .02, v1 + .32, w, w + .1, FRONT | LEFT | RIGHT | TOP); m.box(u + h, u + h + .32, v0 - .02, v1 + .32, w, w + .1, FRONT | LEFT | RIGHT | TOP); m.box(u - h, u + h, v1, v1 + .32, w, w + .1, FRONT | BOTTOM | TOP); m.box(u - h - .55, u + h + .55, v1 + .5, v1 + .72, w, w + .42, ON | BOTTOM); if (near) { m.box(u - h - .35, u + h + .35, v1 + .32, v1 + .5, w, w + .2, FRONT | LEFT | RIGHT); for (const s of [-1, 1]) m.box(u + s * (h + .22) - .12, u + s * (h + .22) + .12, v1 + .02, v1 + .5, w + .1, w + .34, FRONT | LEFT | RIGHT | BOTTOM); }
    if (i !== 1) m.box(u - h - .4, u + h + .4, v0 - .2, v0, w - .1, w + .2, ON | BOTTOM);
  });
  // The door of bronze: two leaves with fields, glass above.
  m.paint(LOOK.bronze).box(-1.7, 1.7, FLOOR, FLOOR + 3.4, w - .4, w - .34, FRONT); m.box(-1.7, 1.7, FLOOR + 3.4, FLOOR + 3.6, w - .42, w - .2, FRONT | BOTTOM | TOP); m.bump(-1.7, 1.7, 0, top, w - .5, w - .34);
  if (near) { for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const c = s * .84, v = FLOOR + .2 + k * .8; m.paint(LOOK.bronze, 1.15).box(c - .66, c + .66, v, v + .64, w - .34, w - .31, FRONT | LEFT | RIGHT | TOP | BOTTOM); m.paint(LOOK.bronze, .8).box(c - .52, c + .52, v + .1, v + .54, w - .31, w - .305, FRONT); } m.paint(LOOK.gold); for (const s of [-1, 1]) { m.beam([s * .12, FLOOR + .95, w - .26], [s * .12, FLOOR + 1.65, w - .26], .035); for (const v of [1, 1.6]) m.beam([s * .12, FLOOR + v, w - .33], [s * .12, FLOOR + v, w - .26], .03); } }
  m.paint(STONE); for (const u of [-13.6, -6.2, 6.2, 13.6]) { m.box(u - .5, u + .5, FLOOR, top, w, w + .18, FRONT | LEFT | RIGHT); m.paint(TRIM).box(u - .6, u + .6, top - .5, top, w, w + .28, FRONT | LEFT | RIGHT | BOTTOM); m.box(u - .58, u + .58, FLOOR, FLOOR + .4, w, w + .26, FRONT | LEFT | RIGHT | TOP); m.paint(STONE); }
  for (const u of [-4, 4]) { m.paint(LOOK.marble).box(u - 1.3, u + 1.3, FLOOR + .38, FLOOR + .46, w + .02, w + .62, ON | BOTTOM); m.paint(PLINTH); for (const k of [-.9, .9]) m.box(u + k - .15, u + k + .15, FLOOR, FLOOR + .38, w + .06, w + .54, FRONT | LEFT | RIGHT); m.bump(u - 1.3, u + 1.3, FLOOR, FLOOR + .46, w, w + .62); for (const k of [-.75, 0, .75]) m.seat(u + k, FLOOR + .46, w + .34, 0); }
  // Banners between the columns' shadows: shapes only.
  for (const [u, seed] of [[-7.6 + .15, 3], [7.6 - .15, 8]]) banner(m, u, FLOOR + 1.9, 1.5, 5.4, w + .3, seed);
  if (!near) return;
  m.paint(TRIM); for (const [a, b] of [[-W + .4, -2.02], [2.02, W - .4]]) m.box(a, b, FLOOR, FLOOR + .3, w, w + .1, FRONT | TOP); // not across the door
}

/** A hanging cloth with a picture of plain shapes, a little curved by the wind. */
function banner(m, u, v, wide, high, w, seed) {
  const rng = random(seed), sets = [['#1f4e5f', '#e8b04a', '#f3ead9', '#c8553d'], ['#7a2f3a', '#f0d9b5', '#2b5d6b', '#e39b57'], ['#2f4a3c', '#efe3c6', '#d98b3f', '#8c3f2f']], set = sets[seed % 3], h = wide / 2, k = m.near ? 14 : 2;
  const at = (b, d = 0) => w + .06 * Math.sin(b * Math.PI) + .035 * Math.sin(b * 9 + seed) * b + d;
  const strip = (u0, u1, v0, v1, d) => { const n = Math.max(1, Math.round((v1 - v0) / high * k)); for (let i = 0; i < n; i++) { const a = v0 + (v1 - v0) * i / n, b = v0 + (v1 - v0) * (i + 1) / n, p = at(1 - (a - v) / high, d), q = at(1 - (b - v) / high, d); m.s.sheet([u0, a, p], [u1, a, p], [u1, b, q], [u0, b, q]); if (!d) m.s.sheet([u1, a, p - .012], [u0, a, p - .012], [u0, b, q - .012], [u1, b, q - .012]); } };
  m.paint(tinted(LOOK.canvas, set[0])); strip(u - h, u + h, v, v + high, 0);
  m.paint(tinted(LOOK.canvas, set[1])); strip(u - h, u + h, v + .5, v + 1.05, .006); m.paint(tinted(LOOK.canvas, set[3])); strip(u - h, u, v + 1.05, v + 1.6, .006); m.paint(tinted(LOOK.canvas, set[2])); strip(u, u + h, v + 1.05, v + 1.6, .006);
  if (m.near) for (let i = 0; i < 3; i++) { const c = v + 2.5 + i * 1.1, r = .46 - i * .04, disc = (R, from = 0, to = 1) => Array.from({length: 17}, (_, j) => { const a = -(from + (to - from) * j / 16) * TAU; return [u + Math.sin(a) * R, c + Math.cos(a) * R]; }), d = at(1 - (c - v) / high) + .05; m.paint(tinted(LOOK.canvas, set[1 + (i + Math.floor(rng() * 2)) % 3])).sheet(disc(r).slice(0, 16), d); m.paint(tinted(LOOK.canvas, set[(i + 2) % 4])).sheet(disc(r, .25 * i, .5 + .25 * i), d + .004); }
  m.paint(LOOK.bronze); for (const y of [v + high, v]) m.beam([u - h - .1, y, at(y > v ? 0 : 1)], [u + h + .1, y, at(y > v ? 0 : 1)], .05); m.beam([u, v + high, w - .3], [u, v + high, w], .04);
}

/** Two wings: tall windows between flat pillars, a balustrade along the roof. */
function wings(m) {
  const {near} = m, H = 8.4;
  const side = (a, b, w, count, banners = false) => {
    const v0 = FLOOR, step = (b - a) / count, row = Array.from({length: count}, (_, i) => a + (i + .5) * step);
    m.paint(STONE).pierced(a, b, v0, v0 + H, w - .4, w, row.map(u => ({u, half: .85, sill: 1.5, spring: 4.9, rise: .85})), {back: false});
    row.forEach((u, i) => {
      m.window('lobby', TRIM, 60 + i).wall(u - .85, v0 + 1.5, u + .85, v0 + 5.8, w - .32, [i * 2 + .2, .05, i * 2 + .8, .85]);
      if (!near) return;
      m.paint(tinted(LOOK.iron, '#3a3f41')); m.box(u - .03, u + .03, v0 + 1.5, v0 + 5.75, w - .32, w - .27, FRONT | LEFT | RIGHT); for (const v of [2.6, 3.7, 4.8]) m.box(u - .85, u + .85, v0 + v - .025, v0 + v + .025, w - .32, w - .28, FRONT | TOP | BOTTOM);
      m.voussoirs(u, v0 + 4.9, .85, .85, w, [TRIM], {wide: .26, thick: .06, steps: 6}); m.paint(TRIM); m.box(u - 1.11, u - .85, v0 + 1.5, v0 + 4.9, w, w + .06, FRONT | LEFT | RIGHT); m.box(u + .85, u + 1.11, v0 + 1.5, v0 + 4.9, w, w + .06, FRONT | LEFT | RIGHT); m.box(u - 1.2, u + 1.2, v0 + 1.32, v0 + 1.5, w - .1, w + .16, ON | BOTTOM);
    });
    for (let i = 0; i <= count; i++) { const u = Math.min(b - .35, Math.max(a + .35, a + i * step)); m.paint(STONE).box(u - .35, u + .35, v0 + .5, v0 + H - .4, w, w + .16, FRONT | LEFT | RIGHT); m.paint(TRIM).box(u - .43, u + .43, v0 + H - .75, v0 + H - .35, w, w + .24, FRONT | LEFT | RIGHT | BOTTOM); }
    m.paint(TRIM); m.box(a, b, v0, v0 + .5, w, w + .22, FRONT | TOP | LEFT | RIGHT); m.box(a - .1, b + .1, v0 + H - .35, v0 + H, w - .2, w + .3, ON | BOTTOM); m.box(a - .3, b + .3, v0 + H, v0 + H + .25, w - .2, w + .55, ON | BOTTOM);
    if (near) for (let u = a + .15; u < b; u += .5) m.box(u, u + .24, v0 + H - .16, v0 + H, w + .3, w + .48, FRONT | LEFT | RIGHT | BOTTOM);
    // The balustrade.
    m.box(a, b, v0 + H + .25, v0 + H + .45, w - .1, w + .2, ON); m.box(a, b, v0 + H + 1.1, v0 + H + 1.25, w - .1, w + .2, ON | BOTTOM); for (let i = 0; i <= count; i++) { const u = Math.min(b - .3, Math.max(a + .3, a + i * step)); m.box(u - .3, u + .3, v0 + H + .25, v0 + H + 1.35, w - .14, w + .24, ON); }
    if (near) for (let u = a + .8; u < b - .6; u += .36) m.lathe(u, w + .05, [[.06, .45], [.1, .6], [.045, .85], [.07, 1.1]].map(([r, v]) => [r, v + v0 + H]), 6, {smooth: true}); else m.shaded(.7, () => m.box(a, b, v0 + H + .45, v0 + H + 1.1, w, w + .1, FRONT));
    if (banners) row.slice(0, -1).forEach((u, i) => banner(m, u + step / 2, v0 + 1.4, 1.15, 4.8, w + .36, 4 + i * 5 + (a > 0 ? 1 : 0)));
  };
  for (const s of [-1, 1]) {
    const a = s < 0 ? -WING : W - .4, b = s < 0 ? -W + .4 : WING; m.bump(a, b, 0, FLOOR + H + 1.2, BACKW, WINGW);
    side(a, b, WINGW, 3, true); m.within(0, 0, 0, s * Math.PI / 2, () => { const u = z => (s < 0 ? z : -z), [c, d] = [u(BACKW), u(WINGW)].sort((p, q) => p - q); side(c, d, WING, 6); });
    m.sky(FLOOR + H - 4, 5).paint(LOOK.gravel).floor([[a, BACKW], [b, BACKW], [b, WINGW], [a, WINGW]], FLOOR + H + .26);
    // A long skylight on each roof.
    const c = (a + b) / 2; m.paint(LOOK.steel, .8).box(c - 2, c + 2, FLOOR + H + .2, FLOOR + H + .9, BACKW + 4, WINGW - 4, ON); m.window('curtain', LOOK.steel, 5); for (const k of [1, -1]) m.s.sheet(...(k > 0 ? [[c, FLOOR + H + 2, WINGW - 4], [c + 2, FLOOR + H + .9, WINGW - 4], [c + 2, FLOOR + H + .9, BACKW + 4], [c, FLOOR + H + 2, BACKW + 4]] : [[c - 2, FLOOR + H + .9, WINGW - 4], [c, FLOOR + H + 2, WINGW - 4], [c, FLOOR + H + 2, BACKW + 4], [c - 2, FLOOR + H + .9, BACKW + 4]]));
    m.sky(0, 9);
    // The upper wall of the hall that looks over the wing.
    m.within(0, 0, 0, s * Math.PI / 2, () => { const u = z => (s < 0 ? z : -z), [p, q] = [u(BACKW), u(HALL)].sort((x, y) => x - y); m.paint(STONE).wall(p, FLOOR, q, FLOOR + C + 2.1, W - .4); });
  }
  m.within(0, 0, 0, Math.PI, () => { side(-WING, WING, -BACKW, 12); m.paint(STONE).wall(-W, FLOOR + H, W, FLOOR + C + 2.1, -BACKW - .2); });
}

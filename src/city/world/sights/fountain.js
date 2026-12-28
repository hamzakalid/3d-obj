// The fountain of the square: a round basin with an edge to sit on, two bowls one above the other, eight jets that meet at the lower bowl.
import {LOOK, TAU, ngon, tinted} from './mason.js';

const R = 6.25, IN = 5.72, RIM = .5, WATER = .36, STONE = tinted(LOOK.limestone, '#f0e2c8');
const BOWLS = [[2.15, 1.5], [1.05, 2.6]], G = 9.81; // radius and height of the lips

export function buildFountain(m) {
  const {near} = m, n = near ? 64 : 20; m.sky(0, 8);
  m.paint(STONE).lathe(0, 0, [[R + .12, -.05], [R + .12, .07], [R - .02, .13], [R - .06, .33], [R + .04, .4], [R + .06, RIM], [IN, RIM]], n); m.paint(LOOK.turquoise, .8).grid(n, 1, (a, b) => [Math.sin(-a * TAU) * IN, .02 + b * (RIM - .02), Math.cos(-a * TAU) * IN], (a, b) => [a * 36, b]); m.foot(ngon(32, R + .1), 0, .5);
  // One stands on the edge, or in the water up to the ankles; the way out is no higher than a step.
  for (let k = 0; k < 24; k++) { const a = k / 24 * TAU, b = (k + 1) / 24 * TAU; m.stand([[Math.sin(a) * IN, Math.cos(a) * IN], [Math.sin(a) * (R + .06), Math.cos(a) * (R + .06)], [Math.sin(b) * (R + .06), Math.cos(b) * (R + .06)], [Math.sin(b) * IN, Math.cos(b) * IN]], -.5, RIM); }
  m.stand(ngon(24, IN), -.5, .22);
  for (let k = 0; k < 18; k++) { const a = (k + .5) / 18 * TAU; m.seat(Math.sin(a) * (R - .2), RIM, Math.cos(a) * (R - .2), a, 'ledge'); }

  // The stem and its bowls.
  m.post(0, 0, 1.05, -.5, 2.4); m.stand(ngon(16, BOWLS[0][0]), 1.15, BOWLS[0][1]);
  m.paint(STONE).prism(ngon(8, 1.25, .5), 0, .62, {solid: false}); m.prism(ngon(8, 1.05, .5), .62, .74, {solid: false});
  const side = near ? 40 : 12; m.lathe(0, 0, [[.8, .74], [.62, .84], [.4, 1.0], [.38, 1.12], [.5, 1.2]], side, {smooth: true});
  for (const [r, v] of BOWLS) { m.paint(STONE).lathe(0, 0, [[.36, v - .34 * r ** .5], [r * .55, v - .27 * r ** .5], [r * .9, v - .12], [r, v - .02], [r, v + .03], [r - .07, v + .04]], side, {smooth: near, wave: near ? a => 1 + .018 * Math.abs(Math.sin(a * Math.PI * 16)) : null}); m.paint(LOOK.turquoise, .7).lathe(0, 0, [[r - .07, v + .04], [r - .12, v - .06], [.1, v - .1]], side); }
  m.paint(STONE).lathe(0, 0, [[.3, 1.4], [.2, 1.7], [.17, 2.1], [.26, 2.34]], side, {smooth: true}); m.lathe(0, 0, [[.16, 2.5], [.1, 2.75], [.16, 2.95], [.06, 3.08]], near ? 20 : 8, {smooth: true});

  const {water, jets} = m.out;
  /** Water in a round bowl; stir: how lively it is from the middle out to the edge. */
  const disc = (v, r0, r1, rings, sides, stir) => {
    water.paint(0, [.16, .4, .43]); const ids = [];
    for (let j = 0; j <= rings; j++) for (let i = 0; i <= sides; i++) { const a = i / sides * TAU, r = r0 + (r1 - r0) * j / rings, u = Math.sin(a) * r, w = Math.cos(a) * r; ids.push(water.put(u, v, w, 0, 1, 0, u, w, stir(r))); }
    for (let j = 0; j < rings; j++) for (let i = 0; i < sides; i++) { const k = j * (sides + 1) + i; water.quad(ids[k + sides + 1], ids[k + sides + 2], ids[k + 1], ids[k]); }
  };
  if (near) { disc(WATER, .9, IN + .01, 7, 56, r => Math.max(.3, 1 - Math.abs(r - 2.7) * .25)); for (const [r, v] of BOWLS) disc(v + .015, .1, r - .06, 3, 32, () => .5); }
  else m.paint(tinted(LOOK.turquoise, '#7fa7ad')).floor(ngon(20, IN), WATER - .02);

  // Water in the air: curtains from the lips, jets from the edge, and drops that go with them.
  const [X, Z] = m.place(0, 0), y0 = m.frame.y, fly = (u, v, w, vu, vv, vw, end) => { const [x, z] = m.place(u, w), [a, b] = m.place(vu, vw); jets.push([x, y0 + v, z, a - X, vv, b - Z, y0 + end]); };
  const curves = [];
  for (let k = 0; k < 8; k++) { const a = (k + .5) / 8 * TAU, r = 5.05, up = 6.1, t = (up + Math.sqrt(up * up + 2 * G * (.55 - WATER))) / G, go = -(r - 2.65) / t; m.paint(LOOK.bronze).lathe(Math.sin(a) * r, Math.cos(a) * r, [[.07, .1], [.05, .5], [.03, .56]], near ? 10 : 4); fly(Math.sin(a) * r, .55, Math.cos(a) * r, Math.sin(a) * go, up, Math.cos(a) * go, WATER); curves.push({from: [Math.sin(a) * r, .55, Math.cos(a) * r], v: [Math.sin(a) * go, up, Math.cos(a) * go], t}); }
  { const up = 5.6, t = (up + Math.sqrt(up * up + 2 * G * .5)) / G; for (let k = 0; k < 4; k++) { const a = k / 4 * TAU; fly(0, 3.1, 0, Math.sin(a) * .28, up, Math.cos(a) * .28, 2.62); } curves.push({from: [0, 3.08, 0], v: [.02, up, .02], t: t * .52, thick: .05}); }
  for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; fly(Math.sin(a) * 2.2, 1.5, Math.cos(a) * 2.2, Math.sin(a) * .5, .1, Math.cos(a) * .5, WATER); }
  m.part('jet', () => {
    const {s} = m; s.paint(0, [1, 1, 1]);
    for (const [i, [r, v]] of BOWLS.entries()) { const low = i ? BOWLS[0][1] + .02 : WATER, end = Math.sqrt(2 * (v - low) / G), sides = 48, rows = 8, ids = []; for (let j = 0; j <= rows; j++) for (let k = 0; k <= sides; k++) { const a = k / sides * TAU, t = j / rows * end, q = r + .02 + t * .42; ids.push(s.put(Math.sin(a) * q, v + .02 - G / 2 * t * t, Math.cos(a) * q, Math.sin(a), 0, Math.cos(a), a * r, t, .62 - .25 * j / rows)); } for (let j = 0; j < rows; j++) for (let k = 0; k < sides; k++) { const o = j * (sides + 1) + k; s.quad(ids[o], ids[o + sides + 1], ids[o + sides + 2], ids[o + 1]); } }
    for (const {from, v, t: end, thick = .035} of curves) { const rows = 18, sides = 6, ids = []; for (let j = 0; j <= rows; j++) { const t = j / rows * end, c = [from[0] + v[0] * t, from[1] + v[1] * t - G / 2 * t * t, from[2] + v[2] * t], r = thick * (1 + 2.2 * j / rows), h = Math.hypot(v[0], v[2]) || 1, x = [v[2] / h, 0, -v[0] / h], vy = v[1] - G * t, l = Math.hypot(h, vy), y = [-v[0] / h * vy / l, h / l, -v[2] / h * vy / l]; for (let k = 0; k <= sides; k++) { const a = k / sides * TAU, c0 = Math.cos(a), c1 = Math.sin(a), n = x.map((e, q) => e * c0 + y[q] * c1); ids.push(s.put(...c.map((e, q) => e + n[q] * r), ...n, k / sides * .4 + from[0], t, .95 - .6 * j / rows)); } } for (let j = 0; j < rows; j++) for (let k = 0; k < sides; k++) { const o = j * (sides + 1) + k; s.quad(ids[o], ids[o + sides + 1], ids[o + sides + 2], ids[o + 1]); } }
  });
  // Lamps under the water.
  m.glow('#ffd9a0'); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; m.lathe(Math.sin(a) * 3.4, Math.cos(a) * 3.4, [[.13, .1], [.13, WATER + .02], [.01, WATER + .03]], near ? 12 : 5); }
  m.lamp(0, 0, 10.5, 1, [1, .84, .62]);
}

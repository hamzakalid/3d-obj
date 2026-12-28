// The fountain of the square: a round basin with an edge to sit on, two bowls one above the other, eight jets that meet at the lower bowl.
// The water itself is made in basin.js (pools) and spray.js (what flies and falls) from the measures given here.
import {LOOK, TAU, ngon, tinted} from './mason.js';

const R = 6.25, IN = 5.72, RIM = .5, WATER = .36, FLOOR = .02, STONE = tinted(LOOK.limestone, '#f0e2c8');
const BOWLS = [[2.15, 1.5], [1.05, 2.6]], G = 9.81, OUT = 5.05, FALL = 2.65, TIP = .56; // radius and height of the lips; where the jets start and fall in
const time = (up, drop) => (up + Math.sqrt(up * up + 2 * G * drop)) / G;

/** The pool, from the middle: its wall, heights of water and ground, the flat sides of the stem (eight), rings of pipes and lamps. */
export const POOL = {R: IN, WATER, FLOOR, STEM: 1.25 * Math.cos(TAU / 16), NOZZLES: OUT, LAMPS: 3.4};
/** Water over the lips: it leaves with .42 m/s. */
export const CURTAINS = BOWLS.map(([r, v], i) => { const low = i ? BOWLS[0][1] + .015 : WATER; return {r, v, out: .42, end: Math.sqrt(2 * (v + .02 - low) / G)}; });
/** Jets: from, velocity, seconds in the air, thickness, when they begin to break up. */
export const JETS = [...Array.from({length: 8}, (_, k) => { const a = (k + .5) / 8 * TAU, up = 6.1, end = time(up, TIP - WATER), go = -(OUT - FALL) / end; return {from: [Math.sin(a) * OUT, TIP, Math.cos(a) * OUT], v: [Math.sin(a) * go, up, Math.cos(a) * go], end, thick: .021, breaks: .34}; }),
  {from: [0, 3.08, 0], v: [.02, 5.6, .01], end: time(5.6, 3.08 - 2.62), thick: .024, breaks: .3}];
export const FALLS = {jets: FALL, curtain: BOWLS[0][0] + .02 + CURTAINS[0].out * CURTAINS[0].end};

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

  // Water in the bowls; that of the pool lies on it only from afar.
  const {water} = m.out;
  if (near) for (const [r, v] of BOWLS) { const sides = 40, out = r - .06, ids = []; water.paint(0, [.36, .68, .7]); for (const q of [.06, out]) for (let i = 0; i <= sides; i++) { const a = i / sides * TAU, u = Math.sin(a) * q, w = Math.cos(a) * q; ids.push(water.put(u, v + .02, w, 0, 1, 0, u, w, .9)); } for (let i = 0; i < sides; i++) water.quad(ids[i + sides + 1], ids[i + sides + 2], ids[i + 1], ids[i]); }
  else m.paint(tinted(LOOK.turquoise, '#7fa7ad')).floor(ngon(20, IN), WATER - .02);
  // Pipes with their nozzles.
  for (const {from: [u, , w]} of JETS.slice(0, 8)) { const side = near ? 14 : 5; m.paint(LOOK.bronze).lathe(u, w, [[.036, WATER - .06], [.036, .41]], side, {smooth: true}); m.paint(LOOK.gold, .8).lathe(u, w, [[.036, .405], [.047, .41], [.047, .44], [.034, .45], [.026, .53], [.021, TIP], [.012, TIP - .004]], side); }
  // Stone that is always wet, as a skin over it: the bowls down to their undersides, the stem, a line above the water. uv.y: how wet.
  m.part('wet', () => {
    const {s} = m, skin = (line, n, turn = 0) => { for (let j = 1; j < line.length; j++) { const [[r0, v0, k0], [r1, v1, k1]] = [line[j - 1], line[j]], l = Math.hypot(r1 - r0, v1 - v0), nr = (v1 - v0) / l, nv = (r0 - r1) / l, ids = []; for (const [r, v, k] of [[r0, v0, k0], [r1, v1, k1]]) for (let i = 0; i <= n; i++) { const a = (i + turn) / n * TAU, b = n === 8 ? Math.round(a / (TAU / 8)) * TAU / 8 : a; ids.push(s.put(Math.sin(a) * r, v, Math.cos(a) * r, Math.sin(b) * nr, nv, Math.cos(b) * nr, i / n * r1 * TAU, k)); } for (let i = 0; i < n; i++) s.quad(ids[i], ids[i + 1], ids[n + 2 + i], ids[n + 1 + i]); } };
    for (const [r, v] of BOWLS) skin([[r * .55, v - .27 * r ** .5 - .004, .15], [r * .9 + .004, v - .124, .8], [r + .024, v - .022, 1], [r + .024, v + .034, 1], [r - .06, v + .046, 1]], 64);
    skin([[1.254, WATER - .02, 1], [1.254, .624, .8], [1.05, .624, .9]], 8, .5); skin([[1.054, .62, .8], [1.054, .744, .7], [.8, .744, .8]], 8, .5); skin([[.804, .742, .7], [.624, .842, .5], [.404, 1.0, .3]], 40);
    { const ids = []; for (const [v, k] of [[WATER - .01, 1], [WATER + .035, .9], [WATER + .1, 0]]) for (let i = 0; i <= 64; i++) { const a = -i / 64 * TAU; ids.push(s.put(Math.sin(a) * (IN - .004), v, Math.cos(a) * (IN - .004), -Math.sin(a), 0, -Math.cos(a), i, k)); } for (let j = 0; j < 2; j++) for (let i = 0; i < 64; i++) { const o = j * 65 + i; s.quad(ids[o], ids[o + 1], ids[o + 66], ids[o + 65]); } }
  });
  m.lamp(0, 0, 10.5, 1, [1, .84, .62]);
}

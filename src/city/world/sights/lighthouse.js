// The lighthouse at the end of the mole: a round stone foot in the sea, a white tower, a gallery one can climb to.
import {BOTTOM, CUT, FRONT, LEFT, LOOK, ON, RIGHT, TAU, TOP, archOf, ngon, random, tinted} from './mason.js';
import {ramp} from './deck.js';

export const LAMP = 24.6; // metres of the light above the foot
const GALLERY = 21.4, radius = v => 2.95 - .95 * (v / GALLERY) ** .85; // of the tower

export function buildLighthouse(m, {mole}) {
  const {near} = m, n = near ? 40 : 18, rng = random(11), R = 7.4;
  // The foot: a drum of stone with boulders around it, open towards the mole, a low wall towards the sea.
  m.post(0, 0, R, -9, 0);
  m.paint(LOOK.granite).lathe(0, 0, [[R + .35, -5], [R + .1, -.28], [R + .1, -.02], [R, 0]], n);
  m.paint(LOOK.slabs).floor(ngon(n, R), 0).floor(ngon(near ? 24 : 12, 4.4), .004);
  const from = .13, to = .87, wall = (a, r) => [Math.sin(a * TAU) * r, Math.cos(a * TAU) * r], parts = near ? 26 : 10;
  m.paint(LOOK.limestone).shaded(.95, () => {
    for (let i = 0; i < parts; i++) {
      const a = from + (to - from) * i / parts, b = from + (to - from) * (i + 1) / parts, p = [wall(a, R), wall(b, R), wall(b, R - .5), wall(a, R - .5)];
      m.sides(p, 0, .46); m.floor(p, .46); m.stand(p, -1, 1.35);
    }
  });
  for (let i = 0; i < 9; i++) { const a = from + (to - from) * (i + .5) / 9, [u, w] = wall(a, R - .3); m.seat(u, .46, w, a * TAU + Math.PI, 'ledge'); }
  m.paint(LOOK.rock); const rocks = near ? 34 : 16;
  for (let i = 0; i < rocks; i++) { const a = .1 + .8 * (i + rng() * .7) / rocks, r = R + 1 + rng() * 2.4, size = .8 + rng() * 1.1; m.paint(LOOK.rock, .75 + rng() * .35).rock(Math.sin(a * TAU) * r, -1.9 + rng() * .5, Math.cos(a * TAU) * r, size, i * 71 + 5); }

  causeway(m, mole);

  // The tower.
  m.sky(0, 5);
  m.post(0, 0, 3.55, -1, 1); m.post(0, 0, 3.1, 0, GALLERY);
  m.paint(LOOK.sandstone).lathe(0, 0, [[3.7, 0], [3.7, .16], [3.5, .22], [3.45, .9], [3.25, 1.05], [3.0, 1.12]], n);
  const line = Array.from({length: 9}, (_, i) => { const v = 1.1 + (GALLERY - 1.7) * i / 8; return [radius(v), v]; });
  m.paint(LOOK.white).lathe(0, 0, line, n, {smooth: true});
  m.paint(tinted(LOOK.white, '#a8432f')); for (const [a, b] of [[7.2, 10], [14, 16.6]]) m.lathe(0, 0, [[radius(a) + .012, a], [radius(b) + .012, b]], n, {smooth: true});
  // Windows that follow the stairs inside.
  for (const [turn, v] of [[.35, 5.2], [.62, 11.6], [.9, 17.4], [.15, 18.2]]) m.within(0, v, 0, turn * TAU, () => {
    const r = radius(v), curve = archOf(.3, .3, near ? 4 : 1), hole = curve.map(([a, b]) => [a, b + .8]);
    m.paint(LOOK.sandstone).tablet([[-.46, -.1], [.46, -.1], ...curve.map(([a, b]) => [a * 1.5, b * 1.4 + .85]).reverse()], r - .12, .2);
    m.glow('#5a4024').tablet([[-.3, .06], [.3, .06], ...[...hole].reverse()], r + .07, .02);
    if (near) { m.paint(LOOK.iron); m.box(-.015, .015, .06, 1.1, r + .09, r + .11); m.box(-.3, .3, .5, .53, r + .09, r + .11); }
  });
  // The porch with the door, towards the mole.
  const P = 3.9; m.bump(-1.2, 1.2, -1, 3.4, 2, P);
  m.paint(LOOK.sandstone).pierced(-1.2, 1.2, 0, 3.3, 3.3, P, [{u: 0, half: .66, spring: 1.95, rise: .66}], {back: false}).box(-1.2, 1.2, 0, 3.3, 2.4, P, LEFT | RIGHT);
  m.paint(LOOK.sandstoneDark).tablet([[-1.35, 3.3], [1.35, 3.3], [1.35, 3.45], [0, 4], [-1.35, 3.45]], 2.3, P - 2.2); m.voussoirs(0, 1.95, .66, .66, P, [LOOK.sandstoneDark, LOOK.sandstone], {wide: .26, thick: .03});
  m.paint(tinted(LOOK.darkwood, '#4f7f86')).box(-.68, .68, .3, 2.7, 3.35, 3.4, FRONT);
  if (near) { m.paint(LOOK.iron); m.box(-.008, .008, .3, 2.65, 3.4, 3.408); for (const v of [.7, 1.9]) for (const k of [-1, 1]) m.box(Math.min(.1 * k, .6 * k), Math.max(.1 * k, .6 * k), v, v + .06, 3.4, 3.415); m.box(.06, .1, 1.25, 1.45, 3.4, 3.46); }
  m.paint(LOOK.granite).stairs(-1.5, 1.5, 0, .3, 3.4, 4.6, 2);
  m.paint(LOOK.iron).beam([0, 3.1, P], [0, 3.1, P + .5], .05); m.glow('#ffd9a0').ball(0, 2.93, P + .48, .13, 8); m.lamp(0, 5, 9, 1);
  m.lift(m.door(0, .3, P, 0, 1), m.door(0, GALLERY + .32, 1.85, 0, .72));

  // The gallery on its corbels.
  m.sky(GALLERY - 3, 3);
  const g = GALLERY, top = g + .32;
  m.paint(LOOK.sandstone).lathe(0, 0, [[radius(g - .6), g - .75], [2.35, g - .55], [2.4, g - .4], [2.7, g - .3], [2.75, g - .12], [3.5, g], [3.55, g + .24], [3.45, top]], n);
  if (near) for (let k = 0; k < 20; k++) m.within(0, g - .95, 0, k / 20 * TAU, () => { m.box(-.11, .11, 0, .3, 1.9, 2.35); m.box(-.11, .11, .3, .62, 1.9, 2.85); m.box(-.11, .11, .62, .95, 1.9, 3.3); });
  m.paint(LOOK.slabs).floor(ngon(n, 3.45), top);
  m.post(0, 0, 3.5, g - .2, top); m.post(0, 0, 1.72, top, g + 6);
  m.rail(ngon(near ? 20 : 10, 3.36), top, {closed: true, fill: CUT.iron, tall: 2, every: 1});
  m.pool(0, top + .02, 0, 3.4, .5);
  // The lantern: a low wall, glass between slanting bars, a red dome.
  m.sky(g - 3, 3).paint(LOOK.white).lathe(0, 0, [[1.72, top], [1.72, g + 1.35], [1.82, g + 1.4], [1.82, g + 1.5], [1.6, g + 1.5]], n);
  m.paint(tinted(LOOK.darkwood, '#4f7f86')); m.box(-.42, .42, top, top + 1.02, 1.6, 1.76);
  m.paint(LOOK.iron); const bars = 12, y0 = g + 1.5, y1 = g + 4.1, R1 = 1.58, on = (a, v) => [Math.sin(a / bars * TAU) * R1, v, Math.cos(a / bars * TAU) * R1];
  for (let k = 0; k < bars; k++) { m.beam(on(k, y0), on(k + 1, y1), .045, .045, false); m.beam(on(k + 1, y0), on(k, y1), .045, .045, false); }
  m.pipe(ngon(near ? 24 : 12, R1).map(([a, b]) => [a, (y0 + y1) / 2, b]), .03, 5, true);
  m.out.cut.paint(CUT.glass, [.72, .82, .84]); const ring = ngon(12, R1 - .02), c = m.out.cut;
  ring.forEach((p, i) => { const q = ring[(i + 1) % 12], k = 1 / R1; c.quad(c.put(p[0], y0, p[1], p[0] * k, 0, p[1] * k, .2, 0), c.put(q[0], y0, q[1], q[0] * k, 0, q[1] * k, .9, 0), c.put(q[0], y1, q[1], q[0] * k, 0, q[1] * k, .9, 1), c.put(p[0], y1, p[1], p[0] * k, 0, p[1] * k, .2, 1)); });
  m.paint(tinted(LOOK.steel, '#a8432f')).lathe(0, 0, [[1.5, y1 - .02], [1.95, y1], [1.98, y1 + .12], [1.7, y1 + .2]], n);
  m.lathe(0, 0, [[1.72, y1 + .2], [1.6, y1 + .65], [1.25, y1 + 1.1], [.7, y1 + 1.42], [.25, y1 + 1.55]], n, {smooth: true});
  m.lathe(0, 0, [[.25, y1 + 1.5], [.25, y1 + 1.85], [.36, y1 + 1.9], [.36, y1 + 1.98], [.02, y1 + 2.2]], near ? 14 : 8); m.paint(LOOK.iron).beam([0, y1 + 2.1, 0], [0, y1 + 3.6, 0], .035);

  // What turns: the lens with its lamp.
  m.part('lens', () => {
    m.glow('#fff1cf').lathe(0, 0, [[.05, -.55], [.4, -.4], [.52, 0], [.4, .4], [.05, .55]], 14, {smooth: true});
    m.paint(LOOK.bronze); for (const v of [-.62, .56]) m.lathe(0, 0, [[.02, v], [.56, v], [.56, v + .06], [.02, v + .06]], 14); m.lathe(0, 0, [[.3, -1.35], [.2, -1.2], [.2, -.62]], 10);
    for (let k = 0; k < 4; k++) m.within(0, 0, 0, (k + .5) / 4 * TAU, () => m.box(-.03, .03, -.6, .6, .5, .58));
  });
}

/** The mole that ties it to the land: a stone road between two low walls, boulders along both sides, lamps on the walls. */
function causeway(m, {long, half, edge, off}) {
  const {near} = m, rng = random(23), a = 4.2, b = 6.5 + long, H = .5; m.sky(-1, 3);
  m.bump(-half, half, -1, 0, a, 7); m.paint(LOOK.slabs); for (let i = 0; i < 6; i++) { const c = a + (b - a) * i / 6, d = a + (b - a) * (i + 1) / 6; m.floor([[-half, c], [half, c], [half, d], [-half, d]], -.004); }
  m.within(0, 0, b, Math.PI, () => ramp(m, half, edge, off, LOOK.slabs)); // over the edge stone of the quay
  for (const s of [-1, 1]) {
    const u0 = s * half, u1 = s * (half + .5), lo = Math.min(u0, u1), hi = Math.max(u0, u1); m.paint(LOOK.limestone, .95).box(lo, hi, -2.4, H - .1, 5.2, b - 2, ON & ~TOP); m.paint(LOOK.limestone).box(lo - .05, hi + .05, H - .1, H, 5.15, b - 1.95, ON | BOTTOM); m.bump(lo, hi, -3, 1.35, 5.2, b - 2);
    for (let w = 10; w < b - 6; w += 12.3) for (const k of [-.45, .45]) m.seat(s * (half + .2), H, w + k, -s * Math.PI / 2, 'ledge');
    const n = Math.round(long / (near ? 2.3 : 4.2)); for (let i = 0; i < n; i++) { const w = 8 + (b - 12) * (i + rng() * .8) / n, size = (near ? .75 : 1.3) + rng() * .9; m.paint(LOOK.rock, .72 + rng() * .36).rock(s * (half + 1.1 + rng() * 1.5), -1.95 + rng() * .5, w, size, i * 37 + s); }
    for (let w = 16 + (s > 0 ? 12 : 0); w < b - 6; w += 24) { m.paint(LOOK.iron).lathe(s * (half + .25), w, [[.12, H], [.09, H + .1], [.045, H + .3], [.04, H + 2.9]], near ? 10 : 4); m.glow('#ffd9a0').lathe(s * (half + .25), w, [[.06, H + 2.9], [.15, H + 3.0], [.17, H + 3.24], [.05, H + 3.34]], near ? 12 : 5); m.pool(s * 2.4, .006, w, 5, .5, half); m.lamp(s * 2.4, w, 9, .7); }
  }
}

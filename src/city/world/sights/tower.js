// Sky Tower, the highest building of the town: a low hall of stone and glass, above it a slender tower in three steps, on top a terrace
// under a crown of steel ribs. The lift goes from the lobby door to the terrace.
import {BACK, BOTTOM, CUT, FRONT, LEFT, LOOK, ON, RIGHT, TAU, TOP, tinted} from './mason.js';

const HALL = 9.5, FLOOR = 3.8, STEPS = [[15, 14], [13.6, 14], [12.2, 12]], ROOF = HALL + FLOOR * 40, FACE = 17; // hall height, one floor, [half width, floors], terrace, front of the hall
const PALE = tinted(LOOK.concrete, '#e9e4da'), FIN = tinted(LOOK.steel, '#dfe5e6'), STONE = tinted(LOOK.limestone, '#e6dcc8'), DARK = tinted(LOOK.steel, '#39454a');

/** A square with round corners, [[u, w], ...] going round; four straight sides and four pieces at each corner. */
export function plan(half, r = 5.5, n = 4) {
  const out = [], q = half - r; for (const [k, [cu, cw]] of [[q, q], [q, -q], [-q, -q], [-q, q]].entries()) for (let i = 0; i <= n; i++) { const a = (k + i / n) * TAU / 4; out.push([cu + Math.sin(a) * r, cw + Math.cos(a) * r]); }
  return out;
}
/** Calls make(length, i) for each side of an outline, u running along it from the left as one looks at it, w outwards. */
function eachSide(m, points, make) { points.forEach((a, i) => { const b = points[(i + 1) % points.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); m.within(a[0], 0, a[1], Math.atan2(a[1] - b[1], b[0] - a[0]), () => make(l, i)); }); }

export function buildTower(m) {
  const {near} = m; m.sky(0, 10);
  hall(m); plaza(m);
  let v = HALL;
  STEPS.forEach(([half, floors], step) => {
    const outline = plan(half), top = v + floors * FLOOR; m.stand(outline, step ? v - .5 : 0, step === 2 ? ROOF : top);
    m.sky(v - 20, 20);
    eachSide(m, outline, (l, i) => {
      const long = l > 4, bays = long ? Math.round(l / 2.1) : 1;
      m.facade('curtain', DARK, 11 + step * 5).wall(0, v, l, top, 0, [i * 12, 0, i * 12 + bays, floors]);
      m.paint(FIN); const wide = near ? .14 : .2;
      if (long) for (let k = 0; k <= bays; k += near ? 1 : 3) m.box(k * l / bays - wide / 2, k * l / bays + wide / 2, v, top + (step === 2 ? 0 : .9), 0, k % 3 ? .16 : .42, FRONT | LEFT | RIGHT);
      if (near) { m.paint(PALE); for (let f = 1; f <= floors; f++) m.box(0, l, v + f * FLOOR - .16, v + f * FLOOR + .1, 0, .1, FRONT | TOP | BOTTOM); }
      if (step < 2) m.paint(PALE).box(0, l, top, top + 1.05, -.25, .06, ON);
      // Two high floors for the machines, with slats, where the tower steps back.
      if (step) { m.paint(DARK).box(0, l, v - .1, v + .35, 0, .2, FRONT | TOP); }
    });
    m.sky(top - 6, 6).paint(LOOK.gravel).floor(outline, top);
    v = top;
  });
  terrace(m);
}

/** The hall at the foot: stone frames, tall glass, a roof over the door. */
function hall(m) {
  const {near} = m, U = 30, B = -23; m.bump(-U, U, 0, HALL, B, FACE - .5);
  const side = (a, b, w, n, door = 0) => { // door: half the width of a gap in the plinth
    const step = (b - a) / n; m.window('lobby', DARK, 20).wall(a, .5, b, HALL - 1.3, w - .7, [0, .02, n * 1.5, .98]);
    m.paint(STONE); m.box(a, b, HALL - 1.3, HALL, w - .7, w, FRONT | BOTTOM | LEFT | RIGHT); for (const [c, d] of door ? [[a, -door], [door, b]] : [[a, b]]) m.box(c, d, 0, .5, w - .7, w - .5, FRONT | TOP);
    for (let i = 0; i <= n; i++) { const u = a + i * step, k = i === 0 ? [0, .9] : i === n ? [-.9, 0] : [-.45, .45]; m.box(u + k[0], u + k[1], 0, HALL - 1.3, w - .7, w, FRONT | LEFT | RIGHT); }
    if (near) { m.paint(DARK); for (let i = 0; i < n; i++) { const u = a + (i + .5) * step; m.box(u - .04, u + .04, .5, HALL - 1.3, w - .7, w - .58, FRONT | LEFT | RIGHT); for (const v of [3.2, 5.8]) m.box(a + i * step + .4, a + (i + 1) * step - .4, v - .04, v + .04, w - .7, w - .6, FRONT | TOP | BOTTOM); } }
    if (near) { m.paint(LOOK.bronze).box(a, b, HALL - .32, HALL - .2, w, w + .05, FRONT | TOP | BOTTOM); }
  };
  side(-U, U, FACE, 11, 2.3); for (const s of [-1, 1]) { m.bump(s < 0 ? -U : 4, s < 0 ? -4 : U, 0, HALL, FACE - .8, FACE - .1); m.within(0, 0, 0, s * Math.PI / 2, () => side(s < 0 ? B : -FACE, s < 0 ? FACE : -B, U, 8)); } m.within(0, 0, 0, Math.PI, () => side(-U, U, -B, 11));
  for (let i = 0; i <= 11; i++) { const u = -U + i * 60 / 11; m.bump(u - .5, u + .5, 0, HALL, FACE - .7, FACE); }
  // A garden on its roof.
  const edge = [[-U, B], [U, B], [U, FACE], [-U, FACE]]; m.sky(HALL - 5, 5).paint(LOOK.gravel).floor(edge, HALL); m.paint(STONE); for (const [a, b, c, d] of [[-U, U, FACE - .35, FACE], [-U, U, B, B + .35], [-U, -U + .35, B, FACE], [U - .35, U, B, FACE]]) m.box(a, b, HALL, HALL + .9, c, d, ON);
  for (const s of [-1, 1]) { const a = Math.min(s * 18, s * 28.5), b = Math.max(s * 18, s * 28.5); m.paint(LOOK.concrete).box(a, b, HALL, HALL + .5, B + 2, FACE - 2, ON); m.paint(LOOK.hedge).box(a + .3, b - .3, HALL + .5, HALL + 1.1, B + 2.3, FACE - 2.3, ON); }
  m.sky(0, 10);
  // The door: a glass front between two bronze frames, a broad roof on slim posts before it.
  const w = FACE - .55; m.paint(LOOK.bronze); for (const u of [-3.1, -1.05, 1.05, 3.1]) m.box(u - .07, u + .07, 0, 3.3, w - .1, w + .12, FRONT | LEFT | RIGHT); m.box(-3.17, 3.17, 3.2, 3.45, w - .1, w + .16, ON | BOTTOM); m.bump(-3.3, 3.3, 0, 3.5, w - .6, w + .1);
  m.window('lobby', LOOK.bronze, 33); for (const [a, b] of [[-3.03, -1.12], [-.98, .98], [1.12, 3.03]]) m.wall(a, 0, b, 3.2, w, [(a + 3.03) / 2.4 + .1, .06, (b + 3.03) / 2.4 + .1, .5]);
  if (near) { m.paint(LOOK.bronze); m.box(-.03, .03, 0, 3.2, w, w + .05, FRONT | LEFT | RIGHT); for (const u of [-.16, .16, -2, 2]) m.box(u - .02, u + .02, .85, 1.75, w + .06, w + .1, ON | BOTTOM); }
  m.paint(PALE).box(-5.6, 5.6, 4.1, 4.4, FACE - .3, FACE + 5.4, ON); m.shaded(.75, () => m.paint(LOOK.wood).floor([[-5.6, FACE], [5.6, FACE], [5.6, FACE + 5.4], [-5.6, FACE + 5.4]], 4.1, {down: true, sky: .5})); m.paint(LOOK.bronze).box(-5.65, 5.65, 4.16, 4.34, FACE + 5.4, FACE + 5.46, ON | BOTTOM);
  m.glow('#ffe2b4'); for (const u of [-4, 0, 4]) for (const k of [1.6, 3.8]) m.box(u - .7, u + .7, 4.07, 4.1, FACE + k - .06, FACE + k + .06, BOTTOM | FRONT); for (const u of [-5, 5]) { m.paint(LOOK.bronze).lathe(u, FACE + 4.8, [[.11, 0], [.11, 4.1]], near ? 12 : 5); m.post(u, FACE + 4.8, .13, 0, 4.1); }
  m.lamp(0, FACE + 3, 11, 1.1, [1, .86, .66]); for (const u of [-24, -13, 13, 24]) m.lamp(u, FACE + 1.5, 9, .55, [1, .86, .66]);
  m.lift(m.door(0, 0, FACE - .5, 0, 1.3), m.door(0, ROOF, 4.6, 0, 1.3));
  m.foot(edge, 0, 1);
}

/** Before the hall: benches between long beds. */
function plaza(m) {
  for (const s of [-1, 1]) for (const k of [0, 1]) { const c = s * (13.5 + k * 11); m.paint(STONE).block(c - 3.6, c + 3.6, 0, .5, FACE + 5.4, FACE + 7.4, ON); m.paint(LOOK.hedge).box(c - 3.35, c + 3.35, .5, 1.05, FACE + 5.65, FACE + 7.15, ON); m.bump(c - 3.35, c + 3.35, .5, 1.05, FACE + 5.65, FACE + 7.15); for (const e of [-1.7, 1.7]) m.bench(c + e, FACE + 4.7, 2.2, Math.PI, {leg: LOOK.concrete, top: LOOK.wood}); }
}

/** The terrace: a wooden floor, glass all round, benches, telescopes, and the crown that carries the mast. */
function terrace(m) {
  const {near} = m, [[half]] = STEPS.slice(2), edge = plan(half - .3), v = ROOF; m.sky(v - 6, 6);
  m.paint(LOOK.deck).floor(plan(half - .35), v + .004); m.paint(PALE); eachSide(m, plan(half + .15), l => m.box(0, l, v - .5, v + .12, -.45, 0, ON | BOTTOM)); // the rim
  m.rail(edge, v, {high: 1.28, fill: CUT.glass, colour: LOOK.chrome, cut: '#cfe3e4', tall: 2.4, every: 2.1, closed: true, post: .05, top: .08});
  if (near) { m.glow('#ffd9a0'); eachSide(m, plan(half - .5), l => m.box(0, l, v + .02, v + .06, -.03, 0, FRONT | BACK | TOP)); }
  // The lift house in the middle.
  const C = 3.3, H = 3.6; m.bump(-C, C, v - 1, v + H, -C, C); m.paint(LOOK.slats).box(-C, C, v, v + H, -C, C, ON); m.paint(PALE).box(-C - .7, C + .7, v + H, v + H + .28, -C - .7, C + 1.6, ON | BOTTOM);
  m.paint(LOOK.chrome).box(-1.15, 1.15, v, v + 2.5, C, C + .06, ON); m.paint(LOOK.steel, .8); for (const s of [-1, 1]) m.box(Math.min(s * .01, s * 1), Math.max(s * .01, s * 1), v + .02, v + 2.35, C + .06, C + .08, FRONT | LEFT | RIGHT); m.glow('#ffd9a0').box(-.5, .5, v + 2.62, v + 2.7, C, C + .05, ON | BOTTOM); m.glow('#ffe2b4').box(-2.5, 2.5, v + H - .03, v + H, C + .9, C + 1, BOTTOM | FRONT);
  for (const [u, w] of [[0, 7], [0, -7.5], [7.5, 0], [-7.5, 0], [7, 7], [-7, 7], [7, -7], [-7, -7]]) m.pool(u, v + .02, w, 5, .3);
  // Benches that look out over the town, beds in the corners of the lift house.
  for (let k = 0; k < 4; k++) m.within(0, v, 0, k * Math.PI / 2, () => {
    if (k) m.bench(0, C + 1.5, 3, 0, {leg: LOOK.steel}); else for (const u of [-3.4, 3.4]) m.bench(u, C + 3.2, 2.2, 0, {leg: LOOK.steel});
    m.within(C + 1.3, 0, C + 1.3, 0, () => { m.paint(STONE).block(-.9, .9, 0, .55, -.9, .9, ON); m.paint(LOOK.hedge); if (near) m.ball(0, 1.15, 0, .82, 12); else m.box(-.6, .6, .5, 1.8, -.6, .6, ON); m.post(0, 0, .7, .5, 1.7); });
    for (const u of [-3.2, 3.2]) telescope(m, u, half - 1.05);
  });
  // The crown: eight ribs that lean together and hold the mast.
  const top = v + 27; m.paint(FIN); for (const [a, b] of plan(half - .02, 5.5, 1)) m.beam([a, v - 3, b], [a * .16, top, b * .16], near ? .3 : .42, .5);
  for (const [y, k] of [[9.5, .7], [17.5, .47], [24.5, .24]]) { const ring = plan((half - .02) * k, 5.5 * k, 2).map(([a, b]) => [a, v + y, b]); ring.forEach((p, i) => m.beam(p, ring[(i + 1) % ring.length], .16, .2, false)); }
  m.paint(LOOK.chrome).lathe(0, 0, [[1.5, top - 1.5], [1.9, top], [1.9, top + .5], [.5, top + 2.2], [.42, top + 9], [.2, top + 9.4], [.12, top + 17], [.03, top + 17.5]], near ? 16 : 6);
  m.glow('#ff3a22').ball(0, top + 17.6, 0, .32, 8); m.ball(0, top + 9.4, 0.4, .22, 6); m.glow('#ffd9a0').lathe(0, 0, [[1.95, top + .1], [1.95, top + .4]], near ? 16 : 6);
}
/** A telescope on a post, as on viewpoints everywhere, looking along w. */
export function telescope(m, u, w) {
  m.within(u, 0, w, 0, () => {
    m.post(0, 0, .2, 0, 1.4); m.scope(1.44, .75, 1.3); if (!m.near) { m.paint(LOOK.steel).box(-.08, .08, 0, 1.2, -.08, .08, ON); m.box(-.12, .12, 1.15, 1.45, -.3, .3, ON | BOTTOM); return; }
    m.paint(LOOK.iron).lathe(0, 0, [[.2, 0], [.2, .05], [.07, .1], [.06, 1.05], [.1, 1.1]], 14); m.paint(tinted(LOOK.steel, '#2f6f78')).box(-.05, .05, 1.08, 1.3, -.05, .05, ON);
    m.beam([0, 1.36, -.24], [0, 1.42, .22], .26, .2); m.paint(LOOK.chrome); for (const s of [-.07, .07]) { m.pipe([[s, 1.42, .2], [s, 1.43, .34]], .055, 12); m.pipe([[s, 1.35, -.24], [s, 1.345, -.32]], .035, 10); }
  });
}

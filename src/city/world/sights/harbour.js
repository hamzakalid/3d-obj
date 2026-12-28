// The harbour: an office with a look-out, a boathouse with rails down to the quay, a small crane, cargo, bollards, and the four wooden docks.
import {BACK, BOTTOM, FRONT, LEFT, LOOK, ON, RIGHT, TAU, TOP, random, tinted} from './mason.js';
import {deck, ramp} from './deck.js';

const WHITE = tinted(LOOK.lime, '#f3ecdd'), BLUE = tinted(LOOK.steel, '#2d5f7c'), PINE = tinted(LOOK.deck, '#a98768'), PALE = tinted(LOOK.deck, '#e2cba6'), RED = tinted(LOOK.steel, '#a8402f'), TILES = LOOK.tiles;

export function buildHarbour(m, {deep, docks}) {
  const quay = deep / 2; m.sky(0, 8);
  // Paved from the pavement at the street to the edge of the quay, with a rim of flat stone.
  const paved = [[-20, -12.2], [-20, quay - 1.6], [21, quay - 1.6], [21, -14.6], [-8, -14.6]]; m.paint(LOOK.cobbles).floor(paved, .02); m.s.sheet([-9.6, .055, -18.2], [-9.6, .02, -14.6], [-4.4, .02, -14.6], [-4.4, .055, -18.2]); m.paint(LOOK.granite); // the ground rises a little towards the crossing
  for (const [a, b] of [[-20, -19.7], [20.7, 21]]) m.floor([[a, -12.2], [a, quay - 1.6], [b, quay - 1.6], [b, -12.2]], .028);
  office(m); boathouse(m, quay); yard(m, quay);
  // The plan's ground goes on past the end of a dock in a half circle, so the boards do too.
  for (const {from, to, half, edge} of docks) m.abroad(from[0], from[1], Math.atan2(to[0] - from[0], to[1] - from[1]), () => { const long = Math.hypot(to[0] - from[0], to[1] - from[1]) + half; m.bump(-half, half, -.3, .004, long - half - .5, long); deck(m, {to: long, half, every: 4.8, above: {each: 2, high: 1}}); ramp(m, half, edge); for (let w = 6; w < long; w += 14.4) m.pool(0, .012, w, 3.6, .35, half); for (let w = 9.6; w < long; w += 19.2) { m.paint(BLUE); m.block(half - .34, half - .1, 0, .95, w - .13, w + .13, ON); m.glow('#ffe2b4').box(half - .345, half - .095, .74, .86, w - .135, w + .135, FRONT | BACK | LEFT | RIGHT); } });
}

/** The office of the harbour master: two floors, a red roof, a glazed look-out on top. */
function office(m) {
  const {near} = m, A = 4.8, B = 3.6, F = 3.2, H = 6.5;
  m.within(-13, 0, -5.5, 0, () => {
    m.bump(-A, A, -.5, H + 3, -B, B); m.foot([[-A, -B], [A, -B], [A, B], [-A, B]], .02, .8);
    const face = (half, w, list, door) => {
      m.paint(WHITE).pierced(-half, half, 0, F, w - .3, w, list.map(u => ({u, half: door === u ? .62 : .55, sill: door === u ? .16 : .95, spring: door === u ? 2.35 : 2.25, rise: door === u ? 0 : 0})), {back: false}); m.pierced(-half, half, F, H, w - .3, w, list.map(u => ({u, half: .55, sill: .9, spring: 2.2})), {back: false});
      for (const u of list) for (const v of [0, F]) { const isDoor = v === 0 && door === u; if (isDoor) { m.paint(BLUE).box(u - .62, u + .62, .16, 2.35, w - .2, w - .16, FRONT); if (near) { m.window('dark', BLUE, 3).wall(u - .36, 1.2, u + .36, 2.1, w - .15, [.1, .3, .9, .7]); m.paint(LOOK.chrome).box(u + .42, u + .54, 1.08, 1.12, w - .16, w - .1, ON | BOTTOM); } m.paint(LOOK.granite).stairs(u - .95, u + .95, 0, .16, w - .2, w + .7, 1); continue; }
        const v0 = v + (v ? .9 : .95), v1 = v + (v ? 2.2 : 2.25); m.window('sash', LOOK.white, 9 + Math.round(u * 3)).wall(u - .55, v0, u + .55, v1, w - .22, [.12, .18, .88, .8]); m.paint(LOOK.granite).box(u - .66, u + .66, v0 - .1, v0, w - .1, w + .1, ON | BOTTOM);
        if (near) { m.paint(BLUE); for (const s of [-1, 1]) { const a = u + s * .57, b = u + s * 1.03; m.box(Math.min(a, b), Math.max(a, b), v0, v1, w, w + .045, FRONT | LEFT | RIGHT | TOP | BOTTOM); m.paint(BLUE, .8); for (let k = 0; k < 8; k++) m.box(Math.min(a, b) + .05, Math.max(a, b) - .05, v0 + .08 + k * .145, v0 + .12 + k * .145, w + .045, w + .055, FRONT | BOTTOM); m.paint(BLUE); } } }
      if (near) m.paint(LOOK.granite).box(-half - .03, half + .03, 0, .45, w, w + .05, FRONT | TOP);
    };
    face(A, B, [-3, 0, 3], 0); m.within(0, 0, 0, Math.PI, () => face(A, B, [-3, 0, 3], null)); for (const s of [-1, 1]) m.within(0, 0, 0, s * Math.PI / 2, () => face(B, A, [-1.6, 1.6], null));
    // The roof with four slopes and the look-out.
    const o = .55, y = H, r = 1.75, z = y + 1.55; m.paint(LOOK.white).box(-A - o, A + o, y - .14, y + .04, -B - o, B + o, FRONT | BACK | LEFT | RIGHT | BOTTOM); m.paint(TILES);
    m.s.sheet([-A - o, y + .04, B + o], [A + o, y + .04, B + o], [r, z, r], [-r, z, r]); m.s.sheet([A + o, y + .04, -B - o], [-A - o, y + .04, -B - o], [-r, z, -r], [r, z, -r]); m.s.sheet([A + o, y + .04, B + o], [A + o, y + .04, -B - o], [r, z, -r], [r, z, r]); m.s.sheet([-A - o, y + .04, -B - o], [-A - o, y + .04, B + o], [-r, z, r], [-r, z, -r]);
    const q = r - .15; m.around(4, 0, 0, () => { m.paint(WHITE).wall(-q, y + .9, q, z + .55, q); m.window('lobby', LOOK.white, 21).wall(-q + .1, z + .55, q - .1, z + 1.65, q - .05, [.05, .3, 1.45, .75]); m.paint(LOOK.white); for (const u of [-q, 0, q]) m.box(u - .06, u + .06, z + .55, z + 1.65, q - .08, q + .03, FRONT | LEFT | RIGHT); m.box(-q - .1, q + .1, z + 1.65, z + 1.8, q - .1, q + .35, FRONT | TOP | BOTTOM); m.paint(TILES); m.s.sheet([-q - .4, z + 1.78, q + .4], [q + .4, z + 1.78, q + .4], [0, z + 2.6, 0], [0, z + 2.6, 0]); });
    m.paint(LOOK.steel); m.pipe([[0, z + 2.5, 0], [0, z + 5.4, 0]], .04, near ? 8 : 4); m.within(0, 0, 0, .7, () => { m.beam([-.42, z + 3.3, 0], [.4, z + 3.3, 0], .03); m.sheet([[.4, z + 3.18], [.66, z + 3.3], [.4, z + 3.42]], .008); m.sheet([[-.72, z + 3.14], [-.38, z + 3.24], [-.38, z + 3.36], [-.72, z + 3.46]], .008); m.within(0, 0, 0, Math.PI, () => { m.sheet([[-.66, z + 3.3], [-.4, z + 3.18], [-.4, z + 3.42]], .008); m.sheet([[.38, z + 3.24], [.72, z + 3.14], [.72, z + 3.46], [.38, z + 3.36]], .008); }); }); m.pipe([[.5, z + 2.1, -.3], [.5, z + 4.1, -.3]], .015, 4); m.glow('#ff4a2a').ball(0, z + 5.45, 0, .08, 6);
    m.bench(-2.3, B + .55, 1.9, 0, {leg: LOOK.steel}); m.bench(2.3, B + .55, 1.9, 0, {leg: LOOK.steel}); m.paint(LOOK.iron).beam([0, 2.75, B], [0, 2.75, B + .4], .05); m.glow('#ffd9a0').ball(0, 2.62, B + .38, .12, 8); m.lamp(0, B + 1.6, 9, 1); m.lamp(0, -B - 2, 7, .5);
  });
}

/** Where boats are kept and mended: dark wood, a wide door, a boat on its trolley on the rails to the quay. */
function boathouse(m, quay) {
  const {near} = m, A = 4.2, B0 = -9, B1 = 3.5, H = 3.7, TOPV = 6;
  m.within(15.5, 0, 0, 0, () => {
    m.bump(-A, A, -.5, TOPV, B0, B1 - .1); m.foot([[-A, B0], [A, B0], [A, B1], [-A, B1]], .02, .8);
    const gable = (w, holes) => { m.paint(PINE).pierced(-A, A, 0, H, w - .25, w, holes, {back: false}); m.sheet([[-A, H], [A, H], [0, TOPV]], w); if (near) { m.paint(PINE, .82); for (let u = -A + .1; u < A; u += .28) { const top = H + (TOPV - H) * (1 - Math.abs(u) / A), hole = holes.find(h => Math.abs(u - h.u) < h.half + .02); m.box(u - .025, u + .025, hole ? hole.spring + .02 : .2, top - .06, w, w + .018, FRONT | LEFT | RIGHT); } } };
    gable(B1, [{u: 0, half: 2.3, spring: 3.1}]); m.within(0, 0, 0, Math.PI, () => gable(-B0, [])); for (const s of [-1, 1]) m.within(0, 0, 0, s * Math.PI / 2, () => { const [a, b] = s < 0 ? [B0, B1] : [-B1, -B0]; m.paint(PINE).pierced(a, b, 0, H, A - .2, A, [.2, .5, .8].map(t => ({u: a + (b - a) * t, half: .7, sill: 1.5, spring: 2.6})), {back: false}); for (const t of [.2, .5, .8]) { const u = a + (b - a) * t; m.window('loft', LOOK.white, 5).wall(u - .7, 1.5, u + .7, 2.6, A - .14, [.1, .3, .9, .7]); if (near) { m.paint(LOOK.white); m.box(u - .8, u + .8, 1.4, 1.5, A - .02, A + .08, ON | BOTTOM); m.box(u - .8, u + .8, 2.6, 2.7, A - .02, A + .06, ON | BOTTOM); for (const k of [-.75, .75]) m.box(u + k - .05, u + k + .05, 1.5, 2.6, A - .02, A + .05, FRONT | LEFT | RIGHT); } } });
    // Stone below, white trim, the open door with darkness in it.
    m.paint(LOOK.limestone, .85); m.box(-A - .04, -2.3, 0, .5, B1 - .1, B1 + .05, ON); m.box(2.3, A + .04, 0, .5, B1 - .1, B1 + .05, ON); for (const s of [-1, 1]) m.box(s < 0 ? -A - .05 : A, s < 0 ? -A : A + .05, 0, .5, B0, B1, LEFT | RIGHT | TOP);
    m.paint(LOOK.white); for (const s of [-1, 1]) m.box(s * 2.4 - .1, s * 2.4 + .1, 0, 3.2, B1, B1 + .06, FRONT | LEFT | RIGHT); m.box(-2.5, 2.5, 3.1, 3.3, B1, B1 + .06, ON | BOTTOM);
    m.shaded(.3, () => { m.paint(PINE, .6).box(-2.3, 2.3, 0, 3.1, B1 - .3, B1 - .24, FRONT); }); m.paint(BLUE); for (const s of [-1, 1]) { m.box(Math.min(s * .02, s * 2.28), Math.max(s * .02, s * 2.28), .05, 3.05, B1 - .24, B1 - .16, FRONT | LEFT | RIGHT); if (near) { m.paint(LOOK.white); m.beam([s * .15, .2, B1 - .14], [s * 2.15, 2.9, B1 - .14], .03, .14, false); m.box(Math.min(s * .02, s * 2.28), Math.max(s * .02, s * 2.28), 1.5, 1.66, B1 - .16, B1 - .12, FRONT | TOP | BOTTOM); m.paint(BLUE); } }
    // Roof of old tin.
    const o = .5, y = H - o * (TOPV - H) / A; for (const s of [1, -1]) { m.paint(LOOK.tin); const c = s > 0 ? [[A + o, y + .1, B1 + o], [A + o, y + .1, B0 - o], [0, TOPV + .1, B0 - o], [0, TOPV + .1, B1 + o]] : [[-A - o, y + .1, B0 - o], [-A - o, y + .1, B1 + o], [0, TOPV + .1, B1 + o], [0, TOPV + .1, B0 - o]]; m.s.sheet(...c); m.shaded(.5, () => m.s.sheet(...c.map(([a, b, d]) => [a, b - .08, d]).reverse())); m.paint(LOOK.white); for (const w of [B1 + o, B0 - o]) m.beam([s * (A + o), y + .04, w], [0, TOPV + .04, w], .05, .16); if (near) { m.paint(LOOK.steel, .5); for (let w = B0; w < B1 + .3; w += .7) m.beam([s * (A + o), y + .12, w], [0, TOPV + .12, w], .04, .04, false); } }
    m.paint(LOOK.iron).beam([0, 3.75, B1], [0, 3.75, B1 + .7], .05); m.glow('#ffd9a0').lathe(0, B1 + .68, [[.05, 3.4], [.16, 3.48], [.05, 3.72]], 8); m.lamp(0, B1 + 2.5, 10, .95);
    // Rails to the edge of the quay, and the trolley with a boat on it.
    m.paint(LOOK.iron); for (const u of [-.8, .8]) m.box(u - .04, u + .04, 0, .05, B1, quay - .6, ON);
    m.within(0, 0, B1 + 3.9, 0, () => { m.bump(-.85, .85, 0, 1.25, -2.4, 2.4); m.paint(LOOK.iron); for (const w of [-1.2, 1.2]) { m.box(-.95, .95, .22, .34, w - .08, w + .08, ON | BOTTOM); for (const u of [-.8, .8]) { m.within(u, .16, w, Math.PI / 2, () => m.pipe([[0, 0, -.04], [0, 0, .04]].map(([a, b, c]) => [a, b, c]), .13, near ? 12 : 6)); m.beam([u * .9, .3, w], [u * .98, .78, w], .07); } } m.beam([0, .28, -1.3], [0, .28, 1.3], .1); m.within(0, .36, 0, 0, () => hull(m, 2.35, .86, .78)); });
  });
}
/** An open rowing boat, its keel at 0, along w. */
function hull(m, half, wide, high) {
  const n = m.near ? 16 : 6, k = m.near ? 6 : 3, side = (a, b, s, inside) => { const w = (a * 2 - 1) * half, t = Math.abs(a * 2 - 1) ** (a > .5 ? 2.6 : 4), r = wide * (1 - t) + .03, q = Math.sin(b * Math.PI / 2) ** .6; return [s * (r - (inside ? .04 : 0)) * q, high * (b ** 1.5) * (1 + .22 * t) + (inside ? .05 : 0) + .1 * t * (1 - b), w]; };
  for (const s of [-1, 1]) for (const inside of [false, true]) { m.paint(inside ? LOOK.wood : tinted(LOOK.steel, '#e8e4d8')); m.grid(n, k, (a, b) => side((s > 0) !== inside ? 1 - a : a, b, s, inside), (a, b) => [a * half * 2, b * 1.2]); }
  m.paint(RED); for (const s of [-1, 1]) for (let i = 0; i < n; i++) m.beam(side(i / n, 1, s), side((i + 1) / n, 1, s), .06, .07, false);
  m.paint(LOOK.wood); for (const w of [-.95, .15, 1.15]) { const r = wide * (1 - Math.abs(w / half) ** 3) * .93; m.box(-r, r, high * .62, high * .67, w - .13, w + .13, ON | BOTTOM); }
}

/** On the quay: a crane, boxes, barrels, nets, posts for ropes. */
function yard(m, quay) {
  const {near} = m, rng = random(5);
  m.within(1.5, 0, quay - 2.2, 0, () => { // the crane
    m.block(-.8, .8, -.3, .35, -.8, .8, ON); m.paint(LOOK.concrete).box(-.8, .8, 0, .35, -.8, .8, ON); m.post(0, 0, .3, 0, 5.2); m.paint(BLUE).lathe(0, 0, [[.3, .35], [.22, .6], [.2, 4.7], [.3, 4.9], [.3, 5.1]], near ? 16 : 6); m.beam([0, 5, -1.1], [0, 5.5, 4.6], .22, .3); m.beam([0, 2.9, .1], [0, 5.15, 2.4], .14); m.box(-.4, .4, 4.6, 5.3, -1.5, -.8, ON | BOTTOM);
    m.paint(LOOK.iron); m.beam([0, 5.4, 4.5], [0, 2.8, 4.5], .025, .025, false); m.box(-.1, .1, 2.6, 2.85, 4.4, 4.6, ON | BOTTOM); m.pipe([[0, 2.62, 4.5], [0, 2.4, 4.5], [0, 2.3, 4.58], [0, 2.33, 4.68]], .025, near ? 8 : 4);
  });
  const crate = (u, v, w, a, s, look) => m.within(u, v, w, a, () => { m.bump(-s, s, 0, s * 1.7, -s, s); m.paint(look).box(-s, s, 0, s * 1.7, -s, s, ON); if (near) { m.paint(look, .8); m.around(4, 0, 0, () => { for (const x of [-s + .06, s - .06]) m.box(x - .06, x + .06, 0, s * 1.7, s, s + .025, FRONT | LEFT | RIGHT); for (const y of [.06, s * 1.7 - .06]) m.box(-s + .12, s - .12, y - .06, y + .06, s, s + .02, FRONT | TOP | BOTTOM); }); } });
  for (const [u, w, n] of [[6.2, quay - 3.4, 4], [-3.4, 2, 3]]) { for (let i = 0; i < n; i++) crate(u + (i % 2) * 1.35 + rng() * .1, 0, w - Math.floor(i / 2) * 1.35, (rng() - .5) * .2, .55 + rng() * .08, i % 3 ? PALE : PINE); crate(u + .3, 1.02, w - .2, .3, .42, PINE); }
  for (let i = 0; i < 5; i++) { const u = -6 - (i % 3) * .72, w = quay - 3 - Math.floor(i / 3) * .7; m.post(u, w, .32, 0, .9); m.paint(i % 2 ? BLUE : RED).lathe(u, w, [[.29, 0], [.29, .28], [.31, .3], [.31, .33], [.29, .35], [.29, .58], [.31, .6], [.31, .63], [.29, .65], [.29, .88], [.26, .9]], near ? 18 : 7); m.floor(Array.from({length: 12}, (_, k) => [u + Math.sin(k / 12 * TAU) * .27, w + Math.cos(k / 12 * TAU) * .27]), .87); }
  // Heaps of net with floats.
  for (const [u, w] of [[9.6, quay - 2.6], [-9.4, quay - 2.4]]) { m.bump(u - .8, u + .8, 0, .4, w - .6, w + .6); m.paint(tinted(LOOK.canvas, '#4f7a6c')).lathe(u, w, [[1.05, -.02], [.95, .14], [.6, .36], [.2, .46], [.02, .47]], near ? 22 : 8, {smooth: true, wave: a => 1 + .1 * Math.sin(a * TAU * 3) + .06 * Math.sin(a * TAU * 7)}); m.paint(tinted(LOOK.steel, '#e58a3a')); for (let i = 0; i < 7; i++) { const a = rng() * TAU, r = .35 + rng() * .45; m.ball(u + Math.sin(a) * r, .4 - r * .28, w + Math.cos(a) * r, .085, near ? 10 : 6); } }
  // Bollards, and a low beam along the edge.
  for (let u = -25.5; u <= 26; u += 8.5) { m.post(u, quay - .75, .24, 0, .62); m.paint(LOOK.iron).lathe(u, quay - .75, [[.26, 0], [.26, .05], [.16, .1], [.15, .38], [.25, .46], [.25, .56], [.12, .62]], near ? 18 : 6); }
  m.paint(tinted(LOOK.steel, '#d9b23a')); for (const [a, b] of [[-26.5, 12.6], [18.4, 26.5]]) m.block(a, b, 0, .2, quay - .28, quay - .04, ON | BOTTOM);
  m.lamp(4, quay - 4, 10, .7); m.lamp(-8, quay - 3, 9, .6);
}

// The Big Wheel: two rims on thin spokes, eighteen round cabins that always hang upright, four legs, a raised deck to get on.
// All of it follows from the time that everybody shares, so all players see the same cabin at the bottom.
import {BACK, BOTTOM, FRONT, LEFT, LOOK, ON, RIGHT, TAU, TOP, ngon, tinted} from './mason.js';

export const COUNT = 18, PERIOD = 162, AXLE = 20.6, RADIUS = 17.4, HANG = 2.3, DECK = .88; // cabins, seconds a turn, heights and radius in metres; HANG: from the hook of a cabin down to its floor
const WHITE = tinted(LOOK.steel, '#eef0ee'), BLUE = tinted(LOOK.steel, '#2b6777'), GAP = 1.45; // GAP: half the distance between the two rims

/** What the rest of the game asks: where cabins are at a time. site: {at, turn, y}. */
export function wheelAt({at: [x, z], turn, y}) {
  const c = Math.cos(turn), s = Math.sin(turn), angle = (i, time) => (i / COUNT + time / PERIOD) % 1 * TAU, place = (u, v, w) => ({x: x + c * u + s * w, y: y + v, z: z - s * u + c * w});
  return {
    count: COUNT, period: PERIOD, deck: {at: place(0, DECK, 3.4), heading: turn},
    seats: [[-.6, -.27, 1], [-.6, .27, 1], [.6, -.27, -1], [.6, .27, -1]].map(([u, w, side]) => ({at: [u, .45, w], heading: side * Math.PI / 2})),
    angle: time => time / PERIOD % 1 * TAU,
    cabin: (i, time) => { const a = angle(i, time); return {at: place(Math.sin(a) * RADIUS, AXLE - Math.cos(a) * RADIUS - HANG, 0), heading: turn}; },
    lowest: time => ((Math.round(-time / PERIOD * COUNT) % COUNT) + COUNT) % COUNT
  };
}

export function buildWheel(m) {
  const {near} = m; m.sky(0, 8);
  // Legs on heavy feet, joined by bars.
  for (const s of [-1, 1]) {
    for (const k of [-1, 1]) {
      const foot = [k * 9.2, .5, s * 6.4], head = [k * .5, AXLE - .3, s * 3.05]; m.paint(BLUE).pipe([foot, head], near ? .33 : .36, near ? 16 : 6);
      m.paint(LOOK.concrete).block(foot[0] - .9, foot[0] + .9, -.4, .55, foot[2] - .9, foot[2] + .9, ON); m.paint(BLUE).box(foot[0] - .55, foot[0] + .55, .55, .62, foot[2] - .55, foot[2] + .55, ON);
      m.stand([[foot[0] - .4, foot[2] - .4], [foot[0] + .4, foot[2] - .4], [foot[0] + .4, foot[2] + .4], [foot[0] - .4, foot[2] + .4]], .5, 3);
    }
    for (const t of [.32, .62]) { const at = k => [k * (9.2 + (.5 - 9.2) * t), .5 + (AXLE - .8) * t, s * (6.4 + (3.05 - 6.4) * t)]; m.paint(BLUE).pipe([at(-1), at(1)], .17, near ? 10 : 5); }
    m.within(0, AXLE, 0, s < 0 ? Math.PI : 0, () => { m.paint(BLUE); m.grid(near ? 28 : 8, 1, (a, b) => [Math.sin(a * TAU) * .95, Math.cos(a * TAU) * .95, 3.25 - b * .7], (a, b) => [a * 6, b * .7]); m.sheet(Array.from({length: 24}, (_, i) => [Math.sin(-i / 24 * TAU) * .95, Math.cos(i / 24 * TAU) * .95]), 3.25); m.glow('#ffd9a0').tablet(Array.from({length: 24}, (_, i) => [Math.sin(-i / 24 * TAU) * .6, Math.cos(i / 24 * TAU) * .6]), 3.25, .04); });
  }
  deck(m);
  m.part('rim', () => rim(m)); m.part('cabin', () => cabin(m));
}

/** Everything that turns, round its own middle. */
function rim(m) {
  const at = (a, r, w) => [Math.sin(a) * r, -Math.cos(a) * r, w], N = 72, inner = RADIUS - 1.9;
  m.paint(WHITE);
  for (const w of [-GAP, GAP]) {
    for (let i = 0; i < N; i++) { const a = i / N * TAU, b = (i + 1) / N * TAU; m.beam(at(a, RADIUS + .1, w), at(b, RADIUS + .1, w), .16, .2, false); m.beam(at(a, inner, w), at(b, inner, w), .13, .15, false); }
    for (let i = 0; i < 36; i++) { const a = i / 36 * TAU, b = (i + .5) / 36 * TAU, c = (i + 1) / 36 * TAU; m.beam(at(a, RADIUS + .1, w), at(b, inner, w), .07, .07, false); m.beam(at(b, inner, w), at(c, RADIUS + .1, w), .07, .07, false); }
    // Thin steel spokes, crossing like those of a bicycle.
    for (let i = 0; i < COUNT; i++) for (const k of [-1, 1]) m.beam(at((i + .5 + k * .9) / COUNT * TAU, .85, Math.sign(w) * 2.2), at((i + .5) / COUNT * TAU, inner, w), .045, .045, false);
    m.within(0, 0, 0, w < 0 ? Math.PI : 0, () => { m.grid(24, 1, (a, b) => [Math.sin(a * TAU) * .92, Math.cos(a * TAU) * .92, 2.3 - b * .25], (a, b) => [a * 6, b]); m.sheet(Array.from({length: 24}, (_, i) => [Math.sin(-i / 24 * TAU) * .92, Math.cos(i / 24 * TAU) * .92]), 2.3); m.rear(-.5, -.5, .5, .5, 2.05); });
  }
  m.paint(WHITE).pipe([[0, 0, -2.3], [0, 0, 2.3]], .42, 16);
  for (let i = 0; i < COUNT; i++) { const a = (i + .5) / COUNT * TAU; for (const r of [RADIUS + .1, inner]) m.beam(at(a, r, -GAP), at(a, r, GAP), .12, .12, false); m.beam(at(a, inner, -GAP), at(a, RADIUS + .1, GAP), .05, .05, false); }
  for (let i = 0; i < COUNT; i++) m.pipe([at(i / COUNT * TAU, RADIUS, -GAP - .12), at(i / COUNT * TAU, RADIUS, GAP + .12)], .06, 8); // what a cabin hangs on
  // Lamps along the rims and out along every second spoke; `look` holds where in the wave of colours each one is.
  const lamp = (a, r, w, seed) => { m.s.paint(LOOK.smooth[0], [1, .9, .76], 5, 0, seed & 255); const k = .075, [x, y] = at(a, r, w), z = Math.sign(w) * (Math.abs(w) + .12); m.box(x - k, x + k, y - k, y + k, Math.min(z, z + Math.sign(w) * .09), Math.max(z, z + Math.sign(w) * .09), ON | BOTTOM); };
  for (const w of [-GAP, GAP]) { for (let i = 0; i < 90; i++) lamp(i / 90 * TAU, RADIUS + .1, w, Math.round(i / 90 * 510)); for (let i = 0; i < COUNT; i += 2) for (let k = 1; k <= 9; k++) lamp((i + .5) / COUNT * TAU, 1.6 + k * 1.45, w + Math.sign(w) * (1 - (k + 1) / 11) * .75, k * 26); }
}

/** One cabin, its floor at 0 and its hook at HANG: a round gondola, open above the hand rail, with two benches and a roof. */
function cabin(m) {
  const n = 28, shell = k => { m.s.paint(LOOK.steel[0], [k, k, k], 0, 0, 77); return m; }; // 77: takes the colour of its cabin
  shell(1).lathe(0, 0, [[.25, -.2], [.8, -.14], [1.04, 0], [1.1, .25], [1.12, .62], [1.1, .92]], n, {smooth: true}); m.paint(LOOK.chrome).lathe(0, 0, [[1.1, .92], [1.15, .95], [1.15, 1.0], [1.05, 1.02]], n);
  // Its inside, seen from above and through the opening.
  m.paint(WHITE, .92).grid(n, 1, (a, b) => [Math.sin(-a * TAU) * 1.05, b * .98, Math.cos(-a * TAU) * 1.05], (a, b) => [a * 7, b]); m.paint(tinted(LOOK.slats, '#8b8a84')).floor(ngon(n, 1.05), .01);
  // Two benches that face each other.
  for (const s of [-1, 1]) m.within(0, 0, 0, s * Math.PI / 2, () => {
    const seat = [[-.72, -.77], [-.55, -.38], [.55, -.38], [.72, -.77], [.42, -.95], [0, -1.03], [-.42, -.95]]; m.paint(LOOK.wood).floor(seat, .45); m.box(-.55, .55, .38, .45, -.4, -.38, FRONT | BOTTOM); m.paint(WHITE, .8).box(-.5, .5, .01, .38, -.6, -.44, FRONT | LEFT | RIGHT);
    m.paint(LOOK.wood); for (const v of [.6, .76]) m.box(-.42, .42, v, v + .11, -.96, -.925, FRONT | TOP | BOTTOM);
  });
  // Four posts and the roof.
  m.paint(LOOK.chrome); for (let k = 0; k < 4; k++) { const a = (k + .5) / 4 * TAU; m.pipe([[Math.sin(a) * 1.08, .95, Math.cos(a) * 1.08], [Math.sin(a) * 1.02, 2.04, Math.cos(a) * 1.02]], .026, 8); }
  shell(1).lathe(0, 0, [[1.24, 2.02], [1.24, 2.07], [.9, 2.16], [.42, 2.22], [.1, 2.24]], n, {smooth: true}); m.paint(WHITE, .85).floor(ngon(n, 1.24), 2.02, {down: true, sky: .5}); m.s.paint(LOOK.smooth[0], [1, .85, .62], 5, 0, 0); m.floor(ngon(14, .16), 2.012, {down: true});
  m.paint(WHITE).box(-.09, .09, 2.2, HANG + .1, -.12, .12, ON);
}

/** A deck in front with steps, a fence round the wheel, a small house where the tickets are. */
function deck(m) {
  const {near} = m, U = 4, W0 = 1.32, W1 = 8.4;
  m.bump(-U, U, -.5, DECK, W0, W1); m.paint(LOOK.deck).floor([[-U, W0], [U, W0], [U, W1], [-U, W1]], DECK); m.paint(BLUE); m.box(-U, U, DECK - .22, DECK - .001, W0, W1, FRONT | BACK | LEFT | RIGHT); m.shaded(.6, () => { m.paint(LOOK.darkwood); m.box(-U + .06, U - .06, 0, DECK - .22, W0 + .06, W1 - .06, FRONT | BACK | LEFT | RIGHT); });
  m.paint(LOOK.deck).stairs(-1.9, 1.9, 0, DECK, W1, W1 + 1.8, 6); for (const s of [-1, 1]) { m.paint(BLUE); m.beam([s * 1.96, .1, W1 + 1.8], [s * 1.96, DECK - .1, W1], .08, .24); m.beam([s * 1.96, 1, W1 + 1.8], [s * 1.96, DECK + 1.05, W1], .06); m.beam([s * 1.96, 0, W1 + 1.8], [s * 1.96, 1, W1 + 1.8], .06); m.stand([[s * 1.9, W1], [s * 2.02, W1], [s * 2.02, W1 + 1.85], [s * 1.9, W1 + 1.85]], 0, DECK + 1.2); }
  const fence = {colour: BLUE, cut: '#2b6777', tall: 1.8, high: 1.1};
  m.rail([[-U + .05, W1 - .1], [-U + .05, W0 + .1], [U - .05, W0 + .1], [U - .05, W1 - .1]], DECK, fence); for (const s of [-1, 1]) m.rail([[s * 1.98, W1 - .1], [s * (U - .05), W1 - .1]], DECK, fence);
  const F = 11.6, B = 8.6; m.rail([[-U - .05, W1 - .1], [-F, W1 - .1], [-F, -B], [F, -B], [F, W1 - .1], [U + .05, W1 - .1]], 0, {...fence, tall: 2});
  if (near) { m.paint(LOOK.gold).box(-.75, .75, DECK + 1.09, DECK + 1.15, W0 + .06, W0 + .14, ON | BOTTOM); }
  m.paint(LOOK.gravel).floor([[-F, -B], [F, -B], [F, W1 - .1], [-F, W1 - .1]], .02);
  for (const u of [-3.6, 3.6]) { m.paint(BLUE).lathe(u, W1 - .5, [[.06, DECK], [.045, DECK + 2.9]], near ? 10 : 4); m.glow('#ffd9a0').ball(u, DECK + 3.05, W1 - .5, .17, near ? 12 : 6); m.pool(u * .6, DECK + .012, W1 - 2.5, 3.6, .55); } m.lamp(0, W1 + 3, 11, 1); m.lamp(0, 3, 9, .6); m.lamp(8, W1 + 4, 8, .8);
  // Tickets.
  m.within(8.2, 0, 13.4, 0, () => {
    const O = 1.15; m.bump(-O, O, 0, 3, -O, O); m.paint(WHITE); m.pierced(-O, O, 0, 2.5, O - .1, O, [{u: 0, half: .8, sill: 1.05, spring: 2.1}], {back: false}); m.box(-O, O, 0, 2.5, -O, O, LEFT | RIGHT | BACK); m.window('lobby', WHITE, 9).wall(-.8, 1.05, .8, 2.1, O - .08, [.1, .3, .9, .72]); m.paint(LOOK.wood).box(-.95, .95, .98, 1.05, O - .1, O + .28, ON | BOTTOM); m.paint(BLUE); for (const s of [-1, 1]) m.box(-O - .02, O + .02, 0, .3, O, O + .02, FRONT);
    // A striped roof that comes to a point.
    const n = 16; for (let k = 0; k < n; k++) { const a = k / n * TAU, b = (k + 1) / n * TAU, r = 1.85; m.paint(k % 2 ? LOOK.canvas : tinted(LOOK.canvas, '#c94f3a')); const p = [Math.sin(a) * r, 2.5, Math.cos(a) * r], q = [Math.sin(b) * r, 2.5, Math.cos(b) * r]; m.s.sheet(p, q, [0, 3.6, 0], [0, 3.6, 0]); m.s.sheet([p[0], 2.28, p[2]], [q[0], 2.28, q[2]], q, p); m.s.sheet([q[0], 2.28, q[2]], [p[0], 2.28, p[2]], p, q); m.s.sheet(q, p, [0, 3.6, 0], [0, 3.6, 0]); }
    m.paint(LOOK.gold).ball(0, 3.66, 0, .12, 10); m.foot([[-O, -O], [O, -O], [O, O], [-O, O]], 0, .6);
  });
}

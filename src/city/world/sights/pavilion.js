// The pavilion by the lake: eight slim columns on a round floor three steps above the grass, a tiled roof with a lantern, benches along its rails.
import {BACK, BOTTOM, CUT, FRONT, LEFT, LOOK, ON, RIGHT, TOP, ngon, tinted} from './mason.js';
import {dome} from './mosque.js';

const R = 4.3, FLOOR = .45, HIGH = 3.35, WHITE = tinted(LOOK.steel, '#f1ede2'), GREEN = tinted(LOOK.steel, '#2f5f57'), CEILING = tinted(LOOK.deck, '#e6dcc6');

export function buildPavilion(m) {
  const {near} = m, eight = r => ngon(8, r, .5), half = Math.tan(Math.PI / 8) * (R - .35) * Math.cos(0); m.sky(0, 7);
  m.stand(eight(R), -1, FLOOR); m.paint(LOOK.limestone).sides(eight(R - .06), -.6, FLOOR - .1); m.sides(eight(R), FLOOR - .1, FLOOR); m.paint(LOOK.limestone, .92).floor(eight(R), FLOOR); m.foot(eight(R), 0, .7);
  if (near) { m.paint(LOOK.zellige).floor(eight(1.7), FLOOR + .004); m.paint(LOOK.granite); eight(1.7).forEach((p, i, all) => { const q = all[(i + 1) % 8]; m.floor([p, q, q.map(v => v * 1.08), p.map(v => v * 1.08)], FLOOR + .006); }); }
  const A = R * Math.cos(Math.PI / 8); // from the middle to a side
  m.around(8, 0, 0, k => {
    const open = k === 0 || k === 2 || k === 6, w = A - .42, b = Math.tan(Math.PI / 8) * w;
    if (open) { m.paint(LOOK.limestone).stairs(-1.35, 1.35, 0, FLOOR, A - .02, A + .88, 3); }
    else {
      m.rail([[-b + .1, w], [b - .1, w]], FLOOR, {high: .98, fill: CUT.iron, colour: GREEN, cut: '#2f5f57', tall: 1.5, every: 3, post: .04});
      m.bump(-b + .3, b - .3, FLOOR - .2, FLOOR + .45, w - .62, w - .16); m.paint(LOOK.wood); for (let i = 0; i < (near ? 4 : 1); i++) m.box(-b + .3, b - .3, FLOOR + .39, FLOOR + .45, w - .62 + i * .116, w - .62 + (near ? (i + 1) * .116 - .012 : .46), ON | BOTTOM); m.paint(GREEN); for (const u of [-b + .5, 0, b - .5]) m.box(u - .03, u + .03, FLOOR, FLOOR + .39, w - .58, w - .2, FRONT | BACK | LEFT | RIGHT);
      for (const u of [-.72, 0, .72]) m.within(u, 0, w - .4, Math.PI, () => m.seat(0, FLOOR + .45, 0, 0));
    }
    // Beam and little arches between the columns.
    m.paint(WHITE).box(-b - .02, b + .02, FLOOR + HIGH - .3, FLOOR + HIGH, w - .1, w + .1, FRONT | BACK | BOTTOM | TOP); if (near) m.pierced(-b + .06, b - .06, FLOOR + HIGH - .95, FLOOR + HIGH - .3, w - .03, w + .03, [{u: 0, half: b - .14, spring: 0, rise: .52}], {steps: 8});
  });
  for (const [u, w] of eight((A - .42) / Math.cos(Math.PI / 8))) { m.post(u, w, .13, 0, FLOOR + HIGH); m.paint(GREEN).lathe(u, w, [[.13, 0], [.13, .3], [.09, .36]].map(([r, v]) => [r, v + FLOOR]), near ? 14 : 6); m.paint(WHITE).lathe(u, w, [[.085, .36], [.07, HIGH - .5], [.12, HIGH - .34], [.12, HIGH - .3]].map(([r, v]) => [r, v + FLOOR]), near ? 14 : 6); }
  // The roof: broad and low, then a small lantern with its own dome. The boards of the ceiling overlap a little (e), or the sky shines through.
  const y = FLOOR + HIGH, slope = [[R + .62, y - .12], [R * .72, y + .5], [1.25, y + 1.35]]; m.shaded(.8, () => { m.paint(CEILING); m.around(8, 0, 0, () => { const a = (R + .6) * Math.cos(Math.PI / 8), b = Math.tan(Math.PI / 8); const e = .015; m.s.sheet([a * b + e, y - .22, a], [-a * b - e, y - .22, a], [-1.1 * b - e, y + 1.02, 1.1], [1.1 * b + e, y + 1.02, 1.1]); if (near) m.shaded(.3, () => { for (const i of [-.66, 0, .66]) m.beam([i * a * b, y - .25, a - .05], [i * 1.1 * b, y + .97, 1.1], .06, .1, false); }); }); });
  m.shaded(.7, () => m.paint(CEILING).floor(eight(1.25), y + 1.01, {down: true})); // no sky through the turret
  m.around(8, 0, 0, () => { const b = Math.tan(Math.PI / 8), c = Math.cos(Math.PI / 8); m.paint(tinted(LOOK.steel, '#4c8577')); for (let i = 0; i < 2; i++) { const [r0, v0] = slope[i], [r1, v1] = slope[i + 1], p = r0 * c, q = r1 * c; m.s.sheet([-p * b, v0, p], [p * b, v0, p], [q * b, v1, q], [-q * b, v1, q]); } m.paint(WHITE).box(-(R + .62) * c * b, (R + .62) * c * b, y - .26, y - .1, (R + .62) * c - .05, (R + .62) * c + .02, FRONT | BACK | BOTTOM | TOP); });
  // The same roof once more from below: what throws the shadow lies well above the beams of the ceiling, or the sun draws lines on them.
  m.around(8, 0, 0, () => { const b = Math.tan(Math.PI / 8), c = Math.cos(Math.PI / 8); for (let i = 0; i < 2; i++) { const [r0, v0] = slope[i], [r1, v1] = slope[i + 1], p = (r0 - .03) * c, q = r1 * c; m.s.sheet([p * b, v0 - .02, p], [-p * b, v0 - .02, p], [-q * b, v1 - .02, q], [q * b, v1 - .02, q]); } });
  m.paint(GREEN); for (const [u, w] of eight(1)) for (let i = 0; i < 2; i++) { const [r0, v0] = slope[i], [r1, v1] = slope[i + 1]; m.beam([u * r0, v0 + .02, w * r0], [u * r1, v1 + .02, w * r1], .09, .07, false); }
  m.paint(WHITE).prism(eight(1.2), y + 1.2, y + 1.5, {solid: false}); m.glow('#6b4c24').lathe(0, 0, [[.82, y + 1.5], [.82, y + 2.1]], near ? 16 : 8); for (const [u, w] of eight(.98)) m.paint(WHITE).lathe(u, w, [[.05, y + 1.5], [.05, y + 2.1]], near ? 8 : 4);
  m.prism(eight(1.25), y + 2.1, y + 2.2, {solid: false, bottom: true}); m.paint(LOOK.copper).lathe(0, 0, dome(1.12, 1.15, y + 2.2, near ? 8 : 4), near ? 32 : 10, {smooth: true}); m.paint(LOOK.gold).lathe(0, 0, [[.05, y + 3.3], [.12, y + 3.45], [.05, y + 3.6], [.015, y + 4]], near ? 12 : 5, {smooth: true});
  m.paint(LOOK.bronze).beam([0, y + 1.05, 0], [0, y - .35, 0], .025, .025, false); m.glow('#ffd9a0').lathe(0, 0, [[.05, y - .72], [.17, y - .64], [.19, y - .42], [.08, y - .34]], near ? 12 : 6); m.lamp(0, 0, 10, .9); m.pool(0, FLOOR + .012, 0, 3.6, .35);
}

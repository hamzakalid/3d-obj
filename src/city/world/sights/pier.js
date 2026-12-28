// The Long Pier: a wooden deck far out over the sea, rails on both sides, an open house at its end.
import {BACK, BOTTOM, CUT, FRONT, LOOK, ON, tinted} from './mason.js';
import {deck} from './deck.js';
import {telescope} from './tower.js';

const WHITE = tinted(LOOK.steel, '#eef0ea'), TEAL = tinted(LOOK.steel, '#3f7a7c'), ROOF = tinted(LOOK.tin, '#4a8486');

export function buildPier(m, {long, half, start}) {
  const {near} = m, head = long - 15, H = 8.5, rail = {high: 1.08, colour: WHITE, cut: '#e6e9e4', tall: 1.8, every: 2.5, fill: CUT.bars, post: .07};
  deck(m, {from: start, to: long, half}); m.bump(-half, half, -1.5, .004, start, 0); m.sky(0, 6); // it begins at the promenade, above the first sand
  // The broad head: wings on both sides of the plan's own ground.
  for (const s of [-1, 1]) { const a = Math.min(s * half, s * H), b = Math.max(s * half, s * H), mid = (a + b) / 2; m.bump(a, b, -.6, .004, head, long); m.within(mid, 0, 0, 0, () => deck(m, {from: head, to: long, half: (b - a) / 2})); }
  m.sky(0, 6);
  const e = .07; m.rail([[-half + e, start + 1], [-half + e, head + e], [-H + e, head + e], [-H + e, long - e], [H - e, long - e], [H - e, head + e], [half - e, head + e], [half - e, start + 1]], 0, rail);

  // Its house: posts, a roof with four slopes, open to all sides, benches that look out to sea. Its ceilings overlap a little (e), or the sky shines through the hips.
  const c = long - 4.6, A = 3.6, y = 3; m.within(0, 0, c, 0, () => {
    for (const u of [-A, A]) for (const w of [-A, A]) { m.post(u, w, .14, 0, y); m.paint(WHITE); m.box(u - .1, u + .1, 0, y, w - .1, w + .1, ON); m.box(u - .15, u + .15, 0, .22, w - .15, w + .15, ON); }
    m.paint(WHITE); m.around(4, 0, 0, () => { m.box(-A - .1, A + .1, y - .24, y, A - .08, A + .08, FRONT | BACK | BOTTOM); if (near) m.pierced(-A + .1, A - .1, y - .8, y - .24, A - .03, A + .03, [{u: -A / 2, half: A / 2 - .16, spring: 0, rise: .46}, {u: A / 2, half: A / 2 - .16, spring: 0, rise: .46}], {steps: 8}); });
    const o = A + .7, top = y + 1.9, k = .9; m.around(4, 0, 0, () => { m.paint(ROOF); m.s.sheet([-o, y - .06, o], [o, y - .06, o], [k, top, k], [-k, top, k]); m.shaded(.6, () => { m.paint(LOOK.wood); const e = .015; m.s.sheet([o + e, y - .14, o], [-o - e, y - .14, o], [-k - e, top - .14, k], [k + e, top - .14, k]); });
      m.paint(WHITE).box(-o, o, y - .16, y - .02, o - .05, o + .02, FRONT | BACK | BOTTOM); });
    m.shaded(.5, () => m.paint(LOOK.wood).floor([[-k - .02, -k - .02], [k + .02, -k - .02], [k + .02, k + .02], [-k - .02, k + .02]], top - .15, {down: true})); // no sky through the turret
    m.paint(WHITE).box(-k, k, top, top + .5, -k, k, ON); m.glow('#5a4122'); m.around(4, 0, 0, () => m.wall(-k + .12, top + .1, k - .12, top + .42, k + .006)); m.paint(TEAL); m.around(4, 0, 0, () => m.s.sheet([-k - .2, top + .5, k + .2], [k + .2, top + .5, k + .2], [0, top + 1.3, 0], [0, top + 1.3, 0])); m.paint(LOOK.gold).lathe(0, 0, [[.04, top + 1.25], [.12, top + 1.4], [.03, top + 1.55], [.01, top + 2.1]], near ? 10 : 4, {smooth: true});
    m.paint(LOOK.bronze).beam([0, top - .05, 0], [0, y - .1, 0], .025, .025, false); m.glow('#ffd9a0').lathe(0, 0, [[.05, y - .5], [.18, y - .42], [.2, y - .2], [.08, y - .12]], near ? 12 : 6);
    for (const u of [-1.6, 1.6]) m.bench(u, 1.2, 2.4, 0, {leg: WHITE}); // clear of the way that passers-by take
    m.pool(0, .012, 0, 5.4, .55);
  });
  for (const u of [-5.8, 5.8]) telescope(m, u, long - 1);
  for (const s of [-1, 1]) for (const w of [head + 3.4, long - 3.4]) m.bench(s * 7, w, 2, s * Math.PI / 2, {leg: WHITE});
  // Light on the boards: the street lamps' own picture ends at the shore.
  for (let w = 10; w < head; w += 30) for (const u of [-1.6, 1.6]) m.pool(u, .012, w, 4.6, .42, half);
  // Rings to throw to somebody in the water.
  for (const [s, w] of [[1, 42], [-1, 88]]) m.within(s * (half - .2), .72, w, -s * Math.PI / 2, () => { m.paint(tinted(LOOK.steel, '#e2572f')); const n = near ? 22 : 8; m.pipe(Array.from({length: n}, (_, i) => { const a = i / n * Math.PI * 2; return [Math.sin(a) * .28, Math.cos(a) * .28, 0]; }), .06, near ? 8 : 4, true); m.paint(LOOK.white); for (let i = 0; i < 4; i++) { const a = (i + .5) / 4 * Math.PI * 2; m.pipe([[Math.sin(a - .16) * .28, Math.cos(a - .16) * .28, 0], [Math.sin(a + .16) * .28, Math.cos(a + .16) * .28, 0]], .066, near ? 8 : 4); } });
  // Two posts with lamps where it begins.
  for (const s of [-1, 1]) { const u = s * (half + .25); m.paint(WHITE); m.within(u, 0, start + .3, 0, () => { m.block(-.28, .28, -.4, 2.5, -.28, .28, ON); m.box(-.36, .36, 2.3, 2.5, -.36, .36, ON | BOTTOM); m.box(-.34, .34, -.02, .3, -.34, .34, ON); m.glow('#ffd9a0').lathe(0, 0, [[.1, 2.5], [.2, 2.7], [.2, 2.86], [.08, 3]], near ? 14 : 6, {smooth: true}); }); }
}

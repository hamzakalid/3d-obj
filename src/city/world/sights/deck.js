// Wooden decks on posts over the water, for the pier and the docks. What people walk on is the plan's own ground; here it gets its boards.
import {BACK, BOTTOM, FRONT, LEFT, LOOK, RIGHT, tinted} from './mason.js';

export const POST = tinted(LOOK.darkwood, '#6d5a4a');

/** Along w from `from` to `to`, `half` wide to each side; the floor is at 0, the ground below somewhere above -4.6. */
export function deck(m, {from = 0, to, half, every = 5, above = null}) {
  const {near} = m; m.sky(-2, 3);
  // Boards lie across: each piece of the deck is turned so that they do.
  const n = Math.ceil((to - from) / 12); m.paint(LOOK.deck); for (let i = 0; i < n; i++) { const a = from + (to - from) * i / n, b = from + (to - from) * (i + 1) / n, ids = [[-half, a], [half, a], [half, b], [-half, b]].map(([u, w]) => m.s.put(u, .004, w, 0, 1, 0, w, u)); m.s.quad(ids[0], ids[3], ids[2], ids[1]); }
  m.paint(POST); m.box(-half, half, -.3, .003, from, to, FRONT | BACK | LEFT | RIGHT); m.shaded(.5, () => m.box(-half + .02, half - .02, -.3, -.02, from, to, BOTTOM));
  m.shaded(.75, () => { for (const s of near ? [-1, 0, 1] : []) m.box(s * (half - .45) - .1, s * (half - .45) + .1, -.55, -.3, from, to, LEFT | RIGHT | BOTTOM | FRONT); });
  const rows = Math.max(1, Math.round((to - from) / every));
  for (let i = 0; i <= rows; i++) {
    const w = Math.min(to - .15, Math.max(from + .15, from + (to - from) * i / rows));
    for (const s of [-1, 1]) { const u = s * (half - .02), high = above && i % above.each === 0 ? above.high : -.08; m.paint(POST).lathe(u, w, [[.17, -4.8], [.15, high], [.02, high + .03]], near ? 12 : 5); if (high > 0) { m.post(u, w, .18, -1, high); if (near) m.paint(LOOK.canvas).lathe(u, w, [[.165, high - .3], [.175, high - .28], [.175, high - .16], [.165, high - .14]], 12); } }
    if (near) { m.paint(POST); m.beam([-half - .12, -.68, w], [half + .12, -.68, w], .22, .26); if (half > 2 && i < rows) { m.beam([-half + .1, -.7, w], [half - .1, -2.3, w], .09, .14, false); m.beam([half - .1, -.7, w], [-half + .1, -2.3, w], .09, .14, false); } }
  }
  return m;
}

/** The low ramp by which a dock crosses the edge stone of the quay: [metres along the dock, height] when that edge is at `edge`, or up to `off` before and after it. */
export const hump = (edge, off = 0) => [[edge - off - 2.1, 0], [edge - off - .9, .13], [edge + off + .5, .13], [edge + off + 1.8, 0]];
/** Height of such a ramp at w. */
export function humpAt(line, w) { for (let i = 1; i < line.length; i++) { const [a, v] = line[i - 1], [b, z] = line[i]; if (w >= a && w <= b) return v + (z - v) * (w - a) / (b - a); } return 0; }
export function ramp(m, half, edge, off = 0, look = LOOK.deck) {
  const line = hump(edge, off), {s} = m; m.paint(look);
  for (let i = 1; i < line.length; i++) {
    const [a, v] = line[i - 1], [b, z] = line[i], l = Math.hypot(b - a, z - v), up = (b - a) / l, out = (v - z) / l, w = half - .04, top = (u, y, t) => s.put(u, y + .006, t, 0, up, out, t, u);
    s.quad(top(-w, v, a), top(-w, z, b), top(w, z, b), top(w, v, a));
    for (const e of [-1, 1]) { const side = [[a, 0], [b, 0], [b, z + .006], [a, v + .006]].map(([t, y]) => s.put(e * w, y, t, e, 0, 0, t, y)); e < 0 ? s.quad(...side) : s.quad(...side.reverse()); }
    const n = Math.max(1, Math.round(Math.abs(z - v) / .03)); for (let k = 0; k < n; k++) m.bump(-half, half, -.2, v + (z - v) * (k + .5) / n, a + (b - a) * k / n, a + (b - a) * (k + 1) / n);
  }
}

// The playground on the slope of the park: a lower and an upper place with a stone wall between them, and a slide from one to the other.
import {BOTTOM, CUT, LOOK, ON, TAU, ngon, rounded, tinted} from './mason.js';

const UP = 1.12, EDGE = -1.5, soft = hex => tinted(LOOK.smooth, hex), CLAY = soft('#b06a4c'), TEAL = soft('#3f7d82'), SUN = soft('#d8ab5c'), RED = tinted(LOOK.steel, '#c2412d'), BLUE = tinted(LOOK.steel, '#2a6f86'), YELLOW = tinted(LOOK.steel, '#e2a93b'), STONE = tinted(LOOK.limestone, '#e6d8bd');

export function buildPlayground(m) {
  const {near} = m, low = rounded(3.7, 8, 1.4, -5.2, 0), high = rounded(3.4, 7.2, 1.2, 1.9, 0), west = f => t => f(t).map(([u, w]) => [Math.min(u, EDGE), w]), east = f => t => f(t).map(([u, w]) => [Math.max(u, EDGE), w]); m.sky(0, 6);
  m.bank(west(low), 0, 1.15); m.stand(west(low)(), -2, 0); m.lawn().floor(west(low)(), 0); m.bank(east(high), UP, 1.7); m.stand(east(high)(), -1, UP); m.lawn().floor(east(high)(), UP);
  // The soft floor, with rounds of other colours.
  const inner = rounded(3.1, 7.4, 1, -4.95, 0), above = rounded(2.75, 6.5, .9, 1.75, 0), round = (u, w, r, v, look) => { m.paint(look).floor(ngon(near ? 36 : 14, r, 0, u, w), v); };
  m.paint(LOOK.granite).floor(inner(.12), .006); m.paint(CLAY).floor(inner(), .012); round(-6, 2.2, 1.7, .018, SUN); round(-5.6, -2.6, 1.2, .018, TEAL); m.paint(LOOK.granite).floor(above(.12), UP + .006); m.paint(TEAL).floor(above(), UP + .012); round(2, 4, 2.15, UP + .018, SUN); round(.9, .6, .85, UP + .018, CLAY);
  // The wall between, with a rail on it.
  m.within(EDGE, 0, 0, -Math.PI / 2, () => { // u runs towards the south here, w to the west
    m.paint(STONE); const line = [[-12, -1.8], [12, -1.8], [11.7, -1.13], [7.2, UP], [-7.2, UP], [-11.7, -1.13]]; m.sheet(line, .02); m.stand([[-7.4, -.3], [7.4, -.3], [7.4, .02], [-7.4, .02]], -1, UP);
    m.paint(LOOK.limestone); m.box(-7.25, -3.05, UP - .02, UP + .1, -.36, .1, ON | BOTTOM); m.box(-2.15, 4.55, UP - .02, UP + .1, -.36, .1, ON | BOTTOM);
    m.rail([[-7.2, -.14], [-3.1, -.14]], UP + .1, {high: .95, colour: BLUE, cut: '#2a6f86', tall: 1.5, fill: CUT.bars}); m.rail([[-2.1, -.14], [4.5, -.14]], UP + .1, {high: .95, colour: BLUE, cut: '#2a6f86', tall: 1.5, fill: CUT.bars}); m.rail([[6.15, -.14], [7.2, -.14]], UP, {high: 1.05, colour: BLUE, cut: '#2a6f86', tall: 1.5, fill: CUT.bars});
    m.paint(LOOK.limestone).stairs(4.6, 6.1, 0, UP, 0, 2.1, 7);
  });
  slide(m); swings(m); dome(m); seesaw(m); sand(m);
  for (const w of [-5.2, .9]) m.bench(4.35, w, 2.1, -Math.PI / 2, {v: UP + .012}); m.bench(-7.75, -5.9, 2.1, Math.PI / 2, {v: .012});
  // A duck on a spring.
  m.within(.9, UP, .6, .6, () => { m.post(0, 0, .3, 0, .8); m.paint(LOOK.iron); const n = near ? 40 : 8; m.pipe(Array.from({length: n}, (_, i) => { const a = i / (n - 1) * TAU * 4; return [Math.sin(a) * .11, .02 + i / (n - 1) * .34, Math.cos(a) * .11]; }), .018, near ? 6 : 3); m.paint(YELLOW).grid(near ? 20 : 8, near ? 10 : 5, (a, b) => { const p = b * Math.PI; return [Math.sin(a * TAU) * Math.sin(p) * .2, .55 - Math.cos(p) * .19, Math.cos(a * TAU) * Math.sin(p) * .4 * (Math.cos(a * TAU) < 0 ? 1.12 : 1)]; }, (a, b) => [a * 2, b]); m.ball(0, .92, .26, .15, near ? 14 : 6); m.paint(RED).beam([0, .9, .38], [0, .88, .52], .1, .045); m.paint(LOOK.iron); m.pipe([[-.24, .74, .16], [.24, .74, .16]], .018, 6); for (const s of [-1, 1]) m.ball(s * .1, .97, .36, .018, 6); });
  m.lamp(-5, 0, 11, .8); m.lamp(2, 0, 10, .7);
}

/** A tower with a pointed roof on the upper place; its slide reaches over the wall down to the lower one. */
function slide(m) {
  const {near} = m, F = UP + 1.15, U0 = -.1, U1 = 1.5, W0 = -3.4, W1 = -1.8, mid = (W0 + W1) / 2, posts = [[U0, W0], [U1, W0], [U1, W1], [U0, W1]];
  m.bump(U0, U1, UP - .5, F, W0, W1); m.paint(LOOK.wood).box(U0 - .05, U1 + .05, F - .09, F, W0 - .05, W1 + .05, ON | BOTTOM);
  for (const [u, w] of posts) { m.paint(BLUE); m.pipe([[u, UP, w], [u, F + 2.15, w]], .055, near ? 12 : 5); m.post(u, w, .08, UP, F + 2); }
  for (const w of [W0, W1]) { m.paint(YELLOW); for (const v of [.42, .9]) m.pipe([[U0, F + v, w], [U1, F + v, w]], .03, near ? 8 : 4); m.paint(w === W0 ? RED : YELLOW).box(U0 + .1, U1 - .1, F + .1, F + .78, w - .015, w + .015, ON | BOTTOM); m.bump(U0, U1, F - .1, F + 1.5, w - .06, w + .06); }
  m.paint(RED); const p = [(U0 + U1) / 2, F + 3.05, mid], o = .28; const c = [[U0 - o, F + 2.05, W1 + o], [U1 + o, F + 2.05, W1 + o], [U1 + o, F + 2.05, W0 - o], [U0 - o, F + 2.05, W0 - o]]; c.forEach((a, i) => { const b = c[(i + 1) % 4]; m.s.sheet(a, b, p, p); m.shaded(.6, () => m.s.sheet(b, a, p, p)); });
  // Steps up from the east.
  m.within(U1, UP, mid, Math.PI / 2, () => { m.paint(LOOK.wood).stairs(-.55, .55, 0, F - UP, 0, 1.5, 6); m.paint(YELLOW); for (const s of [-.62, .62]) { m.pipe([[s, .85, 1.5], [s, F - UP + .85, .05]], .025, near ? 8 : 4); m.pipe([[s, 0, 1.5], [s, .85, 1.5]], .025, near ? 8 : 4); m.stand([[s - .04, 0], [s + .04, 0], [s + .04, 1.55], [s - .04, 1.55]], 0, F - UP + .9); } });
  // The chute: steep, then flat at the end.
  const from = U0, to = -4.75, n = near ? 20 : 7, down = a => { const t = a * a * (3 - 2 * a); return F - .02 - (F - .36) * (t * .55 + a * .45); }, at = a => from + (to - from) * a, H = .36;
  for (const way of [1, -1]) { m.paint(way > 0 ? LOOK.chrome : LOOK.steel, way > 0 ? 1 : .7); for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, q = [[at(a), down(a) - (way > 0 ? 0 : .04), mid - H], [at(a), down(a) - (way > 0 ? 0 : .04), mid + H], [at(b), down(b) - (way > 0 ? 0 : .04), mid + H], [at(b), down(b) - (way > 0 ? 0 : .04), mid - H]]; m.s.sheet(...(way > 0 ? [q[3], q[2], q[1], q[0]] : q)); } }
  m.paint(RED); for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n; m.beam([at(a), down(a) + .07, mid + s * H], [at(b), down(b) + .07, mid + s * H], .05, .22, i === 0 || i === n - 1); }
  m.paint(BLUE); for (const a of [.55, .93]) for (const s of [-1, 1]) m.pipe([[at(a), 0, mid + s * .3], [at(a), down(a) - .04, mid + s * .3]], .035, near ? 8 : 4);
  for (let i = 0; i < 12; i++) { const a = at(i / 12), b = at((i + 1) / 12); m.bump(b, a, -.2, down((i + .5) / 12), mid - H, mid + H); }
}
function swings(m) {
  const {near} = m, u = -6, w0 = .5, w1 = 3.9, H = 2.35; m.paint(BLUE); for (const w of [w0, w1]) for (const s of [-1, 1]) { m.pipe([[u + s * .85, 0, w + (w === w0 ? -.15 : .15)], [u, H, w]], .05, near ? 12 : 5); m.post(u + s * .8, w, .09, 0, 1.6); } m.pipe([[u, H, w0 - .12], [u, H, w1 + .12]], .055, near ? 12 : 5);
  for (const [w, lean] of [[1.35, .1], [3.05, -.06]]) { const y = .5, x = u + lean * (H - y); m.paint(LOOK.iron); for (const k of [-.3, .3]) m.beam([u, H, w + k], [x, y, w + k], .014, .014, false); m.paint(RED).box(x - .1, x + .1, y - .025, y + .015, w - .33, w + .33, ON | BOTTOM); m.bump(x - .12, x + .12, .35, y + .02, w - .33, w + .33);
    m.seat(x, y + .015, w, -Math.PI / 2, 'swing', {rests: [-.3, .3].map(k => ({x: k, thick: .007, line: [[0, 0], [lean * 1.2, 1.2]]}))}); } // hands hold the chains
}
/** Bars bent to half a ball: triangles, as in old playgrounds. */
function dome(m) {
  const {near} = m, r = 1.75, c = [2, UP, 4], ring = (n, up, turn) => Array.from({length: n}, (_, i) => { const a = (i + turn) / n * TAU, k = Math.cos(up) * r; return [c[0] + Math.sin(a) * k, c[1] + Math.sin(up) * r, c[2] + Math.cos(a) * k]; }), rows = [ring(10, .02, 0), ring(10, .62, .5), ring(5, 1.12, .25)], top = [c[0], c[1] + r, c[2]], bar = (a, b, look) => m.paint(look).pipe([a, b], .025, near ? 8 : 3);
  rows.forEach((row, j) => row.forEach((p, i) => { bar(p, row[(i + 1) % row.length], [RED, YELLOW, BLUE][j]); if (j === 0) for (const k of [0, 9]) bar(p, rows[1][(i + k) % 10], YELLOW); if (j === 2) { bar(p, top, RED); for (const k of [0, 1]) bar(p, rows[1][(2 * i + k) % 10], RED); } }));
  if (near) { m.paint(BLUE); for (const row of rows) for (const p of row) m.ball(p[0], p[1], p[2], .042, 8); }
  m.post(c[0], c[2], r - .1, c[1] - .2, c[1] + 1.5);
}
function seesaw(m) {
  const u = -5.6, w = 6, L = 1.5, t = .16, end = s => [u + s * L * Math.cos(t), .5 + s * L * Math.sin(t), w]; m.paint(BLUE); for (const s of [-1, 1]) m.beam([u, .52, w + s * .02], [u, 0, w + s * .22], .07); m.paint(YELLOW).beam(end(-1), end(1), .2, .06);
  for (const s of [-1, 1]) { const [a, b] = end(s * .97); m.paint(RED).box(a - .17, a + .17, b + .03, b + .07, w - .15, w + .15, ON | BOTTOM); m.paint(LOOK.iron); const [c, d] = end(s * .72); m.pipe([[c, d, w - .02], [c, d + .3, w]], .018, 6); m.pipe([[c, d + .3, w - .16], [c, d + .3, w + .16]], .02, 6); } m.bump(u - L, u + L, 0, .72, w - .14, w + .14);
}
function sand(m) {
  const {near} = m, a = -6.9, b = -2.6, c = -7.1, d = -4.4; m.paint(LOOK.sand).grid(near ? 12 : 2, near ? 8 : 2, (x, y) => [a + (b - a) * x, .1 + .05 * Math.sin(x * 9) * Math.sin(y * 7 + 1) * Math.sin(x * Math.PI), d + (c - d) * y], (x, y) => [x * 4, y * 2.7]);
  m.paint(LOOK.wood); for (const [p, q, r, s] of [[a - .18, b + .18, c - .18, c], [a - .18, b + .18, d, d + .18], [a - .18, a, c, d], [b, b + .18, c, d]]) m.block(p, q, 0, .27, r, s, ON); m.stand([[a, c], [b, c], [b, d], [a, d]], -.5, .11);
  m.paint(RED).lathe(-4.4, -5.6, [[.1, .1], [.14, .33]], near ? 14 : 6); m.paint(YELLOW).lathe(-3.7, -6.3, [[.16, .1], [.13, .2], [.13, .24], [.05, .3]], near ? 14 : 6);
}

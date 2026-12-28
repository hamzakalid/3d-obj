// The small football pitch: levelled out of the hillside, with goals, lines, nets behind the goals, a stand of steps and four lights.
import {BOTTOM, FRONT, LOOK, ON, TAU, rounded, tinted} from './mason.js';

const U = 28, W = 19, FU = 23, FW = 15, GOAL = 2.6, HIGH = 2.1, WHITE = tinted(LOOK.steel, '#f4f5f3'), TURF = tinted(LOOK.grass, '#d9e6c4'), POST = tinted(LOOK.steel, '#33524a');

export function buildPitch(m) {
  const {near} = m, edge = rounded(U, W, 3); m.sky(0, 6);
  m.bank(edge, 0, 2.75); m.stand(edge(), -3.6, 0); m.lawn().floor(edge(), 0);
  // Mown in stripes.
  if (near) for (let i = 0; i < 10; i++) { m.paint(TURF, i % 2 ? .86 : 1); const a = -FU + i * FU / 5; m.floor([[a, -FW], [a + FU / 5, -FW], [a + FU / 5, FW], [a, FW]], .006); }
  else m.paint(TURF, .94).floor([[-FU, -FW], [FU, -FW], [FU, FW], [-FU, FW]], .006);
  const T = .05, line = (a, b, c, d) => m.mark([[Math.min(a, c) - T, Math.min(b, d) - T], [Math.max(a, c) + T, Math.min(b, d) - T], [Math.max(a, c) + T, Math.max(b, d) + T], [Math.min(a, c) - T, Math.max(b, d) + T]], .014);
  const arc = (u, w, r, from, to, n = near ? 28 : 14) => { for (let i = 0; i < n; i++) { const a = from + (to - from) * i / n, b = from + (to - from) * (i + 1) / n; m.mark([[a, r - T], [a, r + T], [b, r + T], [b, r - T]].map(([t, q]) => [u + Math.sin(t) * q, w + Math.cos(t) * q]), .014); } };
  line(-FU, -FW, FU, -FW); line(-FU, FW, FU, FW); line(-FU, -FW, -FU, FW); line(FU, -FW, FU, FW); line(0, -FW, 0, FW); arc(0, 0, 4.5, 0, TAU); arc(0, 0, .08, 0, TAU, 8);
  for (const s of [-1, 1]) { line(s * FU, -8, s * (FU - 7), -8); line(s * FU, 8, s * (FU - 7), 8); line(s * (FU - 7), -8, s * (FU - 7), 8); arc(s * (FU - 5), 0, .08, 0, TAU, 8); arc(s * (FU - 5), 0, 3.6, s * (-Math.PI / 2 - .98), s * (-Math.PI / 2 + .98), near ? 12 : 6); for (const k of [-1, 1]) { const from = Math.atan2(-s, -k), to = Math.atan2(-s, 0); arc(s * FU, k * FW, .9, from, Math.abs(from - Math.atan2(-s, 0)) < 2 ? to : from, 6); } }

  for (const s of [-1, 1]) m.within(s * FU, 0, 0, -s * Math.PI / 2, () => { // a goal; w looks onto the pitch
    m.paint(WHITE); const back = -1.5, top = -.8; for (const k of [-1, 1]) { m.pipe([[k * GOAL, 0, 0], [k * GOAL, HIGH, 0]], .055, near ? 12 : 5); m.pipe([[k * GOAL, HIGH, 0], [k * GOAL, HIGH, top], [k * GOAL, .04, back], [k * GOAL, .04, 0]], .028, near ? 8 : 4); m.post(k * GOAL, 0, .08, 0, HIGH); m.bump(k * GOAL - .04, k * GOAL + .04, 0, 1.9, back, 0); }
    m.pipe([[-GOAL, HIGH, 0], [GOAL, HIGH, 0]], .055, near ? 12 : 5); m.pipe([[-GOAL, .04, back], [GOAL, .04, back]], .028, near ? 8 : 4); m.pipe([[-GOAL, HIGH, top], [GOAL, HIGH, top]], .028, near ? 8 : 4); m.bump(-GOAL, GOAL, 0, 1.9, back - .04, back + .04); m.bump(-GOAL, GOAL, HIGH - .05, HIGH + .05, -.06, .06);
    m.net([GOAL, 0, back], [-GOAL, 0, back], [-GOAL, HIGH, top], [GOAL, HIGH, top]); m.net([-GOAL, HIGH, top], [GOAL, HIGH, top], [GOAL, HIGH, 0], [-GOAL, HIGH, 0]); for (const k of [-1, 1]) m.net([k * GOAL, 0, back], [k * GOAL, 0, 0], [k * GOAL, HIGH, 0], [k * GOAL, HIGH, top]);
    // The high net behind it.
    const z = -3.7, N = 13; m.paint(POST); for (let u = -N; u <= N; u += 6.5) { m.pipe([[u, 0, z], [u, 5, z]], .05, near ? 10 : 4); m.post(u, z, .09, 0, 5); } for (const v of [.06, 2.5, 5]) m.pipe([[-N, v, z], [N, v, z]], .022, near ? 6 : 3); m.net([-N, 0, z], [N, 0, z], [N, 5, z], [-N, 5, z], '#5b6f69', .8); m.bump(-N, N, 0, 5, z - .05, z + .05);
  });
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { m.paint(tinted(LOOK.steel, '#f0a33a')).beam([a * FU, 0, b * FW], [a * FU, 1.5, b * FW], .035); m.paint(tinted(LOOK.canvas, '#d8542f')); const u = a * FU; for (const k of [.002, -.002]) m.s.sheet(...(k > 0 ? [[u, 1.2, b * FW + k], [u + .38, 1.2, b * FW + k], [u + .38, 1.48, b * FW + k], [u, 1.48, b * FW + k]] : [[u + .38, 1.2, b * FW + k], [u, 1.2, b * FW + k], [u, 1.48, b * FW + k], [u + .38, 1.48, b * FW + k]])); }

  // Steps to sit on in the north, against the hill, a roof for each team in the south.
  for (let row = 0; row < 3; row++) { const z = -17.1 - row * .85, v = .42 * (row + 1); m.paint(LOOK.concrete).block(-11, 11, -1, v - .05, z - .85, z, ON); m.paint(LOOK.wood).box(-11, 11, v - .05, v, z - .5, z - .04, ON); m.bump(-11, 11, v - .3, v, z - .5, z); for (let i = 0; i < 14; i++) m.seat(-10.2 + i * 1.57, v, z - .24, 0, 'ledge'); }
  for (const u of [-9, 9]) m.within(u, 0, 17.4, Math.PI, () => {
    const L = 2.6; m.bench(0, -.25, 4.6, 0, {leg: LOOK.steel}); m.paint(POST); for (const k of [-L, 0, L]) { m.pipe([[k, 0, .5], [k, 2.05, .35], [k, 2.2, .1], [k, 2.2, -.5], [k, 2, -.8], [k, 0, -.85]], .035, near ? 8 : 4); m.post(k, -.85, .06, 0, 2); } m.bump(-L, L, 0, 2.1, -.9, -.8); m.bump(-L, L, 2.1, 2.3, -.85, .4);
    for (const [a, b, p, q] of [[0, -.85, 2, -.8], [2, -.8, 2.2, -.5], [2.2, -.5, 2.2, .1], [2.2, .1, 2.05, .35]]) for (const way of [1, -1]) { m.paint(tinted(LOOK.steel, '#c9d8d6')); const c = [[-L, a, b], [L, a, b], [L, p, q], [-L, p, q]]; m.s.sheet(...(way > 0 ? c : [c[1], c[0], c[3], c[2]])); }
  });
  m.paint(LOOK.slabs); for (const u of [-9, 9]) m.floor([[u - 3, 16.3], [u + 3, 16.3], [u + 3, 18.6], [u - 3, 18.6]], .008);
  // Stairs up the bank.
  m.paint(LOOK.limestone).stairs(-1.6, 1.6, -2.75, 0, W - .1, W + 5.9, 17); m.paint(LOOK.slabs).floor([[-1.6, 15.8], [1.6, 15.8], [1.6, W], [-1.6, W]], .008);
  for (const s of [-1, 1]) { m.paint(POST); m.pipe([[s * 1.72, .95, W - .1], [s * 1.72, -1.8 + .95, W + 5.9 * 1.8 / 2.75], [s * 1.72, -1.8, W + 5.9 * 1.8 / 2.75]], .03, near ? 8 : 4); m.pipe([[s * 1.72, 0, W - .1], [s * 1.72, .95, W - .1]], .03, near ? 8 : 4); }
  // Lights on masts.
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const u = a * 17, w = b * (W - 1); m.paint(LOOK.steel, .8).lathe(u, w, [[.17, 0], [.09, 12]], near ? 12 : 5); m.post(u, w, .2, -1, 12); m.within(u, 12, w, Math.atan2(-a * .5, -b), () => { m.paint(LOOK.iron).box(-1.1, 1.1, -.35, .45, -.1, .02, ON | BOTTOM); m.glow('#fff1d8'); for (const k of [-.72, 0, .72]) m.box(k - .3, k + .3, -.25, .35, .02, .05, FRONT); });
    m.lamp(u * .8, w * .55, 17, .95, [1, .95, .86]);
  }
  m.lamp(0, 0, 20, .8, [1, .95, .86]);
}

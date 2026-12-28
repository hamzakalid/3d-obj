// The Old Mosque: a courtyard with pointed arches round a small fountain, a prayer hall under a ribbed dome, a minaret with two balconies.
// The gate stands open and one may walk into the courtyard; the hall stays closed.
import {BACK, BOTTOM, FRONT, LEFT, LOOK, ON, RIGHT, TAU, TOP, ngon, star, tinted} from './mason.js';

const A = 15, BACKWALL = -17, HALL = -4, GATE = 15, FRONTW = 16.6, INNER = 9.6, ROOF = 5.7, HIGH = 8.6; // half its width, the depths, the heights
const {sandstone: STONE, sandstoneDark: DARK, carved: CARVED} = LOOK, NIGHT = '#6a4a24';

export function buildMosque(m) {
  const {near} = m;
  m.sky(0, 7);
  // What it stands on: level, whatever the hill does.
  const base = [[-A - .6, BACKWALL - .6], [A + .6, BACKWALL - .6], [A + .6, FRONTW], [-A - .6, FRONTW]];
  m.stand(base, -3, 0); m.paint(LOOK.limestone).sides(base, -1.8, 0); m.paint(LOOK.slabs).floor(base, 0); m.foot([[-A, BACKWALL], [A, BACKWALL], [A, GATE], [-A, GATE]], 0, .6);
  m.paint(LOOK.granite).stairs(-4.4, 4.4, -.96, 0, FRONTW, FRONTW + 2.4, 6);

  gate(m); walls(m); court(m); hall(m); minaret(m);
}

/** A row of pointed merlons along a wall from u0 to u1, standing at v. */
function crown(m, u0, u1, v, w) {
  m.paint(CARVED).box(u0, u1, v - .28, v, w - .5, w + .1, FRONT | BACK | TOP | BOTTOM | LEFT | RIGHT);
  if (!m.near) { m.box(u0, u1, v, v + .4, w - .32, w - .12, ON); return; }
  const n = Math.max(1, Math.round((u1 - u0) / .78)), step = (u1 - u0) / n;
  m.box(u0, u1, v, v + .16, w - .32, w - .12, ON);
  for (let i = 0; i < n; i++) { const c = u0 + (i + .5) * step, line = [[-.27, .16], [.27, .16], [.27, .36], [.16, .46], [.19, .58], [0, .86], [-.19, .58], [-.16, .46], [-.27, .36]].map(([a, b]) => [c + a, v + b]); m.tablet(line, w - .3, .16); m.within(0, 0, 0, Math.PI, () => m.sheet(line.map(([a, b]) => [-a, b]).reverse(), -(w - .3))); }
}
/** A tall niche with a screen in it: what the outer walls have instead of windows to look through. */
function screen(m, u, w, {half = .62, sill = 1.5, spring = 3.1, rise = .8} = {}) {
  m.glow(NIGHT).wall(u - half - .15, sill - .15, u + half + .15, spring + rise + .15, w - .3);
  if (m.near) { m.paint(LOOK.darkwood).lattice(u - half, u + half, sill, spring + rise, w - .16, .27, .032); m.voussoirs(u, spring, half, rise, w, [DARK, STONE], {wide: .24, thick: .035}); m.paint(CARVED).box(u - half - .16, u + half + .16, sill - .14, sill, w - .05, w + .09, ON | BOTTOM); }
}
const holes = (list, half, sill, spring, rise) => list.map(u => ({u, half, sill, spring, rise}));

/** The high gate in the south, a deep arch with tiles above the door. */
function gate(m) {
  const {near} = m, w = GATE + .9, H = 9.4;
  m.bump(-3.7, -1.7, -1, H, GATE - 1, w); m.bump(1.7, 3.7, -1, H, GATE - 1, w); m.bump(-1.7, 1.7, 4.2, H, GATE - 1, w);
  // Light and dark courses of stone, as they were built in Cairo and Damascus.
  for (let k = 0; k < 11; k++) { const v = k * .56; m.paint(k % 2 ? DARK : STONE); for (const s of [-1, 1]) m.box(Math.min(2.25 * s, 3.7 * s), Math.max(2.25 * s, 3.7 * s), v, v + .56, GATE - 1, w, FRONT | (s < 0 ? LEFT : RIGHT)); m.box(-2.25, -2.25, v, v + .56, GATE, w, RIGHT); m.box(2.25, 2.25, v, v + .56, GATE, w, LEFT); }
  m.paint(STONE).pierced(-3.7, 3.7, 6.16, H, GATE, w, [{u: 0, half: 2.25, spring: 0, rise: 2.35}], {back: false}); m.box(-3.7, 3.7, 6.16, H, GATE - 1, w, LEFT | RIGHT); m.rear(-3.7, ROOF, 3.7, H, GATE - 1);
  m.voussoirs(0, 6.16, 2.25, 2.35, w, [DARK, STONE], {wide: .42, thick: .06, steps: near ? 9 : 3});
  m.paint(STONE).pierced(-2.25, 2.25, 0, H - .9, GATE - 1, GATE, [{u: 0, half: 1.7, spring: 3, rise: 1.25}], {steps: near ? 7 : 2});
  if (near) {
    m.voussoirs(0, 3, 1.7, 1.25, GATE, [DARK, STONE], {wide: .34, thick: .05, steps: 7});
    m.paint(LOOK.zellige).box(-1.9, 1.9, 4.75, 5.95, GATE, GATE + .03, FRONT); m.paint(CARVED); for (const v of [4.65, 5.95]) m.box(-2.1, 2.1, v, v + .1, GATE, GATE + .08, FRONT | TOP | BOTTOM);
    // A stone star in the tiles, and small stepped cells under the arch.
    m.paint(CARVED).tablet(star(8, .52, .33, 0, 5.35), GATE + .03, .05); m.paint(LOOK.gold).tablet(star(8, .26, .15, 0, 5.35), GATE + .08, .03);
    m.paint(CARVED); for (let row = 0; row < 5; row++) { // each row of cells stands a little further out than the one below
      const v = 6.08 + row * .46, half = 2.25 - row * .42, n = 11 - row * 2, step = 2 * half / n, out = GATE + .16 + row * .14;
      m.pierced(-half, half, v, v + .46, out - .16, out, Array.from({length: n}, (_, i) => ({u: -half + (i + .5) * step, half: step * .4, spring: .08, rise: .3})), {back: false, ends: true, steps: 3}); m.box(-half, half, v, v, GATE, out, BOTTOM); m.box(-half, half, v + .46, v + .46, GATE, out, TOP);
    }
    // The two leaves of the door, folded back.
    m.paint(LOOK.darkwood); for (const s of [-1, 1]) { const a = s * 1.62; m.box(Math.min(a, a - s * .08), Math.max(a, a - s * .08), .02, 3.4, GATE - 2.6, GATE - 1.02, ON | BACK); m.paint(LOOK.bronze); for (const v of [.6, 1.6, 2.6]) m.box(Math.min(a - s * .08, a - s * .1), Math.max(a - s * .08, a - s * .1), v, v + .1, GATE - 2.55, GATE - 1.1, ON | BOTTOM); m.paint(LOOK.darkwood); }
  }
  for (const s of [-1, 1]) m.bump(Math.min(s * 1.5, s * 1.68), Math.max(s * 1.5, s * 1.68), 0, 3.4, GATE - 2.6, GATE - 1);
  crown(m, -3.7, 3.7, H, w); m.within(0, 0, 0, Math.PI / 2, () => { for (const s of [-1, 1]) if (near) m.paint(CARVED).box(-w, -GATE + 1, H, H + .5, Math.min(s * 3.7, s * 3.55), Math.max(s * 3.7, s * 3.55), ON); });
  // Stone benches on both sides of the gate and two lanterns.
  m.paint(LOOK.limestone); for (const s of [-1, 1]) { const a = Math.min(s * 4.1, s * 8), b = Math.max(s * 4.1, s * 8); m.block(a, b, 0, .46, GATE, GATE + .5); for (let i = 0; i < 4; i++) m.seat(a + .5 + i * .96, .46, GATE + .25, 0, 'ledge'); }
  for (const s of [-1, 1]) { m.paint(LOOK.bronze).beam([s * 2.95, 3.7, w], [s * 2.95, 3.7, w + .4], .05); lantern(m, s * 2.95, 3.5, w + .38); }
  m.lamp(0, w + 2.6, 11, 1); m.lamp(0, GATE - 2.5, 6, .5);
}
function lantern(m, u, v, w, k = 1) {
  m.glow('#ffd08a').lathe(u, w, [[.05 * k, v - .42 * k], [.11 * k, v - .36 * k], [.13 * k, v - .1 * k]], 6); m.paint(LOOK.bronze);
  m.lathe(u, w, [[.15 * k, v - .1 * k], [.15 * k, v - .07 * k], [.02 * k, v + .08 * k]], 6); if (m.near) m.lathe(u, w, [[.01, v - .52 * k], [.06 * k, v - .42 * k]], 6);
}

/** The outer walls of the courtyard: west, east and what is left of the south. */
function walls(m) {
  const {near} = m, T = .7;
  const side = (s, make) => m.within(0, 0, 0, s * Math.PI / 2, make); // u then runs along the wall
  for (const s of [-1, 1]) side(s, () => {
    // u of the west wall runs towards the south, that of the east wall towards the north
    const u = w => (s < 0 ? w : -w), [a, b] = [u(HALL), u(GATE)].sort((p, q) => p - q), list = [-1.4, 2, 5.4, 8.8].map(u).filter(c => !(s < 0 && c > 8)).sort((p, q) => p - q);
    m.paint(STONE).pierced(a, b, 0, ROOF + .9, A - T, A, holes(list, .62, 1.5, 3.1, .8), {back: false}); m.rear(a, 0, b, ROOF + .9, A - T); m.bump(a, b, -1, ROOF + .9, A - T, A);
    for (const c of list) screen(m, c, A);
    m.paint(DARK).box(a, b, 0, .5, A, A + .06, FRONT | TOP); m.paint(CARVED).box(a, b, 4.65, 4.8, A, A + .07, FRONT | TOP | BOTTOM);
    crown(m, a, b, ROOF + .9, A);
  });
  for (const [a, b, list] of [[-A, -3.7, [-6]], [3.7, A, [6, 9.4, 12.8]]]) {
    m.paint(STONE).pierced(a, b, 0, ROOF + .9, GATE - T, GATE, holes(list, .62, 1.5, 3.1, .8), {back: false}); m.rear(a, 0, b, ROOF + .9, GATE - T); m.bump(a, b, -1, ROOF + .9, GATE - T, GATE);
    for (const c of list) screen(m, c, GATE);
    m.paint(DARK).box(a, b, 0, .5, GATE, GATE + .06, FRONT | TOP); m.paint(CARVED).box(a, b, 4.65, 4.8, GATE, GATE + .07, FRONT | TOP | BOTTOM);
    crown(m, a, b, ROOF + .9, GATE);
  }
}

/** The courtyard: arches on marble columns on three sides, a floor with patterns, the fountain for washing in the middle. */
function court(m) {
  const {near} = m, S = 9.9, T = .5, n = near ? 14 : 6, mid = (HALL + S) / 2;
  const row = (a, b, bays) => { // arches along u, their front towards the open middle
    const step = (b - a) / bays, half = step / 2 - .3;
    m.paint(STONE).pierced(a, b, 2.62, ROOF + .55, -T / 2, T / 2, Array.from({length: bays}, (_, i) => ({u: a + (i + .5) * step, half, spring: 0, rise: half * 1.12})));
    m.box(a, b, ROOF + .55, ROOF + .55, -T / 2, T / 2, TOP); m.bump(a, b, 4.5, ROOF + .55, -T / 2, T / 2);
    if (near) for (let i = 0; i < bays; i++) m.voussoirs(a + (i + .5) * step, 2.62, half, half * 1.12, T / 2, [DARK, STONE], {wide: .3, thick: .03, steps: 5});
    m.paint(LOOK.zellige).box(a, b, 5.05, 5.4, T / 2, T / 2 + .02, FRONT); m.paint(CARVED); m.box(a, b, 4.97, 5.05, T / 2, T / 2 + .06, FRONT | TOP | BOTTOM); m.box(a, b, 5.4, 5.48, T / 2, T / 2 + .06, FRONT | TOP | BOTTOM);
    m.paint(CARVED).box(a, b, ROOF + .3, ROOF + .45, T / 2, T / 2 + .16, FRONT | TOP | BOTTOM);
    for (let i = 0; i <= bays; i++) column(m, a + i * step, 0, n);
    if (near) for (let i = 0; i < bays; i++) if (i % 2 === 0) { const c = a + (i + .5) * step; m.paint(LOOK.bronze).beam([c, 2.62 + half * 1.1, 0], [c, 3.2, 0], .018, .018, false); lantern(m, c, 3.12, 0, 1.4); }
  };
  m.within(0, 0, S, Math.PI, () => row(-INNER, INNER, 5));
  for (const s of [-1, 1]) m.within(s * INNER, 0, mid, -s * Math.PI / 2, () => row(-(S - HALL) / 2, (S - HALL) / 2, 4));
  // Roofs of the galleries, wooden beams below them.
  const roofs = [[-A + .7, -INNER, HALL, GATE - .7], [INNER, A - .7, HALL, GATE - .7], [-INNER, INNER, S, GATE - .7]];
  m.sky(ROOF - 4, 4).paint(tinted(LOOK.slabs, 1)); for (const [a, b, c, d] of roofs) { m.floor([[a, c], [b, c], [b, d], [a, d]], ROOF); m.bump(a, b, 4.95, ROOF, c, d); }
  m.sky(0, 9, .62); m.paint(LOOK.wood); for (const [a, b, c, d] of roofs) m.floor([[a, c], [b, c], [b, d], [a, d]], 5.2, {down: true});
  if (near) { m.paint(LOOK.darkwood); for (const s of [-1, 1]) for (let w = HALL + .5; w < GATE - .7; w += .95) m.box(s < 0 ? -A + .7 : INNER, s < 0 ? -INNER : A - .7, 4.98, 5.2, w - .09, w + .09, FRONT | BACK | BOTTOM); for (let u = -INNER + .4; u < INNER; u += .95) m.box(u - .09, u + .09, 4.98, 5.2, S, GATE - .7, LEFT | RIGHT | BOTTOM); }
  // Stone ledges along the walls to sit on.
  m.paint(LOOK.limestone); for (const s of [-1, 1]) { const a = s * (A - .7), b = s * (A - 1.2); m.block(Math.min(a, b), Math.max(a, b), 0, .46, -2.6, s < 0 ? 9 : 13); for (let w = -2; w < (s < 0 ? 8.8 : 12.8); w += 1.25) m.seat((a + b) / 2, .46, w, -s * Math.PI / 2, 'ledge'); }
  m.sky(0, 7);
  // The floor of the open middle: marble with dark bands and a star round the fountain.
  const frame = (r, k, v, look) => { const x0 = -r, x1 = r, z0 = mid - r * k, z1 = mid + r * k; m.paint(look).floor([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], v); };
  if (near) { frame(9, .68, .004, DARK); frame(8.7, .67, .008, LOOK.marble); m.paint(LOOK.granite).floor(flatStar(8, 4.7, 3.55, mid), .012); m.paint(CARVED).floor(flatStar(8, 4.3, 3.25, mid), .016); m.paint(LOOK.granite).floor(ngon(8, 3.1, .5, 0, mid), .02); }
  // The fountain: a basin with eight sides under a small dome on columns.
  m.within(0, 0, mid, 0, () => {
    const R = 1.5; m.paint(LOOK.marble).prism(ngon(8, 2.5, .5), 0, .15); m.prism(ngon(8, R, .5), .15, .2, {solid: false});
    m.stand(ngon(8, R, .5), 0, .95); m.paint(near ? LOOK.zellige : LOOK.turquoise).sides(ngon(8, R, .5), .15, .82); m.paint(LOOK.marble).lathe(0, 0, [[R + .03, .82], [R + .1, .86], [R + .1, .95], [R - .28, .95], [R - .3, .7]], 8 * (near ? 4 : 1));
    m.paint(LOOK.turquoise, .6).floor(ngon(near ? 24 : 8, R - .28), .72);
    if (near) { const w = m.out.water; w.paint(0, [.2, .42, .44]); const ids = ngon(24, R - .29).map(([a, b]) => w.put(a, .84, b, 0, 1, 0, a, b, .35)), c = w.put(0, .84, 0, 0, 1, 0, 0, 0, .35); ids.forEach((p, i) => w.tri(c, p, ids[(i + 1) % 24])); m.paint(LOOK.marble).lathe(0, 0, [[.12, .7], [.09, 1.05], [.34, 1.2], [.36, 1.26], [.05, 1.22]], 16); }
    for (const [u, w] of ngon(8, 2.12, .5)) m.within(u, .15, w, 0, () => { m.post(0, 0, .12, 0, 2.5); m.paint(LOOK.marble).lathe(0, 0, [[.13, 0], [.13, .1], [.085, .16], [.08, 2.05], [.14, 2.2], [.14, 2.3]], near ? 10 : 5); });
    m.around(8, 0, 0, () => { const half = Math.tan(Math.PI / 8) * 2.02; m.paint(CARVED).pierced(-half, half, 2.42, 3.25, 1.92, 2.08, [{u: 0, half: half - .14, spring: 0, rise: .62}], {steps: near ? 5 : 2}); m.paint(LOOK.wood); m.s.shade *= .8; m.box(-half * 1.42, half * 1.42, 3.22, 3.3, 1.2, 2.85, FRONT | BOTTOM); m.s.shade /= .8; });
    m.bump(-1.9, 1.9, 2.6, 3.4, -1.9, 1.9);
    m.paint(LOOK.lead).prism(ngon(8, 3.05, .5), 3.3, 3.42, {solid: false}); m.paint(LOOK.wood).floor(ngon(8, 2.2, .5), 3.2, {down: true, sky: .35}); m.paint(CARVED).lathe(0, 0, [[1.75, 3.42], [1.75, 3.75], [1.85, 3.8], [1.85, 3.88]], near ? 24 : 8);
    m.paint(LOOK.lead).lathe(0, 0, dome(1.72, 1.75, 3.88, near ? 9 : 4), near ? 32 : 10, {smooth: true}); finial(m, 0, 5.6, .55);
    m.lamp(0, 0, 9, .8);
  });
  for (const [u, w] of [[-12, 4], [12, 4], [-5, 12], [5, 12]]) m.lamp(u, w, 5.5, .55);
}
const flatStar = (n, r, inner, w) => Array.from({length: n * 2}, (_, i) => { const a = i / n * Math.PI, k = i % 2 ? inner : r; return [Math.sin(a) * k, w + Math.cos(a) * k]; });
/** The curve of a dome that comes to a point: [[r, v], ...]. */
export function dome(r, high, v, steps) { return Array.from({length: steps + 1}, (_, i) => { const t = i / steps, a = t * Math.PI / 2; return [r * (Math.cos(a) ** .82) * (1 + .05 * Math.sin(t * Math.PI)), v + high * (Math.sin(a) * .86 + .14 * t ** 3)]; }); }
/** Balls and a crescent of gilded metal. */
function finial(m, u, v, k = 1, w = 0) {
  const n = m.near ? 12 : 6; m.paint(LOOK.gold).lathe(u, w, [[.16, 0], [.07, .16], [.07, .3], [.24, .5], [.24, .62], [.07, .84], [.05, 1.05], [.15, 1.2], [.15, 1.3], [.04, 1.45], [.03, 1.75]].map(([r, h]) => [r * k, v + h * k]), n, {smooth: true});
  const curve = Array.from({length: 13}, (_, i) => { const a = (.14 + .72 * i / 12) * TAU, r = .3 * k; return [u + Math.sin(a) * r, v + (2.02 - Math.cos(a) * -1 * .3) * k, w]; });
  for (let i = 0; i < 12; i++) m.beam(curve[i], curve[i + 1], (.03 + .055 * Math.sin((i + .5) / 12 * Math.PI)) * k, .05 * k, i === 0 || i === 11);
}
function column(m, u, w, n) {
  m.post(u, w, .27, 0, 2.7);
  m.paint(LOOK.marble); m.box(u - .29, u + .29, 0, .12, w - .29, w + .29, ON); m.lathe(u, w, [[.27, .12], [.27, .2], [.2, .27], [.185, .34]], n); m.lathe(u, w, [[.185, .34], [.19, 1.2], [.165, 2.18]], n, {smooth: true}); m.lathe(u, w, [[.2, 2.18], [.2, 2.24], [.165, 2.26], [.27, 2.46]], n);
  m.paint(CARVED).box(u - .3, u + .3, 2.46, 2.64, w - .27, w + .27, ON | BOTTOM);
}

/** The prayer hall in the north, its five arches towards the courtyard, the great dome above. */
function hall(m) {
  const {near} = m, w = HALL, list = [-9.2, -4.9, 4.9, 9.2], mid = (BACKWALL + HALL) / 2;
  m.stand([[-A, BACKWALL], [A, BACKWALL], [A, HALL - .55], [-A, HALL - .55]], -1, HIGH); m.bump(-2.9, 2.9, 5.5, HIGH, HALL - .6, HALL + .4);
  for (const [a, b] of [[-A, -2.1], [2.1, A]]) m.bump(a, b, -1, HIGH, HALL - .6, HALL);
  // Towards the courtyard: doors of carved wood behind the arches.
  for (const [a, b, part] of [[-A, -2.9, list.slice(0, 2)], [2.9, A, list.slice(2)]]) { m.paint(STONE).pierced(a, b, 0, HIGH, w - .6, w, holes(part, 1.35, 0, 2.9, 1.5), {back: false}); for (const u of part) leaf(u, 1.35, 4.5, w - .5, 2.9, 1.5); }
  m.paint(STONE).pierced(-2.9, 2.9, 0, HIGH + 1.7, w - .6, w + .4, [{u: 0, half: 1.95, spring: 3.6, rise: 2.2}], {back: false, ends: true}); leaf(0, 1.95, 6, w - .5, 3.6, 2.2); m.rear(-2.9, HIGH, 2.9, HIGH + 1.7, w - .6);
  for (const s of [-1, 1]) m.bump(Math.min(s * 1.95, s * 2.9), Math.max(s * 1.95, s * 2.9), 0, HIGH, w - .6, w + .4);
  m.voussoirs(0, 3.6, 1.95, 2.2, w + .4, [DARK, STONE], {wide: .4, thick: .05, steps: near ? 8 : 3});
  m.paint(LOOK.zellige).box(-2.7, 2.7, 6.75, 7.75, w + .4, w + .43, FRONT); m.paint(CARVED); for (const v of [6.63, 7.75]) m.box(-2.9, 2.9, v, v + .12, w + .4, w + .5, FRONT | TOP | BOTTOM | LEFT | RIGHT); for (const u of [-1.5, 0, 1.5]) m.paint(CARVED).tablet(star(8, .42, .27, u, 7.25), w + .43, .05);
  for (const s of [-1, 1]) { m.paint(LOOK.zellige).box(s < 0 ? -9.55 : 2.9, s < 0 ? -2.9 : 9.55, 6.35, 6.75, w, w + .02, FRONT); m.paint(CARVED); for (const v of [6.25, 6.75]) m.box(s < 0 ? -9.55 : 2.9, s < 0 ? -2.9 : 9.55, v, v + .1, w, w + .08, FRONT | TOP | BOTTOM); }
  crown(m, -2.9, 2.9, HIGH + 1.7, w + .4); crown(m, -A, -2.9, HIGH, w); crown(m, 2.9, A, HIGH, w);
  function leaf(u, half, high, at, spring, rise) {
    m.paint(LOOK.darkwood).box(u - half, u + half, 0, high * .62, at - .06, at, FRONT);
    m.glow(NIGHT).wall(u - half, high * .62, u + half, spring + rise, at - .05);
    if (!near) return;
    m.paint(LOOK.wood); const n = 4, step = 2 * half / n, H = high * .62; for (let i = 0; i < n; i++) for (const [a, b] of [[.12, .36], [.4, .92]]) { const c = u - half + (i + .5) * step; m.box(c - step * .4, c + step * .4, H * a, H * b, at, at + .035, FRONT | LEFT | RIGHT | TOP | BOTTOM); m.paint(LOOK.bronze).tablet(star(8, step * .27, step * .17, c, H * (a + b) / 2), at + .035, .02); m.paint(LOOK.wood); }
    m.paint(LOOK.darkwood).lattice(u - half, u + half, H, spring + rise, at + .05, .3, .035); m.voussoirs(u, spring, half, rise, m.near && half > 1.5 ? w + .4 : w, [DARK, STONE], {wide: half > 1.5 ? .4 : .3, thick: .04, steps: 7}); m.paint(LOOK.bronze).box(u - .015, u + .015, 0, H, at, at + .05, FRONT);
  }
  // Its three other sides.
  const outer = (a, b, W, list) => { m.paint(STONE).pierced(a, b, 0, HIGH, W - .7, W, [...holes(list, .62, 3.4, 5.2, .8)], {back: false}); for (const u of list) screen(m, u, W, {sill: 3.4, spring: 5.2}); if (near) { m.paint(DARK).box(a, b, 0, .5, W, W + .06, FRONT | TOP); m.paint(CARVED).box(a, b, 6.9, 7.05, W, W + .07, FRONT | TOP | BOTTOM); } crown(m, a, b, HIGH, W); };
  m.within(0, 0, 0, Math.PI, () => outer(-A, A, -BACKWALL, [-11.5, -8, -4.5, 4.5, 8, 11.5]));
  m.within(0, 0, 0, Math.PI, () => { m.paint(STONE).box(-1.6, 1.6, 0, 6.2, -BACKWALL, -BACKWALL + .55, ON); m.bump(-1.6, 1.6, -2, 6, -BACKWALL, -BACKWALL + .55); }); // the niche inside stands out behind
  for (const s of [-1, 1]) m.within(0, 0, 0, s * Math.PI / 2, () => { const u = x => (s < 0 ? x : -x), [a, b] = [u(BACKWALL), u(HALL)].sort((p, q) => p - q); outer(a, b, A, [-13.6, -10.5, -7.4].map(u).sort((p, q) => p - q)); });
  m.sky(HIGH - 5, 5).paint(LOOK.slabs).floor([[-A, BACKWALL], [A, BACKWALL], [A, HALL], [-A, HALL]], HIGH);

  // The dome on its drum with sixteen windows.
  m.within(0, HIGH, mid, 0, () => {
    m.sky(-2, 4); const n = near ? 48 : 16, R = 4.75;
    m.paint(STONE).prism(ngon(4, 7.6, .5), 0, 1.1, {solid: false}); m.paint(CARVED).prism(ngon(8, 5.75, .5), 1.1, 1.9, {solid: false}); m.prism(ngon(8, 5.6, .5), 1.9, 2.05, {solid: false});
    if (near) m.around(16, 0, 0, () => { const half = Math.tan(Math.PI / 16) * R; m.paint(STONE).pierced(-half - .02, half + .02, 2.05, 4.6, R - .45, R, [{u: 0, half: .42, sill: .5, spring: 1.5, rise: .55}], {back: false}); m.glow('#7a5222').wall(-.42, 2.5, .42, 4.15, R - .3); m.paint(LOOK.darkwood).lattice(-.42, .42, 2.5, 4.15, R - .2, .28, .03); m.voussoirs(0, 3.55, .42, .55, R, [DARK, STONE], {wide: .18, thick: .04, steps: 4}); m.paint(CARVED).box(-half - .08, -half + .08, 2.05, 4.6, R - .05, R + .07, FRONT | LEFT | RIGHT); });
    else { m.paint(STONE).lathe(0, 0, [[R, 2.05], [R, 4.6]], n); m.glow('#5a3c18'); m.around(16, 0, 0, () => m.wall(-.4, 2.6, .4, 4, R + .02)); }
    m.paint(near ? LOOK.zellige : LOOK.turquoise).lathe(0, 0, [[R + .06, 4.6], [R + .06, 5.05]], n); m.paint(CARVED).lathe(0, 0, [[R + .06, 5.05], [R + .24, 5.15], [R + .24, 5.28], [R - .1, 5.36]], n);
    // Ribs run up and meet at the point.
    m.paint(CARVED, 1.02).lathe(0, 0, dome(R - .1, 6.3, 5.36, near ? 16 : 7), near ? 192 : 24, {smooth: true, wave: near ? a => 1 + .022 * Math.abs(Math.sin(a * Math.PI * 24)) ** .7 : null});
    finial(m, 0, 11.55, 1.25);
  });
  for (const s of [-1, 1]) m.within(s * 10.4, HIGH, mid, 0, () => { const n = near ? 24 : 10; m.sky(-2, 4).paint(STONE).prism(ngon(8, 2.5, .5), 0, .8, {solid: false}); m.lathe(0, 0, [[2.05, .8], [2.05, 1.6]], n); m.paint(CARVED).lathe(0, 0, [[2.05, 1.6], [2.18, 1.66], [2.18, 1.78], [2, 1.82]], n); m.lathe(0, 0, dome(1.98, 2.5, 1.82, near ? 10 : 5), near ? 96 : 14, {smooth: true, wave: near ? a => 1 + .022 * Math.abs(Math.sin(a * Math.PI * 16)) ** .7 : null}); finial(m, 0, 4.28, .6); });
  m.sky(0, 7);
}

/** The minaret in the corner beside the gate: square, then eight sides, then round, with two balconies. */
function minaret(m) {
  const {near} = m, B = 2.2;
  m.within(-A + B - .05, 0, GATE - B + .05, 0, () => {
    m.bump(-B, B, -1, 13, -B, B);
    m.around(4, 0, 0, k => {
      const list = near ? [{u: 0, half: .5, sill: 7.6, spring: 9.3, rise: .7}] : []; for (let c = 0; c < 21; c++) { m.paint(c % 2 ? DARK : STONE); if (c < 13 || c > 18) m.box(-B, B, c * .56, c * .56 + .56, B, B, FRONT); }
      m.paint(STONE); if (near) m.pierced(-B, B, 7.28, 10.64, B - .4, B, list.map(h => ({...h, sill: h.sill - 7.28, spring: h.spring - 7.28})), {back: false}); else m.wall(-B, 7.28, B, 10.64, B);
      m.glow(NIGHT).wall(-.5, 7.6, .5, 10, near ? B - .3 : B + .02); if (near) { m.paint(LOOK.darkwood).lattice(-.5, .5, 7.6, 10, B - .18, .25, .03); m.voussoirs(0, 9.3, .5, .7, B, [DARK, STONE], {wide: .24, thick: .05}); }
    });
    const n = near ? 32 : 10; m.sky(0, 9);
    m.paint(CARVED).prism(ngon(4, (B + .14) * Math.SQRT2, .5), 11.76, 12.05, {solid: false}); m.prism(ngon(4, (B - .05) * Math.SQRT2, .5), 12.05, 12.4, {solid: false});
    // From four sides to eight.
    const low = [], up = []; for (let k = 0; k < 8; k++) { const a = (k + .5) / 8 * TAU, c = Math.floor((k + 0) / 2) / 4 * TAU + TAU / 8, q = (B - .1) * Math.SQRT2; low.push([Math.sin(c) * q, 12.4, Math.cos(c) * q]); up.push([Math.sin(a) * 2.02, 13.7, Math.cos(a) * 2.02]); }
    m.paint(STONE); for (let k = 0; k < 8; k++) { const j = (k + 1) % 8; m.s.sheet(low[k], low[j], up[j], up[k]); if (low[k] === low[j] || Math.hypot(low[k][0] - low[j][0], low[k][2] - low[j][2]) < .01) m.s.sheet(low[k], up[j], up[k], up[k]); }
    m.around(8, 0, 0, () => { const R = 1.87, half = Math.tan(Math.PI / 8) * R; m.paint(STONE); if (near) { m.pierced(-half, half, 13.7, 20.3, R - .22, R, [{u: 0, half: half - .2, sill: .6, spring: 4.6, rise: .8}], {back: false}); m.paint(CARVED).wall(-half + .2, 14.3, half - .2, 19.2, R - .2); m.paint(LOOK.zellige).box(-half + .24, half - .24, 16.3, 17.3, R - .2, R - .17, FRONT); m.voussoirs(0, 18.3, half - .2, .8, R, [DARK, STONE], {wide: .17, thick: .03, steps: 4}); m.paint(CARVED).lathe(half, R, [[.09, 13.7], [.09, 20.3]], 6); } else { m.wall(-half, 13.7, half, 20.3, R); m.paint(LOOK.zellige).wall(-half + .2, 16.3, half - .2, 17.3, R + .02); } });
    balcony(20.3, 1.95, 3.0, true); m.pool(0, 22.12, 0, 2.9, .6);
    m.paint(STONE).lathe(0, 0, [[1.35, 22.1], [1.35, 22.5], [1.22, 22.6]], n); m.lathe(0, 0, [[1.22, 22.6], [1.16, 25], [1.12, 27.2]], near ? 96 : 10, {smooth: true, wave: near ? a => 1 + .05 * Math.abs(Math.sin(a * Math.PI * 12)) : null}); m.glow(NIGHT).box(-.3, .3, 22.15, 24, 1.1, 1.36, FRONT); m.paint(CARVED); m.box(-.42, -.3, 22.1, 24.1, 1.1, 1.4, ON); m.box(.3, .42, 22.1, 24.1, 1.1, 1.4, ON); m.box(-.5, .5, 24.1, 24.3, 1.1, 1.45, ON | BOTTOM);
    balcony(27.2, 1.2, 1.95, false);
    m.paint(LOOK.marble); for (const [u, w] of ngon(8, .92, .5)) m.lathe(u, w, [[.11, 28.6], [.075, 28.75], [.07, 30.5], [.12, 30.7], [.12, 30.8]], near ? 8 : 4);
    m.glow('#c98f45').lathe(0, 0, [[.4, 28.6], [.4, 30.6]], 10);
    m.paint(CARVED).lathe(0, 0, [[1.1, 30.8], [1.1, 31.2], [1.35, 31.35], [1.35, 31.5], [1, 31.55]], n); m.floor(ngon(near ? 24 : 8, 1.1), 30.8, {down: true, sky: .5});
    m.lathe(0, 0, [[.92, 31.55], [1.16, 32.1], [1.2, 32.6], [1.02, 33.3], [.66, 33.95], [.34, 34.4], [.16, 34.75]], n, {smooth: true}); finial(m, 0, 34.7, .95);

    function balcony(v, r0, r1, large) {
      const steps = large ? 4 : 3, high = large ? 1.65 : 1.2;
      for (let k = 0; k < steps; k++) { const a = r0 + (r1 - r0) * k / steps, b = r0 + (r1 - r0) * (k + 1) / steps, y0 = v + high * k / steps, y1 = v + high * (k + 1) / steps; m.paint(CARVED).lathe(0, 0, [[a, y0], [a + .05, y0 + .05], [b - .05, y1 - .02], [b, y1]], near ? 16 : 8); if (near) for (let i = 0; i < 16; i++) m.within(0, 0, 0, (i + (k % 2) * .5) / 16 * TAU, () => m.box(-.09, .09, y0 + .04, y1 - .06, a - .1, b + .03, FRONT | LEFT | RIGHT | BOTTOM)); }
      const top = v + high; m.paint(CARVED).lathe(0, 0, [[r1, top], [r1 + .1, top + .04], [r1 + .1, top + .16], [r1 - .5, top + .16]], n); m.floor(ngon(16, r1), top + .15);
      m.around(16, 0, 0, () => { const R = r1 * Math.cos(Math.PI / 16), half = Math.tan(Math.PI / 16) * R; if (near && large) { m.paint(CARVED).box(-half, half, top + .16, top + .3, R - .12, R, ON); m.box(-half, half, top + .95, top + 1.1, R - .14, R + .03, ON | BOTTOM); m.lattice(-half + .06, half - .06, top + .3, top + .95, R - .03, .32, .05); m.box(-half - .06, -half + .06, top + .16, top + 1.25, R - .14, R + .03, ON); } else m.paint(CARVED).box(-half, half, top + .16, top + (large ? 1.1 : .75), R - .1, R, ON); });
    }
  });
}

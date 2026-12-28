// Builds one house of the plan: walls with holes for windows, shops, balconies, cornices, a roof with things on it.
// The same plot always gives the same house. `near` makes it with every sill in place, otherwise the material draws the windows
// on plain walls (surface-material.js) at exactly the same places.
import {KIND, SIDES, Shape} from './shape.js';
import {QUARTER_STYLES, S, SIGNS, STYLES, TURNED, W, css, isBrick, windowOf} from './looks.js';

const {FRONT, BACK, LEFT, RIGHT, TOP, BOTTOM, SHELF, ON} = SIDES, FACE = FRONT | LEFT | RIGHT;
export function random(a) { return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const pick = (rng, list) => list[Math.floor(rng() * list.length)];
const between = (rng, a, b) => a + (b - a) * rng();
const shaded = (c, k) => c.map(v => Math.min(1, v * k));

/** What a house looks like, before anything is built. */
export function designOf(plot) {
  const rng = random(plot.seed), name = plot.style ?? pick(rng, QUARTER_STYLES[plot.use] ?? QUARTER_STYLES.flats), style = STYLES[name], win = windowOf(style.window);
  const [wall, colour] = pick(rng, style.wall), tint = shaded(colour, between(rng, .94, 1.04));
  const design = {
    name, style, rng, tint, wall, trim: style.trim, base: style.base, seed: Math.floor(rng() * 256),
    ground: plot.ground, groundHigh: plot.use === 'old' ? 3.5 : {shop: 4.3, lobby: 4.6, home: 3.5}[plot.ground] * between(rng, .96, 1.06), floorHigh: win.floor * between(rng, .97, 1.05), floors: Math.max(1, plot.floors),
    parapet: style.roof === 'terrace' ? 1.05 : .75, lamp: pick(rng, ['#ffd9a0', '#ffe4bc', '#fff0d8']), shutter: style.shutters && css(pick(rng, style.shutters)), awning: css(pick(rng, ['#8f2f2a', '#2f4a3c', '#24384a', '#c98a2e', '#d9cfbb', '#4a3a55']))
  };
  design.eaves = design.groundHigh + (design.floors - 1) * design.floorHigh;
  return design;
}

/** The outline with the corner towards two streets cut off, where the style does that. */
function outlineOf(plot, design) {
  const {poly, sides} = plot, out = [], kinds = [], n = poly.length, cutting = plot.corner && !plot.tower && plot.use !== 'houses' && n > 3 && ['parisian', 'deco', 'stucco', 'townhouse', 'loft'].includes(design.name);
  for (let i = 0; i < n; i++) {
    const a = poly[(i + n - 1) % n], p = poly[i], b = poly[(i + 1) % n], la = Math.hypot(p[0] - a[0], p[1] - a[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    if (cutting && sides[i] === 'front' && sides[(i + n - 1) % n] === 'front' && la > 8 && lb > 8) {
      const c = 2.3;
      out.push([p[0] + (a[0] - p[0]) * c / la, p[1] + (a[1] - p[1]) * c / la], [p[0] + (b[0] - p[0]) * c / lb, p[1] + (b[1] - p[1]) * c / lb]);
      kinds.push('front', sides[i]);
    } else { out.push(p); kinds.push(sides[i]); }
  }
  return {poly: out, kinds};
}

/** A polygon with each side moved inwards by its own distance. */
export function inset(poly, by) {
  const n = poly.length, lines = poly.map((a, i) => { const b = poly[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], k = typeof by === 'number' ? by : by[i]; return {p: [a[0] - d[1] * k, a[1] + d[0] * k], d}; });
  return poly.map((p, i) => {
    const a = lines[(i + n - 1) % n], b = lines[i], k = a.d[0] * b.d[1] - a.d[1] * b.d[0];
    if (Math.abs(k) < .08) return b.p;
    const t = ((b.p[0] - a.p[0]) * b.d[1] - (b.p[1] - a.p[1]) * b.d[0]) / k;
    return [a.p[0] + a.d[0] * t, a.p[1] + a.d[1] * t];
  });
}

/**
 * plot: as plan/parcels.js makes them. ground(x, z): height of the pavement. out: {solid: Shape, cut: Shape, glows: [], solids: []};
 * glows are lamps [x, z, reach, colour, power] for the light on the ground, solids are what one bumps into {outline, from, to}.
 */
export function buildHouse(plot, ground, out, near) {
  const d = Object.assign(designOf(plot), {street: ground, number: plot.id.split('-').reduce((sum, v, i) => sum + v * (i ? 5 : 11), 0)}), {poly, kinds} = outlineOf(plot, d), n = poly.length, s = out.solid;
  const heights = poly.map((p, i) => ({y: ground(p[0], p[1]), front: kinds[i] === 'front' || kinds[(i + n - 1) % n] === 'front'}));
  const y = Math.max(...heights.filter(h => h.front).map(h => h.y)) + (d.ground === 'home' ? .32 : .02), low = Math.min(...heights.map(h => h.y)) - y - .3;
  s.light(y, 15);
  if (plot.tower) return tower(plot, poly, y, low, d, out, near);
  const walls = poly.map((a, i) => {
    const b = poly[(i + 1) % n], long = Math.hypot(a[0] - b[0], a[1] - b[1]);
    return {i, a, b, long, dx: (a[0] - b[0]) / long, dz: (a[1] - b[1]) / long, kind: kinds[i], before: kinds[(i + 1) % n], after: kinds[(i + n - 1) % n]};
  }).filter(w => w.long > .3);
  // The door of homes is in the longest front.
  const main = walls.filter(w => w.kind === 'front').reduce((a, b) => (b.long > a.long ? b : a), walls[0]), free = d.style.free || plot.use === 'houses';
  for (const w of walls) {
    s.at(w.b[0], w.b[1], w.dx, w.dz, y);
    if (w.kind === 'side' && !free) blank(s, w, d, low);
    else if (w.kind === 'front' || free) facade(w, d, out, near, low, w === main, free && w.kind !== 'front');
    else back(s, w, d, low);
  }
  const top = roof(poly, kinds, walls, y, d, out, near);
  out.solids.push({outline: poly, from: y + low, to: top});
  return d;
}

const wallPaint = (s, d, k = 1) => s.paint(d.wall, k === 1 ? d.tint : shaded(d.tint, k));

function blank(s, w, d, low) {
  const top = d.eaves + (d.style.roof === 'mansard' ? 3.3 : d.style.roof === 'hip' ? 0 : d.parapet);
  s.paint(d.wall === S.corrugated || d.wall === S.metal_painted ? S.plaster_stained : d.wall, shaded(d.tint, .9));
  s.wall(0, low, w.long, Math.min(top, 9)); if (top > 9) s.wall(0, 9, w.long, top);
}

function back(s, w, d, low) {
  const row = d.name === 'oldtown' ? 'small' : 'sash', win = windowOf(row), bays = Math.max(1, Math.round((w.long - .6) / win.bay)), floors = d.floors, high = d.eaves, plain = isBrick(d.wall) || d.wall === S.limestone_rough ? d.wall : S.plaster_stained;
  s.paint(plain, shaded(d.tint, .92), KIND.facade, W[row], d.seed);
  const mid = Math.min(high, 9), t = mid / high * floors;
  s.wall(0, 0, w.long, mid, 0, [0, 0, bays, t]); if (high > mid) s.wall(0, mid, w.long, high, 0, [0, t, bays, floors]);
  s.paint(plain, shaded(d.tint, .82)).wall(0, low, w.long, 0);
  if (d.style.roof !== 'mansard' && d.style.roof !== 'hip') s.wall(0, high, w.long, high + d.parapet);
}

/** One side of a house towards a street. */
function facade(w, d, out, near, low, main, quiet) {
  const {solid: s} = out, {style} = d, win = windowOf(style.window), pier = w.long < 5 ? .25 : style.window === 'curtain' ? 0 : .5, bays = Math.max(1, Math.round((w.long - 2 * pier) / win.bay));
  const f = {w, pier, bays, wide: (w.long - 2 * pier) / bays, quiet};
  if (d.ground === 'shop' && !quiet && w.long > 2.6) shops(f, d, out, near, low); else if (d.ground === 'lobby' && !quiet && w.long > 4) lobby(f, d, out, near, low, main); else homeFloor(f, d, out, near, low, main);
  if (d.floors > 1) near ? storeysNear(f, d, out) : storeysFar(f, d, out);
  trimming(f, d, out, near);
}

const specialAt = (f, d, j, i) => !f.quiet && d.style.balcony?.on(j, i, d.floors, f.bays) && f.w.long > 3;

function storeysFar(f, d, out) {
  const {solid: s} = out, {w, pier, bays} = f, {style, floors, floorHigh: F, groundHigh: G} = d, whole = style.balcony?.wide === 'row', L = w.long, main = W[style.window];
  const edge = pier / f.wide; // the piers at the ends belong to the first and last bay, whose windows start later
  const strip = (from, to, row) => { // storeys from..to-1
    const y0 = G + (from - 1) * F, y1 = G + (to - 1) * F;
    s.paint(d.wall, d.tint, KIND.facade, row, d.seed); s.wall(pier, y0, L - pier, y1, 0, [0, from, bays, to]);
    if (edge > .01) { wallPaint(s, d); s.wall(0, y0, pier, y1); s.wall(L - pier, y0, L, y1); }
  };
  let from = 1;
  for (let j = 1; j <= floors; j++) {
    const special = j < floors && whole && style.balcony.on(j, 0, floors, bays) && !f.quiet, cut = j === floors || special || j - from >= 3; // three storeys a piece, so that the light can change upwards
    if (!cut) continue;
    if (j > from) strip(from, j, main);
    if (special) { strip(j, j + 1, W[style.balcony.window]); from = j + 1; } else from = j;
  }
  if (style.balcony) for (let j = 1; j < floors; j++) for (let i = 0; i < (whole ? 1 : bays); i++) if (specialAt(f, d, j, i)) {
    const b = style.balcony, y = G + (j - 1) * F, u0 = whole ? pier : pier + i * f.wide + .1, u1 = whole ? L - pier : u0 + f.wide - .2;
    s.paint(d.trim[0], shaded(d.trim[1], b.rail === 1 ? 1 : .8)); s.box(u0, u1, y - .16, b.rail === 1 ? y : y + .95, 0, b.deep, b.rail === 1 ? FRONT | BOTTOM | TOP : SHELF);
  }
}

function storeysNear(f, d, out) {
  const {solid: s} = out, {w, pier, bays, wide} = f, {style, floors, floorHigh: F, groundHigh: G} = d, L = w.long, whole = style.balcony?.wide === 'row';
  for (let j = 1; j < floors; j++) {
    const y = G + (j - 1) * F, shift = style.stagger && j % 2 ? wide * .24 : 0;
    let edge = 0;
    for (let i = 0; i < bays; i++) {
      const special = specialAt(f, d, j, i), name = special ? style.balcony.window : style.window, win = windowOf(name), kx = wide / win.bay, ky = F / win.floor;
      const u = pier + i * wide + shift * (i < bays - 1 ? 1 : 0), u0 = u + (win.bay - win.w) / 2 * kx, u1 = u0 + win.w * kx, v0 = y + win.sill * ky, v1 = v0 + win.h * ky;
      wallPaint(s, d); s.wall(edge, y, u0, y + F); s.wall(u0, y, u1, v0);
      if (style.spandrel) { s.paint(S.metal_painted, style.spandrel); s.box(u0, u1, y - .25, v0 - .12, 0, .03, FRONT); wallPaint(s, d); }
      hole(s, d, win, W[name], i, j, u0, u1, v0, v1, y + F);
      if (style.surround) { s.paint(...d.trim); const t = style.surround; s.box(u0 - t, u0, v0, v1 + t, 0, .045, FACE); s.box(u1, u1 + t, v0, v1 + t, 0, .045, FACE); s.box(u0, u1, v1, v1 + t, 0, .045, FRONT | BOTTOM); s.box(u0 - t - .06, u1 + t + .06, v1 + t, v1 + t + .09, 0, .13, SHELF); }
      if (!special && win.sill > .3 && !style.glass) { s.paint(...d.trim); s.box(u0 - .07, u1 + .07, v0 - .09, v0, -.02, .1, SHELF); }
      if (d.shutter && !special) { s.paint(S.shutter, d.shutter); const t = (u1 - u0) / 2; if (u0 - t > edge + .02) s.box(u0 - t - .02, u0 - .02, v0, v1, .015, .06, FACE | TOP | BOTTOM); if (u1 + t < L - .05) s.box(u1 + .02, u1 + t + .02, v0, v1, .015, .06, FACE | TOP | BOTTOM); }
      if (special && !whole) balcony(out, d, u + .1, u + wide - .1, y);
      if (style.oriel && !special && (i * 7 + j * 3 + d.seed) % 4 === 0) oriel(s, d, u0 - .25, u1 + .25, y + .55, v1 + .3);
      edge = u1;
    }
    wallPaint(s, d); s.wall(edge, y, L, y + F);
    if (whole && !f.quiet && style.balcony.on(j, 0, floors, bays)) balcony(out, d, Math.min(pier, .3), L - Math.min(pier, .3), y);
    if (style.fins) { s.paint(...d.trim); s.box(0, L, y + F - .22, y + F + .08, 0, style.fins, FRONT | TOP | BOTTOM | LEFT | RIGHT); }
  }
}

/** The wall above, the sides and the glass of one window. Glass and frame are drawn by the material. */
function hole(s, d, win, row, i, j, u0, u1, v0, v1, top) {
  const deep = -win.reveal, at = [i + (win.bay - win.w) / 2 / win.bay, j + win.sill / win.floor, i + (win.bay + win.w) / 2 / win.bay, j + (win.sill + win.h) / win.floor], shade = s.shade;
  const rise = win.arch * (v1 - v0) / win.h, spring = v1 - rise, curve = t => spring + rise * (1 - (2 * t - 1) ** 2), steps = rise ? 6 : 1;
  for (let k = 0; k < steps; k++) {
    const a = k / steps, b = (k + 1) / steps, ua = u0 + (u1 - u0) * a, ub = u0 + (u1 - u0) * b, va = rise ? curve(a) : v1, vb = rise ? curve(b) : v1;
    s.shade = shade; s.quad(s.put(ua, va, 0, 0, 0, 1, ua, va), s.put(ub, vb, 0, 0, 0, 1, ub, vb), s.put(ub, top, 0, 0, 0, 1, ub, top), s.put(ua, top, 0, 0, 0, 1, ua, top));
    s.shade = shade * .62; s.quad(s.put(ua, va, 0, 0, -1, 0, ua, 0), s.put(ua, va, deep, 0, -1, 0, ua, deep), s.put(ub, vb, deep, 0, -1, 0, ub, deep), s.put(ub, vb, 0, 0, -1, 0, ub, 0));
  }
  s.shade = shade * .74;
  s.quad(s.put(u0, v0, 0, 1, 0, 0, 0, v0), s.put(u0, v0, deep, 1, 0, 0, -deep, v0), s.put(u0, spring, deep, 1, 0, 0, -deep, spring), s.put(u0, spring, 0, 1, 0, 0, 0, spring));
  s.quad(s.put(u1, v0, deep, -1, 0, 0, -deep, v0), s.put(u1, v0, 0, -1, 0, 0, 0, v0), s.put(u1, spring, 0, -1, 0, 0, 0, spring), s.put(u1, spring, deep, -1, 0, 0, -deep, spring));
  s.quad(s.put(u0, v0, 0, 0, 1, 0, u0, 0), s.put(u1, v0, 0, 0, 1, 0, u1, 0), s.put(u1, v0, deep, 0, 1, 0, u1, deep), s.put(u0, v0, deep, 0, 1, 0, u0, deep));
  s.shade = shade;
  const {layer, r, g, b} = s; s.paint(layer, d.tint, KIND.pane, row, d.seed); s.wall(u0, v0, u1, v1, deep, at); s.paint(layer); Object.assign(s, {r, g, b});
}

const RAIL = [null, .98, 1.02, 1.05];
function balcony({solid: s, cut}, d, u0, u1, y) {
  const {rail, deep} = d.style.balcony, high = RAIL[rail];
  s.paint(...d.trim); s.box(u0, u1, y - .17, y + .01, 0, deep, SHELF);
  if (rail === 1) for (const u of [u0 + .25, u1 - .25]) s.box(u - .06, u + .06, y - .5, y - .17, 0, deep * .7, FACE | BOTTOM);
  s.paint(S.metal_painted, rail === 1 ? css('#1f2224') : css('#8a9094'));
  s.box(u0, u1, y + high - .035, y + high, deep - .05, deep, ON | BOTTOM); s.box(u0, u0 + .04, y + high - .035, y + high, 0, deep, ON); s.box(u1 - .04, u1, y + high - .035, y + high, 0, deep, ON);
  copyPlace(cut, s); cut.paint(rail, rail === 1 ? css('#1b1e20') : rail === 2 ? css('#5d6468') : css('#b9cdc9'), KIND.surface, 0, d.seed);
  cut.wall(u0, y, u1, y + high, deep - .02); cut.sheet([u0 + .02, y, 0], [u0 + .02, y, deep], [u0 + .02, y + high, deep], [u0 + .02, y + high, 0]); cut.sheet([u1 - .02, y, deep], [u1 - .02, y, 0], [u1 - .02, y + high, 0], [u1 - .02, y + high, deep]);
}
const copyPlace = (to, from) => { to.at(from.ox, from.oz, from.dx, from.dz, from.oy); to.light(from.ground, from.open, from.shade); };

/** A closed wooden bay window, as in old Arab towns. */
function oriel(s, d, u0, u1, v0, v1) {
  s.paint(S.boards_warm, [.86, .82, .8]); s.box(u0, u1, v0, v1, 0, .62, SHELF); s.box(u0 - .06, u1 + .06, v1, v1 + .1, 0, .75, SHELF); s.box(u0 - .04, u1 + .04, v0 + .75, v0 + .82, 0, .67, SHELF); s.box(u0 - .04, u1 + .04, v0 - .06, v0 + .02, 0, .67, SHELF);
  s.paint(S.slats_wood, [.72, .68, .66]); const n = 7, wide = (u1 - u0 - .16) / n;
  for (let i = 0; i < n; i++) s.box(u0 + .1 + i * wide, u0 + .06 + (i + 1) * wide, v0 + .9, v1 - .12, .6, .635, FRONT | LEFT | RIGHT);
  s.paint(S.boards_warm, [.8, .76, .74]); for (const u of [u0 + .15, u1 - .25]) s.box(u, u + .1, v0 - .4, v0 - .06, 0, .45, FACE | BOTTOM);
}

/** Bands, pilasters, cornice and the wall above the top floor. */
function trimming(f, d, out, near) {
  const {solid: s} = out, {w, pier, bays, wide} = f, {style, eaves: E, groundHigh: G, floors, floorHigh: F} = d, L = w.long, a = w.before === 'side' ? 0 : 1, b = w.after === 'side' ? 0 : 1; // bands meet at corners
  const band = (v0, v1, deep, sides = FRONT | TOP | BOTTOM | LEFT | RIGHT) => s.box(-a * deep, L + b * deep, v0, v1, 0, deep, sides);
  if (floors > 1) { s.paint(...d.trim); band(G - .16, G + .1, .14); }
  if (near && style.course) for (let j = 2; j < floors; j++) band(G + (j - 1) * F - style.course[0], G + (j - 1) * F, style.course[1]);
  if (style.pilasters && floors > 1) { wallPaint(s, d, .97); for (let i = 0; i <= bays; i++) { if (!near && i % 2) continue; const u = Math.min(L - style.pilasters / 2, Math.max(style.pilasters / 2, pier + i * wide)); s.box(u - style.pilasters / 2, u + style.pilasters / 2, G + .1, E, 0, .16, FACE); } }
  const flat = style.roof === 'flat' || style.roof === 'terrace', P = flat ? d.parapet : 0, dent = (v0, v1, deep, step, size) => { if (near) for (let u = step / 2; u < L; u += step) s.box(u - size / 2, u + size / 2, v0, v1, 0, deep, FACE | BOTTOM); };
  if (P) { wallPaint(s, d); s.wall(0, E, L, E + P); }
  s.paint(...d.trim);
  if (style.cornice === 'classic') { band(E - .5, E - .4, .08); dent(E - .22, E - .06, .34, .42, .16); band(E - .06, E + .1, .42); band(E + .1, E + .22, .52); if (P) band(E + P, E + P + .1, .1); }
  if (style.cornice === 'corbel') { wallPaint(s, d, .95); band(E - .35, E - .2, .07); dent(E - .2, E + .05, .16, .5, .25); band(E + .05, E + .25, .2); s.paint(...d.trim); band(E + P, E + P + .12, .16); }
  if (style.cornice === 'simple') { band(E - .15, E + .02, .18); band(E + .02, E + .14, .3); if (P) band(E + P, E + P + .08, .06); }
  if (style.cornice === 'step') { band(E - .1, E + .15, .2); wallPaint(s, d); s.box(L * .3, L * .7, E + P, E + P + .9, -.35, .05, ON); s.paint(...d.trim); s.box(L * .3 - .05, L * .7 + .05, E + P + .9, E + P + 1, -.4, .12, ON | BOTTOM); band(E + P, E + P + .1, .1); }
  if (style.cornice === 'thin' || style.cornice === 'none') band(E + P - .02, E + P + .06, style.cornice === 'thin' ? .12 : .05);
  if (style.cornice === 'crenel') { wallPaint(s, d, .97); if (near) for (let u = .25; u < L - .3; u += .8) s.box(u, u + .45, E + P, E + P + .42, -.22, 0, ON); s.paint(...d.trim); if (near) for (let u = .6; u < L - .4; u += 1.1) s.box(u - .06, u + .06, E - .35, E - .22, 0, .4, FACE | TOP | BOTTOM); }
  if (P) { wallPaint(s, d, .9); s.box(0, L, E, E + P, -.24, 0, BACK | TOP); }
}

/** Steps from the pavement up to a door whose threshold is at the height of the present place; u: middle of the door. One can walk on them. */
function steps(out, d, near, u, wide) {
  const {solid: s} = out, spot = (a, b) => [s.ox + s.dx * a - s.dz * b, s.oz + s.dz * a + s.dx * b], rise = s.oy - d.street(...spot(u, .5));
  if (rise < .05) return;
  const n = Math.ceil(rise / .18), high = rise / n;
  s.paint(S.granite, [.95, .93, .9]);
  for (let j = 0; j < n; j++) {
    const a = u - wide / 2 - j * .06, b = u + wide / 2 + j * .06, deep = .42 + j * .29;
    if (near) s.box(a, b, -rise - .25, -j * high, -.3, deep, SHELF & ~BOTTOM);
    out.solids.push({outline: [spot(a, 0), spot(b, 0), spot(b, deep), spot(a, deep)], from: s.oy - rise - .5, to: s.oy - j * high});
  }
}

/** Shops side by side: glass, a door, a sign, now and then an awning. */
function shops(f, d, out, near, low) {
  const {solid: s} = out, {w} = f, L = w.long, G = d.groundHigh, n = Math.max(1, Math.round(L / 6.2)), wide = L / n, H = Math.min(3.3, G - .8), rng = random(d.seed * 977 + w.i * 31), fascia = G - H - .22;
  const heightAt = u => d.street(s.ox + s.dx * u, s.oz + s.dz * u);
  s.paint(...d.base); s.wall(0, low, L, 0);
  for (let i = 0; i < n; i++) {
    const a = i * wide, b = a + wide, sign = (d.number + w.i * 3 + i * 7) % SIGNS.length, [room, , , board] = SIGNS[sign], row = W[`shop${room}`], pillar = wide < 4 ? .2 : .32, u0 = a + pillar, u1 = b - pillar, hasAwning = rng() < (d.style.awning ?? .4), paint = css(board);
    s.paint(...d.base); s.box(a, u0, 0, G, -.3, .05, FACE); s.box(u1, b, 0, G, -.3, .05, FACE); s.wall(u0, H + fascia, u1, G);
    s.paint(S.metal_painted, paint); s.box(u0, u1, H, H + fascia, -.3, .1, FRONT | BOTTOM | TOP);
    const signWide = Math.min(4.4, (u1 - u0) * .92), mid = (u0 + u1) / 2, high = Math.min(signWide / 8, fascia - .06), c = sign % 2, r = Math.floor(sign / 2);
    s.paint(0, [1, 1, 1], KIND.sign, 0, sign); s.wall(mid - high * 4, H + fascia / 2 - high / 2, mid + high * 4, H + fascia / 2 + high / 2, .112, [c / 2, (r + 1) / 16, (c + 1) / 2, r / 16]);
    const slope = heightAt(u1) - heightAt(u0), door = (Math.abs(slope) > .06 ? slope < 0 : rng() < .5) ? u0 + .15 : u1 - 1.2, glass = (x0, y0, x1, y1) => s.wall(x0, y0, x1, y1, -.28, [i + (x0 - u0) / (u1 - u0), y0 / 3.5, i + (x1 - u0) / (u1 - u0), y1 / 3.5]);
    s.paint(S.metal_painted, paint, KIND.pane, row, d.seed + i);
    if (!near) glass(u0, .05, u1, H);
    else {
      glass(u0, .5, u1, H); glass(door, .06, door + 1.05, .5);
      s.paint(S.metal_painted, shaded(paint, .9)); // stall risers and the frame of the door
      if (door > u0 + .3) s.box(u0, door, 0, .5, -.3, -.14, FRONT | TOP | RIGHT); else s.box(door + 1.05, u1, 0, .5, -.3, -.14, FRONT | TOP | LEFT);
      for (const u of [door - .05, door + 1.05]) s.box(u - .02, u + .05, 0, H, -.3, -.2, FACE); s.box(door, door + 1.05, 2.25, 2.35, -.3, -.2, FRONT | BOTTOM | TOP);
      s.paint(S.metal_brushed, [.8, .78, .72]).box(door + .84, door + .87, .9, 1.4, -.22, -.17, FACE);
      s.paint(S.granite, [.86, .84, .8]); s.quad(s.put(u0, .015, -.3, 0, 1, 0, u0, .3), s.put(u0, .015, .05, 0, 1, 0, u0, -.05), s.put(u1, .015, .05, 0, 1, 0, u1, -.05), s.put(u1, .015, -.3, 0, 1, 0, u1, .3));
      if (!hasAwning) { s.paint(S.metal_painted, [.15, .15, .16]); for (const u of [u0 + .6, mid, u1 - .6]) { s.box(u - .015, u + .015, H + fascia + .02, H + fascia + .05, .05, .42, SHELF); s.paint(S.metal_painted, css(d.lamp), KIND.glow, 0, 255); s.box(u - .05, u + .05, H + fascia - .04, H + fascia + .02, .36, .46, SHELF); s.paint(S.metal_painted, [.15, .15, .16]); } }
    }
    steps(out, d, near, door + .52, 1.3);
    if (hasAwning) {
      const v0 = H + .02, v1 = H - .62, deep = 1.25, light = shaded(d.awning, 1.05), spot = (a, b) => [s.ox + s.dx * a - s.dz * b, s.oz + s.dz * a + s.dx * b];
      out.solids.push({outline: [spot(u0, 0), spot(u1, 0), spot(u1, deep), spot(u0, deep)], from: s.oy + v1 - .2, to: s.oy + v0});
      s.paint(S.canvas, light); s.sheet([u0, v1, deep], [u1, v1, deep], [u1, v0, .1], [u0, v0, .1]); s.box(u0, u1, v1 - .2, v1, deep - .015, deep, FRONT | BACK);
      s.shade *= .7; s.paint(S.canvas, light); s.sheet([u1, v1, deep], [u0, v1, deep], [u0, v0 - .01, .1], [u1, v0 - .01, .1]); s.shade /= .7;
    }
    const x = s.ox + s.dx * mid - s.dz * 1.4, z = s.oz + s.dz * mid + s.dx * 1.4;
    out.glows.push([x, z, 5.2, [1, .84, .64], .4]);
  }
}

function lobby(f, d, out, near, low, main) {
  const {solid: s} = out, L = f.w.long, G = d.groundHigh, bays = Math.max(1, Math.round((L - .8) / 3.2)), wide = (L - .8) / bays;
  s.paint(...d.base); s.wall(0, low, L, .12); s.wall(0, G - .75, L, G);
  for (let i = 0; i <= bays; i++) { const u = .4 + i * wide, a = i ? u - .15 : 0, b = i < bays ? u + .15 : L; s.box(a, b, 0, G - .75, -.35, .04, FACE); }
  s.box(0, L, G - .78, G - .75, -.35, 0, FRONT | BOTTOM);
  s.paint(d.base[0], d.base[1], KIND.pane, W.lobby, d.seed);
  for (let i = 0; i < bays; i++) s.wall(.4 + i * wide + .15, .12, .4 + (i + 1) * wide - .15, G - .75, -.33, [i + .05, .03, i + .95, .83]);
  if (main) {
    const u = .4 + (Math.floor(bays / 2) + .5) * wide; s.paint(S.metal_painted, [.2, .21, .22]); s.box(u - 2.1, u + 2.1, 3.0, 3.18, 0, 1.9, SHELF);
    for (const k of [-1.05, 0, 1.05]) s.box(u + k - .035, u + k + .035, .12, 2.45, -.33, -.27, FACE); s.box(u - 1.05, u + 1.05, 2.4, 2.47, -.33, -.27, FRONT | BOTTOM); s.box(u - 1.05, u + 1.05, .12, .3, -.33, -.27, FRONT | TOP); // a glass door of two leaves
    s.paint(S.metal_brushed, [.86, .86, .86]); for (const k of [-.12, .09]) s.box(u + k, u + k + .03, .85, 1.75, -.24, -.21, ON);
    s.paint(S.metal_painted, css('#fff0d8'), KIND.glow, 0, 200); if (near) for (const k of [-1.2, 0, 1.2]) s.box(u + k - .12, u + k + .12, 2.97, 3.0, .8, 1.04, BOTTOM);
    out.glows.push([s.ox + s.dx * u - s.dz * 1.6, s.oz + s.dz * u + s.dx * 1.6, 6, [1, .86, .66], 1]);
  }
}

/** The ground floor of a house without shops. */
function homeFloor(f, d, out, near, low, main) {
  const {solid: s} = out, {w, pier, bays, wide} = f, L = w.long, G = d.groundHigh, name = ['curtain', 'dark', 'ribbon', 'slit', 'tall', 'wide', 'loft'].includes(d.style.window) && !d.style.free ? 'sash' : d.style.window, win = windowOf(name), door = main ? Math.floor(bays / 2) : -1;
  const ky = G / Math.max(win.floor, 3.2), kx = wide / win.bay;
  s.paint(...d.base); s.wall(0, low, L, 0);
  if (!near) {
    s.paint(d.base[0], d.base[1], KIND.facade, W[name], d.seed); s.wall(pier, 0, L - pier, G, 0, [0, 0, bays, G / win.floor]); s.paint(...d.base); s.wall(0, 0, pier, G); s.wall(L - pier, 0, L, G);
    if (door >= 0) { const u = pier + (door + .5) * wide; steps(out, d, near, u, 1.7); s.paint(S.metal_painted, d.shutter ?? css('#3b2f28')); s.box(u - .6, u + .6, 0, 2.5, 0, .03, FRONT); }
    return;
  }
  let edge = 0;
  for (let i = 0; i < bays; i++) {
    const u = pier + i * wide;
    if (i !== door) {
      const u0 = u + (win.bay - win.w) / 2 * kx, u1 = u0 + win.w * kx, v0 = win.sill * ky, v1 = v0 + win.h * ky;
      s.paint(...d.base); s.wall(edge, 0, u0, G); s.wall(u0, 0, u1, v0);
      hole(s, d, win, W[name], i, 0, u0, u1, v0, v1, G);
      s.paint(...d.trim); s.box(u0 - .07, u1 + .07, v0 - .1, v0, -.02, .1, SHELF);
      edge = u1;
      continue;
    }
    const m = u + wide / 2, u0 = m - .62, u1 = m + .62, H = 2.75;
    s.paint(...d.base); s.wall(edge, 0, u0, G); s.wall(u0, H, u1, G); s.shade *= .7;
    s.box(u0 - .001, u0, 0, H, -.35, 0, RIGHT); s.box(u1, u1 + .001, 0, H, -.35, 0, LEFT); s.box(u0, u1, H, H + .001, -.35, 0, BOTTOM); s.shade /= .7;
    const leaf = d.shutter ?? css('#4a3526'); s.paint(S.metal_painted, leaf); s.wall(u0, 0, u1, 2.2, -.32);
    for (const [a, b] of [[.2, .85], [1.15, 2.05]]) for (const k of [u0 + .12, m + .05]) { s.paint(S.metal_painted, shaded(leaf, .5)); s.box(k - .02, k + .47, a - .02, b + .02, -.32, -.316, FRONT); s.paint(S.metal_painted, leaf); s.box(k + .015, k + .435, a + .015, b - .015, -.32, -.296, FACE | TOP | BOTTOM); }
    s.paint(S.metal_brushed, [.86, .74, .5]); s.box(u1 - .13, u1 - .06, .93, 1.1, -.32, -.305, FRONT); s.box(u1 - .2, u1 - .08, 1.03, 1.055, -.275, -.255, FACE | TOP | BOTTOM); s.box(m - .16, m + .16, 1.0, 1.05, -.32, -.312, FACE | TOP | BOTTOM); // handle, letter box
    s.paint(S.metal_painted, shaded(leaf, .8)); s.box(u0, u1, 2.19, 2.25, -.33, -.25, FRONT | TOP | BOTTOM);
    s.paint(S.metal_painted, d.base[1], KIND.pane, W.dormer, d.seed); s.wall(u0, 2.24, u1, H, -.32, [.15, .2, .85, .6]);
    s.paint(...d.trim); s.box(u0 - .16, u0, 0, H + .16, 0, .07, FACE); s.box(u1, u1 + .16, 0, H + .16, 0, .07, FACE); s.box(u0 - .2, u1 + .2, H + .16, H + .32, 0, .3, SHELF);
    steps(out, d, near, m, 1.7);
    s.paint(S.metal_painted, css(d.lamp), KIND.glow, 0, 230); s.box(u1 + .3, u1 + .42, 2.1, 2.4, .02, .16, SHELF);
    out.glows.push([s.ox + s.dx * m - s.dz * 1.2, s.oz + s.dz * m + s.dx * 1.2, 3.6, [1, .78, .5], .6]);
    edge = u1;
  }
  s.paint(...d.base); s.wall(edge, 0, L, G);
}
/** The roof and what stands on it. Returns the height of the top. */
function roof(poly, kinds, walls, y, d, out, near) {
  const {solid: s} = out, E = y + d.eaves, {style} = d, rng = random(d.seed * 7717 + 5), n = poly.length;
  s.light(y, 15);
  if (style.roof === 'hip' && n === 4) return hip(poly, E, d, s, near);
  if (style.roof === 'mansard') {
    const by = kinds.map(k => (k === 'side' ? .02 : 1.35)), high = 3, up = inset(poly, by), foot = inset(poly, kinds.map(k => (k === 'side' ? .02 : .1)));
    for (const w of walls) {
      const i = w.i, j = (i + 1) % n; if (w.kind === 'side') continue;
      s.at(0, 0, 1, 0, 0).paint(S.metal_painted, css('#8b949b')); s.sheet([foot[j][0], E, foot[j][1]], [foot[i][0], E, foot[i][1]], [up[i][0], E + high, up[i][1]], [up[j][0], E + high, up[j][1]]);
      s.at(w.b[0], w.b[1], w.dx, w.dz, E);
      const bays = Math.max(1, Math.round((w.long - 1) / 2.8)), wide = (w.long - 1) / bays;
      if (w.kind === 'front') for (let k = 0; k < bays; k++) {
        const m = .5 + (k + .5) * wide; if (w.long < 3.5 && k) break;
        s.paint(S.metal_painted, css('#c9c4b8')); s.box(m - .68, m + .68, .25, 2.05, -1.2, -.18, near ? FACE | TOP : FACE); s.paint(S.metal_painted, css('#7f888f')); s.box(m - .8, m + .8, 2.05, 2.2, -1.3, -.05, SHELF);
        s.paint(S.metal_painted, css('#e6e0d2'), KIND.pane, W.dormer, d.seed + k); s.wall(m - .55, .4, m + .55, 1.9, -.17, [k + .08, .06, k + .92, .9]);
      }
    }
    s.at(0, 0, 1, 0, 0).paint(S.metal_painted, css('#a5acb0')); s.floor(up, E + high);
    for (const w of walls) if (w.kind === 'side') { // chimneys on the walls between houses
      s.at(w.b[0], w.b[1], w.dx, w.dz, E); s.paint(S.brick_red); const m = w.long * between(rng, .35, .65); s.box(m - 1.1, m + 1.1, high, high + 1.3, -.35, .1, ON); s.paint(S.plaster_stained, css('#c9b196')); s.box(0, w.long, 0, high + .3, -.18, 0, near ? BACK | TOP | FRONT : TOP | BACK);
      s.paint(S.plaster_fine, css('#b06a48')); if (near) for (let k = -3; k < 4; k++) s.tube(m + k * .3, -.12, high + 1.3, high + 1.75, .09, .07, 6);
    }
    return E + high + 1.3;
  }
  s.at(0, 0, 1, 0, 0).paint(style.roof === 'terrace' ? S.slabs_stone : S.roof_gravel); s.floor(poly, E + .04);
  things(poly, E + .04, d, out, near, rng);
  return E + d.parapet;
}

function hip(poly, E, d, s, near) {
  const eaves = inset(poly, -.5), len = i => Math.hypot(eaves[(i + 1) % 4][0] - eaves[i][0], eaves[(i + 1) % 4][1] - eaves[i][1]), k = len(0) + len(2) > len(1) + len(3) ? 0 : 1, p = [0, 1, 2, 3].map(i => eaves[(i + k) % 4]), half = (len((k + 1) % 4) + len((k + 3) % 4)) / 4;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m0 = mid(p[3], p[0]), m1 = mid(p[1], p[2]), l = Math.hypot(m1[0] - m0[0], m1[1] - m0[1]), t = Math.min(.48, half * .95 / l), r0 = [m0[0] + (m1[0] - m0[0]) * t, m0[1] + (m1[1] - m0[1]) * t], r1 = [m1[0] - (m1[0] - m0[0]) * t, m1[1] - (m1[1] - m0[1]) * t], high = E + half * .5, y = E - .02;
  const v = (q, h) => [q[0], h, q[1]];
  s.at(0, 0, 1, 0, 0).paint(S.roof_tiles_barrel, d.tint[0] > .9 ? [1, .97, .93] : [.9, .86, .84]);
  s.sheet(v(p[1], y), v(p[0], y), v(r0, high), v(r1, high)); s.sheet(v(p[3], y), v(p[2], y), v(r1, high), v(r0, high)); s.sheet(v(p[2], y), v(p[1], y), v(r1, high), v(r1, high)); s.sheet(v(p[0], y), v(p[3], y), v(r0, high), v(r0, high));
  s.paint(S.plaster_fine, css('#d9cfbc')); s.floor(eaves, y, {up: false, sky: .4});
  for (let i = 0; i < 4; i++) { const a = eaves[(i + 1) % 4], b = eaves[i], q = Math.hypot(b[0] - a[0], b[1] - a[1]); s.at(a[0], a[1], (b[0] - a[0]) / q, (b[1] - a[1]) / q, y).paint(S.metal_painted, css('#8d9290')); s.wall(0, -.02, q, .14, .02); }
  const c = [r0[0] * .7 + r1[0] * .3, r0[1] * .7 + r1[1] * .3]; s.at(c[0], c[1], 1, 0, high).paint(S.plaster_lime, css('#d9cdb8')); s.box(-.35, .35, -1.2, .75, -.35 - half * .3, .35 - half * .3, ON);
  return high;
}

const insideOf = (x, z, poly) => { let is = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if (poly[i][1] > z !== poly[j][1] > z && x < (poly[j][0] - poly[i][0]) * (z - poly[i][1]) / (poly[j][1] - poly[i][1]) + poly[i][0]) is = !is; return is; };

/** Stairs, cooling machines, vents, tanks, masts, a pergola: what stands on flat roofs. */
function things(poly, y, d, out, near, rng) {
  const {solid: s} = out, free = inset(poly, 1.6), l = Math.hypot(poly[1][0] - poly[0][0], poly[1][1] - poly[0][1]), dx = (poly[0][0] - poly[1][0]) / l, dz = (poly[0][1] - poly[1][1]) / l, xs = free.map(p => p[0]), zs = free.map(p => p[1]), used = [];
  const place = size => { for (let t = 0; t < 14; t++) { const x = between(rng, Math.min(...xs), Math.max(...xs)), z = between(rng, Math.min(...zs), Math.max(...zs)); if (insideOf(x, z, free) && used.every(u => Math.hypot(u[0] - x, u[1] - z) > u[2] + size)) { used.push([x, z, size]); s.at(x, z, dx, dz, y); return true; } } return false; };
  s.light(y - 8, 10);
  if (place(2.2)) { wallPaint(s, d, .95); s.box(-1.3, 1.3, 0, 2.5, -1.8, 1.8, ON); s.paint(S.metal_painted, css('#6d7376')); s.box(-1.4, 1.4, 2.5, 2.62, -1.9, 1.9, ON | BOTTOM); if (near) { s.paint(S.metal_painted, css('#59646a')); s.box(-.45, .45, 0, 2.05, 1.8, 1.83, FACE); } }
  const machines = d.style.roof === 'terrace' ? 1 : 2 + Math.floor(rng() * 4);
  for (let i = 0; i < machines; i++) if (place(1)) { s.paint(S.metal_painted, css('#d3d6d4')); const a = between(rng, .5, 1), b = between(rng, .4, .6), h = between(rng, .8, 1.3); s.box(-a, a, .18, h, -b, b, near ? ON | BOTTOM : ON); if (near) { s.paint(S.metal_painted, css('#3a3e40')); s.tube(-a / 2, 0, h, h + .07, .3, .3, 10); if (a > .7) s.tube(a / 2, 0, h, h + .07, .3, .3, 10); s.box(-a, a, 0, .18, -b + .1, -b + .2, ON); s.box(-a, a, 0, .18, b - .2, b - .1, ON); } }
  if (near) for (let i = 0; i < 4; i++) if (place(.4)) { s.paint(S.metal_painted, css('#a8adad')); s.tube(0, 0, 0, between(rng, .5, 1.1), .1, .1, 7); }
  if (d.style.tank && place(1.8)) { s.paint(S.boards_warm + TURNED, [.8, .78, .76]); s.tube(0, 0, 2, 4.4, 1.25, 1.2, 14); s.paint(S.metal_painted, css('#6b7074')); s.tube(0, 0, 4.4, 5.3, 1.35, .02, 14, false); s.paint(S.metal_painted, css('#3a3633')); for (const [a, b] of [[-.8, -.8], [.8, -.8], [.8, .8], [-.8, .8]]) s.box(a - .06, a + .06, 0, 2, b - .06, b + .06, ON); s.box(-1, 1, 1.9, 2, -1, 1, ON | BOTTOM); }
  if (near && rng() < .6 && place(.5)) { s.paint(S.metal_painted, css('#8f9496')); s.box(-.02, .02, 0, 3.4, -.02, .02, ON); for (const h of [2.4, 2.8, 3.2]) s.box(-.5, .5, h, h + .02, -.01, .01, ON); }
  if (d.style.roof === 'terrace' && place(1.8)) { s.paint(S.boards_warm, [.9, .88, .86]); for (const [a, b] of [[-1.4, -1.1], [1.4, -1.1], [1.4, 1.1], [-1.4, 1.1]]) s.box(a - .05, a + .05, 0, 2.2, b - .05, b + .05, ON); for (let k = -4; k <= 4; k++) s.box(k * .36 - .04, k * .36 + .04, 2.2, 2.3, -1.4, 1.4, ON | BOTTOM); }
}

/** A high house on a low base. */
function tower(plot, poly, y, low, d, out, near) {
  const {solid: s} = out, n = poly.length, base = {...d, floors: plot.base + 1, name: 'slab', style: STYLES.slab, wall: S.granite, trim: d.trim, tint: d.base[1], parapet: .9, floorHigh: 4};
  base.eaves = base.groundHigh + plot.base * base.floorHigh;
  poly.forEach((a, i) => { const b = poly[(i + 1) % n], long = Math.hypot(a[0] - b[0], a[1] - b[1]); s.at(b[0], b[1], (a[0] - b[0]) / long, (a[1] - b[1]) / long, y); facade({i, long, kind: 'front', before: 'front', after: 'front'}, base, out, near, low, i === 0, false); });
  s.at(0, 0, 1, 0, 0).paint(S.paving, css('#c9c5bb')); s.floor(poly, y + base.eaves + .04);
  out.solids.push({outline: poly, from: y + low, to: y + base.eaves + .9});
  const t = plot.tower, foot = y + base.eaves, win = windowOf(d.style.window), F = d.floorHigh, floors = plot.floors - plot.base, H = floors * F, {fins} = d.style;
  s.light(y, 30);
  t.forEach((a, i) => {
    const b = t[(i + 1) % n], long = Math.hypot(a[0] - b[0], a[1] - b[1]), bays = Math.max(2, Math.round(long / win.bay)), wide = long / bays;
    s.at(b[0], b[1], (a[0] - b[0]) / long, (a[1] - b[1]) / long, foot);
    s.paint(d.wall, d.tint, KIND.facade, W[d.style.window], d.seed + i); const mid = Math.min(6, floors); s.wall(0, 0, long, mid * F, 0, [0, 0, bays, mid]); if (floors > mid) s.wall(0, mid * F, long, H, 0, [0, mid, bays, floors]);
    s.paint(...d.trim); const every = near ? (win.bay > 2 ? 1 : 2) : 0;
    if (every) for (let k = 0; k <= bays; k += every) s.box(k * wide - .05, k * wide + .05, 0, H, 0, fins, FACE);
    if (near) for (let j = 0; j <= floors; j += 1) s.box(-.03, long + .03, j * F - .06, j * F + .06, 0, fins * .55, FRONT | TOP | BOTTOM);
    wallPaint(s, d); s.box(0, long, H, H + 1.6, -.3, .05, FRONT | BACK | TOP);
  });
  s.at(0, 0, 1, 0, 0).paint(S.gravel, css('#a9a6a0')); s.floor(t, foot + H + .04);
  const core = inset(t, Math.min(6, Math.hypot(t[0][0] - t[1][0], t[0][1] - t[1][1]) * .25)); s.light(foot + H - 10, 10);
  core.forEach((a, i) => { const b = core[(i + 1) % n], long = Math.hypot(a[0] - b[0], a[1] - b[1]); s.at(b[0], b[1], (a[0] - b[0]) / long, (a[1] - b[1]) / long, foot + H); s.paint(S.metal_painted, css('#7f878a')); s.wall(0, 0, long, 4); });
  s.at(0, 0, 1, 0, 0).paint(S.gravel, css('#a9a6a0')); s.floor(core, foot + H + 4);
  if (plot.floors > 20) { const c = core.reduce((q, p) => [q[0] + p[0] / n, q[1] + p[1] / n], [0, 0]); s.at(c[0], c[1], 1, 0, foot + H + 4).paint(S.metal_painted, css('#c9ced0')); s.tube(0, 0, 0, 14, .35, .08, 8); s.paint(S.metal_painted, css('#ff4a3a'), KIND.glow, 0, 255); s.tube(0, 0, 14, 14.4, .15, .15, 6); }
  out.solids.push({outline: t, from: foot, to: foot + H + 4});
  return d;
}

// Paints the picture of a pattern: the cloth in its colour, prints, edges in another colour, seams with their stitches,
// pockets, buttons, a belt and words. Also the picture that says which part of it is cloth, edge and print, so that each
// can be given another colour later. All sizes in metres on the cloth. No three.js here.
import {clamp, smoothstep} from './body.js';
import {PIECES, UNIT, drawn} from './pattern.js';
import {shade} from './weaves.js';

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const rand = (x, y, seed) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const frac = x => x - Math.floor(x);
const CHEST = .24; // metres that words may be wide
const METAL = [214, 208, 196];

/** How far inside a star (negative) or outside it a point is; r: to its tips. */
function star(x, y, r, turn) {
  const an = Math.PI / 5, l = Math.hypot(x, y), a = ((Math.atan2(x, y) + turn) % (2 * an) + 2 * an) % (2 * an) - an, px = l * Math.cos(a), py = Math.abs(l * Math.sin(a));
  const ex = r * .45 * Math.cos(an) - r, ey = r * .45 * Math.sin(an);
  return ((px - r) * ey - py * ex) / Math.hypot(ex, ey);
}

/** Prints: how far a point of the cloth is from the edge of what is printed, negative inside. s: the size of one of them. */
const PRINTS = {
  stripes: (u, v, s) => (Math.abs(frac(v / (2 * s)) - .5) - .25) * 2 * s,
  bars: (u, v, s) => (Math.abs(frac(u / (2 * s) + .25) - .5) - .25) * 2 * s,
  dots: (u, v, s) => { const row = Math.floor(v / s), x = frac(u / s + (row & 1) * .5) - .5, y = frac(v / s) - .5; return (Math.hypot(x, y) - .27) * s; },
  flowers: (u, v, s) => {
    const c = 1.7 * s, row = Math.floor(v / c), U = u / c + (row & 1) * .5, col = Math.floor(U), x = (frac(U) - .5 - (rand(col, row, 1) - .5) * .2) * c, y = (frac(v / c) - .5 - (rand(col, row, 2) - .5) * .2) * c;
    const l = Math.hypot(x, y), petal = .5 * s * (.45 + .55 * Math.abs(Math.cos(2.5 * (Math.atan2(y, x) + rand(col, row, 3) * 6.3))) ** .7);
    return Math.max(l - petal, .09 * s - l); // with a hole in its middle
  },
  stars: (u, v, s) => {
    const c = 1.5 * s, row = Math.floor(v / c), U = u / c + (row & 1) * .5, col = Math.floor(U), x = (frac(U) - .5 - (rand(col, row, 4) - .5) * .16) * c, y = (frac(v / c) - .5 - (rand(col, row, 5) - .5) * .16) * c;
    return star(x, y, .5 * s * (.75 + .25 * rand(col, row, 7)), rand(col, row, 6) * 6.3);
  }
};

/** For each dot how many dots it is from the edge of its piece, up to `most`. */
function fromEdge(piece, size, most = 40) {
  const d = new Float32Array(size * size).fill(most), at = (x, y) => (x < 0 || y < 0 || x >= size || y >= size ? 0 : d[y * size + x]);
  for (let i = 0; i < d.length; i++) if (!piece[i]) d[i] = 0;
  const pass = (x, y, dx, dy) => { const i = y * size + x; if (d[i]) d[i] = Math.min(d[i], at(x + dx, y) + 1, at(x, y + dy) + 1, at(x + dx, y + dy) + 1.414, at(x - dx, y + dy) + 1.414); };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) pass(x, y, -1, -1);
  for (let y = size - 1; y >= 0; y--) for (let x = size - 1; x >= 0; x--) pass(x, y, 1, 1);
  return d;
}

/** A box with round corners: how far from its edge, negative inside. */
const box = (x, y, w, h, r) => { const qx = Math.abs(x) - w + r, qy = Math.abs(y) - h + r; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r; };

/** The outlines of pockets and the like on a piece: (u, v) -> [how far from the nearest outline, how far inside a patch (negative), which way the outline runs: 1 down, 0 across]. */
function pockets(design, name, sheet) {
  const {kind, pockets: which, hem} = design, shapes = [], front = name === 'front', leg = name.endsWith('leg'), sign = name.startsWith('right') ? -1 : 1;
  const hips = kind === 'skirt' ? .07 : 1.215 - .96, low = kind === 'skirt' ? design.waist - hem : 1.215 - hem;
  if (front && which === 'chest') shapes.push((u, v) => { const d = Math.max(box(u - .082, v + .03, .048, .055, .012), -(v + .03) - .055 + .0001); return [Math.abs(d), box(u - .082, v + .03, .048, .055, .012), 0]; });
  if (front && which === 'hips' && low > hips + .15) shapes.push((u, v) => { // two slanted openings
    const x = Math.abs(u) - .115, y = v - hips, t = clamp((x * .045 + y * .13) / (.045 ** 2 + .13 ** 2), 0, 1);
    return [Math.hypot(x - .045 * t, y - .13 * t), 1, 1];
  });
  if (front && which === 'pouch') shapes.push((u, v) => { // one pocket for both hands
    const y = v - (low - .03 - .085), half = .1 + .05 * clamp((y + .085) / .17, 0, 1), d = Math.max(Math.abs(u) - half, Math.abs(y) - .085);
    return [Math.abs(d), d, Math.abs(u) > half - .004 ? 1 : 0];
  });
  if (leg && (which === 'front' || which === 'both')) shapes.push((u, v) => { // a scoop from the waistband to the side seam
    const a = u * sign, y = v - .035;
    return a < -.002 || y < -.002 ? [9, 1, 0] : [Math.abs(Math.hypot(a / .1, y / .115) - 1) * .1, 1, a > .07 ? 1 : 0];
  });
  if (leg && (which === 'back' || which === 'both')) {
    const wide = sheet.pieces[name].wide;
    shapes.push((u, v) => { // a patch with a point at its lower edge
      const x = -u * sign - 1.02 * wide(.16), y = v - .16, d = Math.max(Math.abs(x) - .062, y - .07 + Math.abs(x) * .28, -y - .065);
      return [Math.abs(d), d, Math.abs(x) > .058 ? 1 : 0];
    });
  }
  return shapes.length ? (u, v) => { let best = [9, 1, 0]; for (const shape of shapes) { const s = shape(u, v); if (s[0] < best[0] || s[1] < 0) best = [Math.min(s[0], best[0]), Math.min(s[1], best[1]), s[2]]; } return best; } : null;
}

/**
 * The pictures of laid-out cloth (pattern.js) for a design (design.js): {image, mask, size, half}. `image`: size × size
 * dots of red, green, blue and 255; `mask`: half × half dots, whose red says how much of a dot is cloth, green edge and
 * the like, blue print. letters(words, height in dots) -> {width, height, ink: a byte for each dot}, where words can be drawn.
 */
export function paint(cloth, design, size = 1024, {letters = null} = {}) {
  const {sheet} = cloth, {metres} = sheet, dot = metres / size, {kind, fabric} = design, denim = fabric === 'denim';
  const fields = drawn(cloth, size, ['neck', 'sleeve', 'hem', 'waist', 'belt']), {piece} = fields, edge = fromEdge(piece, size);
  const colours = {cloth: rgb(design.colors.cloth), trim: rgb(design.colors.trim), print: rgb(design.colors.print)};
  const image = new Uint8ClampedArray(size * size * 4), shares = new Uint8Array(size * size * 3), print = PRINTS[design.print] ?? (design.print === 'checks' ? 'checks' : null);
  const twin = ['jersey', 'knit'].includes(fabric), band = kind === 'skirt' ? (design.belt ? .05 : .032) : .035, waisted = kind === 'skirt' || kind === 'trousers';
  const origin = PIECES.map(name => sheet.pieces[name]?.at ?? [0, 0]), marks = PIECES.map(name => (sheet.pieces[name] ? pockets(design, name, sheet) : null));
  const far = 255 * UNIT - 1e-6, field = (name, i) => { const b = fields[name][i]; return b === 255 ? 9 : b * UNIT; };
  const soft = d => clamp(.5 - d / dot, 0, 1); // how much of a dot lies inside an edge that is d away
  const line = (d, width) => clamp((width / 2 - Math.abs(d)) / dot + .5, 0, Math.min(1, width / dot + .35)); // a line of that width, however thin
  const dash = along => (frac(along / .0034) < .68 ? 1 : 0);

  // the row of buttons runs down the middle of the front, from the neck to the hem
  let buttons = null;
  if (design.buttons && sheet.pieces.front) {
    const x = Math.floor(sheet.pieces.front.at[0] / dot), id = PIECES.indexOf('front') + 1, ys = [];
    for (let y = 0; y < size; y++) if (piece[y * size + clamp(x, 0, size - 1)] === id) ys.push(y);
    if (ys.length) {
      const top = ys[0] * dot - sheet.pieces.front.at[1] + .02, low = ys.at(-1) * dot - sheet.pieces.front.at[1] - .045, n = design.buttons;
      buttons = Array.from({length: n}, (_, k) => (n === 1 ? top : top + (low - top) * k / (n - 1)));
    }
  }
  // words across the chest or the back
  let words = null;
  const spot = design.wordsAt === 'back' ? 'back' : 'front';
  if (design.words && letters && sheet.pieces[spot] && (kind === 'top' || kind === 'dress')) {
    const high = clamp(.3 / (.6 * design.words.length), .028, .075), dots = Math.max(8, Math.round(high * 1.4 / dot));
    let drawnWords = letters(design.words, dots);
    if (drawnWords && drawnWords.width * dot > CHEST) drawnWords = letters(design.words, Math.max(8, Math.floor(dots * CHEST / (drawnWords.width * dot)))); // smaller, so that all of it is on the chest
    if (drawnWords) words = {...drawnWords, id: PIECES.indexOf(spot) + 1, left: -drawnWords.width * dot / 2, top: -.075 - drawnWords.height * dot / 2 - (design.buttons && spot === 'front' ? .0 : 0)};
  }

  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, id = piece[i], o = i * 4, [ox, oy] = id ? origin[id - 1] : [0, 0], u = (x + .5) * dot - ox, v = (y + .5) * dot - oy, name = id ? PIECES[id - 1] : '';
    let [r, g, b] = colours.cloth, light = shade(fabric, u, v), isTrim = 0, isPrint = 0, none = 0;
    const tint = (colour, share) => { r += (colour[0] - r) * share; g += (colour[1] - g) * share; b += (colour[2] - b) * share; };
    if (!id) { image[o] = r * light; image[o + 1] = g * light; image[o + 2] = b * light; image[o + 3] = 255; shares[i * 3] = 255; continue; }
    const neck = field('neck', i), sleeve = field('sleeve', i), hem = field('hem', i), waist = field('waist', i), rim = Math.min(neck, sleeve, hem, waist), seam = edge[i] * dot;
    const across = Math.abs(edge[Math.min(i + 1, size * size - 1)] - edge[Math.max(i - 1, 0)]) > Math.abs(edge[Math.min(i + size, size * size - 1)] - edge[Math.max(i - size, 0)]) ? v : u;

    if (print === 'checks') { // threads of the other colour both ways, twice as dense where they cross
      const share = .5 * soft(PRINTS.stripes(u, v, design.size)) + .5 * soft(PRINTS.bars(u, v, design.size));
      tint(colours.print, share); isPrint = share;
    } else if (print) { const share = soft(print(u, v, design.size)); tint(colours.print, share); isPrint = share; }

    // edges, a stripe and a belt in the other colour
    let other = 0;
    if (design.neckEdge) other = Math.max(other, soft(neck - design.neckEdge));
    if (design.sleeveEdge) other = Math.max(other, soft(sleeve - design.sleeveEdge));
    if (design.hemEdge) other = Math.max(other, soft(hem - design.hemEdge));
    if (design.stripe && (name.endsWith('sleeve') || name.endsWith('leg'))) other = Math.max(other, soft(Math.abs(u) - design.stripe / 2));
    const belt = design.belt ? (waisted ? Math.abs(waist - band / 2) - .017 : field('belt', i) - .017) : 9;
    other = Math.max(other, soft(belt));
    if (other) { tint(colours.trim, other); isTrim = other; isPrint *= 1 - other; if (twin && belt > 0) light *= 1 - .07 * (frac(across / .003) < .5 ? 1 : 0) * other; }
    if (belt < 0) light *= .93 + .07 * smoothstep(0, .004, -belt);

    // seams: a fine dark line where two pieces meet, and their stitches
    let thread = 0, groove = 0;
    if (rim > .01) {
      groove = Math.max(groove, 1 - smoothstep(0, Math.max(.0012, 1.5 * dot), seam));
      if (design.seams) thread = Math.max(thread, line(seam - .005, .0009) * dash(across), denim ? line(seam - .0095, .0009) * dash(across + .001) : 0);
    }
    const rows = (d, ...at) => { for (const a of at) thread = Math.max(thread, line(d - a, .0009) * dash(d === hem || d === waist ? u : across)); };
    if (hem < far) { if (design.hemEdge) { groove = Math.max(groove, line(hem - design.hemEdge, .0012)); rows(hem, design.hemEdge + .003); } else if (twin) rows(hem, .015, .019); else rows(hem, .012); }
    if (sleeve < far) { if (design.sleeveEdge) { groove = Math.max(groove, line(sleeve - design.sleeveEdge, .0012)); rows(sleeve, design.sleeveEdge + .003); } else if (twin) rows(sleeve, .012, .016); else rows(sleeve, .01); }
    if (neck < far) { if (design.neckEdge) { groove = Math.max(groove, line(neck - design.neckEdge, .0012)); rows(neck, design.neckEdge + .003); } else rows(neck, .006); }
    if (waisted && waist < far) { groove = Math.max(groove, line(waist - band, .0014)); if (!design.belt) rows(waist, .004, band - .004); }

    // pockets
    const mark = marks[id - 1];
    if (mark) {
      const [d, inside, down] = mark(u, v);
      if (d < .02 || inside < 0) {
        groove = Math.max(groove, line(d, .0012));
        if (inside < 0) { light *= 1.025; thread = Math.max(thread, line(d - .004, .0009) * dash(down ? v : u), denim ? line(d - .0085, .0009) * dash(down ? v : u) : 0); }
        else thread = Math.max(thread, line(d - .005, .0009) * dash(down ? v : u));
      }
    }

    // the strip that the buttons sit on
    if (buttons && name === 'front') {
      if (Math.abs(u) < .03) { groove = Math.max(groove, line(Math.abs(u) - .016, .001) * (v > buttons[0] - .03 ? 1 : 0)); if (Math.abs(u) < .016 && v > buttons[0] - .03) light *= 1.02; }
    }

    if (words && id === words.id) {
      const tx = Math.floor((u - words.left) / dot), ty = Math.floor((v - words.top) / dot);
      if (tx >= 0 && ty >= 0 && tx < words.width && ty < words.height) { const share = words.ink[ty * words.width + tx] / 255 * (1 - isTrim); tint(colours.print, share); isPrint = Math.max(isPrint, share); }
    }

    if (thread) { // in the other colour on denim, else a shade of what it holds together
      if (denim) { tint(colours.trim, thread * (1 - isTrim)); isTrim = Math.max(isTrim, thread * (1 - isTrim)); isPrint *= 1 - thread; } else light *= 1 + thread * ((r * .3 + g * .6 + b * .1) > 70 ? -.24 : .5);
    }
    light *= 1 - .3 * groove;

    if (buttons && name === 'front' && Math.abs(u) < .012) {
      for (const at of buttons) {
        const d = Math.hypot(u, v - at) - .0058;
        if (d > .003) continue;
        if (d > 0) { light *= .72 + .28 * d / .003; continue; } // its shadow
        const share = soft(d), holes = Math.min(Math.hypot(Math.abs(u) - .0015, Math.abs(v - at) - .0015) - .0007, 9);
        tint(colours.trim, share);
        isTrim = Math.max(isTrim, share); isPrint *= 1 - share;
        light = 1 + .1 * smoothstep(-.004, .004, -(u + v - at)) - .16 * smoothstep(-.0016, -.0004, d) - .45 * soft(holes);
      }
    }
    if (design.belt && kind === 'skirt' && name === 'front' && Math.abs(u) < .03) { // the buckle
      const d = box(u, v - band / 2, .017, .021, .004), ring = Math.abs(d + .003) - .0022;
      if (ring < dot) { const share = soft(ring); tint(METAL, share); none = share; light = light * (1 - share) + share * (1.05 - .25 * smoothstep(-.02, .02, v - band / 2)); }
    }

    image[o] = r * light; image[o + 1] = g * light; image[o + 2] = b * light; image[o + 3] = 255;
    shares[i * 3] = 255 * (1 - none) * (1 - isTrim) * (1 - isPrint);
    shares[i * 3 + 1] = 255 * (1 - none) * isTrim;
    shares[i * 3 + 2] = 255 * (1 - none) * isPrint * (1 - isTrim);
  }

  const half = size >> 1, mask = new Uint8ClampedArray(half * half * 4);
  for (let y = 0; y < half; y++) for (let x = 0; x < half; x++) {
    const a = (y * 2 * size + x * 2) * 3, b = a + 3, c = a + size * 3, d = c + 3, o = (y * half + x) * 4;
    for (let k = 0; k < 3; k++) mask[o + k] = (shares[a + k] + shares[b + k] + shares[c + k] + shares[d + k]) / 4;
    mask[o + 3] = 255;
  }
  return {image, mask, size, half};
}

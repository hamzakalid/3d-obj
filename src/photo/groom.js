// Reads the hair, the beard and what is worn on the head from a photo. No DOM in here.
import {toDisplay} from '../lib/hueman.js';
import {project} from './fit.js';
import {BEARD, FIELD as BEARD_FIELD, partsAt} from '../lib/beard-map.js';
import {blur, LINEAR, middleOf, smooth} from './bake.js';
import {areaAt} from './look.js';

/** The field around the middle of a head (metres, seen from the front) in which hairstyles are compared. */
export const FIELD = {cols: 30, rows: 36, left: -.27, top: .26, step: .018};
const {cols, rows, left, top, step} = FIELD;
const SURELY = .78; // the most that the edge of something has of it

/** The middle colour (linear) of the pixels that pick(x, y) wants, between two shares of them from dark to light; null when there are too few. */
export function colourOf({data, width: w, height: h}, [x0, y0, x1, y1], pick, [from, to] = [.4, .8], few = 40) {
  const some = [];
  [x0, y0, x1, y1] = [Math.max(0, Math.ceil(x0)), Math.max(0, Math.ceil(y0)), Math.min(w, x1), Math.min(h, y1)];
  const n = Math.max(1, Math.floor(Math.sqrt(Math.max(0, x1 - x0) * Math.max(0, y1 - y0) / 40000)));
  for (let y = y0; y < y1; y += n) for (let x = x0; x < x1; x += n) {
    if (!pick(x, y)) continue;
    const o = (y * w + x) * 4, c = [LINEAR[data[o]], LINEAR[data[o + 1]], LINEAR[data[o + 2]]];
    some.push([.3 * c[0] + .6 * c[1] + .1 * c[2], ...c]);
  }
  if (some.length < few) return null;
  const mid = some.sort(([a], [b]) => a - b).slice(some.length * from | 0, Math.ceil(some.length * to));
  return [1, 2, 3].map(k => middleOf(mid.map(c => c[k])));
}

/** How much the strands of the hair lie in one direction, from 0 (small curls) to 1 (straight). */
function straightness({data, width: w, height: h}, box, hair, scale) {
  const cell = Math.max(6, Math.round(14 * scale)), grey = (x, y) => { const o = (y * w + x) * 4; return .3 * data[o] + .6 * data[o + 1] + .1 * data[o + 2]; };
  let sum = 0, all = 0;
  for (let y = Math.max(1, Math.ceil(box[1])); y < Math.min(h, box[3]) - cell - 1; y += cell) for (let x = Math.max(1, Math.ceil(box[0])); x < Math.min(w, box[2]) - cell - 1; x += cell) {
    if ([[x, y], [x + cell, y], [x, y + cell], [x + cell, y + cell]].some(p => hair(...p) < SURELY)) continue;
    let xx = 0, yy = 0, xy = 0;
    for (let j = 0; j < cell; j++) for (let i = 0; i < cell; i++) {
      const dx = grey(x + i + 1, y + j) - grey(x + i - 1, y + j), dy = grey(x + i, y + j + 1) - grey(x + i, y + j - 1);
      xx += dx * dx; yy += dy * dy; xy += dx * dy;
    }
    const energy = xx + yy;
    if (energy / cell / cell < 6) continue; // nothing to see there
    sum += Math.sqrt((xx - yy) ** 2 + 4 * xy * xy) / energy;
    all++;
  }
  return all > 5 ? sum / all : null;
}

/** What is on and around a head: {hair: cover of the field (0 .. 1, -1 unknown), straight, colour, covered, cloth, glasses, top}. looked: from look(). */
export function readHead(picture, looked, photo, eyes) {
  const {areas, width: w, height: h, scale, box} = looked, hair = areaAt(areas, 'hair'), cloth = areaAt(areas, 'clothes', 'things'), clothes = areaAt(areas, 'clothes'), things = areaAt(areas, 'things');
  const {middle} = photo, spot = (x, y, z = 0) => { const [px, py] = project(photo, [middle[0] + x, middle[1] + y, middle[2] + z], 0); return [px + w / 2, py + h / 2]; };
  const inside = ([x, y]) => x >= 1 && y >= 1 && x < w - 1 && y < h - 1 && x > areas.box[0] && y > areas.box[1] && x < areas.box[2] && y < areas.box[3];
  const field = (what, unknown = () => 0) => Float32Array.from({length: cols * rows}, (_, i) => {
    const at = spot(left + (i % cols + .5) * step, top - ((i / cols | 0) + .5) * step);
    return inside(at) && unknown(...at) < .5 ? what(...at) : -1;
  });
  const wide = [box[0] - (box[2] - box[0]) * .5, box[1] - (box[3] - box[1]) * .3, box[2] + (box[2] - box[0]) * .5, box[3] + (box[3] - box[1])];
  const mean = (what, places) => { const good = places.map(p => spot(...p)).filter(inside); return good.length ? good.reduce((s, p) => s + what(...p), 0) / good.length : 0; };
  const range = (a, b, n) => Array.from({length: n}, (_, i) => a + (b - a) * (i + .5) / n), grid = (xs, ys, z) => ys.flatMap(y => xs.map(x => [x, y, z]));
  // The crown, and beside the cheeks, where a scarf hangs down and a cap does not.
  const crown = grid(range(-.05, .05, 7), range(.095, .118, 4), .03), beside = grid([-.1, -.092, .092, .1], range(-.07, -.01, 5), -.02), covered = mean(cloth, crown);
  const around = eyes.map(p => [p[0] - middle[0], p[1] - middle[1], p[2] - middle[2]]), frames = around.flatMap(([x, y, z]) => range(0, Math.PI * 2, 16).map(a => Math.max(...range(.7, 1.9, 9).map(r => mean(things, [[x + Math.cos(a) * .024 * r, y + Math.sin(a) * .019 * r, z]])))));
  const low = spot(0, -.11)[1];
  return {
    hair: field(hair, things), straight: straightness(picture, wide, hair, scale), colour: colourOf(picture, wide, (x, y) => hair(x, y) > SURELY, [.35, .75]), strong: mean(hair, crown),
    covered: covered > .5 ? {scarf: mean(cloth, beside) > .45, thing: mean(things, crown) > .5, colour: colourOf(picture, [box[0], box[1] - (box[3] - box[1]) * .3, box[2], spot(0, .1)[1]], (x, y) => cloth(x, y) > SURELY, [.4, .8])} : null,
    glasses: frames.reduce((s, x) => s + x, 0) / frames.length > .4 ? {dark: mean(things, around) > .6} : null,
    top: colourOf(picture, [areas.box[0], low, areas.box[2], areas.box[3]], (x, y) => clothes(x, y) > SURELY, [.3, .8], 60)
  };
}

const CURLS = {straight: .75, wavy: .6, curly: .42, coily: .22}; // straightness of each, about
const RARE = /braids|twists|locs|cornrows|high-top/; // nothing in an outline tells these from other hair, and few have them

/** The hairstyles of the catalogue (`styles`) that fit best, [{id, fit}], best first; [] for a bald head. shapes: public/data/photo/hair.json. */
export function matchHair({cover: hair, straight}, shapes, styles, gender) {
  const sum = hair.reduce((s, x) => s + Math.max(0, x), 0);
  if (sum < 6) return [];
  return styles.filter(s => shapes[s.id] && !(gender === 1 && s.gender === 'female') && !(gender === 0 && s.gender === 'male')).map(({id, texture, tied}) => {
    let both = 0, any = 0;
    for (let i = 0; i < hair.length; i++) if (hair[i] >= 0) {
      const a = hair[i], b = shapes[id].charCodeAt(i) / 9 - 48 / 9;
      both += Math.min(a, b);
      any += Math.max(a, b);
    }
    const curl = straight === null ? 0 : Math.abs(straight - (CURLS[texture] ?? .8));
    return {id, fit: both / (any || 1) - .7 * Math.max(0, curl - .07) - (RARE.test(id) ? .12 : id === 'buzz' ? .05 : 0) + (tied ? (gender ? -.08 : .03) : 0)};
  }).sort((a, b) => b.fit - a.fit);
}

const GROWN = .5; // of the hair that the model sees in a place: from here on it is a beard that hides the skin
const ROUGH = [1.3, 2]; // how much more uneven than plain skin a place is, from maybe to surely: stubble is dotted, a shadow is not
const FAINT = .3, LITTLE = .12; // what is less than that, in a place and of a whole part, is the edge of the hair of the head or nothing at all
const lit = ([r, g, b]) => .3 * r + .6 * g + .1 * b, pure = ([r, g, b]) => (Math.max(r, g, b) - Math.min(r, g, b)) / (Math.max(r, g, b) + 1e-4);

/**
 * The beard that photos show: {map: how much of each cell of the beard's field (src/lib/beard-map.js) has hair (bytes), lip, chin, jaw, cheeks, neck: the same for each part (0 .. 1),
 * thick: how much it hides the skin where it grows, 0 .. 1, on the lip and elsewhere, colour (linear) or null, grey: the share of grey hairs}.
 * sheets: from unwrap(), without their light; all: what merge() made of them; is(x, y): 'plain' for plain skin, 'brows' for brows;
 * skin: its colour (linear); hair: that of the head, or null.
 */
export function readBeard(sheets, {fields, most}, size, is, skin, hair = null) {
  const n = size * size, light = fields[3], seen = Float32Array.from(most, a => (a > .3 ? 1 : 0)), called = new Float32Array(n), sum = new Float32Array(n);
  for (const {view, straight, hair: h} of sheets) for (let i = 0; i < n; i++) if (view[i] > .2) {
    const w = view[i] * Math.max(.05, straight[i]);
    called[i] += w * h[i];
    sum[i] += w;
  }
  const soft = blur(light, seen, size, size, 3), rough = Float32Array.from(light, (x, i) => (seen[i] ? Math.abs(x - soft[i]) : 0)), fine = blur(rough, seen, size, size, 5), slow = blur(light, seen, size, size, 6);
  const usual = [[], []], brows = [];
  for (let y = 2; y < size; y += 5) for (let x = 2; x < size; x += 5) {
    const o = y * size + x, kind = most[o] > .8 ? is(x, y) : null;
    if (kind === 'plain') { usual[0].push(slow[o]); usual[1].push(fine[o]); } else if (kind === 'brows') brows.push(soft[o]);
  }
  const bright = middleOf(usual[0]), even = middleOf(usual[1]) || .01, {left, top, wide, high, cols, rows} = BEARD_FIELD, cells = [], parts = [0, 0, 0, 0, 0];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const u = left + (i + .5) / cols * wide, v = top + (j + .5) / rows * high, x0 = Math.round(u * size), y0 = Math.round(v * size), colour = [0, 0, 0];
    let grown = 0, dark = 0, uneven = 0, count = 0, known = 0;
    for (let b = -2; b <= 2; b += 2) for (let a = -2; a <= 2; a += 2) {
      const o = (y0 + b) * size + x0 + a;
      if (!sum[o]) continue;
      known++;
      grown += called[o] / sum[o];
      if (!seen[o]) continue;
      count++;
      dark += bright - slow[o];
      uneven += fine[o] / even;
      for (let c = 0; c < 3; c++) colour[c] += Math.exp(fields[c][o]) * skin[c];
    }
    partsAt(u, v, parts);
    const room = parts[0] + parts[1] + parts[2] + parts[3] + parts[4];
    if (known && room > .02) cells.push({o: j * cols + i, parts: [...parts], room, grown: grown / known, seen: count > 0, dark: dark / (count || 1), uneven: uneven / (count || 1), colour: colour.map(c => c / (count || 1))});
  }
  // How dark hair is that hides the skin: the darkest of what is there, of the brows and of the hair of the head.
  const inside = cells.filter(c => c.seen && c.room > .6).map(c => c.dark).sort((a, b) => a - b), darkest = inside.length ? inside[inside.length * .92 | 0] : 0;
  const other = hair ? Math.log((lit(skin) + .002) / (lit(hair) + .002)) : brows.length > 20 ? bright - brows.sort((a, b) => a - b)[brows.length >> 2] : 0, whole = Math.max(.35, darkest, .8 * other), own = pure(skin);
  const map = new Uint8Array(cols * rows), had = [0, 0, 0, 0, 0], space = [0, 0, 0, 0, 0], thick = [0, 0, 0, 0], colours = [];
  for (const c of cells) {
    const label = smooth(GROWN - .25, GROWN + .25, c.grown), dotted = c.seen ? smooth(...ROUGH, c.uneven) : 0;
    // Hair without colour hides skin that has one, however light it is; hair of a colour is as dark as that of the head, and the lip is too narrow to show all of it.
    const pale = c.seen ? smooth(.3, .6, 1 - pure(c.colour) / own) : 0, hides = c.seen ? Math.min(1, Math.max(c.dark / whole * (1 + .4 * c.parts[0] / c.room), pale)) : 0;
    const cover = Math.max(label, Math.max(smooth(.08, .3, c.dark), pale) * Math.max(dotted, smooth(.5, .8, hides) * (1 - c.parts[4] / c.room))) * Math.min(1, c.room * 2), opaque = Math.max(label, hides);
    map[c.o] = cover < FAINT ? 0 : Math.round(255 * cover);
    for (let k = 0; k < 5; k++) { had[k] += c.parts[k] * cover; space[k] += c.parts[k]; }
    const on = c.parts[0] > .5 ? 0 : 2;
    thick[on] += cover * opaque;
    thick[on + 1] += cover;
    if (c.seen && cover > .6 && hides > .6) colours.push([lit(c.colour), ...c.colour]);
  }
  let colour = null, grey = 0;
  if (colours.length > 12) {
    colours.sort(([a], [b]) => a - b);
    colour = [1, 2, 3].map(k => middleOf(colours.slice(colours.length * .2 | 0, Math.ceil(colours.length * .7)).map(c => c[k])));
    // Hair without colour that is not dark is white hair among darker ones.
    if (pure(colour) < .22 && lit(colour) > .05) {
      grey = smooth(.04, .34, lit(colour));
      colour = colour.map(c => c * .035 / lit(colour));
    }
  }
  const share = had.map((x, k) => { const part = Math.min(1, x / (space[k] || 1)); return part < LITTLE ? 0 : part; });
  return {map, lip: share[0], chin: share[1], jaw: share[2], cheeks: share[3], neck: share[4], thick: [thick[1] > .5 ? thick[0] / thick[1] : 0, thick[3] > .5 ? thick[2] / thick[3] : 0], colour, grey};
}

/**
 * How far (metres) a beard reaches below a chin in a photo: 0 for none. chin: [x, y] of the vertices of the chin in the picture; isHair(x, y): what
 * the model calls hair; colour, skin: of the beard and the skin (linear), without light. Only a beard far darker than the skin tells itself from a neck in the shade.
 */
export function beardReach({data, width, height}, photo, chin, isHair, colour, skin) {
  if (!chin.length) return 0;
  const lowest = chin.reduce((a, b) => (b[1] > a[1] ? b : a)), scale = Math.exp(photo.at[3] - photo.at[2]), found = [], dark = colour && lit(colour) < .3 * lit(skin);
  // Next to the chin's own colour in the photo, which has the photo's light.
  const at = (x, y) => { const o = (Math.round(y) * width + Math.round(x)) * 4; return .3 * LINEAR[data[o]] + .6 * LINEAR[data[o + 1]] + .1 * LINEAR[data[o + 2]]; };
  const from = middleOf(chin.filter(([x, y]) => x > 1 && y > 1 && x < width - 2 && y < height - 2).map(([x, y]) => at(x, y)));
  for (let k = -3; k <= 3; k++) {
    const x = Math.round(lowest[0] + k * .004 * scale);
    if (x < 1 || x >= width - 1) continue;
    let y = Math.round(lowest[1] - .012 * scale), last = y, gap = 0;
    for (; y < height - 1 && gap < .004 * scale; y++) if (isHair(x, y) > .5 || dark && at(x, y) < from * 1.7 + .004) { last = y; gap = 0; } else gap++;
    found.push(Math.max(0, last - lowest[1]) / scale);
  }
  return middleOf(found);
}

const lengthOf = thick => Math.max(.6, 10 * thick - 1.5); // millimetres, of hair that hides so much of the skin
const SHINE = .3; // of what a beard in a picture shows is its own colour; the rest is light on it

/**
 * The beard to grow for what readBeard() and beardReach() saw, as in a character's spec, or null for none. reach: metres; hairColour: of the head,
 * as #rrggbb, for stubble, which is too short to show its own.
 */
export function beardOf(seen, reach, gender, hex, hairColour, straight = null) {
  const {lip, chin, jaw, cheeks, neck, thick, colour, grey} = seen, most = Math.max(lip, chin, jaw);
  // Long hair falls over the jaw of whoever has it; a beard is also on the chin or the lip, and hides the skin.
  if (most < .15 || gender < .5 && (Math.max(lip, chin) < .5 || Math.max(...thick) < .5)) return null;
  const round = (x, to = 100) => Math.round(x * to) / to, reached = Math.max(chin, jaw) > .4 && thick[1] > .6 && reach > .005 ? Math.min(90, reach * 1150) : 0;
  const length = Math.max(lengthOf(thick[1]), reached), above = lip > .15 ? lengthOf(thick[0]) : length;
  return {
    lip: round(lip), chin: round(chin), jaw: round(jaw), cheeks: round(cheeks), neck: round(neck), length: round(length, 10), lip_length: round(Math.min(14, Math.max(above, above > 3 ? .3 * length : 0)), 10),
    curl: straight === null ? BEARD.curl : round(Math.min(.95, Math.max(.1, 2.6 - 3 * straight))), grey: round(Math.min(.9, grey)), color: colour ? hex(colour.map(c => c * SHINE)) : hairColour ?? BEARD.color
  };
}

/** The colour of eyes by name, from the irises and the whites of the eyes beside them (linear), which show the colour of the light. */
export function nameEyes(iris, white) {
  if (!iris) return 'brown';
  const even = (white[0] + white[1] + white[2]) / 3, [r, g, b] = iris.map((c, i) => Math.round(255 * toDisplay(c * (even / white[i]) ** .25))), green = g / r, blue = b / r;
  if (blue > 1.02) return 'blue';
  if (blue > .88) return r < 60 ? 'brown' : 'grey';
  if (green > .9) return r < 55 ? 'brown' : 'green';
  if (green > .78 && r > 72) return 'hazel';
  return r > 125 && blue < .55 ? 'amber' : 'brown';
}

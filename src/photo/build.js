// From photos and the head that was fitted to them to everything a character is made of: the skin's sheet, its tone,
// eyes, hair, beard and what is worn. Runs in worker.js. No DOM and no three.js in here.
import {normalsOf} from '../engine/body.js';
import {readTone, skinTone, toDisplay} from '../lib/hueman.js';
import {findMarks, finer, finish, markedBy, merge, PART, place, smooth, unlight, unwrap} from './bake.js';
import {project} from './fit.js';
import {FIELD, partsAt} from '../lib/beard-map.js';
import {beardOf, beardReach, colourOf, nameEyes, readBeard, readHead} from './groom.js';
import {areaAt} from './look.js';

const RIM = .018; // of the head: how far inside its edge skin has to be
const NECK = [.56, .62], CHEST = [.76, .83]; // of the sheet, downwards: from where on skin that is not of a face counts too, and until where
const SHARP = 1.15; // pixels of a photo for each texel, from which on a sheet of twice the size shows more
const SIZE = 1024, OWN = .35; // of the tone, what the photo says; the rest is the nearest that melanin and blood can make

export const hexOf = linear => `#${linear.map(c => Math.round(255 * toDisplay(Math.min(1, Math.max(0, c)))).toString(16).padStart(2, '0')).join('')}`;

/** Only what is skin some way around too: strands of hair and the light of the background reach over its edge. */
const wellInside = (skin, r) => (x, y) => {
  let least = skin(x, y);
  for (const [i, j] of [[r, 0], [-r, 0], [0, -r], [0, r]]) least = least > .5 ? Math.min(least, skin(x + i, y + j)) : 0;
  return smooth(.5, .95, least);
};

/** {iris, white}: the colours of open eyes, or null. */
function eyeColours(picture, {points, box}, photo, V, {verts, eye, slot}) {
  const found = [];
  for (const side of [-1, 1]) {
    const at = [...verts.keys()].filter(i => eye[i] && Math.sign(V[verts[i] * 3]) === side);
    if (!at.length) continue;
    const xs = at.map(i => points[slot[i] * 2]), ys = at.map(i => points[slot[i] * 2 + 1]), x = xs.reduce((s, v) => s + v, 0) / xs.length, y = ys.reduce((s, v) => s + v, 0) / ys.length;
    const {R, at: [, , far, f]} = photo, r = .0059 * Math.exp(f - far); // metres, of everybody's iris
    if (r < 2.5) continue;
    const square = [x - 2 * r, y - r, x + 2 * r + 1, y + r + 1], light = ([a, b, c]) => .3 * a + .6 * b + .1 * c;
    const ring = colourOf(picture, square, (px, py) => { const d = Math.hypot(px - x, py - y) / r; return d > .45 && d < .85 && py > y - r * .35; }, [.3, .75], 6);
    const white = colourOf(picture, square, (px, py) => Math.abs(py - y) < r * .4 && Math.abs(px - x) > r * 1.15 && Math.abs(px - x) < r * 1.7, [.5, 1], 4);
    if (ring && white && light(white) > 1.35 * light(ring)) found.push([...ring, ...white]); // not of a closed eye
  }
  if (!found.length) return null;
  const all = [0, 1, 2, 3, 4, 5].map(k => found.reduce((s, c) => s + c[k], 0) / found.length);
  return {iris: all.slice(0, 3), white: all.slice(3)};
}

/** [x, y] in a photo of what the sheet has as the chin. */
function chinOf({corners, uv, vmap, X}) {
  const parts = [0, 0, 0, 0, 0], found = [];
  for (let i = 0; i < corners.length; i += 2) {
    partsAt(uv[corners[i] * 2] / PART / 65535, uv[corners[i] * 2 + 1] / PART / 65535, parts);
    const at = X.get(vmap[corners[i]]);
    if (parts[1] > .6 && at.facing > .1) found.push([at.x, at.y]);
  }
  return found;
}

/**
 * views: [{picture, looked (from look.js), photo (from fit.js), V (all vertices, with the face the photo shows)}], the one from the front first;
 * geometry: {uv, vmap, index} of the skin; triangles: of the whole body, in vertices.
 */
export function bake(basis, {views, geometry, triangles, gender, age}) {
  const {zones, zone, verts, slot, eye, n} = basis, count = SIZE * SIZE, side = Math.sqrt(zones.length), of = name => zone.indexOf(name), at = (x, y) => zones[(y * side / SIZE | 0) * side + (x * side / SIZE | 0)];
  const [lips, nostrils, eyes, brows, beard, plain, other, ears] = ['lips', 'nostrils', 'eyes', 'brows', 'beard', 'plain', 'other', 'ears'].map(of), bare = new Float32Array(count), keep = new Float32Array(count), below = new Uint8Array(count);
  for (let y = 0, i = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, i++) {
    const z = at(x, y);
    bare[i] = z === plain ? 1 : z === beard && gender < .5 ? .7 : 0;
    keep[i] = [lips, nostrils, eyes, brows].includes(z) ? 1 : 0;
    below[i] = z === lips || z === nostrils || (Math.abs(x - 512) < 62 && y > 470 && y < 560) ? 1 : 0; // and under the nose
  }
  const colours = [], sheets = [], placed = [], shown = [];
  for (const {picture, looked, photo, V} of views) {
    const points = [...verts.keys()].filter(i => !eye[i]).map(i => ({vertex: verts[i], x: looked.points[slot[i] * 2], y: looked.points[slot[i] * 2 + 1], sure: 1 / (1 + (looked.sigma[slot[i]] / 2) ** 2)}));
    const rim = (looked.box[2] - looked.box[0]) * RIM, face = wellInside(areaAt(looked.areas, 'face'), rim), body = wellInside(areaAt(looked.areas, 'face', 'body'), rim), skin = (x, y, o) => (o / SIZE > NECK[0] * SIZE ? Math.max(face(x, y), body(x, y) * smooth(...NECK, o / SIZE / SIZE)) * (1 - smooth(...CHEST, o / SIZE / SIZE)) : face(x, y));
    const here = place(geometry, V, normalsOf(V, triangles), photo, picture, points), sheet = unwrap(here, {below, skin, hair: areaAt(looked.areas, 'hair')}, SIZE), colour = unlight(sheet, bare);
    if (!colour) continue;
    colours.push(colour);
    placed.push(here);
    shown.push({photo, looked});
    delete sheet.normal;
    sheets.push(sheet);
  }
  if (!sheets.length) return {trouble: 'skin'};
  const [raw] = colours, {m, t, b} = readTone(raw), near = skinTone(m, t, b), tone = raw.map((c, i) => Math.exp(OWN * Math.log(c) + (1 - OWN) * Math.log(near[i])));
  const [{picture, looked, photo, V}] = views, mean = side => { const all = [...verts.keys()].filter(i => eye[i] && Math.sign(V[verts[i] * 3]) === side); return [0, 1, 2].map(k => all.reduce((s, i) => s + V[verts[i] * 3 + k], 0) / all.length); };
  const {hair, straight, colour, covered, glasses, top} = readHead(picture, looked, photo, [mean(-1), mean(1)]), seen = looked.shut ? null : eyeColours(picture, looked, photo, V, basis);
  const all = merge(sheets, SIZE), grown = readBeard(sheets, all, SIZE, (x, y) => zone[at(x, y)], raw, colour);
  // How far it hangs: the most that the photos from the front and the sides agree on.
  const reaches = placed.map((here, s) => beardReach(here.picture, shown[s].photo, chinOf(here), areaAt(shown[s].looked.areas, 'hair'), grown.colour, raw)).sort((a, b) => b - a), reach = reaches[Math.min(1, reaches.length - 1)];
  const grow = beardOf(grown, reach, gender, hexOf, colour && hexOf(colour), straight), shade = grow ? Math.min(1, Math.max(grown.lip, grown.chin, grown.jaw) * 3) : 0;
  // Where a beard grows the photo's skin stays as it is, hairs and all: it is what shows between the single hairs.
  const {left, top: above, wide, high, cols, rows} = FIELD;
  for (let y = 0, i = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, i++) if (!keep[i] && at(x, y) === beard) {
    const a = Math.min(cols - 1, Math.max(0, (x / SIZE - left) / wide * cols | 0)), b = Math.min(rows - 1, Math.max(0, (y / SIZE - above) / high * rows | 0));
    keep[i] = grow ? Math.max(.25 * shade, grown.map[b * cols + a] / 255) : 0;
  }
  const sharp = Math.max(...placed.map(p => p.sharp)) > SHARP, extra = sharp ? new Float32Array(SIZE * SIZE * 4) : null;
  const marks = findMarks(all.fields[1], all.most, SIZE, i => { const z = zones[((i / SIZE | 0) * side / SIZE | 0) * side + (i % SIZE * side / SIZE | 0)]; return z === plain || z === other || z === ears ? 1 : z === beard ? 1 - shade : 0; });
  if (extra) placed.forEach((p, s) => finer(p, SIZE, i => all.best[i] === s, extra));
  return {
    sheet: finish(all, SIZE, keep, {soft: .62 + .28 * smooth(30, 70, age), marked: markedBy(marks, SIZE), extra}), size: extra ? SIZE * 2 : SIZE,
    marks: marks.map(({x, y, r, much}) => [x / SIZE, y / SIZE, r / SIZE, much].map(v => Math.round(v * 1e5) / 1e5)), tone, skin: hexOf(tone), eyes: nameEyes(seen?.iris, seen?.white),
    hair: {cover: hair, straight, colour: colour && hexOf(colour)}, beard: grow && {...grow, own: {map: grown.map, lip: grown.lip, chin: grown.chin, jaw: grown.jaw, cheeks: grown.cheeks, neck: grown.neck}}, seen: {...grown, map: undefined, reach, reaches},
    covered: covered && {...covered, colour: covered.colour && hexOf(covered.colour)}, glasses, top: top && hexOf(top)
  };
}

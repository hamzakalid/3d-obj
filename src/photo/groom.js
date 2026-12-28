// Reads the hair, the beard and what is worn on the head from a photo. No DOM in here.
import {toDisplay} from '../lib/hueman.js';
import {project} from './fit.js';
import {LINEAR, middleOf} from './bake.js';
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

/** {kind: hair of the catalogue or null, shade: 0 .. 1} of the beard, from an unwrapped photo without its light. at(x, y): which zone a texel is. */
export function readBeard({rgb, view, hair, alpha}, size, isBeard, isPlain) {
  const parts = {lip: [], chin: [], jaw: []}, plain = [], grow = {lip: [], chin: [], jaw: []};
  for (let y = 0; y < size; y += 3) for (let x = 0; x < size; x += 3) {
    const i = y * size + x, light = .3 * rgb[0][i] + .6 * rgb[1][i] + .1 * rgb[2][i];
    if (view[i] < .5) continue;
    if (isPlain(x, y) && alpha[i] > .8) plain.push(light);
    if (!isBeard(x, y)) continue;
    const u = Math.abs(x / size - .5), v = y / size, part = v < .515 && u < .07 ? 'lip' : v > .555 && u < .07 ? 'chin' : u > .1 ? 'jaw' : null;
    if (!part) continue;
    grow[part].push(hair[i]);
    if (alpha[i] > .5) parts[part].push(light);
  }
  const usual = middleOf(plain), mean = list => list.reduce((s, x) => s + x, 0) / (list.length || 1);
  // Grown hair is told apart by the model; shorter hair only darkens the skin.
  const of = part => Math.min(1, Math.max(mean(grow[part]), Math.max(0, usual - middleOf(parts[part]) - .12) / 1.1));
  return {lip: of('lip'), chin: of('chin'), jaw: of('jaw'), grown: mean([...grow.chin, ...grow.jaw])};
}

/** The beard and moustache of the catalogue for what readBeard() saw: ids. */
export function matchBeard({lip, chin, jaw, grown}) {
  const full = Math.min(chin, jaw);
  if (grown > .45 && full > .4) return ['full-beard'];
  if (full > .5) return ['short-beard'];
  if (Math.max(chin, jaw) > .3 && lip > .15 && jaw > .15) return ['stubble'];
  if (chin > .35) return [lip > .35 ? 'circle-beard' : 'goatee'];
  return lip > .33 ? ['moustache'] : [];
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

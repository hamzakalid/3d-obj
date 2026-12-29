// Makes a garment from a design: cuts it, ties it to the body, lays it out and paints it. What comes out is a garment as
// the engine reads the ones that came with it (docs/DATA.md, "Bound meshes"), with what its cloth needs to move. No three.js here.
import {bodyOf, clamp, smoothstep} from './body.js';
import {bind, clear, cover} from './bind.js';
import {neckline, shirt, skirt, trousers} from './cuts.js';
import {KINDS, flowOf, measures, nameOf, regionsOf, tidy} from './design.js';
import {paint} from './paint.js';
import {lettersOf} from './letters.js';
import {layOut} from './pattern.js';
import {DOTS, FABRICS, TILE, relief} from './weaves.js';

/** How freely each point of the cloth moves, 0 to 1: nothing where it is held or lies on the body, all of it at a loose hem. */
function looseness(body, cloth, d, m) {
  const {P, values} = cloth, n = P.length / 3, out = new Float32Array(n), has = name => values[name], belt = m.belt ? (m.belt[0] + m.belt[1]) / 2 : null;
  const roomy = clamp((d.ease - .006) / .03, 0, 1), wide = clamp(d.cuff / .045, 0, 1);
  for (let i = 0; i < n; i++) {
    const y = P[i * 3 + 1];
    if (d.kind === 'trousers') out[i] = roomy * smoothstep(0, .25, body.crotch - .02 - y) * (m.gather ? smoothstep(0, .12, y - d.hem) : 1);
    else if (d.kind === 'skirt') out[i] = smoothstep(m.band, m.band + .16, values.waist[i]);
    else if (has('down') && values.down[i] < 4) out[i] = belt !== null ? (y > belt ? .25 * smoothstep(0, .08, values.down[i]) * smoothstep(0, .06, y - belt) : smoothstep(0, .14, belt - .02 - y)) : smoothstep(.01, .2, values.down[i]) * (.35 + .65 * Math.max(roomy, d.hem < .74 ? 1 : 0));
    else if (has('sleeve') && values.arm[i] > 0) out[i] = wide * (1 - smoothstep(0, m.cuffWidth, values.sleeve[i])) + .2 * (1 - smoothstep(0, .05, values.sleeve[i])) * (m.tight ? 0 : 1);
  }
  return out;
}

/** Millimetres of air between each point of the cloth and the skin, up to 120. */
function roomOf(body, P) {
  const n = P.length / 3, out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let least = .12 * .12; // near() tells distances squared
    for (let reach = .03; reach <= .12 && least === .12 * .12; reach *= 2) body.cells.near(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], reach, (v, squared) => { if (squared < least) least = squared; });
    out[i] = Math.round(Math.sqrt(least) * 1000);
  }
  return out;
}

// The last few cuts, for each body model: another colour, print or name needs no new cut.
const CUTS = new WeakMap(), KEPT = 4, PAINTED = ['name', 'colors', 'print', 'size', 'words', 'wordsAt', 'seams', 'pockets', 'buttons', 'stripe', 'flow'];
const shapeOf = d => JSON.stringify(Object.entries(d).filter(([key]) => !PAINTED.includes(key)));

/** The cloth of a design, cut, tied and laid out, before any colour: what takes long. Nothing of it may be altered. */
export function cutOut(model, design) {
  const d = tidy(design), key = shapeOf(d), known = CUTS.get(model) ?? CUTS.set(model, new Map()).get(model);
  if (known.has(key)) return known.get(key);
  const cut = cutAnew(model, d);
  known.set(key, cut);
  for (const old of [...known.keys()].slice(0, -KEPT)) known.delete(old);
  return cut;
}

function cutAnew(model, d) {
  const body = bodyOf(model), [which, m, ties] = measures(d);
  const cloth = which === 'shirt' ? shirt(body, neckline(body, m.neck, m.deep, m.wide), m) : which === 'skirt' ? skirt(body, m) : trousers(body, m);
  if (which !== 'skirt') cloth.P = clear(body, cloth.P);
  const laid = layOut(body, cloth, {legs: Boolean(ties.legs)}), sewn = laid.cloth, n = sewn.P.length / 3, {values} = sewn;
  const sleeve = ties.sleeves && m.sleeve !== null ? Int8Array.from({length: n}, (_, i) => (values.arm[i] > 0 ? Math.sign(sewn.P[i * 3]) : 0)) : null;
  const legs = ties.legs ? Int8Array.from(values.side, Math.round) : null;
  const links = bind(body, sewn, {sleeve, legs, skirt: Boolean(ties.skirt), swing: clamp(ties.swing ?? 1, .2, 1)});
  return {design: d, laid, links, loose: looseness(body, sewn, d, m), room: roomOf(body, sewn.P), cover: cover(body, cloth.under)};
}

/**
 * A garment {about, meta, arrays} from a design. id: what it is called in the wardrobe; size: dots a side of its picture;
 * letters: draws words (paint.js); cut: what cutOut() gave for the same shape, to paint it anew without cutting.
 * Its pictures are not packed: meta.images says {array, mime: 'raw', width, height}.
 */
export function makeGarment(model, design, {id = 'own-draft', size = 1024, letters = lettersOf, cut = null} = {}) {
  const made = cut ?? cutOut(model, design), d = tidy(design), {laid, links} = made, {from} = laid, n = from.length, fabric = FABRICS[d.fabric], kind = KINDS[d.kind];
  const spread = (list, k, Type) => { const out = new Type(n * k); for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) out[i * k + j] = list[from[i] * k + j]; out.shape = k > 1 ? [n, k] : [n]; return out; };
  const patch = links.bindIndex.shape[1], flow = flowOf(d);
  const {image, mask, half} = paint(laid, d, size, {letters});
  const arrays = {
    position: Object.assign(laid.P.slice(), {shape: [n, 3]}), uv: Object.assign(laid.uv.slice(), {shape: [n, 2]}), index: n < 65536 ? Uint16Array.from(laid.F) : laid.F.slice(),
    bindIndex: spread(links.bindIndex, patch, Uint16Array), bindWeight: spread(links.bindWeight, patch, Uint16Array), skinIndex: spread(links.skinIndex, 4, Uint8Array), skinWeight: spread(links.skinWeight, 4, Uint16Array),
    cover: made.cover.slice(), loose: spread(Uint8Array.from(made.loose, x => Math.round(clamp(x, 0, 1) * 255)), 1, Uint8Array), room: spread(made.room, 1, Uint8Array),
    image0: new Uint8Array(image.buffer), image1: new Uint8Array(mask.buffer), image2: new Uint8Array(relief(fabric.weave).buffer)
  };
  const meta = {
    id, name: nameOf(d), layer: d.tucked ? 1 : kind.layer, made: d, regions: regionsOf(d), mask: 1,
    groups: [{start: 0, count: laid.F.length, image: 0, mask: 1, normal: 2, repeat: laid.sheet.metres / TILE, fabric: fabric.look, sides: 2}],
    images: [{array: 'image0', mime: 'raw', width: size, height: size}, {array: 'image1', mime: 'raw', width: half, height: half}, {array: 'image2', mime: 'raw', width: DOTS, height: DOTS}],
    // how its cloth moves: reach, the metres a loose hem may be away from where the body alone would carry it; stiff, how much it keeps its shape
    sway: {flow, reach: .02 + .1 * flow, stiff: 1 - flow}
  };
  return {about: {kind: 'wear', made: 'in the studio'}, meta: {...meta, sheet: {metres: laid.sheet.metres, pieces: Object.keys(laid.sheet.pieces)}}, arrays};
}

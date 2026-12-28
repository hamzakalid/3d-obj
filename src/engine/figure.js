// From readable body facts (age, height, weight, build...) to GNM control values.
import {mulberry32, gaussian} from './body.js';

const ADULT = 18, OLD = 85;
const soft = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 0 at 30 or younger, 1 at 85: how far along MakeHuman's "old" shape to go. */
export const ageing = age => Math.max(0, Math.min(1.1, (age - 30) / (OLD - 30)));

export function bodyControls(model, spec) {
  const rng = mulberry32((spec.seed ?? 1) * 7919 + 13);
  const male = spec.gender, old = ageing(Math.max(ADULT, spec.age ?? 30));
  const c = {
    gender: male * 2 - 1,
    weight: spec.weight ?? 0,
    muscle_male: (spec.muscle ?? 0) * male,
    muscle_female: (spec.muscle ?? 0) * (1 - male),
    old_male: old * male,
    old_female: old * (1 - male),
    tall: 0
  };
  for (const name of model.meta.controls) {
    if (name.startsWith('body_')) c[name] = Math.max(-2, Math.min(2, gaussian(rng))) * .6 * (spec.variety ?? 1);
  }
  // A flat belly and a waist, less of either with weight and age; most of us are somewhere in between.
  const firm = (.75 + .45 * rng()) * (1 - soft(-.3, 1.5, c.weight)) * (1 - .6 * soft(.1, .8, old));
  c.belly_in = firm * (1 - .25 * male);
  c.waist_in = firm * (1 - .75 * male);
  c.head_slim = 1 - male;
  if (spec.heightCm) c.tall = (spec.heightCm / 100 - stature(model, c)) * 10;
  return c;
}

/** Height in metres for a set of controls (crown to heel; linear in the controls). */
export function stature(model, controls) {
  if (!model.crown) {
    const P = model.a.position, {start, count} = model.meta.groups[0];
    let hi = -1, lo = -1;
    for (let i = start; i < start + count; i++) {
      const v = model.triangles[i];
      if (hi < 0 || P[v * 3 + 1] > P[hi * 3 + 1]) hi = v;
      if (lo < 0 || P[v * 3 + 1] < P[lo * 3 + 1]) lo = v;
    }
    model.crown = {hi, lo};
  }
  const {hi, lo} = model.crown, {position: P, body, bodyScale} = model.a, n = P.length;
  let h = P[hi * 3 + 1] - P[lo * 3 + 1];
  for (const [name, w] of Object.entries(controls)) {
    const c = model.controls.get(name);
    h += w * bodyScale[c] * (body[c * n + hi * 3 + 1] - body[c * n + lo * 3 + 1]);
  }
  return h;
}

/**
 * Google's face sampler, then our own dials:
 * spec.features  how strong the individual features are (1 = as sampled); more adds strongFeatures()
 * spec.uneven    0..1 left-right asymmetry (0 = fully even, .3 = as sampled)
 */
export function faceWeights(model, spec) {
  const rng = mulberry32((spec.seed ?? 1) * 104729 + 1);
  const ancestry = model.meta.ancestries.map(a => spec.ancestry?.[a] ?? 0);
  if (!ancestry.some(w => w > 0)) ancestry.fill(1);
  const face = model.sampleFace(rng, spec.gender, ancestry, .85);
  const mean = model.sampleFace(() => .5, spec.gender, ancestry, 0);
  // Taken much further than sampled, lips and nostrils pinch: past these limits the shapes below take over.
  const strength = soften(spec.features ?? 1, PLAIN, .35), uneven = soften((spec.uneven ?? .3) / .3, 1.2, .3);
  const out = new Float64Array(face.length);
  for (let i = 0; i < out.length; i++) out[i] = mean[i] + (face[i] - mean[i]) * strength;
  const mirror = model.mirrorFace(out);
  for (let i = 0; i < out.length; i++) {
    const even = (out[i] + mirror[i]) / 2;
    out[i] = even + (out[i] - even) * uneven;
  }
  return out;
}

const PLAIN = 1.1; // features up to here are only the sampled face
const soften = (x, from, slope) => x < from ? x : from + (x - from) * slope;

// What makes a face memorable. One of each list, so every seed is somebody else.
const CHARACTERS = {
  nose: [
    {nose_long: .95, nose_hump: 1, nose_tip: .3},
    {nose_broad: .95, nose_tip: 1.5, nose_long: .2},
    {nose_long: 1.15, nose_tip: .7, nose_broad: -.15},
    {nose_long: .55, nose_broad: .7, nose_hump: .6, nose_tip: .9}],
  jaw: [
    {jaw_wide: 1.15, chin_big: .5, brow_heavy: .6},
    {chin_big: -.9, chin_long: -.3, jaw_wide: -.25, nose_long: .15, lip_low: -.3},
    {chin_long: 1, chin_big: .45, lip_low: .5, jaw_wide: -.3},
    {chin_big: 1.1, lip_low: 1.2, jaw_wide: .55}],
  ears: [{ears_out: 1}, {ears_big: 1.05, ears_out: .2}, {ears_out: .75, ears_big: .7}, {ears_out: .45, ears_big: .3}],
  brow: [{brow_heavy: .9}, {forehead: 1}, {brow_heavy: .4, forehead: -.6}],
  cheeks: [{cheek_bones: 1.1, cheek_left: -.7, cheek_right: -.7}, {cheek_left: 1.05, cheek_right: 1.05}, {cheek_bones: .8}],
  eyes: [{eyes_near: 1, eyes_big: -1}, {eyes_near: -.9, eyes_big: 1}, {eyes_near: .3, eyes_big: -.7}],
  mouth: [{mouth_wide: 1, lips_full: -.8}, {mouth_wide: -.5, lips_full: .8}, {mouth_wide: .3, lip_low: .4}]
};

// The sampler's women have much of its men's jaws and brows.
const WOMANLY = {jaw_wide: -.65, brow_heavy: -.7, chin_big: -.3, lips_full: .35, eyes_big: .35};

/**
 * {shapes, expression}: open eyes for everybody and softer bones for women. Features above PLAIN and
 * unevenness above .35 add strong ones, from the seed alone: the same person gets the same nose at
 * every strength. Faces below 1, nearer to the average, get wider eyes, clearer bones and, on women,
 * fuller lips.
 */
export function strongFeatures(spec) {
  const rng = mulberry32((spec.seed ?? 1) * 15485863 + 5), shapes = {}, expression = {};
  const strong = soften(Math.max(0, (spec.features ?? 1) - PLAIN) / .6, 1, .7), uneven = Math.max(0, (spec.uneven ?? .3) - .35) / .55;
  const add = (name, w) => { if (w) shapes[name] = (shapes[name] ?? 0) + w; };
  const male = spec.gender ?? 0, manly = {brow_heavy: .5 + .5 * male, jaw_wide: .6 + .4 * male, chin_big: .7 + .3 * male};
  for (const kinds of Object.values(CHARACTERS)) {
    const kind = kinds[Math.floor(rng() * kinds.length)], much = .8 + .35 * rng();
    for (const [name, w] of Object.entries(kind)) add(name, w * much * strong * (w > 0 ? manly[name] ?? 1 : 1));
  }
  for (const [name, least, most] of [['nose_bent', .45, 1.05], ['mouth_tilted', .5, 1.1], ['eyes_uneven', .4, 1.1]]) {
    const side = rng() < .5 ? -1 : 1;
    add(name, side * (least + (most - least) * rng()) * uneven);
  }
  const fuller = rng() < .5 ? ['cheek_left', 'cheek_right'] : ['cheek_right', 'cheek_left'], lump = .3 + .4 * rng();
  add(fuller[0], lump * uneven);
  add(fuller[1], -lump * .6 * uneven);
  if (uneven) expression[rng() < .5 ? 'wink_left' : 'wink_right'] = (.05 + .13 * rng()) * Math.min(1, uneven);
  // The sampler's upper lids hang half over the iris; people's only touch it, a little more so with age. Small eyes must not look asleep.
  add('eyes_open', (.7 + .5 * rng()) * (1 - .4 * ageing(spec.age ?? 30)) + .5 * Math.max(0, -(shapes.eyes_big ?? 0)));
  for (const [name, w] of Object.entries(WOMANLY)) { // nothing on top of a chin that is very small already
    const same = Math.max(0, (shapes[name] ?? 0) * Math.sign(w));
    add(name, w * (1 - male) * Math.max(0, 1 - same));
  }
  const lovely = Math.min(1.2, Math.max(0, .9 - (spec.features ?? 1)) / .35); // more of it, and the cheek bones stick out like handles
  const bones = {eyes_big: .6 - .25 * male, cheek_bones: .8, lips_full: .55 - .55 * male, chin_big: .45 * male, jaw_wide: .3 * male};
  for (const [name, w] of Object.entries(bones)) add(name, w * lovely);
  return {shapes, expression};
}

const AT = Array.from({length: 13}, (_, i) => .1 + i / 15); // where along the lids to look

/** How far the lids are apart at AT, in metres, for each eye. */
export function lidGaps(model, V) {
  return model.meta.lids.map(({upper, lower}) => {
    const side = Math.sign(V[upper[0] * 3]), x = v => V[v * 3] * side;
    const at = (line, q) => {
      let i = 1;
      while (i < line.length - 1 && x(line[i]) < q) i++;
      const a = line[i - 1], b = line[i], t = Math.max(0, Math.min(1, (q - x(a)) / (x(b) - x(a) || 1)));
      return V[a * 3 + 1] * (1 - t) + V[b * 3 + 1] * t;
    };
    const from = x(lower[0]), to = x(lower.at(-1));
    return AT.map(t => at(upper, from + (to - from) * t) - at(lower, from + (to - from) * t));
  });
}

/** How much of the blink shape closes this face's eyes: wide open eyes need more of it. */
export function blinkFor(model, V) {
  const open = lidGaps(model, V).flat(), shut = lidGaps(model, model.addExpression(new Float32Array(V), {blink: 1})).flat();
  const need = open.map((gap, i) => (gap + .0004) / Math.max(1e-4, gap - shut[i]));
  return Math.max(1, Math.min(1.7, Math.max(...need)));
}

const CELL = .001, WIDE = 110, CLEAR = .0015; // a grid of the lower face seen from the front

/** The skin in front of the mouth (triangles) and everything inside it (vertices). */
function mouthParts(model) {
  if (model.mouthParts) return model.mouthParts;
  const {triangles: T, a: {position: P}, meta: {groups: [skin, , mouth, tongue]}} = model, inside = new Set();
  const mid = (i, k) => (P[T[i] * 3 + k] + P[T[i + 1] * 3 + k] + P[T[i + 2] * 3 + k]) / 3;
  for (const {start, count} of [mouth, tongue]) for (let i = start; i < start + count; i++) inside.add(T[i]);
  const parts = model.mouthParts = {front: [], inside: [...inside]};
  for (let i = skin.start; i < skin.start + skin.count; i += 3) {
    if (mid(i, 1) > 1.48 && mid(i, 1) < 1.57 && mid(i, 2) > .09 && Math.abs(mid(i, 0)) < .05) parts.front.push(i);
  }
  const {depth, cell} = seenFrom(model, P); // cheeks and palate lie behind the lips, and must not count as skin once these open
  parts.front = parts.front.filter(i => [0, 1, 2].every(k => P[T[i + k] * 3 + 2] > (depth[cell(T[i + k])] ?? 0) - .004));
  return parts;
}

/** The skin around the mouth from the front: how far forward it is in each cell of a grid, and which cell a vertex is in. */
function seenFrom(model, V) {
  const {front, inside} = mouthParts(model), T = model.triangles, depth = new Float32Array(WIDE * WIDE).fill(-Infinity);
  const top = inside.reduce((sum, v) => sum + V[v * 3 + 1], 0) / inside.length + CELL * WIDE / 2, left = -CELL * WIDE / 2;
  const column = o => (V[o] - left) / CELL, row = o => (top - V[o + 1]) / CELL, clip = x => Math.max(0, Math.min(WIDE - 1, x));
  for (const i of front) {
    const a = T[i] * 3, b = T[i + 1] * 3, c = T[i + 2] * 3, x = column(a), y = row(a), ux = column(b) - x, uy = row(b) - y, vx = column(c) - x, vy = row(c) - y;
    const area = ux * vy - vx * uy;
    if (area >= 0) continue; // turned away
    for (let q = clip(Math.floor(y + Math.min(0, uy, vy))); q <= clip(Math.ceil(y + Math.max(0, uy, vy))); q++) {
      for (let p = clip(Math.floor(x + Math.min(0, ux, vx))); p <= clip(Math.ceil(x + Math.max(0, ux, vx))); p++) {
        const s = ((p - x) * vy - vx * (q - y)) / area, t = (ux * (q - y) - (p - x) * uy) / area;
        if (s < -.01 || t < -.01 || s + t > 1.01) continue;
        depth[q * WIDE + p] = Math.max(depth[q * WIDE + p], V[a + 2] * (1 - s - t) + V[b + 2] * s + V[c + 2] * t);
      }
    }
  }
  const cell = v => {
    const p = Math.round(column(v * 3)), q = Math.round(row(v * 3));
    return p >= 0 && p < WIDE && q >= 0 && q < WIDE ? q * WIDE + p : -1;
  };
  return {depth, cell};
}

/** How far teeth, gums and tongue reach through the skin around the lips, in metres; below 0 they stay behind it. */
export function mouthPokes(model, V) {
  const {depth, cell} = seenFrom(model, V);
  let most = -Infinity;
  for (const v of mouthParts(model).inside) {
    const skin = depth[cell(v)];
    if (skin > 0) most = Math.max(most, V[v * 3 + 2] - skin);
  }
  return most;
}

const STEP = .003, REACH = .015; // columns along the mouth; how far from the lips the skin still gives way

/** The skin around the lips: which lip each vertex goes with, how much of its way, and its place among the columns. */
function lipSkin(model) {
  if (model.lipSkin) return model.lipSkin;
  const {triangles: T, a: {position: P}, meta: {groups: [skin], lips: [upper, lower]}} = model, near = new Map();
  for (let i = skin.start; i < skin.start + skin.count; i++) {
    const v = T[i], w = T[i % 3 === 2 ? i - 2 : i + 1];
    if (Math.hypot(P[v * 3], P[v * 3 + 1] - P[upper[0] * 3 + 1]) > .05 || P[v * 3 + 2] < .09) continue;
    const length = Math.hypot(P[v * 3] - P[w * 3], P[v * 3 + 1] - P[w * 3 + 1], P[v * 3 + 2] - P[w * 3 + 2]);
    for (const [a, b] of [[v, w], [w, v]]) near.set(a, [...near.get(a) ?? [], [b, length]]);
  }
  // Along the skin, not straight through: the lips touch, and must not pull each other along.
  const along = from => {
    const way = new Map(from.map(v => [v, 0]));
    for (let front = from; front.length;) {
      const next = new Set();
      for (const v of front) for (const [w, length] of near.get(v) ?? []) {
        const d = way.get(v) + length;
        if (d < REACH && d < (way.get(w) ?? Infinity)) { way.set(w, d); next.add(w); }
      }
      front = [...next];
    }
    return way;
  };
  const down = along(upper), up = along(lower), out = [];
  for (const v of new Set([...down.keys(), ...up.keys()])) {
    const a = down.get(v) ?? Infinity, b = up.get(v) ?? Infinity, t = Math.min(a, b) / REACH;
    out.push({v, move: (a < b ? -.5 : a > b ? .5 : 0) * (1 - t * t * (3 - 2 * t)), column: P[v * 3] / STEP});
  }
  return model.lipSkin = out;
}

/** Brings lips together that a face's own shape has parted, column by column. */
export function closeLips(model, V) {
  const {a: {position: P}, meta: {lips: [upper, lower]}} = model, skin = lipSkin(model), apart = new Map();
  const gapAt = column => {
    if (apart.has(column)) return apart.get(column);
    let sum = 0, all = 0;
    upper.forEach((u, i) => {
      const l = lower[i], y = v => V[v * 3 + 1] - P[v * 3 + 1], w = Math.exp(-((P[u * 3] / STEP - column) ** 2));
      sum += w * (y(u) - y(l));
      all += w;
    });
    const gap = all > 1e-3 ? Math.max(0, sum / all) : 0;
    apart.set(column, gap);
    return gap;
  };
  const moves = skin.map(({move, column}) => {
    const c = Math.floor(column), t = column - c;
    return move && move * (gapAt(c) * (1 - t) + gapAt(c + 1) * t);
  });
  skin.forEach(({v}, i) => { V[v * 3 + 1] += moves[i]; });
  return V;
}

/** Jaws move back where a small chin or thin cheeks would leave them no room. */
export function seatMouth(model, V) {
  const back = mouthPokes(model, V) + CLEAR;
  if (back > 0) for (const v of mouthParts(model).inside) V[v * 3 + 2] -= back;
  return V;
}

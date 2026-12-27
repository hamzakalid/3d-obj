// From readable body facts (age, height, weight, build...) to GNM control values.
import {mulberry32, gaussian} from './body.js';

const ADULT = 18, OLD = 85;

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
 * spec.features  how strong the individual features are (1 = as sampled)
 * spec.uneven    0..1 left-right asymmetry (0 = fully even)
 */
export function faceWeights(model, spec) {
  const rng = mulberry32((spec.seed ?? 1) * 104729 + 1);
  const ancestry = model.meta.ancestries.map(a => spec.ancestry?.[a] ?? 0);
  if (!ancestry.some(w => w > 0)) ancestry.fill(1);
  const face = model.sampleFace(rng, spec.gender, ancestry, .85);
  const mean = model.sampleFace(() => .5, spec.gender, ancestry, 0);
  const strength = spec.features ?? 1, uneven = spec.uneven ?? .3;
  const out = new Float64Array(face.length);
  for (let i = 0; i < out.length; i++) out[i] = mean[i] + (face[i] - mean[i]) * strength;
  const mirror = model.mirrorFace(out);
  for (let i = 0; i < out.length; i++) {
    const even = (out[i] + mirror[i]) / 2;
    out[i] = even + (out[i] - even) * uneven / .3;
  }
  return out;
}

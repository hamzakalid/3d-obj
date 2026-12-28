// The proportions of a face, as spec.sculpt has them, for somebody of a given origin. Google's sampler gives every
// face nearly the same nose: their widths differ half as much as those of real people, and on Europeans they are
// 2 mm too wide (36.6 mm, spread 3.3, on men and 31.2 mm, spread 2.2, on women in "European adults", PMC6714104).
// The other origins follow the direction of the differences that studies agree on, not a table of their own.
import {clamp} from './random.js';

const MEAN = {
  white: {nose_wide: -.24, bridge_high: .1, nose_tip_size: -.2},
  middle_eastern: {nose_wide: -.28, bridge_high: .22, nose_hump: .16, nose_long: .12, nose_tip_size: -.15, brow_near: .1},
  asian: {nose_wide: -.08, bridge_high: -.3, nose_out: -.12, eye_hooded: .22},
  black: {nose_wide: .2, bridge_high: -.22, nostrils: .15, lip_upper: .15, lip_lower: .15}
};
/** How much people of one origin differ, on top of what the sampler does. */
const SPREAD = {
  nose_wide: .24, nose_long: .32, nose_out: .3, nose_tip_size: .32, nose_tip_up: .28, nose_hump: .26, bridge_high: .26, bridge_wide: .22, nostrils: .22,
  eye_size: .16, eye_apart: .18, eye_tilt: .2, eye_deep: .2, eye_wide: .16, brow_high: .18, brow_arch: .2, brow_near: .2,
  mouth_wide: .24, lip_upper: .24, lip_lower: .24, lip_bow: .2, jaw_wide: .22, chin_long: .2, chin_wide: .22, chin_out: .2, cheek_bones: .1, cheek_full: .14,
  face_long: .2, forehead_tall: .2, forehead_wide: .16, ear_size: .22, ear_out: .16
};

/** {trait: weight} for {ancestry, features}; the same draw gives the same face. */
export function proportions({ancestry, features = 1}, draw) {
  const total = Object.values(ancestry).reduce((a, b) => a + b, 0) || 1, much = features < .9 ? .6 : 1, out = {}; // plain faces are near the middle
  for (const name of new Set([...Object.keys(SPREAD), ...Object.values(MEAN).flatMap(Object.keys)])) {
    const mean = Object.entries(ancestry).reduce((sum, [group, w]) => sum + w / total * (MEAN[group]?.[name] ?? 0), 0);
    const v = Number(draw.normal(`face ${name}`, mean, (SPREAD[name] ?? .1) * much, Math.max(name === 'ear_out' ? -.3 : -.7, mean - .6), mean + .6).toFixed(2)); // nobody drawn is an oddity
    if (Math.abs(v) >= .03) out[name] = v;
  }
  return out;
}

// Everything that can be set about a face, with the words for it, and a library of ready-made parts and
// feelings. The names of traits and muscles are those of public/data/face/sculpt.pak (docs/DATA.md).
// No DOM and no three.js here: links are checked with these lists too.

/** Traits by region: [name, label, words for less and more, the least that still looks right (else -1)]. */
export const REGIONS = [
  {id: 'face', name: 'Face', traits: [
    ['head_size', 'Head', 'Small', 'Large'], ['head_wide', 'Head width', 'Narrow', 'Wide'], ['head_tall', 'Top of the head', 'Flat', 'High'], ['head_deep', 'Back of the head', 'Flat', 'Round'],
    ['face_long', 'Face length', 'Short', 'Long'], ['face_full', 'Fullness', 'Slim', 'Full'],
    ['forehead_tall', 'Forehead', 'Low', 'High'], ['forehead_out', 'Forehead shape', 'Sloping', 'Bulging'], ['forehead_wide', 'Forehead width', 'Narrow', 'Wide'], ['temples_full', 'Temples', 'Hollow', 'Full']]},
  {id: 'eyes', name: 'Eyes', traits: [
    ['eye_size', 'Size', 'Small', 'Big'], ['eye_open', 'Openness', 'Narrow', 'Open'], ['eye_wide', 'Width', 'Short', 'Long'], ['eye_apart', 'Distance', 'Close', 'Far apart'],
    ['eye_tilt', 'Tilt', 'Down', 'Up'], ['eye_high', 'Height', 'Low', 'High'], ['eye_deep', 'Depth', 'Bulging', 'Deep'], ['eye_hooded', 'Upper lid', 'Clear', 'Hooded'],
    ['eye_bags', 'Bags below', 'Smooth', 'Heavy', -.5], ['eye_uneven', 'Higher eye', 'Right', 'Left'], ['iris_size', 'Iris', 'Small', 'Large'], ['pupil_size', 'Pupils', 'Tiny', 'Wide']]},
  {id: 'brows', name: 'Brows', traits: [
    ['brow_high', 'Height', 'Low', 'High'], ['brow_tilt', 'Slant', 'Drooping', 'Rising'], ['brow_arch', 'Arch', 'Flat', 'Arched'], ['brow_near', 'Distance', 'Far apart', 'Close'], ['brow_heavy', 'Brow bone', 'Soft', 'Heavy']]},
  {id: 'nose', name: 'Nose', traits: [
    ['nose_long', 'Length', 'Short', 'Long'], ['nose_wide', 'Width', 'Narrow', 'Broad', -.8], ['nose_out', 'How far out', 'Flat', 'Far out'], ['bridge_high', 'Bridge height', 'Low', 'High'], ['bridge_wide', 'Bridge width', 'Thin', 'Wide'],
    ['nose_hump', 'Profile', 'Scooped', 'Humped'], ['nose_tip_up', 'Tip', 'Hanging', 'Turned up'], ['nose_tip_size', 'Tip size', 'Fine', 'Round'], ['nostrils', 'Nostrils', 'Pinched', 'Flared'], ['nose_bent', 'Bend', 'Left', 'Right']]},
  {id: 'mouth', name: 'Mouth', traits: [
    ['mouth_wide', 'Width', 'Narrow', 'Wide'], ['lip_upper', 'Upper lip', 'Thin', 'Full'], ['lip_lower', 'Lower lip', 'Thin', 'Full'], ['lip_bow', 'Bow of the lip', 'Flat', 'Deep'], ['lip_corners', 'Corners', 'Down', 'Up'],
    ['mouth_out', 'How far out', 'Back', 'Forward'], ['mouth_high', 'Height', 'Low', 'High'], ['mouth_tilted', 'Higher corner', 'Left', 'Right'],
    ['teeth_long', 'Front teeth', 'Short', 'Long'], ['teeth_gap', 'Gap in the teeth', '', 'Wide', 0], ['teeth_crooked', 'Crooked teeth', '', 'Crooked', 0]]},
  {id: 'cheeks', name: 'Cheeks', traits: [
    ['cheek_bones', 'Cheekbones', 'Soft', 'Strong'], ['cheek_high', 'Height of the bones', 'Low', 'High'], ['cheek_apples', 'Apples', 'Flat', 'Round'], ['cheek_full', 'Cheeks', 'Hollow', 'Full']]},
  {id: 'jaw', name: 'Jaw', traits: [
    ['jaw_wide', 'Jaw width', 'Narrow', 'Wide'], ['jaw_square', 'Corners of the jaw', 'Soft', 'Square', -.7], ['jaw_line', 'Jawline', 'Soft', 'Sharp'], ['chin_long', 'Chin length', 'Short', 'Long'], ['chin_wide', 'Chin width', 'Pointed', 'Broad'],
    ['chin_out', 'How far out', 'Back', 'Forward'], ['chin_cleft', 'Dimple in the chin', '', 'Deep', 0], ['double_chin', 'Double chin', 'Lean', 'Full', -.5], ['jaw_side', 'To one side', 'Left', 'Right']]},
  {id: 'ears', name: 'Ears', traits: [
    ['ear_size', 'Size', 'Small', 'Big'], ['ear_out', 'Standing out', 'Flat', 'Far out', -.35], ['ear_high', 'Height', 'Low', 'High'], ['ear_lobes', 'Lobes', 'Short', 'Long'], ['ear_pointed', 'Pointed', '', 'Like an elf', 0]]}
];

/** name -> [least, most] of every trait. */
export const TRAITS = Object.fromEntries(REGIONS.flatMap(r => r.traits.map(([name, , , , least = -1]) => [name, [least, 1]])));

/** The sliders that do most, each with the traits it moves together and how far: a big nose is long, broad and far out. */
export const MAIN = [
  {name: 'Face', sliders: [
    ['Size of the head', 'Small', 'Large', {head_size: 1}], ['Width of the face', 'Narrow', 'Wide', {head_wide: .6, jaw_wide: .6, face_full: .4, forehead_wide: .4}],
    ['Length of the face', 'Short', 'Long', {face_long: 1, chin_long: .3, forehead_tall: .3}], ['Jaw', 'Fine', 'Strong', {jaw_square: .7, jaw_wide: .4, chin_wide: .6, chin_out: .3}],
    ['Cheekbones', 'Soft', 'Strong', {cheek_bones: .8, cheek_full: -.4}]]},
  {name: 'Nose', sliders: [
    ['Size of the nose', 'Small', 'Big', {nose_long: .7, nose_wide: .6, nose_out: .7, nose_tip_size: .4}], ['Width of the nose', 'Narrow', 'Broad', {nose_wide: .9, nostrils: .35, bridge_wide: .4}],
    ['Length of the nose', 'Short', 'Long', {nose_long: 1}]]},
  {name: 'Eyes', sliders: [['Size of the eyes', 'Small', 'Big', {eye_size: 1, eye_open: .3}], ['Shape of the eyes', 'Round', 'Almond', {eye_wide: .7, eye_open: -.4, eye_tilt: .4}]]},
  {name: 'Mouth and ears', sliders: [
    ['Width of the mouth', 'Narrow', 'Wide', {mouth_wide: 1}], ['Lips', 'Thin', 'Full', {lip_upper: .9, lip_lower: .9, mouth_out: .15}], ['Ears', 'Small', 'Big', {ear_size: 1, ear_out: .2}]]}
];

/** Where a slider of MAIN stands: how much of its mix there is in a face. */
export function amountOf({sculpt = {}}, mix) {
  let own = 0, all = 0;
  for (const [name, w] of Object.entries(mix)) { own += w * (sculpt[name] ?? 0); all += w * w; }
  return Math.max(-1, Math.min(1, own / all));
}

/** Moves the traits of a mix until it is there `value` times. What makes them differ from each other stays, as long as their limits allow. */
export function putAmount(spec, mix, value) {
  for (let tries = 0; tries < 6; tries++) {
    const by = value - amountOf(spec, mix);
    if (Math.abs(by) < .004) break;
    for (const [name, w] of Object.entries(mix)) {
      const [least, most] = TRAITS[name];
      put(spec, 'sculpt', name, Math.round(Math.max(least, Math.min(most, (spec.sculpt?.[name] ?? 0) + w * by)) * 1000) / 1000);
    }
  }
}

const both = (label, ...names) => ({label, left: {up: names.map(n => `${n}_l`)}, right: {up: names.map(n => `${n}_r`)}});
const one = (label, ...up) => ({label, all: {up}});
const sides = (label, less, more, down, up) => ({label, ends: [less, more], all: {up: [up], down: [down]}});

/**
 * GNM's 68 muscles by region. Each slider pulls all muscles in `up`, and below zero those in `down`: `all`, or
 * the `left` and `right` side of the face, which are theirs. apart: only worth showing for each side on its own.
 */
export const MUSCLES = [
  {name: 'Brows', items: [both('Lift the inner ends', 'inner_brow_raiser'), both('Lift the outer ends', 'outer_brow_raiser'), both('Frown', 'brow_lowerer')]},
  {name: 'Eyes', items: [
    both('Close', 'eyes_closed'), both('Open wide', 'upper_lid_raiser'), both('Squint', 'lid_tightener'), both('Lift the cheeks', 'cheek_raiser'),
    {label: 'Look aside', ends: ['Left', 'Right'], apart: true, left: {up: ['eyes_look_left_l'], down: ['eyes_look_right_l']}, right: {up: ['eyes_look_left_r'], down: ['eyes_look_right_r']}},
    {label: 'Look up or down', ends: ['Down', 'Up'], apart: true, left: {up: ['eyes_look_up_l'], down: ['eyes_look_down_l']}, right: {up: ['eyes_look_up_r'], down: ['eyes_look_down_r']}}]},
  {name: 'Nose and cheeks', items: [both('Wrinkle the nose', 'nose_wrinkler'), both('Puff the cheeks', 'cheek_puff'), both('Suck in the cheeks', 'cheek_suck')]},
  {name: 'Mouth', items: [
    both('Smile', 'lip_corner_puller'), both('Corners down', 'lip_corner_depressor'), both('Dimples', 'dimpler'), both('Stretch', 'lip_stretcher'), sides('To the side', 'Left', 'Right', 'mouth_right', 'mouth_left'),
    both('Show the upper teeth', 'upper_lip_raiser'), both('Show the lower teeth', 'lower_lip_depressor'), both('Kiss', 'lip_pucker'),
    {label: 'Round and forward', left: {up: ['lip_funneler_lt', 'lip_funneler_lb']}, right: {up: ['lip_funneler_rt', 'lip_funneler_rb']}},
    both('Press the lips', 'lip_pressor'), both('Tighten the lips', 'lip_tightener'),
    {label: 'Upper lip in', left: {up: ['lip_suck_lt']}, right: {up: ['lip_suck_rt']}}, {label: 'Lower lip in', left: {up: ['lip_suck_lb']}, right: {up: ['lip_suck_rb']}}]},
  {name: 'Jaw', items: [one('Open', 'jaw_drop'), one('Lips shut over an open jaw', 'lips_toward'), sides('To the side', 'Left', 'Right', 'jaw_sideways_right', 'jaw_sideways_left'), one('Forward', 'jaw_thrust'), one('Push up the chin', 'chin_raiser_b', 'chin_raiser_t')]},
  {name: 'Tongue', items: [one('Out', 'tongue_out'), sides('To the side', 'Left', 'Right', 'tongue_right', 'tongue_left'), sides('Up or down', 'Down', 'Up', 'tongue_down', 'tongue_up')]}
];
const pulls = ({all, left, right}) => [all, left, right].filter(Boolean).flatMap(({up, down = []}) => [...up, ...down]);
export const MUSCLE_NAMES = MUSCLES.flatMap(g => g.items.flatMap(pulls));

/** Where head and eyes point, on top of any movement: -1..1, as seen from the front. */
export const LOOK = [
  ['eyes_side', 'Eyes aside', 'Left', 'Right'], ['eyes_up', 'Eyes up or down', 'Down', 'Up'],
  ['head_turn', 'Turn the head', 'Left', 'Right'], ['head_nod', 'Head up or down', 'Down', 'Up'], ['head_tilt', 'Tilt the head', 'Left', 'Right']
];
export const LOOK_NAMES = LOOK.map(([name]) => name);

const number = (name, count) => Array.from({length: count}, (_, i) => `${name}_${String(i).padStart(3, '0')}`);
/** All directions Google's GNM knows for a head, as they are: 253 for its shape and 383 for its movements. */
export const GOOGLE = [
  {id: 'head', name: 'Head', about: 'The shape of the head. The first ones do most.', names: number('head', 170)},
  {id: 'mouth', name: 'Mouth and jaw', about: 'Movements of cheeks, lips and jaw.', names: number('lower_face_region', 150)},
  {id: 'right_eye', name: 'Eye on the left', about: 'Movements of brow and lids.', names: number('right_eye_region', 100)},
  {id: 'left_eye', name: 'Eye on the right', about: 'Movements of brow and lids.', names: number('left_eye_region', 100)},
  {id: 'teeth', name: 'Teeth', about: 'The shape of teeth and gums. Smile to see them.', names: number('teeth', 80)},
  {id: 'tongue', name: 'Tongue', about: 'Movements of the tongue. Open the mouth to see it.', names: ['tongue_mean', ...number('tongue', 31)]},
  {id: 'eyeballs', name: 'Eyeballs', about: 'Size and shape of the eyeballs, and the pupils.', names: [...number('eyes', 3), ...number('pupils', 1)]}
];
export const GOOGLE_NAMES = GOOGLE.flatMap(g => g.names);
export const GOOGLE_MOST = 3; // as far as GNM's directions make sense, in their own units

/** What may be set in each of these parts of a character: {name: [least, most]}. */
export const FACE_RULES = {
  sculpt: TRAITS, muscles: Object.fromEntries(MUSCLE_NAMES.map(n => [n, [0, 1]])),
  look: Object.fromEntries(LOOK_NAMES.map(n => [n, [-1, 1]])), google: Object.fromEntries(GOOGLE_NAMES.map(n => [n, [-GOOGLE_MOST, GOOGLE_MOST]]))
};

/** Sets one value of a part such as `sculpt`; zeros, and parts that hold nothing, are left out. */
export function put(spec, part, name, value) {
  const all = {...spec[part], [name]: value};
  if (!value) delete all[name];
  if (Object.keys(all).length) spec[part] = all;
  else delete spec[part];
}

/** Traits that few faces have, or have much of: a shuffle seldom brings them, and then only a little. */
const RARE = new Set(['eye_uneven', 'nose_bent', 'mouth_tilted', 'jaw_side', 'eye_bags', 'teeth_long', 'teeth_gap', 'teeth_crooked', 'chin_cleft', 'double_chin', 'ear_pointed', 'pupil_size', 'iris_size']);

/** Shuffles the traits of one region, or of all of them for null. random() gives 0 .. 1. */
export function shuffle(spec, region, random = Math.random) {
  for (const {traits} of REGIONS.filter(r => !region || r.id === region)) for (const [name] of traits) {
    const [least, most] = TRAITS[name], rare = RARE.has(name), v = (random() + random() + random() - 1.5) / 1.5 * (rare ? .3 : 1);
    put(spec, 'sculpt', name, name === 'ear_pointed' || random() < (rare ? .7 : .25) ? 0 : Math.round(Math.max(least, Math.min(most, v)) * 20) / 20);
  }
}

/** Takes everything back that was set about one region, or about all of them for null. */
export function smooth(spec, region) {
  for (const {traits} of REGIONS.filter(r => !region || r.id === region)) for (const [name] of traits) put(spec, 'sculpt', name, 0);
}

/** Ready-made parts by region: [id, name, traits]. Choosing one sets every trait that any of its neighbours uses. */
export const SHAPES = {
  face: [
    ['oval', 'Oval', {face_long: .3, cheek_bones: .2, jaw_wide: -.25, chin_wide: -.2}],
    ['round', 'Round', {face_long: -.6, face_full: .7, cheek_full: .5, jaw_wide: .1, chin_long: -.5, chin_wide: .35, head_wide: .3}],
    ['square', 'Square', {face_long: -.1, jaw_wide: .6, jaw_square: .9, chin_wide: .8, forehead_wide: .4}],
    ['heart', 'Heart', {forehead_wide: .7, cheek_bones: .4, jaw_wide: -.7, chin_wide: -.7, chin_long: .15}],
    ['diamond', 'Diamond', {forehead_wide: -.6, cheek_bones: .75, cheek_full: -.3, jaw_wide: -.6, chin_wide: -.5, face_long: .2}],
    ['long', 'Long', {face_long: 1, chin_long: .4, head_wide: -.5, face_full: -.2}],
    ['pear', 'Pear', {forehead_wide: -.8, head_wide: -.1, jaw_wide: .9, face_full: .6, chin_wide: .5}],
    ['slim', 'Slim', {face_full: -.45, jaw_wide: -.4, head_wide: -.45, chin_wide: -.2}],
    ['chiselled', 'Chiselled', {jaw_square: .8, jaw_wide: .3, cheek_bones: .7, cheek_full: -.6, chin_wide: .5, face_full: -.4, face_long: .2}],
    ['soft', 'Soft', {face_full: .5, jaw_square: -.5, cheek_bones: -.3, cheek_full: .3, chin_long: -.2}]],
  eyes: [
    ['almond', 'Almond', {eye_wide: .7, eye_tilt: .35, eye_open: -.1}],
    ['round', 'Round', {eye_open: .8, eye_wide: -.6, eye_size: .3}],
    ['big', 'Big', {eye_size: .85, eye_open: .3}],
    ['small', 'Small', {eye_size: -.8}],
    ['narrow', 'Narrow', {eye_open: -.9, eye_wide: .4}],
    ['upturned', 'Upturned', {eye_tilt: .9, eye_wide: .3}],
    ['downturned', 'Downturned', {eye_tilt: -.8}],
    ['hooded', 'Hooded', {eye_hooded: .9, eye_deep: .2}],
    ['deep', 'Deep-set', {eye_deep: .9, eye_open: -.1}],
    ['bulging', 'Bulging', {eye_deep: -.9, eye_open: .5}],
    ['close', 'Close together', {eye_apart: -.8}],
    ['apart', 'Far apart', {eye_apart: .8}],
    ['tired', 'Tired', {eye_bags: 1, eye_hooded: .5, eye_open: -.4, eye_tilt: -.2}]],
  brows: [
    ['high', 'High', {brow_high: .8}], ['low', 'Low', {brow_high: -.8, brow_heavy: .2}], ['arched', 'Arched', {brow_arch: 1, brow_high: .2}], ['flat', 'Flat', {brow_arch: -.9}],
    ['rising', 'Rising', {brow_tilt: .9, brow_arch: .2}], ['drooping', 'Drooping', {brow_tilt: -.9}], ['heavy', 'Heavy', {brow_heavy: 1, brow_high: -.4}], ['together', 'Close together', {brow_near: 1}]],
  nose: [
    ['straight', 'Straight', {bridge_high: .5, nose_wide: -.3, bridge_wide: -.2}],
    ['small', 'Small', {nose_long: -.7, nose_wide: -.3, nose_out: -.4, nose_tip_size: -.2}],
    ['button', 'Button', {nose_long: -.7, nose_tip_size: .6, nose_tip_up: .4, bridge_high: -.5}],
    ['turned-up', 'Turned up', {nose_tip_up: .9, nose_hump: -.6, nose_long: -.2}],
    ['roman', 'Roman', {nose_hump: .8, bridge_high: .6, nose_long: .3, nose_out: .3}],
    ['hawk', 'Hawk', {nose_hump: .8, nose_tip_up: -.9, nose_long: .5, nose_wide: -.3, nose_out: .3}],
    ['long', 'Long', {nose_long: 1, nose_out: .3}],
    ['narrow', 'Narrow', {nose_wide: -.6, bridge_wide: -.5, nostrils: -.1}],
    ['broad', 'Broad', {nose_wide: .9, nostrils: .3, nose_tip_size: .2}],
    ['flat', 'Flat bridge', {bridge_high: -.9, nose_out: -.4, bridge_wide: .4}],
    ['round', 'Round tip', {nose_tip_size: 1, nose_wide: .2}],
    ['big', 'Big', {nose_long: .6, nose_wide: .6, nose_out: .8, nose_tip_size: .5, bridge_wide: .4}],
    ['bent', 'Bent', {nose_bent: .8, nose_hump: .5}]],
  mouth: [
    ['full', 'Full', {lip_upper: .8, lip_lower: .8, mouth_out: .2}],
    ['thin', 'Thin', {lip_upper: -.9, lip_lower: -.9, mouth_out: -.2}],
    ['wide', 'Wide', {mouth_wide: .9}],
    ['small', 'Small', {mouth_wide: -.9}],
    ['bow', 'Cupid’s bow', {lip_bow: 1, lip_upper: .4, mouth_wide: -.2}],
    ['lower', 'Full lower lip', {lip_lower: 1, lip_upper: -.3}],
    ['upper', 'Full upper lip', {lip_upper: 1, lip_lower: -.3}],
    ['pouting', 'Pouting', {mouth_out: .9, lip_upper: .6, lip_lower: .7, mouth_wide: -.4}],
    ['smiling', 'Corners up', {lip_corners: .8}],
    ['grim', 'Corners down', {lip_corners: -.8, lip_upper: -.2}]],
  cheeks: [
    ['high', 'High bones', {cheek_bones: .8, cheek_high: .8, cheek_full: -.2}], ['strong', 'Strong bones', {cheek_bones: 1}], ['hollow', 'Hollow', {cheek_full: -.9, cheek_bones: .4}],
    ['full', 'Full', {cheek_full: .9}], ['apples', 'Round apples', {cheek_apples: 1, cheek_full: .2}], ['flat', 'Flat', {cheek_bones: -.8, cheek_apples: -.7}]],
  jaw: [
    ['square', 'Square', {jaw_square: 1, jaw_wide: .4, chin_wide: .6}], ['wide', 'Wide', {jaw_wide: 1}], ['narrow', 'Narrow', {jaw_wide: -.9, chin_wide: -.3}], ['sharp', 'Sharp', {jaw_line: 1, jaw_square: .4}],
    ['pointed', 'Pointed chin', {chin_wide: -1, chin_long: .4}], ['strong', 'Strong chin', {chin_out: .8, chin_wide: .5, chin_long: .3}], ['small', 'Small chin', {chin_out: -.8, chin_long: -.6}],
    ['long', 'Long chin', {chin_long: 1}], ['dimple', 'Chin dimple', {chin_cleft: 1, chin_wide: .3}], ['double', 'Double chin', {double_chin: 1, jaw_line: -.8}]],
  ears: [
    ['small', 'Small', {ear_size: -.8}], ['big', 'Big', {ear_size: .9}], ['out', 'Standing out', {ear_out: 1}], ['flat', 'Lying flat', {ear_out: -.35}], ['lobes', 'Long lobes', {ear_lobes: 1}], ['elf', 'Elf', {ear_pointed: 1, ear_size: .2}]]
};

const zeros = Object.fromEntries(Object.entries(SHAPES).map(([region, list]) => [region, Object.fromEntries(list.flatMap(([, , traits]) => Object.keys(traits)).map(name => [name, 0]))]));

/** Gives a spec the ready-made part `id` of a region, or none of them for null. */
export function putShape(spec, region, id) {
  const [, , traits = {}] = SHAPES[region].find(s => s[0] === id) ?? [];
  for (const [name, v] of Object.entries({...zeros[region], ...traits})) put(spec, 'sculpt', name, v);
}

/** The ready-made part a spec has in a region: its id, null for none, undefined for something of one's own. */
export function shapeIn({sculpt = {}}, region) {
  const fits = traits => Object.keys(zeros[region]).every(name => Math.abs((sculpt[name] ?? 0) - (traits[name] ?? 0)) < .005);
  return fits({}) ? null : SHAPES[region].find(([, , traits]) => fits(traits))?.[0];
}

const pair = (name, w) => ({[`${name}_l`]: w, [`${name}_r`]: w});
/** Feelings: moods of body.pak, and faces made with single muscles, eyes and head. All at full strength, 1. */
export const FEELINGS = [
  {id: 'gentle', name: 'Calm', expression: {gentle: 1}}, {id: 'happy', name: 'Happy', expression: {happy: 1}}, {id: 'grin', name: 'Grinning', expression: {grin: 1}},
  {id: 'laughing', name: 'Laughing', expression: {grin: .7}, muscles: {jaw_drop: .45, ...pair('cheek_raiser', .8), ...pair('lid_tightener', .6)}, look: {head_nod: .25}},
  {id: 'smirk', name: 'Smirking', muscles: {lip_corner_puller_l: .7, dimpler_l: .4, ...pair('lid_tightener', .35), outer_brow_raiser_l: .4}, look: {head_tilt: .15}},
  {id: 'flirting', name: 'Flirting', expression: {gentle: .5}, muscles: {eyes_closed_r: 1, lip_corner_puller_r: .5, lip_corner_puller_l: .3, outer_brow_raiser_l: .5}, look: {head_tilt: .35}},
  {id: 'proud', name: 'Proud', expression: {gentle: .5}, muscles: {...pair('lid_tightener', .3), chin_raiser_b: .3, chin_raiser_t: .3}, look: {head_nod: .4, eyes_up: -.3}},
  {id: 'shy', name: 'Shy', muscles: {...pair('lip_corner_puller', .35), ...pair('lip_pressor', .4), ...pair('inner_brow_raiser', .5)}, look: {head_nod: -.35, head_turn: -.25, head_tilt: .3, eyes_side: .4, eyes_up: .25}},
  {id: 'sad', name: 'Sad', expression: {sad: 1}},
  {id: 'crying', name: 'Crying', expression: {sad: .8}, muscles: {...pair('lid_tightener', .8), ...pair('lip_corner_depressor', .6), ...pair('lip_stretcher', .5), jaw_drop: .15, chin_raiser_b: .5}, look: {head_nod: -.2}},
  {id: 'worried', name: 'Worried', muscles: {...pair('inner_brow_raiser', .8), ...pair('brow_lowerer', .35), ...pair('lip_corner_depressor', .3), ...pair('lip_pressor', .5)}},
  {id: 'pouting', name: 'Pouting', muscles: {chin_raiser_b: .6, chin_raiser_t: .6, ...pair('lip_corner_depressor', .5), ...pair('lip_pucker', .3), ...pair('inner_brow_raiser', .5)}, look: {head_nod: -.2, eyes_up: .3}},
  {id: 'angry', name: 'Angry', expression: {angry: 1}},
  {id: 'shouting', name: 'Shouting', expression: {angry: .8}, muscles: {jaw_drop: .7, ...pair('upper_lip_raiser', .35), ...pair('lower_lip_depressor', .5), ...pair('nose_wrinkler', .5)}},
  {id: 'grumpy', name: 'Grumpy', muscles: {...pair('brow_lowerer', .8), ...pair('lip_corner_depressor', .6), ...pair('lip_pressor', .5), ...pair('lid_tightener', .3)}, look: {head_nod: -.2, eyes_up: .3}},
  {id: 'skeptical', name: 'Sceptical', muscles: {outer_brow_raiser_l: .9, inner_brow_raiser_l: .6, brow_lowerer_r: .7, lid_tightener_r: .5, mouth_right: .2, ...pair('lip_pressor', .4)}, look: {head_tilt: -.15}},
  {id: 'surprise', name: 'Surprised', expression: {surprise: 1}},
  {id: 'amazed', name: 'Amazed', muscles: {jaw_drop: .7, ...pair('inner_brow_raiser', .8), ...pair('outer_brow_raiser', .8), ...pair('upper_lid_raiser', .8)}},
  {id: 'scared', name: 'Scared', expression: {scared: 1}}, {id: 'disgust', name: 'Disgusted', expression: {disgust: 1}},
  {id: 'confused', name: 'Confused', muscles: {brow_lowerer_l: .6, outer_brow_raiser_r: .7, inner_brow_raiser_r: .7, lip_corner_depressor_l: .4, mouth_left: .2, lid_tightener_l: .4}, look: {head_tilt: .4, eyes_side: .2}},
  {id: 'thinking', name: 'Thinking', muscles: {mouth_right: .25, ...pair('lip_pressor', .5), ...pair('brow_lowerer', .35)}, look: {eyes_side: .5, eyes_up: .7, head_tilt: .2, head_nod: .12}},
  {id: 'focused', name: 'Focused', muscles: {...pair('brow_lowerer', .55), ...pair('lid_tightener', .6), ...pair('lip_tightener', .4)}, look: {head_nod: -.1}},
  {id: 'bored', name: 'Bored', muscles: {...pair('eyes_closed', .4), mouth_left: .15, ...pair('lip_corner_depressor', .2)}, look: {head_tilt: -.35, eyes_side: -.4, eyes_up: .2}},
  {id: 'eye-roll', name: 'Rolling the eyes', muscles: {...pair('outer_brow_raiser', .35), mouth_right: .15, ...pair('dimpler', .5)}, look: {eyes_up: 1, eyes_side: .35, head_nod: .1}},
  {id: 'tired', name: 'Tired', expression: {tired: 1}}, {id: 'grimace', name: 'Grimacing', expression: {grimace: 1}}, {id: 'squint', name: 'Squinting', expression: {squint: 1}},
  {id: 'pucker', name: 'Kissing', expression: {pucker: 1}}, {id: 'whistling', name: 'Whistling', muscles: {...pair('lip_pucker', .8), ...pair('lip_tightener', .3), ...pair('cheek_suck', .3), ...pair('outer_brow_raiser', .4)}, look: {eyes_up: .3}},
  {id: 'biting', name: 'Biting the lip', muscles: {lip_suck_lb: .8, lip_suck_rb: .8, ...pair('upper_lip_raiser', .3), ...pair('inner_brow_raiser', .4)}},
  {id: 'snarl', name: 'Snarling', expression: {snarl: 1}}, {id: 'mouth_right', name: 'Wry', expression: {mouth_right: 1}}, {id: 'blow', name: 'Puffed cheeks', expression: {blow: 1}},
  {id: 'tongue', name: 'Tongue out', expression: {tongue: 1}},
  {id: 'cheeky', name: 'Cheeky', expression: {happy: .5}, muscles: {tongue_out: .8, jaw_drop: .3, eyes_closed_l: 1}, look: {head_tilt: .3}},
  {id: 'cross-eyed', name: 'Cross-eyed', muscles: {eyes_look_right_l: .9, eyes_look_left_r: .9, ...pair('inner_brow_raiser', .5), ...pair('lip_pucker', .4)}},
  {id: 'wink_left', name: 'Winking', expression: {wink_left: 1}}, {id: 'blink', name: 'Eyes closed', expression: {blink: 1}}
];
/** The moods of body.pak, to be mixed: [name, label]. */
export const MOODS = [
  ['gentle', 'Calm'], ['happy', 'Happy'], ['grin', 'Grinning'], ['sad', 'Sad'], ['angry', 'Angry'], ['scared', 'Scared'], ['surprise', 'Surprised'], ['disgust', 'Disgusted'], ['tired', 'Tired'],
  ['squint', 'Squinting'], ['grimace', 'Grimacing'], ['snarl', 'Snarling'], ['pucker', 'Kissing'], ['funnel', 'Lips round'], ['lips_in', 'Lips in'], ['squeeze', 'Lips pressed'], ['suck', 'Cheeks sucked in'], ['blow', 'Cheeks puffed'],
  ['mouth_right', 'Mouth to the left'], ['mouth_left', 'Mouth to the right'], ['open_wide', 'Mouth wide open'], ['tongue', 'Tongue out'], ['talk_a', 'Saying A'], ['talk_o', 'Saying O'], ['talk_e', 'Saying E'],
  ['wink_right', 'Left eye shut'], ['wink_left', 'Right eye shut'], ['blink', 'Both eyes shut']
];
const PARTS = ['expression', 'muscles', 'look'], MOST = {expression: 1.2, muscles: 1, look: 1};
const times = (part, weights, by) => Object.fromEntries(Object.entries(weights ?? {}).map(([name, w]) => [name, Math.round(Math.max(-MOST[part], Math.min(MOST[part], w * by)) * 1000) / 1000]).filter(([, w]) => w));

/** Gives a spec a feeling as strongly as `by` says, and nothing else on the face; null for none. */
export function putFeeling(spec, id, by = 1) {
  const feeling = FEELINGS.find(f => f.id === id) ?? {};
  for (const part of PARTS) {
    const all = times(part, feeling[part], by);
    if (part === 'expression' || Object.keys(all).length) spec[part] = all;
    else delete spec[part];
  }
}

/** The feeling a spec shows: {id, by}, {id: null} for none, or undefined for a mix of one's own. */
export function feelingIn(spec) {
  const has = part => Object.entries(spec[part] ?? {}).filter(([, w]) => w);
  if (!PARTS.some(part => has(part).length)) return {id: null};
  for (const {id, ...feeling} of FEELINGS) {
    const own = PARTS.filter(p => feeling[p]), [first] = own, [name, full] = Object.entries(feeling[first])[0], by = (spec[first]?.[name] ?? 0) / full;
    // The first one may be at its limit already, so a stronger one is tried as well.
    for (const k of by > 0 ? [by, ...(full * by >= MOST[first] ? [1.1, 1.15, 1.2] : [])] : []) {
      if (PARTS.every(part => { const all = times(part, feeling[part], k), now = has(part); return now.length === Object.keys(all).length && now.every(([n, w]) => Math.abs(w - (all[n] ?? 9)) < .006); })) return {id, by: k};
    }
  }
}

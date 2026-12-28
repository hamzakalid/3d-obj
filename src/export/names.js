// What each bone is called in the engines. Every table starts from the role a bone has in a
// humanoid (the names of VRM 1.0); swinging hair and twist helpers have no role.

const FINGERS = {thumb: 'Thumb', index: 'Index', middle: 'Middle', ring: 'Ring', pinky: 'Little'};
const PARTS = finger => (finger === 'Thumb' ? ['Metacarpal', 'Proximal', 'Distal'] : ['Proximal', 'Intermediate', 'Distal']);
const LIMBS = {shoulder: 'Shoulder', arm: 'UpperArm', elbow: 'LowerArm', hand: 'Hand', leg: 'UpperLeg', knee: 'LowerLeg', foot: 'Foot', toe_base: 'Toes'};
const SIDES = ['left', 'right'], capital = s => s[0].toUpperCase() + s.slice(1);

/** GNM joint -> role. Joints that are not here (finger tips) only mark where a bone ends. */
export const ROLES = {
  hips: 'hips', spine_1: 'spine', spine_2: 'chest', spine_3: 'upperChest', neck: 'neck', head: 'head',
  ...Object.fromEntries(SIDES.flatMap(side => [
    [`${side}_eye`, `${side}Eye`],
    ...Object.entries(LIMBS).map(([joint, name]) => [`${side}_${joint}`, side + name]),
    ...Object.entries(FINGERS).flatMap(([joint, name]) => PARTS(name).map((part, i) => [`${side}_hand_${joint}_${i + 1}`, side + name + part]))
  ]))
};

const split = role => { const [, side, rest] = /^(left|right)?(.+)$/.exec(role); return [side, rest]; };
const THUMB = {ThumbMetacarpal: 'ThumbProximal', ThumbProximal: 'ThumbIntermediate'}; // Unity counts the thumb like a finger

const UNREAL = {
  hips: 'pelvis', spine: 'spine_01', chest: 'spine_02', upperChest: 'spine_03', neck: 'neck_01', head: 'head',
  Eye: 'eye', Shoulder: 'clavicle', UpperArm: 'upperarm', LowerArm: 'lowerarm', Hand: 'hand',
  UpperLeg: 'thigh', LowerLeg: 'calf', Foot: 'foot', Toes: 'ball',
  ...Object.fromEntries(Object.entries(FINGERS).flatMap(([joint, name]) => PARTS(name).map((part, i) => [name + part, `${joint}_0${i + 1}`])))
};
/** Readable, and mirrored by Blender and Maya alike: `UpperArm_L`. */
const plain = (side, rest) => {
  const [, finger, part] = /^(Thumb|Index|Middle|Ring|Little)(.+)$/.exec(rest) ?? [];
  const name = finger ? `${finger}${PARTS(finger).indexOf(part) + 1}` : capital(rest);
  return side ? `${name}_${side[0].toUpperCase()}` : name;
};

const STYLES = {
  unity: (side, rest) => capital((side ?? '') + (side ? THUMB[rest] ?? rest : rest)),
  godot: (side, rest) => capital((side ?? '') + rest),
  unreal: (side, rest) => UNREAL[rest] + (side ? `_${side[0]}` : ''),
  plain
};
export const NAMINGS = Object.keys(STYLES);

/** The name of the bone with this role. */
export const boneName = (role, naming) => STYLES[naming](...split(role));

/**
 * The name of a twist helper: `limb` is the role of the bone it helps, `at` its place, counted from
 * the shoulder or hip, `count` how many that limb has. Unreal counts forearms and shins from the far end.
 */
export function twistName(limb, at, count, naming) {
  const [side, rest] = split(limb);
  if (naming === 'unreal') return `${UNREAL[rest]}_twist_0${rest.startsWith('Lower') ? count - at : at + 1}_${side[0]}`;
  return naming === 'plain' ? `${rest}Twist${at + 1}_${side[0].toUpperCase()}` : `${capital(side)}${rest}Twist${at + 1}`;
}

/** The name of joint `at` in the hair's chain number `chain`. */
export const hairName = (chain, at, naming) => {
  const [c, k] = [chain, at].map(n => String(n + 1).padStart(2, '0'));
  return naming === 'unreal' ? `hair_${c}_${k}` : `Hair_${c}_${k}`;
};

/** The name of joint `at` in the skirt's string number `chain`. */
export const skirtName = (chain, at, naming) => hairName(chain, at, naming).replace(/^hair/i, h => (h === 'hair' ? 'skirt' : 'Skirt'));

/** A name that is safe in every file system and program: `Black suit (slim)` -> `Black_suit_slim`. */
export const safeName = (text, other = 'Character') =>
  (text.normalize('NFKD').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || other).replace(/^(con|prn|aux|nul|(com|lpt)\d)$/i, '$&_'); // Windows keeps these

/** Hands out names, each only once: `Oak`, `Oak_2`, ... Upper and lower case count as the same. */
export function unique(used = new Set()) {
  return name => {
    let own = name;
    for (let i = 2; used.has(own.toLowerCase()); i++) own = `${name}_${i}`;
    used.add(own.toLowerCase());
    return own;
  };
}

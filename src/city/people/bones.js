// The skeleton of light people: 22 of the 64 joints of the engine. Fingers keep the shape they were baked with, eyes go with the head.
// No three.js here, so that it runs anywhere.
const SIDES = ['left', 'right'], LIMB = ['shoulder', 'arm', 'elbow', 'hand', 'leg', 'knee', 'foot', 'toe_base'];
export const BONES = ['hips', 'spine_1', 'spine_2', 'spine_3', 'neck', 'head', ...SIDES.flatMap(s => LIMB.map(l => `${s}_${l}`))];
export const N = BONES.length;
export const AT = Object.fromEntries(BONES.map((b, i) => [b, i]));
const UP = {spine_1: 'hips', spine_2: 'spine_1', spine_3: 'spine_2', neck: 'spine_3', head: 'neck', shoulder: 'spine_3', arm: 'shoulder', elbow: 'arm', hand: 'elbow', leg: 'hips', knee: 'leg', foot: 'knee', toe_base: 'foot'};
/** Parents, always before their children. */
export const PARENTS = Int8Array.from(BONES, b => {
  const [, side, part] = /^(left_|right_)?(.+)$/.exec(b), up = UP[part];
  return up === undefined ? -1 : AT[up] ?? AT[side + up];
});
/** What a bone of the engine becomes: itself, or the nearest kept bone above it. */
export const keeper = name => { const [, side, rest] = /^(left_|right_)?(.+)$/.exec(name); return BONES.includes(name) ? name : rest.startsWith('hand_') ? `${side}hand` : rest === 'eye' ? 'head' : null; };

/** How much of a gesture over a walk each bone takes: arms and head all of it, the back part of it, hips and legs none. */
export const UPPER = {spine_1: .25, spine_2: .5, spine_3: .8, neck: 1, head: 1, shoulder: 1, arm: 1, elbow: 1, hand: 1};
/** The same with only the right or the left arm, for a phone at the ear. */
export const shareOf = (name, mask) => {
  const [, side, rest] = /^(left_|right_)?(.+)$/.exec(name), part = rest.startsWith('hand_') ? 'hand' : rest === 'eye' ? 'head' : rest.replace(/_twist.*$/, '');
  const much = UPPER[part] ?? 0;
  return mask !== 'both' ? side && side !== `${mask}_` ? 0 : side ? much : much * (part === 'head' || part === 'neck' ? .7 : .3) : much;
};
/** What a vertex belongs to: tints change cloth only. */
export const PARTS = {skin: 0, hair: 1, top: 2, bottom: 3, shoes: 4, other: 5};

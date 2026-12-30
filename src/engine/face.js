// What a face can do beyond body.pak: the traits of pipeline/sculpt.py, the named muscles of Google's
// GNM, all of GNM's own directions, and where somebody looks. The packs are large, so each is loaded
// when the first person needs it.
import {Quaternion, Vector3} from 'three/webgpu';

/** The set a direction of GNM belongs to: head_012 -> head. */
export const setOf = name => name.replace(/_(\d+|mean)$/, '');

const FILES = {sculpt: 'sculpt', muscles: 'sculpt', head: 'google_head', eyes: 'google_inside', teeth: 'google_inside', tongue: 'google_inside', pupils: 'google_inside',
  left_eye_region: 'google_eyes', right_eye_region: 'google_eyes', lower_face_region: 'google_mouth'};
const BONES = ['sculpt', 'head', 'eyes', 'teeth']; // sets that make a head; the others move it

/** Whether a direction of GNM moves a face, instead of making another one. */
export const moves = name => !BONES.includes(setOf(name));

const some = weights => Object.values(weights ?? {}).some(Boolean);
const within = x => Math.max(-1, Math.min(1, x));
const SIDES = ['l', 'r'];

/** Where each eye looks, theirs on the left first: {x: to their left, y: up}, both -1..1. */
export function gazeOf({look = {}, muscles: m = {}}) {
  const way = (name, side) => m[`eyes_look_${name}_${side}`] ?? 0;
  return SIDES.map(s => ({x: within((look.eyes_side ?? 0) + way('left', s) - way('right', s)), y: within((look.eyes_up ?? 0) + way('up', s) - way('down', s))}));
}

/** The muscles at work, by GNM's names: the lids go along with the eyes. Shut eyes are left to the lids of body.js, which really meet. */
function musclesOf(spec) {
  const out = Object.fromEntries(Object.entries(spec.muscles ?? {}).filter(([name]) => !name.startsWith('eyes_')));
  gazeOf(spec).forEach(({x, y}, i) => {
    for (const [name, w] of [['left', x], ['right', -x], ['up', y], ['down', -y]]) if (w > 0) out[`eyes_look_${name}_${SIDES[i]}`] = w;
  });
  return out;
}

/** {set: {name: weight}} of everything `spec` asks for; `moving`: the sets that move a face instead of those that make it. */
function setsOf(spec, moving) {
  const out = moving ? {muscles: musclesOf(spec)} : {sculpt: spec.sculpt};
  for (const [name, w] of Object.entries(spec.google ?? {})) if (w && moves(name) === moving) (out[setOf(name)] ??= {})[name] = w;
  return Object.entries(out).filter(([, weights]) => some(weights));
}

/** The files of public/data/face that `spec` needs. */
export const filesOf = spec => [...new Set([false, true].flatMap(moving => setsOf(spec, moving)).map(([set]) => FILES[set]))];

/** What the pack `file` brings, for a BodyModel to learn(). */
export function learn(model, {meta, arrays}) {
  model.sets ??= new Map();
  for (const [set, {names, wide}] of Object.entries(meta.sets)) {
    const part = (name, i) => arrays[`${set}_${i < wide ? 'wide' : 'fine'}${name}`];
    model.sets.set(set, {verts: arrays[`${set}_verts`], joints: arrays[`${set}_joints`],
      at: new Map(names.map((name, i) => [name, {i, k: i < wide ? i : i - wide, moves: part('', i), scale: part('_scale', i)}]))});
  }
}

/** Adds {name: weight} of one set to vertices, and to joints where there are any. */
export function add(model, set, weights, V, J) {
  const {verts, joints, at} = model.sets?.get(set) ?? {}, m = verts?.length * 3;
  if (!verts) throw new Error(`The face pack with ${set} is not loaded`);
  for (const [name, w] of Object.entries(weights)) {
    const one = at.get(name);
    if (!one) throw new Error(`Unknown face shape ${name}`);
    if (!w) continue;
    const {i, k, moves, scale} = one, s = w * scale[k];
    for (let v = 0, p = k * m; v < verts.length; v++, p += 3) {
      const o = verts[v] * 3;
      V[o] += s * moves[p];
      V[o + 1] += s * moves[p + 1];
      V[o + 2] += s * moves[p + 2];
    }
    if (J && joints) model.eyes.forEach((joint, e) => { for (let c = 0; c < 3; c++) J[joint * 3 + c] += w * joints[i * 6 + e * 3 + c]; });
  }
  return V;
}

/** Shapes the bones and the flesh of a face: traits, and GNM's directions for heads. */
export function sculpt(model, spec, V, J) {
  model.eyes ??= ['left_eye', 'right_eye'].map(name => model.jointIndex.get(name));
  for (const [set, weights] of setsOf(spec, false)) add(model, set, weights, V, J);
}

/** Pulls the muscles of a face. Returns true if its tongue was asked for. */
export function pull(model, spec, V) {
  const sets = setsOf(spec, true);
  for (const [set, weights] of sets) add(model, set, weights, V);
  return sets.some(([set, weights]) => set === 'tongue' || Object.entries(weights).some(([name, w]) => w && name.startsWith('tongue')));
}

/** How far the lids are shut, by the expression and by the muscles for it. What both eyes share is a blink: a wink also lifts a cheek. */
export function lidsOf({expression: {blink = 0, wink_left = 0, wink_right = 0} = {}, muscles: {eyes_closed_l: l = 0, eyes_closed_r: r = 0} = {}}) {
  const both = Math.min(l, r);
  return {blink: Math.max(blink, both), wink_left: Math.max(wink_left, l - both), wink_right: Math.max(wink_right, r - both)};
}

/** Somebody with the same head and eyelids whose face is at rest. A shut eye stays shut. */
export function atRest({muscles, google, look: {eyes_side, eyes_up, ...head} = {}, ...spec}) {
  const {blink} = lidsOf({...spec, muscles}), bones = Object.entries(google ?? {}).filter(([name]) => !moves(name));
  return {...spec, expression: {blink}, look: head, ...(bones.length && {google: Object.fromEntries(bones)})};
}

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const ASIDE = 26, UP = 22, DOWN = 21, TURN = 58, NOD = 34, TILT = 28; // degrees at 1

/** How `look` holds head and eyes on top of any movement: [[joint, quaternion]], or null. */
export function poseOf(spec) {
  const {head_turn: turn = 0, head_nod: nod = 0, head_tilt: tilt = 0} = spec.look ?? {}, out = [];
  const by = (...turns) => turns.reduce((q, [axis, degrees]) => q.multiply(new Quaternion().setFromAxisAngle(axis, degrees * Math.PI / 180)), new Quaternion());
  if (turn || nod || tilt) for (const [joint, share] of [['neck', .42], ['head', .58]]) out.push([joint, by([Y, turn * TURN * share], [X, -nod * NOD * share], [Z, -tilt * TILT * share])]);
  gazeOf(spec).forEach(({x, y}, i) => {
    if (x || y) out.push([`${['left', 'right'][i]}_eye`, by([Y, x * ASIDE], [X, -y * (y > 0 ? UP : DOWN)])]);
  });
  return out.length ? out : null;
}

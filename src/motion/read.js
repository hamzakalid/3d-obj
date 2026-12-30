// Reads a movement out of a file that somebody brings: FBX or GLB, as Mixamo and most other places hand them out. three.js opens the file;
// what comes out is plain numbers for retarget.js. Nothing of the file is drawn or kept.
//
// How the file is opened follows src/motion/external.js of Humanoit (https://github.com/azakhary/humanoit): a loader that fetches nothing
// the file names, joints found by what their names have in common, the rest pose from what the skin was bound to, and the movement sampled
// with three.js's own mixer. Copyright (c) 2026 Avetis Zakharyan and Humanoit contributors, MIT License; its text is in
// public/credits/humanoit-mit.txt.
import {AnimationMixer, LoadingManager, LoopOnce, Quaternion, Vector3} from 'three/webgpu';
import {told} from './retarget.js';

const FPS = 30, LONGEST = 60, MOST = 12; // pictures a second that are taken of it; seconds; movements out of one file
const SIDES = ['left', 'right'], FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'];
/** A name without what differs from file to file: `mixamorig:LeftUpLeg`, `Armature|left_up_leg` and `LeftUpLeg` are one. */
const bare = name => name.replace(/^.*[:|]/, '').replace(/^mixamorig\d*_?/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();

// What the joints are called where movements come from. Each family is known by the name of its thigh.
const limbs = (side, names) => Object.fromEntries(Object.entries(names).map(([joint, name]) => [`${side}_${joint}`, name]));
const FAMILIES = [
  {mark: 'leftupleg', names: side => ({ // Mixamo, and what Maya's HumanIK calls them
    hips: 'hips', spine_1: 'spine', spine_2: 'spine1', spine_3: 'spine2', neck: 'neck', head: 'head',
    ...limbs(side, {shoulder: `${side}shoulder`, arm: `${side}arm`, elbow: `${side}forearm`, hand: `${side}hand`, leg: `${side}upleg`, knee: `${side}leg`, foot: `${side}foot`, toe_base: `${side}toebase`}),
    ...Object.fromEntries(FINGERS.flatMap(f => [1, 2, 3, 4].map(i => [`${side}_hand_${f}_${i}`, `${side}hand${f}${i}`])))
  })},
  {mark: 'leftupperleg', names: side => ({ // Unity, Godot, VRM
    hips: 'hips', spine_1: 'spine', spine_2: 'chest', spine_3: 'upperchest', neck: 'neck', head: 'head',
    ...limbs(side, {shoulder: `${side}shoulder`, arm: `${side}upperarm`, elbow: `${side}lowerarm`, hand: `${side}hand`, leg: `${side}upperleg`, knee: `${side}lowerleg`, foot: `${side}foot`, toe_base: `${side}toes`}),
    ...Object.fromEntries(FINGERS.flatMap(f => ['proximal', 'intermediate', 'distal'].map((part, i) => [`${side}_hand_${f}_${i + 1}`, `${side}${f === 'pinky' ? 'little' : f}${part}`])))
  })},
  {mark: 'thighl', names: side => ({ // Unreal Engine
    hips: 'pelvis', spine_1: 'spine01', spine_2: 'spine02', spine_3: 'spine03', neck: 'neck01', head: 'head',
    ...limbs(side, {shoulder: `clavicle${side[0]}`, arm: `upperarm${side[0]}`, elbow: `lowerarm${side[0]}`, hand: `hand${side[0]}`, leg: `thigh${side[0]}`, knee: `calf${side[0]}`, foot: `foot${side[0]}`, toe_base: `ball${side[0]}`}),
    ...Object.fromEntries(FINGERS.flatMap(f => [1, 2, 3].map(i => [`${side}_hand_${f}_${i}`, `${f}0${i}${side[0]}`])))
  })},
  {mark: 'upperlegl', names: side => ({ // this app's own files
    hips: 'hips', spine_1: 'spine', spine_2: 'chest', spine_3: 'upperchest', neck: 'neck', head: 'head',
    ...limbs(side, {shoulder: `shoulder${side[0]}`, arm: `upperarm${side[0]}`, elbow: `lowerarm${side[0]}`, hand: `hand${side[0]}`, leg: `upperleg${side[0]}`, knee: `lowerleg${side[0]}`, foot: `foot${side[0]}`, toe_base: `toes${side[0]}`}),
    ...Object.fromEntries(FINGERS.flatMap(f => [1, 2, 3].map(i => [`${side}_hand_${f}_${i}`, `${f === 'pinky' ? 'little' : f}${i}${side[0]}`])))
  })},
  {mark: 'leftknee', names: side => ({ // GNM's own names
    hips: 'hips', spine_1: 'spine1', spine_2: 'spine2', spine_3: 'spine3', neck: 'neck', head: 'head',
    ...limbs(side, Object.fromEntries(['shoulder', 'arm', 'elbow', 'hand', 'leg', 'knee', 'foot', 'toe_base'].map(n => [n, bare(`${side}_${n}`)]))),
    ...Object.fromEntries(FINGERS.flatMap(f => [1, 2, 3, 4].map(i => [`${side}_hand_${f}_${i}`, bare(`${side}_hand_${f}_${i}`)])))
  })}
];
/** {GNM joint: name without what differs} for the names that a file has, or null where no thigh is known. */
export function namesFor(all) {
  const family = FAMILIES.find(f => all.has(f.mark));
  if (!family) return null;
  const out = {};
  for (const side of SIDES) for (const [joint, name] of Object.entries(family.names(side))) if (all.has(name)) out[joint] = name;
  // Unity counts the bones of a thumb one further out than VRM does.
  for (const side of SIDES) if (all.has(`${side}thumbmetacarpal`)) ['metacarpal', 'proximal', 'distal'].forEach((part, i) => { out[`${side}_hand_thumb_${i + 1}`] = `${side}thumb${part}`; });
  return out;
}

/** What a file is, 'fbx' or 'glb', by how it begins and only then by what it is called: a phone may hand it over under another name. */
export function kindOf(buffer, name = '') {
  const start = new TextDecoder('latin1').decode(new Uint8Array(buffer, 0, Math.min(24, buffer.byteLength)));
  return start.startsWith('glTF') ? 'glb' : /^Kaydara FBX|^; ?FBX/.test(start) ? 'fbx' : /\.fbx$/i.test(name) ? 'fbx' : /\.glb$/i.test(name) ? 'glb' : null;
}

/**
 * buffer: the bytes of a file; file: its name. Resolves with {names, rest, skinned, clips: [{title, frames, fps, P, Q}]}: the skeleton and
 * every movement in the file, each of which is with names and rest what retarget() takes as `source`. Throws an Error that says in plain
 * words what is wrong with the file.
 */
export async function readMotion(buffer, file) {
  const fbx = kindOf(buffer, file) === 'fbx', manager = new LoadingManager();
  manager.setURLModifier(url => (/^(blob:|data:)/.test(url) ? url : 'data:,')); // nothing is fetched because a file says so
  let root, clips;
  try {
    if (fbx) {
      const {FBXLoader} = await import('three/addons/loaders/FBXLoader.js');
      root = new FBXLoader(manager).parse(buffer, '');
      clips = root.animations;
    } else {
      const {GLTFLoader} = await import('three/addons/loaders/GLTFLoader.js'), asset = await new GLTFLoader(manager).parseAsync(buffer, '');
      root = asset.scene;
      clips = asset.animations;
    }
  } catch (error) {
    console.warn(error);
    throw told('This file could not be opened. It has to be an FBX or a GLB file with a skeleton that moves.');
  }
  const moving = (clips ?? []).filter(c => Number.isFinite(c.duration) && c.tracks.some(t => t.name.endsWith('.quaternion'))).slice(0, MOST);
  if (!moving.length) throw told('Nothing moves in this file. Choose one with an animation in it.');

  const nodes = new Map(), bound = new Map();
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (o.name && (!nodes.has(bare(o.name)) || o.isBone)) nodes.set(bare(o.name), o);
    // An FBX may come in with its first picture already on the bones. What its skin was bound to is how it rests.
    if (fbx && o.isSkinnedMesh) o.skeleton.bones.forEach((bone, i) => { if (!bound.has(bone)) bound.set(bone, o.skeleton.boneInverses[i].clone().invert()); });
    if (o.isMesh) { o.geometry.dispose(); for (const m of [o.material].flat()) m?.dispose(); }
  });
  const found = namesFor(new Set(nodes.keys()));
  if (!found) throw told('The skeleton in this file is not one that is known here. Mixamo, Unity, Unreal Engine and VRM skeletons are.');
  const joints = Object.keys(found), list = joints.map(j => nodes.get(found[j])), names = Object.fromEntries(joints.map((j, i) => [j, i]));
  const p = new Vector3(), q = new Quaternion(), s = new Vector3(), rest = {P: [], Q: []};
  for (const node of list) {
    (bound.get(node) ?? node.matrixWorld).decompose(p, q, s);
    rest.P.push(p.toArray());
    rest.Q.push(q.normalize().toArray());
  }
  const mixer = new AnimationMixer(root), n = list.length;
  const taken = moving.map(clip => {
    // One that only holds a pose has a single moment; two pictures of it make it a movement like the others.
    const frames = Math.max(2, Math.round(Math.min(clip.duration, LONGEST) * FPS) + 1), P = new Float32Array(frames * n * 3), Q = new Float32Array(frames * n * 4);
    const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    for (let f = 0; f < frames; f++) {
      mixer.setTime(Math.min(clip.duration, f / FPS));
      root.updateMatrixWorld(true);
      list.forEach((node, i) => {
        node.matrixWorld.decompose(p, q, s);
        p.toArray(P, (f * n + i) * 3);
        q.normalize().toArray(Q, (f * n + i) * 4);
      });
    }
    action.stop();
    mixer.uncacheClip(clip);
    return {title: clip.name ?? '', frames, fps: FPS, P, Q};
  });
  mixer.uncacheRoot(root);
  return {names, rest, skinned: bound.size > 0, clips: taken};
}

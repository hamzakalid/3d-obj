// Avatars: VRM 1.0, and VRM 0.x for programs that never moved on.
import {Gltf} from './gltf.js';
import {withTones} from './locks.js';
import {restPlaces} from './pose.js';
import {moodOf, portrait} from './portrait.js';

const PRESETS = ['happy', 'angry', 'sad', 'relaxed', 'surprised', 'aa', 'ih', 'ou', 'ee', 'oh', 'blink', 'blinkLeft', 'blinkRight'];
/** Names of VRM 0.x. */
const OLD = {neutral: 'neutral', happy: 'joy', angry: 'angry', sad: 'sorrow', relaxed: 'fun', aa: 'a', ih: 'i', ou: 'u', ee: 'e', oh: 'o', blink: 'blink', blinkLeft: 'blink_l', blinkRight: 'blink_r'};
const OLD_BONES = {ThumbMetacarpal: 'ThumbProximal', ThumbProximal: 'ThumbIntermediate'};
/** How far the eyes turn, in degrees, when what they look at is so far to the side. */
const GAZE = {side: [45, 30], up: [40, 18], down: [40, 22]};
/** Of hair, in the units of VRM: gravity, how far that may bend it as it hangs, the most stiffness, and how much sooner it calms down than on the stage. */
const PULL = .1, LEAN = 4 * Math.PI / 180, STIFFEST = .6, DAMP = 3;
const OLD_TAIL = .07; // VRM 0.x adds this after the last bone
const TERMS = 'https://vrm.dev/licenses/1.0/';

/** Whether a mesh belongs to the head alone, so that its wearer must not see it from inside. */
function onHead({joints, weights}, bones) {
  const head = bones.findIndex(b => b.role === 'head'), of = bones.map((b, i) => { while (i >= 0 && i !== head) i = bones[i].parent; return i === head; });
  return joints.every((j, i) => !weights[i] || of[j]);
}

/**
 * Hair as VRM moves it: every joint is pulled to where it rests by its stiffness, and down by gravity. Slanting links
 * need more stiffness to keep their form. Colliders are simpler than the body, so hair may rest inside one: it then gets
 * a smaller copy. tail: metres that hair goes on after the last bone. Returns {colliders, chains: [{bones, colliders: [numbers], joints: [{stiffness, drag, radius}]}]}, a joint per bone.
 */
export function swinging({chains, colliders: given}, bones, tail = 0) {
  const places = restPlaces(bones), colliders = [...given], less = (a, b) => a.map((v, k) => v - b[k]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const gap = (p, {bone, offset, tail, radius}) => {
    const a = offset.map((v, k) => v + places[bone][k]), along = tail ? less(tail, offset) : [0, 0, 0], ap = less(p, a), t = Math.max(0, Math.min(1, dot(ap, along) / (dot(along, along) || 1)));
    return Math.hypot(...less(ap, along.map(v => v * t))) - radius;
  };
  const fitted = (i, points) => {
    const least = Math.min(...points.slice(1).map(p => gap(p, given[i]))), radius = Math.floor((given[i].radius + least) * 200) / 200;
    if (least >= 0) return i;
    const known = colliders.findIndex(c => c.offset === given[i].offset && c.radius === radius);
    return known < 0 ? colliders.push({...given[i], radius: Math.max(.005, radius)}) - 1 : known;
  };
  return {chains: chains.map(({bones: links, drag, radius}) => {
    const points = links.map(b => places[b]), end = less(points.at(-1), points.at(-2));
    if (tail) points.push(points.at(-1).map((v, k) => v + end[k] / Math.hypot(...end) * tail));
    const own = given.map((_, i) => fitted(i, points));
    return {bones: links, colliders: own, joints: links.map((_, k) => {
      const next = Math.min(k + 1, points.length - 1), [x, y, z] = less(points[next], points[next - 1]), slant = Math.min(Math.PI / 2, Math.atan2(Math.hypot(x, z), -y));
      return {stiffness: Math.max(PULL / 2, Math.min(STIFFEST, PULL * Math.sin(slant - LEAN) / Math.sin(LEAN))), drag: 1 - Math.exp(-drag * DAMP / 60),
        radius: Math.max(0, Math.min(radius, ...own.map(i => gap(points[next], colliders[i]))))};
    })};
  }), colliders};
}

/** The character facing the other way, as VRM 0.x wants it. */
function turnedRound(character) {
  const flip = list => list.map((v, i) => (i % 3 === 1 ? v : -v)), mesh = m => ({...m, positions: flip(m.positions), normals: flip(m.normals), morphs: m.morphs.map(x => ({...x, positions: flip(x.positions), normals: flip(x.normals)}))});
  return {...character, meshes: character.meshes.map(mesh), props: [], bones: character.bones.map(b => {
    const M = b.inverseBind; // turned on both sides
    return {...b, position: flip(b.position), inverseBind: M.map((v, i) => ((i % 4 === 0 || i % 4 === 2) !== (i < 4 || (i > 7 && i < 12)) ? -v : v))};
  }), springs: {...character.springs, colliders: character.springs.colliders.map(c => ({...c, offset: flip(c.offset), tail: c.tail && flip(c.tail)}))}};
}

/** What every expression moves: {name: {mesh number: [{index, weight}]}}, with the chosen mood as `neutral`. */
function expressionsOf({meshes, expression}) {
  const names = [...new Set(meshes.flatMap(m => m.morphs.map(x => x.name)))], mood = moodOf(expression);
  const binds = faces => meshes.flatMap((m, mesh) => m.morphs.flatMap(({name}, index) => (faces[name] ? [{mesh, index, weight: Math.min(1, faces[name])}] : [])));
  return [['neutral', binds(mood)], ...names.map(name => [name, binds({[name]: 1})])];
}

function modern(gltf, character, eyes, picture) {
  const {bones, meshes, springs, name, credits} = character, node = i => gltf.bones[i];
  const expressions = {preset: {}, custom: {}};
  for (const [id, binds] of expressionsOf(character)) {
    expressions[id === 'neutral' || PRESETS.includes(id) ? 'preset' : 'custom'][id] = {morphTargetBinds: binds.map(({mesh, ...b}) => ({node: gltf.worn[mesh], ...b})),
      isBinary: false, overrideBlink: 'none', overrideLookAt: 'none', overrideMouth: 'none'}; // these faces can be laid over each other
  }
  const range = ([inputMaxValue, outputScale]) => ({inputMaxValue, outputScale});
  const extensions = {VRMC_vrm: {specVersion: '1.0',
    meta: {name, version: '1', authors: ['Made with Anybody'], copyrightInformation: credits.join('; '), thirdPartyLicenses: credits.join('\n'), licenseUrl: TERMS, ...(picture === null ? {} : {thumbnailImage: picture}),
      avatarPermission: 'everyone', allowExcessivelyViolentUsage: false, allowExcessivelySexualUsage: false, commercialUsage: 'corporation', allowPoliticalOrReligiousUsage: false,
      allowAntisocialOrHateUsage: false, creditNotation: 'required', allowRedistribution: true, modification: 'allowModificationRedistribution'},
    humanoid: {humanBones: Object.fromEntries(bones.flatMap(({role}, i) => (role ? [[role, {node: node(i)}]] : [])))},
    firstPerson: {meshAnnotations: meshes.map((m, i) => ({node: gltf.worn[i], type: onHead(m, bones) ? 'thirdPersonOnly' : 'auto'}))},
    lookAt: {type: 'bone', offsetFromHeadBone: eyes, rangeMapHorizontalInner: range(GAZE.side), rangeMapHorizontalOuter: range(GAZE.side), rangeMapVerticalDown: range(GAZE.down), rangeMapVerticalUp: range(GAZE.up)},
    expressions}};
  const {chains, colliders} = swinging(springs, bones);
  if (chains.length) extensions.VRMC_springBone = {specVersion: '1.0',
    colliders: colliders.map(({bone, offset, tail, radius}) => ({node: node(bone), shape: tail ? {capsule: {offset, radius, tail}} : {sphere: {offset, radius}}})),
    colliderGroups: chains.map((c, i) => ({name: `Around hair ${i + 1}`, colliders: c.colliders})),
    springs: chains.map(({bones: links, joints}, i) => ({name: `Hair ${i + 1}`, colliderGroups: [i],
      joints: links.map((bone, k) => ({node: node(bone), hitRadius: joints[k].radius, stiffness: joints[k].stiffness, gravityPower: PULL, gravityDir: [0, -1, 0], dragForce: joints[k].drag}))}))};
  return extensions;
}

/** Balls along a capsule, since VRM 0.x knows no others. */
const balls = ({offset, tail, radius}) => {
  const n = tail ? Math.min(6, Math.ceil(Math.hypot(...tail.map((v, k) => v - offset[k])) / radius / .6) + 1) : 1;
  return Array.from({length: n}, (_, i) => ({radius, at: offset.map((v, k) => v + (tail ? (tail[k] - v) * i / (n - 1) : 0))}));
};

function old(gltf, character, eyes, picture) {
  const {bones, meshes, springs, name, credits} = character, {chains, colliders} = swinging(springs, bones, OLD_TAIL), node = i => gltf.bones[i], {materials, nodes} = gltf.json;
  const unity = ([x, y, z]) => ({x, y, z: -z}), range = ([xRange, yRange]) => ({curve: [0, 0, 0, 1, 1, 1, 1, 0], xRange, yRange}), capital = s => s[0].toUpperCase() + s.slice(1);
  const oldBone = role => role.replace(/Thumb(Metacarpal|Proximal)$/, part => OLD_BONES[part]);
  return {VRM: {exporterVersion: 'Anybody', specVersion: '0.0',
    meta: {title: name, version: '1', author: 'Made with Anybody', contactInformation: '', reference: credits.join('; '), ...(picture === null ? {} : {texture: gltf.add('textures', {source: picture, sampler: 0})}),
      allowedUserName: 'Everyone', violentUssageName: 'Disallow', sexualUssageName: 'Disallow', commercialUssageName: 'Allow', otherPermissionUrl: '', licenseName: 'Other', otherLicenseUrl: ''},
    humanoid: {humanBones: bones.flatMap(({role}, i) => (role ? [{bone: oldBone(role), node: node(i), useDefaultValues: true}] : [])),
      armStretch: .05, legStretch: .05, upperArmTwist: .5, lowerArmTwist: .5, upperLegTwist: .5, lowerLegTwist: .5, feetSpacing: 0, hasTranslationDoF: false},
    firstPerson: {firstPersonBone: node(bones.findIndex(b => b.role === 'head')), firstPersonBoneOffset: unity(eyes),
      meshAnnotations: meshes.map((m, i) => ({mesh: nodes[gltf.worn[i]].mesh, firstPersonFlag: onHead(m, bones) ? 'ThirdPersonOnly' : 'Auto'})),
      lookAtTypeName: 'Bone', lookAtHorizontalInner: range(GAZE.side), lookAtHorizontalOuter: range(GAZE.side), lookAtVerticalDown: range(GAZE.down), lookAtVerticalUp: range(GAZE.up)},
    blendShapeMaster: {blendShapeGroups: expressionsOf(character).map(([id, binds]) => ({name: OLD[id] ? capital(OLD[id]) : capital(id), presetName: OLD[id] ?? 'unknown', isBinary: false, materialValues: [],
      binds: binds.map(({mesh, index, weight}) => ({mesh: nodes[gltf.worn[mesh]].mesh, index, weight: weight * 100}))}))},
    secondaryAnimation: {
      colliderGroups: colliders.map(c => ({node: node(c.bone), colliders: balls(c).map(({at, radius}) => ({offset: unity(at), radius}))})),
      boneGroups: chains.map(({bones: links, colliders: own, joints}, i) => ({comment: `Hair ${i + 1}`, stiffiness: Math.max(...joints.map(j => j.stiffness)), gravityPower: PULL, gravityDir: {x: 0, y: -1, z: 0},
        dragForce: joints[0].drag, center: -1, hitRadius: Math.min(...joints.map(j => j.radius)), bones: [node(links[0])], colliderGroups: own}))},
    materialProperties: materials.map(m => ({name: m.name, shader: 'VRM_USE_GLTFSHADER', renderQueue: 2000, floatProperties: {}, vectorProperties: {}, textureProperties: {}, keywordMap: {}, tagMap: {}}))}};
}

/**
 * character: gathered with pose 't', twist 'fold' and face 'neutral'; its mood becomes the neutral expression.
 * version: 1 for VRM 1.0, 0 for VRM 0.x, which VSeeFace and other older programs want. Returns a Uint8Array.
 */
export async function writeVrm(character, {version = 1, onStep = () => {}, signal = null} = {}) {
  const pause = async () => { signal?.throwIfAborted(); await new Promise(next => setTimeout(next)); };
  const whole = {...character, clips: [], props: []}, places = restPlaces(whole.bones), at = role => places[whole.bones.findIndex(b => b.role === role)];
  const middle = at('leftEye').map((v, k) => (v + at('rightEye')[k]) / 2);
  onStep('Taking the picture for the avatar…');
  await pause();
  const face = await portrait(whole, middle);
  await pause();
  const plain = withTones(whole), own = version ? plain : turnedRound(plain), sign = version ? [1, 1, 1] : [-1, 1, -1], eyes = middle.map((v, k) => (v - at('head')[k]) * sign[k]);
  const gltf = new Gltf();
  await gltf.character(own, {root: null, pause});
  const picture = face && gltf.image(face, 'Portrait'), extensions = (version ? modern : old)(gltf, own, eyes, picture ?? null);
  gltf.json.extensions = extensions;
  Object.keys(extensions).forEach(e => gltf.use(e));
  return gltf.file();
}

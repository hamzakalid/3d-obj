// Collects everything about one character as plain data for the file writers: bones, meshes, materials,
// face shapes, movements, the things people sit on and hold, and the numbers of swinging hair.
//
// Character: metres, y up, facing +z, standing on y = 0.
//   name, height, credits: [text]
//   bones: [{name, role, parent, position, kind, inverseBind}], parents before children. `role`: its name in a VRM
//     humanoid or null. kind: body, twist, hair (also the strings that a skirt hangs on), root. `position`: from its parent. All bones rest unturned.
//     `inverseBind`: 16 numbers, column after column, that take the vertices of the meshes to this bone.
//   meshes: [{name, kind, positions, normals, uvs, colors, indices, groups: [{start, count, material}], joints, weights, morphs}]
//     kind: body, wear, hair, brows, lashes, beard. uvs run down the picture. colors: linear light per vertex that
//     multiplies the material's colour, or null (hair only). morphs: [{name, positions, normals}] are differences;
//     a mesh only has those that move it. Triangles of hair run from the inside out: keep their order. Hair that a hat
//     hides is left out. Materials of hair that end in _Roots lie on the scalp and are blended, like brows and lashes.
//   materials: see textures.js; `shade` is the average of `colors`, for programs that cannot show those.
//   clips: [{id, name, loop, fps, seconds, travel, times, hips, turns: {bone number: quaternions}, props}]. `hips`: place of
//     the hips from their parent. Bones that are not in `turns` stay at rest. The last frame of a loop equals the first.
//     `travel`: metres per second [x, z] that the person would move; the clips themselves stay on the spot.
//     props: [{prop, positions, turns, sizes}]; every other object must have size 0 during the clip.
//   props: [{name, type, bone, within, position, turn, size, shown, meshes}]: hangs on a bone, on another object
//     (`within`), or on nothing (-1). shown: false means that it only appears in clips. Meshes as above, without bones.
//   springs: {chains: [{bones, stiffness, drag, gravity, radius, beside}], colliders: [{bone, offset, tail, radius}]}
//     as in engine/swing.js; colliders are balls (tail null) or capsules in the frame of their bone.
import {BufferGeometry, BufferAttribute} from 'three/webgpu';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {normalsOf} from '../engine/body.js';
import {finishNormals, follow} from '../engine/bound.js';
import {grows, nearestBeard} from '../lib/beard-map.js';
import {shapeOf} from '../engine/build.js';
import {atRest, lidsOf} from '../engine/face.js';
import {Human} from '../engine/human.js';
import {nearestHair} from '../engine/strand-styles.js';
import {faceMoves, LASHES, moodOf} from './faces.js';
import {hairLayers, withoutCovered} from './layers.js';
import {boneName, hairName, ROLES, safeName, skirtName, twistName, unique} from './names.js';
import {back, frozen, merged, rebind, restPlaces, rooted, sharedRoll, times, tPose} from './pose.js';
import {FPS, record} from './record.js';
import {BUDGET, compacted, simplified, withoutEyeBacks} from './simplify.js';
import {springsOf} from './springs.js';
import {Materials} from './textures.js';

const breath = () => new Promise(next => setTimeout(next)); // lets the page draw a frame
const MOST = {game: {cloth: 1024, hair: 1024}, light: {skin: 1024, cloth: 512, hair: 512, eye: 512, mouth: 256}}; // pixels, longest side
const FAINT = 2e-5; // metres: a face shape that moves a mesh less than this is left out

/** Strand hair cannot leave the graphics card, so the file gets the nearest ordinary style instead. */
async function withoutStrands(library, spec) {
  if (!spec.strands) return spec;
  const index = await library.index('hair'), {style, length, color} = spec.strands;
  const near = nearestHair(style, length, index), hair = (spec.hair ?? []).filter(h => index.find(i => i.id === h.id)?.kind !== 'hair');
  return {...spec, strands: null, hair: near ? [{id: near.id, color}, ...hair] : hair};
}

/** Nor can a file hold a beard of single hairs, which would be larger than all the rest: it gets the usual beard that is most like it. */
async function withoutGrown(library, spec) {
  if (!grows(spec.beard)) return spec;
  const index = await library.index('hair'), kind = id => index.find(i => i.id === id)?.kind, {color} = spec.beard;
  const like = nearestBeard(spec.beard).like.filter(kind), hair = (spec.hair ?? []).filter(h => !['beard', 'moustache'].includes(kind(h.id)));
  return {...spec, beard: null, hair: [...hair, ...like.map(id => (color ? {id, color} : {id}))]};
}

const numbers = (attribute, size) => {
  if (attribute.array instanceof Float32Array && attribute.itemSize === size) return attribute.array.slice();
  const out = new Float32Array(attribute.count * size);
  for (let i = 0; i < attribute.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = attribute.getComponent(i, k);
  return out;
};
const less = (a, b) => a.map((v, i) => v - b[i]);

/** The skeleton: 64 joints, twist helpers, swinging hair and, if `strings`, what skirts hang on, as they rest. Returns {bones, live: the three.js bones}. */
function readBones(human, lift, naming, strings) {
  const {rig, model: {meta: {bones: names, parents, twist}}} = human, at = i => Array.from(rig.rest.subarray(i * 3, i * 3 + 3)), bones = [];
  names.forEach((joint, i) => {
    const parent = parents[i], own = at(i), role = ROLES[joint] ?? null, helper = twist.find(t => t.bone === i);
    let name = role ? boneName(role, naming) : joint, position = parent < 0 ? own : less(own, at(parent));
    if (helper) {
      const {axis, scale, follows} = helper, limb = twist.filter(t => t.follows === follows).sort((a, b) => (a.scale < 0 ? a.scale - b.scale : a.scale - b.scale));
      const end = less(at(parents.indexOf(follows)), at(follows)), share = scale < 0 ? 1 + scale : scale;
      name = twistName(ROLES[names[follows]], limb.indexOf(helper), limb.length, naming);
      position = axis.map(a => a * share * (end[0] * axis[0] + end[1] * axis[1] + end[2] * axis[2])); // along the axis it does not matter where
    }
    bones.push({name, role, parent, position, kind: helper ? 'twist' : role ? 'body' : 'tip'});
  });
  const live = [...rig.bones], add = (chains, nameOf, from) => chains.forEach(({bones: links}, chain) => links.forEach((bone, k) => {
    bones.push({name: nameOf(chain, k, naming), role: null, parent: k ? live.length - 1 : from, position: bone.position.toArray(), kind: 'hair'});
    live.push(bone);
  }));
  add(human.hair.flatMap(h => h.swing?.chains ?? []), hairName, names.indexOf('head'));
  if (strings) add(human.figure.skirts.flatMap(s => s.chains), skirtName, 0);
  bones[0].position[1] += lift;
  restPlaces(bones).forEach((p, i) => { bones[i].inverseBind = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -p[0], -p[1], -p[2], 1]; });
  return {bones, live};
}

/** One dressed mesh as plain data. `live`: all bones; layers: which material groups to take; skin: {skinIndex, skinWeight} and skeleton if not its own. */
function readMesh(mesh, live, lift, {name, kind, material, layers, skin, skeleton = mesh.skeleton}) {
  const {geometry: {attributes, index}} = mesh, a = {...attributes, ...skin}, positions = numbers(a.position, 3), indices = [];
  for (let i = 1; i < positions.length; i += 3) positions[i] += lift;
  const to = skeleton.bones.map(b => live.indexOf(b)), joints = new Uint16Array(a.skinIndex.count * 4), weights = numbers(a.skinWeight, 4);
  for (let i = 0; i < joints.length; i += 4) {
    const sum = weights[i] + weights[i + 1] + weights[i + 2] + weights[i + 3];
    for (let k = i; k < i + 4; k++) { weights[k] /= sum; joints[k] = weights[k] ? to[a.skinIndex.array[k]] : 0; }
  }
  const groups = [];
  for (const {start, count, materialIndex} of layers) if (count) {
    const own = material(materialIndex), last = groups.at(-1);
    if (last?.material === own) last.count += count; else groups.push({start: indices.length, count, material: own});
    for (let i = start; i < start + count; i++) indices.push(index.array[i]);
  }
  return {name, kind, positions, normals: numbers(a.normal, 3), uvs: numbers(a.uv, 2), colors: a.color ? numbers(a.color, 3) : null,
    indices: Uint32Array.from(indices), groups, joints, weights, morphs: []};
}

const moving = morphs => morphs.filter(m => m.positions.some(v => Math.abs(v) > FAINT));

/** How the skin, the eyes and the inside of the mouth move in every face shape. */
function bodyMorphs({model, vertices: V}, moves) {
  const {vmap} = model.a, N = normalsOf(V, model.triangles);
  const spread = D => { const out = new Float32Array(vmap.length * 3); vmap.forEach((v, i) => out.set(D.subarray(v * 3, v * 3 + 3), i * 3)); return out; };
  return moving(moves.map(({name, moves: D}) => ({name, positions: spread(D), normals: spread(less(normalsOf(V.map((v, i) => v + D[i]), model.triangles), N))})));
}

/** The same for brows, lashes and beards, which lie on the face. */
function followMorphs({mesh: {geometry}, item: {pak}}, moves) {
  const P = geometry.attributes.position.array, N = geometry.attributes.normal.array, moved = new BufferGeometry(), {blink} = pak.arrays;
  return moving(moves.map(({name, moves: D, shut = LASHES[name]}) => {
    const positions = follow(pak, D, new Float32Array(P.length));
    if (blink && shut) for (let i = 0; i < P.length; i++) positions[i] += blink[i] * shut[P[i - i % 3] > 0 ? 0 : 1];
    moved.setAttribute('position', new BufferAttribute(P.map((v, i) => v + positions[i]), 3));
    finishNormals(moved, pak);
    return {name, positions, normals: less(moved.attributes.normal.array, N)};
  }));
}

/** Orders the triangles of hair from the head outwards, so that see-through locks lie over those behind them. */
function insideOut(mesh, [x, y, z]) {
  const {positions: P, indices} = mesh, out = new Uint32Array(indices.length);
  for (const {start, count} of mesh.groups) {
    const far = Array.from({length: count / 3}, (_, t) => {
      const c = [0, 1, 2].map(k => [0, 1, 2].reduce((s, i) => s + P[indices[start + t * 3 + i] * 3 + k], 0) / 3);
      return [Math.hypot(c[0] - x, Math.max(0, c[1] - y), c[2] - z), t];
    }).sort((a, b) => a[0] - b[0]);
    far.forEach(([, t], i) => out.set(indices.subarray(start + t * 3, start + t * 3 + 3), start + i * 3));
  }
  return {...mesh, indices: out};
}

/** The things of all recorded movements; one that looks the same and hangs on the same bone is only taken once. */
class Things {
  constructor(human, live, materials, names) {
    Object.assign(this, {human, live, materials, names, list: [], paints: new Map()});
  }

  meshOf(o) {
    const {attributes: a, index} = mergeVertices(o.geometry, 1e-6), {color, roughness, metalness} = o.material, look = JSON.stringify([o.name, color.getHex(), roughness, metalness]);
    if (!this.paints.has(look)) this.paints.set(look, this.materials.add(o.material, this.names.material(safeName(o.name[0].toUpperCase() + o.name.slice(1))), 'object'));
    return {name: o.name, kind: 'object', positions: numbers(a.position, 3), normals: numbers(a.normal, 3), uvs: numbers(a.uv, 2), colors: null,
      indices: Uint32Array.from(index.array), groups: [{start: 0, count: index.count, material: this.paints.get(look)}], joints: null, weights: null, morphs: []};
  }

  /** Returns [{object, shown, prop}] for a movement that is being played: the objects and their numbers in the list. */
  of(clip) {
    const taken = new Set(), out = [];
    const take = (object, within, parts = []) => {
      const meshes = [], bone = within < 0 ? this.live.indexOf(object.parent) : -1;
      (function walk(o) { if (o.isMesh) meshes.push(o); for (const c of o.children) if (!parts.includes(c)) walk(c); })(object);
      const size = ({geometry: g}) => { g.computeBoundingBox(); return [g.attributes.position.count, ...g.boundingBox.min, ...g.boundingBox.max].map(v => v.toFixed(4)); };
      const key = JSON.stringify([object.name, bone, within, meshes.map(o => [o.name, size(o)])]);
      let prop = this.list.findIndex((p, i) => p.key === key && !taken.has(i));
      if (prop < 0) prop = this.list.push({key, name: this.names.node(safeName(object.name[0].toUpperCase() + object.name.slice(1))), type: object.name, bone, within, shown: false, meshes: meshes.map(o => this.meshOf(o))}) - 1;
      taken.add(prop);
      return prop;
    };
    this.human.props.of(clip).forEach(({object, moving: parts}, i) => {
      const prop = take(object, -1, parts);
      out.push({object, prop, shown: () => this.human.props.of(clip)[i].share});
      for (const part of parts) out.push({object: part, prop: take(part, prop)});
    });
    return out;
  }
}

/** The limbs that have twist helpers, for sharedRoll(). */
const limbs = ({parents, twist}) => [...new Map(twist.map(({follows, driver, scale, axis}) =>
  [follows, {bone: follows, child: scale < 0 ? parents.indexOf(follows) : driver, axis, own: scale < 0}])).values()];

/** How every bone is turned in the T-pose, by number. */
function tTurns({rig, model: {meta}}) {
  const {bones, parents, twist} = meta, at = joint => { const i = bones.indexOf(joint) * 3; return Array.from(rig.rest.subarray(i, i + 3)); };
  const turns = {}, world = i => turns[i] ?? [0, 0, 0, 1];
  for (const [joint, q] of Object.entries(tPose(at))) turns[bones.indexOf(joint)] = q;
  rig.bones.forEach((bone, i) => bone.quaternion.fromArray(parents[i] < 0 ? world(i) : times(back(world(parents[i])), world(i))));
  rig.updateTwist();
  for (const {bone} of twist) turns[bone] = times(world(parents[bone]), rig.bones[bone].quaternion.toArray());
  return turns;
}

/**
 * clips: ids from anim/index.json. pose: how the bones rest: 'rest' (as the body was made, arms halfway down), 't' (arms
 * straight out) or 'now' (a still figure without bones, as it stands at `now`: {clip, time}). names: see names.js.
 * twist: 'fold' merges the twist helpers into the limbs. detail: 'full', 'game' or 'light'. face: 'neutral' leaves the
 * chosen expression out of the mesh; `expression` of the result then holds what to set, by the names of the face shapes. One that
 * these cannot make, such as a smirk, comes along as a shape of its own, `ownFace`. root: name of an extra bone on the floor.
 */
export async function gather(library, spec, {clips = [], pose = 'rest', names: naming = 'plain', twist = 'keep', detail = 'full', face = 'chosen',
  now = {clip: spec.animation, time: 1}, root = null, name = 'Character', onStep = () => {}, signal = null} = {}) {
  const human = new Human(library), next = async text => { signal?.throwIfAborted(); if (text) onStep(text); await breath(); };
  human.lively = false; // or loops would not close
  human.plain = true; // a face that a camera followed stays out of the files: their meshes are read at rest, and they carry face shapes of their own
  try {
    await next('Building the person…');
    const usual = await withoutGrown(library, await withoutStrands(library, spec)), plain = usual.skin?.photo ? {...usual, skin: {...usual.skin, oneSheet: true}} : usual; // see paintSkin()
    const calm = face === 'neutral' ? atRest(plain) : plain;
    if (calm !== plain) await library.body(plain);
    await human.build(calm);
    const [wear, hair, anim] = await Promise.all(['wear', 'hair', 'anim'].map(f => library.index(f)));
    // Without a movement nothing would move the strings of a skirt, so then it follows the legs.
    const {figure, model} = human, lift = -figure.sole, strings = pose === 'now' || clips.length > 0, {bones, live} = readBones(human, lift, naming, strings);
    const names = {node: unique(new Set([root, ...bones.map(b => b.name)].filter(Boolean).map(n => n.toLowerCase()))), material: unique(), clip: unique()};
    const materials = new Materials(MOST[detail]), things = new Things(human, live, materials, names);

    // Movements first: they are what may fail, and the meshes do not change meanwhile.
    const taped = [], still = pose === 'now';
    human.props.keep = true;
    for (const [i, id] of (still ? [now.clip].filter(Boolean) : clips).entries()) {
      await next(still ? 'Taking up the pose…' : clips.length > 1 ? `Recording movement ${i + 1} of ${clips.length}…` : 'Recording the movement…');
      const clip = await library.clip(id), about = anim.find(a => a.id === id), {loop, travel = [0, 0]} = clip.meta;
      let props = [];
      const tape = record(human, clip, live, () => (props = things.of(clip)), {lift, moment: still ? now.time : null});
      const turns = Object.fromEntries(tape.turns.map((t, i) => [i, t]).filter(([, t]) => t.some((v, k) => Math.abs(v - (k % 4 === 3 ? 1 : 0)) > 1e-6)));
      taped.push({id, name: names.clip(about?.name ?? id), loop: Boolean(loop), fps: FPS, seconds: clip.duration, travel: travel.map(v => v * human.rig.restHips.y),
        times: tape.times, hips: tape.hips, turns, props: tape.things.map((t, i) => ({prop: props[i].prop, ...t}))});
    }

    await next('Collecting the parts…');
    const moves = faceMoves(model, figure.lids), expression = calm === plain ? {} : moodOf(plain) ?? {ownFace: 1};
    if (expression.ownFace) {
      const {wink_left, wink_right} = lidsOf(plain);
      moves.push({name: 'ownFace', moves: less(shapeOf(model, plain).V, figure.vertices), shut: [wink_left, wink_right]});
    }
    const about = (list, id) => list.find(i => i.id === id), once = make => { const known = new Map(); return i => known.get(i) ?? known.set(i, make(i)).get(i); };
    const bodyKinds = [['Skin', 'skin'], ['Eyes', 'eye'], ['Mouth', 'mouth'], ['Tongue', 'mouth'], ['Lining', 'cloth'], ['Shirt_Hem', 'cloth']];
    const meshes = [{...readMesh(human.body, live, lift, {name: names.node('Body'), kind: 'body', layers: human.body.geometry.groups,
      material: once(i => materials.add(human.body.material[i], names.material(bodyKinds[i][0]), bodyKinds[i][1]))}), morphs: bodyMorphs(figure, moves)}];
    for (const {mesh, pak} of figure.worn) {
      const title = about(wear, mesh.name)?.name ?? pak.meta.name ?? mesh.name, {groups = [{}]} = pak.meta, several = new Set(groups.map(g => g.fabric)).size > 1;
      const {skinIndex, skinWeight} = pak.arrays, legs = strings || mesh.skeleton === human.body.skeleton ? {}
        : {skeleton: human.body.skeleton, skin: {skinIndex: new BufferAttribute(skinIndex, 4), skinWeight: new BufferAttribute(skinWeight, 4, true)}};
      meshes.push(readMesh(mesh, live, lift, {name: names.node(safeName(title)), kind: 'wear', layers: mesh.geometry.groups, ...legs,
        material: once(i => materials.add([mesh.material].flat()[i], names.material(safeName(several ? `${title} ${groups[i].fabric ?? 'cotton'}` : title)), 'cloth'))}));
    }
    for (const piece of human.hair) {
      const {mesh, item: {id, pak}} = piece, all = [mesh.material].flat(), {kind} = pak.meta, title = safeName(about(hair, id)?.name ?? id);
      const layers = hairLayers(mesh.geometry.groups, all), solid = layers.some(g => !all[g.materialIndex].transparent);
      const own = readMesh(mesh, live, lift, {name: names.node(title), kind: kind === 'moustache' ? 'beard' : kind, layers,
        material: once(i => materials.add(all[i], names.material(solid && all[i].transparent ? `${title}_Roots` : title), 'hair'))});
      if (own.colors) for (const {material} of own.groups) materials.list[material].shade = [0, 1, 2].map(k => own.colors.reduce((s, v, i) => (i % 3 === k ? s + v : s), 0) * 3 / own.colors.length);
      meshes.push({...own, morphs: pak.meta.followFace ? followMorphs(piece, moves) : []});
    }

    const places = restPlaces(bones), joint = role => places[bones.findIndex(b => b.role === role)], [x, y, z] = joint('head'), skull = [x, y + .07, z];
    const hats = figure.worn.flatMap(({pak}, i) => (pak.meta.hair === 'cap' ? [meshes[i + 1]] : []));
    if (hats.length) meshes.forEach((m, i) => { if (m.kind === 'hair') meshes[i] = withoutCovered(m, hats, skull); });

    const swings = human.hair.filter(h => h.swing).map(({swing}) => ({swing, bones: swing.chains.map(c => c.bones.map(b => live.indexOf(b)))}));
    const items = [...(plain.wear ?? []).map(w => about(wear, w.id)), ...(plain.hair ?? []).map(h => about(hair, h.id)), ...taped.map(c => about(anim, c.id))].filter(Boolean);
    const props = things.list.map(({key, ...prop}, i) => {
      const {positions, turns, sizes} = taped.flatMap(c => c.props).find(t => t.prop === i);
      return {...prop, position: Array.from(positions.subarray(0, 3)), turn: Array.from(turns.subarray(0, 4)), size: prop.within < 0 ? [1, 1, 1] : Array.from(sizes.subarray(0, 3))};
    });
    const height = human.vertices.reduce((most, v, i) => (i % 3 === 1 && v > most ? v : most), 0) + lift;
    let character = {name, height, bones, meshes: meshes.map(compacted).filter(m => m.indices.length), materials: materials.list, clips: taped, props,
      springs: springsOf(swings, i => (bones[i].kind === 'twist' ? bones[i].parent : i)),
      expression, credits: ['Body: GNM Body, Google, Apache-2.0', ...new Set(items.map(i => `${i.name}: ${i.author ?? i.source}, ${i.license}`))]};

    if (twist === 'fold') character.clips = character.clips.map(clip => sharedRoll(clip, limbs(model.meta)));
    if (pose === 't') character = rebind(character, tTurns(human));
    character = merged(character, bones.map((b, i) => (b.kind === 'tip' || (twist === 'fold' && b.kind === 'twist') ? b.parent : i)));
    if (detail !== 'full') {
      await next('Making it lighter…');
      character.meshes[0] = withoutEyeBacks(character.meshes[0], character.materials, joint('leftEye')[2]);
      character = await simplified(character, BUDGET[detail], () => next());
    }
    character.meshes = character.meshes.map(m => (['hair', 'beard'].includes(m.kind) ? insideOut(m, skull) : m));
    if (still) return frozen(character, character.clips[0]);
    return root ? rooted(character, root) : character;
  } finally {
    human.dispose();
  }
}

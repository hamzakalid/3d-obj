// Writes a character as one GLB file that other programs can open: bones, face shapes,
// textures, and every movement baked down to plain keyframes (twist bones and swinging
// hair included, since other programs do not know our rules for them).
import * as THREE from 'three/webgpu';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {Human} from './human.js';
import {nearestHair} from './strand-styles.js';

const FPS = 30, WARM_UP = 2.5; // seconds for the hair to settle into its swing
const breath = () => new Promise(next => setTimeout(next));

/** Strand hair cannot leave the graphics card, so the file gets the nearest ordinary style instead. */
async function withoutStrands(library, spec) {
  if (!spec.strands) return spec;
  const index = await library.index('hair'), {style, length, color} = spec.strands;
  const near = nearestHair(style, length, index), hair = (spec.hair ?? []).filter(h => index.find(i => i.id === h.id)?.kind !== 'hair');
  return {...spec, strands: null, hair: near ? [{id: near.id, color}, ...hair] : hair};
}

/** Runs one clip on `human` and notes every bone at every frame. */
function record(human, clip, name, bones) {
  const {player} = human, {loop} = clip.meta, dt = 1 / FPS;
  player.tracks = [];
  player.play(clip, 0);
  const playing = player.current, warm = Math.round(WARM_UP * FPS);
  for (let i = warm; i > 0; i--) {
    // A loop runs up to its start; anything else waits in its first pose.
    playing.time = (loop ? -i * dt : 0) - dt;
    human.update(dt);
  }
  const count = Math.max(2, Math.round(clip.duration * FPS) + 1), step = clip.duration / (count - 1);
  const times = Float32Array.from({length: count}, (_, i) => i * step);
  const turns = bones.map(() => new Float32Array(count * 4)), hips = new Float32Array(count * 3);
  const things = human.props.of(clip).flatMap(({object, moving}, i) => [{o: object, shown: () => human.props.of(clip)[i].share}, ...moving.map(o => ({o}))]);
  for (const t of things) Object.assign(t, {place: new Float32Array(count * 3), turn: new Float32Array(count * 4), size: new Float32Array(count * 3)});
  for (let f = 0; f < count; f++) {
    if (loop && f === count - 1) { // close the loop exactly
      turns.forEach(t => t.copyWithin(f * 4, 0, 4));
      hips.copyWithin(f * 3, 0, 3);
      for (const {place, turn, size} of things) {
        place.copyWithin(f * 3, 0, 3);
        turn.copyWithin(f * 4, 0, 4);
        size.copyWithin(f * 3, 0, 3);
      }
      break;
    }
    playing.time = f * step - dt;
    human.update(dt);
    bones.forEach((bone, i) => note(bone.quaternion, turns[i], f));
    human.rig.root.position.toArray(hips, f * 3);
    for (const {o, shown, place, turn, size} of things) {
      o.position.toArray(place, f * 3);
      note(o.quaternion, turn, f);
      if (shown) size.fill(shown(), f * 3, f * 3 + 3);
      else o.scale.toArray(size, f * 3);
    }
  }
  const track = (Kind, o, key, values, n) => (values.every((v, i) => Math.abs(v - values[i % n]) < 1e-5)
    ? new Kind(`${o.uuid}.${key}`, [0], values.slice(0, n)) : new Kind(`${o.uuid}.${key}`, times, values));
  return new THREE.AnimationClip(name, -1, [
    new THREE.VectorKeyframeTrack(`${human.rig.root.uuid}.position`, times, hips),
    ...bones.map((bone, i) => track(THREE.QuaternionKeyframeTrack, bone, 'quaternion', turns[i], 4)),
    ...things.flatMap(({o, place, turn, size}) => [track(THREE.VectorKeyframeTrack, o, 'position', place, 3),
      track(THREE.QuaternionKeyframeTrack, o, 'quaternion', turn, 4), track(THREE.VectorKeyframeTrack, o, 'scale', size, 3)])
  ]);
}

/** Writes a turn down, on the same side as the one before, so that nothing spins the long way round. */
function note(q, to, f) {
  const o = f * 4, sign = f && q.x * to[o - 4] + q.y * to[o - 3] + q.z * to[o - 2] + q.w * to[o - 1] < 0 ? -1 : 1;
  to.set([q.x * sign, q.y * sign, q.z * sign, q.w * sign], o);
}

/** Gets the things that people sit on and hold ready for the file: each shows only in its own movement. */
function packThings(sets, used) {
  const all = sets.map(({things}) => things.map(t => t.object));
  for (const {animation, things} of sets) {
    const own = things.map(t => t.object);
    for (const o of all.flat()) if (!own.includes(o)) animation.tracks.push(new THREE.VectorKeyframeTrack(`${o.uuid}.scale`, [0], [0, 0, 0]));
  }
  for (const o of all.flat()) {
    let name = o.name[0].toUpperCase() + o.name.slice(1);
    while (used.has(name)) name += ' 2';
    used.add(o.name = name);
    o.scale.setScalar(0);
    o.visible = true;
    o.traverse(({material}) => { if (material) Object.assign(material, {transparent: false, opacity: 1}); });
  }
}

/** Skin weights that add up to exactly one, with bone 0 wherever a weight is empty, as the format asks. */
function tidyWeights(geometry) {
  const {skinWeight: weight, skinIndex: index} = geometry.attributes, n = weight.count * 4;
  const w = new Float32Array(n), j = new Uint8Array(n);
  for (let i = 0; i < weight.count; i++) {
    const own = [weight.getX(i), weight.getY(i), weight.getZ(i), weight.getW(i)], sum = own[0] + own[1] + own[2] + own[3] || 1;
    for (let k = 0; k < 4; k++) {
      w[i * 4 + k] = own[k] / sum;
      j[i * 4 + k] = own[k] ? index.array[i * 4 + k] : 0;
    }
  }
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(j, 4));
}

/**
 * Hair is drawn twice here, solid and then with soft edges, which other programs would sort
 * wrongly. The file gets each part once: solid, or soft where it lies on the skin (brows, the
 * short hairs along a hairline).
 */
function singleLayer(mesh) {
  const {geometry, material} = mesh;
  if (!Array.isArray(material)) return;
  const solid = new Set(geometry.groups.filter(g => !material[g.materialIndex].transparent).map(g => g.start));
  const groups = geometry.groups.filter(g => !material[g.materialIndex].transparent || !solid.has(g.start));
  geometry.clearGroups();
  groups.forEach((g, i) => geometry.addGroup(g.start, g.count, i));
  mesh.material = groups.map(g => material[g.materialIndex]);
}

/**
 * @param {string[]} clips ids from anim/index.json, each becoming one movement in the file
 * @param {(text: string) => void} onStep told what is going on
 * @returns {Promise<{glb: ArrayBuffer, notes: string[]}>}
 */
export async function exportGlb(library, spec, {clips = [], onStep = () => {}} = {}) {
  const notes = [];
  if (spec.strands) notes.push('The strand hair was replaced by the nearest ordinary style.');
  const human = new Human(library);
  human.lively = false; // or loops would not close
  try {
    onStep('Building the person…');
    const plain = await withoutStrands(library, spec);
    await human.build(plain);
    const [wear, hair, anim] = await Promise.all(['wear', 'hair', 'anim'].map(f => library.index(f)));
    const scene = new THREE.Scene(), {group} = human;
    scene.name = 'Scene';
    group.name = 'Character';
    scene.add(group);
    const meshes = [];
    group.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
    const bones = [...new Set(meshes.flatMap(m => m.skeleton.bones))];
    const rest = bones.map(b => [b.position.clone(), b.quaternion.clone()]);
    human.rig.bones.forEach(b => { rest[bones.indexOf(b)]?.[1].identity(); });
    const rootRest = human.rig.restHips.clone();

    const animations = [], sets = [];
    human.props.keep = true;
    for (const [i, id] of clips.entries()) {
      onStep(clips.length > 1 ? `Recording movement ${i + 1} of ${clips.length}…` : 'Recording the movement…');
      await breath();
      const clip = await library.clip(id), animation = record(human, clip, anim.find(a => a.id === id)?.name ?? id, bones);
      animations.push(animation);
      sets.push({animation, things: human.props.of(clip)});
    }

    // The file itself rests in the pose the body was built in, which is what riggers expect.
    bones.forEach((b, i) => { b.position.copy(rest[i][0]); b.quaternion.copy(rest[i][1]); });
    human.rig.root.position.copy(rootRest);
    scene.updateMatrixWorld(true);

    const names = new Map([...wear, ...hair].map(i => [i.id, i.name])), used = new Set();
    for (const mesh of meshes) {
      mesh.userData = {};
      tidyWeights(mesh.geometry);
      let name = names.get(mesh.name) ?? (mesh.name === 'body' ? 'Body' : mesh.name || 'Hair');
      while (used.has(name)) name += ' 2';
      used.add(mesh.name = name);
      if (mesh.morphTargetInfluences) {
        mesh.morphTargetInfluences.fill(0);
        mesh.morphTargetDictionary = {...human.body.morphTargetDictionary};
      }
      if (human.hair.some(h => h.mesh === mesh)) singleLayer(mesh);
      for (const m of [mesh.material].flat()) {
        if (m.specularColorMap) m.specularIntensity *= .5; // about what the map takes away
        Object.assign(m, {bumpMap: null, bumpScale: 1, specularColorMap: null}); // hardly any other program reads these
        for (const t of Object.values(m)) if (t?.isTexture) t.userData.mimeType = 'image/jpeg';
        if (m.map && (m.transparent || m.alphaTest > 0)) m.map.userData.mimeType = 'image/png';
      }
    }
    packThings(sets, used);
    const items = [...(plain.wear ?? []).map(w => wear.find(i => i.id === w.id)), ...(plain.hair ?? []).map(h => hair.find(i => i.id === h.id)),
      ...clips.map(id => anim.find(i => i.id === id))].filter(Boolean);
    scene.userData = {credits: ['Body: GNM Body, Google, Apache-2.0', ...new Set(items.map(i => `${i.name}: ${i.author ?? i.source}, ${i.license}`))]};

    onStep('Writing the file…');
    await breath();
    const glb = await new GLTFExporter().parseAsync(scene, {binary: true, onlyVisible: true, animations});
    return {glb, notes};
  } finally {
    human.dispose();
  }
}

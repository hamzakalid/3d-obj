// The meshes of one person: body, clothes and hair over one skeleton. A new person is put
// together out of sight, while the one before is still on the stage.
import * as THREE from 'three/webgpu';
import {normalsOf} from './body.js';
import {boundGeometry, fitTo} from './bound.js';
import {separate} from './cloth.js';
import {Contact} from './contact.js';
import {blinkFor, bodyControls, closeLips, faceWeights, seatMouth, strongFeatures} from './figure.js';
import {Hair} from './hair.js';
import {Outline} from './outline.js';

// Movements that run on top of the chosen expression.
export const LIVE = ['blink', 'talk_a', 'talk_o', 'talk_e'];
const HIDDEN = 6000; // of 65535: what little of a vertex may show for it to count as covered

/** What every body shares: vertex data in drawing order, and the live movements as displacements. */
function bodyData(model) {
  if (model.drawing) return model.drawing;
  const {vmap, skinIndex, skinWeight} = model.a, n = vmap.length, si = new Uint8Array(n * 4), sw = new Uint16Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
    si[i * 4 + k] = skinIndex[vmap[i] * 4 + k];
    sw[i * 4 + k] = skinWeight[vmap[i] * 4 + k];
  }
  const live = LIVE.map(name => model.addExpression(new Float32Array(model.count * 3), {[name]: 1}));
  return model.drawing = {si, sw, live, morphs: live.map(D => spread(D, vmap, new Float32Array(n * 3)))};
}

/** Values per GNM vertex -> per drawn vertex (uv seams have two). */
function spread(from, vmap, to) {
  for (let i = 0; i < vmap.length; i++) {
    const v = vmap[i] * 3, o = i * 3;
    to[o] = from[v]; to[o + 1] = from[v + 1]; to[o + 2] = from[v + 2];
  }
  return to;
}

function shapeOf(model, spec) {
  // The face asks for Google's sampler, which takes a while; dragging a slider asks for the same face again and again.
  const key = JSON.stringify([spec.seed, spec.gender, spec.ancestry, spec.features, spec.uneven]);
  if (model.lastFace?.key !== key) model.lastFace = {key, face: faceWeights(model, spec)};
  const {shapes, expression} = strongFeatures(spec), {blink = 0, ...mood} = spec.expression ?? {};
  const {V, J} = model.shape({controls: bodyControls(model, spec), face: model.lastFace.face, strong: shapes, expression});
  closeLips(model, V);
  if (Object.keys(shapes).length) seatMouth(model, V);
  model.addExpression(V, mood);
  const lids = blinkFor(model, V);
  model.addExpression(V, {blink: blink * lids});
  return {V, J, lids};
}

const covered = covers => v => covers.some(c => c && (c[v >> 3] >> (v & 7)) & 1);

export class Build {
  /** `rig` and `player` may already be moving somebody else; nothing of theirs changes before dress(). */
  constructor(model, spec, rig, player) {
    Object.assign(this, {model, spec, rig, player, hair: [], worn: [], morphed: [], sole: 0});
    this.group = new THREE.Group();
    const {V, J, lids} = shapeOf(model, spec);
    this.vertices = V;
    this.joints = J;
    this.lids = lids;
    this.blink = 1; // how much of the blink made for this face shuts its eyes, once reshape() has changed them
  }

  /**
   * Fits the clothes [{id, pak}] to this body and keeps their layers apart; colours can come later.
   * breath: awaited between the longer steps. Returns false if `stale()` said so on the way.
   */
  async cut(wear, breath = null, stale = () => false) {
    const {model, vertices: V} = this, layer = w => w.pak.meta.layer ?? 0;
    const cloth = wear.map(({id, pak}) => ({id, pak, geometry: boundGeometry(pak, model, V)})).sort((a, b) => layer(a) - layer(b));
    cloth.forEach((w, i) => trim(w.geometry, w.pak, cloth.slice(i + 1).filter(o => layer(o) > layer(w)).map(o => o.pak.arrays.cover)));
    if (breath && (await breath(), stale())) return false;
    separate(cloth, V, model);
    if (breath && (await breath(), stale())) return false;
    this.cloth = cloth;
    return true;
  }

  /**
   * Makes the meshes. wear: [{id, colors, pak, materials}], the clothes of cut(); hair: [{id, color, pak, maps}].
   * Returns false if `stale()` said so on the way.
   */
  async dress({wear, hair, skin, eyes, strandy}, breath = null, stale = () => false) {
    if (!this.cloth && !await this.cut(wear, breath, stale)) return false;
    const {model, rig, cloth, vertices: V, joints: J} = this;
    rig.setJoints(J);
    this.group.add(rig.root);
    this.skeleton = rig.skeleton();
    this.addBody(skin, eyes, cloth.map(w => w.pak.arrays.cover));
    for (const {id, pak, geometry} of cloth) {
      const {colors, materials} = wear.find(w => w.id === id);
      geometry.computeBoundingBox();
      this.sole = Math.min(this.sole, geometry.boundingBox.min.y);
      const mesh = this.addSkinned(geometry, materials, this.skeleton, id);
      mesh.userData.wear = {id, colors, pak};
      this.worn.push({mesh, pak});
    }
    const hidden = cloth.map(w => w.pak.meta.hair).find(rule => rule && rule !== 'keep') ?? 'keep';
    for (const h of hair) {
      if ((hidden === 'hide' || strandy) && h.pak.meta.kind === 'hair') continue;
      const own = new Hair(this, h, V, hidden);
      if (h.pak.meta.followFace) {
        own.addLive(this.live());
        this.morphed.push(own.mesh);
      }
      this.group.add(own.mesh);
      this.hair.push(own);
    }
    this.hidden = hidden;
    if (breath && (await breath(), stale())) return false;
    this.contact = new Contact(rig, model, V, this.worn.map(({mesh, pak}) =>
      ({position: mesh.geometry.attributes.position.array, skinIndex: pak.arrays.skinIndex, skinWeight: pak.arrays.skinWeight})), this.sole);
    this.outline = this.measure();
    return true;
  }

  /** The live movements for this face, whose eyes may be more open than the average. */
  live() {
    const [blink, ...rest] = bodyData(this.model).live;
    return this.moves ??= [blink.map(d => d * this.lids), ...rest];
  }

  /** How far it all reaches, for the camera. */
  measure() {
    const {model: {a}, vertices: V} = this, parts = [...this.worn, ...this.hair].map(({mesh}) => mesh.geometry.attributes);
    return new Outline(this.rig, [{position: V, skinIndex: a.skinIndex, skinWeight: a.skinWeight},
      ...parts.map(p => ({position: p.position.array, skinIndex: p.skinIndex.array, skinWeight: p.skinWeight.array}))]);
  }

  addSkinned(geometry, material, skeleton, name) {
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.bind(skeleton, new THREE.Matrix4());
    this.group.add(mesh);
    return mesh;
  }

  addBody(skin, eyes, covers) {
    const {model, vertices: V} = this, {a, meta, triangles} = model, {vmap} = a, {si, sw, morphs: [, ...morphs]} = bodyData(model);
    morphs.unshift(spread(this.live()[0], vmap, new Float32Array(vmap.length * 3)));
    const geometry = new THREE.BufferGeometry(), set = (name, array, size, normalized) => geometry.setAttribute(name, new THREE.BufferAttribute(array, size, normalized));
    set('position', spread(V, vmap, new Float32Array(vmap.length * 3)), 3);
    set('normal', spread(normalsOf(V, triangles), vmap, new Float32Array(vmap.length * 3)), 3);
    set('uv', a.uv, 2, true);
    set('skinIndex', si, 4);
    set('skinWeight', sw, 4, true);
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = morphs.map(D => new THREE.BufferAttribute(D, 3));

    // Skin under clothes is left out, so nothing pokes through.
    const under = covered(covers), index = [];
    for (const g of meta.groups) {
      const start = index.length;
      for (let i = g.start; i < g.start + g.count; i += 3) {
        if (g.name === 'skin' && under(triangles[i]) && under(triangles[i + 1]) && under(triangles[i + 2])) continue;
        index.push(a.index[i], a.index[i + 1], a.index[i + 2]);
      }
      geometry.addGroup(start, index.length - start, geometry.groups.length);
    }
    geometry.setIndex(index);
    this.body = this.addSkinned(geometry, this.bodyMaterials(skin, eyes), this.skeleton, 'body');
    this.body.morphTargetDictionary = Object.fromEntries(LIVE.map((name, i) => [name, i]));
    this.morphed.push(this.body);
  }

  bodyMaterials(skin, eyes) {
    const parts = {skin: skin.material, eyes: eyes.material, mouth: skin.mouth, tongue: skin.tongue};
    return this.model.meta.groups.map(g => parts[g.name]);
  }

  /** Gives the parts on show new materials and touches nothing else. Returns the hair materials it replaced. */
  recolour(wear, hair, skin, eyes) {
    this.body.material = this.bodyMaterials(skin, eyes);
    for (const {mesh} of this.worn) mesh.material = wear.find(w => w.id === mesh.name).materials;
    return this.hair.flatMap(h => {
      const old = h.mesh.material;
      h.item = hair.find(i => i.id === h.item.id);
      h.mesh.material = h.paint();
      return old;
    });
  }

  /**
   * Another shape for the same clothes and hair, quick enough for a slider: cloth and hair keep
   * the room they were given in dress(), and nothing is measured anew.
   */
  reshape(spec) {
    const {model, rig, body, skeleton} = this, {vmap} = model.a;
    const bound = [...this.worn, ...this.hair.map(h => ({mesh: h.mesh, pak: h.item.pak}))];
    this.room ??= bound.map(({mesh, pak}) => {
      const P = fitTo(pak, model, this.vertices), now = mesh.geometry.attributes.position.array;
      for (let i = 0; i < P.length; i++) P[i] = now[i] - P[i];
      return P;
    });
    const {V, J, lids} = shapeOf(model, spec), {position, normal} = body.geometry.attributes;
    Object.assign(this, {spec, vertices: V, joints: J, blink: lids / this.lids});
    rig.setJoints(J);
    spread(V, vmap, position.array);
    spread(normalsOf(V, model.triangles), vmap, normal.array);
    position.needsUpdate = normal.needsUpdate = true;
    bound.forEach(({mesh, pak}, i) => {
      const {position} = mesh.geometry.attributes, room = this.room[i], P = fitTo(pak, model, V);
      for (let k = 0; k < P.length; k++) position.array[k] = P[k] + room[k];
      position.needsUpdate = true;
    });
    for (const h of this.hair) h.refit(V);
    for (const {boneInverses} of new Set([skeleton, ...this.hair.map(h => h.mesh.skeleton)])) rig.inverses.forEach((m, i) => boneInverses[i].copy(m));
    this.outline = this.measure();
  }

  /** Frees geometry, bones and what the hair was painted with. Other materials belong to human.js. */
  dispose() {
    for (const h of this.hair) {
      h.dispose();
      for (const m of [h.mesh.material].flat()) m.dispose();
    }
    for (const mesh of [this.body, ...this.worn.map(w => w.mesh), ...this.hair.map(h => h.mesh)]) {
      mesh?.removeFromParent();
      mesh?.geometry.dispose();
    }
    this.skeleton?.dispose();
  }
}

/** Drops the parts of a garment that lie wholly under garments worn over it. */
export function trim(geometry, pak, covers) {
  if (!covers.length) return;
  const {bindIndex, bindWeight} = pak.arrays, k = bindIndex.shape[1], index = geometry.index.array, keep = [], hides = covered(covers);
  const under = v => { // loose cloth hangs on many small weights: only their sum tells
    let shown = 0;
    for (let j = v * k; j < v * k + k; j++) if (!hides(bindIndex[j])) shown += bindWeight[j];
    return shown < HIDDEN;
  };
  const groups = geometry.groups.map(g => {
    const start = keep.length;
    for (let i = g.start; i < g.start + g.count; i += 3) {
      if (!(under(index[i]) && under(index[i + 1]) && under(index[i + 2]))) keep.push(index[i], index[i + 1], index[i + 2]);
    }
    return {start, count: keep.length - start, materialIndex: g.materialIndex};
  });
  geometry.setIndex(keep);
  geometry.clearGroups();
  groups.forEach(g => geometry.addGroup(g.start, g.count, g.materialIndex));
}

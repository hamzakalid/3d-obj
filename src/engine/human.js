// Turns a character spec (docs/DATA.md) into a posed, dressed three.js group.
import * as THREE from 'three/webgpu';
import {mulberry32, normalsOf} from './body.js';
import {boundGeometry} from './bound.js';
import {bodyControls, faceWeights} from './figure.js';
import {garmentMaterials, separate} from './cloth.js';
import {Contact} from './contact.js';
import {Hair, loadHair} from './hair.js';
import {Player} from './motion.js';
import {Rig} from './rig.js';
import {paintEyes, paintSkin} from './skin.js';
import {stageOf} from './stage.js';

// Movements that run on top of the chosen expression.
const LIVE = ['blink', 'talk_a', 'talk_o', 'talk_e'];

/** Frees the materials and textures that one part was painted with. */
function release(made) {
  for (const m of Object.values(made.maps ?? made)) {
    if (m?.isMaterial) for (const v of Object.values(m)) if (v?.isTexture && !v.userData.shared) v.dispose();
    m?.dispose?.();
  }
}

export class Human {
  constructor(library) {
    this.library = library;
    this.group = new THREE.Group();
    this.group.name = 'character';
    this.job = 0;
    this.time = 0;
    this.morphed = [];
    this.paints = new Map(); // what it was made from -> promise of materials, or of hair with its textures
    this.live = {blink: 0, talk_a: 0, talk_o: 0, talk_e: 0};
    this.nextBlink = 2;
    this.talking = false;
  }

  /** Builds everything for `spec`. Resolves false if a newer build overtook this one. */
  async build(spec) {
    const job = ++this.job, {library} = this;
    const model = this.model = await library.body();
    const stage = stageOf(this.group), strandy = spec.strands && stage?.webgpu;
    const wear = await Promise.all((spec.wear ?? []).map(async w => ({...w, pak: await library.pak(`wear/${w.id}.pak`)})));
    // Pictures take longest to make, so whatever did not change keeps its own.
    const paints = new Map(), paint = (make, ...facts) => {
      const key = JSON.stringify(facts), made = this.paints.get(key) ?? paints.get(key) ?? make();
      paints.set(key, made);
      return made;
    };
    // All loading happens before anything on screen is touched, so nobody is ever seen half dressed.
    const [hair, skin, eyes, strands] = await Promise.all([
      Promise.all((spec.hair ?? []).map(h => paint(() => loadHair(library, h), 'hair', h.id, h.color))),
      paint(() => paintSkin(library, spec), 'skin', spec.skin, spec.ancestry, spec.gender, spec.age, spec.hair, wear.some(w => w.pak.meta.hair === 'hide')),
      paint(() => paintEyes(library, spec), 'eyes', spec.eyes, spec.skin?.color),
      strandy ? import('./strands.js').then(async m => ({...m, scalp: await m.StrandHair.load(library)})) : null,
      ...wear.map(async w => { w.materials = await paint(() => garmentMaterials(library, w), 'wear', w.id, w.colors); })
    ]);
    if (job !== this.job) return false;
    const stale = [...this.paints].filter(([key]) => !paints.has(key)).map(([, made]) => made), ids = list => (list ?? []).map(i => i.id);
    this.paints = paints;

    // New colours alone leave the shape, the clothes and the swing of the hair as they are.
    const form = JSON.stringify({...spec, skin: null, eyes: null, animation: null, wear: ids(spec.wear), hair: ids(spec.hair)});
    if (form === this.form && !strandy && !this.strands) {
      this.recolour(wear, hair, skin, eyes);
      this.spec = spec;
      stale.forEach(made => made.then(release));
      return true;
    }
    this.form = form;

    const face = faceWeights(model, spec);
    const {V, J} = model.shape({controls: bodyControls(model, spec), face, expression: spec.expression});
    this.clear();
    stale.forEach(made => made.then(release));
    this.rig ??= new Rig(model);
    this.player ??= new Player(this.rig);
    const {rig} = this;
    rig.setJoints(J);
    this.group.add(rig.root);
    this.spec = spec;
    this.vertices = V;
    this.joints = J;

    const live = LIVE.map(name => model.addExpression(new Float32Array(V.length), {[name]: 1}));
    wear.sort((a, b) => (a.pak.meta.layer ?? 0) - (b.pak.meta.layer ?? 0));
    const skeleton = this.skeleton = rig.skeleton();
    this.addBody(V, live, skin, eyes, skeleton, wear.map(w => w.pak.arrays.cover));

    for (const [i, w] of wear.entries()) {
      w.geometry = boundGeometry(w.pak, model, V);
      const above = wear.slice(i + 1).filter(o => (o.pak.meta.layer ?? 0) > (w.pak.meta.layer ?? 0));
      this.trim(w.geometry, w.pak, above.map(o => o.pak.arrays.cover));
    }
    separate(wear, V, model);
    let sole = 0;
    const worn = [];
    for (const {geometry, materials, ...w} of wear) {
      geometry.computeBoundingBox();
      sole = Math.min(sole, geometry.boundingBox.min.y);
      const mesh = this.addSkinned(geometry, materials, skeleton, w.id);
      mesh.userData.wear = w;
      worn.push({position: geometry.attributes.position.array, skinIndex: w.pak.arrays.skinIndex, skinWeight: w.pak.arrays.skinWeight});
    }
    this.hair = [];
    const hidden = wear.map(w => w.pak.meta.hair).find(rule => rule && rule !== 'keep') ?? 'keep';
    for (const h of hair) {
      if ((hidden === 'hide' || strandy) && h.pak.meta.kind === 'hair') continue;
      const strands = new Hair(this, h, V, hidden);
      if (h.pak.meta.followFace) {
        strands.addLive(live);
        this.morphed.push(strands.mesh);
      }
      this.group.add(strands.mesh);
      this.hair.push(strands);
    }
    this.player.contact = new Contact(rig, model, V, worn, sole);
    this.group.position.y = -sole; // stand on the soles, not in them
    this.update(0);
    if (strandy && hidden !== 'hide') {
      this.strands = strands.StrandHair.wear(this.strands, this, strands.scalp, stage);
    } else {
      this.strands?.dispose();
      this.strands = null;
    }
    return true;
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

  addBody(V, live, skin, eyes, skeleton, covers) {
    const {a, meta, triangles} = this.model, {vmap} = a, n = vmap.length;
    const N = normalsOf(V, triangles), spread = src => {
      const out = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = src[vmap[i] * 3 + k];
      return new THREE.BufferAttribute(out, 3);
    };
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', spread(V));
    geometry.setAttribute('normal', spread(N));
    geometry.setAttribute('uv', new THREE.BufferAttribute(a.uv, 2, true));
    const si = new Uint8Array(n * 4), sw = new Uint16Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
      si[i * 4 + k] = a.skinIndex[vmap[i] * 4 + k];
      sw[i * 4 + k] = a.skinWeight[vmap[i] * 4 + k];
    }
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = live.map(spread);

    // Skin under clothes is left out, so nothing pokes through.
    const covered = i => covers.some(c => c && (c[i >> 3] >> (i & 7)) & 1);
    const index = [];
    for (const g of meta.groups) {
      const start = index.length;
      for (let i = g.start; i < g.start + g.count; i += 3) {
        if (g.name === 'skin' && covered(triangles[i]) && covered(triangles[i + 1]) && covered(triangles[i + 2])) continue;
        index.push(a.index[i], a.index[i + 1], a.index[i + 2]);
      }
      geometry.addGroup(start, index.length - start, geometry.groups.length);
    }
    geometry.setIndex(index);
    this.body = this.addSkinned(geometry, this.bodyMaterials(skin, eyes), skeleton, 'body');
    this.body.morphTargetDictionary = Object.fromEntries(LIVE.map((name, i) => [name, i]));
    this.morphed.push(this.body);
  }

  bodyMaterials(skin, eyes) {
    const parts = {skin: skin.material, eyes: eyes.material, mouth: skin.mouth, tongue: skin.tongue};
    return this.model.meta.groups.map(g => parts[g.name]);
  }

  /** Gives the parts on show new materials and touches nothing else. */
  recolour(wear, hair, skin, eyes) {
    this.body.material = this.bodyMaterials(skin, eyes);
    for (const mesh of this.group.children) {
      const now = mesh.userData.wear && wear.find(w => w.id === mesh.name);
      if (now) mesh.material = now.materials;
    }
    for (const h of this.hair) {
      for (const m of [h.mesh.material].flat()) m.dispose();
      h.item = hair.find(i => i.id === h.item.id);
      h.mesh.material = h.paint();
    }
  }

  /** Drops the parts of a garment that lie wholly under garments worn over it. */
  trim(geometry, pak, covers) {
    if (!covers.length) return;
    const {bindIndex, bindWeight} = pak.arrays, k = bindIndex.shape[1], index = geometry.index.array, keep = [];
    const hides = i => covers.some(c => c && (c[i >> 3] >> (i & 7)) & 1);
    const under = v => { // loose cloth hangs on many small weights: only their sum tells
      let shown = 0;
      for (let j = v * k; j < v * k + k; j++) if (!hides(bindIndex[j])) shown += bindWeight[j];
      return shown < 6000;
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

  async play(id, fade) {
    const clip = await this.library.clip(id);
    this.player.play(clip, fade);
    return clip;
  }

  update(dt) {
    if (!this.rig) return;
    this.time += dt;
    this.player.update(dt);
    this.animateFace(dt);
    this.group.updateMatrixWorld(true);
    for (const h of this.hair) h.update(dt);
    this.strands?.update(dt);
  }

  animateFace(dt) {
    const {live} = this, rng = this.rng ??= mulberry32(7);
    const closed = (this.spec.expression?.blink ?? 0) > .5;
    this.nextBlink -= dt;
    if (this.nextBlink < -.18) this.nextBlink = 2 + rng() * 4;
    live.blink = this.nextBlink < 0 && !closed ? Math.sin(Math.min(1, -this.nextBlink / .18) * Math.PI) : 0;
    const t = this.time, on = this.talking ? 1 : 0, ease = Math.min(1, dt * 14);
    const aim = {
      talk_a: on * Math.max(0, Math.sin(t * 11) * .6 + Math.sin(t * 6.3) * .5),
      talk_o: on * Math.max(0, Math.sin(t * 7.1 + 2) * .7), talk_e: on * Math.max(0, Math.sin(t * 8.7 + 4) * .6)
    };
    for (const k in aim) live[k] += (aim[k] - live[k]) * ease;
    for (const mesh of this.morphed) LIVE.forEach((name, i) => { mesh.morphTargetInfluences[i] = live[name]; });
  }

  clear() {
    for (const h of this.hair ?? []) {
      h.dispose();
      for (const m of [h.mesh.material].flat()) m.dispose();
    }
    for (const child of [...this.group.children]) {
      if (!child.isMesh) continue;
      this.group.remove(child);
      child.geometry.dispose();
      if (child.userData.strands) child.material.dispose();
    }
    this.skeleton?.dispose();
    this.morphed = [];
    this.hair = [];
  }

  dispose() {
    this.job++;
    this.clear();
    for (const made of this.paints.values()) made.then(release);
    this.paints.clear();
    this.strands?.dispose();
    this.strands = null;
    this.group.removeFromParent();
  }
}

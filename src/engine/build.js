// The meshes of one person: body, clothes and hair over one skeleton. A new person is put
// together out of sight, while the one before is still on the stage.
import * as THREE from 'three/webgpu';
import {growBeard} from './beard.js';
import {normalsOf} from './body.js';
import {boundGeometry, fitTo, rimOf} from './bound.js';
import {onChest, separating, toneOf} from './cloth.js';
import {Contact} from './contact.js';
import {lidsOf, poseOf, pull, sculpt} from './face.js';
import {blinkFor, bodyControls, closeLips, faceWeights, seatMouth, strongFeatures} from './figure.js';
import {Hair, strandColours} from './hair.js';
import {Outline} from './outline.js';
import {hangs, heldBy, limbsOf, Skirt} from './skirt.js';
import {Sway} from './sway.js';

// Movements that run on top of the chosen expression.
export const LIVE = ['blink', 'talk_a', 'talk_o', 'talk_e'];
// Heights on the average body: what a skirt never uncovers, down to where it hides other clothes, what no shirt reaches, and how low trousers may sit.
const WAIST = 1.04, FORK = .8, TAIL = .6, LOW = .85, RISES = .3; // metres that a skirt may slide up a raised leg
const SLIMMER = .012, PRESSED = .028, LINED = .06, HEM = .04, BAND = .04, NARROWER = .012, EDGE = .026, SUNK = .01, OPEN = .004; // metres
const FOREARM = /_(elbow|hand)/, WIDE = .045; // metres between the arm and a sleeve that has no room in another one
const SECTORS = 12; // of a turn, in which a waist is measured
const HALF = 32768; // of 65535: the head has the upper left quarter of the skin's sheet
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

export function shapeOf(model, spec) {
  // The face asks for Google's sampler, which takes a while; dragging a slider asks for the same face again and again.
  const key = JSON.stringify([spec.seed, spec.gender, spec.ancestry, spec.features, spec.uneven]);
  if (model.lastFace?.key !== key) model.lastFace = {key, face: faceWeights(model, spec)};
  const {shapes, expression} = strongFeatures(spec), {blink, wink_left, wink_right, ...mood} = spec.expression ?? {};
  const {V, J} = model.shape({controls: bodyControls(model, spec), face: model.lastFace.face, strong: shapes, expression});
  sculpt(model, spec, V, J);
  seatMouth(model, closeLips(model, V));
  model.addExpression(V, mood);
  const tongue = pull(model, spec, V);
  if (!mood.tongue && !tongue) seatMouth(model, V); // a mouth drawn aside presses its cheek on the teeth
  const lids = blinkFor(model, V);
  model.addExpression(V, Object.fromEntries(Object.entries(lidsOf(spec)).map(([name, w]) => [name, w * lids])));
  return {V, J, lids};
}

const heights = ({arrays: {position: P}}) => P.filter((_, i) => i % 3 === 1);
const hemOf = pak => heights(pak).reduce((a, b) => Math.min(a, b), 9);
const overHem = pak => { const y = Math.max(FORK, hemOf(pak) + RISES); return () => y; }; // looked up once: it is asked for at every point of what lies below

/** (x, z) => just below the upper edge of a skirt, which may be higher behind than in front. */
function waistOf({arrays: {position: P}}) {
  const tops = new Float32Array(SECTORS), way = (x, z) => (Math.atan2(x, z) / Math.PI / 2 + 1) * SECTORS % SECTORS;
  for (let i = 0; i < P.length; i += 3) {
    const k = Math.round(way(P[i], P[i + 2])) % SECTORS;
    tops[k] = Math.max(tops[k], P[i + 1]);
  }
  return (x, z) => {
    const at = way(x, z), k = Math.floor(at);
    return tops[k] + (tops[(k + 1) % SECTORS] - tops[k]) * (at - k) - .008;
  };
}

/** Where the points of a garment would be if no skirt pressed on it. */
const fullOf = ({attributes: {position: {array: P}}, userData: {pressed}}) => (pressed ? P.map((x, i) => x + pressed[i]) : P);

/** (x, z) => down to where a shirt goes that is tucked into a skirt; null for all else. */
function tuckOf(pak, paks) {
  const tops = paks.filter(p => hangs(p) && p.meta.layer > pak.meta.layer).map(waistOf);
  return tops.length && !hangs(pak) && heights(pak).every(y => y > TAIL) ? (x, z) => Math.min(WAIST, ...tops.map(f => f(x, z))) - .008 : null;
}

/** What a garment hides above the height from(x, z). Lower down a skirt hides nothing for good: it slides up when somebody sits down, or runs. */
function coverOf(pak, model, from) {
  const {cover} = pak.arrays, P = model.a.position;
  return cover && from ? cover.map((bits, i) => {
    for (let k = 0, v = i * 24; k < 8; k++, v += 3) if (P[v + 1] < from(P[v], P[v + 2])) bits &= ~(1 << k);
    return bits;
  }) : cover;
}

/** The shirt that a jacket brings along: how low it hangs, and all its vertices. */
function shirtOf(pak) {
  return pak.shirt ??= (() => {
    const {position: P, index, own} = pak.arrays, all = new Set();
    let hem = 9;
    for (let i = 0; i < index.length; i++) if (own[Math.floor(i / 3) >> 3] >> (Math.floor(i / 3) & 7) & 1) {
      all.add(index[i]);
      hem = Math.min(hem, P[index[i] * 3 + 1]);
    }
    return {hem, all};
  })();
}

/** A robe with the wide sleeves cut off at the elbow, to be worn below a jacket. Any other garment as it is. */
function narrow(pak, model, rig) {
  return pak.narrow ??= (() => {
    const {meta, arrays} = pak, {position: P, bindIndex, bindWeight, index, cover} = arrays, {a} = model, low = heldBy(rig, arrays, FOREARM, .5), k = bindIndex.shape[1], gaps = [];
    low.forEach((yes, v) => {
      if (!yes) return;
      const to = [0, 0, 0];
      let sum = 0;
      for (let j = v * k; j < v * k + k; j++) {
        sum += bindWeight[j];
        for (let c = 0; c < 3; c++) to[c] += a.position[bindIndex[j] * 3 + c] * bindWeight[j];
      }
      gaps.push(Math.hypot(...to.map((x, c) => P[v * 3 + c] - x / sum)));
    });
    if (!gaps.length || gaps.sort((x, y) => x - y)[gaps.length >> 1] < WIDE) return pak;
    const keep = [], bare = heldBy(rig, a, FOREARM, .5);
    const groups = meta.groups.map(g => {
      const start = keep.length;
      for (let i = g.start; i < g.start + g.count; i += 3) if (!(low[index[i]] && low[index[i + 1]] && low[index[i + 2]])) keep.push(index[i], index[i + 1], index[i + 2]);
      return {...g, start, count: keep.length - start};
    });
    return {meta: {...meta, groups}, arrays: {...arrays, index: index.constructor.from(keep), cover: cover.map((bits, i) => {
      for (let b = 0; b < 8; b++) if (bare[i * 8 + b]) bits &= ~(1 << b);
      return bits;
    })}};
  })();
}

const covered = covers => v => covers.some(c => c && (c[v >> 3] >> (v & 7)) & 1);

export class Build {
  /** `rig` and `player` may already be moving somebody else; nothing of theirs changes before dress(). */
  constructor(model, spec, rig, player) {
    Object.assign(this, {model, spec, rig, player, hair: [], worn: [], skirts: [], sways: [], morphed: [], sole: 0, linings: ['skirt', 'shirt'].map(of => new THREE.MeshPhysicalMaterial({name: `lining of a ${of}`}))});
    this.group = new THREE.Group();
    const {V, J, lids} = shapeOf(model, spec);
    this.vertices = V;
    this.joints = J;
    this.lids = lids;
    this.look = poseOf(spec); // how head and eyes are held on top of any movement
    this.blink = 1; // how much of the blink made for this face shuts its eyes, once reshape() has changed them
  }

  /**
   * Fits the clothes [{id, pak}] to this body and keeps their layers apart; colours can come later.
   * breath: awaited between the longer steps. Returns false if `stale()` said so on the way.
   */
  async cut(wear, breath = null, stale = () => false) {
    const {model, vertices: V} = this, layer = w => w.pak.meta.layer ?? 0;
    const jacket = Math.max(-1, ...wear.filter(({pak}) => onChest(pak) && !hangs(pak) && heldBy(this.rig, pak.arrays, FOREARM, .5).includes(1)).map(layer));
    const cloth = wear.map(({id, pak}) => ({id, pak: hangs(pak) && pak.meta.layer < jacket ? narrow(pak, model, this.rig) : pak}))
      .map(w => ({...w, geometry: boundGeometry(w.pak, model, V)})).sort((a, b) => layer(a) - layer(b));
    const paks = cloth.map(w => w.pak);
    const tucks = cloth.map(w => tuckOf(w.pak, paks));
    cloth.forEach((w, i) => trim(w.geometry, w.pak, cloth.slice(i + 1).filter(o => layer(o) > layer(w)).map(o => coverOf(o.pak, model, hangs(o.pak) ? overHem(o.pak) : null)), tucks[i]));
    if (breath && (await breath(), stale())) return false;
    const steps = separating(cloth, V, model);
    while (!steps.next().done) if (breath && (await breath(), stale())) return false;
    if (breath && (await breath(), stale())) return false;
    cloth.forEach((w, i) => tucks[i] && drawIn(w.geometry, w.pak, tucks[i]));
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
    this.addBody(skin, eyes, cloth.map(w => w.pak));
    this.line(wear);
    for (const {id, pak, geometry} of cloth) {
      const {colors, materials} = wear.find(w => w.id === id);
      this.press(cloth, {pak, geometry});
      geometry.computeBoundingBox();
      this.sole = Math.min(this.sole, geometry.boundingBox.min.y);
      if (hangs(pak)) this.skirts.push(new Skirt(rig, {id, pak, geometry}, this.limbs(pak)));
      // A coat falls the way the skirt below it does, or the skirt would come through.
      const skirt = this.skirts.findLast(s => s.pak === pak || s.pak.meta.layer < pak.meta.layer && !pak.meta.rigid && geometry.boundingBox.min.y < s.top);
      if (skirt && skirt.pak !== pak) skirt.tie(geometry);
      const mesh = this.addSkinned(geometry, materials, skirt ? skirt.skeleton : this.skeleton, id);
      mesh.userData.wear = {id, colors, pak};
      this.worn.push({mesh, pak});
      if (pak.arrays.loose) this.sways.push(new Sway(mesh, pak, rig, hangs(pak) ? this.limbs(pak) : [])); // made in the studio: its loose cloth moves
    }
    if (breath && (await breath(), stale())) return false;
    const hidden = cloth.map(w => w.pak.meta.hair).find(rule => rule && rule !== 'keep') ?? 'keep';
    for (const h of hair) {
      if (h.grow) h.pak = growBeard(model, V, h.grow, h.own, strandColours(h.color ?? '#241c17'), {seed: this.spec.seed});
      if ((hidden === 'hide' || strandy) && h.pak.meta.kind === 'hair') continue;
      const own = new Hair(this, h, V, hidden);
      if (h.pak.meta.followFace) {
        own.addLive(this.live());
        this.morphed.push(own.mesh);
      }
      this.group.add(own.mesh);
      this.hair.push(own);
      if (breath && (await breath(), stale())) return false;
    }
    this.hidden = hidden;
    if (breath && (await breath(), stale())) return false;
    this.contact = new Contact(rig, model, V, this.worn.map(({mesh, pak}) =>
      ({position: mesh.geometry.attributes.position.array, skinIndex: pak.arrays.skinIndex, skinWeight: pak.arrays.skinWeight})), this.sole);
    if (breath && (await breath(), stale())) return false;
    this.outline = this.measure();
    return true;
  }

  /** The live movements for this face, whose eyes may be more open than the average. */
  live() {
    const [blink, ...rest] = bodyData(this.model).live;
    return this.moves ??= [blink.map(d => d * this.lids), ...rest];
  }

  /** What a skirt lies on: the legs, as thick as whatever is worn on them below it. */
  limbs({meta: {layer: most}}) {
    if (!this.shapes) {
      const {a, meta, triangles} = this.model, {start, count} = meta.groups.find(g => g.name === 'skin'), use = new Uint8Array(a.position.length / 3);
      for (const v of triangles.subarray(start, start + count)) use[v] = 1;
      this.shapes = [{layer: -1, skinIndex: a.skinIndex, skinWeight: a.skinWeight, use}, ...this.cloth.filter(w => !hangs(w.pak)).map(({geometry, pak: {arrays, meta: {layer}}}) =>
        ({layer, geometry, skinIndex: arrays.skinIndex, skinWeight: arrays.skinWeight}))];
    }
    for (const s of this.shapes) s.position = s.geometry ? fullOf(s.geometry) : this.vertices;
    return limbsOf(this.rig, this.shapes.filter(s => s.layer < most));
  }

  /**
   * Which skin is lining, a byte for each vertex. 1, of a skirt: what others than skirts leave bare from the hips to just above the hem.
   * 2, of a shirt that a jacket brings along: what it leaves bare above low trousers, as if it were tucked in.
   */
  lined(paks) {
    const {a: {position: P, skinIndex}, meta, triangles} = this.model, out = new Uint8Array(P.length / 3), skirts = paks.filter(hangs), shirt = paks.find(p => p.arrays.own);
    if (shirt) {
      const {hem} = shirtOf(shirt), belly = new Set(meta.bones.flatMap((name, i) => (/hips|spine|_leg/.test(name) ? [i] : [])));
      for (let v = 0; v < out.length; v++) if (P[v * 3 + 1] > LOW && P[v * 3 + 1] < hem + HEM && belly.has(skinIndex[v * 4])) out[v] = 2;
    }
    if (!skirts.length) return out;
    const hem = Math.min(...skirts.map(({arrays: {position}}) => position.reduce((least, y, i) => (i % 3 === 1 && y < least ? y : least), 9)));
    const under = covered(skirts.map(p => p.arrays.cover)), waists = skirts.map(waistOf), on = new Set(meta.bones.flatMap((name, i) => (/hips|spine|_leg|_knee/.test(name) ? [i] : [])));
    for (let v = 0; v < out.length; v++) {
      const y = P[v * 3 + 1];
      if (y > hem + LINED && y < WAIST && on.has(skinIndex[v * 4]) && (under(v) || waists.every(f => y < f(P[v * 3], P[v * 3 + 2])))) out[v] = 1;
    }
    // An even edge: points near it do as most of their neighbours do.
    const most = new Int8Array(out.length);
    for (let i = 0; i < triangles.length; i += 3) for (let k = 0; k < 3; k++) most[triangles[i + k]] += out[triangles[i + (k + 1) % 3]] ? 1 : -1;
    for (let v = 0; v < out.length; v++) if (most[v] && Math.abs(P[v * 3 + 1] - hem - LINED) < .03) out[v] = most[v] > 0 ? 1 : 0;
    return out;
  }

  /** A lining is as plain cloth of the same colour, so where a knee presses against a skirt it looks like the skirt. */
  line(wear) {
    const skirt = this.cloth.find(w => hangs(w.pak)), jacket = this.cloth.find(w => w.pak.arrays.own);
    const like = (lining, {id, geometry}, keep, ...most) => {
      const {materials} = wear.find(w => w.id === id), {roughness, sheen, sheenColor, sheenRoughness} = materials[0];
      lining.setValues({roughness, sheen, sheenRoughness});
      lining.sheenColor.copy(sheenColor);
      toneOf(geometry, materials, keep, lining.color, ...most);
    };
    if (skirt) like(this.linings[0], skirt, v => skirt.geometry.attributes.position.getY(v) < this.joints[1] - .1);
    if (jacket) like(this.linings[1], jacket, v => shirtOf(jacket.pak).all.has(v), .5, .9); // not the shade in its folds, nor a tie
  }

  /**
   * A person's vertices, a little thinner where cloth lies on them: the legs under a skirt, so that it can lie on them, and the skin just
   * inside the edge of other clothes, or a bent arm would press it through them. Returns (V, normals) => vertices.
   */
  slim(paks) {
    const {a: {position: P}} = this.model, skirts = paks.filter(p => hangs(p) && p.arrays.cover), under = covered(skirts.map(p => p.arrays.cover));
    const less = this.edges(paks.filter(p => !p.meta.rigid));
    let hem = 9;
    if (skirts.length) for (let v = 0; v < P.length / 3; v++) if (under(v)) hem = Math.min(hem, P[v * 3 + 1]);
    if (skirts.length) for (let v = 0; v < P.length / 3; v++) if (under(v) && P[v * 3 + 1] < WAIST) less.set(v, Math.min(1, (P[v * 3 + 1] - hem) / .1) * SLIMMER);
    return (V, N) => {
      const out = V.slice();
      for (const [v, by] of less) for (let k = v * 3; k < v * 3 + 3; k++) out[k] -= N[k] * by;
      return out;
    };
  }

  /**
   * Skin on show right beside what these clothes hide, where cloth still covers it: {vertex => metres it may sink}.
   * Not where the cloth ends, or one could look in between a collar and the neck.
   */
  edges(paks) {
    const {a: {position: P}, triangles, meta} = this.model, {start, count} = meta.groups.find(g => g.name === 'skin'), hidden = covered(paks.map(p => coverOf(p, this.model, hangs(p) ? () => WAIST : null)));
    const apart = (v, Q, w) => Math.hypot(P[v * 3] - Q[w * 3], P[v * 3 + 1] - Q[w * 3 + 1], P[v * 3 + 2] - Q[w * 3 + 2]), far = new Map(), out = new Map();
    for (let round = 0; round < 3; round++) for (let i = start; i < start + count; i++) {
      const v = triangles[i], w = triangles[i % 3 < 2 ? i + 1 : i - 2];
      for (const [from, to] of [[v, w], [w, v]]) {
        if (hidden(to) || !(hidden(from) || far.has(from))) continue;
        if (hidden(from)) far.set(from, 0);
        const d = far.get(from) + apart(from, P, to);
        if (d < EDGE && !(far.get(to) <= d)) far.set(to, d);
      }
    }
    for (const [v, d] of far) {
      let end = EDGE;
      for (const pak of paks) for (const w of rimOf(pak)) end = Math.min(end, apart(v, pak.arrays.position, w));
      if (end > OPEN) out.set(v, (1 - d / EDGE) * (end - OPEN) / (EDGE - OPEN) * SUNK);
    }
    return out;
  }

  /** Trousers below a skirt are a little thinner too: it lies on them as thick as they were. */
  press(cloth, {pak, geometry}) {
    const skirt = cloth.find(w => hangs(w.pak) && w.pak.meta.layer > pak.meta.layer);
    if (!skirt || hangs(pak) || pak.meta.rigid || heights(pak).every(y => y > TAIL)) return;
    const hem = hemOf(skirt.pak), {position: {array: P}, normal: {array: N}} = geometry.attributes, pressed = geometry.userData.pressed = new Float32Array(P.length);
    heights(pak).forEach((y, v) => {
      const by = Math.max(0, Math.min(1, (y - hem) / .1, (WAIST - y) / .1)) * PRESSED;
      for (let k = v * 3; k < v * 3 + 3; k++) P[k] -= pressed[k] = N[k] * by;
    });
  }

  /** How far it all reaches, for the camera. */
  measure() {
    const {model: {a}, vertices: V} = this, parts = [...this.worn, ...this.hair].map(({mesh, pak}) => ({...mesh.geometry.attributes, ...pak && {skinIndex: {array: pak.arrays.skinIndex}, skinWeight: {array: pak.arrays.skinWeight}}}));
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

  addBody(skin, eyes, paks) {
    const {model, vertices: V} = this, {a, meta, triangles} = model, {vmap} = a, {si, sw, morphs: [, ...morphs]} = bodyData(model);
    morphs.unshift(spread(this.live()[0], vmap, new Float32Array(vmap.length * 3)));
    const geometry = new THREE.BufferGeometry(), set = (name, array, size, normalized) => geometry.setAttribute(name, new THREE.BufferAttribute(array, size, normalized));
    this.slimmer = this.slim(paks);
    const N = normalsOf(V, triangles);
    set('position', spread(this.slimmer(V, N), vmap, new Float32Array(vmap.length * 3)), 3);
    set('normal', spread(N, vmap, new Float32Array(vmap.length * 3)), 3);
    set('uv', a.uv, 2, true);
    set('skinIndex', si, 4);
    set('skinWeight', sw, 4, true);
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = morphs.map(D => new THREE.BufferAttribute(D, 3));

    // Skin under clothes is left out, so nothing pokes through.
    const under = covered(paks.map(p => coverOf(p, model, hangs(p) ? () => WAIST : tuckOf(p, paks)))), lined = this.lined(paks), index = [], linings = [[], []];
    const head = [], isHead = i => a.uv[i * 2] <= HALF && a.uv[i * 2 + 1] <= HALF;
    for (const g of meta.groups) {
      const start = index.length, apart = skin.head && g.name === 'skin';
      for (let i = g.start; i < g.start + g.count; i += 3) {
        const three = [triangles[i], triangles[i + 1], triangles[i + 2]], bare = g.name !== 'skin' || !three.every(v => under(v) || lined[v]);
        if (bare) (apart && isHead(a.index[i]) && isHead(a.index[i + 1]) && isHead(a.index[i + 2]) ? head : index).push(a.index[i], a.index[i + 1], a.index[i + 2]);
        else if (!three.every(under)) linings[lined[three.find(v => !under(v))] - 1].push(a.index[i], a.index[i + 1], a.index[i + 2]);
      }
      geometry.addGroup(start, index.length - start, geometry.groups.length);
    }
    [...linings, head].forEach((part, i) => {
      if (part.length) geometry.addGroup(index.length, part.length, meta.groups.length + i);
      for (const v of part) index.push(v);
    });
    geometry.setIndex(index);
    this.body = this.addSkinned(geometry, this.bodyMaterials(skin, eyes), this.skeleton, 'body');
    this.body.morphTargetDictionary = Object.fromEntries(LIVE.map((name, i) => [name, i]));
    this.morphed.push(this.body);
  }

  bodyMaterials(skin, eyes) {
    const parts = {skin: skin.material, eyes: eyes.material, mouth: skin.mouth, tongue: skin.tongue};
    return [...this.model.meta.groups.map(g => parts[g.name]), ...this.linings, skin.head ?? skin.material];
  }

  /** Gives the parts on show new materials and touches nothing else. Returns the hair materials it replaced. */
  recolour(wear, hair, skin, eyes) {
    this.body.material = this.bodyMaterials(skin, eyes);
    this.line(wear);
    for (const {mesh} of this.worn) mesh.material = wear.find(w => w.id === mesh.name).materials;
    return this.hair.flatMap(h => {
      const old = h.mesh.material;
      if (h.item.grow) return []; // its colours are in the mesh, which a new one replaces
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
    this.mimic?.rest(); // nothing of a tracked face is left on the skin while it is laid anew
    for (const s of this.sways) s.still(); // nor any swing in the cloth
    const bound = [...this.worn, ...this.hair.map(h => ({mesh: h.mesh, pak: h.item.pak}))];
    this.room ??= bound.map(({mesh, pak}) => {
      const P = fitTo(pak, model, this.vertices), now = mesh.geometry.attributes.position.array;
      for (let i = 0; i < P.length; i++) P[i] = now[i] - P[i];
      return P;
    });
    const {V, J, lids} = shapeOf(model, spec), {position, normal} = body.geometry.attributes;
    this.mimic?.forget();
    Object.assign(this, {spec, vertices: V, joints: J, look: poseOf(spec), blink: lids / this.lids});
    rig.setJoints(J);
    const N = normalsOf(V, model.triangles);
    spread(this.slimmer(V, N), vmap, position.array);
    spread(N, vmap, normal.array);
    position.needsUpdate = normal.needsUpdate = true;
    bound.forEach(({mesh, pak}, i) => {
      const {position} = mesh.geometry.attributes, room = this.room[i], P = fitTo(pak, model, V);
      for (let k = 0; k < P.length; k++) position.array[k] = P[k] + room[k];
      position.needsUpdate = true;
    });
    for (const h of this.hair) h.refit(V);
    for (const {boneInverses} of new Set([skeleton, ...[...this.worn, ...this.hair].map(h => h.mesh.skeleton)])) rig.inverses.forEach((m, i) => boneInverses[i].copy(m));
    for (const s of this.skirts) s.refit(this.limbs(s.pak));
    for (const s of this.sways) s.refit(hangs(s.pak) ? this.limbs(s.pak) : []);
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
    for (const s of this.skirts) s.dispose();
    for (const lining of this.linings) lining.dispose();
    this.skeleton?.dispose();
  }
}

/** Drops the parts of a garment that lie wholly under garments worn over it, and ends it at the height tuck(x, z) on the average body. */
export function trim(geometry, pak, covers, tuck = null) {
  if (!covers.length) return;
  const {bindIndex, bindWeight, position: P} = pak.arrays, k = bindIndex.shape[1], index = geometry.index.array, keep = [], hides = covered(covers);
  const over = v => (tuck ? P[v * 3 + 1] - tuck(P[v * 3], P[v * 3 + 2]) : 1);
  const under = v => { // loose cloth hangs on many small weights: only their sum tells
    if (over(v) < 0) return true;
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
  if (tuck) level(geometry, keep, over);
}

/** Draws the points below an edge (where over(point) is less than 0) up to it, along the triangles that cross it. They then move with the points above. */
function level(geometry, index, over) {
  const {position: {array: P}, skinIndex, skinWeight} = geometry.attributes, ends = new Map();
  for (let i = 0; i < index.length; i += 3) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
    const v = index[i + a], u = index[i + b], low = over(v), high = over(u);
    if (low >= 0 || high < 0) continue;
    const end = ends.get(v) ?? ends.set(v, [0, 0, 0, 0, u]).get(v), t = low / (low - high);
    for (let k = 0; k < 3; k++) end[k] += P[v * 3 + k] + (P[u * 3 + k] - P[v * 3 + k]) * t;
    end[3]++;
  }
  const bones = skinIndex.clone(), weights = skinWeight.clone();
  for (const [v, end] of ends) {
    for (let k = 0; k < 3; k++) P[v * 3 + k] = end[k] / end[3];
    bones.copyAt(v, skinIndex, end[4]);
    weights.copyAt(v, skinWeight, end[4]);
  }
  geometry.setAttribute('skinIndex', bones);
  geometry.setAttribute('skinWeight', weights);
}

/** Pulls a tucked-in shirt closer around the waist, so that it stays inside the waistband when somebody bends. */
function drawIn(geometry, pak, tuck) {
  const {position: {array: P}, normal: {array: N}} = geometry.attributes, {position: Q} = pak.arrays;
  for (let o = 0; o < P.length; o += 3) {
    const by = (1 - Math.max(0, Q[o + 1] - tuck(Q[o], Q[o + 2])) / BAND) * NARROWER;
    for (let k = o; k < o + 3 && by > 0; k++) P[k] -= N[k] * by;
  }
}

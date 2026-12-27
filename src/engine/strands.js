// Strand hair: locs, braids, twists, afros and loose hair, grown on the person's own
// scalp and simulated on the graphics card by tuft-three. Works on WebGPU only.
import * as THREE from 'three/webgpu';
import {hash, instanceIndex, varying} from 'three/tsl';
import {addStrands} from 'tuft-three';
import {normalsOf} from './body.js';
import {Scalp, SKULL, blend, chance} from './scalp.js';
import {bakeField} from './strand-field.js';
import {GROW} from './strand-looks.js';
import {strandStyle} from './strand-styles.js';

export * from './strand-styles.js';

const LONGEST_STEP = 1 / 24;
const A = new THREE.Vector3();

/** Runs `job` and returns the GPU buffers it made that tuft-three leaves for others to free. */
function recordBuffers(backend, job) {
  const made = [], ways = ['createStorageAttribute', 'createIndirectStorageAttribute'];
  for (const name of ways) {
    backend[name] = function (attribute) {
      made.push(attribute);
      return Object.getPrototypeOf(this)[name].call(this, attribute);
    };
  }
  try { job(); } finally { for (const name of ways) delete backend[name]; }
  return made;
}

/**
 * A hair thinner than a pixel covers part of it. tuft-three gives all hairs of one width the
 * same part, so many thin ends still look like a veil. Here each hair has its own limit
 * instead: a little under it the hair is not drawn, a little over it covers the pixel.
 */
function addUp(material) {
  if (!material?.opacityNode) return;
  const share = material.opacityNode.mul(1.25).sub(varying(hash(instanceIndex))).mul(4).add(.5).clamp(0, 1);
  material.opacityNode = share;
  material.maskNode = share.greaterThan(.002);
}

/**
 * The page behind the canvas shines through where alpha is missing, and fine hairs have little
 * of their own. So they are drawn after the body and clothes, and add to the alpha already there.
 */
function overPage(group) {
  group.traverse(o => {
    if (o.isGroup) o.renderOrder = 1;
    if (o.material?.alphaToCoverage) Object.assign(o.material, {blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor});
  });
}

/**
 * What a hat does to the roots under it. `tuck(roots, falls, gap)` leaves out short hair
 * there; hair that `falls` comes out below the rim instead, `gap` metres apart.
 */
function hatOver(human, scalp) {
  const hats = human.group.children.filter(m => m.userData.wear?.pak.meta.hair === 'cap');
  if (!hats.length) return {id: null, tuck: roots => roots};
  // Seen from the middle of the skull: W steps round, H steps down.
  const W = 48, H = 24, seen = new Uint8Array(W * H), o = human.joints.subarray(scalp.head * 3, scalp.head * 3 + 3);
  const cell = (x, y, z) => Math.min(H - 1, Math.floor(Math.acos(y / (Math.hypot(x, y, z) || 1)) / Math.PI * H)) * W
    + Math.floor((Math.atan2(x, z) / Math.PI / 2 + .5) * W) % W;
  const at = r => cell(...r.a.map((v, k) => v - SKULL[k]));
  for (const {geometry} of hats) {
    const P = geometry.attributes.position.array, tri = geometry.index.array;
    for (let i = 0; i < tri.length; i += 3) for (let a = 0; a <= 4; a++) for (let b = 0; a + b <= 4; b++) {
      const p = [0, 1, 2].map(k => (P[tri[i] * 3 + k] * a + P[tri[i + 1] * 3 + k] * b + P[tri[i + 2] * 3 + k] * (4 - a - b)) / 4 - o[k] - SKULL[k]);
      if (Math.hypot(...p) < .15) seen[cell(...p)] = 1; // brims reach further out
    }
  }
  const rim = Array.from({length: W}, () => []);
  for (const r of scalp.scattered(6000)) {
    const c = at(r);
    if (!seen[c] && (seen[c - W] || seen[c - 2 * W])) rim[c % W].push(r);
  }
  return {id: hats.map(m => m.userData.wear.id).join(), tuck(roots, falls, gap = 0) {
    const out = roots.filter(r => !seen[at(r)]);
    if (falls) roots.forEach((r, i) => {
      const c = at(r), places = rim[c % W];
      if (!seen[c] || !places.length) return;
      const {from, edge} = places[Math.floor(chance(i, 31) * places.length)];
      let u = chance(i, 32), v = chance(i, 33);
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const w = [1 - u - v, u, v], a = blend(scalp.average.position, from, w);
      if (gap && out.some(q => Math.hypot(q.a[0] - a[0], q.a[1] - a[1], q.a[2] - a[2]) < gap)) return;
      out.push({...r, from, w, a, edge});
    });
    return out;
  }};
}

export class StrandHair {
  /** Share of the thin hairs to draw, each one wider: below 1 for slow graphics cards. */
  static detail = 1;
  /** Seconds a new head of hair is given to fall into place before it is seen. */
  static settling = .6;

  static async load(library) {
    return library.once('scalp', async () => new Scalp(await library.body(), await library.pak('hair/scalp.pak')));
  }

  /**
   * Hair for `human` as it stands: `old` refitted when only the face, the clothes or the
   * colour changed, otherwise grown anew. Takes `old` down if it is not used.
   */
  static wear(old, human, scalp, stage) {
    const spec = human.spec.strands, hat = hatOver(human, scalp);
    const key = JSON.stringify([spec.style, spec.length ?? 'medium', hat.id, (human.spec.seed ?? 1) % 3, StrandHair.detail]);
    if (old?.key === key && old.stage === stage) {
      old.fit();
      return old;
    }
    old?.dispose();
    return new StrandHair(human, scalp, stage, key, hat);
  }

  constructor(human, scalp, stage, key, hat) {
    Object.assign(this, {human, scalp, stage, key, grooms: [], fields: [], balls: [], colliders: [], colour: new THREE.Color()});
    const {spec: {strands: spec, seed = 1}, rig} = human, style = strandStyle(spec.style);
    if (!style) throw new Error(`Unknown strand style ${spec.style}`);
    // Looks read this when they groom, so a refit sees the new head.
    this.ground = {scalp, near: null, part: [0, .022, -.022][seed % 3], length: style.lengths[spec.length] ?? style.lengths.medium,
      detail: StrandHair.detail};
    const look = GROW[spec.style](this.ground);
    this.shade = look.shade;
    this.bulk = look.bulk ?? 0;
    // Strands need a mesh to grow on, but every root is given, so its faces are never used.
    this.surface = new THREE.Mesh(new THREE.PlaneGeometry(.1, .1));
    this.surface.visible = false;
    rig.bones[scalp.head].add(this.surface);
    this.fit();
    human.group.updateMatrixWorld(true);
    this.follow();
    for (const {roots, options, falls, gap} of look.grooms) {
      // tuft-three writes over `from`, so `on` keeps the triangle.
      const places = hat.tuck(roots, falls, gap).map(r => ({...r, on: r.from, ...this.place(r.from, r.w)}));
      if (!places.length) continue;
      const groom = addStrands(stage.scene, {surface: this.surface, roots: places, maxStrands: 1e5, colliders: options.inertia === 0 ? [] : this.colliders,
        color: r => this.dye(r), ...options});
      groom.dt = 0; // time comes from update(), not from the clock
      this.grooms.push(groom);
      stage.aloft.add(groom.group);
    }
    this.buffers = recordBuffers(stage.renderer.backend, () => {
      for (const g of this.grooms) {
        this.calm(g, StrandHair.settling);
        g.update(stage.renderer, stage.camera, 0);
        addUp(g.hair?.material);
        if (stage.transparent) overPage(g.group);
      }
    });
  }

  /** Lets hair fall into place, in thick air so that strands that touch at first do not fly apart. */
  calm(groom, seconds) {
    const {options} = groom, {damping, inertia} = options;
    if (inertia === 0) return;
    options.damping = .2;
    groom.settle(this.stage.renderer, seconds);
    options.damping = damping;
  }

  place(from, w) {
    const n = A.fromArray(blend(this.skin.normal, from, w)).normalize();
    return {p: blend(this.skin.position, from, w), n: n.toArray(), tan: [n.y, n.z, n.x]};
  }

  /** No two strands have quite the same colour. Light that passes from hair to hair deepens it, so the dye is paler. */
  dye({own}) {
    const {h, s, l} = this.colour.getHSL({}), much = .82 + .36 * own;
    return new THREE.Color().setHSL(h, .8 * s, Math.min(1, l * much));
  }

  /** Moves roots, dye and obstacles to the person as they are now. */
  fit() {
    const {human, scalp} = this, {vertices: V, joints: J, spec: {strands: {color = '#2a1a12'}}} = human;
    const N = normalsOf(V, human.model.triangles), at = scalp.head * 3, was = this.skin?.position, colour = this.colour.getHex();
    this.skin = scalp.lay(V, N, J.subarray(at, at + 3));
    this.colour.set(color);
    const worn = JSON.stringify(human.spec.wear ?? []);
    if (worn !== this.worn || V.some((v, i) => Math.abs(v - this.body[i]) > .001)) {
      this.addObstacles(V, N, J);
      this.worn = worn;
      this.body = V;
    }
    this.addShade();
    if (!was || (colour === this.colour.getHex() && was.every((v, i) => Math.abs(v - this.skin.position[i]) < 1e-5))) return;
    for (const g of this.grooms) {
      for (const r of g.roots) Object.assign(r, this.place(r.on, r.w));
      g.dial(); // combs every strand again from its root, in place
      this.calm(g, .2);
    }
  }

  /** The scalp darkened by the hair on it, skinned like the body under it. */
  addShade() {
    const {human, scalp, skin, shade: {map, uv}, colour} = this, joint = human.joints.subarray(scalp.head * 3, scalp.head * 3 + 3);
    const make = (lift, material, name) => {
      const geometry = new THREE.BufferGeometry();
      const position = skin.position.map((v, i) => v + joint[i % 3] + lift * skin.normal[i]);
      for (const [key, array, size] of [['position', position, 3], ['normal', skin.normal, 3], ['uv', uv, 2],
        ['skinIndex', scalp.skinIndex, 4], ['skinWeight', scalp.skinWeight, 4]]) geometry.setAttribute(key, new THREE.BufferAttribute(array, size));
      geometry.setIndex(new THREE.BufferAttribute(scalp.index, 1));
      const mesh = human.addSkinned(geometry, material, human.skeleton, name);
      mesh.userData.strands = true;
      return mesh;
    };
    make(0, new THREE.MeshStandardMaterial({color: colour.clone().multiplyScalar(.55), map, roughness: .95, transparent: true,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1}), 'scalp').castShadow = false;
    // Thin hairs throw no shadow of their own: big hair gets a stand-in that is only seen by the lights.
    if (this.bulk) make(this.bulk, new THREE.MeshBasicMaterial({colorWrite: false, depthWrite: false}), 'hair shadow').receiveShadow = false;
  }

  /** The head, the dressed trunk, and balls for the parts that bend: neck and upper arms. */
  addObstacles(V, N, J) {
    const {human, scalp} = this, {model, rig} = human, names = model.meta.bones;
    const armed = names.map(n => /arm/.test(n)), far = names.map(n => /elbow|hand|leg|knee|foot|toe/.test(n));
    const joint = name => { const i = model.jointIndex.get(name) * 3; return [J[i], J[i + 1], J[i + 2]]; };
    // The trunk goes on a little way into the arms, so that it does not end in a hole at the shoulder.
    const ARM = 1, FAR = 2, HEAD = 3, TRUNK = 4, CAP = 5, wide = Math.abs(joint('left_arm')[0]) + .05;
    const kinds = (P, si, sw) => {
      const out = new Uint8Array(P.length / 3);
      for (let v = 0; v < out.length; v++) {
        let arm = 0, off = 0, head = 0, all = 0;
        for (let k = v * 4; k < v * 4 + 4; k++) {
          const w = sw[k], b = si[k];
          all += w;
          if (armed[b]) arm += w; else if (far[b]) off += w; else if (b === scalp.head) head += w;
        }
        out[v] = head > .35 * all ? HEAD : off > .5 * all ? FAR : arm <= .5 * all ? TRUNK : Math.abs(P[v * 3]) < wide ? CAP : ARM;
      }
      return out;
    };
    const kind = kinds(V, model.a.skinIndex, model.a.skinWeight);
    for (let v = 0; v < kind.length; v++) if (!(scalp.outer[v >> 3] >> (v & 7) & 1)) kind[v] = 0;
    const seen = (P, o) => { const out = new Float32Array(P.length); for (let i = 0; i < P.length; i++) out[i] = P[i] - o[i % 3]; return out; };
    const part = (tri, belongs) => {
      const out = [];
      for (let i = 0; i < tri.length; i += 3) {
        if (belongs(tri[i]) && belongs(tri[i + 1]) && belongs(tri[i + 2])) out.push(tri[i], tri[i + 1], tri[i + 2]);
      }
      return out;
    };
    const chest = joint('spine_3'), shells = [{position: seen(V, chest), normal: N, index: part(model.triangles, v => kind[v] >= TRUNK)}];
    const sleeves = [[V, kind]];
    for (const {geometry, userData: {wear}} of human.group.children) {
      if (!wear || wear.pak.meta.hair === 'cap') continue;
      const P = geometry.attributes.position.array, G = geometry.attributes.normal.array, {bindIndex, skinIndex, skinWeight} = wear.pak.arrays;
      const own = kinds(P, skinIndex, skinWeight), per = bindIndex.shape[1];
      // Linings face the body; only the outside counts.
      const outside = v => { const b = bindIndex[v * per] * 3; return G[v * 3] * N[b] + G[v * 3 + 1] * N[b + 1] + G[v * 3 + 2] * N[b + 2] > 0; };
      shells.push({position: seen(P, chest), normal: G, thick: .02, lift: .003, index: part(geometry.index.array, v => own[v] >= TRUNK && outside(v))});
      sleeves.push([P, own]);
    }

    const own = joint('head'), head = {position: seen(V, own), normal: N, index: part(model.triangles, v => kind[v] === HEAD)};
    const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (const v of head.index) for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], head.position[v * 3 + k]);
      max[k] = Math.max(max[k], head.position[v * 3 + k]);
    }
    const arm = joint('left_arm');
    let back = 0;
    for (const v of shells[0].index) back = Math.max(back, Math.abs(shells[0].position[v * 3 + 2]));
    const old = this.fields;
    this.fields = [
      bakeField(rig.bones[scalp.head], [head], {min: min.map(v => v - .03), max: max.map(v => v + .03)}, .0062),
      bakeField(rig.byName.get('spine_3'), shells, {min: [-wide, arm[1] - chest[1] - .42, -back - .06], max: [wide, own[1] - chest[1], back + .06]}, .0088)
    ];
    for (const f of old) f.dispose();
    // While hair is groomed the person stands straight, so both grids line up with the head.
    const [skull, trunk] = this.fields, [x0, y0, z0] = own.map((v, k) => v - chest[k]);
    this.ground.near = (x, y, z) => Math.min(skull.distance(x, y, z), trunk.distance(x + x0, y + y0, z + z0));

    // Balls ride on a bone; `along` is how far down it they sit.
    this.balls = [];
    const ball = (name, from, to, along, reach, points, want, share) => {
      const at = from.map((v, k) => v + (to[k] - v) * along), way = to.map((v, k) => v - from[k]), long = Math.hypot(...way), sizes = [];
      for (const [P, own] of points) for (let v = 0; v < own.length; v++) {
        if (!want.includes(own[v])) continue;
        const d = [P[v * 3] - at[0], P[v * 3 + 1] - at[1], P[v * 3 + 2] - at[2]], s = (d[0] * way[0] + d[1] * way[1] + d[2] * way[2]) / long;
        if (Math.abs(s) < reach && Math.hypot(...d) < .16) sizes.push(Math.sqrt(Math.max(0, d[0] ** 2 + d[1] ** 2 + d[2] ** 2 - s * s)));
      }
      if (!sizes.length) return;
      sizes.sort((a, b) => a - b);
      this.balls.push({type: 'sphere', center: new THREE.Vector3(), radius: sizes[Math.floor(share * (sizes.length - 1))],
        bone: rig.byName.get(name), local: at.map((v, k) => v - from[k])});
    };
    for (const side of ['left', 'right']) {
      const from = joint(`${side}_arm`), to = joint(`${side}_elbow`);
      for (const along of [.02, .2, .4, .6]) ball(`${side}_arm`, from, to, along, .02, sleeves, [ARM, CAP], along < .1 ? .5 : .75);
    }
    for (const along of [.25, .7]) ball('neck', joint('neck'), own, along, .012, [[V, kind]], [TRUNK], .3);
    this.colliders.splice(0, Infinity, ...this.fields, ...this.balls);
  }

  /** Puts the balls where the bones are now. */
  follow() {
    for (const b of this.balls) b.center.fromArray(b.local).applyMatrix4(b.bone.matrixWorld);
  }

  update(dt) {
    let o = this.human.group;
    while (o?.visible) o = o.parent;
    this.follow();
    for (const g of this.grooms) {
      g.visible = !o;
      if (g.visible) g.sim.step(this.stage.renderer, Math.min(dt, LONGEST_STEP));
    }
  }

  dispose() {
    for (const g of this.grooms) {
      this.stage.aloft.delete(g.group);
      g.dispose();
    }
    const {backend} = this.stage.renderer;
    for (const b of this.buffers) {
      b.dispose();
      if (backend.has(b)) backend.destroyAttribute(b);
    }
    for (const f of this.fields) f.dispose();
    this.surface.removeFromParent();
    this.surface.geometry.dispose();
    this.surface.material.dispose();
    this.grooms = [];
  }
}

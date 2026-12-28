// Draws hundreds of light people with one draw per level of detail: three.js BatchedMesh holds the meshes of all figures, a picture holds the bones of
// everybody on show, and the vertex shader bends them. Works the same with WebGPU and WebGL 2.
import * as THREE from 'three/webgpu';
import {attribute, batchIndirectIndex, cameraPosition, cameraProjectionMatrix, float, Fn, int, interleavedGradientNoise, ivec2, mix, normalLocal, positionGeometry, screenCoordinate, select, specularColor, specularColorBlended, specularF90, texture, textureLoad, uv, varying, vec3, vec4} from 'three/tsl';
import {N, PARTS} from './bones.js';
import {poseInto, TEXELS} from './light.js';
import {LIFT} from './pack.js';
import {ARMS, shapeOf} from './touch.js';

/** Up to how many metres each level is shown; `slack` keeps somebody on the border from flickering. The first is for whoever stands or sits right beside one. */
export const REACH = [4.5, 10, 28, 130], SLACK = 1.12;
const TOUCH = [8, 11.5]; // metres: up to here arms keep out of the body and hands lie on the lap, and from there on nobody sees it
const LOW = [-1.2, -.1, -1.2], WIDE = 2.4; // see BOX in bake.js
const BONES_PER_VERTEX = [4, 4, 4, 2], CLEAR = [.42, .42, .3, .14], HAIR = .05; // smaller pictures of hair are more and more half clear: far away less is cut out, or people go bald
/** Vertices and corners that a figure baked while playing may have at each level. */
const USUAL = [[12000, 33000], [7000, 18000], [2400, 3900], [800, 1080]];
const SPHERE = new THREE.Sphere(new THREE.Vector3(0, .9, 0), 1.35), M = new THREE.Matrix4(), V = new THREE.Vector3(), C = new THREE.Color(), WHITE = [1, 1, 1];

/** Hair mirrors far less of the sky than the usual material does: black hair would be grey from above. who.w says how much. */
class Matt extends THREE.MeshStandardNodeMaterial { setupSpecular() { const {shine} = this; specularColor.assign(shine.mul(.04)); specularColorBlended.assign(shine.mul(.04)); specularF90.assign(shine); } }

export class Crowd {
  /**
   * most: how many people there can be; pages, page: pictures of figures and their size in pixels; room: {vertices: [], indices: []} per level, the space for all figures.
   * figures from bake-cast (a pack) and people baked while playing share all of it.
   */
  constructor({most = 256, pages = 40, page = 512, room, shadows = 2, anisotropy = 4, renderer = null}) {
    Object.assign(this, {most, page, pages, figures: [], shapeless: [], spare: [], renderer, people: new Set(), free: Array.from({length: most}, (_, i) => most - 1 - i), freePages: Array.from({length: pages}, (_, i) => pages - 1 - i), group: new THREE.Group(), stats: {posed: 0, shown: REACH.map(() => 0)}});
    this.group.name = 'crowd';
    this.data = new Float32Array(TEXELS * 4 * most);
    this.bones = new THREE.DataTexture(this.data, TEXELS, most, THREE.RGBAFormat, THREE.FloatType);
    this.bones.needsUpdate = true;
    this.skins = new THREE.DataArrayTexture(new Uint8Array(page * page * 4 * pages), page, page, pages);
    Object.assign(this.skins, {format: THREE.RGBAFormat, colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy, needsUpdate: true});
    this.skins.onUpdate = () => { this.skins.image.data = null; }; // the graphics card has them now; others come one by one
    this.levels = BONES_PER_VERTEX.map((bones, level) => {
      const mesh = new THREE.BatchedMesh(most, room.vertices[level], room.indices[level], this.material(bones, CLEAR[level]));
      Object.assign(mesh, {name: `crowd ${level}`, frustumCulled: false, castShadow: level <= shadows, receiveShadow: true, sortObjects: true, perObjectFrustumCulled: true});
      // The same figure one after the other, near ones first: WebGPU draws such a row with one call.
      mesh.setCustomSort(list => list.sort((a, b) => a.start - b.start || a.z - b.z));
      this.group.add(mesh);
      return {mesh, ids: new Int32Array(most).fill(-1)};
    });
  }

  material(bones, alphaTest) {
    const m = new Matt({alphaTest, side: THREE.DoubleSide, metalness: 0});
    m.name = `crowd ${bones}`;
    const data = this.bones, at = (x, id) => textureLoad(data, ivec2(x, int(id)));
    // What does not change over a person is read once per vertex and handed on.
    const who = varying(vec4(), 'vCrowdWho'), tint = varying(vec3(), 'vCrowdTint'), look = attribute('look', 'vec4');
    m.positionNode = Fn(() => {
      const id = int(batchIndirectIndex).toConst(), index = attribute('skinIndex', 'uvec4'), weight = attribute('skinWeight', 'vec4');
      const rows = [0, 1, 2].map(r => {
        const sum = vec4(0).toVar();
        for (let k = 0; k < bones; k++) { const c = ['x', 'y', 'z', 'w'][k]; sum.addAssign(at(int(index[c]).mul(3).add(r), id).mul(weight[c])); }
        return bones === 2 ? sum.div(weight.x.add(weight.y)) : sum;
      });
      const p = vec4(positionGeometry.xyz.mul(WIDE).add(vec3(...LOW)), 1).toConst(), n = attribute('normal', 'vec4').xyz.toConst();
      normalLocal.assign(vec3(rows[0].xyz.dot(n), rows[1].xyz.dot(n), rows[2].xyz.dot(n)));
      const part = int(look.x.mul(255).add(.5)).toConst();
      who.assign(vec4(at(int(N * 3), id).xyz, select(part.equal(PARTS.hair), HAIR, 1)));
      tint.assign(at(int(N * 3 + 1).add(part.sub(2).clamp(0, 2)), id).xyz);
      tint.assign(mix(vec3(1), tint, float(part.greaterThanEqual(2).and(part.lessThanEqual(4)))).mul(look.z));
      const at3 = vec3(rows[0].dot(p), rows[1].dot(p), rows[2].dot(p)).toVar(), eye = cameraPosition.sub(at3);
      // Nearer to the eye by some millimetres for each layer below: that changes nothing on the picture but which of two cloths that nearly touch is seen. The sun looks along parallel lines and is left out.
      return at3.add(eye.normalize().mul(look.w.mul(255 * LIFT)).mul(cameraProjectionMatrix.element(2).w.negate()));
    })();
    const skin = texture(this.skins, uv()).depth(int(who.x.add(.5)));
    // who.z: still nobody in particular, only a figure of one soft colour.
    m.colorNode = vec4(mix(skin.rgb.mul(tint), vec3(.42, .44, .47), who.z), 1);
    // Coming and going softly: who.y is how much of the person is there.
    m.opacityNode = skin.a.mul(float(who.y.greaterThan(interleavedGradientNoise(screenCoordinate.xy))));
    m.roughnessNode = varying(look.y);
    m.shine = who.w;
    return m;
  }

  /**
   * figure: as from bakeFigure() or from a pack. Returns the figure's number. A picture that comes after the first drawing is sent alone and not with all the others.
   * Each figure gets the space `USUAL` in the meshes, so that another one can have it afterwards; those of the pack get what they need.
   */
  add(figure, {fixed = false} = {}) {
    if (!this.freePages.length) throw new Error('No room for another figure');
    const page = this.freePages.pop(), {length} = figure.pixels, fits = l => figure.levels[l].position.length / 4 <= USUAL[l][0] && figure.levels[l].index.length <= USUAL[l][1];
    let geometry = null;
    if (!fixed) {
      if (!figure.levels.every((_, l) => fits(l))) { this.freePages.push(page); throw new Error(`This figure is too large: ${figure.levels.map(l => `${l.position.length / 4} ${l.index.length}`).join(', ')}`); }
      geometry = this.spare.pop();
      if (geometry) geometry.forEach((id, l) => this.levels[l].mesh.setGeometryAt(id, geometryOf(figure.levels[l])));
    }
    geometry ??= figure.levels.map((l, i) => this.levels[i].mesh.addGeometry(geometryOf(l), ...(fixed ? [] : USUAL[i])));
    const {data} = this.skins.image;
    if (data) { data.set(figure.pixels, page * length); this.skins.needsUpdate = true; } else {
      const one = new THREE.DataTexture(figure.pixels, this.page, this.page, THREE.RGBAFormat);
      Object.assign(one, {colorSpace: THREE.SRGBColorSpace, needsUpdate: true});
      this.renderer.copyTextureToTexture(one, this.skins, null, new THREE.Vector3(0, 0, page));
      one.dispose();
    }
    const own = {...figure, page, geometry, fixed, shape: figure.shape ?? null, pixels: null, levels: null}, number = this.figures.findIndex(f => !f);
    if (!own.shape) this.shapeless.push({levels: figure.levels.slice(0, 1), rest: own.rest, own});
    if (number < 0) return this.figures.push(own) - 1;
    this.figures[number] = own;
    return number;
  }
  /** Forgets a figure that was added while playing and that nobody wears any more. */
  remove(number) {
    const f = this.figures[number];
    if (!f || f.fixed) return;
    this.freePages.push(f.page); this.spare.push(f.geometry); this.figures[number] = null;
  }

  /**
   * Somebody new who looks like figure `number`. mover: see mover.js; tints: {top, bottom, shoes}: '#hex' that the cloth is multiplied with.
   * Of the person: here 0..1: comes and goes softly; there 0..1: is kept see-through by the camera; plain 0..1: a figure of one colour; bench: see poseInto.
   */
  spawn(number, mover, {tints = {}, size = 1} = {}) {
    if (!this.free.length) return null;
    const row = this.free.pop(), figure = this.figures[number], person = {row, number, figure, mover, size, x: 0, y: 0, z: 0, heading: 0, look: 0, tilt: 0, lift: 0, bench: null, here: 1, there: 1, plain: 0, level: -1, wait: 0, saved: 0, far: 0, hidden: false, touch: 0, arms: new Float32Array(ARMS), dt: 0};
    const at = row * TEXELS * 4 + N * 12;
    this.data.set([figure.page, 1, 0, 0], at);
    ['top', 'bottom', 'shoes'].forEach((k, i) => this.data.set(tints[k] ? C.set(tints[k]).toArray() : WHITE, at + 4 + i * 4));
    this.levels.forEach(({mesh, ids}, i) => { ids[row] = mesh.addInstance(figure.geometry[i]); mesh.setVisibleAt(ids[row], false); if (ids[row] !== row) throw new Error('Rows and instances must agree'); });
    this.people.add(person);
    return person;
  }
  leave(person) {
    if (!this.people.delete(person)) return;
    this.levels.forEach(({mesh, ids}) => { mesh.setVisibleAt(ids[person.row], false); mesh.deleteInstance(ids[person.row]); });
    this.free.push(person.row); this.free.sort((a, b) => b - a); // BatchedMesh gives the lowest free number, so the rows do too
  }

  /**
   * One frame: chooses levels, moves everybody on and writes the bones of those who can be seen. clips: Repertoire.clips.
   * Whoever is far away is posed every second or fourth frame only.
   */
  update(dt, camera, clips) {
    camera.updateMatrixWorld();
    FRUSTUM.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    const eye = V.setFromMatrixPosition(camera.matrixWorld), zoom = camera.projectionMatrix.elements[5] / 2.1445, {stats, data} = this; // 2.14: a camera of 50 degrees
    stats.posed = 0; stats.shown.fill(0);
    const bare = this.shapeless.pop(); if (bare) bare.own.shape = shapeOf(bare); // one for each picture, so that none takes long
    let first = this.most, last = -1;
    this.beat = (this.beat ?? 0) + 1;
    for (const p of this.people) {
      const far = p.far = Math.hypot(p.x - eye.x, p.y + 1 - eye.y, p.z - eye.z) / zoom;
      let level = p.level;
      if (level < 0 || far > REACH[level] * SLACK || level && far < REACH[level - 1] / SLACK) level = REACH.findIndex(r => far < r);
      BALL.center.set(p.x, p.y + .9 * p.size, p.z);
      BALL.radius = 1.3;
      const casts = far < REACH[2], seen = !p.hidden && level >= 0 && (casts && far < 14 || FRUSTUM.intersectsSphere(BALL)); // close by, a shadow may fall into view
      p.saved += dt;
      const every = level < 2 ? 1 : level === 2 ? 2 : 4, due = seen && (p.level !== level || !p.seen || (this.beat + p.row) % every === 0);
      if (level !== p.level || seen !== p.seen) this.levels.forEach(({mesh, ids}, i) => mesh.setVisibleAt(ids[p.row], seen && i === level));
      p.level = level; p.seen = seen;
      if (level >= 0 && seen) stats.shown[level]++;
      if (!due && p.saved < .5) continue;
      p.mover.update(p.saved); p.dt = p.saved; p.saved = 0;
      if (!seen) continue;
      const at = p.row * TEXELS * 4;
      p.lean = p.mover.lean;
      p.touch = Math.min(1, Math.max(0, (TOUCH[1] - far) / (TOUCH[1] - TOUCH[0]))); if (!p.touch) p.arms[ARMS - 1] = 0;
      poseInto(data, at, p.figure, p.mover.tracks, clips, p);
      data[at + N * 12 + 1] = p.here * p.there; data[at + N * 12 + 2] = p.plain;
      // The box that decides whether the shadow or the person is drawn at all stands where the person stands.
      this.levels[level].mesh.setMatrixAt(p.row, M.makeTranslation(p.x, p.y, p.z));
      stats.posed++;
      first = Math.min(first, p.row); last = Math.max(last, p.row);
    }
    if (last >= 0) this.bones.needsUpdate = true;
  }

  dispose() { for (const {mesh} of this.levels) { mesh.dispose(); mesh.material.dispose(); } this.bones.dispose(); this.skins.dispose(); this.group.removeFromParent(); }
}
const FRUSTUM = new THREE.Frustum(), BALL = new THREE.Sphere();

/** One level of a figure as three.js geometry. */
export function geometryOf({position, normal, uv, look, skinIndex, skinWeight, index}) {
  const g = new THREE.BufferGeometry(), set = (name, array, size, normalized) => g.setAttribute(name, new THREE.BufferAttribute(array, size, normalized));
  set('position', position, 4, true); set('normal', normal, 4, true); set('uv', uv, 2, true); set('look', look, 4, true); set('skinIndex', skinIndex, 4, false); set('skinWeight', skinWeight, 4, true);
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.boundingSphere = SPHERE.clone();
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-.6, 0, -.6), new THREE.Vector3(.6, 1.9, .6));
  return g;
}
/** The room that BatchedMesh needs for these figures, and for `more` others of the usual size. */
export const roomFor = (figures, more = 0, usual = USUAL) => ({
  vertices: usual.map(([v], i) => figures.reduce((s, f) => s + f.levels[i].position.length / 4, 0) + more * v),
  indices: usual.map(([, n], i) => figures.reduce((s, f) => s + f.levels[i].index.length, 0) + more * n)
});

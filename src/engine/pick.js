// Which part of the person is under the pointer, and a line around it. The graphics card draws
// every piece as a number, for the few pixels that are asked for, so it is always the piece
// one sees, in any pose, and the processor has no bone to turn.
import * as THREE from 'three/webgpu';
import {float, int, ivec2, max, min, mix, positionGeometry, screenSize, screenUV, smoothstep, texture, textureLoad, uniform, varying, vec2, vec4, vertexIndex} from 'three/tsl';
import {exact} from './set.js';

const SIDE = 5; // pixels around the pointer that are looked at, so that thin things can be hit
const PLAIN = {face: 'Face', eyes: 'Eyes', body: 'Body', hands: 'Hands', hair: 'Hair'};
const KINDS = {brows: 'brows', beard: 'beard', moustache: 'beard', lashes: 'eyes'};
const ZONES = ['body', 'hands', 'face', 'hair', 'eyes']; // of the body mesh; 'hair' is the scalp
const ACROSS = 256; // texels in a row of the texture of zones
const WHITE = ['#ffffff', 2], RED = ['#c4261a', 2.4]; // colours and widths of the line, from the inside out

const away = i => Math.hypot(i % SIDE - (SIDE - 1) / 2, Math.floor(i / SIDE) - (SIDE - 1) / 2);
const INWARDS = Array.from({length: SIDE * SIDE}, (_, i) => i).sort((a, b) => away(a) - away(b));
const titled = id => id ? id[0].toUpperCase() + id.slice(1).replaceAll(/[_-]/g, ' ') : 'Object';

/** For every drawn vertex of the body its place in ZONES. */
function zonesOf(model) {
  const {vmap, skinIndex, skinWeight, position, index} = model.a, {bones, groups} = model.meta;
  const zones = new Uint8Array(ACROSS * Math.ceil(vmap.length / ACROSS));
  for (let i = 0; i < vmap.length; i++) {
    const v = vmap[i];
    let best = v * 4;
    for (let k = best; k < v * 4 + 4; k++) if (skinWeight[k] > skinWeight[best]) best = k;
    const name = bones[skinIndex[best]], y = position[v * 3 + 1], z = position[v * 3 + 2];
    if (/_hand/.test(name)) zones[i] = 1;
    else if (/head|eye|jaw/.test(name)) zones[i] = y > 1.655 - Math.max(0, .06 - z) * 1.2 && z < .13 ? 3 : 2;
  }
  for (const {name, start, count} of groups) if (name !== 'skin') for (let i = start; i < start + count; i++) zones[index[i]] = name === 'eyes' ? 4 : 2;
  return zones;
}

/** Materials that draw a number instead of a colour: one to find a piece, or whether it is the outlined one. */
class Numbers {
  constructor() {
    this.zone = uniform(-1); // of the body that is outlined; below 0: draw numbers
    this.number = uniform(0).onObjectUpdate(({object}) => object.userData.pick);
    this.plain = new THREE.NodeMaterial();
    this.plain.side = THREE.DoubleSide;
    this.plain.fragmentNode = vec4(this.number.div(255), 0, 0, 1);
    this.cut = new WeakMap(); // material with holes -> the same holes in a plain number
  }

  body(model) {
    if (this.skin) return this.skin;
    const zones = zonesOf(model), map = this.zones = new THREE.DataTexture(zones, ACROSS, zones.length / ACROSS, THREE.RedFormat);
    map.needsUpdate = true;
    const at = int(vertexIndex), read = textureLoad(map, ivec2(at.mod(ACROSS), at.div(ACROSS))).r.mul(255).round();
    const zone = varying(read).setInterpolation(THREE.InterpolationSamplingType.FLAT, THREE.InterpolationSamplingMode.EITHER);
    this.skin = new THREE.NodeMaterial();
    this.skin.side = THREE.DoubleSide;
    const chosen = float(zone.equal(this.zone));
    this.skin.fragmentNode = vec4(mix(this.number.add(zone).div(255), chosen, this.zone.greaterThanEqual(0)), 0, 0, 1);
    return this.skin;
  }

  for(material) {
    if (!material.map || !material.alphaTest) return this.plain;
    let own = this.cut.get(material);
    if (!own) {
      own = new THREE.MeshBasicNodeMaterial({map: material.map, alphaTest: Math.min(.5, material.alphaTest), side: THREE.DoubleSide});
      own.outputNode = vec4(this.number.div(255), 0, 0, 1);
      this.cut.set(material, own);
      material.addEventListener('dispose', () => own.dispose());
    }
    return own;
  }

  dispose() {
    for (const it of [this.plain, this.skin, this.zones]) it?.dispose();
  }
}

export class Pick {
  constructor(stage, human, library = human.library) {
    Object.assign(this, {stage, human, library, numbers: new Numbers(), outlined: null, asked: null, work: null, mask: null});
    this.camera = new THREE.PerspectiveCamera();
    this.target = new THREE.RenderTarget(SIDE, SIDE, {generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter});
    this.names = Promise.all(['wear', 'hair'].map(name => library.index(name))).then(lists => new Map(lists.flat().map(i => [i.id, i.name])));
    this.names.catch(() => {});
    stage.pick = this;
  }

  /** What there is to see: {hits: [{part, id}], pieces: [[mesh, number]]}. A number is a place in hits, counted from 1. */
  look() {
    const {human: {figure, group, props}} = this, hits = ZONES.map(part => ({part, id: null})), pieces = [];
    const add = (mesh, part, id) => pieces.push([mesh, hits.push({part, id})]);
    pieces.push([figure.body, 1]);
    for (const {mesh} of figure.worn) add(mesh, 'wear', mesh.name);
    for (const {mesh, item} of figure.hair) add(mesh, KINDS[item.pak.meta.kind] ?? 'hair', item.id);
    for (const [clip, {things}] of props.sets) things.forEach(({object}, i) => {
      if (!object.visible) return;
      const number = hits.push({part: 'object', id: clip.about.props[i]?.type ?? null});
      object.traverse(o => { if (o.isMesh) pieces.push([o, number]); });
    });
    return {hits, pieces: pieces.filter(([mesh]) => mesh.visible && group.visible)};
  }

  /** Draws the pieces with other materials. number: what to draw a piece as. */
  draw(pieces, camera, target, number = n => n) {
    const {numbers, stage: {renderer}, human: {figure, group}} = this, old = renderer.getRenderTarget(), known = new Map(pieces), hidden = [], kept = [];
    group.traverse(o => {
      if (!o.isMesh) return;
      if (!known.has(o)) {
        if (o.visible) hidden.push(o);
        return;
      }
      kept.push([o, o.material]);
      o.userData.pick = number(known.get(o));
      o.material = o === figure.body ? numbers.body(figure.model) : Array.isArray(o.material) ? o.material.map(m => numbers.for(m)) : numbers.for(o.material);
    });
    hidden.forEach(o => { o.visible = false; });
    renderer.setRenderTarget(target);
    renderer.render(group, camera);
    renderer.setRenderTarget(old);
    hidden.forEach(o => { o.visible = true; });
    for (const [o, material] of kept) o.material = material;
  }

  /** What is at a place of the page: {part, id, name}, or null. Calls that come while one is on its way get the answer to the newest. */
  at(x, y) {
    this.asked = {x, y};
    return this.work ??= this.answer().finally(() => { this.work = null; });
  }

  async answer() {
    let found = null;
    while (this.asked) {
      const {stage, camera, target, asked: {x, y}} = this, {left, top, width: w, height: h} = stage.renderer.domElement.getBoundingClientRect();
      this.asked = found = null;
      if (!this.human.figure || x < left || y < top || x > left + w || y > top + h) continue;
      camera.copy(stage.camera);
      const {offsetX = 0, offsetY = 0} = stage.camera.view ?? {}, {hits, pieces} = this.look();
      camera.setViewOffset(w, h, offsetX + x - left - SIDE / 2, offsetY + y - top - SIDE / 2, SIDE, SIDE);
      this.numbers.zone.value = -1;
      this.draw(pieces, camera, target);
      const data = await stage.renderer.readRenderTargetPixelsAsync(target, 0, 0, SIDE, SIDE), at = INWARDS.find(i => data[i * 4]);
      if (at !== undefined) found = hits[data[at * 4] - 1] ?? null;
    }
    if (!found) return null;
    const names = await this.names.catch(() => new Map());
    return {...found, name: names.get(found.id) ?? PLAIN[found.part] ?? titled(found.id)};
  }

  /** Draws a line around what at() found, until told otherwise. null: no line. */
  outline(hit) {
    const {outlined: now, stage} = this;
    if (hit?.part === now?.part && hit?.id === now?.id) return;
    this.outlined = hit;
    if (hit && !this.line) stage.scene.add(this.line = this.ring());
    stage.stirred = true;
  }

  /** The line: a white ring around the mask and a red one around that. */
  ring() {
    this.mask = new THREE.RenderTarget(1, 1, {generateMipmaps: false, samples: 4});
    this.scale = uniform(1); // texels of the mask per point of the screen
    const at = screenUV, turns = 16, near = [], far = [];
    for (let i = 0; i < turns; i++) {
      const a = i / turns * Math.PI * 2, way = vec2(Math.cos(a), Math.sin(a)).mul(this.scale).div(screenSize);
      near.push(texture(this.mask.texture, at.add(way.mul(WHITE[1]))).r);
      far.push(texture(this.mask.texture, at.add(way.mul(WHITE[1] + RED[1]))).r);
    }
    const sum = list => list.reduce((a, b) => a.add(b)), inside = texture(this.mask.texture, at).r;
    // Something that pokes through by a pixel or two gets no line of its own, and makes no hole.
    const most = list => min(list.reduce((a, b) => max(a, b)), smoothstep(.9, 1.9, sum(list))), hole = smoothstep(.7, .88, sum(near).div(turns));
    const white = max(most(near), inside), all = max(most(far), white), out = float(1).sub(max(inside, hole));
    const material = new THREE.MeshBasicNodeMaterial({transparent: true, depthTest: false, depthWrite: false});
    material.vertexNode = vec4(positionGeometry.xy, 0, 1);
    const paint = ([hex]) => uniform(new THREE.Color(hex));
    material.colorNode = exact(mix(paint(RED), paint(WHITE), smoothstep(.15, .85, white)));
    material.opacityNode = smoothstep(.05, .6, all).mul(out);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    Object.assign(mesh, {name: 'outline', frustumCulled: false, renderOrder: 9, visible: false});
    return mesh;
  }

  /** Called by the stage before it draws: whether there is a line to be drawn too. */
  trace() {
    const {outlined, human, stage, line, mask, numbers} = this;
    if (!outlined || !human.figure) return false;
    const {hits, pieces} = this.look(), same = n => hits[n - 1].part === outlined.part && (outlined.id === null || hits[n - 1].id === null || hits[n - 1].id === outlined.id);
    const {width, height} = stage.renderer.getDrawingBufferSize(SIZE);
    mask.setSize(width, height);
    this.scale.value = stage.renderer.getPixelRatio();
    numbers.zone.value = ZONES.indexOf(outlined.part) < 0 ? ZONES.length : ZONES.indexOf(outlined.part);
    this.draw(pieces, stage.camera, mask, n => same(n) ? 255 : 0);
    line.visible = true;
    return true;
  }

  dispose() {
    for (const it of [this.target, this.mask, this.numbers, this.line?.geometry, this.line?.material]) it?.dispose();
    this.line?.removeFromParent();
    if (this.stage.pick === this) this.stage.pick = null;
  }
}

const SIZE = new THREE.Vector2();

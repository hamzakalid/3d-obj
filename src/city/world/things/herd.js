// Draws thousands of things with few calls: one per model and level, with a list of those that are near enough and in view. The lists are
// written again only when something changes. Shadows have lists of their own, one for each ring, seen by nobody but the light.
import * as THREE from 'three/webgpu';
import {MIRRORED} from '../water.js';
import {FADE} from './materials.js';

const CELL = 48, WORDS = 12, GONE = 0, NEAR = 1, MID = 2, FAR = 3, LONG_AGO = 1, PLAIN = 30, FINE = 10; // metres from which on a tree throws the shadow of its picture, and a hedge that of its simplest form
const NAMES = [null, 'near', 'mid', 'low'];
const SHADE_LAYER = 10; // and the ones after it, one for each ring of shadows

/** A plain body as large as a model: among gardens hundreds of hedges throw shadows into the wide rings, where nobody can tell leaves. */
function block([w, h, d]) {
  const g = new THREE.BoxGeometry(w * .92, h * .94, d * .86).translate(0, h * .47, 0), n = g.attributes.position.count, zeros = k => new THREE.BufferAttribute(new Float32Array(n * k), k);
  return {attributes: {position: g.attributes.position, normal: g.attributes.normal, spot: zeros(3), tone: zeros(4)}, solid: g.index};
}

/** One model at one level, standing in many places. */
export class Flock {
  constructor(geometry, index, material, capacity, name) {
    const g = new THREE.InstancedBufferGeometry(), buffer = this.buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * WORDS), WORDS, 1);
    buffer.setUsage(THREE.StreamDrawUsage); // not DynamicDrawUsage: three.js sends those again whole for every picture and shadow
    for (const [key, a] of Object.entries(geometry)) g.setAttribute(key, a);
    ['at', 'turned', 'own'].forEach((key, i) => g.setAttribute(key, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
    g.setIndex(index); g.instanceCount = 0;
    this.count = 0;
    this.mesh = new THREE.Mesh(g, material);
    Object.assign(this.mesh, {name, frustumCulled: false, matrixAutoUpdate: false, visible: false, receiveShadow: true});
  }
  add(data, o, since) {
    const {array} = this.buffer, to = this.count++ * WORDS;
    for (let k = 0; k < WORDS; k++) array[to + k] = data[o + k];
    array[to + 9] = since;
  }
  /** The list is complete: on to the graphics card. */
  done() {
    const {buffer, mesh, count} = this;
    mesh.visible = count > 0; mesh.geometry.instanceCount = count;
    if (count) { buffer.clearUpdateRanges(); buffer.addUpdateRange(0, count * WORDS); buffer.needsUpdate = true; }
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); }
}

export class Herd {
  /**
   * items: of place.js. kinds: {model: {near, mid, low: metres to which each level reaches at things = 100, high, wide: metres at size 1, material(level), shade(level), glass,
   * picture: {half, middle, column} for trees, large: throws a shadow that is seen from afar}},
   * models: of load.js; pictures: {geometry, material, shade} for trees far away, or null.
   */
  constructor(items, kinds, models, pictures = null) {
    Object.assign(this, {items, kinds, models, pictures, root: new THREE.Group(), scale: 1, now: LONG_AGO + 9, dirty: true, fading: new Set(), flocks: new Map(), shades: [], place: new THREE.Vector3(Infinity, 0, 0)});
    this.root.name = 'things';
    const cells = new Map(), n = items.length;
    for (const [i, t] of items.entries()) { const k = `${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i); }
    this.data = new Float32Array(n * WORDS); this.flat = new Float32Array(n * WORDS); // for the model, for the picture
    this.level = new Uint8Array(n); this.before = new Uint8Array(n); this.since = new Float32Array(n).fill(LONG_AGO);
    this.names = Object.keys(kinds); this.counts = this.names.map(() => 0);
    this.kind = new Uint8Array(n);
    items.forEach((t, i) => {
      const k = kinds[t.model], o = i * WORDS, own = [t.seed, LONG_AGO, t.state, t.paint];
      this.data.set([t.x, t.y, t.z, t.size, ...t.turn, ...own], o); this.kind[i] = this.names.indexOf(t.model); this.counts[this.kind[i]]++;
      if (k.picture) this.flat.set([t.x, t.y, t.z, t.size, k.picture.half * t.size, k.picture.middle * t.size, k.picture.column, Math.floor(t.seed * 997) % 2, ...own], o);
    });
    this.cells = [...cells.values()].map(list => {
      const box = new THREE.Box3();
      for (const i of list) { const t = items[i], k = kinds[t.model], w = k.wide * t.size; box.expandByPoint(_v.set(t.x - w, t.y - 1, t.z - w)); box.expandByPoint(_v.set(t.x + w, t.y + k.high * t.size + 1, t.z + w)); }
      return {list, box, seen: true};
    });
  }

  flock(model, level, ring = -1) {
    const key = `${ring}/${level === FAR && this.kinds[model].picture ? '' : model}/${level}`;
    let f = this.flocks.get(key);
    if (f !== undefined) return f;
    const {pictures} = this, kind = this.kinds[model], name = NAMES[level];
    if (level === FAR && kind.picture) f = pictures && new Flock(pictures.geometry.attributes, pictures.geometry.index, ring < 0 ? pictures.material : pictures.shade, this.items.length, 'trees far away');
    else {
      const {levels, size} = this.models[model], shape = ring > 0 && kind.low ? block(size) : levels[name] ?? levels.near, capacity = this.counts[this.names.indexOf(model)];
      f = new Flock(shape.attributes, shape.solid, ring < 0 ? kind.material(name) : kind.shade(name), capacity, model);
      if (ring < 0 && shape.glass) { // panes stand where their house stands: the same list
        const glass = f.glass = new THREE.Mesh(new THREE.InstancedBufferGeometry(), kind.glass);
        for (const [k, a] of Object.entries(f.mesh.geometry.attributes)) glass.geometry.setAttribute(k, a);
        glass.geometry.setIndex(shape.glass);
        Object.assign(glass, {name: `${model}: glass`, frustumCulled: false, matrixAutoUpdate: false, renderOrder: 3}); f.mesh.add(glass);
      }
    }
    if (f) { if (ring === -1 && kind.mirrored) f.mesh.layers.enable(MIRRORED); if (ring >= 0) { f.mesh.castShadow = true; f.mesh.layers.set(SHADE_LAYER + ring); } this.root.add(f.mesh); }
    this.flocks.set(key, f ?? null);
    return f ?? null;
  }

  /** All trees once more as pictures, for the water to mirror. */
  mirror() {
    if (this.mirrored) return;
    this.mirrored = true;
    const f = this.pictures && this.flock(this.items.find(t => this.kinds[t.model].picture).model, FAR, -2);
    if (!f) return;
    f.mesh.layers.set(MIRRORED);
    this.items.forEach((t, i) => { if (this.kinds[t.model].picture) f.add(this.flat, i * WORDS, LONG_AGO); });
    f.done();
  }

  /** What a thing looks like from here. The way back to the simpler level is a little longer, so that nothing flips to and fro. */
  choose(i, x, z) {
    const o = i * WORDS, kind = this.kinds[this.names[this.kind[i]]], d = Math.hypot(this.data[o] - x, this.data[o + 2] - z), now = this.level[i], {scale} = this;
    const until = (metres, level) => d < metres * scale * (now && now <= level ? 1.12 : 1);
    if (until(kind.near, NEAR)) return NEAR;
    if (until(kind.mid, MID)) return MID;
    return kind.picture && this.pictures || kind.low && until(kind.low, FAR) ? FAR : GONE;
  }

  /** Something about a thing itself has changed (a light): state of materials.js. */
  tell(i, state) { this.data[i * WORDS + 10] = state; if (this.level[i]) this.dirty = true; }

  /** reach: `things` of the level of quality. at once: without fading, for somebody who was put here. */
  update(seconds, camera, reach, atOnce = false) {
    this.now += seconds;
    const {position: p} = camera, scale = reach / 100, {now} = this;
    if (atOnce || scale !== this.scale || p.distanceToSquared(this.place) > .6) {
      this.scale = scale; this.place.copy(p);
      for (let i = 0; i < this.items.length; i++) {
        const level = this.choose(i, p.x, p.z), old = this.level[i];
        if (level === old) continue;
        this.level[i] = level; this.dirty = true;
        if (atOnce) { this.since[i] = LONG_AGO; this.fading.delete(i); } else { this.before[i] = old; this.since[i] = now; this.fading.add(i); }
      }
    }
    for (const i of this.fading) if (now - this.since[i] > FADE + .02) { this.fading.delete(i); this.dirty = true; }
    _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    for (const c of this.cells) { const seen = _f.intersectsBox(c.box); if (seen !== c.seen) { c.seen = seen; this.dirty = true; } }
    if (this.dirty) this.write();
  }

  write() {
    this.dirty = false;
    const {data, flat, level, before, since, fading} = this, all = [...this.flocks].filter(([key, f]) => f && key.startsWith('-1/')).map(([, f]) => f);
    for (const f of all) f.count = 0;
    const put = (i, level, since) => { if (level) { const name = this.names[this.kind[i]]; this.flock(name, level)?.add(level === FAR && this.kinds[name].picture ? flat : data, i * WORDS, since); } };
    for (const c of this.cells) for (const i of c.list) {
      if (!c.seen && !(level[i] === FAR && this.kinds[this.names[this.kind[i]]].picture)) continue; // pictures are cheap, and the water mirrors those behind one's back
      if (fading.has(i)) { put(i, level[i], since[i]); put(i, before[i], -since[i]); } else put(i, level[i], LONG_AGO);
    }
    for (const [key, f] of this.flocks) if (f && key.startsWith('-1/')) { f.done(); if (f.glass) f.glass.geometry.instanceCount = f.count; }
  }

  /** Lists for the rings of shadows of the town: whatever throws a shadow into them, however far away it stands. */
  shade({rings, toLight, across, along}, at) {
    const final = rings.findLastIndex(r => !r.off);
    rings.forEach((ring, r) => {
      if (ring.off) { for (const [key, f] of this.flocks) if (f && key.startsWith(`${r}/`)) f.mesh.visible = false; this.shades[r] = null; return; }
      const s = this.shades[r] ??= {at: new THREE.Vector3(Infinity, 0, 0), sun: new THREE.Vector3(), spare: 0};
      if (s.at.distanceTo(at) < s.spare * .7 && s.sun.distanceToSquared(toLight) < 1e-4 && s.reach === ring.reach && s.scale === this.scale) return;
      s.at.copy(at); s.sun.copy(toLight); s.reach = ring.reach; s.scale = this.scale; s.spare = Math.max(3, ring.reach * .16);
      ring.shadow.camera.layers.enable(SHADE_LAYER + r);
      const last = r && r === final, wide = ring.reach + s.spare, a = across.value, b = along.value, mine = [...this.flocks].filter(([key, f]) => f && key.startsWith(`${r}/`)).map(([, f]) => f);
      for (const f of mine) f.count = 0;
      for (let i = 0; i < this.items.length; i++) {
        const t = this.items[i], kind = this.kinds[this.names[this.kind[i]]];
        if (kind.shade === null || last && !(kind.picture && this.pictures) && !kind.large) continue;
        const half = kind.high * t.size / 2, x = t.x - at.x, y = t.y + half - at.y, z = t.z - at.z, w = wide + Math.max(half, kind.wide * t.size);
        if (Math.abs(x * a.x + y * a.y + z * a.z) > w || Math.abs(x * b.x + y * b.y + z * b.z) > w) continue;
        const flat = kind.picture && this.pictures && (last || Math.hypot(x, z) > PLAIN), level = flat || kind.low && (r || Math.hypot(x, z) > FINE) ? FAR : kind.low || r || this.level[i] !== NEAR ? MID : NEAR;
        this.flock(t.model, level, r)?.add(flat ? this.flat : this.data, i * WORDS, LONG_AGO);
      }
      for (const [key, f] of this.flocks) if (f && key.startsWith(`${r}/`)) f.done();
      ring.dirty = true;
    });
  }

  /** For measuring: calls and triangles of the picture, and of each ring of shadows. */
  count() {
    const sum = {};
    for (const [key, f] of this.flocks) { if (!f?.count) continue; const s = sum[key.split('/')[0]] ??= {calls: 0, triangles: 0}; s.calls += f.glass ? 2 : 1; s.triangles += f.count * (f.mesh.geometry.index.count + (f.glass?.geometry.index.count ?? 0)) / 3; }
    return sum;
  }

  dispose() { for (const f of this.flocks.values()) f?.dispose(); this.root.removeFromParent(); }
}
const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _f = new THREE.Frustum();

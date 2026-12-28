// Keeps the right cells of the town in the scene: all of them simple, those around the viewer in full detail. They are built by a worker
// and blend into each other over half a second.
import * as THREE from 'three/webgpu';
import {Cells, CELL} from './cells.js';
import {mapOfLand, mapOfWater} from './shores.js';
import {meshOf} from './surface-material.js';
import {COURT, MIRRORED} from './water.js';

const BLEND = .5, COURTYARD = 100; // seconds; metres from the fountain to houses that show in its pool
/** Layers: cells in full detail, for the eye and the sharpest shadows; and cells in their simple form, which the wide shadows are made of. (Layer 0 has everything else.) */
export const FULL = 6, SIMPLE = 7;

export class Town {
  /**
   * materials: {surface, fading, cut}; near: metres around the viewer that are built in full; worker: running cell-worker.js, or null to build here;
   * onSolids(cell, solids), onLamps(glows): for collisions and for the light on the ground.
   */
  constructor(plan, {materials, near = 70, worker = null, onSolids = () => {}, onLamps = () => {}, onChange = () => {}} = {}) {
    Object.assign(this, {plan, materials, near, worker, onSolids, onLamps, onChange});
    this.root = new THREE.Group(); this.root.name = 'city';
    this.cells = new Cells(plan, CELL);
    this.state = this.cells.list.map(cell => ({cell, far: null, near: null, asked: null, fade: 1, wants: false}));
    this.blending = new Set();
    this.waiting = new Map();
    this.times = {far: [], near: []};
    if (worker) { worker.postMessage({start: {seed: plan.seed, size: CELL}}); worker.addEventListener('message', ({data}) => { const key = data.map ? 'map' : data.bed ? 'bed' : `${data.id}${data.near}`; this.waiting.get(key)?.(data); this.waiting.delete(key); }); }
  }

  /** The map of the land, for the ground and the water: {bytes, size}. */
  async map() {
    if (!this.worker) return mapOfLand(this.plan, this.cells.made.kerbs.map(k => k.kerb));
    return new Promise(done => { this.waiting.set('map', ({map}) => done(map)); this.worker.postMessage({map: true}); });
  }

  /** The map that only the water reads. */
  async bed() {
    if (!this.worker) return mapOfWater(this.plan);
    return new Promise(done => { this.waiting.set('bed', ({bed}) => done(bed)); this.worker.postMessage({bed: true}); });
  }

  async build(id, near) {
    let r;
    if (this.worker) r = await new Promise(done => { this.waiting.set(`${id}${near}`, done); this.worker.postMessage({id, near}); });
    else { const t = performance.now(); r = this.cells.build(id, near); r.ms = performance.now() - t; }
    this.times[near ? 'near' : 'far'].push(r.ms);
    return r;
  }

  /** Builds the whole town in its simple form, nearest cells first. */
  async start(at) {
    const [x, z] = this.plan.places.find(p => p.id === 'fountain').look, order = [...this.state].sort((a, b) => this.away(a, at) - this.away(b, at));
    await Promise.all(order.map(async s => {
      const r = await this.build(s.cell.id, false);
      if (r.solid) { s.far = this.put(r.solid, this.materials.surface, 'far'); s.far.layers.enable(MIRRORED); s.far.layers.enable(SIMPLE); if (this.away(s, {x, z}) < COURTYARD) s.far.layers.enable(COURT); }
      this.onSolids(s.cell, r.solids); this.onLamps(r.glows);
    }));
    this.onChange();
  }

  put(arrays, material, name) {
    const mesh = meshOf(arrays, material);
    Object.assign(mesh, {name, castShadow: true, receiveShadow: true}); mesh.updateMatrix(); mesh.updateMatrixWorld(true);
    this.root.add(mesh);
    return mesh;
  }

  /** Metres from a point to a cell; 0 inside. */
  away({cell: {box: [x0, z0, x1, z1]}}, {x, z}) { return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)); }

  /** Call every frame. Asks for at most one cell at a time, the nearest first. */
  update(at, seconds) {
    let best = null;
    for (const s of this.state) {
      if (!s.far) continue;
      const d = this.away(s, at);
      if (d < this.near) s.wants = true; else if (d > this.near + 24) s.wants = false;
      if (s.wants && !s.near && !s.asked && (!best || d < best.d)) best = {s, d};
      if (!s.wants && s.near && !this.blending.has(s)) this.blend(s, -1);
      if (s.wants && s.near && s.way === -1) this.blend(s, 1);
    }
    if (best && !this.asking) this.ask(best.s);
    for (const s of this.blending) {
      s.fade = Math.min(1, Math.max(0, s.fade + s.way * seconds / BLEND));
      s.near.solid.userData.fade = s.fade; s.far.userData.fade = -s.fade; // minus: the other half of the pixels
      if (s.fade === (s.way > 0 ? 1 : 0)) this.settle(s);
    }
  }

  async ask(s) {
    this.asking = s.asked = true;
    const r = await this.build(s.cell.id, true);
    this.asking = s.asked = false;
    if (!s.wants) return;
    s.near = {solid: this.put(r.solid, this.materials.fading, 'near'), cut: r.cut && this.put(r.cut, this.materials.cut, 'cut')};
    s.near.solid.layers.set(FULL);
    if (s.near.cut) Object.assign(s.near.cut, {castShadow: false, renderOrder: 2});
    s.fade = 0;
    this.blend(s, 1);
  }

  blend(s, way) {
    s.way = way;
    s.near.solid.material = s.far.material = this.materials.fading; s.far.layers.enable(0); s.near.solid.layers.enable(SIMPLE); // each throws the shadow for half of the time
    s.near.solid.userData.fade = s.fade; s.far.userData.fade = -s.fade;
    if (s.near.cut) s.near.cut.visible = way > 0;
    this.blending.add(s);
  }

  settle(s) {
    this.blending.delete(s);
    s.far.material = s.near.solid.material = this.materials.surface;
    if (s.way > 0) { s.far.layers.disable(0); s.near.solid.layers.disable(SIMPLE); this.onChange(s); return; } // the simple form stays for mirrors in the water and for wide shadows
    s.far.layers.enable(0);
    for (const m of [s.near.solid, s.near.cut]) if (m) { this.root.remove(m); m.geometry.dispose(); }
    s.near = null; s.way = 0;
    this.onChange(s);
  }

  /** Everything around a point at once, without blending: for pictures and when somebody is put to another place. */
  async arrive(at) {
    for (const s of this.state) s.wants = !!s.far && this.away(s, at) < this.near;
    for (const s of this.state) if (s.wants && !s.near) { while (this.asking) await new Promise(r => setTimeout(r, 5)); if (!s.near) await this.ask(s); }
    for (const s of this.state) if (s.wants && s.near && s.way === -1) this.blend(s, 1); // was just leaving
    for (const s of this.blending) { s.fade = s.way > 0 ? 1 : 0; this.settle(s); }
  }

  dispose() { for (const s of this.state) for (const m of [s.far, s.near?.solid, s.near?.cut]) m?.geometry.dispose(); this.worker?.terminate(); }
}

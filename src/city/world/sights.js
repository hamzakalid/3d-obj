// The buildings and places that exist only once: mosque, museum, Sky Tower, lighthouse, big wheel and others. Each is one mesh, simple from
// far away and full of detail near by; a worker builds them. What moves or shines in its own way (wheel, beam, water) has a mesh of its own.
import * as THREE from 'three/webgpu';
import {basinMaterial} from './sights/basin.js';
import {beamMaterial, haloMaterial, paintMaterial} from './sights/materials.js';
import {Lifts} from './sights/lifts.js';
import {Notices} from './sights/notice-text.js';
import {layDeck, sitesOf} from './sights/plans.js';
import {Telescopes} from './sights/telescopes.js';
import {Moving} from './sights/turning.js';
import {waterOf} from './sights/waterworks.js';
import {meshOf} from './surface-material.js';
import {COURT, MIRRORED} from './water.js';

const BLEND = .5; // seconds from simple to detailed

export class Sights {
  constructor(city, world) { Object.assign(this, {city, world, list: [], blending: new Set(), waiting: new Map(), asked: 0, busy: null}); this.root = new THREE.Group(); this.root.name = 'sights'; }

  async init() {
    const {city, world} = this, {maps, light, materials} = world, {scene, solids, seats, plan} = city;
    const water = waterOf(world);
    this.look = {water, pool: basinMaterial(water), paint: paintMaterial(maps, light), coats: paintMaterial(maps, light, ['#b8402c', '#1f6f7a', '#d9992e']), halo: haloMaterial(light), beam: beamMaterial(light)};
    this.worker = new Worker(new URL('./sights/sight-worker.js', import.meta.url), {type: 'module', name: 'sights'});
    this.worker.addEventListener('message', ({data: {key, made, error}}) => { if (error) console.error('city: sights', error); this.waiting.get(key)?.(made ?? null); this.waiting.delete(key); });
    this.list = (await Promise.all(sitesOf(layDeck(plan)).map(async site => {
      const made = await this.build(site, false); if (!made) return null; // one that cannot be built must not stop the others
      const s = {site, made, far: null, near: null, fade: 1, way: 0, wants: false};
      if (made.solid) { s.far = this.put(made.solid, materials.surface, `${site.id} far`); for (const l of [MIRRORED, COURT]) s.far.layers.enable(l); }
      made.solids.forEach(o => solids.add({...o, tag: o.tag ?? site.id})); made.seats.forEach(o => seats.add(o)); made.glows.forEach(g => world.lamps.add(...g)); if (made.light) s.halo = this.put(made.light, this.look.halo, `${site.id} light`, {cast: false, receive: false, order: 3});
      return s;
    }))).filter(Boolean);
    this.moving = new Moving(this); this.lifts = new Lifts(this); this.notices = new Notices(this); this.scopes = new Telescopes(this);
    scene.add(this.root);
    world.shadows.touch();
  }

  build(site, near) { const key = ++this.asked; return new Promise(done => { this.waiting.set(key, done); this.worker.postMessage({key, near, site}); }); }
  put(arrays, material, name, {cast = true, receive = true, order = 0} = {}) {
    const mesh = meshOf(arrays, material); Object.assign(mesh, {name, castShadow: cast, receiveShadow: receive, renderOrder: order}); mesh.updateMatrix(); mesh.updateMatrixWorld(true);
    this.root.add(mesh);
    return mesh;
  }

  site(id) { return this.list.find(s => s.site.id === id)?.site ?? null; }
  /** Where cabin i of the big wheel is at a time (city.clock.time): {at: {x, y, z} the middle of its floor, heading}. */
  cabin(i, time) { return this.wheel.cabin(i, time); }
  /** Which cabin is at the bottom. */
  lowest(time) { return this.wheel.lowest(time); }

  away({site: {at, middle = at, size, reach = size}}, p) { return Math.max(0, Math.hypot(middle[0] - p.x, middle[1] - p.z) - reach); }

  update(dt, viewer) {
    const {world, city} = this, near = city.level.near + 16, night = world.light.night.value > .02; let best = null;
    for (const s of this.list) {
      if (!s.far) continue;
      const d = this.away(s, viewer); if (s.halo) s.halo.visible = night && d < 240;
      if (d < near) s.wants = true; else if (d > near + 24) s.wants = false;
      if (s.wants && !s.near && !s.plain && !this.busy && (!best || d < best.d)) best = {s, d};
      if (!s.wants && s.near && s.way !== -1) this.blend(s, -1);
      if (s.wants && s.near && s.way === -1) this.blend(s, 1);
    }
    if (best) this.detail(best.s);
    for (const s of this.blending) {
      s.fade = Math.min(1, Math.max(0, s.fade + s.way * dt / BLEND)); s.near.solid.userData.fade = s.fade; s.far.userData.fade = -s.fade;
      if (s.fade === (s.way > 0 ? 1 : 0)) this.settle(s, world.materials);
    }
    this.moving?.update(city.clock.time, viewer); this.notices?.update(viewer);
  }

  /** Asks for a sight in full. */
  async detail(s) {
    this.busy = this.build(s.site, true).then(made => {
      this.busy = null;
      if (!made) { s.plain = true; return; } // it stays as simple as from far away, and nobody asks again
      if (!s.wants) return;
      const {materials} = this.world, {id} = s.site, extra = [];
      s.near = {solid: this.put(made.solid, materials.fading, `${id} near`), extra};
      if (made.cut) extra.push(this.put(made.cut, materials.cut, `${id} cut`, {cast: false, order: 2}));
      if (made.water) extra.push(this.put(made.water, this.look.pool, `${id} water`, {cast: false}));
      s.fade = 0; this.blend(s, 1);
    });
    return this.busy;
  }
  blend(s, way) {
    const {materials} = this.world;
    s.way = way; s.near.solid.material = s.far.material = materials.fading; s.far.layers.enable(0); s.near.solid.userData.fade = s.fade; s.far.userData.fade = -s.fade;
    for (const m of s.near.extra) m.visible = way > 0;
    this.blending.add(s);
  }
  settle(s, materials) {
    this.blending.delete(s); s.near.solid.material = s.far.material = materials.surface;
    if (s.way > 0) s.far.layers.disable(0); // stays for mirrors in the water
    else { for (const m of [s.near.solid, ...s.near.extra]) { this.root.remove(m); m.geometry.dispose(); } s.near = null; s.way = 0; }
    this.world.shadows.touch();
  }

  /** Everything around a place at once. */
  async arrive(at) {
    const near = this.city.level.near + 16;
    for (const s of this.list) s.wants = !!s.far && this.away(s, at) < near;
    for (const s of this.list) if (s.wants && !s.near && !s.plain) { while (this.busy) await this.busy; if (!s.near) await this.detail(s); }
    for (const s of this.blending) { s.fade = s.way > 0 ? 1 : 0; this.settle(s, this.world.materials); }
  }

  dispose() { this.moving?.dispose(); this.lifts?.dispose(); this.notices?.dispose(); this.scopes?.dispose(); this.worker?.terminate(); this.root.traverse(o => o.geometry?.dispose()); this.city.scene.remove(this.root); }
}

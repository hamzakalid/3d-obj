// The town that is seen: sky, light, houses, streets, water, and how the picture is made.
import * as THREE from 'three/webgpu';
import {LampLight} from './lamps.js';
import {loadLayers, loadPicture} from './pictures.js';
import {Picture} from './picture.js';
import {ringShadows} from './shadows.js';
import {paintSigns} from './signs.js';
import {Sky} from './sky.js';
import {cityLight, cutMaterial, surfaceMaterial} from './surface-material.js';
import {Town} from './town.js';
import {MIRRORED, water} from './water.js';

const V = new THREE.Vector3();

export class World {
  constructor(city) { Object.assign(this, {city, viewer: {position: new THREE.Vector3()}, light: cityLight(), ready: false, minute: -1}); }

  async init() {
    const {city} = this, {plan, scene, renderer, level, files} = city, at = name => new URL(name, files).href, side = level.textures, small = level.id === 'low';
    const note = what => city.tell('loading', what);
    note('pictures');
    const faces = [['Anybody', 'fonts/anybody.woff2'], ['Alexandria', 'fonts/alexandria-arabic.woff2']].map(([name, url]) => new FontFace(`City ${name}`, `url(${at(url)})`, {weight: '100 900'}));
    const [albedo, relief, rooms, noise] = await Promise.all([
      loadLayers(at('surfaces/albedo.webp'), {side}), loadLayers(at('surfaces/relief.webp'), {side, srgb: false}), loadLayers(at('surfaces/rooms.webp'), {side, repeat: false, anisotropy: 1}), loadPicture(at('surfaces/noise.webp')),
      ...faces.map(f => f.load().then(own => document.fonts.add(own), () => {}))
    ]);
    const signs = new THREE.CanvasTexture(paintSigns({latin: '"City Anybody", sans-serif', arabic: '"City Alexandria", sans-serif', size: small ? 1024 : 2048}));
    Object.assign(signs, {colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4, flipY: false});

    this.sky = new Sky(renderer, scene, this.light, {size: level.sky});
    this.hour = city.clock.hour;
    this.sky.set(this.hour, true);
    const maps = this.maps = {albedo, relief, rooms, signs, noise, sky: this.sky.target.texture};
    this.materials = {surface: surfaceMaterial(maps, this.light), fading: surfaceMaterial(maps, this.light, {fading: true}), cut: cutMaterial(maps)};
    this.lamps = new LampLight(plan.box, 1024);
    scene.add(this.lamps);
    this.shadows = ringShadows(this.sky.sun, this.viewer, level.shadows);

    note('streets');
    const worker = new Worker(new URL('./cell-worker.js', import.meta.url), {type: 'module', name: 'streets'}), start = {x: plan.spawn[0], z: plan.spawn[1]};
    this.town = new Town(plan, {
      materials: this.materials, near: level.near, worker, onLamps: glows => glows.forEach(g => this.lamps.add(...g)), onChange: () => this.shadows.touch(),
      onSolids: (cell, list) => list.forEach(s => city.solids.add(s))
    });
    scene.add(this.town.root);
    this.sea = water(4000, plan.sea, {noise, sky: maps.sky, mirror: level.mirror});
    scene.add(this.sea);
    if (this.sea.userData.target) scene.add(this.sea.userData.target);
    await this.town.start(start);
    for (const t of plan.things) if (t.kind.startsWith('lamp') || t.kind === 'walllamp') this.lamps.add(t.at[0], t.at[1], 13, [1, .74, .42], .75);
    this.lamps.done((x, z) => plan.land.height(x, z));

    // Sights and things put up what the first look needs; the rest of them comes in update().
    for (const [name, load] of [['sights', () => import('./sights.js').then(m => m.Sights)], ['things', () => import('./things.js').then(m => m.Things)]]) {
      try { const Part = await load(); this[name] = new Part(city, this); await this[name].init(start); } catch (error) { console.error(`city: ${name}`, error); this[name] = null; }
    }

    note('here');
    this.viewer.position.set(start.x, plan.ground(start.x, start.z), start.z);
    await this.town.arrive(start);
    this.frame();
    this.setHour();
    city.on('level', () => this.frame());
    this.ready = true;
  }

  /** The way from the scene to the finished picture, for the level now. */
  frame() {
    const {city} = this, {renderer, scene, camera, level} = city;
    this.picture?.dispose();
    this.picture = new Picture(renderer, scene, camera, level);
    if (this.town) this.town.near = level.near;
    if (this.light) this.picture.setNight(this.light.night.value);
  }

  setHour() {
    const {sky, lamps, light, picture, city} = this;
    this.hour = city.clock.hour;
    sky.set(this.hour);
    lamps.intensity = light.night.value * 1.25;
    picture?.setNight(light.night.value);
  }

  /** Builds everything around a place at once. */
  async arrive({x, z}) { this.viewer.position.set(x, this.city.plan.ground(x, z), z); await Promise.all([this.town.arrive(this.viewer.position), this.sights?.arrive?.(this.viewer.position), this.things?.arrive?.(this.viewer.position)]); this.shadows.touch(); }

  update(dt) {
    if (!this.ready) return;
    const {city, viewer} = this, {camera, play} = city, at = play?.at ?? camera.position;
    // The sharp shadows lie where one looks, a little ahead of the player.
    camera.getWorldDirection(V).setY(0).normalize();
    viewer.position.set(at.x, at.y, at.z).addScaledVector(V, play?.state === 'choose' ? 0 : 6);
    this.town.update(viewer.position, dt);
    if (Math.abs(city.clock.hour - this.hour) > .004) this.setHour();
    this.sights?.update(dt, viewer.position);
    this.things?.update(dt, viewer.position);
    this.shadows.update();
  }

  draw() { if (this.ready) this.picture.render(); }

  dispose() { this.sights?.dispose?.(); this.things?.dispose?.(); this.town?.dispose(); this.picture?.dispose(); }
}
export {MIRRORED};

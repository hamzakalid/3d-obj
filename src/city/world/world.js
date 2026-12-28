// The town that is seen: sky, light, houses, streets, water, and how the picture is made.
import * as THREE from 'three/webgpu';
import {float, pmremTexture, texture, uniform, vec3} from 'three/tsl';
import {LampLight} from './lamps.js';
import {loadLayers, loadPicture} from './pictures.js';
import {Picture} from './picture.js';
import {rain} from './rain.js';
import {ringShadows} from './shadows.js';
import {paintSigns} from './signs.js';
import {inset} from './house.js';
import {MAP, softShores} from './shores.js';
import {Skins} from './skins.js';
import {Sky} from './sky.js';
import {cityLight, cutMaterial, surfaceMaterial} from './surface-material.js';
import {FULL, SIMPLE, Town} from './town.js';
import {MIRRORED, water} from './water.js';

const V = new THREE.Vector3();

export class World {
  constructor(city) {
    Object.assign(this, {city, viewer: {position: new THREE.Vector3()}, light: cityLight(), ready: false});
    city.solids.ground = softShores(city.plan).ground;
  }

  async init() {
    const {city} = this, {plan, scene, renderer, level, files} = city, at = name => new URL(name, files).href, side = level.textures, small = level.id === 'low';
    const note = what => city.tell('loading', what);
    note('pictures');
    const faces = [['Anybody', 'fonts/anybody.woff2'], ['Alexandria', 'fonts/alexandria-arabic.woff2']].map(([name, url]) => new FontFace(`City ${name}`, `url(${at(url)})`, {weight: '100 900'}));
    const skins = this.skins = new Skins(renderer, {small: at('surfaces/surfaces-small.pak'), large: at('surfaces/surfaces.pak')});
    const [rooms, noise, things] = await Promise.all([
      loadLayers(at('surfaces/rooms.webp'), {side: small ? 512 : 768, repeat: false, anisotropy: 1}), loadPicture(at('surfaces/noise.webp')), loadPicture(at('surfaces/decals.webp'), {srgb: true}), skins.begin(),
      ...faces.map(f => f.load().then(own => document.fonts.add(own), () => {}))
    ]);
    const signs = new THREE.CanvasTexture(paintSigns({latin: '"City Anybody", sans-serif', arabic: '"City Alexandria", sans-serif', size: small ? 1024 : 2048}));
    Object.assign(signs, {colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4, flipY: false});

    this.sky = new Sky(renderer, scene, this.light, {size: level.sky});
    this.hour = city.clock.hour;
    this.sky.set(this.hour, true);
    const [x0, z0, x1, z1] = plan.box, wide = Math.max(x1 - x0, z1 - z0) + 2 * MAP.margin, blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
    const maps = this.maps = {albedo: skins.albedo, relief: skins.relief, rooms, signs, noise, things, sky: this.sky.target.texture, land: texture(blank), box: uniform(new THREE.Vector4(x0 - MAP.margin, z0 - MAP.margin, wide, wide)), sea: float(plan.sea), lake: float(plan.land.lakeLevel)};
    this.materials = {surface: surfaceMaterial(maps, this.light), fading: surfaceMaterial(maps, this.light, {fading: true}), cut: cutMaterial(maps)};
    this.lamps = new LampLight([x0 - 100, z0, x1, z1 + 95], 1100); // with the piers
    scene.add(this.lamps);
    this.shadows = ringShadows(this.sky.sun, this.viewer, level.shadows);
    this.shadows.rings.forEach((r, i) => r.shadow.camera.layers.enable(i ? SIMPLE : FULL)); city.camera.layers.enable(FULL);
    for (const o of [this.sky.dome, this.sky.sun, this.lamps]) o.layers.enable(MIRRORED);

    note('streets');
    const worker = new Worker(new URL('./cell-worker.js', import.meta.url), {type: 'module', name: 'streets'}), start = {x: plan.spawn[0], z: plan.spawn[1]};
    this.town = new Town(plan, {
      materials: this.materials, near: level.near, worker, onLamps: glows => glows.forEach(g => this.lamps.add(...g)), onChange: () => this.shadows.touch(),
      onSolids: (cell, list) => list.forEach(s => city.solids.add(s))
    });
    scene.add(this.town.root);
    this.town.map().then(({bytes, size}) => { const t = new THREE.DataTexture(bytes, size, size); Object.assign(t, {magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true}); maps.land.value = t; });
    this.fill();
    const amount = uniform(0);
    this.drops = rain(amount, pmremTexture(maps.sky, vec3(0, 1, 0), float(.8)).rgb.mul(.8).add(.02)); this.drops.userData.amount = amount;
    scene.add(this.drops);
    await this.town.start(start);
    for (const t of plan.things) if (t.kind.startsWith('lamp') || t.kind === 'walllamp') { // a bright pool below the lamp, and a wide faint one
      const [x, z] = t.at, big = t.kind === 'lamp', color = big ? [1, .82, .6] : [1, .74, .46]; this.lamps.add(x, z, big ? 8.5 : 6, color, .9); this.lamps.add(x, z, big ? 18 : 12, color, .42);
    }

    // Sights and things put up what the first look needs; the rest of them comes in update().
    for (const [name, load] of [['sights', () => import('./sights.js').then(m => m.Sights)], ['things', () => import('./things.js').then(m => m.Things)]]) {
      try { const Part = await load(); this[name] = new Part(city, this); await this[name].init(start); } catch (error) { console.error(`city: ${name}`, error); this[name] = null; }
    }

    this.lamps.done((x, z) => plan.land.height(x, z));
    note('here');
    this.viewer.position.set(start.x, plan.ground(start.x, start.z), start.z);
    await this.town.arrive(start);
    this.frame();
    this.setHour();
    this.warm();
    city.on('level', now => { this.shadows.tune(now.shadows); this.fill(); this.frame(); this.warm(); this.sharpen(); });
    this.ready = true;
    this.sharpen();
  }

  /** Rain, 0..1: weather(.6) lets it rain, weather.rain says how much. Wet streets stay wet a while. */
  weather = Object.assign(amount => { this.weather.rain = Math.min(1, Math.max(0, amount)); }, {rain: 0});

  /** Clouds come first, then drops, then puddles; it all goes in the same order. */
  soak(dt) {
    const {sky, light, weather: {rain: want}, drops} = this, go = (now, to, seconds) => now + Math.min(1, Math.max(-1, (to - now) * 1e3)) * Math.min(Math.abs(to - now), dt / seconds);
    const cloud = go(sky.cloud, want > 0 ? .4 + .6 * want : 0, 9), wet = light.wet.value;
    if (cloud !== sky.cloud) { sky.cloud = cloud; if (Math.abs(cloud - (this.clouded ?? 0)) > .04 || cloud === 0 || cloud === 1) { this.clouded = cloud; this.setHour(true); } }
    drops.userData.amount.value = go(drops.userData.amount.value, cloud >= .39 ? want : 0, 6); drops.visible = drops.userData.amount.value > .01;
    light.wet.value = go(wet, want > 0 ? .35 + .65 * want : 0, want > 0 ? 25 : 70);
  }

  /** Draws everything once, in view or not, so that no shader is missing at the first step or when a street comes near: one long moment now for many short ones later. */
  warm() {
    const {scene, camera} = this.city, {drops} = this, dry = !drops.visible, {solid} = this.town.state.find(s => s.near).near, fading = new THREE.Mesh(solid.geometry, this.materials.fading), hidden = [];
    Object.assign(fading, {castShadow: true, receiveShadow: true}); fading.userData.fade = 0;
    if (!this.ready) { // nobody has looked around yet, and things only bring what the camera sees
      camera.position.copy(this.viewer.position).y += 1.65;
      for (let turn = 0; turn < 4; turn++) { camera.rotation.set(0, turn * Math.PI / 2, 0); this.sights?.update(0, this.viewer.position); this.things?.update(0, this.viewer.position); }
      this.things?.arrive();
    }
    scene.add(fading); drops.visible = true;
    scene.traverse(o => { if (o.frustumCulled) { hidden.push(o); o.frustumCulled = false; } });
    this.shadows.touch(); this.shadows.update(); this.picture.render();
    hidden.forEach(o => { o.frustumCulled = true; });
    scene.remove(fading); drops.visible = !dry;
  }

  /** The pictures of the surfaces in the size that the level wants. */
  sharpen() { const {id, textures} = this.city.level; this.light.fine.value = id === 'low' ? 0 : 1; this.skins.sharpen(textures, id === 'middle' ? textures / 2 : textures, id === 'low' ? 2 : 4).catch(error => console.error('city: surfaces', error)); }

  /** Sea and lake, with or without houses mirrored in them. */
  fill() {
    const {maps, city: {plan, scene, level: {mirror}}} = this;
    if (this.waters?.mirror === mirror) return;
    for (const w of this.waters?.list ?? []) { scene.remove(w, w.userData.target ?? w); w.userData.reflector?.dispose(); w.geometry.dispose(); w.material.dispose(); }
    const sea = water(4000, plan.sea, {maps, mirror}), lake = water(inset(plan.lake, -3), plan.land.lakeLevel, {maps, mirror, waves: .35});
    this.waters = {mirror, list: [sea, lake]};
    for (const w of this.waters.list) scene.add(w, ...(w.userData.target ? [w.userData.target] : []));
  }

  /** Houses show in the water only while one is near it; elsewhere the second view of the town would be drawn for nothing. */
  mirrors({x, z}) {
    const {plan: {coast, land}} = this.city, {list: [sea, lake], mirror} = this.waters; if (!mirror) return;
    const near = (away, from) => Math.min(1, Math.max(0, (from - away) / 25)), shore = Math.min(...coast.map((b, i) => { const a = coast[(i || coast.length) - 1], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); }));
    lake.userData.mirror.value = near(-land.toLake(x, z), 70); sea.userData.mirror.value = near(shore, 95) * (1 - lake.userData.mirror.value);
  }

  /** The way from the scene to the finished picture, for the level now. */
  frame() {
    const {city} = this, {renderer, scene, camera, level} = city;
    this.picture?.dispose();
    this.picture = new Picture(renderer, scene, camera, level);
    if (this.town) this.town.near = level.near;
    if (this.light) this.picture.setNight(this.light.night.value);
  }

  setHour(force = false) {
    const {sky, lamps, light, picture, city} = this;
    this.hour = city.clock.hour;
    sky.set(this.hour, force);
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
    this.mirrors(viewer.position);
    if (Math.abs(city.clock.hour - this.hour) > .004) this.setHour();
    if (this.weather.rain || this.light.wet.value || this.sky.cloud) this.soak(dt);
    this.sights?.update(dt, viewer.position);
    this.things?.update(dt, viewer.position);
    this.shadows.update();
  }

  draw() { if (this.ready) this.picture.render(); }

  dispose() { this.skins?.dispose(); this.sights?.dispose?.(); this.things?.dispose?.(); this.town?.dispose(); this.picture?.dispose(); }
}
export {MIRRORED};

// The town that is seen: sky, light, houses, streets, water, and how the picture is made.
import * as THREE from 'three/webgpu';
import {float, pmremTexture, texture, uniform, vec3} from 'three/tsl';
import {Contact} from './contact.js';
import {LampLight} from './lamps.js';
import {loadLayers, loadPicture} from './pictures.js';
import {Picture} from './picture.js';
import {rain} from './rain.js';
import {ringShadows} from './shadows.js';
import {paintSigns} from './signs.js';
import {inset} from './house.js';
import {MAP, bedBox, softShores} from './shores.js';
import {Skins} from './skins.js';
import {Sky} from './sky.js';
import {amongHouses, cityLight, cutMaterial, surfaceMaterial} from './surface-material.js';
import {FULL, SIMPLE, Town} from './town.js';
import {COURT, MIRRORED, lampsInWater, water} from './water.js';

const V = new THREE.Vector3();
const FIRST = 15.3; // o'clock: whoever comes is seen in the sun while choosing, whatever the hour of the town

export class World {
  constructor(city) {
    Object.assign(this, {city, viewer: {position: new THREE.Vector3()}, light: cityLight(), ready: false, eye: {now: 0, shade: 0, wait: 0}});
    city.solids.ground = softShores(city.plan).ground;
  }

  async init() {
    const {city} = this, {plan, scene, renderer, level, files} = city, at = name => new URL(name, files).href, side = level.textures, small = level.id === 'low';
    const note = what => city.tell('loading', what);
    note('pictures');
    const faces = [['Anybody', 'fonts/anybody.woff2'], ['Alexandria', 'fonts/alexandria-arabic.woff2']].map(([name, url]) => new FontFace(`City ${name}`, `url(${at(url)})`, {weight: '100 900'}));
    const skins = this.skins = new Skins(renderer, {small: at('surfaces/surfaces-small.pak'), middle: at('surfaces/surfaces-256.pak'), large: at('surfaces/surfaces.pak')});
    const [rooms, noise, things] = await Promise.all([
      loadLayers(at('surfaces/rooms.webp'), {side: level.id === 'high' ? 512 : 256, repeat: false, anisotropy: 1}), loadPicture(at('surfaces/noise.webp')), loadPicture(at('surfaces/decals.webp'), {srgb: true}), skins.begin(),
      ...faces.map(f => f.load().then(own => document.fonts.add(own), () => {}))
    ]);
    const signs = new THREE.CanvasTexture(paintSigns({latin: '"City Anybody", sans-serif', arabic: '"City Alexandria", sans-serif', size: small ? 1024 : 2048}));
    Object.assign(signs, {colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4, flipY: false});

    this.sky = new Sky(renderer, scene, this.light, {size: level.sky});
    city.clock.first = FIRST; city.on('state', ({state}) => { if (state !== 'choose') city.clock.join(); });
    this.hour = city.clock.hour;
    this.sky.set(this.hour, true);
    const [x0, z0, x1, z1] = plan.box, wide = Math.max(x1 - x0, z1 - z0) + 2 * MAP.margin, one = bytes => { const t = new THREE.DataTexture(new Uint8Array(bytes), 1, 1); t.needsUpdate = true; return t; }, bed = bedBox(plan);
    const maps = this.maps = {albedo: skins.albedo, relief: skins.relief, rooms, signs, noise, things, sky: this.sky.target.texture, land: texture(one([0, 0, 0, 255])), bed: texture(one([0, 0, 255, 0])), bedBox: uniform(new THREE.Vector3(bed.left, bed.top, bed.side)), fill: this.sky.fill, skylight: this.sky.skylight, box: uniform(new THREE.Vector4(x0 - MAP.margin, z0 - MAP.margin, wide, wide)), sea: float(plan.sea), lake: float(plan.land.lakeLevel)};
    scene.environmentNode = amongHouses(scene.environmentNode, maps);
    this.materials = {surface: surfaceMaterial(maps, this.light), fading: surfaceMaterial(maps, this.light, {fading: true}), cut: cutMaterial(maps)};
    this.lamps = new LampLight([x0 - 100, z0, x1, z1 + 95], 1100, small ? [2, 1] : [4, 2]); // with the piers
    this.lamps.color.setRGB(.95, 1.02, 1.2); // together they would paint the town orange
    scene.add(this.lamps);
    this.shadows = ringShadows(this.sky.sun, this.viewer, level.shadows);
    this.shadows.rings.forEach((r, i) => r.shadow.camera.layers.enable(i ? SIMPLE : FULL)); city.camera.layers.enable(FULL);
    for (const o of [this.sky.dome, this.sky.sun, this.lamps]) for (const l of [MIRRORED, COURT]) o.layers.enable(l);

    note('streets');
    const worker = new Worker(new URL('./cell-worker.js', import.meta.url), {type: 'module', name: 'streets'}), start = {x: plan.spawn[0], z: plan.spawn[1]};
    this.town = new Town(plan, {
      materials: this.materials, near: level.near, worker, onLamps: glows => glows.forEach(g => this.lamps.add(...g)), onChange: () => this.shadows.touch(),
      onSolids: (cell, list) => list.forEach(s => city.solids.add(s))
    });
    scene.add(this.town.root);
    this.town.map().then(({bytes, size}) => { const t = new THREE.DataTexture(bytes, size, size); Object.assign(t, {magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true, onUpdate: () => { t.image.data = null; }}); maps.land.value = t; });
    this.fill();
    const amount = uniform(0);
    this.drops = rain(amount, pmremTexture(maps.sky, vec3(0, 1, 0), float(.8)).rgb.mul(.8).add(.02), place => this.lamps.glow(place)); this.drops.userData.amount = amount;
    scene.add(this.drops);
    await this.town.start(start);
    this.town.bed().then(({bytes, size}) => { const t = new THREE.DataTexture(bytes, size, size); Object.assign(t, {magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true, onUpdate: () => { t.image.data = null; }}); maps.bed.value = t; });
    for (const t of plan.things) if (t.kind.startsWith('lamp') || t.kind === 'walllamp') { // a bright pool below the lamp, and a wide faint one
      const [x, z] = t.at, big = t.kind === 'lamp', color = big ? [1, .82, .6] : [1, .74, .46]; this.lamps.hang(x, plan.ground(x, z) + (big ? 6.8 : t.kind === 'walllamp' ? 2.7 : 3.4), z, big ? 8.5 : 6, color);
    }

    { const [x, z] = plan.things.find(t => t.kind === 'fountain').at; this.lamps.add(x, z, 46, [1, .86, .68], .34); this.lamps.add(x, z, 11, [.72, .95, 1], .55); } // the square is wide and has its lamps along the edge: the fountain lights the middle

    // Sights and things put up what the first look needs; the rest of them comes in update().
    for (const [name, load] of [['sights', () => import('./sights.js').then(m => m.Sights)], ['things', () => import('./things.js').then(m => m.Things)]]) {
      try { const Part = await load(); this[name] = new Part(city, this); await this[name].init(start); } catch (error) { console.error(`city: ${name}`, error); this[name] = null; }
    }

    this.contact = new Contact(city, this);
    this.lamps.done((x, z) => plan.land.height(x, z));
    this.glints = lampsInWater(plan.things.filter(t => t.kind === 'lamp' || t.kind === 'lampold').map(({kind, at: [x, z]}) => [x, plan.ground(x, z) + (kind === 'lamp' ? 7 : 3.5), z, +(kind !== 'lamp')]), this.light); scene.add(this.glints);
    note('here');
    this.viewer.position.set(start.x, plan.ground(start.x, start.z), start.z);
    await this.town.arrive(start);
    this.frame();
    this.setHour(true); // the clouds that give the light have their place only after the first picture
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

  /** Sea and lake, with or without houses mirrored in them and things seen through them. */
  fill() {
    const {maps, city: {plan, scene, level: {mirror}}} = this;
    if (this.waters?.mirror === mirror) return;
    for (const w of this.waters?.list ?? []) { scene.remove(w, w.userData.target ?? w); w.userData.reflector?.dispose(); w.geometry.dispose(); w.material.dispose(); }
    maps.below?.forEach(t => t.dispose()); maps.below = null;
    const {light} = this, sea = water('sea', plan.sea, {maps, light, mirror, fine: mirror}), lake = water(inset(plan.lake, -3), plan.land.lakeLevel, {maps, light, mirror, fine: mirror});
    this.waters = {mirror, list: [sea, lake]};
    for (const w of this.waters.list) scene.add(w, ...(w.userData.target ? [w.userData.target] : []));
  }

  /** Houses show in the water, and what lies in it is seen, only while one is near it; elsewhere the second view of the town and the copies would be made for nothing. Of two waters only one has them. */
  mirrors({x, z}) {
    const {plan: {coast, land}} = this.city, {list: [sea, lake], mirror} = this.waters; sea.userData.follow(this.city.camera.position); this.glints.visible = mirror && this.light.night.value > .02; if (!mirror) return;
    const near = (away, from) => Math.min(1, Math.max(0, (from - away) / 25)), shore = Math.min(...coast.map((b, i) => { const a = coast[(i || coast.length) - 1], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); }));
    const l = 2 * near(-land.toLake(x, z), 70); lake.userData.mirror.value = Math.max(0, l - 1); sea.userData.mirror.value = near(shore, 95) * Math.max(0, 1 - l); // first the one fades, then the other comes
    for (const {userData: {clear, mirror}} of [sea, lake]) clear.value = mirror.value;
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
    lamps.intensity = light.night.value * 1.5; lamps.power.value.copy(lamps.color).multiplyScalar(lamps.intensity);
    picture?.setNight(light.night.value);
  }

  /** Builds everything around a place at once. */
  async arrive({x, z}) { this.viewer.position.set(x, this.city.plan.ground(x, z), z); await Promise.all([this.town.arrive(this.viewer.position), this.sights?.arrive?.(this.viewer.position), this.things?.arrive?.(this.viewer.position)]); this.things?.arrive?.(this.viewer.position); this.shadows.touch(); } // things once more: the camera only jumps now, and nothing shall fade in then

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
    this.contact.update();
    if (this.light.night.value > 0) this.lamps.near(camera.position, city.traffic?.fleet?.list);
    this.shadows.update();
    this.look(dt);
  }

  /** Eyes get used to the light: whoever steps into the shade of a house sees more there after a second or two, and the sunny side is brighter for it. */
  look(dt) {
    const {city, sky, eye} = this, {camera: {position: p}} = city;
    if ((eye.wait -= dt) <= 0) { eye.wait = .3; eye.shade = sky.elevation > 3 && city.solids.ray(p, V.copy(sky.toSun.value).multiplyScalar(70).add(p), .05) < 1 ? 1 : 0; }
    eye.now += (eye.shade - eye.now) * (dt > .5 ? 1 : Math.min(1, dt / 1.4));
    city.renderer.toneMappingExposure = sky.exposure * (1 + .22 * eye.now * Math.min(1, Math.max(0, (sky.elevation - 3) / 10)));
  }

  draw() { if (this.ready) this.picture.render(); }

  dispose() { this.contact?.dispose(); this.skins?.dispose(); this.sights?.dispose?.(); this.things?.dispose?.(); this.town?.dispose(); this.picture?.dispose(); }
}
export {MIRRORED};

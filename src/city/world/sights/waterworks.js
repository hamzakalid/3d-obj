// The water of the fountain, all of it together: pool, rings, jets, sheets, drops; how much of it is drawn at which level and how far away.
import * as THREE from 'three/webgpu';
import {uniform} from 'three/tsl';
import {meshOf} from '../surface-material.js';
import {waveMaps} from '../waves.js';
import {Rings, poolWater, wetSkin} from './basin.js';
import {POOL} from './fountain.js';
import {curtains, drops, mist, rods} from './spray.js';

const LEVELS = {
  low: {grid: 256, drops: 3600, mist: 0, layers: 2, rod: {rows: 30, sides: 6}, sheet: {rows: 8, sides: 60}},
  middle: {grid: 384, drops: 11000, mist: 26, layers: 3, rod: {rows: 70, sides: 9}, sheet: {rows: 14, sides: 120}},
  high: {grid: 384, drops: 16000, mist: 40, layers: 4, rod: {rows: 90, sides: 12}, sheet: {rows: 18, sides: 180}}
};
const SEEN = 110, MOVES = 45, MIRRORS = 32; // metres: drawn at all; rings are worked out; houses are mirrored
const STEP = 1 / 60, HIGH = [2, 3.2, 4.4]; // seconds; metres over the ground, all above whoever sits or stands there

/** What all water of the sights shares: one clock, the pictures of waves, sky and light. */
export function waterOf({maps, light, sky}) { return {maps, light, sky, waves: waveMaps(), clock: uniform(0), rain: uniform(0), sunny: uniform(new THREE.Color())}; }

export class Waterworks {
  constructor(sights, {site, made}) {
    const {city, look: {water}} = this.sights = sights, {at: [x, z], y} = site;
    this.site = site; this.of = {...water, at: [x, y, z]}; this.sunlit = 1; this.asked = 0;
    this.wet = meshOf(made.parts.wet, wetSkin(this.of)); Object.assign(this.wet, {name: 'wet stone', receiveShadow: true, renderOrder: 2}); this.wet.position.set(x, y, z); this.wet.updateMatrix(); sights.root.add(this.wet); this.fill();
    this.off = city.on('level', () => this.fill());
  }

  /** Everything new for the level now. */
  fill() {
    const {city, root} = this.sights, {id, mirror} = city.level, how = LEVELS[id] ?? LEVELS.middle; if (this.level === id) return;
    this.empty(); this.level = id;
    this.rings = new Rings(city.renderer, this.of.waves, this.of.clock, how.grid);
    this.pool = poolWater({...this.of, rings: this.rings}, {mirror, layers: how.layers});
    this.air = [rods(this.of, how.rod), curtains(this.of, how.sheet), drops(this.of, how.drops), ...(how.mist ? [mist(this.of, how.mist)] : [])];
    root.add(this.pool, ...(this.pool.userData.target ? [this.pool.userData.target] : []), ...this.air);
    this.first = 180; // steps still to be made up: the pool shall not lie there as a mirror until its rings have spread
  }
  empty() {
    if (!this.pool) return;
    const {root} = this.sights; root.remove(this.pool, ...this.air, this.pool.userData.target ?? this.pool); this.pool.userData.reflector?.dispose(); this.rings.dispose();
    for (const m of [this.pool, ...this.air]) { m.geometry.dispose(); m.material.dispose(); }
  }

  /** time: seconds that all players share; d: metres to the fountain. */
  update(time, d) {
    const {of, pool, air, sights: {city, world}} = this, dt = Math.min(.1, Math.max(0, time - (this.time ?? time))), seen = d < SEEN; this.time = time;
    for (const m of [pool, ...air]) m.visible = seen; this.wet.visible = d < 40;
    if (!seen) return;
    of.clock.value = time % 3600; of.rain.value = world.weather?.rain ?? 0;
    // Houses put it in the shade, the low sheets before the tops of the jets: asked now and then with three rays towards the sun.
    if ((this.asked -= dt) <= 0) { const [x, y, z] = of.at, s = world.sky?.direction ?? {x: 0, y: 1, z: 0}, sees = h => (city.solids.ray({x, y: y + h, z}, {x: x + s.x * 160, y: y + h + s.y * 160, z: z + s.z * 160}) >= 1 ? 1 / 3 : 0); this.asked = .7; this.goal = s.y > .02 ? sees(HIGH[0]) + sees(HIGH[1]) + sees(HIGH[2]) : 0; if (this.first) this.sunlit = this.goal; }
    this.sunlit += (this.goal - this.sunlit) * Math.min(1, dt * 1.5);
    const {color, intensity} = world.sky.sun; of.sunny.value.copy(color).multiplyScalar(intensity * this.sunlit);
    const other = Math.max(0, ...(world.waters?.list ?? []).map(w => w.userData.mirror?.value ?? 0)); // never two second views of the town
    if (pool.userData.mirror) pool.userData.mirror.value = Math.min(1, Math.max(0, (MIRRORS - d) / 8)) * (other > .01 ? 0 : 1);
    if (d < MOVES && dt || this.first) this.flow(dt);
  }

  flow(dt) {
    const {rings, of: {at: [x, , z]}, sights: {city, world}} = this, rain = world.weather?.rain ?? 0;
    // Whoever wades through it makes waves, too.
    const me = city.play?.at, dx = me ? me.x - x : 9, dz = me ? me.z - z : 9; if (Math.hypot(dx, dz) < POOL.R - .1 && me.y < this.site.y + .6) { const [a, b] = this.last ?? [dx, dz], go = Math.hypot(dx - a, dz - b) / Math.max(dt, .01); if (go > .2) rings.poke(dx, dz, .13, Math.min(go, 3) * -5); this.last = [dx, dz]; }
    const late = Math.min(this.first, 6), n = late || Math.min(3, Math.max(1, Math.round(dt / STEP))), step = late ? STEP : Math.min(dt / n, 1 / 40); this.first -= late; // a few a frame, so that no frame stalls
    for (let i = 0; i < n; i++) { if (rain && Math.random() < rain) for (let k = 0; k < 2; k++) { const a = Math.random() * 2 * Math.PI, r = Math.sqrt(Math.random()) * POOL.R; rings.poke(Math.sin(a) * r, Math.cos(a) * r, .045, -14); } rings.step(step); }
  }

  dispose() { this.off?.(); this.empty(); this.sights.root.remove(this.wet); this.wet.geometry.dispose(); this.wet.material.dispose(); }
}

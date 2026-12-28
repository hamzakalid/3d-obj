// The small life of the town: pigeons, gulls, boats far out, leaves, smoke, butterflies. Nothing here is needed for the game: what is far away is not moved and not drawn.
import {birdMesh, PER_BIRD, SHADE_LAYER} from './bird.js';
import {Boats} from './boats.js';
import {blots} from './blots.js';
import {floorOf} from './floor.js';
import {Flock, soar} from './flock.js';
import {Flutter} from './flutter.js';
import {Smoke} from './smoke.js';
import {wind} from '../sound/places.js';

/** Where pigeons live, by the names of plan.places: metres from there, metres they walk about, how many of them at the middle level. */
const SQUARES = [['fountain', 11, -14, 8, 15], ['fountain', -20, -26, 6, 9], ['market', 6, 8, 6, 12], ['mosque', 0, 0, 7, 12], ['lake', 6, -10, 7, 9], ['museum', -8, 4, 8, 11], ['wheel', -22, -14, 8, 9], ['harbour', 4, -30, 6, 9]];
/** Gulls that stand about: on the sand, on the mole, on the quay; [x, z, metres they walk about, how many, the middle of their circles x, z]. */
const SHORE = [[70, 352, 16, 7, 78, 405], [-120, 344, 16, 6, -115, 395], [-474, 343, 3.6, 4, -470, 290], [262, 356, 14, 5, 262, 410]];
/** Gulls in the wind: middle, radius, metres above the sea. */
const RINGS = [[-478, 96, 22, 17], [-486, -10, 27, 21], [-500, 215, 30, 19], [-476, 60, 16, 14.5], [-560, 330, 34, 27], [150, 432, 26, 15], [238, 446, 21, 13], [40, 418, 32, 18], [-70, 412, 28, 16], [-190, 424, 36, 22], [330, 440, 30, 20], [100, 470, 40, 25]];
const MANY = {low: .6, middle: 1, high: 1.35}, AWAKE = 85, SEEN = 130, FROM = 6, TO = 19.6;

export class Life {
  /** places: what is where, sound/places.js. */
  constructor(city, places) { Object.assign(this, {city, places, flocks: [], pigeons: null, gulls: null, threats: []}); }

  async init() {
    const {city} = this, {plan, solids, scene, level, world} = city, many = MANY[level?.id] ?? 1;
    if (!world?.shadows) return; // a town that is not shown has no birds
    const floor = this.floor = floorOf((x, z) => solids.ground(x, z)), dry = (x, z) => floor(x, z) > plan.sea + .12 && !(plan.land.toLake(x, z) > -1), stands = (x, z) => !solids.near(x - .22, z - .22, x + .22, z + .22, s => s.to > floor(x, z) + .06);
    const spots = [
      ...SQUARES.map(([id, dx, dz, reach, count]) => { const {at: [x, z]} = plan.places.find(p => p.id === id); return {kind: 'pigeon', at: [x + dx, z + dz], reach, count, free: (px, pz) => !plan.onRoad(px, pz)?.drive && dry(px, pz) && stands(px, pz)}; }),
      ...SHORE.map(([x, z, reach, count, ox, oz]) => ({kind: 'gull', at: [x, z], over: [ox, oz], reach, count, free: (px, pz) => dry(px, pz) && stands(px, pz)}))
    ];
    this.flocks = spots.map(s => ({...s, count: Math.max(3, Math.round(s.count * many)), flock: null, floor, clear: (a, b) => solids.ray(a, b, .3) >= 1}));
    this.pigeons = birdMesh('pigeon', 72); this.gulls = birdMesh('gull', 40); this.spots = blots(112);
    this.rings = RINGS.map(([x, z, round, high], i) => ({at: [x, z], round, high: plan.sea + high, turn: i % 3 ? 1 : -1, phase: i * 2.4, bird: {size: .95 + (i * .37 % 1) * .14, plumage: i * 5 % 16}}));
    for (const m of [this.pigeons, this.gulls]) scene.add(m, m.shade);
    world.shadows.rings[0].shadow.camera.layers.enable(SHADE_LAYER);
    this.boats = new Boats(city, world.light.night);
    this.flutter = new Flutter(city, this.places, floor, many); this.smoke = new Smoke(city, level?.id === 'low' ? 3 : 5);
    scene.add(this.spots, this.boats.group, this.flutter.mesh, this.smoke.mesh);
  }

  /** Are the birds up? */
  day() { const {hour} = this.city.clock; return hour > FROM && hour < TO; }

  /** Everybody who could frighten a bird, within `reach` metres. */
  crowd(at, reach) {
    const {city: {play, people, traffic}, threats} = this; let n = 0;
    const add = (x, y, z, speed) => { if (Math.abs(x - at.x) > reach || Math.abs(z - at.z) > reach) return; const t = threats[n] ??= {}; t.x = x; t.y = y; t.z = z; t.speed = speed; n++; };
    if (play?.state === 'walk') add(play.at.x, play.at.y, play.at.z, Math.abs(people?.me?.mover?.speed ?? 0));
    for (const p of people?.crowd?.people ?? []) if (!p.hidden) add(p.x, p.y, p.z, Math.abs(p.mover?.speed ?? 1));
    for (const c of traffic?.moving ?? []) if (!c.off) add(c.x, c.y ?? at.y, c.z, Math.abs(c.speed ?? 0));
    threats.length = n;
    return threats;
  }

  update(dt) {
    const {city, flocks, pigeons, gulls, spots} = this, {clock, camera, play} = city, at = play?.at ?? camera.position, day = this.day(), t = clock.time, eye = camera.position;
    if (!pigeons) return;
    let doves = 0, whites = 0, dark = 0;
    const put = (mesh, k, b) => { mesh.birds.set([b.x, b.y, b.z, b.heading, b.spread, b.beat % (Math.PI * 2), b.peck, b.stride % (Math.PI * 200), b.pitch, b.roll, b.size, b.plumage + Math.min(.99, b.amp / 2)], k * PER_BIRD); };
    for (const f of flocks) {
      const far = Math.hypot(f.at[0] - at.x, f.at[1] - at.z);
      if (far > AWAKE + (f.flock ? 25 : 0)) { f.flock = null; continue; }
      if (!f.flock) { if (!city.world?.ready) continue; f.level = f.floor(...f.at); f.flock = new Flock({...f, active: day}); f.flock.onRise = b => this.startled(b, f); }
      f.flock.update(Math.min(dt, .1), far < 60 ? this.crowd({x: f.at[0], y: at.y, z: f.at[1]}, f.reach + 14) : [], day);
      const mesh = f.kind === 'gull' ? gulls : pigeons;
      for (const b of f.flock.birds) {
        if (b.state === 'gone' || (mesh === gulls ? whites >= 40 : doves >= 72)) continue;
        put(mesh, mesh === gulls ? whites++ : doves++, b);
        const floor = b.y < f.level + .8 || b.spread < .5 ? f.floor(b.x, b.z) : -99, near = 1 - (b.y - floor) / .7;
        if (near > 0) spots.put(dark++, b.x, floor + .006, b.z, (f.kind === 'gull' ? .24 : .155) * b.size * (1.6 - .6 * near), .62 * near);
      }
    }
    if (clock.hour > FROM - .7 && clock.hour < TO + .6) for (const r of this.rings) if (Math.hypot(r.at[0] - eye.x, r.at[1] - eye.z) < SEEN * 3.2 && whites < 40) put(gulls, whites++, soar(r, t, dt, r.bird));
    pigeons.show(doves); gulls.show(whites); spots.show(dark);
    const blows = wind(t); this.boats.update(eye); this.flutter.update(dt, at, eye, blows, city.world.weather?.rain); this.smoke.update(dt, eye, blows);
  }

  /** Wings are heard when a flock goes up, once and not for every bird. */
  startled(b, f) {
    const now = performance.now(); if (now - (f.heard ?? 0) < 700) return; f.heard = now;
    this.city.tell('sound', {id: 'wings', at: [b.x, b.y + .4, b.z], volume: f.kind === 'gull' ? .6 : 1});
  }

  /** One of the gulls near by, for its call. */
  gull() {
    const {x, z} = this.city.camera.position, near = (this.rings ?? []).filter(r => Math.hypot(r.at[0] - x, r.at[1] - z) < 170 && r.bird.x !== undefined);
    return near.length ? near[Math.floor(Math.random() * near.length)].bird : null;
  }

  dispose() { for (const part of [this.boats, this.flutter, this.smoke]) part?.dispose(); for (const m of [this.pigeons, this.gulls, this.spots]) if (m) { m.removeFromParent(); m.shade?.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } }
}

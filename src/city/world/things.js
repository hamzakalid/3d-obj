// Trees, lamps, benches, stalls, boats and everything else that stands about, from plan.things and plan.hedges.
import {uniform} from 'three/tsl';
import {lights, mayWalk} from '../plan/lanes.js';
import {Herd} from './things/herd.js';
import {kindsOf} from './things/kinds.js';
import {Lawn} from './things/lawn.js';
import {load} from './things/load.js';
import {placeAll} from './things/place.js';

const STATES = {stop: 0, soon: 1, go: 2}, TUFTS = {low: 0, middle: 22, high: 32}; // metres around the viewer
const LIT = {stall: .8, stall_teal: .8, kiosk: .7}; // what has lamps of its own

export class Things {
  constructor(city, world) { Object.assign(this, {city, world}); }

  async init() {
    const {city, world} = this, {plan, scene, level} = city;
    const {models, maps} = await load(name => new URL(name, city.files).href, {side: level.id === 'high' ? 1024 : 512});
    const placed = placeAll(plan, models, city.solids.ground), {kinds, pictures, numbers} = kindsOf(models, maps, world);
    for (const s of placed.solids) city.solids.add(s);
    for (const s of placed.seats) city.seats.add(s);
    for (const i of placed.items) if (LIT[i.model]) world.lamps.add(i.x, i.z, 6.5, [1, .76, .46], LIT[i.model]);
    this.numbers = numbers; this.lights = placed.lights.map(l => ({...l, index: placed.items.indexOf(l.item)}));
    this.herd = new Herd(placed.items, kinds, models, pictures);
    this.tufts = uniform(0);
    this.lawn = new Lawn(plan, city.solids, models, maps, numbers, this.tufts, world.maps.albedo);
    scene.add(this.herd.root, this.lawn.root);
  }

  /** Puts the levels right around a place without fading. */
  async arrive() { this.atOnce = true; }

  update(dt, at) {
    const {city, world, herd, numbers} = this, {camera, level} = city;
    this.signals();
    camera.updateMatrixWorld();
    const atOnce = this.atOnce ?? true;
    this.atOnce = false;
    herd.update(dt, camera, level.things, atOnce);
    numbers.now.value = herd.now;
    this.tufts.value = TUFTS[level.id]; this.lawn.update(camera.position, atOnce);
    if (level.mirror) herd.mirror();
    herd.shade(world.shadows, at);
  }

  /** Traffic lights show what cars and walkers go by. */
  signals() {
    const {plan, clock} = this.city, {time} = clock;
    if (Math.abs(time - (this.asked ?? 0)) < .1) return;
    this.asked = time;
    const now = new Map();
    for (const l of this.lights) {
      const key = `${l.junction}/${l.group}`, junction = plan.junctions[l.junction];
      if (!now.has(key)) now.set(key, STATES[lights(junction, time)[l.group]] + (mayWalk(plan.crossings[l.crossing], junction, time) ? 4 : 0));
      if (l.state !== now.get(key)) this.herd.tell(l.index, l.state = now.get(key));
    }
  }

  dispose() { this.herd?.dispose(); this.lawn?.dispose(); }
}

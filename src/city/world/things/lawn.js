// Tufts of grass, daisies and dry grass around whoever walks over a lawn or through the wild land outside the town. Each has its place
// for good; at the edge of the circle they are too small to be seen, so that none of them ever appears or vanishes.
import * as THREE from 'three/webgpu';
import {mulberry32} from '../../../engine/body.js';
import {Grid, inside, nearest} from '../../plan/flat.js';
import {S} from '../looks.js';
import {NORTH} from '../shores.js';
import {plantMaterial} from './materials.js';
import {Flock} from './herd.js';

const CELL = 6, WORDS = 12, LAWNS = new Set(['flats', 'terrace', 'houses', 'park']), KINDS = ['grass_tuft', 'flowers', 'dry_grass'];
const keyOf = (i, j) => i * 4096 + j;

export class Lawn {
  /** reach: metres around the viewer, as a uniform. ground: texture node of the town's skins. */
  constructor(plan, solids, models, maps, numbers, reach, ground) {
    Object.assign(this, {plan, solids, reach, root: new THREE.Group(), cells: new Map(), here: null, next: [], around: [], blocks: new Grid(32), paths: new Grid(16)});
    const box = (points, more) => { const xs = points.map(p => p[0]), zs = points.map(p => p[1]); return [Math.min(...xs) - more, Math.min(...zs) - more, Math.max(...xs) + more, Math.max(...zs) + more]; };
    for (const b of plan.blocks) this.blocks.add(b.box, b);
    const path = (line, half) => { for (let i = 1; i < line.length; i++) this.paths.add(box([line[i - 1], line[i]], half + .4), {a: line[i - 1], b: line[i], half}); };
    for (const p of plan.paths) path(p.line, p.half);
    path(plan.coastPath, 1.2);
    for (const e of plan.walks.edges) if (e.kind === 'path') path(e.line, e.half + .1);
    const corners = plan.coastRing; // where the promenade ends and the wild land begins, as in ground.js
    this.south = Math.min(corners.reduce((a, p) => (p[0] - p[1] < a[0] - a[1] ? p : a))[1], corners.reduce((a, p) => (p[0] + p[1] > a[0] + a[1] ? p : a))[1]) - 6;
    const material = plantMaterial(maps, numbers, {sway: .06, inside: .25, lawn: {reach, ground}});
    this.flocks = KINDS.map(name => { const {attributes, solid} = models[name].levels[name === 'flowers' ? 'near' : 'mid'], f = new Flock(attributes, solid, material, name === 'flowers' ? 900 : 9000, name); this.root.add(f.mesh); return f; });
    this.root.name = 'lawn';
  }

  /** What holds for every place in a cell, so that it is asked once and not for each blade: the outlines of lake, town and blocks are long. */
  known(i, j) {
    const {plan} = this, x = (i + .5) * CELL, z = (j + .5) * CELL, p = [x, z], round = CELL * .7072, lake = plan.land.toLake(x, z);
    const edge = poly => { let far = Infinity; for (let k = 0; k < poly.length; k++) far = Math.min(far, nearest(p, poly[k], poly[(k + 1) % poly.length]).far); return far; };
    const town = edge(plan.coastRing) > round ? inside(p, plan.coastRing) : null, block = town ? this.blocks.at(x, z).find(b => inside(p, b.poly) && edge(b.poly) > round + .35) : null;
    return {dry: lake < -1.6 - round, bare: lake > -1.6 + round || !!block && !LAWNS.has(block.use), town, lawn: !!block && LAWNS.has(block.use)};
  }

  /** 'lawn', 'wild' or null. */
  what(x, z, {dry = false, town = null, lawn = false} = {}) {
    const {plan} = this, p = [x, z];
    if (this.paths.at(x, z).some(({a, b, half}) => nearest(p, a, b).far < half + .3) || !dry && plan.land.toLake(x, z) > -1.6) return null;
    if (town ?? inside(p, plan.coastRing)) {
      if (lawn) return 'lawn';
      const b = this.blocks.at(x, z).find(b => LAWNS.has(b.use) && inside(p, b.poly));
      return b && b.poly.every((a, i) => nearest(p, a, b.poly[(i + 1) % b.poly.length]).far > .35) ? 'lawn' : null;
    }
    const wild = z < this.south && (x > -378 || z < NORTH - 2) && plan.land.sand(x, z) < .01;
    return wild && [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].every(([a, b]) => inside([x + a, z + b], plan.coast)) ? 'wild' : null;
  }

  /** Finds out what grows in a cell: numbers for each kind. */
  grown(i, j) {
    const key = keyOf(i, j), rng = mulberry32(key * 31 + 7), made = KINDS.map(() => []), {solids} = this, known = this.known(i, j);
    for (let k = 0; k < (known.bare ? 0 : 190); k++) {
      const x = (i + rng()) * CELL, z = (j + rng()) * CELL, a = rng(), b = rng(), c = rng(), thick = .5 + .5 * Math.sin(x * .37 + Math.sin(z * .23) * 2) * Math.sin(z * .31 + Math.sin(x * .19) * 2); // it grows in patches
      if (a > .3 + .7 * thick) continue;
      const where = this.what(x, z, known);
      if (!where) continue;
      const y = solids.ground(x, z);
      if (solids.floor(x, z, y + 1.3) > y + .05) continue;
      const wild = where === 'wild', kind = wild ? (b < .4 ? 2 : 0) : b < .035 && thick > .6 ? 1 : 0, size = (wild ? (kind ? .5 : .55) : kind ? .34 : .27) * (.55 + .8 * c * c), h = a * 97, stands = kind === 1 ? -1 : wild ? S.grass_dry : S.grass_lawn;
      made[kind].push(x, y - .02 * size, z, size, 0, Math.sin(h), 0, Math.cos(h), b, 1, stands, 0xffffff);
    }
    const cell = made.map(list => new Float32Array(list));
    this.cells.set(key, cell);
    if (this.cells.size > 600) this.cells.delete(this.cells.keys().next().value);
  }

  /** Cells grow one in each picture, a row further out than one sees, so that no picture has to wait. at once: for somebody who was put here. */
  update({x, z}, atOnce = false) {
    const reach = this.reach.value, i = Math.floor(x / CELL), j = Math.floor(z / CELL), here = `${i},${j},${reach}`, moved = here !== this.here;
    this.root.visible = reach > 0;
    if (!reach || !moved && !this.next.length) return;
    if (moved) {
      this.here = here; this.around = [];
      const n = Math.ceil(reach / CELL) + 1;
      for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) { const far = Math.hypot(Math.max(0, Math.abs(a) - 1), Math.max(0, Math.abs(b) - 1)) * CELL; if (far < reach + CELL) this.around.push({i: i + a, j: j + b, far}); }
      this.next = this.around.filter(c => !this.cells.has(keyOf(c.i, c.j))).sort((a, b) => a.far - b.far);
    }
    for (const c of this.next.splice(0, atOnce ? this.next.filter(c => c.far < reach).length : 1)) this.grown(c.i, c.j);
    if (moved || !this.next.length) this.write(reach);
  }

  write(reach) {
    for (const f of this.flocks) f.count = 0;
    for (const c of this.around) if (c.far < reach) this.cells.get(keyOf(c.i, c.j))?.forEach((list, k) => {
      const f = this.flocks[k], room = Math.min(list.length, f.buffer.array.length - f.count * WORDS);
      f.buffer.array.set(room < list.length ? list.subarray(0, room) : list, f.count * WORDS); f.count += room / WORDS;
    });
    for (const f of this.flocks) f.done();
  }

  count() { return this.root.visible ? {calls: this.flocks.filter(f => f.count).length, triangles: this.flocks.reduce((n, f) => n + f.count * f.mesh.geometry.index.count / 3, 0)} : {calls: 0, triangles: 0}; }
  dispose() { for (const f of this.flocks) f.dispose(); this.root.removeFromParent(); }
}

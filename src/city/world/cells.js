// Cuts the city into square cells and builds any of them, near (every sill) or far (plain walls with windows from the material).
// Runs in a worker as well as on the page.
import {Shape, earcut} from './shape.js';
import {buildGround, footShade, prepareGround} from './ground.js';
import {buildHouse} from './house.js';

export const CELL = 96; // metres

export class Cells {
  /** plan: what makePlan() of the plan returns. */
  constructor(plan, size = CELL) {
    this.plan = plan;
    this.size = size;
    this.made = prepareGround(plan, earcut);
    this.list = [];
    const [x0, z0, x1, z1] = plan.box, i0 = Math.floor(x0 / size), j0 = Math.floor(z0 / size), i1 = Math.floor(x1 / size), j1 = Math.floor(z1 / size), at = new Map();
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const cell = {id: this.list.length, box: [i * size, j * size, (i + 1) * size, (j + 1) * size], middle: [(i + .5) * size, (j + .5) * size], plots: []}; at.set(`${i},${j}`, cell); this.list.push(cell); }
    for (const plot of plan.plots) { const [x, z] = plot.poly.reduce((s, p) => [s[0] + p[0] / plot.poly.length, s[1] + p[1] / plot.poly.length], [0, 0]); at.get(`${Math.floor(x / size)},${Math.floor(z / size)}`)?.plots.push(plot); }
    this.land = (x, z) => plan.land.height(x, z);
    this.pavement = (x, z) => plan.land.height(x, z) + .14;
  }

  /** {solid, cut, glows, solids, from, to}: arrays for the two meshes, lamps, things to bump into, lowest and highest point. */
  build(id, near) {
    const cell = this.list[id], out = {solid: new Shape(near ? 60000 : 8000), cut: new Shape(near ? 6000 : 4), glows: [], solids: []};
    buildGround(this.plan, this.made, cell, this.land, out, near);
    for (const plot of cell.plots) {
      if (plot.landmark) continue; // stands in sights/
      buildHouse(plot, this.pavement, out, near);
      if (near) footShade(plot.poly, plot.sides, this.pavement, out.cut);
    }
    return {solid: out.solid.done(), cut: near ? out.cut.done() : null, glows: out.glows, solids: out.solids};
  }
}

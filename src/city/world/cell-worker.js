// Builds cells away from the page. Asked with {id, near}; answers {id, near, ms, solid, cut, glows, solids}, arrays handed over without copying.
// Asked with {map: true} it paints the small map of the land, with {bed: true} the one for the water.
import {makePlan} from '../plan/plan.js';
import {Cells} from './cells.js';
import {mapOfLand, mapOfWater, softShores} from './shores.js';

let cells = null;
onmessage = ({data}) => {
  if (data.start) { cells = new Cells(softShores(makePlan(data.start.seed)), data.start.size); return; }
  if (data.map) { const map = mapOfLand(cells.plan, cells.made.kerbs.map(k => k.kerb)); postMessage({map}, [map.bytes.buffer]); return; }
  if (data.bed) { const bed = mapOfWater(cells.plan); postMessage({bed}, [bed.bytes.buffer]); return; }
  const t = performance.now(), r = cells.build(data.id, data.near), hand = [];
  for (const m of [r.solid, r.cut]) if (m) hand.push(m.positions.buffer, m.normals.buffer, m.uvs.buffer, m.tints.buffer, m.looks.buffer, m.indices.buffer);
  postMessage({...data, ...r, ms: performance.now() - t}, hand);
};

// Builds cells away from the page. Asked with {id, near}; answers {id, near, ms, solid, cut, glows, solids}, arrays handed over without copying.
import {makePlan} from '../plan/plan.js';
import {Cells} from './cells.js';

let cells = null;
onmessage = ({data}) => {
  if (data.start) { cells = new Cells(makePlan(data.start.seed), data.start.size); return; }
  const t = performance.now(), r = cells.build(data.id, data.near), hand = [];
  for (const m of [r.solid, r.cut]) if (m) hand.push(m.positions.buffer, m.normals.buffer, m.uvs.buffer, m.tints.buffer, m.looks.buffer, m.indices.buffer);
  postMessage({...data, ...r, ms: performance.now() - t}, hand);
};

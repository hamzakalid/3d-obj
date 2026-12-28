// Bakes one person after the other away from the drawing thread. Asked with {id, spec, base}, answers {id, figure} or {id, error}.
import {Library} from '../../engine/library.js';
import {shrunk} from './atlas.js';
import {bakeFigure} from './bake.js';
import {shapeOf} from './touch.js';

const PAGE = 512; // on smaller ones the pieces of some people do not fit
let library, turn = Promise.resolve();
const stopped = new Set();
self.onmessage = ({data: {id, spec, base, page, stop, skin}}) => {
  if (stop) { stopped.add(id); return; }
  turn = turn.then(async () => {
    if (stopped.delete(id)) return;
    library ??= Object.assign(new Library(base, 48e6), {skinSize: skin ?? 1024});
    try {
      const steps = {}, figure = await bakeFigure(library, spec, {page: PAGE, onTime: (what, ms) => (steps[what] = Math.round(ms))});
      Object.assign(figure, {page, pixels: shrunk(figure.pixels, PAGE, page), shape: shapeOf(figure)});
      const own = [figure.pixels, figure.rest, figure.soles, ...figure.levels.flatMap(l => Object.values(l))];
      self.postMessage({id, figure, steps}, [...new Set(own.map(a => a.buffer))]);
    } catch (error) { self.postMessage({id, error: String(error?.message ?? error)}); }
  });
};
self.postMessage({ready: true});

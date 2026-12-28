// Builds one sight, near or far, into arrays for the graphics card. Runs in a worker as well as on the page.
import {Mason, sheets} from './mason.js';
import {BUILDERS} from './plans.js';

/** {solid, cut, water, light, parts: {name: arrays}, solids, seats, glows, lifts, scopes, ms}. What one bumps into and what moves come from the near form, whichever is asked for. */
export function buildSight(site, near) {
  const t = performance.now(), draw = full => { const out = sheets(full); BUILDERS[site.id](new Mason(site, full, out), site); return out; }, out = draw(near), {solids, seats, glows, lifts, scopes, parts} = near ? out : draw(true), made = {solids, seats, glows, lifts, scopes, parts: {}};
  for (const k of ['solid', 'cut', 'water', 'light']) made[k] = out[k].done();
  for (const [k, shape] of Object.entries(parts)) made.parts[k] = shape.done();
  return Object.assign(made, {ms: performance.now() - t});
}

export const handOver = made => [made.solid, made.cut, made.water, made.light, ...Object.values(made.parts)].filter(Boolean).flatMap(m => [m.positions.buffer, m.normals.buffer, m.uvs.buffer, m.tints.buffer, m.looks.buffer, m.indices.buffer]);

import assert from 'node:assert/strict';
import test from 'node:test';
import {fitPoints} from '../../src/engine/framing.js';

/** Where a point lands in the free part of the picture: -1 .. 1 in both directions. */
function seen([px, py, pz], {azimuth, polar, wide, high}, {y, distance}) {
  const sa = Math.sin(azimuth), ca = Math.cos(azimuth), sp = Math.sin(polar), cp = Math.cos(polar), along = px * sa + pz * ca;
  const depth = distance - ((py - y) * cp + along * sp);
  return [(px * ca - pz * sa) / depth / wide, ((py - y) * sp - along * cp) / depth / high];
}
const person = (height, reach) => [[0, height, 0], [reach, height * .8, .1], [-reach, height * .8, -.1], [.15, 0, .2], [-.15, 0, -.2]];

test('everybody fits into the picture, close to its edges, at any size and from any side', () => {
  for (const height of [1.4, 1.75, 2.3]) for (const reach of [.3, .9]) for (const [wide, high] of [[.2, .2], [.08, .22], [.4, .1]]) {
    for (const azimuth of [0, .32, 1.5, 3]) {
      const points = person(height, reach), view = {azimuth, polar: 1.47, wide, high}, fit = fitPoints(points.flat(), view);
      const at = points.map(p => seen(p, view, fit)), most = Math.max(...at.flat().map(Math.abs));
      assert.ok(most < 1.001 && most > .97, `${height} m, ${reach}, ${wide} x ${high}, ${azimuth}: ${most}`);
    }
  }
});

test('room left over goes where it is asked for', () => {
  const points = person(1.7, .9), view = {azimuth: 0, polar: 1.5, wide: .1, high: .4};
  const [middle, low] = [.5, .3].map(above => points.map(p => seen(p, view, fitPoints(points.flat(), {...view, above}))[1]));
  const above = 1 - Math.max(...low), below = 1 + Math.min(...low);
  assert.ok(Math.abs(Math.max(...middle) + Math.min(...middle)) < .08);
  assert.ok(above < below && Math.abs(above / (above + below) - .3) < .08, `${above} above, ${below} below`);
  assert.ok(above > 0);
});

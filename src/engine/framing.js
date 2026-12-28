// Where the camera has to stand to show all of something. Plain numbers, no three.js.

/**
 * points: xyz triples in metres; pad: room around each of them.
 * azimuth, polar: the direction the camera looks from, as in THREE.Spherical.
 * wide, high: half the free part of the picture, as tangents of the angles it covers.
 * above: share of the height left over that goes above, .5 = centred.
 * Returns the height to look at on the vertical axis through (x, z), and the distance.
 */
export function fitPoints(points, {pad = 0, azimuth, polar, wide, high, x = 0, z = 0, above = .5}) {
  const sa = Math.sin(azimuth), ca = Math.cos(azimuth), sp = Math.sin(polar), cp = Math.cos(polar), n = points.length / 3;
  // Each point seen from the camera: across, up, and towards it.
  const across = new Float64Array(n), up = new Float64Array(n), near = new Float64Array(n);
  let top = -Infinity, bottom = Infinity;
  for (let i = 0; i < n; i++) {
    const px = points[i * 3] - x, py = points[i * 3 + 1], pz = points[i * 3 + 2] - z, along = px * sa + pz * ca;
    across[i] = Math.abs(px * ca - pz * sa) + pad;
    up[i] = py * sp - along * cp;
    near[i] = py * cp + along * sp;
    top = Math.max(top, up[i]);
    bottom = Math.min(bottom, up[i]);
  }
  // Looking at height y moves the picture by y sin(polar) and everything nearer by y cos(polar).
  const reach = (y, f) => { let most = 0; for (let i = 0; i < n; i++) most = Math.max(most, near[i] - y * cp + f(i, y * sp)); return most; };
  const over = y => reach(y, (i, at) => (up[i] - at + pad) / high), under = y => reach(y, (i, at) => (at - up[i] + pad) / high);
  let lo = bottom / sp, hi = top / sp;
  for (let k = 0; k < 24; k++) { // the height where top and bottom ask for the same distance
    const y = (lo + hi) / 2;
    if (over(y) > under(y)) lo = y; else hi = y;
  }
  const middle = (lo + hi) / 2, distance = Math.max(over(middle), reach(middle, i => across[i] / wide));
  const spare = Math.max(0, 2 * high * distance - (top - bottom) - 2 * pad);
  return {y: middle + spare * (above - .5) / sp, distance};
}

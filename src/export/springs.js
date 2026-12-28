// Swinging hair as chains of bones with their numbers, and the body as a few capsules to keep it out of.

const mean = list => [0, 1, 2].map(k => list.reduce((s, p) => s + p[k], 0) / list.length);

/** The direction in which points lie furthest apart. */
function longest(points, centre) {
  let d = [.5, .7, .5];
  for (let round = 0; round < 24; round++) {
    const next = [0, 0, 0];
    for (const p of points) {
      const v = p.map((x, k) => x - centre[k]), s = v[0] * d[0] + v[1] * d[1] + v[2] * d[2];
      for (let k = 0; k < 3; k++) next[k] += s * v[k];
    }
    const l = Math.hypot(...next);
    if (l < 1e-9) break;
    d = next.map(x => x / l);
  }
  return d;
}

/** The capsule that best fits balls lying just under a rounded surface: {offset, tail (null for a ball), radius}. */
export function capsule(balls) {
  const points = balls.map(b => b.at), centre = mean(points), radius = balls.reduce((s, b) => s + b.radius, 0) / balls.length;
  const d = longest(points, centre), along = points.map(p => p.reduce((s, x, k) => s + (x - centre[k]) * d[k], 0));
  const off = points.map((p, i) => Math.hypot(...p.map((x, k) => x - centre[k] - along[i] * d[k])));
  const r = radius + off.reduce((a, b) => a + b, 0) / off.length;
  const ends = [Math.min(...along) - radius + r, Math.max(...along) + radius - r].map(t => centre.map((c, k) => c + t * d[k]));
  const long = along.length > 2 && Math.max(...along) - Math.min(...along) + 2 * (radius - r) > .01;
  return long ? {offset: ends[0], tail: ends[1], radius: r} : {offset: centre, tail: null, radius: r};
}

/**
 * swings: [{swing: Swing, bones: [[bone numbers of a chain], ...]}] of the hair somebody wears.
 * limb(bone): the bone that a collider goes to; twist helpers sit in the same joint as their limb.
 */
export function springsOf(swings, limb) {
  const chains = [], groups = new Map();
  for (const {swing, bones} of swings) {
    const first = chains.length;
    swing.chains.forEach(({stiffness, drag, gravity, radius, beside}, i) =>
      chains.push({bones: bones[i], stiffness, drag, gravity, radius, beside: beside === undefined || beside === i ? null : first + beside}));
    for (const ball of swing.balls) { const bone = limb(ball.bone); groups.set(bone, [...groups.get(bone) ?? [], ball]); }
  }
  return {chains, colliders: [...groups].map(([bone, balls]) => ({bone, ...capsule(balls)}))};
}

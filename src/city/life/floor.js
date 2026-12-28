// The height of the ground, asked for many times a frame by birds and leaves: worked out once every half metre, read in between.
const STEP = 2, MOST = 30000; // places a metre; how many are kept

/** ground(x, z): the exact and slow way. Where there is an edge (a kerb, a quay) it is asked again. */
export function floorOf(ground) {
  const kept = new Map(), at = (i, j) => { const k = i * 65536 + j; let y = kept.get(k); if (y === undefined) { if (kept.size > MOST) kept.clear(); kept.set(k, y = ground(i / STEP, j / STEP)); } return y; };
  return (x, z) => {
    const i = Math.floor(x * STEP), j = Math.floor(z * STEP), u = x * STEP - i, v = z * STEP - j, a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
    return Math.max(a, b, c, d) - Math.min(a, b, c, d) > .07 ? ground(x, z) : (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };
}

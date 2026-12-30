// The pattern: cloth laid out flat in pieces, front, back, sleeves and legs, as a tailor would cut them. Each piece is in true
// size, so that what is painted on the picture of the pattern, a pocket, a row of buttons, a stripe, has that size on the
// body. Also draws the pieces into the picture: which piece each dot belongs to and how far it is from each edge. No three.js here.
import {SIDES, clamp, smoothstep} from './body.js';
import {CHEST} from './cuts.js';
import {FAR, split} from './mesh.js';

const MIDDLE = [0, .025], MARGIN = .012, TURN = 2 * Math.PI;
export const PIECES = ['front', 'back', 'left sleeve', 'right sleeve', 'left leg', 'right leg'];
export const UNIT = .00025; // metres for each step of a distance in the picture: a byte reaches 6 cm

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };

/** The mean of r over steps of v, as a function of v: how wide a sleeve or a leg is on its way down. */
function widths(pairs, step = .01) {
  if (!pairs.length) return () => .05;
  const low = Math.min(...pairs.map(p => p[0])), n = Math.ceil((Math.max(...pairs.map(p => p[0])) - low) / step) + 1, sum = new Float64Array(n), count = new Float64Array(n);
  for (const [v, r] of pairs) { const k = Math.round((v - low) / step); sum[k] += r; count[k]++; }
  let mean = Array.from(sum, (s, k) => (count[k] ? s / count[k] : NaN));
  for (let k = 0; k < n; k++) if (Number.isNaN(mean[k])) mean[k] = mean.slice(0, k).findLast(Number.isFinite) ?? mean.slice(k).find(Number.isFinite);
  for (let round = 0; round < 3; round++) mean = mean.map((m, k) => (mean[Math.max(k - 1, 0)] + 2 * m + mean[Math.min(k + 1, n - 1)]) / 4);
  return v => { const x = clamp((v - low) / step, 0, n - 1), k = Math.min(Math.floor(x), n - 2 < 0 ? 0 : n - 2); return n < 2 ? mean[0] : mean[k] + (mean[k + 1] - mean[k]) * (x - k); };
}

/** Where a point lies on a sleeve: [angle around the arm, 0 on top and positive in front, metres down the arm, metres from its middle]. */
function onArm(body, side, sign) {
  const [A, E, H] = ['arm', 'elbow', 'hand'].map(j => body.joint(`${side}_${j}`)), bend = Math.hypot(...sub(E, A)), a = unit(sub(E, A)), b = unit(sub(H, E)), both = unit(a.map((x, c) => x + b[c]));
  const up = unit([-a[1] * sign, a[0] * sign, 0]);
  return Q => {
    const t = smoothstep(-.07, .07, dot(sub(Q, E), both)), along = dot(sub(Q, A), a) * (1 - t) + (bend + dot(sub(Q, E), b)) * t;
    const axis = A.map((x, c) => x + Math.min(along, bend) * a[c] + Math.max(along - bend, 0) * b[c]), d = sub(Q, axis);
    return [Math.atan2(d[2], dot(d, up)), along, Math.hypot(...d), d[2]];
  };
}

/**
 * Cuts cloth along its seams, so that they run straight and not from triangle to triangle: down the sides and under the
 * arms, around the armholes, and down the inside of each leg. Adds the values `front` (positive on the front) and
 * `armhole` (positive on the sleeves).
 */
function seamed(mesh, legs, arms, legMiddle) {
  let cloth = mesh;
  const count = () => cloth.P.length / 3, hung = v => cloth.values.around && cloth.values.around[v] < FAR / 2;
  if (legs) {
    cloth = split(cloth, cloth.values.left);
    return split(cloth, Float32Array.from({length: count()}, (_, v) => cloth.P[v * 3 + 2] - legMiddle(cloth.P[v * 3 + 1])));
  }
  if (cloth.values.arm) {
    cloth = {...cloth, values: {...cloth.values, armhole: cloth.values.arm.map(a => Math.max(a, -.5))}};
    cloth = split(cloth, cloth.values.armhole);
  }
  // what hangs is sewn down two of its columns, a quarter of the way round from the front; fitted cloth above them from where they begin
  let columns = 0;
  for (let v = 0; v < count(); v++) if (hung(v)) columns = Math.max(columns, cloth.values.column[v] + 1);
  const left = Math.round(columns / 4), right = Math.round(columns * 3 / 4), z = {[left]: .025, [right]: .025};
  for (let v = 0; v < count(); v++) if (hung(v) && cloth.values.row[v] === 0 && cloth.values.column[v] in z) z[cloth.values.column[v]] = cloth.P[v * 3 + 2];
  const front = Float32Array.from({length: count()}, (_, v) => {
    const [x, y, depth] = [cloth.P[v * 3], cloth.P[v * 3 + 1], cloth.P[v * 3 + 2]];
    if (hung(v)) { const j = cloth.values.column[v]; return j === left || j === right ? 0 : j < left || j > right ? 1 : -1; }
    const trunk = depth - (z[x >= 0 ? left : right] - .037 * smoothstep(CHEST, 1.36, y)), share = cloth.values.armhole ? smoothstep(-.15, .15, cloth.values.armhole[v]) : 0;
    return share ? trunk * (1 - share) + arms[x >= 0 ? 'left' : 'right']([x, y, depth])[3] * share : trunk;
  });
  cloth = {...cloth, values: {...cloth.values, front}};
  return split(cloth, front);
}

/**
 * Lays cloth {P, F, values} out flat. Gives it back with a point for each place on each piece: `cloth` (the cloth, cut
 * along its seams), P, F, values, `from` (which point of that each is), `uv` (where it is in the picture, 0 to 1), `piece` (a number for each point, into PIECES) and `sheet`:
 * {metres: the side of the picture, pieces: {name: {at: [x, y] of its own zero in the picture, box: [least u, least v, most u, most v], wide: for a sleeve or a leg how far its middle is from the cloth, by metres down}},
 * rows: [[height, metres down the cloth], ...] of what hangs}. All in metres, v running down.
 */
export function layOut(body, mesh, {legs = false} = {}) {
  const arms = Object.fromEntries(SIDES.map(([side, sign]) => [side, onArm(body, side, sign)])), LEG = body.joint('left_leg'), FOOT = body.joint('left_foot');
  const cloth = seamed(mesh, legs, arms, y => FOOT[2] + (LEG[2] - FOOT[2]) * clamp((y - FOOT[1]) / (LEG[1] - FOOT[1]), 0, 1));
  const {P, F, values} = cloth, n = P.length / 3, at = v => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], has = (name, v) => values[name] && values[name][v] < FAR / 2;
  const piece = new Uint8Array(F.length / 3), coords = new Float32Array(F.length * 2);
  const hung = v => has('around', v);

  // the edge that fitted cloth hangs from tells how far round each of its points is
  const ring = [];
  for (let v = 0; v < n; v++) if (hung(v) && values.row[v] === 0) ring.push([Math.atan2(P[v * 3] - MIDDLE[0], P[v * 3 + 2] - MIDDLE[1]), values.around[v], values.girth[v]]);
  ring.sort((a, b) => a[0] - b[0]);
  const around = turn => { // metres from the front, to the left as positive: along that edge
    if (!ring.length) return 0;
    const signed = ([, s, girth]) => (s > girth / 2 ? s - girth : s);
    let k = ring.findIndex(r => r[0] > turn);
    if (k <= 0) { const first = ring[0], last = ring.at(-1), span = first[0] + TURN - last[0], u = ((turn < first[0] ? turn + TURN : turn) - last[0]) / span, a = signed(last), b = signed(first); return Math.abs(a - b) > last[2] / 2 ? (turn > 0 ? a : b) : a + (b - a) * u; }
    const a = ring[k - 1], b = ring[k], u = (turn - a[0]) / (b[0] - a[0] || 1);
    return signed(a) + (signed(b) - signed(a)) * u;
  };
  const girth = ring[0]?.[2] ?? 1;

  let top = -Infinity;
  for (let v = 0; v < n; v++) top = Math.max(top, P[v * 3 + 1]);
  const onLeg = (Q, sign) => { // [angle around the leg, 0 outside, metres down from the waist, metres from its middle]
    const t = clamp((Q[1] - FOOT[1]) / (LEG[1] - FOOT[1]), 0, 1), cx = sign * (FOOT[0] + (LEG[0] - FOOT[0]) * t), cz = FOOT[2] + (LEG[2] - FOOT[2]) * t;
    return [Math.atan2(Q[2] - cz, sign * (Q[0] - cx)), top - Q[1], Math.hypot(Q[0] - cx, Q[2] - cz)];
  };

  // first pass: which piece, and for sleeves and legs how wide they are on the way down
  const round = {}, rounds = name => round[name] ??= [];
  for (let t = 0; t < F.length; t += 3) {
    const [a, b, c] = [F[t], F[t + 1], F[t + 2]], mid = [0, 1, 2].map(k => (P[a * 3 + k] + P[b * 3 + k] + P[c * 3 + k]) / 3);
    const sum = name => values[name][a] + values[name][b] + values[name][c];
    let name;
    if (legs) name = `${sum('left') >= 0 ? 'left' : 'right'} leg`;
    else if (values.arm && !(hung(a) && hung(b) && hung(c)) && sum('armhole') > 0) name = `${mid[0] >= 0 ? 'left' : 'right'} sleeve`;
    else name = sum('front') >= 0 ? 'front' : 'back';
    piece[t / 3] = PIECES.indexOf(name);
    if (name.endsWith('sleeve')) for (const v of [a, b, c]) { const [, along, r] = arms[name.split(' ')[0]](at(v)); rounds(name).push([along, r]); }
    if (name.endsWith('leg')) for (const v of [a, b, c]) { const [, down, r] = onLeg(at(v), name.startsWith('left') ? 1 : -1); rounds(name).push([down, r]); }
  }
  const wide = Object.fromEntries(Object.entries(round).map(([name, pairs]) => [name, widths(pairs)]));

  // second pass: where each corner lies on its piece
  for (let t = 0; t < F.length; t += 3) {
    const name = PIECES[piece[t / 3]], corners = [F[t], F[t + 1], F[t + 2]];
    const round = name.endsWith('sleeve') || name.endsWith('leg'), sign = name.startsWith('left') ? 1 : -1, where = Q => (name.endsWith('leg') ? onLeg(Q, sign) : arms[name.split(' ')[0]](Q));
    const middle = round ? where([0, 1, 2].map(k => (P[corners[0] * 3 + k] + P[corners[1] * 3 + k] + P[corners[2] * 3 + k]) / 3))[0] : 0;
    corners.forEach((v, k) => {
      const Q = at(v);
      let u, w;
      if (round) {
        let [turn, down] = where(Q);
        turn += TURN * Math.round((middle - turn) / TURN); // a point on the seam belongs to the side that its triangle is on
        [u, w] = [turn * wide[name](down) * (name.endsWith('leg') ? sign : 1), down];
      } else if (hung(v) && corners.every(hung)) {
        const s = values.around[v], g = values.girth[v];
        [u, w] = [name === 'front' ? (s > g / 2 ? s - g : s) : s - g / 2, values.down[v]];
        // the last column meets the first one: on the front that is its middle, where nothing is to mend
      } else {
        const flat = smoothstep(CHEST, CHEST + .1, Q[1]), turn = Math.atan2(Q[0] - MIDDLE[0], Q[2] - MIDDLE[1]), s = around(turn);
        const curved = name === 'front' ? s : (s < 0 ? s + girth : s) - girth / 2;
        [u, w] = [curved + ((name === 'front' ? Q[0] : -Q[0]) - curved) * (ring.length ? flat : 1), CHEST - Q[1]];
      }
      coords[(t + k) * 2] = u;
      coords[(t + k) * 2 + 1] = w;
    });
  }

  // one point for each place on each piece
  const ids = new Map(), from = [], where = [], which = [], faces = new Uint32Array(F.length);
  for (let i = 0; i < F.length; i++) {
    const p = piece[Math.floor(i / 3)], key = `${F[i]},${p},${Math.round(coords[i * 2] * 2e4)},${Math.round(coords[i * 2 + 1] * 2e4)}`;
    let id = ids.get(key);
    if (id === undefined) {
      ids.set(key, id = from.length);
      from.push(F[i]);
      which.push(p);
      where.push(coords[i * 2], coords[i * 2 + 1]);
    }
    faces[i] = id;
  }

  // the pieces side by side in rows, in the smallest square that holds them
  const boxes = new Map();
  which.forEach((p, i) => {
    const box = boxes.get(p) ?? boxes.set(p, [Infinity, Infinity, -Infinity, -Infinity]).get(p), u = where[i * 2], w = where[i * 2 + 1];
    box[0] = Math.min(box[0], u); box[1] = Math.min(box[1], w); box[2] = Math.max(box[2], u); box[3] = Math.max(box[3], w);
  });
  const list = [...boxes].map(([p, box]) => ({p, box, w: box[2] - box[0] + 2 * MARGIN, h: box[3] - box[1] + 2 * MARGIN})).sort((a, b) => b.h - a.h);
  let best = null;
  for (let width = Math.max(...list.map(b => b.w)); !best || width < best.side; width += .02) {
    let x = 0, y = 0, row = 0;
    const placed = list.map(b => {
      if (x && x + b.w > width + 1e-9) { x = 0; y += row; row = 0; }
      const spot = [x, y];
      x += b.w;
      row = Math.max(row, b.h);
      return spot;
    }), side = Math.max(width, y + row);
    if (!best || side < best.side) best = {side, placed};
    if (y + row < width) break; // wider only gets worse
  }
  const metres = best.side, pieces = {}, zero = new Map();
  list.forEach((b, k) => {
    const origin = [best.placed[k][0] + MARGIN - b.box[0], best.placed[k][1] + MARGIN - b.box[1]];
    zero.set(b.p, origin);
    pieces[PIECES[b.p]] = {at: origin, box: b.box, wide: wide[PIECES[b.p]] ?? null};
  });
  const m = from.length, uv = new Float32Array(m * 2), points = new Float32Array(m * 3);
  for (let i = 0; i < m; i++) {
    const origin = zero.get(which[i]);
    uv[i * 2] = (where[i * 2] + origin[0]) / metres;
    uv[i * 2 + 1] = (where[i * 2 + 1] + origin[1]) / metres;
    points.set(P.subarray(from[i] * 3, from[i] * 3 + 3), i * 3);
  }
  const rows = [], seen = new Set();
  for (let v = 0; v < n; v++) if (hung(v) && values.column[v] === 0 && !seen.has(values.row[v]) && !(values.turned?.[v])) { seen.add(values.row[v]); rows.push([P[v * 3 + 1], values.down[v]]); }
  return {cloth, P: points, F: faces, from: Uint32Array.from(from), uv, piece: Uint8Array.from(which), values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Float32Array.from(from, i => v[i])])),
    sheet: {metres, pieces, rows: rows.sort((a, b) => b[0] - a[0])}};
}

/**
 * Draws laid-out cloth into a picture of `size` dots a side: for each dot `piece` (1 + its number in PIECES, 0 where there is
 * no cloth) and, for each name in `fields`, how far it is from that edge in steps of UNIT (255: far), from the values of the cloth.
 */
export function drawn(cloth, size, fields) {
  const {F, uv, piece, values} = cloth, out = {piece: new Uint8Array(size * size)}, lists = fields.filter(name => values[name]), inside = values.turned;
  for (const name of fields) out[name] = new Uint8Array(size * size).fill(255);
  const step = v => clamp(Math.round(v / UNIT), 0, 255);
  for (const loose of [0, 1.2]) { // first what a dot's middle lies in, then the dots along the edges
    for (let t = 0; t < F.length; t += 3) {
      const [a, b, c] = [F[t], F[t + 1], F[t + 2]], x = [a, b, c].map(v => uv[v * 2] * size - .5), y = [a, b, c].map(v => uv[v * 2 + 1] * size - .5);
      const area = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
      if (Math.abs(area) < 1e-9 || (inside && (inside[a] || inside[b] || inside[c]))) continue; // what is turned in takes the colours of the outside there
      const lengths = [0, 1, 2].map(k => Math.hypot(x[(k + 2) % 3] - x[(k + 1) % 3], y[(k + 2) % 3] - y[(k + 1) % 3]));
      const [x0, x1, y0, y1] = [Math.floor(Math.min(...x) - loose), Math.ceil(Math.max(...x) + loose), Math.floor(Math.min(...y) - loose), Math.ceil(Math.max(...y) + loose)].map(v => clamp(v, 0, size - 1));
      for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
        const at = py * size + px;
        if (loose && out.piece[at]) continue;
        const w = [0, 1, 2].map(k => ((x[(k + 1) % 3] - px) * (y[(k + 2) % 3] - py) - (x[(k + 2) % 3] - px) * (y[(k + 1) % 3] - py)) / area);
        if (w.some((s, k) => s * Math.abs(area) / lengths[k] < -loose - 1e-6)) continue; // further than `loose` dots outside
        out.piece[at] = piece[a] + 1;
        const [wa, wb, wc] = loose ? (() => { const cl = w.map(s => Math.max(s, 0)), sum = cl[0] + cl[1] + cl[2]; return cl.map(s => s / sum); })() : w;
        for (const name of lists) out[name][at] = step(Math.min(values[name][a], 1) * wa + Math.min(values[name][b], 1) * wb + Math.min(values[name][c], 1) * wc);
      }
    }
  }
  return out;
}

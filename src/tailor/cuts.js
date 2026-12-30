// The cuts: tops, dresses, skirts and trousers, each made on the average body from a few measures in metres.
// Shoulders and sleeves are cut from the skin itself; from the chest, or from a waistband, the cloth hangs. No three.js here.
import {SIDES, clamp, smoothstep} from './body.js';
import {folds, hang, heights, loosen, pleats, ramp} from './hang.js';
import {FAR, cut, join, lip, loops, rims, ringOf, smooth, weld} from './mesh.js';

export const CHEST = 1.215; // just below the armpits: from here tops and dresses hang
const MIDDLE = [0, .025];
const at = (value, y) => (typeof value === 'function' ? value(y) : value);

/** Metres below the neckline, for each point of the body. kind: crew, boat, high, stand, v, scoop or square; deep and wide in metres. */
export function neckline(body, kind, deep = .1, wide = .08) {
  const {V, count} = body, NECK = body.joint('neck');
  const [high, dip, climb] = {crew: [.045, .4, 6], high: [.098, .3, 0], stand: [.075, .25, 0], boat: [.03, .3, 2]}[kind] ?? [.03, .3, 5], out = new Float32Array(count);
  for (let v = 0; v < count; v++) {
    const x = Math.abs(V[v * 3]), y = V[v * 3 + 1], z = V[v * 3 + 2];
    let hole = NECK[1] + high - dip * (z - NECK[2] + .06) + climb * x * x - y;
    if (z > 0) {
      if (kind === 'v') { const k = deep / wide; hole = Math.min(hole, (x * k - (y - (1.375 - deep))) / Math.hypot(1, k)); }
      if (kind === 'scoop') hole = Math.min(hole, y > 1.4 ? x - wide : (Math.hypot(x / wide, (y - 1.4) / deep) - 1) * Math.min(wide, deep));
      if (kind === 'square') hole = Math.min(hole, Math.max(x - wide, 1.4 - deep - y));
    }
    out[v] = hole;
  }
  return out;
}

/** Metres from the cuff of a sleeve that runs `length` metres down the arm; -1 off the arms. */
function armField(body, length) {
  const out = new Float32Array(body.count).fill(-1);
  for (const [side] of SIDES) {
    const down = body.sleeve(side), own = body.arm[side];
    for (let v = 0; v < body.count; v++) if (own[v]) out[v] = Math.max(out[v], length - down[v]);
  }
  return out;
}

/**
 * Moves sleeves away from the middle of the arm, by `cuff` metres at their end. straight: they widen evenly all the way
 * down and span the hollow of the elbow, else they widen only near the cuff; droop: more of that below the arm.
 */
function openSleeves(body, P, sleeve, cuff, width, droop, straight) {
  const out = new Float32Array(P), round = .12, n = P.length / 3;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
  for (const [side, sign] of SIDES) {
    const [shoulder, elbow, hand] = ['arm', 'elbow', 'hand'].map(j => body.joint(`${side}_${j}`)), bend = Math.hypot(...sub(elbow, shoulder));
    const upper = unit(sub(elbow, shoulder)), lower = unit(sub(hand, elbow)), both = unit(upper.map((u, c) => u + lower[c]));
    for (let v = 0; v < n; v++) {
      const Q = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], fromShoulder = sub(Q, shoulder);
      if (Math.sign(Q[0]) !== sign || dot(fromShoulder, upper) <= 0 || sign * fromShoulder[0] <= -.03) continue;
      const fromElbow = sub(Q, elbow), t = smoothstep(-.09, .09, dot(fromElbow, both)), down = dot(fromShoulder, upper) * (1 - t) + (bend + dot(fromElbow, lower)) * t;
      const p = clamp((down - bend) / round / 2 + .5, 0, 1), past = Math.max(Math.abs(down - bend) - round, 0); // the middle runs round the elbow in an arc
      const middle = elbow.map((e, c) => e - upper[c] * (round * (1 - p) ** 2 + (p === 0 ? past : 0)) + lower[c] * (round * p * p + (p === 1 ? past : 0)));
      const axis = unit(upper.map((u, c) => u * (1 - p) + lower[c] * p)), left = clamp((sleeve - down) / width, 0, 1);
      const wide = cuff * (straight ? (1 - left) ** 1.3 : 1 - smoothstep(0, 1, left));
      let d = sub(Q, middle);
      const along = dot(d, axis);
      d = d.map((x, c) => x - along * axis[c]);
      let r = Math.hypot(...d);
      d = d.map(x => x / (r || 1));
      if (straight) r += Math.log1p(Math.exp((.054 - r) / .006)) * .006 * smoothstep(.04, .2, down);
      else r += Math.max(.036 - r, 0) * (1 - smoothstep(0, .1, sleeve - down));
      const below = (Math.hypot(d[1], .4) - d[1]) / 2; // without a crease at the height of the arm
      for (let c = 0; c < 3; c++) out[v * 3 + c] = middle[c] + along * axis[c] + d[c] * (r + wide * (1 + droop * below));
    }
  }
  return out;
}

/**
 * A shirt, dress or robe: shoulders and sleeves cut from the body, the rest hanging from the chest.
 *
 * neck: a neckline(); sleeve: its length in metres down the arm, or null; hem: its height; ease: metres of room around the
 * body; taper: how fast it may come back in below a wider place; flare: how fast it widens; wave: [function of the angle,
 * depth by height]; shoulder: half the width of what is left on the shoulders without sleeves; close: distance from the skin
 * at the shoulders; cuff: metres by which a sleeve stands wider off the arm at its end, over the last `cuffWidth` metres;
 * tight: metres closer in the last inch (ribbed cuffs); belt: [from, to, thickness].
 */
export function shirt(body, neck, {sleeve = null, hem = .82, ease = .012, taper = .18, flare = 0, wave = null, shoulder = .145, close = .006, cuff = 0, cuffWidth = .09, droop = 0,
  straight = false, tight = 0, bridge = 14, belt = null} = {}) {
  const {V, ext, head, arms, armShare, count} = body, NECK = body.joint('neck'), reach = sleeve === null ? null : armField(body, sleeve);
  const f = new Float32Array(count), thick = new Float32Array(count).fill(close), cuffs = new Float32Array(count).fill(FAR), level = new Float32Array(count);
  for (let v = 0; v < count; v++) {
    const x = Math.abs(V[v * 3]), y = V[v * 3 + 1], trunk = ext[v] && !head[v] && (sleeve === null || !arms[v]);
    level[v] = Math.abs(y - CHEST) < .004 ? CHEST : y; // the cut goes through skin points close by, not just past them
    f[v] = trunk ? Math.min(neck[v], level[v] - CHEST) : -1;
    if (sleeve === null) {
      const holes = Math.min(shoulder + (.215 - shoulder) * (NECK[1] + .02 - y) / (NECK[1] + .02 - CHEST) - x, (.25 - armShare[v]) * .12);
      f[v] = Math.min(f[v], holes);
      if (trunk) cuffs[v] = holes;
    } else if (arms[v]) {
      cuffs[v] = reach[v];
      f[v] = Math.min(neck[v], cuffs[v]);
      if (cuffs[v] < .06) thick[v] -= tight * (1 - smoothstep(.035, .06, cuffs[v]));
    }
  }
  const top = cut(body, f, thick, {bridge, values: {height: level, arm: armShare, neck, sleeve: cuffs}}), n = top.P.length / 3, {values} = top;
  if (cuff && sleeve !== null) top.P = openSleeves(body, top.P, sleeve, cuff, cuffWidth, droop, straight);
  const middle = ext.map((e, v) => e && !arms[v]);
  const share = Float32Array.from({length: n}, (_, i) => (1 - smoothstep(CHEST + .02, CHEST + .15, top.P[i * 3 + 1])) * (1 - smoothstep(.15, .5, values.arm[i])));
  top.P = loosen(body, top.P, share, middle, () => MIDDLE, at(ease, CHEST), at(taper, CHEST));
  const low = i => Math.abs(values.height[i] - CHEST) < 1e-5 && values.arm[i] < .9; // the elbow is as high as the chest
  for (let i = 0; i < n; i++) if (low(i)) top.P[i * 3 + 1] = CHEST;
  const edges = rims(top), hanging = edges.filter(([p, q]) => low(p) && low(q)), ring = ringOf(top.P, loops(hanging), MIDDLE);
  const upper = lip(top, edges.filter(([p, q]) => !(low(p) && low(q))), {depth: sleeve === null ? .007 : .014});
  upper.values = {neck: upper.values.neck, sleeve: upper.values.sleeve, arm: upper.values.arm.map(a => a - .5), turned: upper.values.turned, hung: new Float32Array(upper.P.length / 3),
    row: new Float32Array(upper.P.length / 3).fill(1e6), column: new Float32Array(upper.P.length / 3).fill(1e6)}; // counted from the chest down: no number of the cloth that hangs may be less
  const y = heights(CHEST, hem, belt ? [belt[0] - .001, belt[0], belt[1], belt[1] + .001] : []);
  const lower = hang(body, y, ring.map(v => [top.P[v * 3], top.P[v * 3 + 1], top.P[v * 3 + 2]]), {ease, taper, flare, wave, bands: belt ? [belt] : []}), m = lower.P.length / 3;
  lower.values = {...lower.values, hem: Float32Array.from({length: m}, (_, i) => lower.P[i * 3 + 1] - hem), arm: new Float32Array(m).fill(-FAR), hung: new Float32Array(m).fill(1)};
  if (belt) lower.values.belt = Float32Array.from({length: m}, (_, i) => Math.abs(lower.P[i * 3 + 1] - (belt[0] + belt[1]) / 2));
  const all = weld(join([upper, lower])), {P} = all;
  const crease = Float32Array.from({length: P.length / 3}, (_, i) => (all.values.neck[i] > .01 && all.values.sleeve[i] > .01 && Math.abs(P[i * 3 + 1] - CHEST) < .08 ? 1 - Math.abs(P[i * 3 + 1] - CHEST) / .08 : 0));
  const under = Float32Array.from(f, (x, v) => (ext[v] && !arms[v] && !head[v] && V[v * 3 + 1] <= CHEST ? V[v * 3 + 1] - hem - at(ease, hem) - .02 : sleeve !== null && arms[v] ? x - cuff : x));
  return {...smooth(all, crease), under};
}

/** A skirt that hangs from a waistband. fold, pleats: [how many, how deep in metres at the hem]. */
export function skirt(body, {waist = 1.03, hem = .5, ease = .006, taper = 1, flare = .18, fold = null, pleat = null, band = .032, columns = 144} = {}) {
  let wave = null;
  if (fold) wave = [folds(fold[0], 7), ramp([hem, fold[1]], [.98, 0])];
  if (pleat) {
    columns = pleat[0] * 8;
    wave = [pleats(pleat[0]), ramp([hem, pleat[1]], [.85, .012], [waist - band, .002], [waist - band + .001, 0])];
  }
  const y = heights(waist, hem, [waist - band, waist - band - .001]), widen = ramp([0, flare], [.86, flare], [.92, 0]);
  const cloth = hang(body, y, null, {ease, taper, flare: widen, wave, bands: [[waist - band, waist, .003]], columns}), n = cloth.P.length / 3, {V, ext, arms} = body;
  cloth.values = {...cloth.values, hem: Float32Array.from({length: n}, (_, i) => cloth.P[i * 3 + 1] - hem), waist: Float32Array.from({length: n}, (_, i) => waist - cloth.P[i * 3 + 1]), hung: new Float32Array(n).fill(1)};
  const under = Float32Array.from({length: body.count}, (_, v) => (ext[v] && !arms[v] ? Math.min(waist - V[v * 3 + 1], V[v * 3 + 1] - hem) - .005 : -1));
  return {...cloth, under};
}

/** Trousers with loose legs that fall straight. seat: room around the hips; gather: metres by which a cuff draws the leg in. */
export function trousers(body, {waist = 1.03, hem = .085, ease = .012, taper = .09, seat = .008, gather = 0} = {}) {
  const {V, ext, arms, count} = body, [LEG, KNEE, FOOT] = ['leg', 'knee', 'foot'].map(j => body.joint(`left_${j}`)), fork = body.crotch;
  const f = Float32Array.from({length: count}, (_, v) => (ext[v] && !arms[v] && V[v * 3 + 1] < 1.2 ? Math.min(waist - V[v * 3 + 1], V[v * 3 + 1] - hem) : -1));
  const cloth = cut(body, f, .004, {bridge: 14, values: {left: V.filter((_, i) => i % 3 === 0)}}), n = cloth.P.length / 3;
  let {P} = cloth;
  const between = (y, k) => { const t = clamp((y - FOOT[1]) / (LEG[1] - FOOT[1]), 0, 1); return FOOT[k] + (LEG[k] - FOOT[k]) * t; };
  P = loosen(body, P, Float32Array.from({length: n}, (_, i) => smoothstep(fork - .04, fork + .05, P[i * 3 + 1])), ext.map((e, v) => e && !arms[v]), () => [0, .02], ramp([fork, seat + .004], [.95, seat], [waist, .002]), 1);
  for (const [side, sign] of SIDES) {
    const centre = y => [sign * between(y, 0), between(y, 2)], here = Float32Array.from({length: n}, (_, i) => (sign * P[i * 3] > 0 ? 1 - smoothstep(fork - .05, fork + .03, P[i * 3 + 1]) : 0));
    P = loosen(body, P, here, body.leg[side], centre, ease, taper);
    if (gather) for (let i = 0; i < n; i++) {
      if (!here[i]) continue;
      const [cx, cz] = centre(P[i * 3 + 1]), r = Math.max(Math.hypot(P[i * 3] - cx, P[i * 3 + 2] - cz), .02), k = 1 - gather * (1 - smoothstep(hem + .045, hem + .11, P[i * 3 + 1])) / r;
      P[i * 3] = cx + (P[i * 3] - cx) * k;
      P[i * 3 + 2] = cz + (P[i * 3 + 2] - cz) * k;
    }
  }
  let made = smooth({...cloth, P}, Float32Array.from({length: n}, (_, i) => 1 - smoothstep(.05, .1, Math.abs(P[i * 3 + 1] - fork + .01))), 30);
  P = made.P;
  for (let i = 0; i < n; i++) if (P[i * 3 + 1] < fork) P[i * 3] = (Math.sign(made.values.left[i]) || 1) * Math.max(Math.abs(P[i * 3]), .003); // each leg on its own side
  made.values = {left: made.values.left, side: Float32Array.from({length: n}, (_, i) => (P[i * 3 + 1] < fork - .02 ? Math.sign(made.values.left[i]) : 0)),
    hem: Float32Array.from({length: n}, (_, i) => P[i * 3 + 1] - hem), waist: Float32Array.from({length: n}, (_, i) => waist - P[i * 3 + 1])};
  made = lip(made, rims(made));
  const joint = (y, k) => (y < KNEE[1] ? FOOT[k] + (KNEE[k] - FOOT[k]) * clamp((y - FOOT[1]) / (KNEE[1] - FOOT[1]), 0, 1) : KNEE[k] + (LEG[k] - KNEE[k]) * clamp((y - KNEE[1]) / (LEG[1] - KNEE[1]), 0, 1));
  made.values.seam = Float32Array.from({length: made.P.length / 3}, (_, i) => (Math.abs(made.P[i * 3]) > joint(made.P[i * 3 + 1], 0) ? Math.abs(made.P[i * 3 + 2] - joint(made.P[i * 3 + 1], 2)) : FAR)); // down the outside of the legs
  const under = Float32Array.from(f, (x, v) => (x > 0 ? Math.min(waist - V[v * 3 + 1], V[v * 3 + 1] - hem - 2 * ease) : x));
  return {...made, under};
}

export {folds, pleats, ramp};

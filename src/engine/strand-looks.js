// How each strand hairstyle grows: its roots, and the options tuft-three grooms and moves
// them with. Styles are described on the average head (`r.a`), so they suit every person.
//
// GROW[style](ground) -> {shade, grooms: [{roots, options, falls, gap}], bulk}
//   ground  {scalp, near(x, y, z): metres to the person's skin or clothes, part, length, detail}
//   falls   long enough to come out below a hat, `gap` metres apart
//   bulk    metres big hair stands out, for its shadow
import * as THREE from 'three/webgpu';
import {mulberry32} from './body.js';
import {SKULL, chance, clamp, ease, shadeMap} from './scalp.js';

const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const TURN = 2 * Math.PI;

const front = r => clamp(r.a[2] / .05);
const side = (r, part = 0) => r.a[0] - part >= .001 ? 1 : -1;

/** Which side of the parting a hair goes to: fully at the front, gently at the back. */
const outwards = (r, part) => { const f = front(r); return clamp(r.a[0] / .05, -1, 1) * (1 - f) + side(r, part) * f; };
/** How hair sets off from its root: away from the face at the front, down at the back. */
const setOff = (r, part) => { const f = front(r); return [outwards(r, part) * (.4 + 1.2 * f), -1 + 1.15 * f, -.45 - 1.6 * f]; };

/** The short hair combed flat from the part lines into the nearest loc or braid. */
const flat = ({scalp, detail}, {plan, roots}) => ({
  roots: scalp.once(`flat ${plan.size} ${roots.length} ${detail}`, () => scalp.scattered(Math.round(36000 * detail)).map((r, i) => {
    const f = plan.at(r.a), rim = Math.exp(-(((r.edge - .004) / .007) ** 2)), k = .75 * rim;
    if (f.seam <= 0 || chance(i, 12) > ease(-.0005, .0075, r.edge)) return null;
    const out = unit(setOff(r, 0)), to = roots[f.root].a;
    return {...r, way: out.map((v, q) => k * v + (1 - k) * (to[q] - r.a[q]) / (f.far || 1)),
      cut: clamp(f.far / .016, .12, 1.2) * (1 - rim) + rim * (.3 + .5 * chance(i, 13) * Math.min(1, .4 + r.edge / .005))};
  }).filter(Boolean)),
  options: {preset: 'fur', length: .016, radius: .00008 / Math.sqrt(detail), specular: .12, through: 0, segments: 6, stiffness: .72,
    lift: .1, clump: .2, clumpSize: .004, vary: .35, gravity: 0, inertia: 0, comb: r => r.way, shape: r => ({length: r.cut, lay: .75})}
});

/** The way out of the skin or clothes from a place `d` metres off them. */
const wayOut = (near, x, y, z, d, e = .004) => unit([near(x + e, y, z) - d, near(x, y + e, z) - d, near(x, y, z + e) - d]);

/**
 * The way a loose hair lies, segment by segment: `want(along, last)` is where it would like
 * to go; it is bent round the head and shoulders so as to stay `off` metres clear of them.
 * `hug`: how much of the way back it comes when it is further off.
 */
function drape({near}, want, off, hug = 0) {
  return (last, along, step) => {
    const goal = off * Math.min(1, .25 + along / .03);
    let w = unit(want(along, last));
    for (let i = 0; i < 3; i++) {
      const x = last.x + w[0] * step, y = last.y + w[1] * step, z = last.z + w[2] * step, d = near(x, y, z);
      if (d >= goal && (!hug || i || d > .1)) break;
      const n = wayOut(near, x, y, z, d), by = (goal - d) / step * (d < goal ? 1 : hug);
      w = unit(w.map((v, k) => v + n[k] * by));
    }
    return w;
  };
}
/** Long hair passes the shoulders in front or behind, not over the top: how far aside it leans there. */
const pass = (r, {x, y, z}) => {
  const fore = r.a[2] > .035 + .03 * (chance(r.lock, 7) - .5), much = ease(.03, -.02, y) * ease(-.17, -.1, y);
  const lean = to => clamp(to / .1, -1.3, 1.3) * much, wide = .07 + .035 * chance(r.lock, 8);
  return [lean(clamp(x, -wide, wide) - x), lean((fore ? .08 : -.125) - z)];
};
const loosely = way => (...args) => [...way(...args), 0];
/** Hair at the face is held near the root, so it stays swept aside when the head bows. */
const swept = (r, way, hold = () => 0) => (last, along, step) =>
  [...way(last, along, step), Math.max(.7 * front(r) * (1 - ease(.03, .1, along)), hold(last.y))];

const ropes = (options, sections, {firm, wild = 0}) => ground => {
  const parted = ground.scalp.parted(sections);
  const shape = r => {
    const f = front(r), out = outwards(r, 0), stray = k => wild * (chance(r.own * 977, k) - .5);
    const start = unit(setOff(r, 0)).map((v, k) => v + .5 * r.n[k] + stray(k)), lie = drape(ground, (along, last) => {
      const [x, z] = pass(r, last);
      return mix(start, [.1 * out + stray(3) + x, -1, -.08 + stray(4) + z], ease(.01, .08, along));
    }, .008 + .028 * ease(.03, .13, r.a[1]) * r.own);
    return {length: 1 - .15 * f, stiffness: 1.3 + (.6 / firm - 1.3) * f, path: swept(r, lie)}; // the front is firmer
  };
  return {shade: parted.shade, grooms: [
    {roots: parted.roots, falls: true, gap: .4 * sections.size, options: {length: ground.length, shade: .45, damping: .03, ...options, shape}},
    flat(ground, parted)
  ]};
};

/** Thin hairs. */
const hairs = ({detail}, roots, options, falls = false) => [{roots, falls, options: {preset: 'hair', radius: .00008 / Math.sqrt(detail), rate: 90, segments: 16, ...options}}];

/** Hair cut to one line all round: how long a hair is that reaches `drop` below the middle of the skull. */
const oneLength = (r, drop) => {
  const [x, y, z] = r.a.map((v, k) => v - SKULL[k]), rise = Math.asin(clamp(y / Math.hypot(x, y, z), -1, 1));
  return rise > 0 ? .1 * rise + drop : y + drop;
};

/**
 * Straight or wavy hair hanging from a parting. `wave`: how far it swings, over `turn` metres.
 * `held`: how well it keeps its shape on the head and at the shoulders; further down it is limp.
 */
const hanging = ({wave = 0, turn = .07, under = 0, count = 28000, held = [0, 0], ...options}) => ground => {
  const hold = y => Math.max(held[0] * ease(-.01, .05, y), held[1] * ease(-.12, -.06, y));
  const {scalp, part, length, detail} = ground;
  return {shade: scalp.dense(.92), grooms: hairs(ground, scalp.gathered(Math.round(count * detail), 150), {
    length, segments: Math.round(clamp(length / .021, 8, 24)), stiffness: .58, clump: .35, clumpSize: .011, vary: .05, crowd: 5, pressure: .1,
    ...options,
    shape: r => {
      const outward = outwards(r, part), top = ease(.03, .13, r.a[1]), cut = oneLength(r, length) * (.94 + .1 * r.own), start = unit(setOff(r, part));
      const ends = [-.8 * outward, -1, .35], lie = drape(ground, (along, last) => {
        const [x, z] = pass(r, last), down = [.06 * outward + (1 - under) * x, -1, -.08 + (1 - under) * z];
        return mix(mix(start, down, ease(.02, .14, along)), ends, under * ease(cut * .6, cut, along));
      }, .004 + (.015 * r.own + .003) * (.6 + .4 * top));
      if (!wave) return {length: cut / length, path: swept(r, lie, hold)};
      const phase = TURN * chance(r.lock, 4), pace = turn * (.85 + .3 * chance(r.lock, 5));
      return {length: cut / length * 1.06, path: swept(r, (last, along, step) => {
        const w = lie(last, along, step), q = phase + along / pace * TURN, much = wave * ease(.03, .1, along);
        return [w[0] + much * Math.cos(q), w[1], w[2] + much * Math.sin(q)];
      }, hold)};
    }
  }, true)};
};

// ---- cornrows: braids lying still on the scalp in rows from the hairline back to the nape,
// each with a loose tail. A place is told by `f`, how far to the side it is, and `g`, how
// far round from the face over the top.
const ROW = .145;
const taper = g => 1 - .12 * ease(1.9, 3.2, g);
const placeOf = (x, y, z) => { // from the head joint
  const Y = y - SKULL[1], Z = z - SKULL[2];
  let g = Math.atan2(Y, Z);
  if (g < -1.2) g += TURN;
  return {f: Math.atan2(x, Math.hypot(Y, Z)), g};
};

/** One root a row, at the hairline, with how long the row is and where it leaves the scalp. */
function rows(scalp) {
  const out = [];
  for (let i = -7; i <= 7; i++) {
    let first = null, last = null, long = 0, stop = 0;
    for (let g = -.3; g < 3.7; g += .03) {
      const f = i * ROW * taper(g), r = scalp.toward(Math.sin(f), Math.cos(f) * Math.sin(g), Math.cos(f) * Math.cos(g));
      if (!r || r.edge < (first ? .001 : .004)) { if (first && g > 1.6) break; continue; }
      first ??= r;
      if (last) long += Math.hypot(...r.a.map((v, k) => v - last.a[k]));
      last = r;
      stop = g;
    }
    if (first) out.push({...first, row: i, long, stop, end: {...last, own: chance(i, 21), lock: i}, own: chance(i, 21)});
  }
  return out;
}

const cornrows = ground => {
  const {scalp, detail} = ground, roots = scalp.once('rows', () => rows(scalp)), radius = .0052, most = Math.max(...roots.map(r => r.long));
  const shade = scalp.once('rows shade', () => {
    const {position: P} = scalp.average, uv = new Float32Array(scalp.count * 2);
    for (let i = 0; i < scalp.count; i++) {
      const {f, g} = placeOf(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      uv[i * 2] = f / ROW / taper(g) + .5;
      uv[i * 2 + 1] = clamp(scalp.edge[i] / .02, .01, .99);
    }
    const rnd = mulberry32(3);
    return {uv, map: shadeMap((x, y) => ease(.05, .2, .5 - Math.abs((x + .5) / 64 - .5)) * (.8 + .2 * rnd()) * ease(0, .35, y / 64), 64, 64)};
  });
  const strays = scalp.once(`rows flat ${detail}`, () => scalp.scattered(Math.round(36000 * detail)).map((r, i) => {
    const {f, g} = placeOf(...r.a), at = f / ROW / taper(g), row = clamp(Math.round(at), -7, 7), off = at - row;
    if ((Math.abs(off) > .44 && Math.abs(at) < 7.5) || chance(i, 12) > ease(-.0005, .006, r.edge)) return null;
    const over = -Math.sign(off) * Math.min(1, Math.abs(off) * 3);
    return {...r, way: [over * Math.cos(f), Math.cos(g) * .55 - over * Math.sin(f) * Math.sin(g), -Math.sin(g) * .55 - over * Math.sin(f) * Math.cos(g)],
      cut: clamp(Math.abs(off) * 1.4 + .15, .15, .9)};
  }).filter(Boolean));
  const lying = r => ({length: r.long / most, path: ({x, y, z}, along, step) => {
    const {f, g} = placeOf(x, y, z), d = ground.near(x, y, z), n = wayOut(ground.near, x, y, z, d), k = (r.row * ROW * taper(g) - f) * 4;
    const way = [k * Math.cos(f), Math.cos(g) - k * Math.sin(f) * Math.sin(g), -Math.sin(g) - k * Math.sin(f) * Math.cos(g)];
    const into = way[0] * n[0] + way[1] * n[1] + way[2] * n[2], up = clamp((.45 * radius - d) / step, -.5, .5);
    return way.map((v, q) => v - (into - up) * n[q]);
  }});
  const tail = r => ({path: loosely(drape(ground, (along, last) => [.1 * r.n[0], -1, .15 * r.n[2] + pass(r, last)[1]], .006))});
  const braid = {preset: 'braids', radius, shade: .45, damping: .03};
  return {shade, grooms: [
    {roots, options: {...braid, length: most, segments: 40, vary: 0, curl: 0, root: .004, form: {tip: 1}, inertia: 0, gravity: 0, touch: false, collide: false, shape: lying}},
    {roots: roots.map(r => r.end), falls: true, gap: .009, options: {...braid, length: ground.length, segments: Math.round(clamp(ground.length / .011, 6, 26)), shape: tail}},
    {roots: strays, options: {preset: 'fur', length: .012, radius: .00008 / Math.sqrt(detail), specular: .15, through: 0, segments: 5, stiffness: .75,
      lift: .06, clump: .1, vary: .25, gravity: 0, inertia: 0, comb: r => r.way, shape: r => ({length: r.cut, lay: .85})}}
  ]};
};

const U = new THREE.Vector3(), V = new THREE.Vector3(), W = new THREE.Vector3();

export const GROW = {
  locs: ropes({preset: 'locs', form: {wrap: 0, bleach: .25}}, {size: .0175, kind: 'free', line: .0011}, {firm: .25, wild: .35}),
  braids: ropes({preset: 'braids'}, {size: .018, kind: 'brick', line: .001, part: {side: 0, back: 1.5, wide: .002}}, {firm: .21}),
  twists: ropes({preset: 'twists', form: {wrap: 0}}, {size: .0162, kind: 'brick', line: .0009}, {firm: .18, wild: .25}),
  chunky: ropes({preset: 'chunky', form: {wrap: 0, bleach: .3}}, {size: .026, kind: 'free', line: .0014}, {firm: .28, wild: .3}),
  cornrows,

  // Every hair kinks its own way and stops at the same round outline.
  afro: ground => ({shade: ground.scalp.dense(1), bulk: ground.length * .55,
    grooms: hairs(ground, ground.scalp.scattered(Math.round(34000 * ground.detail)), {
      length: ground.length, segments: 16, stiffness: .9, vary: 0, clump: 0, crowd: 1.5, inertia: .6, specular: .35,
      shape: r => {
        const {length} = ground, rnd = mulberry32(r.own * 1e9), from = r.a.map((v, k) => v - SKULL[k] - [0, .016, -.006][k]);
        const reach = (.084 + length * (.93 + .1 * rnd()) - Math.hypot(...from)) * (.45 + .55 * ease(0, .02, r.edge)), axis = unit(mix(unit(from), r.n, .3));
        let kink = [0, 0, 0];
        return {length: Math.max(.3, reach * 1.5 / length), path: () => {
          kink = kink.map(v => .2 * v + 1.6 * (rnd() * 2 - 1));
          return [axis[0] + kink[0], axis[1] + kink[1], axis[2] + kink[2], 0];
        }};
      }
    })}),

  coily: ground => ({shade: ground.scalp.dense(1),
    grooms: hairs(ground, ground.scalp.scattered(Math.round(50000 * ground.detail)), {
      length: ground.length, segments: 7, stiffness: .9, lift: .9, vary: .3, clump: .6, clumpSize: .0045, curl: .0016, curlLength: .008,
      comb: r => r.n, inertia: 0, gravity: 0, specular: .12, through: 0})}),

  buzz: ground => ({shade: ground.scalp.dense(.96),
    grooms: hairs(ground, ground.scalp.scattered(Math.round(50000 * ground.detail)), {
      length: ground.length, segments: 3, stiffness: .9, lift: .5, vary: .25, clump: 0, comb: whorl, inertia: 0, gravity: 0, specular: .35})}),

  // Laid out from the crown: forward over the forehead, down the sides and the back.
  crop: ground => ({shade: ground.scalp.dense(.96),
    grooms: hairs(ground, ground.scalp.gathered(Math.round(44000 * ground.detail), 340), {
      length: ground.length, segments: 7, stiffness: .8, vary: .22, clump: .45, clumpSize: .008, inertia: .5, specular: .35,
      shape: r => {
        const top = ease(.075, .13, r.a[1]), sway = .35 * (chance(r.lock, 3) - .5);
        const want = (along, {x, y, z}) => { const [a, b, c] = whorl({a: [x, y, z]}); return [a + sway * c, b - 6 * along, c - sway * a]; };
        return {length: .4 + .6 * top, path: loosely(drape(ground, want, .003 + (.004 + .3 * ground.length * r.own) * top, .5))};
      }
    })}),

  bob: hanging({count: 30000, under: .8, clump: .25}),
  long: hanging({stiffness: .02, held: [.85, .8]}),
  waves: hanging({wave: .42, stiffness: .35, held: [.85, .8], clump: 0, count: 26000}),

  // Hairs of one lock wind round the same line.
  curls: ground => ({shade: ground.scalp.dense(1), grooms: hairs(ground, ground.scalp.gathered(Math.round(18000 * ground.detail), 250), {
    length: ground.length * 1.9, radius: .000095 / Math.sqrt(ground.detail), segments: 40, stiffness: .5, clump: 0, vary: .06, crowd: 1.6, specular: .5,
    shape: r => {
      const outward = outwards(r, ground.part), top = ease(.03, .13, r.a[1]), start = unit(setOff(r, ground.part).map((v, k) => v + .5 * r.n[k]));
      const lie = drape(ground, (along, last) => {
        const [x, z] = pass(r, last);
        return mix(start, [.15 * outward + .5 * x, -1, -.1 + .7 * z], ease(.03, .2, along));
      }, .008 + .014 * top);
      const phase = TURN * chance(r.lock, 4), way = chance(r.lock, 5) < .5 ? TURN : -TURN, arc = .036 + .014 * chance(r.lock, 6);
      return {length: 1 - .25 * front(r), path: swept(r, (last, along, step) => {
        W.set(...lie(last, along, step)).normalize();
        U.set(0, 0, 1).cross(W).normalize();
        V.crossVectors(U, W);
        const q = phase + way * along / arc, much = 1.15 * ease(0, .03, along), pull = along < .03 ? 25 : 0;
        W.addScaledVector(U, much * Math.cos(q)).addScaledVector(V, much * Math.sin(q));
        return [W.x + pull * r.to[0], W.y + pull * r.to[1], W.z + pull * r.to[2]];
      })};
    }
  }, true)})
};

/** Away from the crown, as short hair grows. */
function whorl({a: [x, y, z]}) {
  const l = Math.hypot(x, z + .035) || 1;
  return [x / l, -.35 - .9 * (1 - ease(.05, .13, y)), (z + .035) / l];
}

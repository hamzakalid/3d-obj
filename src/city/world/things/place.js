// From the plan to things that stand somewhere: which model, where exactly, how large, which way, in which colour; what one bumps into and
// where one can sit. No graphics here, and the same for everybody who plays.
import {mulberry32} from '../../../engine/body.js';
import {along, far, Grid, inside, lengthOf, mix, nearest, onLine, unit, inward} from '../../plan/flat.js';
import {doorOf} from '../../plan/parcels.js';
import {shoreAt} from '../shores.js';

const GREEN = new Set(['flats', 'terrace', 'houses', 'park', 'sports', 'open']); // blocks with lawns, as in ground.js
const BESIDE = new Set(['tree', 'olive', 'pine', 'bigtree', 'palm', 'bench', 'bush', 'rock']);
const SIGHTS = new Set(['mosque', 'museum', 'wheel', 'lighthouse', 'pavilion', 'playground', 'pitch', 'fountain']); // built elsewhere
const hex = c => parseInt(c.slice(1), 16);
const flip = c => ((c & 255) << 16) | (c & 0xff00) | (c >> 16); // the shader wants red in the lowest byte
const paints = list => list.map(c => flip(hex(c)));
const WHITE = 0xffffff;
const PAINTS = {
  boat: paints(['#2f6f93', '#f0ece2', '#a8352a', '#2f7d6b', '#e0b13c', '#24445f']), bicycle: paints(['#2d6a63', '#23282c', '#9a2f28', '#d8d2c4', '#3b5f8a', '#6d7f52']), kiosk: paints(['#1e4a3f', '#27405a', '#6b2f26']),
  parasol: paints(['#d9854f', '#efe6d2', '#a63f32', '#33606b', '#e0b863']), lounger: paints(['#f4efe2', '#e9dcc0', '#cfdfe0'])
};
// Leaves are multiplied with these: every tree is a little different, and every street has its own green.
const GREENS = {
  street_lime: paints(['#ffffff', '#f3f5dc', '#e4eed8', '#fff3cf']), park_oak: paints(['#ffffff', '#f2f0d8', '#e6efe0']), olive: paints(['#ffffff', '#f4f2e4', '#e8efe6']), umbrella_pine: paints(['#ffffff', '#eef2dc', '#e6ece2']),
  cypress: paints(['#ffffff', '#f2f4e0']), date_palm: paints(['#ffffff', '#f7f3da', '#ecf2dc']), bush: paints(['#ffffff', '#eef3d4', '#dfeadb', '#f6efd0']), bougainvillea: paints(['#ffffff', '#ffe9f4', '#ffd9c4']), hedge: paints(['#ffffff', '#f0f3dc', '#e4ecdc'])
};
/**
 * What is around a seat, for whoever is to rest on it and not to sit in it, measured on the models: back: metres behind its middle where the back begins; rests: arm rests, x metres to the left of
 * its middle, line: their top from behind to the front end as [metres ahead, metres above the seat]. On the bench two have room between its arm rests, 1.31 m apart.
 */
const ARMREST = [[-.27, .16], [-.1, .2], [.06, .215], [.2, .2], [.235, .19], [.26, .095]], AROUND = {
  bench: {seats: [[-.33, .465, -.02], [.33, .465, -.02]], back: .22, rests: i => [{x: i ? .35 : -.35, line: ARMREST}]}, cafe_chair: {back: .17}
};
/** Radius of the crown at size 1, to keep it out of the houses. */
const CROWN = {street_lime: 2.75, park_oak: 6.4, olive: 2.6, umbrella_pine: 5, cypress: 1.1, date_palm: 3.3};
const TRUNK = {street_lime: .19, park_oak: .55, olive: .27, umbrella_pine: .3, cypress: .3, date_palm: .24};

/**
 * models: the list of things.pak (sizes, seats). ground(x, z): height of what one stands on. Returns {items: [{model, x, y, z, size, turn: [x, y, z, w], seed, paint, state}], solids, seats: [...],
 * lights: [{item, junction, group, crossing}]}, in the words of core/solids.js and core/seats.js.
 */
export function placeAll(plan, models, ground = plan.ground) {
  const items = [], solids = [], seats = [], lights = [], houses = new Grid(16);
  for (const p of plan.plots) { const xs = p.poly.map(q => q[0]), zs = p.poly.map(q => q[1]); houses.add([Math.min(...xs) - 8, Math.min(...zs) - 8, Math.max(...xs) + 8, Math.max(...zs) + 8], p); }
  const wallAt = (x, z) => { let best = {far: 8}; for (const p of houses.at(x, z)) p.poly.forEach((a, i) => { const b = p.poly[(i + 1) % p.poly.length], n = nearest([x, z], a, b); if (n.far < best.far) best = {...n, plot: p, along: unit([b[0] - a[0], b[1] - a[1]])}; }); return best; };

  const put = (model, x, z, heading, {size = 1, y = null, lean = true, sink = 0, seed = 0, paint = WHITE, state = 0} = {}) => {
    const q = lean ? leaning(ground, x, z, heading) : about(heading), item = {model, x, y: (y ?? ground(x, z)) - sink, z, size, turn: q, seed, paint, state};
    items.push(item);
    return item;
  };
  /** Corners of a rectangle on the ground: across, along +z. */
  const plate = (x, z, h, x0, z0, x1, z1) => { const c = Math.cos(h), s = Math.sin(h); return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([a, b]) => [x + a * c + b * s, z - a * s + b * c]); };
  const solid = (item, h, [x0, z0, x1, z1], top, from = -.5) => solids.push({outline: plate(item.x, item.z, h, x0, z0, x1, z1), from: item.y + from, to: item.y + top, tag: 'thing'});
  const post = (item, r, top) => solids.push({at: [item.x, item.z], r, from: item.y - .5, to: item.y + top, tag: 'thing'});
  /** side: 0 when one sits looking ahead, 1 or -1 when one sits on the long side of it, looking to +x or -x. */
  const sit = (thing, item, kind, first = 0, side = 0) => (AROUND[item.model]?.seats ?? models[item.model].seats).forEach(([a, b, c], i) => {
    const [x, y, z] = spin(item.turn, [side ? a * side : a, b, c]), {back = null, rests = () => []} = AROUND[item.model] ?? {};
    seats.push({id: `t${thing}-${first + i}`, at: [item.x + x, item.y + y, item.z + z], heading: Math.atan2(...facing(item.turn)) + side * Math.PI / 2, kind, front: .45, back, rests: rests(i)});
  });

  /** Earth and a frame of stone around whatever grows in a paved place; a raised one with flowers around bushes and between the lanes. */
  const south = Math.max(...plan.coastRing.map(p => p[1])) - 30;
  const bedded = (x, z, h, bush = false) => {
    const road = plan.onRoad(x, z), block = plan.blocks.find(b => inside([x, z], b.poly));
    if (!road && (block ? GREEN.has(block.use) : !inside([x, z], plan.coastRing) && (z < south || plan.land.sand(x, z) > 0))) return;
    const raised = road || bush, item = put(raised ? 'bed' : 'pit', x, z, h, {seed: (x * .37 + z * .71) % 1 + 1});
    if (raised) solid(item, h, [-.95, -.95, .95, .95], .16);
  };

  /** The kind of tree for a place: every street has its own, squares and parks are mixed. */
  const streets = new Grid(24);
  for (const s of plan.streets) for (let i = 1; i < s.line.length; i++) { const [a, b] = [s.line[i - 1], s.line[i]], w = s.half + 7; streets.add([Math.min(a[0], b[0]) - w, Math.min(a[1], b[1]) - w, Math.max(a[0], b[0]) + w, Math.max(a[1], b[1]) + w], {s, a, b}); }
  const streetAt = p => { let best = null, d = 99; for (const {s, a, b} of streets.at(...p)) { const n = nearest(p, a, b).far; if (n < s.half + 6 && n < d) { d = n; best = s; } } return best; };
  const tree = (t, rng) => {
    const [x, z] = t.at, street = streetAt(t.at), pick = rng();
    let model, tint = null, k = t.scale;
    if (t.kind === 'palm') { model = 'date_palm'; k *= .82 + .3 * rng(); } else if (t.kind === 'olive') { model = 'olive'; k *= .9 + .35 * rng(); } else if (t.kind === 'bigtree') model = 'park_oak';
    else if (t.kind === 'pine') { model = pick < .3 ? 'cypress' : 'umbrella_pine'; k *= .72 + .3 * rng(); } else if (street) { model = street.id % 3 === 1 ? 'park_oak' : 'street_lime'; if (model === 'park_oak') k *= .52; tint = street.id; } else { model = pick < .6 ? 'street_lime' : pick < .85 ? 'park_oak' : 'cypress'; if (model === 'park_oak') k *= .6; }
    const wall = wallAt(x, z), room = wall.far - .25;
    if (model !== 'date_palm' && CROWN[model] * k > room) { if (model === 'park_oak') { model = 'street_lime'; k = t.scale; } if (CROWN[model] * k > room) k = Math.max(.55, room / CROWN[model]); }
    const greens = GREENS[model], item = put(model, x, z, t.turn + rng() * 6.283, {size: k, lean: false, sink: .06 + TRUNK[model] * k * slopeAt(ground, x, z), seed: rng(), paint: greens[(tint ?? Math.floor(rng() * greens.length)) % greens.length]});
    post(item, TRUNK[model] * k, 7 * k);
    bedded(x, z, t.turn);
  };

  /** What the plan has put where people walk or look: palms on crossings between the lanes, boulders on the paved quay, planters before the wide doors of offices (in the middle of a front). */
  const lobby = t => { const {plot, far: away, at} = wallAt(...t.at); return plot?.ground === 'lobby' && away < 4 && plot.poly.some((a, i) => plot.sides[i] === 'front' && far(at, mix(a, plot.poly[(i + 1) % plot.poly.length], .5)) < 3.2); };
  const wrong = t => t.kind === 'planter' && lobby(t) || ['tree', 'palm', 'planter'].includes(t.kind) && plan.crossings.some(c => onLine(t.at, c.ends).far < c.wide / 2 + .6) || t.kind === 'rock' && shoreAt(plan, t.at) === 'quay' || t.kind === 'tree' && Math.hypot(t.at[0] - plan.spawn[0], t.at[1] - plan.spawn[1]) < 5; // and nothing that takes the sun from whoever has just come in
  /** What the plan has put in the middle of a path of the park, the coast or the promenade stands beside it. */
  const ways = new Grid(24); for (const e of plan.walks.edges) if (e.kind === 'path' || e.kind === 'promenade') for (let i = 1; i < e.line.length; i++) { const [a, b] = [e.line[i - 1], e.line[i]]; ways.add([Math.min(a[0], b[0]) - 1, Math.min(a[1], b[1]) - 1, Math.max(a[0], b[0]) + 1, Math.max(a[1], b[1]) + 1], {a, b, half: e.half}); }
  /** The gate of the mosque is to be seen from the street: the olive before it stands aside, as far from it as the one on the other side. */
  const mosque = plan.things.find(t => t.kind === 'mosque')?.at, aside = t => {
    if (t.kind === 'olive' && mosque && Math.abs(t.at[0] - mosque[0]) < 3 && t.at[1] > mosque[1] && t.at[1] < mosque[1] + 30) return {...t, at: [mosque[0] + 8.8, t.at[1]]};
    if (BESIDE.has(t.kind)) for (const {a, b, half} of ways.at(...t.at)) { const n = nearest(t.at, a, b), l = Math.hypot(b[0] - a[0], b[1] - a[1]), w = half + (t.kind === 'rock' ? 2.6 : .8); if (n.far < .8) return {...t, at: [n.at[0] - (b[1] - a[1]) / l * w, n.at[1] + (b[0] - a[0]) / l * w]}; }
    return t;
  };

  /** An avenue of palms with benches leads from the street over the wide square to the big wheel. */
  const wheel = plan.things.find(t => t.kind === 'wheel'), avenue = wheel ? [18, 26, 34].flatMap((w, i) => [-1, 1].flatMap(side => [['palm', w, 0], ['bench', w + 4, -side * Math.PI / 2]].map(([kind, far, turn], k) => {
    const c = Math.cos(wheel.turn), e = Math.sin(wheel.turn); return {id: 9e4 + i * 4 + (side + 1) + k, kind, scale: 1, turn: wheel.turn + turn, at: [wheel.at[0] + c * side * 7 + e * far, wheel.at[1] - e * side * 7 + c * far]};
  }))) : [];

  for (const thing of [...plan.things, ...avenue]) {
    if (SIGHTS.has(thing.kind) || wrong(thing)) continue;
    const t = aside(thing);
    const rng = mulberry32(t.id * 7919 + 17), [x, z] = t.at, one = list => list[Math.floor(rng() * list.length)];
    if (['tree', 'palm', 'pine', 'olive', 'bigtree'].includes(t.kind)) tree(t, rng);
    else if (t.kind === 'bush') {
      const wild = !inside(t.at, plan.coastRing), model = !wild && rng() < .3 ? 'bougainvillea' : 'bush', size = t.scale * (wild ? 1.05 + .5 * rng() : .8 + .3 * rng());
      const item = put(model, x, z, rng() * 6.283, {size, sink: .05, seed: rng(), paint: one(GREENS[model])});
      post(item, .6 * size, 1.1 * size);
      bedded(x, z, t.turn, true);
    } else if (t.kind === 'lamp') post(put('lamp_street', x, z, t.turn, {lean: false, sink: .02}), .12, 7.4);
    else if (t.kind === 'lampold') post(put('lamp_lantern', x, z, t.turn, {lean: false, sink: .02}), .17, 3.8);
    else if (t.kind === 'walllamp') {
      const wall = wallAt(x, z);
      if (wall.far < .9) { // on the wall itself, looking away from it
        let out = inward(wall.along); if (inside([wall.at[0] + out[0] * .3, wall.at[1] + out[1] * .3], wall.plot.poly)) out = [-out[0], -out[1]];
        put('lamp_wall', wall.at[0], wall.at[1], Math.atan2(...out), {lean: false, y: ground(wall.at[0] + out[0], wall.at[1] + out[1]) + 2.75});
      } else post(put('lamp_lantern', x + Math.sin(t.turn) * .3, z + Math.cos(t.turn) * .3, t.turn, {lean: false, sink: .02}), .17, 3.8);
    } else if (t.kind === 'light') {
      const arm = plan.junctions[t.junction].arms[t.arm], street = plan.streets[arm.street], state = {junction: t.junction, group: t.group, crossing: arm.crossing};
      const mid = onLine(t.at, street.line), over = [2 * mid.at[0] - x, 2 * mid.at[1] - z];
      // One before the crossing on the right, one across the street: walkers see it from either side.
      for (const [model, at] of [['traffic_light_right', t.at], ['traffic_light', over]]) { const item = put(model, at[0], at[1], t.turn, {lean: false, sink: .02}); post(item, .13, 3.4); lights.push({item, ...state}); }
    } else if (t.kind === 'bench') { const item = put('bench', x, z, t.turn, {sink: .01}); solid(item, t.turn, [-.87, -.3, .87, .24], .46); solid(item, t.turn, [-.87, -.37, .87, -.27], .92, .4); sit(t.id, item, 'bench'); }
    else if (t.kind === 'bin') post(put('bin', x, z, t.turn, {seed: rng()}), .26, 1.08);
    else if (t.kind === 'bicycles') {
      const h = t.turn + Math.PI / 2, item = put('bike_rack', x, z, h), c = Math.cos(h), s = Math.sin(h); // the rack along the kerb, bicycles across
      for (const k of [-1.14, -.38, .38, 1.14]) if (rng() < .7) { const a = k + .12, b = .1 * rng(); put('bicycle', x + a * c + b * s, z - a * s + b * c, h + (rng() < .5 ? Math.PI : 0), {paint: one(PAINTS.bicycle), seed: rng()}); }
      solid(item, h, [-1.55, -.85, 1.6, .9], .95);
    } else if (t.kind === 'busstop') { const item = put('bus_stop', x, z, t.turn); for (const pane of [[-2.05, -.78, 2.05, -.7], [-2.05, -.78, -1.95, .75]]) solid(item, t.turn, pane, 1.15); /* the camera looks through the glass */ solid(item, t.turn, [1.95, -.78, 2.45, 1.15], 2.7); solid(item, t.turn, [-1.6, -.56, .6, -.2], .47); solids.push({outline: plate(x, z, t.turn, -2.1, -.85, 2.1, 1), from: item.y + 2.45, to: item.y + 2.62, tag: 'thing'}); sit(t.id, item, 'bench'); }
    else if (t.kind === 'planter') post(put(rng() < .45 ? 'planter_lavender' : 'planter', x, z, rng() * 6.283, {seed: rng()}), .6, .55);
    else if (t.kind === 'table') {
      const item = put('cafe_table', x, z, rng() * 6.283, {seed: rng()}), count = 2 + Math.floor(rng() * 2.6), start = (t.turnBy ?? 0) * 6.283;
      post(item, .33, .76);
      for (let i = 0; i < count; i++) {
        const w = start + i / count * 6.283 + (rng() - .5) * .3, d = .8 + .06 * rng(), chair = put('cafe_chair', x + Math.sin(w) * d, z + Math.cos(w) * d, w + Math.PI + (rng() - .5) * .25);
        solid(chair, Math.atan2(...facing(chair.turn)), [-.21, -.24, .21, .2], .45); sit(t.id, chair, 'chair', i);
      }
      const dir = [Math.cos(t.turn), -Math.sin(t.turn)];
      if (rng() < .55) { const w = start + Math.PI / count, p = put('parasol', x + Math.sin(w) * .98, z + Math.cos(w) * .98, w, {lean: false, paint: PAINTS.parasol[t.id % 2 ? 0 : 1], sink: .02}); post(p, .24, .3); post(p, .04, 2.2); }
      else if (rng() < .4) { const p = put('menu_board', x + dir[0] * 1.6, z + dir[1] * 1.6, t.turn + (rng() - .5) * .8); solid(p, Math.atan2(...facing(p.turn)), [-.3, -.2, .3, .2], .92); }
    } else if (t.kind === 'kiosk') { const item = put('kiosk', x, z, t.turn, {lean: false, sink: .04, paint: PAINTS.kiosk[t.id % 3]}); solid(item, t.turn, [-1.2, -1.05, 1.2, 1.1], 2.9); solid(item, t.turn, [-1.2, 1, 1.2, 1.35], 1.05); }
    else if (t.kind === 'stall') { const item = put(t.goods % 2 ? 'stall' : 'stall_teal', x, z, t.turn); solid(item, t.turn, [-1.45, -.35, 1.45, .75], 1); for (const [a, b] of [[-1.4, -.72], [1.4, -.72]]) solid(item, t.turn, [a - .05, b - .05, a + .05, b + .05], 2.3); solid(item, t.turn, [1.42, .35, 1.88, 1.18], .42); }
    else if (t.kind === 'parasol') {
      const color = t.color % 5, item = put(color < 2 ? 'beach_umbrella' : color < 4 ? 'beach_umbrella_red' : 'parasol', x, z, rng() * 6.283, {lean: false, paint: PAINTS.parasol[t.id % 5]}); post(item, .05, 2.1);
      const count = rng() < .65 ? 2 : 1, c = Math.cos(t.turn), s = Math.sin(t.turn);
      for (let i = 0; i < count; i++) {
        const a = (i ? -1 : 1) * (.72 + .1 * rng()), b = .25 + .3 * rng(), h = t.turn + (rng() - .5) * .16, bed = put('lounger', x + a * c + b * s, z - a * s + b * c, h, {paint: PAINTS.lounger[t.id % 3]});
        solid(bed, h, [-.34, -.62, .34, .97], .37); solid(bed, h, [-.34, -.97, .34, -.55], .66); sit(t.id, bed, 'lounger', i, i ? -1 : 1);
      }
    } else if (t.kind === 'boat') { const size = .92 + .3 * (t.size ?? 0), item = put('boat', x, z, t.turn, {lean: false, y: plan.sea - .21 * size, size, seed: rng(), paint: one(PAINTS.boat)}); solid(item, t.turn, [-.8 * size, -2.2 * size, .8 * size, 1.5 * size], .5 * size); }
    else if (t.kind === 'rock') {
      const big = t.scale * (.8 + .9 * rng() ** 2);
      for (let i = 0; i < 1 + Math.floor(rng() * 2.6); i++) {
        const size = i ? big * (.3 + .3 * rng()) : big, w = rng() * 6.283, d = i ? big * .95 + size * .5 : 0, item = put(`rock_${Math.floor(rng() * 2)}`, x + Math.sin(w) * d, z + Math.cos(w) * d, rng() * 6.283, {size, sink: .1 * size, seed: rng()});
        post(item, .78 * size, .95 * size);
      }
    }
  }
  hedges(plan, put, solids, wallAt, ground);
  return {items, solids, seats, lights};
}

const HIGH = 1.02, PIECE = 1.72; // metres: a piece is a little longer, so that they grow into each other

/** Around the gardens, once where two gardens meet, open before the door. */
function hedges(plan, put, solids, wallAt, ground) {
  const lots = new Map(plan.plots.filter(p => p.lot).map(p => [p.seed, p])), done = new Grid(8);
  for (const h of plan.hedges) {
    const rng = mulberry32(h.seed), lot = lots.get(h.seed), [door] = lot ? [doorOf(lot)] : [], gate = door && (door.at ?? door), paint = GREENS.hedge[Math.floor(rng() * GREENS.hedge.length)];
    for (let i = 1; i < h.line.length; i++) {
      const line = [h.line[i - 1], h.line[i]], l = lengthOf(line), d = unit([line[1][0] - line[0][0], line[1][1] - line[0][1]]), n = Math.max(1, Math.round((l - .6) / PIECE)), wide = (l - .6) / n, centre = [(line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2];
      let into = inward(d); if (!inside([centre[0] + into[0], centre[1] + into[1]], h.line)) into = [-into[0], -into[1]];
      const open = gate ? onLine(gate, line).along : l / 2, front = i - 1 === h.front;
      let run = null;
      const close = () => { if (run) { const [a, b] = run, w = .34, top = ground(...a) + HIGH; solids.push({outline: [[a[0] + into[0] * w, a[1] + into[1] * w], [b[0] + into[0] * w, b[1] + into[1] * w], [b[0] - into[0] * w, b[1] - into[1] * w], [a[0] - into[0] * w, a[1] - into[1] * w]], from: top - 2.5, to: top + .1, tag: 'hedge'}); run = null; } };
      for (let k = 0; k < n; k++) {
        const s = .3 + wide * (k + .5), p = along(line, s).at, x = p[0] + into[0] * .5, z = p[1] + into[1] * .5;
        const taken = done.at(...p).some(q => far(q, p) < 1.15), near = wallAt(x, z);
        if (front && Math.abs(s - open) < 2.1 + wide / 2 || taken || near.far < .8 || inside([x, z], near.plot?.poly ?? []) || plan.onRoad(x, z)) { close(); continue; }
        done.add([p[0] - 2, p[1] - 2, p[0] + 2, p[1] + 2], p);
        put('hedge', x, z, Math.atan2(d[1], d[0]) * -1 + (rng() < .5 ? Math.PI : 0), {size: wide / PIECE * (1 + .04 * rng()), sink: .06, seed: rng(), paint});
        const a = [x - d[0] * wide / 2, z - d[1] * wide / 2], b = [x + d[0] * wide / 2, z + d[1] * wide / 2];
        if (run && Math.abs(ground(...run[0]) - ground(...b)) < .25) run[1] = b; else { close(); run = [a, b]; }
      }
      close();
    }
  }
}

const slopeAt = (ground, x, z, e = .5) => Math.min(.4, Math.hypot(ground(x - e, z) - ground(x + e, z), ground(x, z - e) - ground(x, z + e)) / (2 * e));

// ---- turns as quaternions

const about = h => [0, Math.sin(h / 2), 0, Math.cos(h / 2)];
/** A turn about y, then leaning with the slope of the ground. */
function leaning(ground, x, z, h) {
  const e = .5, nx = (ground(x - e, z) - ground(x + e, z)) / (2 * e), nz = (ground(x, z - e) - ground(x, z + e)) / (2 * e), l = Math.hypot(nx, nz);
  if (l < .004 || l > .35) return about(h); // level, or the edge of a kerb
  const a = Math.atan(l) / 2, s = Math.sin(a) / l, [ax, az, w] = [nz * s, -nx * s, Math.cos(a)], [, y, , c] = about(h);
  return [ax * c - az * y, w * y, az * c + ax * y, w * c]; // slope * turn
}
const spin = ([x, y, z, w], [a, b, c]) => { const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a); return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx]; };
const facing = q => { const [x, , z] = spin(q, [0, 0, 1]); return [x, z]; };

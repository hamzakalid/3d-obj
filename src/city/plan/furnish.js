// What stands about: trees, lamps, benches, stalls, parked cars, boats. Only names and places; how they look is the world's business.
import {mulberry32} from '../../engine/body.js';
import {along, box, far, Grid, inside, inset, inward, lengthOf, mix, onLine, sub, unit} from './flat.js';

/** Room that a thing takes up, as a circle in metres, for keeping others away. */
const ROOM = {lamp: .5, tree: 1.3, palm: 1, pine: 1.6, bigtree: 2.6, olive: 1.4, bench: 1.1, bin: .5, planter: 1, table: 1.5, stall: 2.4, parasol: 1.8, busstop: 2.6, kiosk: 2.8, bush: .9, rock: 1.4, light: .5, boat: 3, signpost: .4, bicycles: 1.4, hydrant: .4};
const turnTo = ([x, z]) => Math.atan2(x, z); // about the y axis, for things that look along +z

/**
 * things: [{id, kind, at: [x, z], turn, scale}], parked: [{id, at, turn, seed}] cars beside the kerb,
 * hedges: [{line, kind}] around gardens.
 */
export function furnish(plan) {
  const rng = mulberry32(plan.seed * 65537 + 99), things = [], parked = [], hedges = [], taken = new Grid(8), {land} = plan;
  const free = (at, room) => !taken.at(at[0], at[1]).some(t => far(t.at, at) < t.room + room);
  const put = (kind, at, look = [0, 1], {scale = 1, room = ROOM[kind] ?? 1, force = false, ...more} = {}) => {
    if (!force && (!free(at, room) || kind !== 'palm' && plan.onRoad(...at))) return null;
    const thing = {id: things.length, kind, at, turn: turnTo(look), scale, ...more};
    things.push(thing);
    keep(at, room);
    return thing;
  };
  const keep = (at, room) => taken.add([at[0] - 6 - room, at[1] - 6 - room, at[0] + 6 + room, at[1] + 6 + room], {at, room});
  const grown = () => .85 + .35 * rng();

  // Nothing blocks a crossing or a door.
  for (const c of plan.crossings) for (const end of c.ends) keep(end, c.wide / 2 + 1);

  plan.streets.forEach(s => {
    const a = armOf(plan, s, 'a'), b = armOf(plan, s, 'b'), from = a + 3, to = s.length - b - 3, shut = plan.crossings.filter(c => c.street === s.id && c.junction === null);
    const clear = at => !shut.some(c => Math.abs(c.along - at) < 8);
    const beside = (at, side, off) => { const p = along(s.line, at), n = inward(p.dir); return {at: [p.at[0] + n[0] * side * off, p.at[1] + n[1] * side * off], out: [n[0] * side, n[1] * side], dir: p.dir}; };
    const step = s.kind === 'avenue' ? 26 : 30, kerb = s.half + .75;
    for (let at = from + 4, k = 0; at < to; at += step / 2, k++) {
      if (!clear(at)) continue;
      for (const side of [1, -1]) {
        const p = beside(at, side, kerb);
        if (s.kind === 'avenue' ? k % 2 === 0 : (k + (side + 1) / 2) % 2 === 0) put(s.kind === 'local' ? 'lampold' : 'lamp', p.at, [-p.out[0], -p.out[1]], {room: .5});
        else if (s.kind !== 'local') put('tree', beside(at, side, kerb + .25).at, p.dir, {scale: grown()});
      }
      if (s.median) for (const more of [0, step / 4]) put('palm', beside(at + more, 1, 0).at, [Math.sin(k), Math.cos(k)], {scale: grown()});
    }
    if (s.kind !== 'local') for (let at = from + 14; at < to; at += 38 + 20 * rng()) {
      const side = rng() < .5 ? 1 : -1, p = beside(at, side, kerb + .1);
      if (!clear(at)) continue;
      put('bench', p.at, p.out);
      put('bin', beside(at + 1.9, side, kerb).at, p.out);
      if (rng() < .3) put('bicycles', beside(at + 6, side, kerb + .5).at, p.dir);
    }
    if (s.kind === 'avenue' && s.length > 90) { const side = rng() < .5 ? 1 : -1, p = beside((from + to) / 2, side, s.half + 1.9); put('busstop', p.at, [-p.out[0], -p.out[1]]); }
    if (s.parking) for (const side of [1, -1]) for (let at = from + 6; at < to - 3; at += 6.1) {
      if (!clear(at) || rng() > .55) continue;
      const p = beside(at, side, s.half - 1.12);
      parked.push({id: parked.length, at: p.at, turn: turnTo(p.dir.map(v => v * side)), seed: Math.floor(rng() * 2 ** 31)});
    }
  });
  // Lights stand on the right before each junction.
  for (const j of plan.junctions) if (j.lights) j.arms.forEach((arm, i) => {
    const s = plan.streets[arm.street], p = along(s.line, arm.end === 'a' ? arm.clear + 4.6 : s.length - arm.clear - 4.6), out = arm.dir, n = inward([-out[0], -out[1]]);
    put('light', [p.at[0] + n[0] * (s.half + .6), p.at[1] + n[1] * (s.half + .6)], out, {force: true, junction: j.index, arm: i, group: arm.group, reach: s.half * .55});
  });

  // Streets for walkers: tables before the cafes, trees in the middle of the wide ones.
  for (const e of plan.net.edges) if (e.kind === 'walk') for (let at = 7; at < e.length - 5; at += 9) {
    const p = along(e.line, at), n = inward(p.dir), k = Math.round(at / 9), side = k % 2 ? 1 : -1, off = d => [p.at[0] + n[0] * d, p.at[1] + n[1] * d];
    if (k % 3 === 0) put('lampold', off(side * .2), n);
    else if (rng() < .5) put('planter', off(0), p.dir);
    if (rng() < .75) put('table', off(side * 3.1), n, {turnBy: rng()});
    if (rng() < .5) put('table', off(-side * 3.1), n, {turnBy: rng()});
  } else if (['souk', 'alley'].includes(e.kind)) for (let at = 8; at < e.length - 6; at += 17) {
    const p = along(e.line, at), n = inward(p.dir), side = rng() < .5 ? 1 : -1;
    put('walllamp', [p.at[0] + n[0] * side * (e.half - .05), p.at[1] + n[1] * side * (e.half - .05)], [-n[0] * side, -n[1] * side], {room: .3});
  }

  for (const b of plan.blocks) {
    const scatter = (kinds, count, by, ok = () => true) => {
      const inner = inset(b.poly, by), [x0, z0, x1, z1] = b.box;
      for (let i = 0, left = count * 12; left > 0 && i < count; left--) {
        const at = [x0 + (x1 - x0) * rng(), z0 + (z1 - z0) * rng()], [kind, room] = kinds[Math.floor(rng() * kinds.length)];
        if (inside(at, inner) && ok(at) && put(kind, at, [Math.sin(i), Math.cos(i * 2.1)], {scale: grown(), room})) i++;
      }
    };
    const houses = plan.plots.filter(p => p.block === b.id), open = at => !houses.some(h => inside(at, h.poly) || onLine(at, h.poly, true).far < 2.5);
    if (b.use === 'square') {
      put('fountain', b.at, [0, 1], {room: 7});
      for (let i = 0; i < 8; i++) { const w = (i + .5) / 8 * 2 * Math.PI, d = [Math.cos(w), Math.sin(w)]; put('bench', [b.at[0] + d[0] * 14, b.at[1] + d[1] * 14], [-d[0], -d[1]]); }
      const line = inset(b.poly, 4.5), l = lengthOf([...line, line[0]]);
      for (let i = 0; i < 24; i++) { const p = along([...line, line[0]], l * (i + .5) / 24); put(i % 3 === 2 ? 'lampold' : 'tree', p.at, inward(p.dir), {scale: .9 + .2 * rng()}); }
    } else if (b.use === 'market') {
      const [x0, z0, x1, z1] = b.box, inner = inset(b.poly, 5);
      for (let z = z0 + 6, row = 0; z < z1 - 4; z += 6.2, row++) for (let x = x0 + 5; x < x1 - 4; x += 4.6) if (inside([x, z], inner) && Math.abs(x - b.at[0]) > 2.6 && far([x, z], b.at) > 5) put('stall', [x, z], [0, row % 2 ? 1 : -1], {room: 2, goods: Math.floor(rng() * 6)});
    } else if (b.use === 'park') {
      const line = plan.paths, off = at => Math.min(...line.map(p => onLine(at, p.line).far - p.half));
      const [cx, cz] = land.lake.reduce((s, p) => [s[0] + p[0] / land.lake.length, s[1] + p[1] / land.lake.length], [0, 0]);
      put('pavilion', [cx - 66, cz + 72], [1, -.6], {room: 7});
      put('playground', [cx + 60, cz + 62], [0, 1], {room: 11});
      put('kiosk', [cx + 6, cz + 47], [0, -1]);
      for (const p of line) for (let at = 6, k = 0; at < lengthOf(p.line) - 4; at += 13, k++) {
        const q = along(p.line, at), n = inward(q.dir), side = k % 2 ? 1 : -1, spot = [q.at[0] + n[0] * side * (p.half + .9), q.at[1] + n[1] * side * (p.half + .9)];
        if (land.toLake(...spot) < -3) put(k % 3 === 1 ? 'bench' : k % 3 === 2 ? 'lampold' : 'bush', spot, [-n[0] * side, -n[1] * side]);
      }
      scatter([['bigtree', 4.2], ['tree', 3.2], ['pine', 3.4], ['tree', 3.2]], 150, 4, at => off(at) > 2 && land.toLake(...at) < -6);
      scatter([['bush', 1.4]], 70, 3, at => off(at) > 1 && land.toLake(...at) < -5);
    } else if (b.use === 'mosque') {
      put('mosque', b.at, sub(plan.places.find(p => p.id === 'mosque').at, b.at), {room: 22});
      scatter([['palm', 2], ['olive', 2]], 7, 3.5);
    } else if (b.use === 'museum') {
      put('museum', b.at, sub(plan.places.find(p => p.id === 'museum').at, b.at), {room: 34});
      scatter([['tree', 2.6], ['palm', 2], ['bench', 1.5], ['planter', 1.4]], 26, 4);
    } else if (b.use === 'sports') {
      put('pitch', b.at, [0, 1], {room: 42});
      scatter([['tree', 3], ['pine', 3], ['bench', 2]], 34, 5);
    } else if (b.use === 'houses') {
      for (const h of houses) {
        hedges.push({line: [...h.lot, h.lot[0]], front: h.sides.indexOf('front'), seed: h.seed});
        for (let i = 0; i < 4; i++) { const at = mix(mix(h.lot[0], h.lot[1], .12 + .76 * rng()), mix(h.lot[3], h.lot[2], .12 + .76 * rng()), rng()); if (open(at) && onLine(at, h.lot, true).far > 1.6) put(['tree', 'olive', 'palm', 'bush'][i], at, [rng(), rng()], {scale: grown() * .85}); }
      }
    } else if (b.use === 'towers') scatter([['tree', 2.4], ['planter', 1.6], ['bench', 1.6], ['palm', 2]], 26, 3, open);
    else scatter([['tree', 3], ['olive', 2.4], ['bush', 1.6]], b.use === 'old' ? 6 : 12, 12, open);
  }

  // The sea side.
  const prom = plan.walks.coast.promenade, l = lengthOf(prom);
  for (let at = 70; at < l; at += 126) { const p = along(prom, at), n = inward(p.dir); put('kiosk', [p.at[0] - n[0] * 5.5, p.at[1] - n[1] * 5.5], n); }
  for (let at = 5, k = 0; at < l; at += 9, k++) {
    const p = along(prom, at), n = inward(p.dir), back = [p.at[0] - n[0] * 3.6, p.at[1] - n[1] * 3.6], front = [p.at[0] + n[0] * 3.4, p.at[1] + n[1] * 3.4];
    if (k % 3 === 1) put('lampold', back, n); else put('palm', back, n, {scale: grown()});
    if (k % 3 === 0) put('bench', front, n);
  }
  for (let at = 40; at < lengthOf(land.beach) - 40; at += 7.5) for (const down of [9, 16]) {
    const p = along(land.beach, at + 6 * rng()), n = inward(p.dir);
    if (rng() < .5) put('parasol', [p.at[0] + n[0] * (down + 3 * rng()), p.at[1] + n[1] * (down + 3 * rng())], n, {color: Math.floor(rng() * 5)});
  }
  for (const pier of plan.piers) {
    const d = unit(sub(pier.to, pier.from)), n = inward(d), long = far(pier.from, pier.to);
    if (pier.id.startsWith('dock')) for (let at = 14; at < long - 4; at += 11) for (const side of [1, -1]) if (rng() < .8) put('boat', [pier.from[0] + d[0] * at + n[0] * side * (pier.half + 2.6), pier.from[1] + d[1] * at + n[1] * side * (pier.half + 2.6)], [n[0] * side, n[1] * side], {size: rng(), room: 3.5});
    if (pier.id === 'pier') for (let at = 10; at < long; at += 15) for (const side of [1, -1]) put(at % 30 < 15 ? 'lampold' : 'bench', [pier.from[0] + d[0] * at + n[0] * side * (pier.half - .5), pier.from[1] + d[1] * at + n[1] * side * (pier.half - .5)], [-n[0] * side, -n[1] * side]);
  }
  const mole = plan.piers.find(p => p.id === 'mole'), wheel = plan.places.find(p => p.id === 'wheel');
  put('lighthouse', mole.to, [0, 1], {force: true, room: 5});
  put('wheel', wheel.look, sub(wheel.at, wheel.look), {force: true, room: 14});
  // The wild side.
  const coast = plan.coast, wild = inset(coast, 7), [x0, z0, x1, z1] = box(coast);
  for (let i = 0, n = 0; i < 9000 && n < 330; i++) {
    const at = [x0 + (x1 - x0) * rng(), z0 + (z1 - z0) * rng()];
    if (at[1] > 296 || at[0] < -412 && at[1] > -176 || !inside(at, wild) || inside(at, plan.coastRing) || onLine(at, plan.coastRing, true).far < 7 || onLine(at, plan.coastPath).far < 2.6) continue;
    const [kind, room] = [['pine', 3], ['bush', 1.5], ['rock', 1.6], ['olive', 2.4], ['bush', 1.5]][Math.floor(rng() * 5)];
    if (put(kind, at, [rng() - .5, rng() - .5], {scale: grown(), room})) n++;
  }
  for (let at = 20; at < lengthOf(plan.coastPath) - 10; at += 46) { const p = along(plan.coastPath, at), n = inward(p.dir); put('bench', [p.at[0] + n[0] * 1.9, p.at[1] + n[1] * 1.9], [-n[0], -n[1]]); }
  return {things, parked, hedges};
}

const armOf = (plan, s, end) => { for (const j of plan.junctions) for (const a of j.arms) if (a.street === s.id && a.end === end) return a.stop; return 6; };

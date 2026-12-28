// Where cars drive: lanes along the streets, and the ways across each junction. Traffic keeps to the right.
import {along, far, lengthOf, onLine, part, resample, shift, sub, unit, crossing, mix} from './flat.js';

const ZEBRA = 4; // metres wide
const PHASE = 14, CLEAR = 3; // seconds of green for one pair of arms, and of red for everybody after it

export function lanesOf({net, streets, islands}) {
  // How far each street stays clear of the middle of a junction: behind the rounded kerbs and the zebra crossing.
  const corners = islands.flatMap(i => i.corners), junctions = new Map();
  for (const s of streets) for (const end of ['a', 'b']) {
    const id = s[end], at = net.nodes[id].at;
    if (!junctions.has(id)) junctions.set(id, {id, at, arms: []});
    const line = end === 'a' ? s.line : [...s.line].reverse(), near = corners.filter(c => far(c, at) < 26).map(c => onLine(c, line)).filter(n => n.far < s.half + 1.5);
    junctions.get(id).arms.push({street: s, end, dir: unit(sub(along(line, 12).at, line[0])), clear: Math.max(4, ...near.map(n => n.along)) + 4.5});
  }
  const list = [...junctions.values()].map((j, i) => ({...j, index: i}));
  const crossings = [];
  for (const j of list) {
    j.lights = j.arms.length > 2;
    // Two groups of arms that lie opposite each other take turns.
    const axis = j.arms.reduce((best, a) => (a.street.half > best.street.half ? a : best), j.arms[0]).dir;
    for (const arm of j.arms) {
      arm.group = Math.abs(arm.dir[0] * axis[0] + arm.dir[1] * axis[1]) > .7 ? 0 : 1;
      arm.stop = arm.clear + ZEBRA + 1.2;
      if (!j.lights) continue;
      const {street: s, end} = arm, middle = arm.clear + ZEBRA / 2, p = along(s.line, end === 'a' ? middle : s.length - middle), n = [-p.dir[1], p.dir[0]];
      arm.crossing = crossings.length;
      crossings.push({id: crossings.length, junction: j.index, group: arm.group, street: s.id, along: end === 'a' ? middle : s.length - middle, at: p.at, dir: p.dir, half: s.half, wide: ZEBRA,
        ends: [1, -1].map(k => [p.at[0] + n[0] * k * (s.half + 1), p.at[1] + n[1] * k * (s.half + 1)])});
    }
  }
  // Where a street for walkers comes out on one for cars, cars give way.
  for (const s of streets) for (const mark of s.marks) {
    const walkers = net.nodes[mark.node].arms.filter(a => !a.edge.drive);
    if (!walkers.some(a => a.edge.kind !== 'alley')) continue;
    const p = along(s.line, mark.along), n = [-p.dir[1], p.dir[0]];
    crossings.push({id: crossings.length, junction: null, street: s.id, along: mark.along, at: p.at, dir: p.dir, half: s.half, wide: 5, ends: [1, -1].map(k => [p.at[0] + n[0] * k * (s.half + 1), p.at[1] + n[1] * k * (s.half + 1)])});
  }

  const lanes = [], arriving = new Map(), leaving = new Map(), put = (map, key, lane) => map.set(key, [...(map.get(key) ?? []), lane]);
  for (const s of streets) for (const forth of [true, false]) for (let k = 0; k < s.lanes; k++) {
    const [from, to] = forth ? [s.a, s.b] : [s.b, s.a], armAt = (id, end) => junctions.get(id).arms.find(a => a.street === s && a.end === end);
    const start = armAt(from, forth ? 'a' : 'b'), stop = armAt(to, forth ? 'b' : 'a'), line = forth ? s.line : [...s.line].reverse();
    const mid = part(line, start.clear, s.length - stop.stop), lane = {
      id: lanes.length, street: s.id, forth, index: k, last: k === s.lanes - 1, first: k === 0, speed: s.speed, line: shift(mid, s.median / 2 + s.lane * (k + .5)),
      stop: {junction: list.findIndex(j => j.id === to), group: stop.group}, next: []
    };
    lane.length = lengthOf(lane.line);
    // Places on the way where walkers may cross without lights.
    lane.giveWay = crossings.filter(c => c.junction === null && c.street === s.id).map(c => ({crossing: c.id, along: onLine(c.at, lane.line).along - c.wide / 2 - 1.5}));
    lanes.push(lane);
    put(arriving, `${to}`, lane);
    put(leaving, `${from}`, lane);
  }
  const ways = lanes.length;
  for (const j of list) {
    const from = arriving.get(`${j.id}`) ?? [], to = leaving.get(`${j.id}`) ?? [], pairs = [];
    for (const a of from) for (const b of to) if (a.street !== b.street) { // nobody turns round
      const u = unit(sub(a.line.at(-1), a.line.at(-2))), v = unit(sub(b.line[1], b.line[0])), turn = u[0] * v[1] - u[1] * v[0], on = u[0] * v[0] + u[1] * v[1];
      const way = on > .75 ? 'straight' : turn > 0 ? 'right' : 'left';
      const fits = way === 'straight' ? a.index === b.index || (a.last && b.last && a.index > b.index) || (a.last && b.index > a.index) : way === 'right' ? a.last && b.last : a.first && b.first;
      pairs.push({a, b, u, v, way, fits, off: Math.abs(a.index - b.index)});
    }
    // Where a street ends, all of its lanes have to turn, and all lanes that begin need somebody to use them.
    const best = list => list.sort((p, q) => p.off - q.off)[0];
    for (const a of from) if (!pairs.some(p => p.a === a && p.fits)) best(pairs.filter(p => p.a === a)).fits = true;
    for (const b of to) if (!pairs.some(p => p.b === b && p.fits)) best(pairs.filter(p => p.b === b)).fits = true;
    for (const {a, b, u, v, way} of pairs.filter(p => p.fits)) {
      const line = curve(a.line.at(-1), u, b.line[0], v);
      const lane = {id: lanes.length, junction: j.index, way, from: a.id, to: b.id, line, length: lengthOf(line), speed: way === 'straight' ? Math.min(a.speed, b.speed) : 5.5, next: [b.id], group: a.stop.group};
      lanes.push(lane);
      a.next.push(lane.id);
    }
  }
  // Ways across a junction that touch each other.
  for (const j of list) {
    const inner = lanes.slice(ways).filter(l => l.junction === j.index);
    for (const a of inner) a.conflicts = inner.filter(b => b !== a && b.from !== a.from && touches(a.line, b.line)).map(b => b.id);
  }
  return {junctions: list.map(({id, at, index, lights, arms}) => ({index, node: id, at, lights, arms: arms.map(({street, end, dir, clear, stop, group, crossing}) => ({street: street.id, end, dir, clear, stop, group, crossing}))})), crossings, lanes};
}

/** What the lights of a junction show at a moment (seconds of the shared clock): for each group of arms 'go', 'soon' or 'stop'. */
export function lights(junction, time) {
  const round = 2 * (PHASE + CLEAR), t = ((time + junction.index * 5.3) % round + round) % round, now = Math.floor(t / (PHASE + CLEAR)), into = t % (PHASE + CLEAR);
  return [0, 1].map(group => (group !== now ? 'stop' : into < PHASE - 2.5 ? 'go' : into < PHASE ? 'soon' : 'stop'));
}

/** Whether walkers may start over a crossing: the cars of that street have to wait for long enough. */
export function mayWalk(crossing, junction, time) {
  if (!junction?.lights) return true;
  return lights(junction, time)[crossing.group] === 'stop' && lights(junction, time + 7)[crossing.group] === 'stop';
}

function curve(p, u, q, v) {
  const d = far(p, q), hit = crossing(p, [p[0] + u[0] * d * 2, p[1] + u[1] * d * 2], q, [q[0] - v[0] * d * 2, q[1] - v[1] * d * 2]);
  const c1 = hit ? mix(p, hit.at, .62) : [p[0] + u[0] * d / 3, p[1] + u[1] * d / 3], c2 = hit ? mix(q, hit.at, .62) : [q[0] - v[0] * d / 3, q[1] - v[1] * d / 3];
  const points = Array.from({length: 13}, (_, i) => {
    const t = i / 12, s = 1 - t, w = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
    return [0, 1].map(k => p[k] * w[0] + c1[k] * w[1] + c2[k] * w[2] + q[k] * w[3]);
  });
  return resample(points, 1.5);
}

function touches(one, two) {
  return one.some(p => onLine(p, two).far < 2);
}


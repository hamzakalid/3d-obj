// Which sights there are and where: read from the plan, so that all players and the worker that builds them agree.
import {far, inside, mix, onLine} from '../../plan/flat.js';
import {hump, humpAt} from './deck.js';
import {buildFountain} from './fountain.js';
import {buildHarbour} from './harbour.js';
import {buildLighthouse} from './lighthouse.js';
import {buildMosque} from './mosque.js';
import {buildMuseum} from './museum.js';
import {buildPavilion} from './pavilion.js';
import {buildPier} from './pier.js';
import {buildPitch} from './pitch.js';
import {buildPlayground} from './playground.js';
import {buildTower} from './tower.js';
import {buildWheel} from './wheel.js';

export const BUILDERS = {mosque: buildMosque, museum: buildMuseum, tower: buildTower, lighthouse: buildLighthouse, wheel: buildWheel, fountain: buildFountain, pavilion: buildPavilion, pitch: buildPitch, playground: buildPlayground, harbour: buildHarbour, pier: buildPier};

export const LANDING = 8.4; // metres before the plan's pier where its deck begins: at the promenade, above the first sand

const isDock = p => p.id.startsWith('dock');
export const MOLE = {edge: .14, off: .55}; // the edge stone lies slanting across the beginning of the mole
/** Metres from the beginning of a dock to the edge of the quay below it. */
function edgeOf(plan, {from, to}) { const l = far(from, to); let w = 0; while (w < l && inside(mix(from, to, w / l), plan.coast)) w += .05; return w; }

/** Where my boards lie higher than the plan's ground: at the beginning of the long pier (or passers-by, who ask the plan, would walk in the sand below), and where docks and mole cross the edge stone of the quay. Changes the plan in place. */
export function layDeck(plan) {
  const below = plan.ground, high = below(...mix(plan.piers[0].from, plan.piers[0].to, .5));
  const decks = plan.piers.map(p => { const l = far(p.from, p.to), line = isDock(p) ? hump(edgeOf(plan, p)) : p.id === 'mole' && hump(MOLE.edge, MOLE.off); return {at: p.from, half: p.half, d: [(p.to[0] - p.from[0]) / l, (p.to[1] - p.from[1]) / l], lift: line ? w => humpAt(line, w) : () => 0, ends: line ? [line[0][0], line[3][0]] : [-LANDING, 0]}; });
  plan.ground = (x, z) => {
    const y = below(x, z);
    for (const {at, half, d, lift, ends} of decks) { const a = x - at[0], b = z - at[1], w = a * d[0] + b * d[1]; if (w > ends[0] && w < ends[1] && Math.abs(b * d[0] - a * d[1]) < half) return Math.max(y, high + lift(w)); }
    return y;
  };
  return plan;
}

/** [{id, at, turn, y, size: metres from the middle to its edge, ...}]: plain data, may be sent to a worker. */
export function sitesOf(plan) {
  const thing = kind => plan.things.find(t => t.kind === kind), highest = (at, r) => { let y = -1e9; for (let i = 0; i < 40; i++) for (const k of [0, .4, .7, 1]) { const a = i / 40 * 2 * Math.PI; y = Math.max(y, plan.ground(at[0] + Math.sin(a) * r * k, at[1] + Math.cos(a) * r * k)); } return y; };
  const on = (id, kind, size) => { const t = thing(kind); return t && {id, at: t.at, turn: t.turn, y: plan.ground(...t.at), size}; };
  const out = [on('museum', 'museum', 34), on('fountain', 'fountain', 8), on('pavilion', 'pavilion', 7), on('wheel', 'wheel', 24)];
  const mosque = thing('mosque'), pitch = thing('pitch'), play = thing('playground'), mole = plan.piers.find(p => p.id === 'mole'), pier = plan.piers.find(p => p.id === 'pier'), plot = plan.plots.find(p => p.landmark === 'sky-tower');
  if (mosque) out.push({id: 'mosque', at: mosque.at, turn: 0, y: highest(mosque.at, 22) + .3, size: 24});
  if (pitch) out.push({id: 'pitch', at: pitch.at, turn: 0, y: 2.68, size: 42});
  if (play) out.push({id: 'playground', at: play.at, turn: 0, y: 1.16, size: 13});
  if (mole) { const l = far(mole.from, mole.to), d = [(mole.to[0] - mole.from[0]) / l, (mole.to[1] - mole.from[1]) / l]; out.push({id: 'lighthouse', at: [mole.to[0] + d[0] * 6.5, mole.to[1] + d[1] * 6.5], turn: Math.atan2(-d[0], -d[1]), y: plan.ground(...mix(mole.from, mole.to, .9)), size: 12, mole: {long: l, half: mole.half, ...MOLE}, middle: mix(mole.from, mole.to, .5), reach: l / 2 + 8}); }
  if (pier) out.push({id: 'pier', at: pier.from, turn: Math.atan2(pier.to[0] - pier.from[0], pier.to[1] - pier.from[1]), y: plan.ground(...pier.to), size: 10, long: far(pier.from, pier.to), half: pier.half, start: -LANDING, middle: mix(pier.from, pier.to, .5), reach: far(pier.from, pier.to) / 2 + 6});
  if (plot) { const [a, b, c, d] = plot.poly, e = far(a, b); out.push({id: 'tower', at: mix(mix(a, c, .5), mix(b, d, .5), .5), turn: Math.atan2((b[1] - a[1]) / e, -(b[0] - a[0]) / e), y: plan.ground(...mix(a, b, .5)), size: 46}); }
  const dock = plan.piers.find(p => p.id === 'dock-b'), next = plan.piers.find(p => p.id === 'dock-c');
  if (dock && next) { const at = mix(dock.from, next.from, .5), road = onLine(at, plan.coastRing, true).at; out.push({id: 'harbour', at: mix(at, road, .5), turn: Math.atan2(at[0] - road[0], at[1] - road[1]), y: plan.ground(...mix(at, road, .5)), size: 34, deep: far(at, road), docks: plan.piers.filter(isDock).map(p => ({...p, edge: edgeOf(plan, p)})), reach: 125}); }
  return out.filter(Boolean);
}

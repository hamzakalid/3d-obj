// What is heard where and when, worked out from the plan of the town: only numbers, no sound. sound.js turns them into loudness.
import {far, Grid, inside, onLine} from '../plan/flat.js';

const ease = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
/** 1 up to `full` metres, 0 from `gone` on, quick at first and slow at the end, as sound dies away. */
export const fall = (d, full, gone) => Math.max(0, 1 - Math.max(0, d - full) / (gone - full)) ** 2.2;
/** A value through the day: [[hour, value], ...] from 0 to 24. */
const daily = rows => hour => { const i = Math.max(1, rows.findIndex(([t]) => hour <= t)), [a, u] = rows[i - 1], [b, v] = rows[i]; return u + (v - u) * ease((hour - a) / (b - a)); };

/** How the wind blows, 0..1, at a moment of the shared clock: heard in the leaves and seen in them. */
export const wind = t => Math.min(1, Math.max(0, .5 + .32 * Math.sin(t / 5.3) + .25 * Math.sin(t / 2.17 + 1) + .2 * Math.sin(t / 13.7)));
/** How much goes on in the streets, how dark it is to the ear, when birds sing, and when people sit and talk outside. */
export const busy = daily([[0, .22], [3, .08], [5, .14], [8, .95], [10, .8], [16, .85], [18, 1], [21, .6], [24, .22]]);
export const hush = daily([[0, 1], [4.5, 1], [6.5, 0], [19.5, 0], [22, 1], [24, 1]]);
export const singing = daily([[0, 0], [4.6, 0], [5.6, 1], [9, .75], [14, .4], [18, .7], [19.6, .5], [20.4, 0], [24, 0]]);
export const talking = daily([[0, .15], [2, 0], [7, .05], [10, .8], [13, 1], [16, .8], [19, 1], [22.5, .6], [24, .15]]);
const TRAFFIC = {avenue: 1, street: .6, local: .3}, LEAFY = {tree: 1, bigtree: 2.4, pine: 1.3, olive: .7, palm: .5, bush: .15}, GREEN = new Set(['park', 'houses', 'flats', 'terrace', 'sports']), HEAR = 120, TREES = 26;

export class Places {
  /** ground(x, z): the height that is drawn, where it is softer than that of the plan. */
  constructor(plan, ground = plan.ground) {
    Object.assign(this, {plan, ground, streets: new Grid(48), trees: new Grid(16), blocks: new Grid(32)});
    for (const s of plan.net.edges) {
      const xs = s.line.map(p => p[0]), zs = s.line.map(p => p[1]);
      this.streets.add([Math.min(...xs) - HEAR, Math.min(...zs) - HEAR, Math.max(...xs) + HEAR, Math.max(...zs) + HEAR], s);
    }
    for (const t of plan.things) if (LEAFY[t.kind]) this.trees.add([t.at[0], t.at[1], t.at[0], t.at[1]], t);
    for (const b of plan.blocks) this.blocks.add(b.box, b);
    this.market = plan.blocks.find(b => b.use === 'market'); this.square = plan.blocks.find(b => b.use === 'square');
    this.fountain = plan.things.find(t => t.kind === 'fountain')?.at ?? null;
    this.promenade = plan.walks.coast.promenade; this.pitch = plan.things.find(t => t.kind === 'pitch')?.at ?? null;
  }

  block(x, z) { return this.blocks.at(x, z).find(b => inside([x, z], b.poly)) ?? null; }
  /** Metres to a polygon, 0 inside. */
  to(at, poly) { return inside(at, poly) ? 0 : onLine(at, poly, true).far; }

  /**
   * What there is around a place, whatever the hour: `shore` metres to the water (below 0 on it) and where, `street` 0..1 how near the cars are, `leaves` 0..1 trees,
   * `talk` 0..1 people who sit and trade, `green` 0..1 grass and gardens, `echo` 0..1 how near walls stand, `fountain` metres.
   */
  around(x, z) {
    const {plan} = this, at = [x, z], coast = onLine(at, plan.coast, true), ashore = inside(at, plan.coast), sand = plan.land.sand(x, z), block = this.block(x, z);
    // On the beach the water begins before the line of the coast; harbour and lake lie calmer than the open sea.
    const shore = ashore ? Math.min(coast.far, sand > 0 ? Math.max(0, 36 - sand) : Infinity) : -coast.far, west = coast.at[0] < plan.coastRing.reduce((m, p) => Math.min(m, p[0]), 0) - 10 && coast.at[1] > -190 && coast.at[1] < 300;
    let quiet = 1, talk = 0, echo = 0;
    for (const s of this.streets.at(x, z)) {
      const d = Math.max(0, onLine(at, s.line).far - s.half);
      if (s.drive) quiet *= 1 - TRAFFIC[s.kind] * fall(d, 1, HEAR);
      else if (s.kind === 'souk') { talk = Math.max(talk, .5 * fall(d, 1, 24)); if (!d) echo = 1; }
      else if (s.kind === 'walk') { talk = Math.max(talk, .42 * fall(d, 2, 30)); if (!d) echo = Math.max(echo, .6); }
      else if (!d) echo = .9;
    }
    talk = Math.max(talk, fall(this.to(at, this.market.poly), 2, 48), .3 * fall(this.to(at, this.square.poly), 4, 30), .26 * fall(onLine(at, this.promenade).far, 6, 34), sand > 0 ? .22 : 0);
    let leaves = 0;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const t of this.trees.at(x + i * 16, z + j * 16)) leaves += LEAFY[t.kind] * Math.max(0, 1 - far(t.at, at) / TREES);
    const town = inside(at, plan.coastRing);
    return {
      shore, sea: coast.at, calm: west ? .55 : 1, street: 1 - quiet, talk, leaves: Math.min(1, leaves / 9), green: !ashore ? 0 : block ? (GREEN.has(block.use) ? 1 : .15) : town ? .1 : .8,
      echo: Math.max(echo, block && !GREEN.has(block.use) && !['square', 'market'].includes(block.use) ? .5 : town ? .4 : .04), fountain: this.fountain ? far(this.fountain, at) : Infinity, park: block?.use === 'park' ? 1 : 0
    };
  }

  /**
   * Loudness 0..1 of each bed at a place and an hour, from around(). gust: 0..1 how the wind blows just now; rain: 0..1; high: metres above the ground.
   * birds, gulls: how often one of them is heard.
   */
  beds(a, hour, {gust = .5, rain = 0, high = 0} = {}) {
    const people = busy(hour), night = hush(hour), up = ease((high - 6) / 40), off = a.shore < 0 ? fall(-a.shore, 20, 260) : 1, dry = 1 - rain * .75;
    return {
      city_day: people * (.2 + .8 * a.street) * (1 - .5 * a.park) * off * (1 - .35 * up),
      city_night: night * (.3 + .45 * a.street) * (1 - .4 * a.park) * off,
      crickets: night * dry * Math.max(a.green * .8, a.leaves * .5) * (1 - a.street * .5) * off * (1 - up),
      sea: fall(Math.max(0, a.shore), 6, 190) * a.calm,
      wind_leaves: Math.min(1, a.leaves * (.35 + .65 * gust) + Math.max(up, a.shore < 60 ? .22 : 0) * gust),
      market_murmur: a.talk * talking(hour) * dry * (1 - up),
      fountain: fall(a.fountain, 5, 52),
      rain,
      birds: singing(hour) * Math.max(a.leaves, a.park * .7) * dry, gulls: Math.min(1, singing(hour) * 1.4) * fall(Math.max(0, a.shore), 25, 150) * dry
    };
  }

  /** What feet and tyres touch: 'stone' | 'grass' | 'sand' | 'wood' | 'water'. y: height of the feet. */
  under(x, y, z) {
    const {plan} = this, pier = plan.onPier(x, z), ground = this.ground(x, z);
    if (this.pitch && Math.abs(x - this.pitch[0]) < 28 && Math.abs(z - this.pitch[1]) < 16) return 'grass'; // the turf lies higher than the hill
    if (y > ground + .3) return 'stone'; // steps, walls, roofs
    if (pier) return pier.wood ? 'wood' : 'stone';
    if (y < plan.sea + .04 || y < plan.land.lakeLevel + .04 && plan.land.toLake(x, z) > 0) return 'water';
    if (!inside([x, z], plan.coastRing)) return onLine([x, z], this.promenade).far < 5.5 && plan.land.sand(x, z) <= 0 ? 'stone' : 'sand';
    if (plan.onRoad(x, z)) return 'stone';
    const block = this.block(x, z);
    if (!block || !GREEN.has(block.use)) return 'stone';
    return block.use === 'park' && plan.paths.some(p => onLine([x, z], p.line).far < p.half) ? 'sand' : 'grass';
  }
}

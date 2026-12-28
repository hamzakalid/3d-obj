// How high the ground is. Roads, houses, feet and wheels all ask here.
import {inside, onLine} from './flat.js';
import {COAST, HILLS, PARK, SEA, bend} from './layout.js';

const ease = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const rise = (x, z, {at, flat = 0, reach, high}) => high * ease(1 - (Math.hypot(x - at[0], z - at[1]) - flat) / (reach - flat));

export class Land {
  constructor() {
    this.coast = COAST.map(bend);
    this.hills = HILLS.map(h => ({...h, at: bend(h.at)}));
    this.mounds = PARK.mounds.map(m => ({...m, at: bend(m.at)}));
    this.lake = PARK.lake.map(bend);
    this.lakeLevel = -.75;
    this.beach = BEACH.map(bend);
  }

  /** Height without kerbs: 0 on the flat. */
  height(x, z) {
    let y = 0;
    for (const h of this.hills) y += rise(x, z, h);
    for (const m of this.mounds) y += rise(x, z, m);
    const lake = this.toLake(x, z);
    if (lake > -5) y = Math.min(y, y + (-1.9 - y) * ease((lake + 5) / 9));
    const shore = this.sand(x, z);
    return shore > 0 ? y + (SEA - 1.6 - y) * Math.min(1, shore / 62) ** 1.15 : y;
  }

  /** Metres from the edge of the lake; positive in the water. */
  toLake(x, z) {
    const [cx, cz] = this.lake[0];
    if (Math.abs(x - cx - 52) > 80 || Math.abs(z - cz) > 90) return -99;
    return signed([x, z], this.lake);
  }

  /** Metres down the beach from the wall of the promenade; 0 or less elsewhere. */
  sand(x, z) {
    const {beach} = this;
    if (z < 290 || x < beach[0][0] || x > beach.at(-1)[0]) return 0;
    const n = onLine([x, z], beach), side = (z - n.at[1]) * n.dir[0] - (x - n.at[0]) * n.dir[1];
    return side > 0 ? n.far : 0;
  }
}

/** The foot of the promenade, west to east. */
export const BEACH = [[-392, 321], [-340, 323], [-260, 322], [-160, 324], [-60, 322], [40, 324], [140, 321], [240, 323], [330, 322]];

const signed = (p, poly) => onLine(p, poly, true).far * (inside(p, poly) ? 1 : -1);

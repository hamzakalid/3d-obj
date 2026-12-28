// What makes skin less than perfect: moles, spots, a few warts, broken veins and uneven colour.
// Where they sit follows from the seed; more of them keep the ones already there. No three.js here.
import {mulberry32} from './body.js';

const NOSE = 0, CHEEK = 1, CHIN = 3, NECK = 4; // zones of a site, see blemish_sites() in pipeline/s10_skin.py

/** How many of each at `amount` 0..1, and their radius in mm. */
const KINDS = [
  {kind: 'blotch', count: a => 4 + 14 * a, size: [6, 15]},
  {kind: 'spot', count: a => 2 + 26 * a * a, size: [.8, 2]},
  {kind: 'mole', count: a => .6 + 9 * a, size: [.5, 1.5]},
  {kind: 'vein', count: a => 26 * Math.max(0, a - .3), size: [5, 11], zones: [NOSE, CHEEK]},
  {kind: 'wart', count: a => 5 * Math.max(0, a - .35), size: [1.7, 3.1], zones: [NOSE, CHEEK, CHIN]}
];

/**
 * sites: [[u, v, image widths per metre, zone]] spread over face and neck (skin/index.json).
 * Returns [{kind, u, v, r (in image widths), strength, turn}], the later ones lying on top.
 */
export function blemishes(sites, seed, amount) {
  if (!(amount > 0)) return [];
  const rng = mulberry32(seed * 6151 + 3), taken = new Set(), out = [];
  for (const {kind, count, size: [least, most], zones} of KINDS) {
    const luck = .75 + rng() * .5, own = mulberry32(Math.floor(rng() * 2 ** 31)), n = Math.min(sites.length, Math.round(count(Math.min(1, amount)) * luck));
    for (let i = 0; i < n;) {
      const at = Math.floor(own() * sites.length), [u, v, scale, zone] = sites[at], big = own() ** 2, strength = .55 + .45 * own(), turn = own() * 2 * Math.PI;
      if (zones ? !zones.includes(zone) : zone === NECK && own() < .6) continue;
      i++;
      if (kind !== 'blotch' && taken.has(at)) continue;
      taken.add(at);
      out.push({kind, u, v, r: (least + (most - least) * big) / 1000 * scale, strength, turn});
    }
  }
  return out;
}

// The eyes and ears of the boss: whom and what he can see from where he stands, and nothing else. What is behind a wall or behind his back he does not know.
import {describe, purse} from './who.js';

export const WIDE = 1.9, FAR = 46, HEARS = 5; // radians to each side that he sees (he turns his head), metres
const EYE = 1.62, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const SIDES = [['ahead', 'أمامك'], ['ahead on the left', 'أمامك إلى اليسار'], ['on the left', 'على يسارك'], ['behind you', 'خلفك'], ['on the right', 'على يمينك'], ['ahead on the right', 'أمامك إلى اليمين']];
const DOING = {walk: 'walking', jog: 'jogging', stand: 'standing', sit: 'sitting', approach: 'about to sit down', rise: 'getting up', flee: 'running away', held: 'hands up', hurt: 'hurt', down: 'lying dead'};

/** Which side of somebody who looks along `heading` something is on, in words. */
export function sideOf(heading, dx, dz) {
  const off = wrap(Math.atan2(dx, dz) - heading), a = Math.abs(off), left = off > 0;
  return SIDES[a < .35 ? 0 : a < 1.1 ? (left ? 1 : 5) : a < 2.2 ? (left ? 2 : 4) : 3];
}

/**
 * me: {x, y, z, heading}; ray(a, b): solids.ray. passers: [{id, number, x, y, z, doing}]; others: [{id, name, x, y, z, what}]; cars: [{id, name, x, z, y, driver, own}]; shops: [{id, name, x, z}].
 * Gives {people, cars, shops}, each sorted by distance and with {id, far, side}. `most` of each.
 */
export function look(me, {passers = [], others = [], cars = [], shops = [], ray = () => 1}, {most = 12, wide = WIDE, far = FAR} = {}) {
  const eye = {x: me.x, y: me.y + EYE, z: me.z};
  const see = (list, high, reach, make) => list.map(o => ({o, dx: o.x - me.x, dz: o.z - me.z, d: Math.hypot(o.x - me.x, o.z - me.z)})).filter(({d}) => d < reach && d > .05).sort((a, b) => a.d - b.d).reduce((out, {o, dx, dz, d}) => {
    if (out.length >= most) return out;
    const hears = d < HEARS; if (!hears && Math.abs(wrap(Math.atan2(dx, dz) - me.heading)) > wide) return out;
    if (!hears && ray(eye, {x: o.x, y: (o.y ?? me.y) + high, z: o.z}) < .985) return out;
    out.push({id: o.id, far: Math.round(d), side: sideOf(me.heading, dx, dz), ...make(o)});
    return out;
  }, []);
  return {
    people: [...see(others, 1.3, far * 1.4, o => ({kind: 'player', name: o.name, what: o.what ?? {en: 'a player', ar: 'لاعب'}, doing: 'here', x: o.x, z: o.z})), ...see(passers, 1.3, far, p => ({kind: 'passer', id: `n${p.id}`, ...describe(p), doing: DOING[p.doing] ?? p.doing, x: p.x, z: p.z, dead: p.doing === 'down', coins: p.robbed ? 0 : purse(p)}))].sort((a, b) => a.far - b.far).slice(0, most),
    cars: see(cars, .8, far, c => ({name: c.name, state: c.driver ? 'driving' : 'parked', own: Boolean(c.own), x: c.x, z: c.z})).slice(0, 7),
    shops: see(shops, 1.1, far, s => ({name: s.name, x: s.x, z: s.z, empty: Boolean(s.empty)})).slice(0, 5)
  };
}

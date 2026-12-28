// How each model is drawn: up to which distance in which level, with what material, and whether it throws a shadow.
import {glassMaterial, plantMaterial, shadeMaterial, shared, solidMaterial} from './materials.js';
import {PICTURED, pictureOf, picturesOf} from './pictures.js';

/** near, mid: metres to which that level reaches when the level of quality says things = 100; after mid a tree becomes a picture, other things fade away. A hedge has a third level. */
const PLANTS = { // the third number: how far the ends of twigs move
  street_lime: [19, 58, .09], park_oak: [22, 66, .09], olive: [17, 50, .06], umbrella_pine: [19, 62, .06], cypress: [16, 50, .05], date_palm: [18, 60, .16],
  bush: [11, 42, .04], bougainvillea: [11, 42, .04], hedge: [9, 40, .03, 130], planter: [14, 90, .03], planter_lavender: [14, 90, .03], bed: [16, 120, .03]
};
const SOLID = { // a third number: throws a shadow that one sees from afar
  lamp_street: [24, 260], lamp_lantern: [18, 200], lamp_wall: [14, 110], traffic_light: [22, 200], traffic_light_right: [22, 200], bench: [17, 110], cafe_table: [13, 80], cafe_chair: [13, 80], parasol: [18, 170, 1], bin: [13, 90], bike_rack: [13, 70], bicycle: [11, 70],
  bus_stop: [24, 200, 1], kiosk: [20, 240, 1], stall: [15, 170, 1], stall_teal: [15, 170, 1], beach_umbrella: [18, 220, 1], beach_umbrella_red: [18, 220, 1], lounger: [14, 140], boat: [22, 300], menu_board: [60, 60], rock_0: [16, 200], rock_1: [16, 200], pit: [1, 75]
};

export function kindsOf(models, maps, world) {
  const numbers = shared(world.light, world.shadows.toLight), kinds = {}, made = new Map();
  const once = (key, make) => { if (!made.has(key)) made.set(key, make()); return made.get(key); };
  const sizes = name => { const [w, h, d] = models[name].size; return {high: h, wide: Math.max(w, d) * .6}; };
  for (const [name, [near, mid, sway, low]] of Object.entries(PLANTS)) kinds[name] = {
    near, mid, low, ...sizes(name), picture: PICTURED.includes(name) ? pictureOf(name, models[name].size) : null,
    material: level => once(`plant ${level} ${sway}`, () => plantMaterial(maps, numbers, {sway, relief: level === 'near'})), shade: () => once(`leaf shade ${sway}`, () => shadeMaterial(maps, numbers, {leaves: true, sway}))
  };
  for (const [name, [near, mid, large]] of Object.entries(SOLID)) {
    const bob = name === 'boat' ? .05 : 0, relief = /rock|pit/.test(name);
    kinds[name] = {
      near, mid, ...sizes(name), large: Boolean(large), mirrored: name === 'boat', glass: once('glass', () => glassMaterial(numbers)),
      material: () => once(`solid ${bob} ${relief}`, () => solidMaterial(maps, numbers, {bob, relief})), shade: ['menu_board', 'lamp_wall', 'pit'].includes(name) ? null : () => once(`shade ${bob}`, () => shadeMaterial(maps, numbers, {bob}))
    };
  }
  return {kinds, numbers, pictures: maps.trees ? picturesOf(maps, numbers) : null};
}

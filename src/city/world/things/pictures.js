// Trees far away: one picture each, taken of the near model by make/bake.mjs, that turns to whoever looks. It has normals, so the sun lights
// the right side of it. There are two views from the ground and two from above for every kind.
import * as THREE from 'three/webgpu';
import {Fn, atan, attribute, cameraPosition, cameraViewMatrix, dFdx, dFdy, float, floor, fract, length, log2, max, mix, normalLocal, normalize, positionGeometry, property, step, texture, varying, vec2, vec3} from 'three/tsl';
import {LeafLight, paint, present} from './materials.js';

/** In the order of the columns. */
export const PICTURED = ['street_lime', 'park_oak', 'olive', 'umbrella_pine', 'cypress', 'date_palm', 'bush', 'bougainvillea'];
export const ROWS = 4, HIGH = 40 * Math.PI / 180; // the lower two rows are seen from this far above

/** Half the size of a picture and how high its middle is, in metres. */
export function frameOf([w, h, d]) {
  const wide = Math.hypot(w, d) / 2 * .86, half = Math.max(wide, h / 2) * 1.05, above = Math.max(wide, h / 2 * Math.cos(HIGH) + wide * Math.sin(HIGH)) * 1.05;
  return {half, above, middle: h / 2};
}
/** What an instance needs to know, see Herd. column: which picture; its fraction: size of the picture from above, .5 smaller than its share of the other. */
export function pictureOf(name, size) { const {half, above, middle} = frameOf(size); return {half, middle, column: PICTURED.indexOf(name) + Math.min(.98, Math.max(0, above / half - .5))}; }

const at = attribute('at', 'vec4'), about = attribute('turned', 'vec4'), own = attribute('own', 'vec4');

export function picturesOf(maps, s) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const spot = varying(vec2(0), 'vPicture'), across = varying(vec3(0), 'vAcross'), up = varying(vec3(0), 'vUp');
  const stand = way => Fn(() => { // way: to whoever looks
    const flat = normalize(vec3(way.x, 0, way.z)), high = step(own.x.mul(.1).add(.36), atan(way.y, max(length(way.xz), .01))).toVar(), side = step(fract(own.x.mul(7)), .5).mul(2).sub(1);
    const right = vec3(flat.z, 0, flat.x.negate()), over = mix(vec3(0, 1, 0), vec3(flat.x.mul(-Math.sin(HIGH)), Math.cos(HIGH), flat.z.mul(-Math.sin(HIGH))), high), half = about.x.mul(mix(1, fract(about.z).add(.5), high));
    const p = positionGeometry.xy;
    spot.assign(vec2(floor(about.z).add(p.x.mul(side).mul(.5).add(.5)).div(PICTURED.length), high.mul(2).add(about.w).add(p.y.mul(-.5).add(.5)).div(ROWS)));
    across.assign(right.mul(side)); up.assign(over);
    normalLocal.assign(flat);
    return at.xyz.add(vec3(0, about.y, 0)).add(right.mul(p.x.mul(half))).add(over.mul(p.y.mul(half)));
  })();
  const color = texture(maps.trees, spot), px = max(length(dFdx(spot)).mul(maps.trees.image.width), length(dFdy(spot)).mul(maps.trees.image.height)), there = color.a.mul(log2(max(px, 1)).mul(.22).add(1)).greaterThan(.45);
  const material = new THREE.MeshStandardNodeMaterial({roughness: .9});
  const thin = property('float', 'thingThin'), green = property('vec3', 'thingGreen');
  material.positionNode = stand(cameraPosition.sub(at.xyz.add(vec3(0, about.y, 0))));
  material.colorNode = Fn(() => { const c = color.rgb.mul(paint).toVar(); thin.assign(1); green.assign(c.mul(vec3(1.2, 1.25, .4))); return c; })();
  material.normalNode = Fn(() => { const n = texture(maps.bumps, spot).xyz.mul(2).sub(1), u = normalize(up), r = normalize(across), to = vec3(r.z.mul(u.y).negate(), r.z.mul(u.x).sub(r.x.mul(u.z)), r.x.mul(u.y)); return normalize(r.mul(n.x).add(u.mul(n.y)).add(to.mul(n.z))).transformDirection(cameraViewMatrix); })();
  material.leafColor = green; material.setupLightingModel = () => new LeafLight();
  material.receivedShadowPositionNode = varying(at.xyz.add(vec3(0, about.y, 0)).add(s.toSun.mul(about.x)), 'vCrown'); // in the light or in the shade of a house as a whole
  material.maskNode = present(s).and(there);
  material.name = 'trees far away';
  const shade = new THREE.NodeMaterial({side: THREE.DoubleSide});
  shade.positionNode = stand(s.toSun); shade.maskNode = there; shade.name = 'trees far away: shade';
  return {geometry, material, shade};
}

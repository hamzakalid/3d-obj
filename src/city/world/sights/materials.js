// What the sights need besides the one material of the town: paint for things that turn, soft light on roofs, the beam of the lighthouse.
import * as THREE from 'three/webgpu';
import {abs, attribute, cameraPosition, dot, float, floor, instanceIndex, max, mix, normalWorld, normalize, positionWorld, pow, sin, smoothstep, texture, time, uv, varying, vec2, vec3, vec4} from 'three/tsl';
import {KIND} from '../shape.js';

const linear = c => pow(c, vec3(2.2));

/** Painted steel that may turn and stand in many places at once. Rows of lamps on it (KIND.glow) are lit at night, a slow wave of colour runs through them. */
export function paintMaterial(maps, light, coats = null) {
  const m = new THREE.MeshStandardNodeMaterial(), look = varying(attribute('look', 'vec4').mul(255).add(.5), 'vLook').setInterpolation(THREE.InterpolationSamplingType.FLAT), tint = varying(attribute('tint', 'vec4'), 'vTint'), at = varying(attribute('uv', 'vec2'), 'vUv');
  const lamp = abs(floor(look.y).sub(KIND.glow)).lessThan(.5).select(1, 0), wear = texture(maps.noise, at.mul(.31)).r, seed = floor(look.w).div(255);
  let coat = linear(tint.rgb); // coats: what is marked 77 has another colour on every third instance
  if (coats) { const k = varying(float(instanceIndex.mod(3)), 'vCoat').add(.5).floor(), [a, b, c] = coats.map(hex => { const {r, g, b: blue} = new THREE.Color(hex); return vec3(r, g, blue); }); coat = mix(coat, k.lessThan(.5).select(a, k.lessThan(1.5).select(b, c)), abs(floor(look.w).sub(77)).lessThan(.5).select(1, 0).mul(float(1).sub(lamp))); }
  m.colorNode = vec4(coat.mul(mix(.84, 1.06, wear)), 1);
  m.roughnessNode = mix(.32, .55, wear); m.metalnessNode = float(0); m.aoNode = tint.a;
  const wave = mix(vec3(1, .72, .4), vec3(.35, .75, 1), smoothstep(.2, .8, sin(seed.mul(6.283).sub(time.mul(.35))).mul(.5).add(.5)));
  m.emissiveNode = linear(tint.rgb).mul(wave).mul(lamp).mul(light.night.mul(light.lamp).mul(3).add(.05));
  m.name = 'sights that turn';
  return m;
}

/** Soft light on floors and walls that no street lamp reaches; only at night. uv: 0 in the middle .. 1 at the edge, strength. */
export function haloMaterial(light) {
  const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetUnits: -16}), at = varying(attribute('uv', 'vec2'), 'vUv'), tint = varying(attribute('tint', 'vec4'), 'vTint');
  m.colorNode = linear(tint.rgb).mul(pow(max(float(1).sub(at.x), 0), 1.7)).mul(at.y).mul(light.night);
  m.name = 'light on roofs';
  return m;
}

/** The two arms of the lighthouse; the mesh lies along +z and -z, uv.y runs outwards 0..1, uv.x round it. */
export function beamMaterial(light) {
  const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false}), at = uv(), I = normalize(positionWorld.sub(cameraPosition)), edge = abs(dot(normalWorld, I));
  m.colorNode = vec3(1, .9, .68).mul(pow(float(1).sub(at.y), 2.2)).mul(pow(edge, 2.6)).mul(light.night).mul(.2);
  m.name = 'beam';
  return m;
}

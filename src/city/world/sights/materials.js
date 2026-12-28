// What the sights need besides the one material of the town: paint for things that turn, water of fountains, drops, soft light on roofs, the beam of the lighthouse.
import * as THREE from 'three/webgpu';
import {abs, attribute, cameraPosition, cameraViewMatrix, dot, exp, float, floor, fract, instanceIndex, length, max, mix, normalWorld, normalize, pmremTexture, positionWorld, pow, reflect, sin, smoothstep, texture, time, uv, varying, vec2, vec3, vec4} from 'three/tsl';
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

/** Shallow water in a basin: rings run out from where the jets fall, stones shine through, the sky lies on it. uv: metres from the middle; look.x: how stirred it is. */
export function poolMaterial(maps) {
  const m = new THREE.MeshStandardNodeMaterial({roughness: .06}), p = positionWorld.xz, at = varying(attribute('uv', 'vec2'), 'vUv'), tint = varying(attribute('tint', 'vec4'), 'vTint'), r = length(at).add(.001), wild = tint.a;
  const ring = sin(r.mul(9).sub(time.mul(7))).mul(exp(r.mul(-.32))).add(sin(r.mul(15).sub(time.mul(9.5)).add(texture(maps.noise, p.mul(.31)).r.mul(5))).mul(.5)).mul(.05);
  const small = texture(maps.noise, p.mul(.53).add(vec2(time.mul(.045), time.mul(-.03)))).rg.sub(.5).add(texture(maps.noise, p.mul(1.31).sub(vec2(time.mul(.06), time.mul(.05)))).gb.sub(.5)).mul(.22);
  const tilt = small.add(at.div(r).mul(ring)).mul(wild).toVar(), N = normalize(vec3(tilt.x, 1, tilt.y)), I = normalize(positionWorld.sub(cameraPosition)), R = reflect(I, N), f = float(.03).add(float(.97).mul(pow(float(1).sub(max(dot(I.negate(), N), 0)), 5)));
  const net = smoothstep(.62, .9, texture(maps.noise, p.mul(.9).add(tilt.mul(1.5)).add(time.mul(.02))).r).mul(.35);
  m.colorNode = vec4(linear(tint.rgb).mul(net.add(.85)), 1);
  m.normalNode = normalize(N.transformDirection(cameraViewMatrix));
  m.aoNode = float(1).sub(f);
  m.emissiveNode = pmremTexture(maps.sky, vec3(R.x, abs(R.y).add(.02), R.z), float(.06)).rgb.mul(f);
  m.name = 'basin water';
  return m;
}

/** Falling and rising water as sheets: foam streaks that run along v (uv.y, seconds of flight) and thin out at the end. */
export function jetMaterial(maps, light, sun) {
  const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide}), at = uv(), run = at.y.sub(time.mul(.9));
  const streak = texture(maps.noise, vec2(at.x.mul(.55), run.mul(.8))).r.mul(.65).add(texture(maps.noise, vec2(at.x.mul(1.7).add(.3), run.mul(2.1))).g.mul(.5));
  m.colorNode = vec3(.86, .93, .97).mul(sun.mul(.55).add(light.street.mul(.6))).add(light.night.mul(vec3(1, .8, .55)).mul(.5));
  m.opacityNode = smoothstep(.42, .85, streak).mul(attribute('tint', 'vec4').a).mul(.75);
  m.name = 'fountain jets';
  return m;
}

/** Drops that fly from nozzles and fall back, all of them worked out from the time by the graphics card. jets: [[x, y, z, vx, vy, vz], ...]; each drop belongs to one, which gives its last number as the height where it falls in. */
export function drops(jets, count, sun, light) {
  const seconds = jets.map(j => (j[4] + Math.sqrt(j[4] ** 2 + 2 * 9.81 * Math.max(.05, j[1] - j[6]))) / 9.81), from = new Float32Array(count * 4), fly = new Float32Array(count * 4), rng = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  for (let i = 0; i < count; i++) { const k = i % jets.length, j = jets[k], off = () => (rng() - .5) * .22; from.set([j[0], j[1], j[2], rng()], i * 4); fly.set([j[3] + off(), j[4] * (1 + off() * .5), j[5] + off(), seconds[k]], i * 4); }
  const g = new THREE.PlaneGeometry(1, 1); g.setAttribute('spout', new THREE.InstancedBufferAttribute(from, 4)); g.setAttribute('fly', new THREE.InstancedBufferAttribute(fly, 4));
  const m = new THREE.SpriteNodeMaterial({transparent: true, depthWrite: false}), a = attribute('spout', 'vec4'), b = attribute('fly', 'vec4'), t = fract(time.div(b.w).add(a.w)).mul(b.w);
  m.positionNode = a.xyz.add(b.xyz.mul(t)).sub(vec3(0, float(4.905).mul(t).mul(t), 0));
  m.scaleNode = vec2(mix(.02, .055, fract(a.w.mul(17.3))).mul(smoothstep(0, .12, t)), mix(.05, .11, fract(a.w.mul(7.7))));
  const d = length(uv().sub(.5)).mul(2); m.opacityNode = smoothstep(1, .3, d).mul(.62);
  m.colorNode = vec3(.92, .97, 1).mul(sun.mul(.7).add(light.street.mul(.8))).add(light.night.mul(vec3(1, .82, .6)).mul(.8));
  const mesh = new THREE.Mesh(g, m); mesh.count = count; mesh.frustumCulled = false; mesh.name = 'drops'; mesh.renderOrder = 4;
  return mesh;
}

/** Soft light on floors and walls that no street lamp reaches; only at night. uv: 0 in the middle .. 1 at the edge, strength. */
export function haloMaterial(light) {
  const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3}), at = varying(attribute('uv', 'vec2'), 'vUv'), tint = varying(attribute('tint', 'vec4'), 'vTint');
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

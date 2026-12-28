// The sea and the lake: waves in the normals, the sky mirrored from the same picture that lights the town, the town itself mirrored
// from a small second view of only the sky, the simple houses and what else is in the layer MIRRORED; sand and foam where it is shallow.
import * as THREE from 'three/webgpu';
import {cameraPosition, cameraViewMatrix, clamp, dot, exp, float, length, max, mix, normalize, pmremTexture, positionWorld, pow, reflect, reflector, sin, smoothstep, texture, time, uniform, vec2, vec3, vec4} from 'three/tsl';
import {S, SURFACES} from './looks.js';
import {landAt} from './surface-material.js';

export const MIRRORED = 3; // layer of objects that show in the water

/**
 * shape: metres along a side, or the outline [[x, z], ...] of a lake; level: its height; maps: of the town; mirror: may show the houses; waves: how rough.
 * The mesh has userData.mirror (a uniform, 0..1: how much of the houses shows; at 0 the second view is not drawn) and userData.target, which has to be in the scene.
 */
export function water(shape, level, {maps, mirror = true, waves = 1, scale = .4} = {}) {
  const flat = typeof shape === 'number' ? new THREE.PlaneGeometry(shape, shape) : new THREE.ShapeGeometry(new THREE.Shape(shape.map(([x, z]) => new THREE.Vector2(x, -z))));
  const m = new THREE.MeshStandardNodeMaterial({roughness: .1, transparent: true}), mesh = new THREE.Mesh(flat, m), deep = uniform(new THREE.Color(.006, .05, .066)), shallow = uniform(new THREE.Color(.05, .22, .2));
  mesh.rotation.x = -Math.PI / 2; mesh.position.y = level; mesh.name = 'water'; mesh.renderOrder = 1;
  const p = positionWorld.xz, way = positionWorld.sub(cameraPosition), far = length(way), I = way.div(far), calm = exp(far.mul(-.005)).mul(.75).add(.25);
  const wave = (scale, dx, dz) => texture(maps.noise, p.mul(scale).add(vec2(dx, dz).mul(time))).rg.sub(.5);
  const tilt = wave(.061, .006, .004).add(wave(.023, -.004, .003)).add(wave(.21, .012, -.016).mul(.8)).add(wave(.47, -.03, .021).mul(.6)).mul(.15 * waves).mul(calm).toVar();
  const N = normalize(vec3(tilt.x, 1, tilt.y));
  m.normalNode = normalize(N.transformDirection(cameraViewMatrix));
  m.aoNode = float(0);
  // Far waves turn their front sides towards us: what they mirror is not the horizon but the sky some way above it.
  const R = reflect(I, N), rise = mix(.04, .3 * waves, smoothstep(8, 160, far)), up = normalize(vec3(R.x, max(R.y, 0).add(rise), R.z)), light = pmremTexture(maps.sky, up, float(.1)).rgb, above = pmremTexture(maps.sky, vec3(0, 1, 0), float(.8)).rgb;
  let seen = light;
  if (mirror) {
    const view = reflector({resolutionScale: scale, bounces: false, generateMipmaps: false}), share = uniform(1), {reflector: drawn} = view, draw = drawn.updateBefore.bind(drawn), eye = drawn.getVirtualCamera.bind(drawn);
    view.target.rotation.x = -Math.PI / 2; view.target.position.y = level;
    drawn.getVirtualCamera = camera => { const c = eye(camera); c.layers.set(MIRRORED); return c; };
    drawn.updateBefore = frame => (share.value > .01 ? draw(frame) : false);
    view.uvNode = view.uvNode.add(tilt.mul(vec2(.12, .42)));
    seen = mix(light, view.rgb, view.a.mul(share));
    Object.assign(mesh.userData, {target: view.target, reflector: drawn, mirror: share});
  }
  const f = float(.02).add(float(.98).mul(pow(float(1).sub(max(dot(I.negate(), N), 0)), 5))).mul(mix(1, .72, smoothstep(20, 200, far)));
  // How deep it is here says how much of the ground shows, how green it is, and where it foams.
  const swell = sin(time.mul(.55).add(texture(maps.noise, p.mul(.011)).b.mul(14))).mul(.05 * waves), under = float(level).sub(landAt(maps, p).under).add(swell).toVar(), long = under.max(0).div(max(I.y.negate(), .12));
  const murk = float(1).sub(exp(long.mul(-1.1))), body = mix(shallow, deep, float(1).sub(exp(under.max(0).mul(-.9)))).mul(above.mul(.85).add(.002));
  const lace = maps.albedo.sample(p.div(SURFACES[S.water][1]).add(tilt.mul(.4)).add(vec2(.01, .006).mul(time))).depth(S.water).r, line = smoothstep(.30, .02, under).mul(smoothstep(-.05, .015, under)), foam = clamp(line.mul(smoothstep(.95, .25, lace.oneMinus().add(under.mul(1.4))))
    .add(smoothstep(.05, .0, under).mul(.55)), 0, 1).mul(waves > .5 ? 1 : .25).toVar();
  m.colorNode = vec4(mix(vec3(0), vec3(.8), foam), 1);
  m.roughnessNode = mix(.1, .9, foam);
  m.emissiveNode = mix(seen.mul(f).add(body.mul(murk).mul(float(1).sub(f))), above.mul(.35), foam);
  m.opacityNode = clamp(max(max(murk, f), foam), 0, 1).mul(smoothstep(-.03, .03, under));
  return mesh;
}

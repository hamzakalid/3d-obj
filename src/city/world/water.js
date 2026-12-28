// The sea and the lake: waves in the normals, the sky mirrored from the same picture that lights the town, the town itself mirrored
// from a small second view that shows only the far, simple houses (layer MIRRORED), glitter of the sun.
import * as THREE from 'three/webgpu';
import {Fn, cameraPosition, cameraViewMatrix, dot, exp, float, length, max, mix, normalize, pmremTexture, positionWorld, pow, reflect, reflector, smoothstep, texture, time, uniform, vec2, vec3, vec4} from 'three/tsl';

export const MIRRORED = 3; // layer of objects that show in the water

/** outline: THREE.Shape or a size in metres; noise, sky: as in surface-material.js; mirror: false on phones. */
export function water(size, level, {noise, sky, mirror = true, scale = .4} = {}) {
  const m = new THREE.MeshStandardNodeMaterial({roughness: .08}), mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m), deep = uniform(new THREE.Color(.012, .055, .065));
  mesh.rotation.x = -Math.PI / 2; mesh.position.y = level; mesh.name = 'water';
  const p = positionWorld.xz, way = positionWorld.sub(cameraPosition), far = length(way), I = way.div(far), calm = exp(far.mul(-.006)).mul(.8).add(.2);
  const wave = (scale, dx, dz) => texture(noise, p.mul(scale).add(vec2(dx, dz).mul(time))).rg.sub(.5);
  const tilt = wave(.061, .006, .004).add(wave(.023, -.004, .003)).add(wave(.21, .012, -.016).mul(.8)).add(wave(.47, -.03, .021).mul(.6)).mul(.13).mul(calm).toVar();
  const N = normalize(vec3(tilt.x, 1, tilt.y));
  m.normalNode = normalize(N.transformDirection(cameraViewMatrix));
  m.colorNode = vec4(deep, 1);
  m.aoNode = float(0);
  const R = reflect(I, N), up = normalize(vec3(R.x, max(R.y, .03), R.z)), light = pmremTexture(sky, up, float(.08)).rgb;
  let seen = light;
  if (mirror) {
    const view = reflector({resolutionScale: scale, bounces: false, generateMipmaps: false});
    view.target.rotation.x = -Math.PI / 2; view.target.position.y = level; mesh.userData.target = view.target; mesh.userData.reflector = view.reflector;
    view.uvNode = view.uvNode.add(tilt.mul(vec2(.12, .42)));
    seen = mix(light, view.rgb, view.a); // only houses are drawn in it, on nothing
    mesh.userData.view = view;
  }
  const f = float(.02).add(float(.98).mul(pow(float(1).sub(max(dot(I.negate(), N), 0)), 5)));
  m.emissiveNode = seen.mul(f).add(deep.mul(light).mul(float(1).sub(f)).mul(.5));
  return mesh;
}

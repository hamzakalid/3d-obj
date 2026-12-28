// Rain around whoever looks: a box full of thin streaks that travels with the camera. All of it moves in the shader; one mesh, one draw call.
import * as THREE from 'three/webgpu';
import {attribute, cameraPosition, cross, fract, length, normalize, positionLocal, smoothstep, time, uniform, uv, varying, vec3, vec4} from 'three/tsl';

const BOX = [22, 13, 22], FALL = [1.1, -8.5, .6]; // metres, metres a second

/** amount: uniform 0..1; light: colour node, what the drops catch of the sky; glow(place): node, what they catch of the lamps there. */
export function rain(amount, light, glow, drops = 3200) {
  const g = new THREE.InstancedBufferGeometry(), seeds = Float32Array.from({length: drops * 4}, () => Math.random()), way = vec3(...FALL), box = vec3(...BOX);
  const plane = new THREE.PlaneGeometry(1, 1); g.index = plane.index; g.setAttribute('position', plane.getAttribute('position')); g.setAttribute('uv', plane.getAttribute('uv'));
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4)); g.instanceCount = drops;
  const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false}), seed = attribute('seed', 'vec4'), speed = seed.w.mul(.35).add(.85);
  const middle = fract(seed.xyz.add(way.mul(speed).mul(time).sub(cameraPosition).div(box))).sub(.5).mul(box).add(cameraPosition), away = length(middle.sub(cameraPosition));
  const along = normalize(way), aside = normalize(cross(along, middle.sub(cameraPosition)));
  m.positionNode = middle.add(along.mul(positionLocal.y.mul(.34))).add(aside.mul(positionLocal.x.mul(away.mul(.0016).add(.003))));
  const seen = varying(smoothstep(.8, 2.2, away).mul(smoothstep(10.5, 6, away)).mul(seed.w.mul(.5).add(.5)));
  m.colorNode = vec4(light.add(varying(glow(middle)).mul(1.6)), seen.mul(smoothstep(0, .3, uv().y)).mul(smoothstep(1, .5, uv().y)).mul(amount.min(1)).mul(.62));
  const mesh = new THREE.Mesh(g, m); Object.assign(mesh, {name: 'rain', frustumCulled: false, renderOrder: 4, visible: false});
  return mesh;
}

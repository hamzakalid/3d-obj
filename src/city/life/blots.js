// The soft dark spot under everything small that stands on the ground: shadow maps are too coarse for legs as thin as a match.
import * as THREE from 'three/webgpu';
import {attribute, positionLocal, uv, vec4} from 'three/tsl';

/** One mesh for up to `most` of them. mesh.put(k, x, y, z, radius, darkness 0..1), then mesh.show(count). */
export function blots(most) {
  const g = new THREE.InstancedBufferGeometry(), flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), data = new Float32Array(most * 8), buffer = new THREE.InstancedInterleavedBuffer(data, 8, 1);
  g.setIndex(flat.index); g.setAttribute('position', flat.attributes.position); g.setAttribute('uv', flat.attributes.uv); buffer.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('spot', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); g.setAttribute('dark', new THREE.InterleavedBufferAttribute(buffer, 1, 4));
  const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}), spot = attribute('spot', 'vec4'), from = uv().sub(.5).length().mul(2);
  m.positionNode = positionLocal.mul(spot.w).add(spot.xyz);
  m.colorNode = vec4(0, 0, 0, attribute('dark', 'float').mul(from.oneMinus().clamp(0, 1).pow(1.6)));
  const mesh = new THREE.Mesh(g, m);
  return Object.assign(mesh, {
    name: 'blots', frustumCulled: false, visible: false, renderOrder: 1,
    put(k, x, y, z, radius, dark) { data.set([x, y, z, radius, dark], k * 8); },
    show(count) { g.instanceCount = count; mesh.visible = count > 0; if (count) { buffer.clearUpdateRanges(); buffer.addUpdateRange(0, count * 8); buffer.needsUpdate = true; } }
  });
}

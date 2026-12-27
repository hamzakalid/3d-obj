// STUB: replaced by the hair work package.
import * as THREE from 'three/webgpu';
import {boundGeometry} from './bound.js';

export class Hair {
  constructor(human, item, V) {
    const geometry = boundGeometry(item.pak, human.model, V);
    const material = new THREE.MeshPhysicalMaterial({color: item.color ?? '#2b1d14', side: THREE.DoubleSide});
    this.mesh = new THREE.SkinnedMesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.bind(human.skeleton, new THREE.Matrix4());
  }

  update() {}
  dispose() {}
}

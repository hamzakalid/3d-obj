// STUB: replaced by the skin work package.
import * as THREE from 'three/webgpu';

export async function paintSkin(library, spec) {
  const color = new THREE.Color(spec.skin?.color ?? '#c68d6b');
  return {
    material: new THREE.MeshPhysicalMaterial({color, roughness: .55}),
    mouth: new THREE.MeshPhysicalMaterial({color: '#e8e0d6', roughness: .3}),
    tongue: new THREE.MeshPhysicalMaterial({color: '#b5605c', roughness: .4})
  };
}

export async function paintEyes() {
  return {material: new THREE.MeshPhysicalMaterial({color: '#f4f0ec', roughness: .1})};
}

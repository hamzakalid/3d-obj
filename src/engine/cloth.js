// STUB: replaced by the clothes work package.
import * as THREE from 'three/webgpu';

export async function garmentMaterials(library, wear) {
  const {meta} = wear.pak;
  return Promise.all((meta.groups ?? [{}]).map(async g => {
    const m = new THREE.MeshPhysicalMaterial({roughness: .85, side: THREE.DoubleSide, alphaTest: g.cut ?? 0});
    if (g.image !== undefined) {
      const map = new THREE.CanvasTexture(await library.packImage(`wear/${wear.id}.pak`, g.image));
      map.colorSpace = THREE.SRGBColorSpace;
      map.flipY = false;
      m.map = map;
    }
    return m;
  }));
}

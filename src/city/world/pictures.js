// Loads the pictures of the town: many layers one below the other in one file become a texture array.
import * as THREE from 'three/webgpu';

/** url: a picture `side` wide and layers x side high. */
export async function loadLayers(url, {side = 512, srgb = true, anisotropy = 8, repeat = true} = {}) {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob(), {colorSpaceConversion: 'none'}), w = bitmap.width, layers = bitmap.height / w, data = new Uint8Array(side * side * 4 * layers);
  const canvas = new OffscreenCanvas(side, side), g = canvas.getContext('2d', {willReadFrequently: true});
  g.imageSmoothingQuality = 'high';
  for (let i = 0; i < layers; i++) { g.drawImage(bitmap, 0, i * w, w, w, 0, 0, side, side); data.set(g.getImageData(0, 0, side, side).data, i * side * side * 4); }
  bitmap.close();
  const t = new THREE.DataArrayTexture(data, side, side, layers);
  Object.assign(t, {colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy, wrapS: repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, wrapT: repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, needsUpdate: true});
  t.onUpdate = () => { t.image.data = null; }; // the graphics card has it now
  return t;
}

export async function loadPicture(url, {srgb = false} = {}) {
  const t = await new THREE.TextureLoader().loadAsync(url);
  Object.assign(t, {flipY: false, colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true});
  return t;
}

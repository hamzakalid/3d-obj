// Materials and textures on their way out of a worker: `pack` turns them into plain data that
// can be posted, `unpack` builds them again. Anything else inside passes through as it is.
import * as THREE from 'three/webgpu';

const TEXTURE = ['name', 'colorSpace', 'flipY', 'wrapS', 'wrapT', 'magFilter', 'minFilter', 'generateMipmaps', 'anisotropy', 'channel', 'userData'];
const isPlain = v => v && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));

/** `known`: the shared textures that were sent before; they go only once. */
export async function pack(value, known = new Set()) {
  const textures = new Map();
  const texture = t => {
    if (!textures.has(t)) textures.set(t, known.has(t.uuid) ? {} : (async () => {
      const {image} = t;
      return {
        // A canvas may be painted on again, so a copy of it leaves.
        image: image.data ? {data: image.data, width: image.width, height: image.height} : image instanceof ImageBitmap ? image : await createImageBitmap(image),
        set: Object.fromEntries(TEXTURE.map(k => [k, t[k]]))
      };
    })());
    return {$texture: t.uuid};
  };
  const walk = v => {
    if (Array.isArray(v)) return v.map(walk);
    if (v?.isTexture) return texture(v);
    if (v?.isMaterial) {
      const usual = new THREE[v.type](), set = {};
      for (const [k, own] of Object.entries(v)) {
        if (['uuid', 'version'].includes(k) || typeof own === 'function') continue;
        if (own?.isColor) set[k] = {$color: own.toArray()};
        else if (own?.isVector2) set[k] = {$vector: own.toArray()};
        else if (own?.isTexture) set[k] = texture(own);
        else if ((own === null || typeof own !== 'object') && own !== usual[k]) set[k] = own;
      }
      return {$material: v.type, set};
    }
    return isPlain(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v;
  };
  const body = walk(value);
  const done = await Promise.all([...textures].map(async ([t, made]) => [t.uuid, await made]));
  for (const t of textures.keys()) if (t.userData.shared) known.add(t.uuid);
  return {body, textures: done};
}

/** `known`: Map of the shared textures received so far. */
export function unpack({body, textures}, known = new Map()) {
  const all = new Map(textures.map(([id, {image, set}]) => {
    if (!image) return [id, known.get(id)];
    const t = image.data ? new THREE.DataTexture(image.data, image.width, image.height) : new THREE.Texture(image);
    Object.assign(t, set, {needsUpdate: true});
    if (set.userData.repeat) t.repeat.setScalar(set.userData.repeat);
    if (set.userData.part) t.repeat.setScalar(1 / set.userData.part); // the picture of a part of a sheet, in its upper left corner
    if (set.userData.shared) known.set(id, t);
    return [id, t];
  }));
  const walk = v => {
    if (Array.isArray(v)) return v.map(walk);
    if (!isPlain(v)) return v;
    if (v.$texture) return all.get(v.$texture);
    if (v.$color) return new THREE.Color().fromArray(v.$color);
    if (v.$vector) return new THREE.Vector2().fromArray(v.$vector);
    const set = Object.fromEntries(Object.entries(v.$material ? v.set : v).map(([k, x]) => [k, walk(x)]));
    return v.$material ? Object.assign(new THREE[v.$material](), set) : set;
  };
  return walk(body);
}

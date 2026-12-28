// A picture of the face, drawn from the plain data of a character (see gather.js).
import * as THREE from 'three/webgpu';
import {studioEnvironment} from '../engine/studio.js';
import {FACES} from './faces.js';

/** The face shapes that show a mood given in the expressions of body.pak: {morph name: weight}. */
export const moodOf = expression => Object.fromEntries(Object.entries(expression).map(([key, weight]) =>
  [FACES.find(({from}) => Object.keys(from).length === 1 && from[key] === 1)?.name, weight]).filter(([name]) => name));

/** The materials as those of three.js. Pictures that several share stay shared. */
function drawn(materials) {
  const known = new Map(), textures = (picture, color) => {
    if (!picture) return null;
    if (!known.has(picture)) {
      const t = picture.pixels ? new THREE.DataTexture(new Uint8Array(picture.pixels), picture.width, picture.height) : new THREE.CanvasTexture(picture.canvas);
      known.set(picture, Object.assign(t, {flipY: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
        colorSpace: color ? THREE.SRGBColorSpace : THREE.NoColorSpace, needsUpdate: true}));
    }
    return known.get(picture);
  };
  return materials.map(m => new THREE.MeshPhysicalMaterial({color: new THREE.Color(...m.color), opacity: m.opacity, roughness: m.roughness, metalness: m.metalness,
    map: textures(m.map, true), normalMap: textures(m.normalMap), normalScale: new THREE.Vector2(1, -1), roughnessMap: textures(m.ormMap), aoMap: textures(m.ormMap),
    side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide, alphaTest: m.cutoff, transparent: m.alpha === 'blend', depthWrite: m.alpha !== 'blend', vertexColors: Boolean(m.shade),
    clearcoat: m.coat?.amount ?? 0, clearcoatRoughness: m.coat?.roughness ?? 0, sheen: m.sheen ? 1 : 0, sheenColor: new THREE.Color(...m.sheen?.color ?? [0, 0, 0]), sheenRoughness: m.sheen?.roughness ?? 1, ior: m.ior, specularIntensity: m.specular}));
}

function meshOf({positions, normals, uvs, colors, indices, groups, morphs}, materials, faces) {
  const geometry = new THREE.BufferGeometry(), place = positions.slice();
  for (const {name, positions: moves} of morphs) if (faces[name]) for (let i = 0; i < place.length; i++) place[i] += moves[i] * faces[name];
  for (const [name, values, size] of [['position', place, 3], ['normal', normals, 3], ['uv', uvs, 2], ['color', colors, 3]]) if (values) geometry.setAttribute(name, new THREE.BufferAttribute(values, size));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  groups.forEach(g => geometry.addGroup(g.start, g.count, g.material));
  return Object.assign(new THREE.Mesh(geometry, materials), {castShadow: true, receiveShadow: true});
}

/** Head and shoulders in a square, as {bytes, mime}, or null where nothing can be drawn. `centre`: between the eyes. */
export async function portrait(character, centre, size = 512) {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const canvas = new OffscreenCanvas(size, size), renderer = new THREE.WebGPURenderer({canvas, antialias: true}), scene = new THREE.Scene(), faces = moodOf(character.expression);
  canvas.style = {}; // three.js wants to set its size
  let materials = [];
  try {
    await renderer.init();
    // Lit like the stage.
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.setSize(size, size, false);
    scene.background = new THREE.Color('#dfe3e6');
    scene.environment = studioEnvironment(renderer);
    scene.environmentIntensity = .78;
    const key = new THREE.DirectionalLight('#fff4e8', 2), rim = new THREE.DirectionalLight('#dce8ff', 1.5), [x, y, z] = centre, camera = new THREE.PerspectiveCamera(18, 1, .1, 10);
    key.position.set(x + 1.3, y + 1.7, z + 2);
    rim.position.set(x - 2.4, y + 1.3, z - 2.6);
    for (const light of [key, rim]) light.target.position.set(x, y - .1, z);
    Object.assign(key.shadow.camera, {left: -.4, right: .4, top: .4, bottom: -.4, near: .1, far: 6});
    Object.assign(key.shadow, {normalBias: .006, radius: 3});
    key.shadow.mapSize.set(1024, 1024);
    key.castShadow = true;
    scene.add(key, key.target, rim, rim.target, ...character.meshes.map(m => meshOf(m, materials.length ? materials : materials = drawn(character.materials), faces)));
    camera.position.set(x + .35, y + .02, z + 1.35);
    camera.lookAt(x, y - .015, z - .06);
    renderer.render(scene, camera);
    const blob = await canvas.convertToBlob({type: 'image/jpeg', quality: .9});
    return {bytes: new Uint8Array(await blob.arrayBuffer()), mime: 'image/jpeg'};
  } catch (problem) {
    console.warn('No picture for the avatar:', problem);
    return null;
  } finally {
    scene.traverse(o => o.geometry?.dispose());
    for (const m of materials) { for (const t of [m.map, m.normalMap, m.roughnessMap]) t?.dispose(); m.dispose(); }
    scene.environment?.dispose();
    renderer.dispose();
  }
}

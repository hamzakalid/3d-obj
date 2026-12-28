// Loads a saved GLB again the way another program would, and reports what is in it.
import * as THREE from 'three/webgpu';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export async function checkGlb(url) {
  const gltf = await new GLTFLoader().loadAsync(url), {scene, animations} = gltf, meshes = [];
  scene.traverse(o => { if (o.isMesh) meshes.push(o); });
  const renderer = new THREE.WebGPURenderer({antialias: true, forceWebGL: true});
  await renderer.init();
  renderer.setSize(400, 600);
  const world = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, 400 / 600, .1, 20), mixer = new THREE.AnimationMixer(scene);
  world.background = new THREE.Color('#dfe3e6');
  world.add(scene, new THREE.HemisphereLight('#ffffff', '#99a0a0', 2.4));
  const sun = new THREE.DirectionalLight('#ffffff', 2.4);
  sun.position.set(2, 4, 3);
  world.add(sun);
  camera.position.set(1.3, 1.2, 4.1);
  camera.lookAt(0, .9, 0);
  const pictures = [], heights = [];
  for (const [i, time] of [null, 0, .5].entries()) {
    if (time !== null && animations[0]) {
      if (i === 1) mixer.clipAction(animations[0]).play();
      mixer.setTime(time * animations[0].duration);
    }
    await new Promise(requestAnimationFrame); // the renderer reads bones once per frame
    await new Promise(requestAnimationFrame);
    world.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const m of meshes) {
      const own = m.isSkinnedMesh ? m : m.geometry; // what somebody holds has no bones
      own.computeBoundingBox();
      box.union(own.boundingBox.clone().applyMatrix4(m.matrixWorld));
    }
    heights.push([box.min.y, box.max.y]);
    renderer.render(world, camera);
    pictures.push(renderer.domElement.toDataURL('image/jpeg', .9));
  }
  const materials = new Set(meshes.map(m => m.material));
  return {
    meshes: meshes.map(m => ({name: m.name, triangles: (m.geometry.index ?? m.geometry.attributes.position).count / 3, morphs: Object.keys(m.morphTargetDictionary ?? {}), skinned: Boolean(m.isSkinnedMesh)})),
    bones: new Set(meshes.flatMap(m => m.skeleton?.bones ?? [])).size,
    textures: new Set([...materials].flatMap(m => Object.values(m).filter(v => v?.isTexture).map(t => t.source))).size,
    animations: animations.map(a => ({name: a.name, seconds: a.duration, tracks: a.tracks.length})), heights, pictures, credits: scene.userData.credits
  };
}

// Runs in dev/bench.html?transparent. Films the person on the stage one frame at a time for reels/capture/shoot.mjs:
// the engine is stepped by hand, so every frame is the same on every run, however slow the machine is.
import * as THREE from 'three/webgpu';

const {stage, human, library} = window.bench, {camera, controls, renderer, scene} = stage;
const V = new THREE.Vector3();
const rad = degrees => degrees * Math.PI / 180;
const away = span => span / 2 / Math.tan(camera.fov * Math.PI / 360);
const frame = () => new Promise(requestAnimationFrame);

scene.background = null;
let size = [540, 960];

/** The picture's size in pixels, and what stands around the person. paper: '#hex' for the real roll, null for a see-through picture. */
export function setup({width, height, light = 'soft', paper = null, shadow = true}) {
  size = [width, height];
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  camera.setViewOffset(width, height, 0, 0, width, height);
  camera.updateProjectionMatrix();
  stage.setPaper(paper, {seconds: 0});
  stage.setLight(light);
  if (!paper) stage.floor.visible = stage.contact.mesh.visible = shadow;
}

/** Puts somebody on the stage. quick: the same clothes and hair take on a new shape. */
export async function person(spec, quick = false) {
  await human.build(spec, {quick});
  if (quick) { human.update(0); await frame(); await frame(); }
}

/** Starts a movement at `time` seconds and lets hair and cloth hang for `settle` steps. */
export async function play(clip, time = 0, settle = 30) {
  const {player} = human;
  player.tracks = [];
  const moves = await library.clip(clip);
  player.play(moves);
  player.current.time = time;
  human.update(0);
  for (let i = 0; i < settle; i++) {
    player.current.time = time;
    human.update(1 / 60);
  }
  player.current.time = time;
  human.update(0);
  return {seconds: moves.duration, loop: moves.meta?.loop ?? true};
}

/** Changes the feeling or the look of the face without building anybody anew. */
export function clock() { return human.player.current?.time ?? 0; }

function place({yaw = 0, tilt = 3, look = [0, .95, 0], span = 2.3}) {
  if (typeof look === 'string') {
    const joint = human.rig.byName.get(look);
    joint.updateWorldMatrix(true, false);
    look = V.setFromMatrixPosition(joint.matrixWorld).toArray();
  }
  const a = rad(yaw), b = rad(tilt), d = away(span);
  controls.target.set(...look);
  camera.position.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)).multiplyScalar(d).add(controls.target);
  camera.lookAt(controls.target);
  camera.updateMatrixWorld(true);
}

/** Where joints are in the picture, in pixels: {name: [x, y]}. 'crown' is the top of head, hair and hat; 'ground' the floor under the hips. */
function spots(names) {
  const out = {}, [w, h] = size;
  const put = (name, v) => { v.project(camera); out[name] = [Math.round((v.x + 1) / 2 * w * 10) / 10, Math.round((1 - v.y) / 2 * h * 10) / 10]; };
  for (const name of names) {
    if (name === 'crown') {
      const c = human.crown();
      let top = -Infinity, x = 0, z = 0;
      for (let i = 0; i < c.length; i += 3) if (c[i + 1] > top) { top = c[i + 1]; x = c[i]; z = c[i + 2]; }
      put(name, V.set(x, top, z));
    } else if (name === 'ground') {
      const hips = human.rig.byName.get('hips').getWorldPosition(new THREE.Vector3());
      put(name, V.set(hips.x, 0, hips.z));
    } else {
      const joint = human.rig.byName.get(name);
      if (joint) put(name, joint.getWorldPosition(new THREE.Vector3()));
    }
  }
  return out;
}

/** Moves time on by dt seconds and draws. Returns {picture: data URL, spots}. */
export async function shoot({dt = 0, view = {}, track = [], quality = .9, type = 'image/png', renders = 1}) {
  if (dt) human.update(dt);
  human.group.updateMatrixWorld(true);
  await frame(); // the renderer reads bones once per frame
  place(view);
  for (let i = 0; i < renders; i++) stage.render();
  const copy = Object.assign(document.createElement('canvas'), {width: size[0], height: size[1]});
  copy.getContext('2d').drawImage(renderer.domElement, 0, 0);
  return {picture: copy.toDataURL(type, quality), spots: spots(track)};
}

export const joints = () => [...human.rig.byName.keys()];

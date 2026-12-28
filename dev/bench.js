// Developer page for looking at characters without the app around them.
// tools/shoot.mjs drives it through window.bench.
import * as THREE from 'three/webgpu';
import {Human} from '../src/engine/human.js';
import {Library} from '../src/engine/library.js';
import {Stage} from '../src/engine/stage.js';

const query = new URLSearchParams(location.search);
const stage = await new Stage(document.querySelector('#c'), {
  forceWebGL: query.get('gl') !== 'webgpu', transparent: query.has('transparent')
}).init();
const library = new Library();
const human = new Human(library);
human.lively = false; // the same picture every time
stage.scene.add(human.group);

window.bench = {
  THREE, stage, library, human, webgpu: stage.webgpu,
  /** spec, {clip, time, yaw (0 = face on, 90 = their left side), look: [x,y,z] or the name of a joint, span (metres of height shown)} */
  async show(spec, {clip = null, time = 0, yaw = 0, look = [0, .9, 0], span = 2, settle = 0} = {}, type = 'image/jpeg') {
    await human.build(spec);
    human.player.tracks = [];
    if (clip) {
      const c = await library.clip(clip);
      human.player.play(c);
      human.player.current.time = time;
    }
    human.update(0);
    for (let t = 0; t < settle; t += 1 / 60) human.update(1 / 60);
    return this.view({yaw, look, span}, type);
  },
  async view({yaw = 0, look = [0, .9, 0], span = 2} = {}, type = 'image/jpeg') {
    await new Promise(requestAnimationFrame); // the renderer reads bones once per frame, so a new pose needs a new one
    if (typeof look === 'string') {
      const joint = human.rig.byName.get(look);
      joint.updateWorldMatrix(true, false);
      look = new THREE.Vector3().setFromMatrixPosition(joint.matrixWorld).toArray();
    }
    const {camera, controls} = stage, a = yaw * Math.PI / 180;
    const d = span / 2 / Math.tan(camera.fov * Math.PI / 360);
    controls.target.set(...look);
    camera.position.set(look[0] + Math.sin(a) * d, look[1] + .02 * d, look[2] + Math.cos(a) * d);
    controls.enableDamping = false;
    stage.render();
    stage.render();
    if (stage.webgpu) await stage.renderer.backend.device.queue.onSubmittedWorkDone();
    // Copied straight after drawing: headless Chrome does not present WebGPU canvases.
    const {domElement: from} = stage.renderer, copy = document.createElement('canvas');
    copy.width = from.width;
    copy.height = from.height;
    stage.render();
    copy.getContext('2d').drawImage(from, 0, 0);
    return copy.toDataURL(type, .92);
  }
};
document.title = 'ready';

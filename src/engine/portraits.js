// Pictures of people who are not on the stage, and of other moments of the one who is. A second
// person is made behind the scenes, one at a time and in small steps, and is gone afterwards;
// nobody in front of the camera moves for it.
import * as THREE from 'three/webgpu';
import {Human} from './human.js';
import {extentOf} from './stage.js';
import {subjectOf} from './subject.js';
import {FOV, SLOPE, frameOf} from './view.js';

const SIDE_ON = .32; // radians that people are turned by, as on the stage at first
const MOMENT = .35; // of a movement, for a still picture
const HANG = 24, AT_ONCE = 6; // steps of 1/60 s for hair to come to rest, and how many between two frames
const MARGIN = {body: .93, bust: 1, face: 1};
const IDLE = 4000; // milliseconds until the memory for drawing is given back

const frame = () => new Promise(next => {
  const go = () => { clearTimeout(late); cancelAnimationFrame(soon); next(); };
  const soon = requestAnimationFrame(go), late = setTimeout(go, 120); // there are no frames in a hidden tab
});

export class Portraits {
  constructor(stage, library) {
    Object.assign(this, {stage, library, waiting: [], working: false, serial: 0, targets: new Map()});
    this.wings = new THREE.Group(); // where the second person is dressed, on the stage but out of sight
    this.wings.visible = false;
    stage.scene.add(this.wings);
    this.camera = new THREE.PerspectiveCamera(FOV, 1, .05, 40);
  }

  /**
   * A picture of whoever `spec` describes. width, height: pixels; view: 'body', 'bust' or 'face'; paper: '#hex', null for see-through,
   * left out for the paper on the stage; light: likewise; clip, time: another movement than the one in spec, and seconds into it;
   * priority: higher goes first. Resolves with an ImageBitmap, or a Blob if `type` ('image/webp') is given.
   */
  of(spec, {signal, priority = 0, ...options} = {}) {
    return new Promise((done, fail) => {
      if (signal?.aborted) return fail(signal.reason);
      const job = {spec, options, signal, priority, serial: this.serial++, done, fail};
      signal?.addEventListener('abort', () => {
        const at = this.waiting.indexOf(job);
        if (at >= 0) this.waiting.splice(at, 1);
        fail(signal.reason);
      }, {once: true});
      this.waiting.push(job);
      this.work();
    });
  }

  async work() {
    if (this.working) return;
    this.working = true;
    while (this.waiting.length) {
      const job = this.waiting.reduce((a, b) => b.priority > a.priority || (b.priority === a.priority && b.serial < a.serial) ? b : a);
      this.waiting.splice(this.waiting.indexOf(job), 1);
      await this.sit(job).then(job.done, job.fail);
    }
    this.working = false;
  }

  /** Makes somebody, takes their picture and lets them go. */
  async sit({spec, options, signal}) {
    const {clip: id = spec.animation, time} = options, human = new Human(this.library);
    Object.assign(human, {lively: false, unhurried: true});
    this.wings.add(human.group);
    try {
      const clip = id ? await this.library.clip(id) : null;
      signal?.throwIfAborted();
      if (!await human.build({...spec, strands: false})) return null;
      signal?.throwIfAborted();
      await frame();
      const {player} = human, at = time ?? (clip?.duration ?? 0) * MOMENT;
      if (clip) player.play(clip, 0);
      const subject = subjectOf(human, clip);
      const hold = dt => { if (clip) player.current.time = at - dt; human.update(dt); };
      hold(0);
      for (let i = 0; i < HANG && human.hair.some(h => h.swing); i++) {
        if (i % AT_ONCE === 0) await frame();
        hold(1 / 60);
      }
      await frame();
      signal?.throwIfAborted();
      const picture = this.shoot(human, subject, options);
      return await this.deliver(picture, options);
    } finally {
      // Shaders stay ready: those of the stage are the same.
      human.dispose();
    }
  }

  /**
   * Pictures of the person on the stage, spread evenly over the movement they are doing; count 1: as they are right now.
   * Options as for of().
   */
  async *frames(human, {count = 6, signal, ...options} = {}) {
    for (let i = 0; i < count; i++) {
      await frame();
      signal?.throwIfAborted();
      const {player, figure} = human, clip = player?.current?.clip;
      if (!figure) return;
      const picture = count === 1 || !clip ? this.shoot(human, this.stage.subject, options) : this.during(human, clip, clip.duration * i / (clip.meta.loop ? count : count - 1), () => this.shoot(human, this.stage.subject, options));
      yield await this.deliver(picture, options);
    }
  }

  /** Runs `job` with the live person in another pose, which nobody sees. Hair goes along with the head. */
  during(human, clip, time, job) {
    const {player, props, group, figure: {skirts}} = human, {tracks} = player;
    const posed = () => {
      player.tracks = [{clip, time, weight: 1, goal: 1, fade: 0}];
      try {
        player.still(clip, time);
        props.update();
        group.updateMatrixWorld(true);
        for (const s of skirts) s.update(props.seat(), 0);
        return job();
      } finally {
        player.tracks = tracks;
        human.update(0);
      }
    };
    return skirts.reduce((next, s) => () => s.unchanged(next), posed)();
  }

  /** Draws `human` at once. Resolves with the pixels: {data, width, height}. */
  shoot(human, subject, {width, height, view = 'body', paper, light, azimuth = SIDE_ON}) {
    [width, height] = [width, height].map(Math.round); // half a pixel, as on screens that enlarge by 1.25, would shift the rows
    const {stage, camera, wings} = this, {renderer, scene} = stage, high = SLOPE * MARGIN[view], aspect = width / height;
    const goal = frameOf(view, subject, {azimuth, room: {high, wide: high * aspect}}), pivot = view === 'body' ? goal.target : frameOf('body', subject, {azimuth, room: {high, wide: high * aspect}}).target;
    camera.aspect = aspect;
    camera.position.setFromSphericalCoords(goal.distance, goal.polar, goal.azimuth).add(goal.target);
    camera.lookAt(goal.target);
    camera.updateProjectionMatrix();
    const target = this.target(width, height), others = scene.children.filter(o => o.visible && o !== stage.lamps && o !== stage.contact.mesh && o !== stage.floor && o !== human.group);
    others.forEach(o => { o.visible = false; });
    wings.visible = human.group.parent === wings;
    renderer.setOutputRenderTarget(target);
    try {
      stage.aside({paper, light}, () => stage.paint({camera, target: goal.target, pivot, covers: true, ...extentOf(subject.points, pivot)}));
      return renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height).then(data => ({data, width, height}));
    } finally {
      renderer.setOutputRenderTarget(null);
      renderer.setRenderTarget(null);
      wings.visible = false;
      others.forEach(o => { o.visible = true; });
    }
  }

  target(width, height) {
    const {targets} = this, key = `${width} ${height}`;
    if (!targets.has(key)) targets.set(key, new THREE.RenderTarget(width, height, {generateMipmaps: false, depthBuffer: false}));
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.rest(), IDLE);
    return targets.get(key);
  }

  rest() {
    if (this.working) return void (this.idle = setTimeout(() => this.rest(), IDLE));
    this.targets.forEach(t => t.dispose());
    this.targets.clear();
  }

  /** Pixels as they come from the graphics card -> an ImageBitmap or a Blob. */
  async deliver(reading, {type, quality = .9}) {
    const {data, width, height} = await reading, flip = !this.stage.webgpu, image = new ImageData(width, height), out = image.data;
    for (let y = 0; y < height; y++) {
      let from = (flip ? height - 1 - y : y) * width * 4;
      for (let to = y * width * 4, end = to + width * 4; to < end; to += 4, from += 4) {
        const a = data[from + 3], k = a ? 255 / a : 0;
        out[to] = data[from] * k;
        out[to + 1] = data[from + 1] * k;
        out[to + 2] = data[from + 2] * k;
        out[to + 3] = a;
      }
    }
    if (!type) return createImageBitmap(image);
    const canvas = globalThis.OffscreenCanvas ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), {width, height});
    canvas.getContext('2d').putImageData(image, 0, 0);
    return canvas.convertToBlob?.({type, quality}) ?? new Promise(done => canvas.toBlob(done, type, quality));
  }

  dispose() {
    this.waiting.splice(0).forEach(job => job.fail(new DOMException('No longer needed', 'AbortError')));
    this.wings.removeFromParent();
    this.rest();
  }
}

// Keeps the 3D person on screen in step with the character spec.
import * as THREE from 'three/webgpu';
import {Human} from '../engine/human.js';
import {Stage} from '../engine/stage.js';
import {still} from './dom.js';

const HOLD = 1; // seconds to stay on the last frame of a clip that does not loop

export class Viewer extends EventTarget {
  constructor(canvas, library) {
    super();
    this.library = library;
    this.canvas = canvas;
    this.playing = !still.matches;
    this.human = new Human(library);
  }

  async init(options) {
    this.stage = await new Stage(this.canvas, {...options, transparent: true}).init();
    this.stage.scene.add(this.human.group);
    const eye = new THREE.Vector3(), other = new THREE.Vector3();
    this.stage.subject = {
      height: 1.75,
      head: () => {
        const {byName} = this.human.rig;
        byName.get('left_eye').getWorldPosition(eye);
        byName.get('right_eye').getWorldPosition(other);
        return eye.lerp(other, .5).setY(eye.y - .015);
      }
    };
    return this;
  }

  /** Draws `spec`. Calls made while one is being built are answered by the newest spec. */
  apply(spec) {
    this.wanted = spec;
    this.work ??= this.run().finally(() => { this.work = null; });
    return this.work;
  }

  async run() {
    let slow = setTimeout(() => this.tell('busy', true), 300);
    try {
      while (this.wanted) {
        const spec = this.wanted;
        this.wanted = null;
        await this.show(spec);
        // Lets a frame through, so the picture keeps up with a slider that is being dragged.
        await new Promise(next => { requestAnimationFrame(next); setTimeout(next, 100); });
      }
    } catch (error) {
      this.wanted = null;
      this.shown = null;
      throw error;
    } finally {
      clearTimeout(slow);
      this.tell('busy', false);
    }
  }

  async show(spec) {
    const look = JSON.stringify({...spec, animation: null});
    if (look !== this.shown) {
      if (!await this.human.build(spec)) return;
      this.shown = look;
      const {vertices: V} = this.human;
      let top = 0;
      for (let i = 1; i < V.length; i += 3) if (V[i] > top) top = V[i];
      this.stage.subject.height = top;
    }
    if (spec.animation && spec.animation !== this.clipId) await this.play(spec.animation);
    if (!this.running) {
      this.running = true;
      this.stage.frame('body', {seconds: 0, azimuth: .32});
      this.last = performance.now();
      this.stage.renderer.setAnimationLoop(now => this.tick(now));
    }
    this.tell('shown');
  }

  async play(id) {
    const clip = await this.library.clip(id), first = !this.clipId;
    this.clipId = id;
    this.human.player.play(clip, first ? 0 : .35);
    if (!this.playing) { // show the new pose even while paused
      this.human.player.tracks = [this.human.player.current];
      this.human.player.current.weight = 1;
      this.human.update(0);
    }
    this.tell('play');
  }

  /** Leaves the processor to other work, such as writing a file. */
  rest(on) {
    this.last = performance.now();
    this.stage.renderer.setAnimationLoop(on ? null : now => this.tick(now));
  }

  setPlaying(on) {
    this.playing = on;
    this.tell('play');
  }

  tick(now) {
    const dt = Math.min(.1, (now - this.last) / 1000), {player} = this.human;
    this.last = now;
    if (this.playing) {
      this.human.update(dt);
      const {clip, time} = player.current ?? {};
      if (clip && !clip.meta.loop && time > clip.duration + HOLD) player.play(clip, .5);
    }
    if (!this.work) this.stage.pace(dt);
    this.stage.update(dt);
    this.stage.render();
  }

  tell(type, detail) { this.dispatchEvent(new CustomEvent(type, {detail})); }
}

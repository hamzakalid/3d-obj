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
      ...this.stage.subject, height: 1.75, crown: () => this.human.crown(),
      eyes: () => {
        const {byName} = this.human.rig;
        byName.get('left_eye').getWorldPosition(eye);
        byName.get('right_eye').getWorldPosition(other);
        return eye.lerp(other, .5);
      }
    };
    return this;
  }

  /**
   * Draws `spec`. Calls made while one is being built are answered by the newest spec.
   * quick: a slider is on its way, so a rough shape will do until the next call.
   */
  apply(spec, {quick = false} = {}) {
    this.wanted = {spec, quick};
    return this.work ??= this.run();
  }

  async run() {
    let slow = setTimeout(() => this.tell('busy', true), 300);
    try {
      while (this.wanted) {
        const {spec, quick} = this.wanted;
        this.wanted = null;
        try {
          await this.show(spec, quick);
        } catch (error) {
          this.shown = null;
          if (!this.wanted) throw error; // else somebody newer is asked for already
        }
        // Lets a frame through, so the picture keeps up with a slider that is being dragged.
        await new Promise(next => { requestAnimationFrame(next); setTimeout(next, 100); });
      }
    } finally {
      this.work = null; // in one go with the last look at `wanted`, so that no call falls in between
      clearTimeout(slow);
      this.tell('busy', false);
    }
  }

  async show(spec, quick) {
    const look = JSON.stringify({...spec, animation: null}), {human, stage} = this;
    const clip = spec.animation && this.library.clip(spec.animation);
    clip?.catch(() => {}); // play() tells
    if (look !== this.shown) {
      if (!await human.build(spec, {quick})) return;
      this.shown = human.rough ? null : look;
      const {vertices: V} = human;
      let top = 0;
      for (let i = 1; i < V.length; i += 3) if (V[i] > top) top = V[i];
      stage.subject.height = top;
      stage.stirred = true;
      this.measured = null;
    }
    if (spec.animation && spec.animation !== this.clipId) await this.play(spec.animation);
    this.reframe();
    if (!this.running) {
      this.running = true;
      stage.frame('body', {seconds: 0, azimuth: .32});
      this.rest(false);
    }
    this.tell('shown');
  }

  /** Keeps all of the person in view, whatever they are now doing. */
  reframe() {
    const clip = this.human.player.current?.clip;
    if (this.measured === (clip ?? 'still')) return;
    this.measured = clip ?? 'still';
    this.stage.subject.points = this.human.reach(clip);
    this.stage.refit(still.matches || !this.running ? 0 : .5);
  }

  async play(id) {
    const clip = await this.library.clip(id), first = !this.clipId, {player} = this.human;
    this.clipId = id;
    player.play(clip, first ? 0 : undefined);
    if (!this.playing) { // show the new pose even while paused
      player.tracks = [player.current];
      player.current.weight = 1;
      this.human.update(0);
      this.stage.stirred = true;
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
      if (clip && !clip.meta.loop && time > clip.duration + HOLD) player.play(clip);
    }
    this.stage.update(dt);
    this.stage.draw(this.playing, this.work ? 0 : dt);
  }

  tell(type, detail) { this.dispatchEvent(new CustomEvent(type, {detail})); }
}

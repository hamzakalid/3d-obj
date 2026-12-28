// Keeps the 3D person on screen in step with the character spec.
import {Human} from '../engine/human.js';
import {Stage} from '../engine/stage.js';
import {subjectOf} from '../engine/subject.js';
import {still} from './dom.js';

const HOLD = 1; // seconds to stay on the last frame of a clip that does not loop

export class Viewer extends EventTarget {
  constructor(canvas, library) {
    super();
    this.library = library;
    this.canvas = canvas;
    this.playing = !still.matches;
    this.human = new Human(library);
    this.followers = new Set();
  }

  /** Calls back after every drawn frame, until the function this returns is called. */
  each(follow) {
    this.followers.add(follow);
    return () => this.followers.delete(follow);
  }

  async init(options) {
    this.stage = await new Stage(this.canvas, {...options, transparent: true}).init();
    this.stage.scene.add(this.human.group);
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
    if (!this.wanted) this.tell('shown'); // else somebody newer comes at once
  }

  /** Keeps all of the person in view, whatever they are now doing. */
  reframe() {
    const clip = this.human.player.current?.clip;
    if (this.measured === (clip ?? 'still')) return;
    this.measured = clip ?? 'still';
    this.stage.subject = subjectOf(this.human, clip);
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

  look(view) { this.stage.frame(view, {seconds: still.matches ? 0 : .7}); }

  /** The movement on the stage: {clip, time} with time in seconds from its beginning, or null. */
  get moment() {
    const now = this.human.player?.current;
    if (!now) return null;
    const {duration, meta} = now.clip;
    return {clip: now.clip, time: meta.loop ? now.time % duration : Math.min(now.time, duration)};
  }

  /** Goes to a point of the movement, in seconds. */
  seek(time) {
    const {player} = this.human;
    if (!player?.current) return;
    player.tracks = [player.current];
    Object.assign(player.current, {time, weight: 1});
    this.human.update(0);
    this.stage.stirred = true;
  }

  get speed() { return this.human.player?.speed ?? 1; }
  set speed(times) {
    if (this.human.player) this.human.player.speed = times;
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
    for (const follow of this.followers) follow(dt);
  }

  tell(type, detail) { this.dispatchEvent(new CustomEvent(type, {detail})); }
}

// The game as a whole: one object that all parts share, and the beat they move to.
import * as THREE from 'three/webgpu';
import {Clock} from './core/clock.js';
import {Events} from './core/events.js';
import {below, cardName, guessLevel, LEAST, LEVELS, Pace, ratioFor, sharp} from './core/level.js';
import {Seats} from './core/seats.js';
import {Solids} from './core/solids.js';
import {Wardrobe} from './core/wardrobe.js';
import {makePlan} from './plan/plan.js';

export class City extends Events {
  /** data, files: where the people's and the city's own files are. gl: 'webgpu' to try WebGPU; WebGL 2 is what everything was tested with. level: 'low' | 'middle' | 'high' | null for a guess. app: inside the app for phones. */
  constructor(canvas, {data = './data/', files = './city/', gl = null, level = null, hour = null, app = false} = {}) {
    super();
    Object.assign(this, {canvas, app, data: new URL(data, document.baseURI).href, files: new URL(files, document.baseURI).href, gl, parts: [], running: false, chosen: Boolean(level), broken: new Set(), fine: 1, steps: []}); // steps: what coarser() took away
    this.plan = makePlan(1);
    this.clock = new Clock();
    this.clock.fixed = hour;
    this.solids = new Solids(this.plan.ground);
    this.seats = new Seats();
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 1, .12, 2600);
    this.library = new Wardrobe(this.data);
    this.wanted = level;
  }

  /** Starts the graphics. Throws when the browser has no WebGL 2. */
  async open() {
    const {canvas} = this, renderer = this.renderer = new THREE.WebGPURenderer({canvas, antialias: false, forceWebGL: this.gl !== 'webgpu', powerPreference: 'high-performance'});
    await renderer.init();
    this.webgpu = Boolean(renderer.backend.isWebGPUBackend);
    this.level = LEVELS[this.wanted ?? guessLevel({app: this.app, card: this.webgpu ? '' : cardName(renderer.backend.gl)})];
    this.library.suit(this.level);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.pace = new Pace((way, fps) => !this.chosen && this[way](fps));
    for (const what of ['entered', 'arrived', 'level']) this.on(what, () => this.pace.rest());
    this.on('loading', what => { this.loading = what; this.pace.rest(6); });
    this.fit();
    new ResizeObserver(() => this.fit()).observe(canvas);
  }

  fit() {
    const {canvas, renderer, camera, level} = this, w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(ratioFor(this.app ? sharp(level) : level, w, h, devicePixelRatio) * this.fine);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    this.tell('size', {w, h});
  }

  /** Fewer pixels first, then a simpler picture, but that only when it is really slow. fps: pictures a second now. Says whether there was anything to do. */
  coarser(fps = 0) {
    const {level: {id}, fine} = this, next = below(id), step = fine > .75 ? [id, .75] : fps >= LEAST ? null : next ? [next, 1] : fine > .6 ? [id, .6] : null;
    if (!step) return false;
    this.steps.push([id, fine]);
    this.turn(...step);
    return true;
  }
  /** The last step back. */
  finer() { const step = this.steps.pop(); if (step) this.turn(...step); return Boolean(step); }
  turn(id, fine) { this.fine = fine; if (id === this.level.id) this.fit(); else this.setLevel(id); }

  setLevel(id, chosen = false) {
    if (chosen) { this.chosen = true; this.fine = 1; this.steps.length = 0; }
    this.level = LEVELS[id];
    this.library.suit(this.level);
    this.fit();
    this.tell('level', this.level);
  }

  /** Adds a part: a class with init(), update(dt), dispose(). They move in the order in which they were added, each from the moment when wake() has brought it up. */
  place(name, Part) { const part = this[name] = new Part(this); this.parts.push({name, part, awake: false}); return part; }
  async wake(name) { const entry = this.parts.find(p => p.name === name); if (!entry) return null; await entry.part.init?.(); entry.awake = true; this.tell('awake', name); return entry.part; }

  start() {
    this.running = true;
    let last = performance.now();
    this.renderer.setAnimationLoop(now => {
      if (!this.running) return;
      const real = (now - last) / 1000; last = now;
      if (real <= 0) return;
      if (!this.loading) this.pace.add(real);
      this.step(Math.min(real, .1));
    });
  }
  stop() { this.running = false; this.renderer.setAnimationLoop(null); }

  /** One picture. A part that fails is reported once and the others go on. */
  step(dt) {
    if (this.still > 0) { this.still -= dt; dt *= .05; } // a blow lands: the picture holds its breath (play/fight-player.js)
    this.dt = dt;
    for (const {name, part, awake} of this.parts) {
      if (awake) try { part.update?.(dt); } catch (error) { if (!this.broken.has(name)) { this.broken.add(name); console.error(`city: ${name}`, error); this.tell('broken', {name, error}); } }
    }
    if (this.world?.ready) this.world.draw(); else this.renderer.render(this.scene, this.camera);
    this.tell('drawn'); // the pixels can be read until this function is left
  }

  dispose() { this.stop(); for (const {part} of [...this.parts].reverse()) part.dispose?.(); this.renderer.dispose(); }
}

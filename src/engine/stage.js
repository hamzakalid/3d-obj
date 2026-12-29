// Renderer, lights, floor and camera.
import * as THREE from 'three/webgpu';
import {Gestures} from './gestures.js';
import {SETUPS} from './lights.js';
import {fullRatio, Pace} from './pace.js';
import {DEPTH, ROOM_DEPTH, StudioSet} from './set.js';
import {ContactShadow, studioEnvironment} from './studio.js';
import {FOV, SLOPE, View} from './view.js';

const PAPER = {width: 2.3, most: 4.4, beside: .55, front: 2.4}; // metres; beside: what the stands need on both sides together
const ROLL_BELOW = 17; // pixels from the top of the free part of the canvas to the middle of the roll
const V = new THREE.Vector3(), still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

/** 'webgpu', 'webgl' or null: what this browser can draw with. */
export async function graphicsSupport() {
  if (globalThis.navigator?.gpu && await navigator.gpu.requestAdapter().catch(() => null)) return 'webgpu';
  return document.createElement('canvas').getContext('webgl2') ? 'webgl' : null;
}

const stages = new WeakMap();

/** The stage an object stands on, or undefined while it is in no scene. */
export function stageOf(object) {
  while (object.parent) object = object.parent;
  return stages.get(object);
}

/** How far `points` get from an upright line through `pivot`, and how high. */
export function extentOf(points, pivot) {
  let reach = 0, top = 0;
  for (let i = 0; i < points.length; i += 3) {
    reach = Math.max(reach, Math.hypot(points[i] - pivot.x, points[i + 2] - pivot.z));
    top = Math.max(top, points[i + 1]);
  }
  return {reach, top};
}

export class Stage {
  /** `transparent` leaves the background to the page behind the canvas. `fine`: as fullRatio() takes it. */
  constructor(canvas, {forceWebGL = false, transparent = false, fine = false} = {}) {
    this.renderer = new THREE.WebGPURenderer({canvas, antialias: true, forceWebGL, alpha: transparent});
    this.renderer.shadowMap.enabled = true;
    // Keeps hues as chosen, so a picked skin tone or shirt colour is the one you see.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.transparent = transparent;
    this.fine = fine;
    this.scene = new THREE.Scene();
    stages.set(this.scene, this);
    this.aloft = new Set(); // objects that never come near the floor
    this.camera = new THREE.PerspectiveCamera(FOV, 1, .05, 40);
    this.camera.position.set(0, 1.2, 4.6);
    // What the camera shows: points around the whole person, and as functions the eyes and points around the head.
    this.view = new View(this.camera, {points: [0, 0, 0, 0, 1.75, 0], eyes: () => V.set(0, 1.6, .05), crown: () => [0, 1.75, 0]});
    this.controls = {target: this.view.target}; // for whoever sets the camera by hand
    this.pace = new Pace();
    this.sharp = true; // drawing every pixel, as for a picture that stands still
    this.stirred = true; // something changed since the last render()
    this.chores = []; // waiting for the next frame to be drawn
    this.set = null; // the paper and all that hangs on it, once there is any
    this.paperColor = null;
    this.light = 'soft';
    this.extent = {reach: 1.05, top: 1.9}; // metres that the person takes up around the middle
    const {view} = this, stir = f => (...args) => { this.stirred = true; return f(...args); };
    this.gestures = new Gestures(canvas, {
      press: () => view.press(), drop: () => view.drop(), whole: stir(() => this.frame('body', {seconds: still?.matches ? 0 : .6})),
      drag: stir((dx, dy) => view.drag(dx, dy)), shift: stir((dx, dy) => view.shift(dx, dy)), zoom: stir((by, x, y) => view.zoom(by, x, y))
    });
  }

  async init() {
    const {renderer, scene} = this;
    await renderer.init();
    this.webgpu = renderer.backend.isWebGPUBackend === true;
    if (!this.transparent) scene.background = new THREE.Color('#dfe3e6');
    this.lamps = new THREE.Group();
    const lamp = () => {
      const it = new THREE.DirectionalLight();
      this.lamps.add(it, it.target);
      return it;
    };
    const key = this.key = lamp(), rim = this.rim = lamp();
    key.target.position.set(0, .9, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, {left: -1.35, right: 1.35, top: 1.5, bottom: -1.5, near: .5, far: 9});
    key.shadow.bias = -.0004;
    key.shadow.normalBias = .012;
    key.shadow.radius = 5;
    this.lamp = lamp;
    this.lit('soft');

    const floor = this.floor = new THREE.Mesh(new THREE.CircleGeometry(7, 48), new THREE.ShadowMaterial({opacity: .16}));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.contact = new ContactShadow();
    scene.add(this.lamps, floor, this.contact.mesh);
    this.resize();
    return this;
  }

  // ---- the studio around the person

  /** The colour of the paper roll ('#hex'), or null for none. seconds: how long new paper takes to come down. */
  setPaper(color, {seconds = still?.matches ? 0 : .6} = {}) {
    if (color === this.paperColor) return;
    const before = this.paperColor, {set} = this.studio();
    this.paperColor = color;
    set.paper.visible = set.stands.visible = Boolean(color);
    this.floor.visible = !color;
    if (color) set.setColor(color, before && this.view.goal ? seconds : 0);
    this.furnish(0);
    this.stirred = true;
  }

  /** One of LIGHTS in set.js. */
  setLight(id) {
    if (!SETUPS[id] || id === this.light) return;
    this.studio();
    this.light = id;
    this.lit(id);
    this.stirred = true;
  }

  /** Studio lights off, as on a dark page: the paper gets darker towards its edges. */
  setDark(on) {
    this.studio().set.setDark(on);
    this.stirred = true;
  }

  /** A wall and a floor behind the paper in this colour; null leaves them to the page. */
  setRoom(color) {
    this.studio().set.setRoom(color);
    this.stirred = true;
  }

  /** {height: metres}: lines every 10 cm on the paper and a red one at that height; null: a plain paper. */
  set chart(chart) {
    const {u} = this.studio().set;
    u.chart.value = chart ? 1 : 0;
    if (chart) u.tall.value = chart.height;
    this.stirred = true;
  }

  /** Makes the paper and the lamps that only some of the lights need. */
  studio() {
    if (this.set) return this;
    this.set = new StudioSet(this.key);
    this.set.camera = this.camera;
    this.set.paper.visible = this.set.stands.visible = false;
    this.left = this.lamp();
    this.right = this.lamp();
    this.lamps.add(this.set.group);
    this.lit(this.light);
    this.renderer.dithering = true; // wide, even surfaces would show steps
    this.view.roomy = true;
    if (this.view.goal) this.refit();
    return this;
  }

  /** Points the lamps and paints the room that shines on everybody. */
  lit(id) {
    const setup = SETUPS[id], {scene} = this;
    for (const name of ['key', 'rim', 'left', 'right']) {
      const lamp = this[name], {color, power, place} = setup[name] ?? {color: '#fff', power: 0, place: [0, 2, 3]};
      if (!lamp) continue;
      lamp.color.set(color);
      lamp.intensity = power;
      lamp.position.set(...place);
    }
    scene.environment = studioEnvironment(this.renderer, setup.around, scene.environment?.renderTarget);
    scene.environmentIntensity = setup.around.power;
    this.set?.setLight(id);
  }

  /** Width of the paper and height of the roll for the person and the window as they are now. */
  furnish(dt) {
    const {set, view} = this, {whole, box: {h}, insets} = view;
    if (!this.paperColor || !whole) return false;
    // As from the usual height of the camera, so that tilting does not move the roll.
    const polar = 1.47, sin = Math.sin(polar), cos = Math.cos(polar), eye = {y: whole.target.y + whole.distance * cos, z: whole.distance * sin}, scale = 2 * SLOPE / h;
    const t = ((h - insets.top - insets.bottom) / 2 - ROLL_BELOW) * scale, {reach, top} = this.extent = extentOf(this.subject.points, whole.target);
    const height = Math.min(Math.max(2.75, top + .6), Math.max(top + .12, eye.y + (eye.z + DEPTH) * (t * sin - cos) / (sin + t * cos)));
    const seen = (view.box.w - insets.left - insets.right) * scale * (eye.z + DEPTH), wish = Math.min(PAPER.most, Math.max(PAPER.width, 2 * reach + .5));
    const goal = {width: seen > wish + PAPER.beside ? wish : Math.max(wish, seen * 1.1), height};
    const {size} = set, k = dt && size.width ? 1 - Math.exp(-dt * 9) : 1, near = Math.abs(goal.width - size.width) + Math.abs(goal.height - size.height) < .003;
    const mix = name => near ? goal[name] : size[name] + (goal[name] - size[name]) * k;
    return set.resize(mix('width'), mix('height'), PAPER.front);
  }

  /** Paper as far as `camera` can see, as in a picture cut out of a larger one. */
  cover(camera) {
    const {set} = this, eye = set.group.worldToLocal(camera.position.clone());
    let wide = 1, high = 2, front = 1.5;
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      const way = set.group.worldToLocal(V.set(x, y, .5).unproject(camera)).sub(eye), wall = (-DEPTH - eye.z) / way.z, floor = way.y < 0 ? -eye.y / way.y : Infinity;
      const t = Math.min(wall > 0 ? wall : Infinity, floor);
      if (t === Infinity) continue;
      wide = Math.max(wide, Math.abs(eye.x + way.x * t));
      if (t === wall) high = Math.max(high, eye.y + way.y * t);
      else front = Math.max(front, eye.z + way.z * t);
    }
    set.resize(wide * 2.1, high + .3, front + .2);
  }

  /**
   * Turns the studio to the camera, so that it is the person who seems to turn. pivot: the place it turns around, or null to leave it as built.
   * reach, top: how far the person gets from there, for the shadow. covers: the paper goes on beyond the picture.
   */
  align({camera, target, pivot, reach, top, covers}) {
    const {lamps, scene, key, set} = this, turn = pivot ? Math.atan2(camera.position.x - target.x, camera.position.z - target.z) : 0;
    lamps.rotation.y = turn;
    lamps.position.set(pivot?.x ?? 0, 0, pivot?.z ?? 0);
    lamps.updateMatrixWorld();
    scene.environmentRotation.y = turn;
    if (!set?.paper.visible) return;
    reach = Math.max(1.05, reach);
    top = Math.max(1.9, top);
    set.camera = camera;
    set.stands.visible = !covers;
    if (covers) this.cover(camera);
    const {position: {x, y, z}, shadow: {camera: eye}} = key, flat = Math.hypot(x, z), l = Math.hypot(flat, y - .9), up = flat / l, down = (y - .9) / l;
    const holds = {left: -reach - .15, right: reach + .15, top: (top - .9) * up + reach * down + .1, bottom: -.9 * up - reach * down - .1, far: l + reach + 2};
    if (Object.entries(holds).some(([k, v]) => Math.abs(eye[k] - v) > .01)) {
      Object.assign(eye, holds);
      eye.updateProjectionMatrix();
    }
  }

  // ---- the window

  resize() {
    const {clientWidth: w, clientHeight: h} = this.renderer.domElement;
    this.shut = !w || !h; // squeezed out of the window: nothing to see, and no size to work with
    if (this.shut) return;
    this.view.box = {w, h};
    this.pace.full = fullRatio(w, h, globalThis.devicePixelRatio || 1, this.fine);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.fit(w, h);
    this.stirred = true;
  }

  /** Pixels drawn per point of the screen. */
  get ratio() { return this.sharp ? this.pace.steps[0] : this.pace.ratio; }

  /** Draws a fine picture from now on, or the usual one. */
  refine(fine) {
    this.fine = Boolean(fine);
    this.resize();
  }

  /** The picture once it stands still: {width, height} in pixels, and whether a fine one would have more of them. */
  get pixels() {
    const {w, h} = this.view.box ?? {w: 0, h: 0}, device = globalThis.devicePixelRatio || 1, ratio = fullRatio(w, h, device, this.fine);
    return {width: Math.floor(w * ratio), height: Math.floor(h * ratio), more: fullRatio(w, h, device, true) > fullRatio(w, h, device, false) + .01};
  }

  /**
   * Draws what changed. `lively`: more will follow at once, so a slow machine draws fewer pixels;
   * when nothing moves any more, the last picture has all of them.
   */
  draw(lively, seconds = 0) {
    if (this.shut) return;
    const live = lively || this.stirred;
    if (seconds && live) this.pace.tell(seconds);
    this.sharp = !live;
    if (this.renderer.getPixelRatio() !== this.ratio) this.resize();
    if (live || this.stirred) this.render();
  }

  /** Centres the camera on the part of the canvas that no panel covers. */
  fit(w, h) {
    const {camera, view: {insets: {top, right, bottom, left}}} = this;
    camera.aspect = w / Math.max(1, h);
    camera.setViewOffset(w, h, (right - left) / 2, (bottom - top) / 2, w, h);
  }

  /** Pixels covered by other things at each edge of the canvas. Takes effect at the next resize(). */
  setInsets(insets) { Object.assign(this.view.insets, insets); }

  // ---- the view

  get subject() { return this.view.subject; }
  set subject(subject) { this.view.subject = subject; }
  get frameName() { return this.view.name; }
  /** Whether somebody zoomed or moved the view themselves since the last frame(); turning alone does not count. */
  get zoomed() { return this.view.own; }
  /** Whether the last press on the canvas moved, and so was no click. */
  get dragged() { return this.gestures.dragged; }
  /** While true the camera does not follow changes of the person, as for a hand on the height chart. */
  get hold() { return this.view.hold; }
  set hold(on) { this.view.keep(on); this.stirred = true; }

  /** Goes to a named view ('body', 'bust' or 'face'). Keeps the side the person is seen from. */
  frame(name, options) {
    this.view.frame(name, options);
    this.stirred = true;
    if (!options?.seconds && options?.seconds !== undefined) this.furnish(0);
  }

  /** After the person or the window changed: shows all of them again, unless somebody chose a view of their own. */
  refit(seconds = 0) {
    this.view.refit(seconds);
    if (!seconds) this.furnish(0);
    this.stirred = true;
  }

  /** The person turns to their left, in radians. */
  turn(by) { this.nudge({turn: -by}); }

  /** Turns and tilts (radians) and zooms (factor) from buttons and keys. */
  nudge({turn = 0, tilt = 0, zoom = 1}) {
    const {view} = this;
    this.stirred = true;
    if (turn) view.turn(-turn);
    if (tilt) view.tilt(-tilt);
    if (zoom === 1) return;
    // Coming nearer, most people want to see the face.
    const {w, h} = view.box, at = V.copy(this.subject.eyes()).project(this.camera), inside = Math.abs(at.x) < 1 && Math.abs(at.y) < 1;
    if (inside) view.zoom(zoom, (at.x + 1) * w / 2, (1 - at.y) * h / 2);
    else view.zoom(zoom);
  }

  /** Pixels from the top of the canvas to a height in metres, where the person stands; and back. */
  heightOf(metres) { return this.view.pixelAt(metres); }
  metresAt(pixel) { return this.view.metresAt(pixel); }

  /** Where the hanging paper is on the canvas, in pixels. */
  get paper() {
    const {view, set} = this, {width, height} = set?.size ?? {width: PAPER.width, height: 2.4}, at = s => view.acrossAt(s * width / 2, 1.2, DEPTH);
    return {left: at(-1), right: at(1), top: view.pixelAt(height, DEPTH), bottom: view.pixelAt(0, DEPTH)};
  }

  /** Where the wall behind the studio meets its floor, in pixels from the top. */
  get horizon() { return this.view.pixelAt(0, ROOM_DEPTH); }

  // ---- drawing

  update(dt) {
    const {view, set} = this;
    if (view.update(dt)) this.stirred = true;
    if (set && this.furnish(dt)) this.stirred = true;
    if (set?.step(dt)) this.stirred = true;
  }

  render() {
    const {camera, controls: {target}, view, set, extent, pick} = this;
    this.stirred = false;
    camera.lookAt(target);
    // By hand the camera may look from anywhere, so then there is paper everywhere.
    this.paint({camera, target, pivot: set && (view.goal ? view.whole.target : this.paperColor ? target : null), covers: !view.goal, ...extent}, () => pick?.trace());
    if (pick?.line) pick.line.visible = false;
    for (const job of this.chores.splice(0)) job();
  }

  /** Draws the scene for one `shot`, see align(). last: called when only the picture itself is left to draw. */
  paint(shot, last) {
    const {renderer, scene, set, floor, contact, aloft} = this;
    shot.camera.updateMatrixWorld();
    this.align(shot);
    contact.update(renderer, scene, [floor, contact.mesh, ...aloft, ...set ? [set.paper, set.stands, set.room] : []]);
    last?.();
    renderer.render(scene, shot.camera);
  }

  /**
   * Draws a picture beside what is on the stage: `draw` gets to call paint() with another paper and light, and then all is as before.
   * paper: '#hex', or null for a picture one can see through; room: whether what is behind the paper shows too.
   */
  aside({paper = this.paperColor, light = this.light, room = false}, draw) {
    if (paper || light !== this.light) this.studio();
    const {set, floor, renderer} = this, back = set?.keep(), {visible} = floor, before = this.light;
    renderer.updateFrame(); // else bones and shadows count as drawn already
    if (set) {
      set.room.visible &&= room;
      set.stands.visible = false;
      set.paper.visible = Boolean(paper);
      set.setDark(false);
      set.u.chart.value = 0;
      if (paper) set.setColor(paper);
    }
    floor.visible = !paper;
    if (light !== before) this.lit(light);
    try {
      return draw();
    } finally {
      back?.();
      floor.visible = visible;
      if (light !== before) this.lit(before);
      renderer.updateFrame();
      this.stirred = true;
    }
  }

  /** Runs `job` once the next frame is drawn. */
  later(job) {
    this.chores.push(job);
    this.stirred = true;
  }

  /** Compiles and uploads what `group` needs to be drawn here, without holding up the page. */
  prepare(group) { return this.renderer.compileAsync(group, this.camera, this.scene); }

  /**
   * A picture as a 2D canvas, showing what the screen shows; if that is all of the person, the picture does so in its own shape.
   * paper: '#hex', null for a see-through picture; left out, as on the stage. stands: with the ends of the paper and what it hangs on.
   * side: seen from this far to the person's left, in radians, at the height of the eyes, and all of what `frame` names ('body', 'bust' or
   * 'face'), whatever the screen shows; left out, as on the screen.
   */
  snapshot({width, height, paper, stands = false, side = null, frame = this.frameName}) {
    const {renderer, camera, view} = this, ratio = renderer.getPixelRatio(), {width: w, height: h} = renderer.getSize(new THREE.Vector2()), {top, bottom} = view.insets;
    const {zoom} = camera, place = camera.position.clone(), target = view.target.clone(), pivot = this.set && view.whole?.target;
    const copy = Object.assign(document.createElement('canvas'), {width, height}), pen = copy.getContext('2d');
    if (!pen) throw new Error('Out of memory');
    camera.clearViewOffset();
    camera.aspect = width / height;
    if (this.zoomed && side === null) camera.zoom = h / Math.max(1, h - top - bottom);
    else {
      const [azimuth, polar] = side === null ? [view.theta, view.phi] : [side, Math.PI / 2 - .03];
      const high = SLOPE * .9, goal = view.frameOf(frame, {azimuth, polar, room: {high, wide: high * width / height}});
      target.copy(goal.target);
      camera.position.setFromSphericalCoords(goal.distance, polar, azimuth).add(target);
    }
    camera.updateProjectionMatrix();
    camera.lookAt(target);
    try {
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      this.aside({paper, room: stands}, () => this.paint({camera, target, pivot, covers: !stands, ...this.extent}));
      pen.drawImage(renderer.domElement, 0, 0);
      return copy;
    } finally {
      camera.zoom = zoom;
      camera.position.copy(place);
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      this.fit(w, h);
      this.render();
    }
  }
}

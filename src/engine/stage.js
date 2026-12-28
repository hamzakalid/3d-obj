// Renderer, lights, floor and camera.
import * as THREE from 'three/webgpu';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {fitPoints} from './framing.js';
import {Pace} from './pace.js';
import {ContactShadow, studioEnvironment} from './studio.js';

const FOV = 26, SLOPE = Math.tan(FOV * Math.PI / 360), POLAR = {body: 1.47, face: 1.5};
const NECK = .19, SIDE = .2, BRIM = .3; // metres that the view of the face shows below and beside the eyes, and of a hat at most
const V = new THREE.Vector3(), S = new THREE.Spherical();
const ease = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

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

export class Stage {
  /** `transparent` leaves the background to the page behind the canvas. */
  constructor(canvas, {forceWebGL = false, transparent = false} = {}) {
    this.renderer = new THREE.WebGPURenderer({canvas, antialias: true, forceWebGL, alpha: transparent});
    this.renderer.shadowMap.enabled = true;
    // Keeps hues as chosen, so a picked skin tone or shirt colour is the one you see.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.transparent = transparent;
    this.scene = new THREE.Scene();
    stages.set(this.scene, this);
    this.aloft = new Set(); // objects that never come near the floor
    this.camera = new THREE.PerspectiveCamera(FOV, 1, .05, 40);
    this.camera.position.set(0, 1.2, 4.6);
    const controls = this.controls = new OrbitControls(this.camera, canvas);
    controls.target.set(0, .92, 0);
    controls.enableDamping = true;
    controls.dampingFactor = .09;
    controls.minDistance = .35;
    controls.maxDistance = 9;
    controls.maxPolarAngle = Math.PI * .56;
    controls.zoomSpeed = .7;
    controls.addEventListener('start', () => { this.move = null; });
    this.insets = {top: 0, right: 0, bottom: 0, left: 0};
    this.pace = new Pace();
    this.sharp = true; // drawing every pixel, as for a picture that stands still
    this.stirred = true; // something changed since the last render()
    this.chores = []; // waiting for the next frame to be drawn
    this.frameName = 'body';
    this.goal = null; // where the last frame() put the camera
    // What the camera shows: points around the whole person, and as functions the eyes and points around the head.
    this.subject = {points: [0, 0, 0, 0, 1.75, 0], eyes: () => V.set(0, 1.6, .05), crown: () => [0, 1.75, 0]};
  }

  async init() {
    const {renderer, scene} = this;
    await renderer.init();
    this.webgpu = renderer.backend.isWebGPUBackend === true;
    if (!this.transparent) scene.background = new THREE.Color('#dfe3e6');
    scene.environment = studioEnvironment(renderer);
    scene.environmentIntensity = .78;

    const key = this.key = new THREE.DirectionalLight('#fff4e8', 2);
    key.position.set(1.9, 3.5, 2.9);
    key.target.position.set(0, .9, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, {left: -1.35, right: 1.35, top: 1.5, bottom: -1.5, near: .5, far: 9});
    key.shadow.bias = -.0004;
    key.shadow.normalBias = .012;
    key.shadow.radius = 5;
    const rim = new THREE.DirectionalLight('#dce8ff', 1.5);
    rim.position.set(-2.4, 2.8, -2.6);
    scene.add(key, key.target, rim);

    const floor = this.floor = new THREE.Mesh(new THREE.CircleGeometry(7, 48), new THREE.ShadowMaterial({opacity: .16}));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.contact = new ContactShadow();
    scene.add(floor, this.contact.mesh);
    this.resize();
    return this;
  }

  resize() {
    const {clientWidth: w, clientHeight: h} = this.renderer.domElement;
    this.pace.full = Math.min(2, globalThis.devicePixelRatio || 1);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.fit(w, h);
    this.stirred = true;
  }

  /** Pixels drawn per point of the screen. */
  get ratio() { return this.sharp ? this.pace.steps[0] : this.pace.ratio; }

  /**
   * Draws what changed. `lively`: more will follow at once, so a slow machine draws fewer pixels;
   * when nothing moves any more, the last picture has all of them.
   */
  draw(lively, seconds = 0) {
    const live = lively || this.stirred;
    if (seconds && live) this.pace.tell(seconds);
    this.sharp = !live;
    if (this.renderer.getPixelRatio() !== this.ratio) this.resize();
    if (live || this.stirred) this.render();
  }

  /** Centres the camera on the part of the canvas that no panel covers. */
  fit(w, h) {
    const {top, right, bottom, left} = this.insets, {camera} = this;
    camera.aspect = w / Math.max(1, h);
    camera.setViewOffset(w, h, (right - left) / 2, (bottom - top) / 2, w, h);
  }

  /** Pixels covered by other things at each edge of the canvas. Takes effect at the next resize(). */
  setInsets(insets) { Object.assign(this.insets, insets); }

  /** The free part of the canvas, less a margin, as tangents of the angles it covers from its middle. */
  room() {
    const {clientWidth: w, clientHeight: h} = this.renderer.domElement, {top, right, bottom, left} = this.insets;
    const high = Math.max(80, h - top - bottom), wide = Math.max(80, w - left - right), scale = SLOPE / Math.max(1, h);
    const gap = side => Math.min(36, Math.max(8, side * .045));
    return {wide: (wide - 2 * gap(wide)) * scale, high: (high - 2 * gap(high)) * scale};
  }

  /** Target, distance and angles that show all of the person, or the face, in `room`. */
  frameOf(name, {azimuth, polar = POLAR[name], room = this.room()}) {
    const {subject} = this;
    if (name === 'face') {
      const eyes = subject.eyes().clone(), {x, y, z} = eyes, points = [x - SIDE, y - NECK, z, x + SIDE, y - NECK, z], crown = subject.crown();
      for (let i = 0; i < crown.length; i += 3) {
        V.set(crown[i] - x, 0, crown[i + 2] - z).clampLength(0, BRIM);
        points.push(x + V.x, crown[i + 1], z + V.z);
      }
      // Shoulders look better than air above the hair, so what a tall view has to spare goes below.
      const fit = fitPoints(points, {azimuth, polar, ...room, x, z, above: .3});
      return {target: eyes.setY(fit.y), lift: fit.y - y, distance: fit.distance, azimuth, polar};
    }
    const {points} = subject, [x, z] = [0, 2].map(k => {
      let low = Infinity, high = -Infinity;
      for (let i = k; i < points.length; i += 3) { low = Math.min(low, points[i]); high = Math.max(high, points[i]); }
      return (low + high) / 2;
    });
    const {y, distance} = fitPoints(points, {azimuth, polar, ...room, x, z});
    return {target: new THREE.Vector3(x, y, z), distance, azimuth, polar};
  }

  /** Goes to a named view ('body' or 'face'). Keeps the side the person is seen from. */
  frame(name, {seconds = .7, azimuth, polar} = {}) {
    this.frameName = name;
    const {camera, controls} = this, from = new THREE.Spherical().setFromVector3(V.subVectors(camera.position, controls.target));
    const goal = this.goal = this.frameOf(name, {azimuth: azimuth ?? this.move?.goal.azimuth ?? from.theta, polar});
    controls.maxDistance = Math.max(9, goal.distance * 1.5);
    this.move = {t: 0, seconds, from, start: controls.target.clone(), goal};
    if (!seconds) this.glide(0);
  }

  /** Whether somebody zoomed or moved the view themselves since the last frame(); turning alone does not count. */
  get zoomed() {
    const {move, goal, camera, controls} = this;
    if (move || !goal) return false;
    const away = this.frameName === 'face' ? 0 : controls.target.distanceTo(goal.target);
    return away > .02 || Math.abs(camera.position.distanceTo(controls.target) / goal.distance - 1) > .02;
  }

  /** After the person or the window changed: shows all of them again, unless somebody chose a view of their own. */
  refit(seconds = 0) {
    if (this.zoomed) return;
    this.frame(this.frameName, {seconds, polar: this.move?.goal.polar ?? S.setFromVector3(V.subVectors(this.camera.position, this.controls.target)).phi});
  }

  glide(dt) {
    const {move, camera, controls} = this;
    move.t = move.seconds ? Math.min(1, move.t + dt / move.seconds) : 1;
    const k = ease(move.t), {from, goal} = move, mix = (a, b) => a + (b - a) * k;
    controls.target.lerpVectors(move.start, goal.target, k);
    camera.position.setFromSphericalCoords(
      Math.exp(mix(Math.log(from.radius), Math.log(goal.distance))), mix(from.phi, goal.polar), mix(from.theta, goal.azimuth))
      .add(controls.target);
    if (move.t === 1) this.move = null;
  }

  /** Turns (radians) and zooms (factor) from buttons and keys. */
  nudge({turn = 0, tilt = 0, zoom = 1}) {
    this.move = null;
    const {camera, controls} = this, s = new THREE.Spherical().setFromVector3(V.subVectors(camera.position, controls.target));
    s.theta += turn;
    s.phi = Math.min(controls.maxPolarAngle, Math.max(.15, s.phi + tilt));
    s.radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, s.radius * zoom));
    camera.position.setFromSpherical(s).add(controls.target);
    this.stirred = true;
  }

  update(dt) {
    const {controls, camera} = this;
    if (this.move) {
      this.glide(dt);
      this.stirred = true;
    } else if (this.frameName === 'face') {
      // Drifts after the head, slowly enough that nods still read as nods.
      V.copy(this.subject.eyes());
      V.y += this.goal.lift;
      V.sub(controls.target).multiplyScalar(1 - Math.exp(-dt * 2.4));
      controls.target.add(V);
      camera.position.add(V);
    }
    if (controls.update()) this.stirred = true;
  }

  render() {
    this.stirred = false;
    this.controls.update();
    this.contact.update(this.renderer, this.scene, [this.floor, this.contact.mesh, ...this.aloft]);
    this.renderer.render(this.scene, this.camera);
    for (const job of this.chores.splice(0)) job();
  }

  /** Runs `job` once the next frame is drawn. */
  later(job) {
    this.chores.push(job);
    this.stirred = true;
  }

  /** Compiles and uploads what `group` needs to be drawn here, without holding up the page. */
  prepare(group) { return this.renderer.compileAsync(group, this.camera, this.scene); }

  /** A picture as a 2D canvas, showing what the screen shows; if that is all of the person, the picture does so in its own shape. */
  snapshot({width, height, backdrop = null}) {
    const {renderer, camera, controls} = this, ratio = renderer.getPixelRatio();
    const {width: w, height: h} = renderer.getSize(new THREE.Vector2()), {top, bottom} = this.insets;
    const {zoom} = camera, place = camera.position.clone(), target = controls.target.clone();
    camera.clearViewOffset();
    camera.aspect = width / height;
    if (this.zoomed) camera.zoom = h / Math.max(1, h - top - bottom);
    else {
      const {theta: azimuth, phi: polar} = S.setFromVector3(V.subVectors(place, target)), high = SLOPE * .9;
      const goal = this.frameOf(this.frameName, {azimuth, polar, room: {high, wide: high * width / height}});
      controls.target.copy(goal.target);
      camera.position.setFromSphericalCoords(goal.distance, polar, azimuth).add(goal.target);
    }
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    this.render();
    const copy = document.createElement('canvas'), context = copy.getContext('2d');
    Object.assign(copy, {width, height});
    backdrop?.(context, width, height);
    context.drawImage(renderer.domElement, 0, 0);
    camera.zoom = zoom;
    camera.position.copy(place);
    controls.target.copy(target);
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    this.fit(w, h);
    this.render();
    return copy;
  }
}

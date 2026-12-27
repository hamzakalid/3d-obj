// Renderer, lights, floor and camera.
import * as THREE from 'three/webgpu';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {ContactShadow, studioEnvironment} from './studio.js';

const FOV = 26, FACE = [.5, .4], V = new THREE.Vector3(); // FACE: metres shown, height and width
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
    controls.addEventListener('start', () => { this.move = null; this.touched = true; });
    this.insets = {top: 0, right: 0, bottom: 0, left: 0};
    this.detail = 1; // share of the screen's own resolution
    this.strain = 0;
    this.frameName = 'body';
    this.subject = {height: 1.75, head: () => V.set(0, 1.6, .05)};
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
    this.renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1) * this.detail);
    this.renderer.setSize(w, h, false);
    this.fit(w, h);
  }

  /** Told how long each frame took; draws fewer pixels when a run of them is too slow. */
  pace(seconds) {
    this.strain = Math.max(0, this.strain + (seconds > .045 ? 1 : -2));
    if (this.strain < 12 || this.detail < .6) return;
    this.strain = 0;
    this.detail *= .75;
    this.resize();
  }

  /** Centres the camera on the part of the canvas that no panel covers. */
  fit(w, h) {
    const {top, right, bottom, left} = this.insets, {camera} = this;
    camera.aspect = w / Math.max(1, h);
    camera.setViewOffset(w, h, (right - left) / 2, (bottom - top) / 2, w, h);
  }

  /** Pixels covered by other things at each edge of the canvas. Takes effect at the next resize(). */
  setInsets(insets) { Object.assign(this.insets, insets); }

  /** Metres per pixel that show `high` by `wide` metres inside the free part of the canvas, and the height of that part. */
  room(high, wide) {
    const {clientWidth: w, clientHeight: h} = this.renderer.domElement, {top, right, bottom, left} = this.insets;
    const free = Math.max(80, h - top - bottom);
    return {perPixel: Math.max(high / free, wide / Math.max(80, w - left - right)), free, h};
  }

  distanceFor(high, wide) {
    const {perPixel, h} = this.room(high, wide);
    return perPixel * h / 2 / Math.tan(FOV * Math.PI / 360);
  }

  /** The middle of the head, or lower in a tall view: shoulders look better than air above the hair. */
  faceTarget() {
    const {perPixel, free} = this.room(...FACE), at = this.subject.head().clone();
    at.y -= (perPixel * free - FACE[0]) * .22;
    return at;
  }

  frameOf(name) {
    const {height} = this.subject;
    if (name === 'face') return {target: this.faceTarget(), distance: this.distanceFor(...FACE), polar: 1.5};
    return {target: new THREE.Vector3(0, height * .5, 0), distance: this.distanceFor(height * 1.16, 1.12), polar: 1.47};
  }

  /** Goes to a named view ('body' or 'face'). Keeps the side the person is seen from. */
  frame(name, {seconds = .7, azimuth} = {}) {
    this.frameName = name;
    this.touched = false; // until someone turns or zooms
    const from = new THREE.Spherical().setFromVector3(V.subVectors(this.camera.position, this.controls.target));
    const goal = this.frameOf(name);
    this.move = {t: 0, seconds, from, start: this.controls.target.clone(), goal, azimuth: azimuth ?? from.theta};
    if (!seconds) this.glide(0);
  }

  glide(dt) {
    const {move, camera, controls} = this;
    move.t = move.seconds ? Math.min(1, move.t + dt / move.seconds) : 1;
    const k = ease(move.t), {from, goal} = move, mix = (a, b) => a + (b - a) * k;
    controls.target.lerpVectors(move.start, goal.target, k);
    camera.position.setFromSphericalCoords(
      Math.exp(mix(Math.log(from.radius), Math.log(goal.distance))), mix(from.phi, goal.polar), mix(from.theta, move.azimuth))
      .add(controls.target);
    if (move.t === 1) this.move = null;
  }

  /** Turns (radians) and zooms (factor) from buttons and keys. */
  nudge({turn = 0, tilt = 0, zoom = 1}) {
    this.move = null;
    this.touched = true;
    const {camera, controls} = this, s = new THREE.Spherical().setFromVector3(V.subVectors(camera.position, controls.target));
    s.theta += turn;
    s.phi = Math.min(controls.maxPolarAngle, Math.max(.15, s.phi + tilt));
    s.radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, s.radius * zoom));
    camera.position.setFromSpherical(s).add(controls.target);
  }

  update(dt) {
    const {controls, camera} = this;
    if (this.move) this.glide(dt);
    else if (this.frameName === 'face') {
      // Drifts after the head, slowly enough that nods still read as nods.
      V.subVectors(this.faceTarget(), controls.target).multiplyScalar(1 - Math.exp(-dt * 2.4));
      controls.target.add(V);
      camera.position.add(V);
    }
  }

  render() {
    this.controls.update();
    this.contact.update(this.renderer, this.scene, [this.floor, this.contact.mesh, ...this.aloft]);
    this.renderer.render(this.scene, this.camera);
  }

  /** A picture as a 2D canvas: as high as the free part of the screen shows, whatever its shape. */
  snapshot({width, height, backdrop = null}) {
    const {renderer, camera} = this, ratio = renderer.getPixelRatio();
    const {width: w, height: h} = renderer.getSize(new THREE.Vector2()), {top, bottom} = this.insets;
    const zoom = camera.zoom;
    camera.clearViewOffset();
    camera.aspect = width / height;
    camera.zoom = h / Math.max(1, h - top - bottom);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    this.render();
    const copy = document.createElement('canvas'), context = copy.getContext('2d');
    Object.assign(copy, {width, height});
    backdrop?.(context, width, height);
    context.drawImage(renderer.domElement, 0, 0);
    camera.zoom = zoom;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    this.fit(w, h);
    this.render();
    return copy;
  }
}

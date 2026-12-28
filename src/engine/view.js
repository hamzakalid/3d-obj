// Where the camera stands. The person turns as if on a turntable; the camera goes up and down a
// little, and nearer to whatever somebody points at. Going back always ends with all of the person.
import * as THREE from 'three/webgpu';
import {fitPoints} from './framing.js';

export const FOV = 26, SLOPE = Math.tan(FOV * Math.PI / 360);
const POLAR = {body: 1.47, bust: 1.49, face: 1.5};
const TILT = [1.2, 1.56]; // how far one may look down and up
const NECK = .19, SIDE = .2, BRIM = .3; // metres that the view of the face shows below and beside the eyes, and of a hat at most
const CHEST = .4, SHOULDER = .26; // the same for head and shoulders
const NEAREST = .35, FURTHEST = 1.35; // metres; and how much further off than the whole person one may go
const ROOMY = 1.85; // metres; the paper is as large for smaller people, so that one sees how tall somebody is
const TURN = 2 * Math.PI, HASTE = 18, GLIDE = 3.6; // radians per height of the canvas; how fast wishes are followed and a push runs out
const V = new THREE.Vector3(), RIGHT = new THREE.Vector3(), UP = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
const ease = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

/** Target, distance and angles that show all of `subject`, or their face, in `room` ({wide, high}: tangents of half the angles). */
export function frameOf(name, subject, {azimuth, polar = POLAR[name], room, roomy = false}) {
  if (name !== 'body') {
    const eyes = subject.eyes().clone(), {x, y, z} = eyes, crown = subject.crown(), [side, low] = name === 'bust' ? [SHOULDER, CHEST] : [SIDE, NECK];
    const points = [x - side, y - low, z, x + side, y - low, z];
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
  const {y, distance} = fitPoints(roomy ? [...points, x, 0, z, x, ROOMY, z] : points, {azimuth, polar, ...room, x, z});
  return {target: new THREE.Vector3(x, y, z), distance, azimuth, polar};
}

export class View {
  constructor(camera, subject) {
    this.camera = camera;
    this.subject = subject;
    this.target = new THREE.Vector3(0, .92, 0);
    Object.assign(this, {theta: 0, phi: 1.5, distance: 4.6}); // as it is
    this.want = {target: this.target.clone(), theta: 0, phi: 1.5, distance: 4.6}; // where it is going
    this.box = {w: 1, h: 1}; // the canvas in pixels
    this.insets = {top: 0, right: 0, bottom: 0, left: 0};
    this.name = 'body';
    this.goal = null; // of the last frame()
    this.whole = null; // what shows all of the person
    this.move = null; // on the way to a goal
    this.own = false; // somebody chose a view of their own
    this.spin = 0; // radians per second after a push
    this.hold = false;
    this.roomy = false;
  }

  /** The free part of the canvas, less a margin, as tangents of the angles it covers from its middle. */
  room() {
    const {w, h} = this.box, {top, right, bottom, left} = this.insets, high = Math.max(80, h - top - bottom), wide = Math.max(80, w - left - right);
    const gap = side => Math.min(36, Math.max(8, side * .045)), scale = SLOPE / Math.max(1, h);
    return {wide: (wide - 2 * gap(wide)) * scale, high: (high - 2 * gap(high)) * scale};
  }

  /** The middle of the free part, in pixels. */
  get middle() {
    const {box: {w, h}, insets: {top, right, bottom, left}} = this;
    return {x: (w + left - right) / 2, y: (h + top - bottom) / 2};
  }

  frameOf(name, {azimuth, polar, room = this.room()}) { return frameOf(name, this.subject, {azimuth, polar, room, roomy: this.roomy}); }

  /** Goes to a named view. Keeps the side the person is seen from. */
  frame(name, {seconds = .7, azimuth = this.move?.goal.azimuth ?? this.want.theta, polar} = {}) {
    this.name = name;
    this.own = false;
    this.spin = 0;
    const goal = this.goal = this.frameOf(name, {azimuth, polar});
    this.whole = name === 'body' ? goal : this.frameOf('body', {azimuth});
    this.move = {t: 0, seconds, goal, from: {target: this.target.clone(), theta: this.theta, phi: this.phi, distance: this.distance}};
    this.want = {target: goal.target.clone(), theta: goal.azimuth, phi: goal.polar, distance: goal.distance};
    if (!seconds) this.glide(0);
  }

  /** After the person or the window changed: shows all of them again, unless somebody chose a view of their own. */
  refit(seconds = 0) {
    this.late = this.hold ? {seconds: Math.max(seconds, .3)} : null;
    if (this.hold) return;
    if (this.own) this.whole = this.frameOf('body', {azimuth: this.want.theta});
    else this.frame(this.name, {seconds, polar: this.move?.goal.polar ?? this.want.phi});
  }

  /** Keeps the camera where it is while on, whatever happens to the person. */
  keep(on) {
    this.hold = on;
    if (!on && this.late) this.refit(this.late.seconds);
  }

  glide(dt) {
    const {move} = this, {from, goal} = move;
    move.t = move.seconds ? Math.min(1, move.t + dt / move.seconds) : 1;
    const k = ease(move.t), mix = (a, b) => a + (b - a) * k;
    this.target.lerpVectors(from.target, goal.target, k);
    this.distance = Math.exp(mix(Math.log(from.distance), Math.log(goal.distance)));
    this.phi = mix(from.phi, goal.polar);
    this.theta = mix(from.theta, goal.azimuth);
    if (move.t === 1) this.move = null;
    this.apply();
  }

  /** The hand is on it: what turned by itself stops. */
  press() {
    this.spin = 0;
    this.pushed = 0;
  }

  /** The hand lets go: a push goes on for a moment. */
  drop() {
    this.spin = still?.matches || performance.now() - this.pushed > 60 ? 0 : this.push;
  }

  drag(dx, dy) {
    const {h} = this.box, now = performance.now(), turn = dx / h * TURN, dt = Math.max(.004, (now - this.pushed) / 1000);
    this.push = this.pushed ? this.push * .5 + clamp(turn / dt, -9, 9) * .5 : 0;
    this.pushed = now;
    this.turn(turn);
    // Close up, a finger moves the picture along the body; with all of it in view, it tilts.
    this.tilt(this.shift(0, dy) / h * 1.7);
  }

  /** The person turns to their left by so many radians. */
  turn(by) {
    this.settle();
    this.want.theta -= by;
    this.refresh();
  }

  tilt(by) {
    this.settle();
    this.want.phi = clamp(this.want.phi - by, ...TILT);
    this.refresh();
  }

  /** Something else is asked for during a glide: the rest of the way goes quickly. */
  settle() { this.move = null; }

  /** All of the person stays in view from every side. */
  refresh() {
    const {want} = this;
    if (!this.goal) return;
    this.whole = this.frameOf('body', {azimuth: want.theta, polar: want.phi});
    if (this.own || this.name !== 'body') return;
    want.target.copy(this.whole.target);
    want.distance = this.whole.distance;
  }

  /** How far the middle of the picture may be from that of the whole view, in metres: {side, up, deep}. */
  slack(distance) {
    const {wide, high} = this.room(), left = Math.max(0, this.whole.distance - distance);
    return {side: left * wide, up: left * high, deep: .4 * left / this.whole.distance};
  }

  /** Moves the picture with a finger, by pixels. Returns how many pixels up or down there was no room for. */
  shift(dx, dy) {
    if (!this.goal) return dy;
    this.settle();
    const {want, whole, box: {h}} = this, scale = 2 * SLOPE * want.distance / h, {side, up} = this.slack(want.distance);
    RIGHT.set(Math.cos(want.theta), 0, -Math.sin(want.theta));
    const u = V.subVectors(want.target, whole.target).dot(RIGHT), v = want.target.y - whole.target.y;
    const widen = (x, most) => Math.max(most, Math.abs(x)); // never pulls back what is already outside
    const u2 = clamp(u - dx * scale, -widen(u, side), widen(u, side)), v2 = clamp(v + dy * scale, -widen(v, up), widen(v, up));
    want.target.addScaledVector(RIGHT, u2 - u);
    want.target.y += v2 - v;
    if (Math.abs(u2 - u) + Math.abs(v2 - v) > 1e-5) this.own = true;
    return dy - (v2 - v) / scale;
  }

  /** Nearer (below 1) or further off, with the point of the picture at x, y staying where it is. */
  zoom(by, x = this.middle.x, y = this.middle.y) {
    if (!this.goal) return;
    this.settle();
    const {want, whole, middle, box: {h}} = this, was = want.distance, least = Math.min(NEAREST, whole.distance);
    want.distance = clamp(was * by, least, whole.distance * FURTHEST);
    const step = (was - want.distance) * 2 * SLOPE / h;
    RIGHT.set(Math.cos(want.theta), 0, -Math.sin(want.theta));
    UP.set(-Math.sin(want.theta) * Math.cos(want.phi), Math.sin(want.phi), -Math.cos(want.theta) * Math.cos(want.phi));
    want.target.addScaledVector(RIGHT, (x - middle.x) * step).addScaledVector(UP, (middle.y - y) * step);
    this.own = true;
    this.confine();
    if (by > 1 && was < whole.distance && Math.abs(want.distance / whole.distance - 1) < .015) Object.assign(this, {own: false, name: 'body'});
  }

  /** The further away, the nearer the middle of the picture comes to that of the whole view. */
  confine() {
    const {want, whole} = this, {side, up, deep} = this.slack(want.distance), back = V.set(Math.sin(want.theta), 0, Math.cos(want.theta));
    RIGHT.set(back.z, 0, -back.x);
    const from = UP.subVectors(want.target, whole.target), u = clamp(from.dot(RIGHT), -side, side), w = clamp(from.dot(back), -deep, deep), v = clamp(from.y, -up, up);
    want.target.copy(whole.target).addScaledVector(RIGHT, u).addScaledVector(back, w).addScaledVector(Y, v);
  }

  /** Moves on by dt seconds. True while something changes. */
  update(dt) {
    if (this.move) {
      this.glide(dt);
      return true;
    }
    const {want, target} = this;
    if (Math.abs(this.spin) > .02) {
      this.turn(this.spin * dt);
      this.spin *= Math.exp(-dt * GLIDE);
    }
    if (this.name === 'face' && !this.own) {
      // Drifts after the head, slowly enough that nods still read as nods.
      V.copy(this.subject.eyes());
      V.y += this.goal.lift;
      V.sub(want.target).multiplyScalar(1 - Math.exp(-dt * 2.4));
      want.target.add(V);
      target.add(V);
    }
    // Not below the floor, however near the shoes.
    const phi = Math.min(want.phi, Math.acos(clamp((.12 - want.target.y) / want.distance, -1, 1)));
    const k = 1 - Math.exp(-dt * HASTE), gap = V.subVectors(want.target, target), turn = want.theta - this.theta, tilt = phi - this.phi, near = Math.log(want.distance / this.distance);
    const moves = gap.lengthSq() > 1e-8 || Math.abs(turn) + Math.abs(tilt) + Math.abs(near) > 1e-4, by = moves ? k : 1;
    target.addScaledVector(gap, by);
    this.theta += turn * by;
    this.phi += tilt * by;
    this.distance *= Math.exp(near * by);
    this.apply();
    return moves;
  }

  apply() {
    this.camera.position.setFromSphericalCoords(this.distance, this.phi, this.theta).add(this.target);
  }

  /** Pixels from the top of the canvas to a height above the floor, `behind` metres behind where the person stands. */
  pixelAt(metres, behind = 0) {
    const {eye, sin, cos} = this.stand(), dy = metres - eye.y, dz = eye.z + behind;
    return this.middle.y - (dy * sin + dz * cos) / (dz * sin - dy * cos) * this.box.h / (2 * SLOPE);
  }

  metresAt(pixel, behind = 0) {
    const {eye, sin, cos} = this.stand(), t = (this.middle.y - pixel) * 2 * SLOPE / this.box.h;
    return eye.y + (eye.z + behind) * (t * sin - cos) / (sin + t * cos);
  }

  /** Pixels from the left of the canvas to `metres` right of the middle of the paper. */
  acrossAt(metres, height, behind = 0) {
    const {eye, sin, cos} = this.stand(), deep = (eye.z + behind) * sin - (height - eye.y) * cos;
    return this.middle.x + (metres - eye.x) / deep * this.box.h / (2 * SLOPE);
  }

  /** The camera seen from where the person stands, with z towards the front. */
  stand() {
    const {target, theta, phi, distance} = this, pivot = this.whole?.target ?? target, sin = Math.sin(phi), cos = Math.cos(phi);
    V.subVectors(target, pivot);
    const s = Math.sin(theta), c = Math.cos(theta);
    return {eye: {x: V.x * c - V.z * s, y: target.y + distance * cos, z: V.x * s + V.z * c + distance * sin}, sin, cos};
  }
}

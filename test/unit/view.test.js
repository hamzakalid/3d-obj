import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three/webgpu';
import {FOV, View} from '../../src/engine/view.js';

const W = 900, H = 700;

/** Somebody 1.8 m tall, and a camera that follows their view. */
function setUp(insets = {top: 60}) {
  const points = [];
  for (const x of [-.4, .4]) for (const y of [0, 1.8]) for (const z of [-.2, .3]) points.push(x, y, z);
  const camera = new THREE.PerspectiveCamera(FOV, W / H, .05, 40);
  const view = new View(camera, {points, eyes: () => new THREE.Vector3(0, 1.65, .1), crown: () => [0, 1.8, 0]});
  view.box = {w: W, h: H};
  Object.assign(view.insets, insets);
  const {top, right, bottom, left} = view.insets;
  camera.setViewOffset(W, H, (right - left) / 2, (bottom - top) / 2, W, H);
  view.frame('body', {seconds: 0, azimuth: .3});
  const settle = () => { for (let i = 0; i < 200; i++) view.update(1 / 60); };
  const pixel = (x, y, z) => {
    camera.lookAt(view.target);
    camera.updateMatrixWorld();
    const p = new THREE.Vector3(x, y, z).project(camera);
    return {x: (p.x + 1) * W / 2, y: (1 - p.y) * H / 2};
  };
  const seen = () => { for (let i = 0; i < points.length; i += 3) { const p = pixel(...points.slice(i, i + 3)); assert.ok(p.x > 0 && p.x < W && p.y > top && p.y < H, `${p.x} ${p.y}`); } };
  return {view, camera, settle, pixel, seen};
}

test('the whole person stays in view while they turn', () => {
  const {view, settle, seen} = setUp();
  seen();
  for (let i = 0; i < 7; i++) {
    view.turn(1);
    settle();
    seen();
  }
  view.tilt(-2);
  settle();
  seen();
});

test('turning to their left shows their right side', () => {
  const {view, settle, camera} = setUp({});
  view.frame('body', {seconds: 0, azimuth: 0});
  view.turn(.5);
  settle();
  assert.ok(camera.position.x < 0);
});

test('zooming keeps what is under the pointer', () => {
  const {view, settle, pixel} = setUp();
  const eyes = [0, 1.65, .1], before = pixel(...eyes);
  view.zoom(.4, before.x, before.y);
  settle();
  const after = pixel(...eyes);
  assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 25, `${after.x - before.x} ${after.y - before.y}`);
  assert.equal(view.own, true);
});

test('zooming out ends with the whole person again', () => {
  const {view, settle, seen} = setUp(), {distance} = view, target = view.target.clone();
  view.zoom(.3, 200, 150);
  settle();
  for (let i = 0; i < 30 && view.want.distance < distance * .999; i++) view.zoom(Math.min(1.2, distance / view.want.distance), 700, 600);
  settle();
  assert.ok(Math.abs(view.distance / distance - 1) < .01);
  assert.ok(view.target.distanceTo(target) < .01);
  seen();
});

test('close up, a drag moves along the body and ends at the feet', () => {
  const {view, settle} = setUp();
  view.zoom(.3);
  settle();
  const {y} = view.target;
  for (let i = 0; i < 40; i++) view.drag(0, -40);
  settle();
  assert.ok(view.target.y < y - .3);
  assert.ok(view.camera.position.y > .1);
});

test('pixels and metres fit what the camera sees', () => {
  const {view, settle, pixel} = setUp({top: 60, bottom: 90, left: 40});
  view.tilt(.1);
  settle();
  const pivot = view.whole.target;
  for (const metres of [0, 1, 1.8]) {
    assert.ok(Math.abs(view.pixelAt(metres) - pixel(pivot.x, metres, pivot.z).y) < .01);
    assert.ok(Math.abs(view.metresAt(view.pixelAt(metres)) - metres) < 1e-6);
  }
  const back = 1.2, behind = [pivot.x - Math.sin(view.theta) * back, 1, pivot.z - Math.cos(view.theta) * back];
  assert.ok(Math.abs(view.pixelAt(1, back) - pixel(...behind).y) < .01);
  assert.ok(Math.abs(view.acrossAt(0, 1, back) - pixel(...behind).x) < .01);
});

test('the camera stays put while it is held, and shows the person afterwards', () => {
  const {view, settle, seen} = setUp(), {distance} = view;
  view.keep(true);
  view.subject.points = view.subject.points.map((v, i) => i % 3 === 1 ? v * 1.2 : v);
  view.refit(.3);
  settle();
  assert.equal(view.distance, distance);
  view.keep(false);
  settle();
  assert.ok(view.distance > distance);
});

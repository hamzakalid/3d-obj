import assert from 'node:assert/strict';
import test from 'node:test';
import {Store} from '../../src/app/store.js';

function started() {
  const store = new Store(), set = (n, options) => store.edit(spec => { spec.n = n; }, options);
  store.state = {spec: {n: 0}};
  return {store, set, now: () => store.state.spec.n};
}

test('undo and redo walk through the edits', () => {
  const {store, set, now} = started();
  set(1); set(2); set(3);
  store.undo(); store.undo();
  assert.equal(now(), 1);
  store.redo();
  assert.equal(now(), 2);
  set(9);
  store.redo();
  assert.equal(now(), 9, 'a new edit ends the redo list');
  for (let i = 0; i < 5; i++) store.undo();
  assert.equal(now(), 0);
});

test('a drag is one step, also when undo or redo comes in the middle of it', () => {
  const {store, set, now} = started();
  set(1, {live: true}); set(2, {live: true}); store.commit(); store.commit();
  store.undo();
  assert.equal(now(), 0);
  store.redo();
  assert.equal(now(), 2);

  set(3, {live: true});
  store.undo();
  assert.equal(now(), 2);
  store.redo();
  assert.equal(now(), 3, 'the undone drag can be redone');

  store.undo();
  set(5, {live: true});
  store.redo();
  assert.equal(now(), 5, 'a drag ends the redo list');
});

test('only so many steps are kept', () => {
  const {store, set, now} = started();
  for (let i = 1; i <= 150; i++) set(i);
  for (let i = 0; i < 150; i++) store.undo();
  assert.equal(now(), 50);
});

test('edits leave earlier states alone', () => {
  const {store} = started(), before = store.state;
  store.edit(spec => { spec.n = 4; });
  assert.deepEqual(before, {spec: {n: 0}});
});

test('a patch changes the rest of the state, one key of the scene at a time', () => {
  const store = new Store();
  store.state = {text: 'a', spec: {n: 1}, scene: {paper: '#ffffff', light: 'soft'}};
  store.edit({scene: {light: 'party'}});
  assert.deepEqual(store.state, {text: 'a', spec: {n: 1}, scene: {paper: '#ffffff', light: 'party'}});
  store.undo();
  assert.equal(store.state.scene.light, 'soft');
});

test('what changes nothing is no step, and leaves the redo list alone', () => {
  const {store, set, now} = started();
  set(1); set(2);
  store.undo();
  set(1);
  set(5, {live: true}); set(1, {live: true}); store.commit();
  store.redo();
  assert.equal(now(), 2, 'nothing was done since the undo');
  store.undo(); store.undo();
  assert.equal(now(), 0);
});

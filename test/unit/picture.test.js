import assert from 'node:assert/strict';
import test from 'node:test';

// What a browser keeps for the page, as far as picture.js needs it.
const kept = new Map();
globalThis.localStorage = {getItem: key => kept.get(key) ?? null, setItem: (key, text) => { kept.set(key, String(text)); }};
const {Picture, chosenPicture} = await import('../../src/app/picture.js');

test('nothing chosen yet: the newer way where the browser has it, and the usual picture', () => {
  assert.deepEqual(chosenPicture(), {engine: 'auto', fine: false});
  const newer = new Picture('webgpu'), older = new Picture('webgl');
  assert.equal(newer.plain, false);
  assert.equal(newer.wanted, 'webgpu');
  assert.equal(older.plain, true);
  assert.equal(older.wanted, 'webgl');
  assert.equal(new Picture('webgpu', {held: true}).wanted, 'webgl', 'the address of the page can ask for WebGL');
});

test('what draws now is what the stage says, whatever was wished for', () => {
  const picture = new Picture('webgpu');
  assert.equal(picture.drawing, 'webgl', 'before there is a stage');
  picture.stage = {webgpu: true, refine() {}};
  assert.equal(picture.drawing, 'webgpu');
  picture.stage = {webgpu: false, refine() {}}; // the card refused after all
  assert.equal(picture.drawing, 'webgl');
  assert.equal(picture.wanted, 'webgpu');
});

test('a fine picture is drawn at once and kept for the next visit', () => {
  kept.clear();
  const asked = [], picture = new Picture('webgpu'), told = [];
  picture.stage = {webgpu: true, refine: fine => asked.push(fine)};
  picture.addEventListener('change', () => told.push(picture.fine));
  picture.refine(true);
  assert.deepEqual(asked, [true]);
  assert.deepEqual(told, [true]);
  assert.deepEqual(chosenPicture(), {engine: 'auto', fine: true});
  assert.equal(new Picture('webgl').fine, true);
  picture.refine(false);
  assert.deepEqual(asked, [true, false]);
  assert.equal(chosenPicture().fine, false);
});

test('WebGL can be asked for, and given up again; neither changes what draws before the page loads anew', () => {
  kept.clear();
  const picture = new Picture('webgpu');
  picture.stage = {webgpu: true, refine() {}};
  picture.draw('webgl');
  assert.equal(picture.wanted, 'webgl');
  assert.equal(picture.drawing, 'webgpu');
  assert.deepEqual(chosenPicture(), {engine: 'webgl', fine: false});
  assert.equal(new Picture('webgpu').plain, true, 'on the next visit');
  picture.draw('webgpu');
  assert.equal(picture.wanted, 'webgpu');
  assert.deepEqual(chosenPicture(), {engine: 'auto', fine: false});
  assert.equal(new Picture('webgl').wanted, 'webgl', 'a browser without it is not asked for it');
});

test('when the graphics card gives up on a fine picture, the next start has the usual one', () => {
  kept.clear();
  const picture = new Picture('webgpu');
  assert.equal(picture.spare(), false);
  assert.equal(kept.has('picture'), false, 'nothing to keep where nothing was chosen');
  picture.refine(true);
  assert.equal(picture.spare(), true);
  assert.deepEqual(chosenPicture(), {engine: 'auto', fine: false});
  assert.equal(picture.spare(), false);
});

test('whatever else is kept under that name counts as no choice', () => {
  for (const text of ['', 'null', '[1]', '{"engine":"metal","fine":"yes"}', '{broken']) {
    kept.set('picture', text);
    assert.deepEqual(chosenPicture(), {engine: 'auto', fine: false}, text);
  }
  kept.clear();
  const none = globalThis.localStorage;
  globalThis.localStorage = {getItem() { throw new Error('forbidden'); }, setItem() { throw new Error('forbidden'); }};
  try {
    const picture = new Picture('webgpu');
    picture.refine(true); // works for this visit
    assert.equal(picture.fine, true);
    assert.deepEqual(chosenPicture(), {engine: 'auto', fine: false});
  } finally {
    globalThis.localStorage = none;
  }
});

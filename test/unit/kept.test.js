import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {FEELINGS, put, putFeeling} from '../../src/app/faces.js';
import {Kept} from '../../src/app/kept.js';
import {movesFor, PersonReader, sixFrom} from '../../src/app/reader.js';

const code = n => `p-${String(n).padStart(48, 'a')}`, picture = 'data:image/webp;base64,AAAA';
/** A localStorage that holds `room` characters, or none at all. */
function storage(room = Infinity) {
  const all = {};
  return globalThis.localStorage = {
    getItem: key => all[key] ?? null,
    setItem(key, value) { if (value.length > room) throw new Error('QuotaExceededError'); all[key] = value; }
  };
}

test('kept people are there again on the next visit', () => {
  storage();
  const kept = new Kept();
  kept.add({code: code(1), name: 'Amara', wide: 90, picture});
  kept.add({code: code(2), name: 'جدي', wide: 100, picture: null});
  kept.change(code(1), {name: 'Amara, head chef'});
  assert.deepEqual(new Kept().list.map(p => [p.name, p.code, p.picture]), [['جدي', code(2), null], ['Amara, head chef', code(1), picture]]);
  assert.equal(new Kept().find(code(1)).name, 'Amara, head chef');
});

test('somebody taken down can be hung up again in the same place', () => {
  storage();
  const kept = new Kept();
  for (const n of [1, 2, 3]) kept.add({code: code(n), name: `${n}`, wide: 100, picture: null});
  const back = kept.remove(code(2));
  assert.deepEqual(kept.list.map(p => p.name), ['3', '1']);
  back();
  assert.deepEqual(new Kept().list.map(p => p.name), ['3', '2', '1']);
});

test('somebody already taken down in another tab takes nobody along', () => {
  storage();
  const kept = new Kept();
  for (const n of [1, 2]) kept.add({code: code(n), name: `${n}`, wide: 100, picture: null});
  const back = kept.remove(code(3));
  assert.deepEqual(kept.list.map(p => p.name), ['2', '1']);
  back();
  assert.deepEqual(kept.list.map(p => p.name), ['2', '1']);
});

test('people outlast their pictures when the browser is full, and the page works without any storage', () => {
  storage(400);
  const kept = new Kept();
  kept.add({code: code(1), name: 'Amara', wide: 90, picture: `data:image/webp;base64,${'A'.repeat(500)}`});
  assert.equal(kept.lasting, true);
  assert.equal(kept.list[0].picture.length > 500, true, 'this visit still has the picture');
  assert.deepEqual(new Kept().list.map(p => [p.name, p.picture]), [['Amara', null]]);
  kept.add({code: code(2), name: 'Omar', wide: 100, picture});
  assert.deepEqual(new Kept().list.map(p => [p.name, p.picture]), [['Omar', picture], ['Amara', null]], 'the oldest pictures go first');
  storage(0);
  const brief = new Kept();
  brief.add({code: code(1), name: 'Amara', wide: 90, picture});
  assert.equal(brief.lasting, false);
  assert.equal(brief.list.length, 1);
});

test('what was stored by something else does no harm', () => {
  const store = storage();
  store.setItem('people', '{');
  assert.equal(new Kept().lasting, true, 'the browser does keep things, whatever this was');
  for (const wild of ['{', '{}', '7', '[null, 1, {"name": 5}, {"name": "x", "code": "javascript:1"}]']) {
    store.setItem('people', wild);
    assert.deepEqual(new Kept().list, []);
  }
  store.setItem('people', JSON.stringify([{code: code(1), more: 1, name: 'x', wide: 'y', picture: 'https://example.com/a.png'}]));
  assert.deepEqual(new Kept().list, [{code: code(1), name: 'x', wide: 100, picture: null}]);
});

test('the six people for the same words are six, and the same ones each time', () => {
  for (const seed of [0, 1, 7, 2 ** 31 - 1]) {
    const six = sixFrom(seed);
    assert.equal(new Set(six.map(p => p.seed)).size, 6);
    assert.equal(six[0].seed, seed);
    assert.ok(six.every(p => Number.isInteger(p.seed) && p.seed >= 0 && p.seed < 2 ** 32));
    assert.deepEqual(sixFrom(seed), six);
  }
});

test('movements that were recorded twice are listed once, as the one that fits', () => {
  const anim = [{id: 'walk-female', name: 'Walking', gender: 'female'}, {id: 'walk-male', name: 'Walking', gender: 'male'}, {id: 'dance', name: 'Dancing'}];
  const ids = spec => movesFor(anim, spec).map(i => i.id);
  assert.deepEqual(ids({gender: 0, animation: 'dance'}), ['walk-female', 'dance']);
  assert.deepEqual(ids({gender: 1, animation: 'dance'}), ['walk-male', 'dance']);
  assert.deepEqual(ids({gender: 0, animation: 'walk-male'}), ['walk-male', 'dance'], 'the one on the stage is always there');
});

test('whoever was kept is known again after a reload, in whatever order their face was changed', async () => {
  const catalogues = Object.fromEntries(['wear', 'hair', 'anim'].map(kind => [kind, JSON.parse(readFileSync(new URL(`../../public/data/${kind}/index.json`, import.meta.url)))]));
  const reader = new PersonReader(catalogues, ['soft']), sets = [
    s => put(s, 'google', 'head_000', 1.2000000000000002), s => put(s, 'sculpt', 'nose_long', .4), s => put(s, 'look', 'head_turn', .3), s => put(s, 'muscles', 'jaw_drop', .25),
    s => putFeeling(s, FEELINGS[0]), s => { s.skin.redness = .2; }, s => { s.skin.freckles = .5; }, s => { s.eyes.white = .5; }, s => { s.props = false; }, s => { s.heightCm = 181; }
  ];
  for (const order of [sets, sets.toReversed(), sets.slice(3)]) {
    const state = reader.fresh('nurse', 7, null);
    for (const set of order) set(state.spec);
    const code = await reader.pack(state);
    assert.equal(await reader.pack(await reader.unpack(code)), code);
  }
});

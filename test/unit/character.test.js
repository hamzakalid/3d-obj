import assert from 'node:assert/strict';
import test from 'node:test';
import {carryOver, checkSpec, isAmendment, packLink, unpackLink} from '../../src/app/character.js';

const hair = [{id: 'bob', kind: 'hair'}, {id: 'afro', kind: 'hair'}, {id: 'brows', kind: 'brows'}];
const known = {
  wear: [{id: 'shirt'}, {id: 'jeans'}], hair, anim: [{id: 'idle'}, {id: 'wave'}], expressions: ['happy', 'angry'],
  strandStyles: [{id: 'locs', lengths: {short: .1, medium: .2}}]
};
const spec = {
  seed: 7, gender: .2, age: 40, heightCm: 170, weight: .5, muscle: .1, ancestry: {asian: 1}, features: 1, uneven: .3, skin: {color: '#d8a582'},
  eyes: {color: 'brown'}, hair: [{id: 'bob', color: '#111111'}, {id: 'brows', color: '#111111'}], strands: null,
  wear: [{id: 'shirt', colors: {body: '#ffffff'}}, {id: 'jeans'}], expression: {happy: .5}, animation: 'idle'
};

test('a link brings back the same character', async () => {
  const state = {text: 'Asia, black, ugly ’é漢', seed: 123456789, choices: {'black:1': 2}, spec};
  const packed = await packLink(state);
  assert.match(packed, /^[\w-]+$/);
  assert.ok(packed.length < 600, `${packed.length} characters`);
  const back = await unpackLink(packed);
  assert.deepEqual(back, state);
  assert.deepEqual(checkSpec(back.spec, known), spec);
});

test('a damaged link is refused', async () => {
  await assert.rejects(unpackLink('bm90IGEgbGluaw'));
  await assert.rejects(unpackLink('%%%'));
});

test('unknown and wild values do not get through', () => {
  const out = checkSpec({
    seed: 1, gender: 9, age: 4, weight: 'x', heightCm: 1e9, ancestry: {asian: 4, martian: 1}, skin: {color: 'url(x)', freckles: 7, stubble: {amount: .4, color: '#112233'}},
    hair: [{id: '../../x'}, {id: 'bob', color: 'red;'}], wear: [{id: 'shirt', colors: {body: 'javascript:1'}}, null], strands: {style: 'locs', length: 'huge'},
    expression: {happy: 50, evil: 1}, animation: 'nope'
  }, known);
  assert.equal(out.gender, 1);
  assert.equal(out.age, 18);
  assert.equal(out.heightCm, 210);
  assert.equal(out.weight, undefined);
  assert.deepEqual(out.ancestry, {asian: 1});
  assert.deepEqual(out.skin, {freckles: 1.5, stubble: {amount: .4, color: '#112233'}});
  assert.deepEqual(out.hair, [{id: 'bob'}]);
  assert.deepEqual(out.wear, [{id: 'shirt'}]);
  assert.deepEqual(out.strands, {style: 'locs', length: 'short'});
  assert.deepEqual(out.expression, {happy: 1.2});
  assert.equal(out.animation, 'idle');
  assert.throws(() => checkSpec(null, known));
});

test('changed words keep what was set by hand', () => {
  const before = spec, after = {...spec, age: 70, hair: [{id: 'afro', color: '#111111'}, {id: 'brows', color: '#111111'}], skin: {color: '#473221'}};
  const byHand = {...structuredClone(spec), weight: 2, wear: [{id: 'jeans'}], hair: [{id: 'bob', color: '#111111'}, {id: 'brows', color: '#aa0000'}], skin: {color: '#d8a582', freckles: .6}};
  const out = carryOver(before, after, byHand, hair);
  assert.equal(out.age, 70);
  assert.equal(out.weight, 2);
  assert.deepEqual(out.wear, [{id: 'jeans'}]);
  assert.deepEqual(out.hair, [{id: 'afro', color: '#111111'}, {id: 'brows', color: '#aa0000'}]);
  assert.deepEqual(out.skin, {color: '#473221', freckles: .6});
});

test('more words for the same person, or somebody new', () => {
  assert.ok(isAmendment('old man', 'old man, red hat'));
  assert.ok(!isAmendment('old man', 'young woman'));
  assert.ok(!isAmendment('', 'young woman'));
});

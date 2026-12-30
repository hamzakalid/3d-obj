import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {STRAND_STYLES} from '../../src/engine/strand-styles.js';
import {parsePak} from '../../src/lib/pak.js';
import {understand} from '../../src/parse/index.js';
import {SCENE, carryOver, checkScene, checkSpec, findCode, isAmendment, packLink, unpackLink} from '../../src/app/character.js';

const hair = [{id: 'bob', kind: 'hair'}, {id: 'afro', kind: 'hair'}, {id: 'brows', kind: 'brows'}];
const known = {
  wear: [{id: 'shirt', regions: [{name: 'body'}, {name: 'trim'}]}, {id: 'jeans', regions: []}], hair, anim: [{id: 'idle'}, {id: 'wave'}], expressions: ['happy', 'angry'],
  strandStyles: [{id: 'locs', lengths: {short: .1, medium: .2}}]
};
const spec = {
  seed: 7, gender: .2, age: 40, heightCm: 170, weight: .5, muscle: .1, ancestry: {asian: 1}, features: 1, uneven: .3, skin: {color: '#d8a582'},
  eyes: {color: 'brown'}, hair: [{id: 'bob', color: '#111111'}, {id: 'brows', color: '#111111'}], strands: null, beard: null,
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

test('the paper and the light travel along, and links from before them still open', async () => {
  const state = {text: 'chef', seed: 5, choices: {}, spec, scene: {paper: '#e8a93a', light: 'sunset'}}, lights = ['soft', 'sunset'];
  assert.deepEqual(await unpackLink(await packLink(state)), state);
  assert.deepEqual(checkScene(state.scene, lights), state.scene);
  const {scene, ...old} = state;
  assert.equal((await unpackLink(await packLink(old))).scene, undefined);
  for (const wild of [undefined, null, 'x', [], {paper: 'red; }', light: 'laser'}, {paper: 7, light: {}}]) assert.deepEqual(checkScene(wild, lights), SCENE);
  assert.deepEqual(checkScene({paper: '#E8A93A', light: 'soft', more: 1}, lights), {paper: '#e8a93a', light: 'soft'});
});

test('a code is made of letters, digits and hyphens, and is found in what people paste', async () => {
  for (let seed = 1; seed < 40; seed++) {
    const state = {text: 'رجل / + é', seed, choices: {}, spec: {...spec, seed}}, packed = await packLink(state);
    assert.match(packed, /^[A-Za-z0-9-]+$/);
    assert.equal((await unpackLink(packed)).seed, seed);
    for (const pasted of [`p-${packed}`, `#p-${packed}`, ` p-${packed.slice(0, 60)}\n${packed.slice(60)} `, `https://example.org/anybody/?a=1#p-${packed}`]) assert.equal(findCode(pasted), packed);
  }
  const packed = await packLink({text: 'chef', seed: 5, choices: {}, spec});
  for (const pasted of [`(https://example.org/#p-${packed})`, `Look: https://example.org/#p-${packed}.`]) assert.equal(findCode(pasted), packed, 'with what a chat puts around it');
  const first = Buffer.from(packed.replaceAll('-0', '+').replaceAll('-1', '/'), 'base64').toString('base64url');
  assert.equal(findCode(`https://example.org/#p=${first}`), packed, 'the very first kind of link');
  for (const other of ['', 'tall old man', '#', '#p-short', 'pirate p-', 'a woman with a very long description that goes on and on p-and has more words']) assert.equal(findCode(other), null, other);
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

test('a link cannot smuggle in wrong types, foreign keys or floods', async () => {
  const hostile = JSON.parse(`{"gender": null, "age": "40", "ancestry": ["asian"], "expression": {"__proto__": 1, "constructor": 1, "happy": "x"},
    "skin": {"__proto__": {"color": "#ffffff"}, "color": 1, "lips": 0.5, "shadow": "red", "wrinkles": "a", "freckles": "b", "blush": true,
      "stubble": {"amount": "x", "color": "zz"}, "scalp": true, "note": "word"},
    "eyes": {"color": true, "url": "x"}, "props": {"id": "chair"}, "hair": {"id": "bob"}, "strands": {"style": "locs", "length": ["medium"], "color": 3}, "animation": ["idle"],
    "wear": [{"id": "shirt", "colors": {"__proto__": "#ffffff", "sleeve": "#ffffff", "trim": "#123456"}}, {"id": "jeans", "colors": {"body": "#ffffff"}}]}`);
  const out = checkSpec(hostile, known);
  assert.deepEqual(out, {
    seed: 1, gender: 0, ancestry: {}, expression: {}, skin: {}, eyes: {}, hair: [], animation: 'idle', beard: null,
    strands: {style: 'locs', length: 'short'}, wear: [{id: 'shirt', colors: {trim: '#123456'}}, {id: 'jeans'}]
  });
  assert.equal(Object.getPrototypeOf(out.skin), Object.prototype);
  assert.equal(checkSpec({props: false}, known).props, false);

  const twice = checkSpec({wear: Array(40).fill({id: 'shirt'}), hair: [{id: 'bob'}, {id: 'afro'}, {id: 'brows'}, {id: 'bob'}]}, known);
  assert.deepEqual(twice.wear, [{id: 'shirt'}]);
  assert.deepEqual(twice.hair, [{id: 'bob'}, {id: 'brows'}], 'one head of hair');

  const odd = await unpackLink(await packLink({text: null, seed: 'x', choices: {'black:1': 'off', 'red:1': 2, 'a:1': -1, 'b:1': 'constructor', 'c:1': {}}, spec: {n: 5}}));
  assert.deepEqual(odd, {text: '', seed: 0, choices: {'black:1': 'off', 'red:1': 2}, spec: {n: 5}});
  for (const nobody of [5, null, [], 'x']) await assert.rejects(unpackLink(await packLink({text: 'a', seed: 1, choices: {}, spec: nobody})), /Not a character/);

  const bomb = await packLink({text: '', seed: 1, choices: {}, spec: {wear: Array(2e6).fill(0)}});
  assert.ok(bomb.length < 10000);
  await assert.rejects(unpackLink(bomb), /too long/);
});

test('everything the reader of descriptions says gets through', async () => {
  const [wear, hair, anim] = ['wear', 'hair', 'anim'].map(f => JSON.parse(readFileSync(new URL(`../../public/data/${f}/index.json`, import.meta.url))));
  const {expressions} = (await parsePak(new Uint8Array(readFileSync(new URL('../../public/data/body.pak', import.meta.url))).buffer)).meta;
  const said = `woman with red lipstick, blue eye shadow, freckles and blush | old bald man with stubble and wrinkles | goth with long black locs, crying |
    very fat man, 2 m tall, ripped jeans, yellow raincoat, laughing | thin Korean dancer with a green bob and bushy brows | happy pirate with a red beard | #ff8800 hoodie, grey eyes, winking |
    mixed Brazilian swimmer, tattoos, cornrows | angry king in a purple robe | nun | astronaut sleeping | ugly evil boss, smooth dark skin, amber eyes, pink afro`;
  for (const text of said.split('|')) for (let seed = 1; seed < 9; seed++) {
    const {spec} = understand(text, {wear, hair, anim}, {seed}), out = checkSpec(spec, {wear, hair, anim, expressions, strandStyles: STRAND_STYLES});
    for (const w of spec.wear) if (!Object.keys(w.colors ?? {}).length) delete w.colors;
    for (const key of Object.keys(spec)) assert.deepEqual(out[key], spec[key], `${key} of “${text.trim()}”: does checkSpec know this field?`);
  }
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

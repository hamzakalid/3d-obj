import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import test from 'node:test';
import {checkSpec, findCode, unpackLink} from '../../src/app/character.js';
import {LINEUP} from '../../src/app/lineup.js';

const file = path => new URL(`../../public/${path}`, import.meta.url), catalogue = name => JSON.parse(readFileSync(file(`data/${name}/index.json`)));

test('everybody in the line-up has two pictures and stands inside them', () => {
  assert.equal(LINEUP.length, 8);
  for (const {file: large, small, width, height, foot: [x, y]} of LINEUP) {
    assert.ok(existsSync(file(large)) && existsSync(file(small)));
    assert.ok(x > 0 && x < width && y > height * .8 && y <= height);
  }
});

test('a code from the line-up opens the person in the picture', async () => {
  const catalogues = {wear: catalogue('wear'), hair: catalogue('hair'), anim: catalogue('anim')};
  for (const {id, text, seed, code} of LINEUP) {
    const person = await unpackLink(findCode(code)), {spec} = person;
    assert.deepEqual([person.text, person.seed], [text, seed]);
    const known = checkSpec(spec, {...catalogues, expressions: Object.keys(spec.expression)});
    const wear = list => list.map(i => ({...i, colors: i.colors ?? {}}));
    assert.deepEqual(wear(known.wear), wear(spec.wear), id);
    for (const key of ['hair', 'animation', 'gender', 'age', 'heightCm']) assert.deepEqual(known[key], spec[key], `${id}: ${key}`);
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {Library} from '../../src/engine/library.js';

const pack = bytes => async () => ({meta: {}, arrays: {a: new Uint8Array(bytes)}});
const settled = () => new Promise(next => setTimeout(next));

test('a thing is loaded once, and again after a failure', async () => {
  const library = new Library('/');
  let loads = 0;
  const make = async () => { if (++loads === 1) throw new Error('offline'); return 7; };
  await assert.rejects(library.once('wear/a.pak', make), /offline/);
  assert.equal(await library.once('wear/a.pak', make), 7);
  assert.equal(await library.once('wear/a.pak', make), 7);
  assert.equal(loads, 2);
});

test('clothes that were not worn for long make room for others', async () => {
  const library = new Library('/', 1000), has = name => library.cache.has(name);
  await library.once('body model', pack(5000));
  await library.once('wear/index.json', async () => [{id: 'a'}]);
  for (const name of ['a', 'b', 'c']) await library.once(`wear/${name}.pak`, pack(300));
  await library.once('wear/a.pak', pack(300));
  await library.once('wear/d.pak', pack(300));
  await settled();
  assert.ok(!has('wear/b.pak'), 'the longest unused goes');
  assert.ok(has('wear/a.pak') && has('wear/c.pak') && has('wear/d.pak'));
  await library.once('hair/huge.pak', pack(9000));
  await settled();
  assert.ok(has('hair/huge.pak') && !has('wear/a.pak'), 'what was just loaded stays, however big');
  assert.ok(has('body model') && has('wear/index.json'), 'what everybody needs stays');
  await library.once('wear/a.pak', pack(300));
  await settled();
  assert.equal(library.weight, 300);
});

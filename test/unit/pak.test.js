import assert from 'node:assert/strict';
import test from 'node:test';
import {gzipSync} from 'node:zlib';
import {load, openBundle, parsePak} from '../../src/lib/pak.js';

/** The same as differences() in pipeline/pak.py. */
function differences(array, step) {
  const size = array.BYTES_PER_ELEMENT, own = new {1: Uint8Array, 2: Uint16Array, 4: Uint32Array}[size](array.slice().buffer), n = own.length;
  const less = own.map((v, i) => v - (i < step ? 0 : own[i - step])), bytes = new Uint8Array(less.buffer), out = new Uint8Array(bytes.length);
  bytes.forEach((v, i) => { out[i % size * n + Math.floor(i / size)] = v; });
  return out;
}

function pack(list) {
  const arrays = {}, blobs = [];
  let at = 0;
  for (const [name, dtype, array, shape, step] of list) {
    const raw = step ? differences(array, step) : new Uint8Array(array.buffer), size = Math.ceil(raw.length / 4) * 4;
    arrays[name] = {dtype, shape, offset: at, ...(step && {step})};
    blobs.push(Buffer.concat([raw, Buffer.alloc(size - raw.length)]));
    at += size;
  }
  const head = Buffer.from(JSON.stringify({meta: {id: 'x'}, arrays})), pad = Buffer.alloc(-head.length & 3, ' '), size = Buffer.alloc(4);
  size.writeUInt32LE(head.length + pad.length);
  const {buffer, byteOffset, byteLength} = gzipSync(Buffer.concat([Buffer.from('CHR1'), size, head, pad, ...blobs]));
  return buffer.slice(byteOffset, byteOffset + byteLength);
}

test('a pack gives back every number, stored as it is or as differences', async () => {
  const some = [
    ['plain', 'int16', Int16Array.from([1, -2, 300]), [3]],
    ['small', 'int8', Int8Array.from([-128, 127, 5, 0, -1, 90, 7]), [7], 1],
    ['places', 'int16', Int16Array.from([-32767, 32767, 4, 32767, -32767, 5]), [2, 3], 3],
    ['index', 'uint32', Uint32Array.from([4e9, 1, 2, 3, 70000, 1]), [2, 3], 3],
    ['metres', 'float32', Float32Array.from([.1, -2.5, 1e-9, 7]), [4], 1]
  ];
  const {meta, arrays} = await parsePak(pack(some));
  assert.deepEqual(meta, {id: 'x'});
  for (const [name, , values, shape] of some) {
    assert.deepEqual([...arrays[name]], [...values], name);
    assert.equal(arrays[name].constructor, values.constructor);
    assert.deepEqual(arrays[name].shape, shape);
  }
});

test('a bundle gives back each file in it', async () => {
  const files = {a: pack([['v', 'uint8', new Uint8Array([1, 2, 3]), [3]]]), b: pack([['v', 'float32', new Float32Array([4.5, 6]), [2]]])}, table = {};
  let at = 0;
  for (const [name, file] of Object.entries(files)) { table[name] = [at, file.byteLength]; at += file.byteLength; }
  const head = Buffer.from(JSON.stringify(table)), size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  const all = openBundle(new Uint8Array(Buffer.concat([size, head, ...Object.values(files).map(f => Buffer.from(f))])).buffer);
  assert.deepEqual(Object.keys(all), ['a', 'b']);
  assert.deepEqual([...(await parsePak(all.a.slice().buffer)).arrays.v], [1, 2, 3]);
  assert.deepEqual([...(await parsePak(all.b.slice().buffer)).arrays.v], [4.5, 6]);
});

test('a request that fails in passing is made again, one that is refused is not', async t => {
  const answers = [], asked = t.mock.method(globalThis, 'fetch', async () => { const next = answers.shift(); if (next instanceof Error) throw next; return next; });
  const text = response => response.text(), quick = {pause: 1};
  answers.push(new TypeError('Failed to fetch'), new Response('', {status: 503}), new Response('here'));
  assert.equal(await load('x', text, quick), 'here');
  assert.equal(asked.mock.callCount(), 3);
  answers.push(new Response('', {status: 404}));
  await assert.rejects(load('x', text, quick), /404/);
  assert.equal(asked.mock.callCount(), 4);
  answers.push(...Array.from({length: 3}, () => new TypeError('Failed to fetch')));
  await assert.rejects(load('x', text, quick), /Failed to fetch/);
  assert.equal(asked.mock.callCount(), 7);
});

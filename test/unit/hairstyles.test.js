import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parsePak} from '../../src/lib/pak.js';

const read = file => readFileSync(new URL(`../../public/data/hair/${file}`, import.meta.url));
const items = JSON.parse(read('index.json')), hair = items.filter(i => i.kind === 'hair' && i.length !== 'bald');
const pak = async id => { const file = read(`${id}.pak`); return parsePak(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)); };

/** Whether any triangle lies in front of a point of the face, seen straight from the front. */
function covers({position: p, index}, x, y, z) {
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
    if (Math.max(p[a + 2], p[b + 2], p[c + 2]) < z) continue;
    const side = (m, n) => (p[n] - p[m]) * (y - p[m + 1]) - (p[n + 1] - p[m + 1]) * (x - p[m]);
    const s = side(a, b), t = side(b, c), u = side(c, a);
    if ((s > 0 && t > 0 && u > 0) || (s < 0 && t < 0 && u < 0)) return true;
  }
  return false;
}

test('no hairstyle hides an eye', async () => {
  for (const {id} of hair) {
    const {arrays} = await pak(id);
    for (const x of [-.0315, .0315]) assert.ok(!covers(arrays, x, 1.605, .07), `${id} lies over an eye`);
  }
});

test('braids, locs, twists and curls have bumps, swing, and stay light', async () => {
  const ropes = hair.filter(({id}) => /braids|locs|twists|cornrows|curls/.test(id));
  assert.ok(ropes.length >= 15);
  for (const {id, length} of ropes) {
    const {meta, arrays} = await pak(id);
    assert.ok(meta.groups[0].normal < meta.images.length, `${id} has no normal map`);
    assert.ok(arrays.index.length / 3 < 33000, `${id} has ${arrays.index.length / 3} triangles`);
    if (length !== 'short') assert.ok(meta.chains?.length > 3, `${id} does not swing`);
  }
});

test('hair files stay small', () => {
  const size = items.reduce((sum, {id}) => sum + read(`${id}.pak`).length, 0);
  assert.ok(size < 22.5e6, `${(size / 1e6).toFixed(1)} MB`);
});

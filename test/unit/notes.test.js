import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {noteInArabic} from '../../src/app/arabic.js';
import {packLink} from '../../src/app/character.js';
import {PersonReader} from '../../src/app/reader.js';
import {understand} from '../../src/parse/index.js';
import {LONGEST} from '../../src/parse/reader.js';

const root = new URL('../../', import.meta.url);
const catalogues = Object.fromEntries(['wear', 'hair', 'anim'].map(kind => [kind, JSON.parse(readFileSync(new URL(`public/data/${kind}/index.json`, root)))]));
const notesFor = text => understand(text, catalogues, {seed: 3}).notes.map(n => n.text);

test('every remark about the words can be read in Arabic too', () => {
  const prompts = readFileSync(new URL('test/fixtures/prompts.txt', root), 'utf8').split('\n').filter(line => line.trim() && !line.startsWith('#')).map(line => line.split('\t')[0]);
  const all = new Set([...prompts, '...', 'tall '.repeat(LONGEST)].flatMap(notesFor));
  assert.ok(all.size > 60, `${all.size} remarks`);
  assert.deepEqual([...all].filter(text => !/[\u0621-\u064a]{2}/.test(noteInArabic(text) ?? '')), []);
});

test('a remark in Arabic keeps the words it is about', () => {
  assert.equal(noteInArabic('“cape” is not in the wardrobe yet, so this is the nearest: Bisht.'), 'لا يوجد «cape» في الخزانة بعد، وهذا أقرب شيء: Bisht.');
  assert.equal(noteInArabic('Not understood: “a”, “b” and 3 more.'), 'لم نفهم: «a»، «b» و3 غيرها.');
  assert.equal(noteInArabic('One person at a time: “tall” and “short” disagree, so “short” was used.'), 'شخص واحد في كل مرة: «tall» و«short» لا تجتمع، فأخذنا «short».');
  assert.equal(noteInArabic('Something new.'), null);
});

test('somebody saved long ago, whose clothes are gone, still comes dressed and with a remark', async () => {
  const reader = new PersonReader(catalogues, ['soft']), {spec} = reader.read('woman', 3, {}), gone = /not in the wardrobe any more/;
  const come = async spec => reader.unpack(await packLink({text: 'woman', seed: 3, choices: {}, spec}));
  const old = await come({...spec, wear: [{id: 'sold-out'}], hair: [{id: 'grown-out'}], animation: 'forgotten'});
  assert.ok(old.spec.wear.length > 0 && old.spec.animation);
  assert.match(old.notes[0].text, gone);
  assert.ok(noteInArabic(old.notes[0].text));
  const same = await come(spec);
  assert.deepEqual(same.spec, spec);
  assert.ok(!same.notes.some(n => gone.test(n.text)));
  for (const wild of [null, 'x', [null], {length: 1}]) assert.ok((await come({...spec, wear: wild})).spec.wear.length > 0);
});

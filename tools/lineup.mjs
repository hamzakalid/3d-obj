// The line-up of the first visit: eight people the app itself makes from these words and seeds. Draws
// public/lineup/<id>.webp and <id>-small.webp (phones) and writes src/app/lineup.js; tools/thumbs.mjs runs it.
import {existsSync, mkdirSync, readdirSync, rmSync} from 'node:fs';
import {findCode, packLink, unpackLink} from '../src/app/character.js';
import {dressed} from '../src/app/wardrobe.js';
import {understand} from '../src/parse/index.js';
import {data, markOf, read, root, write} from './pictures.mjs';

const PEOPLE = [ // from left to right. at: the moment of their movement, as a share of it; yaw: where the camera stands, in degrees
  {id: 'chef', text: 'young chef, arms crossed, happy', seed: 29, at: .6, yaw: 8},
  {id: 'reader', text: 'tall old man, white beard, tweed jacket, reading a book, smiling', seed: 37, at: .05, yaw: -28},
  {id: 'talking', text: 'امرأة بحجاب أخضر وفستان طويل، تتحدث، سعيدة', seed: 6, at: .3, yaw: -8},
  {id: 'clapping', text: 'heavy man in a suit, clapping, happy', seed: 29, at: .2, yaw: -25},
  {id: 'grandma', text: 'short grandma, red coat, trousers, glasses, thumbs up, happy', seed: 6, at: .4, yaw: 0},
  {id: 'dancer', text: 'Black woman, long braids, yellow t-shirt, jeans, dancing, happy', seed: 7, at: .3, yaw: 0},
  {id: 'drinking', text: 'شاب بلحية، سترة جلدية، يشرب، سعيد', seed: 14, at: .8, yaw: -12},
  {id: 'guitar', text: 'guitar player, red hair, checked shirt, happy', seed: 6, at: .3, yaw: 14}
];
const SIZES = [600, 340], QUALITY = .88; // pixels per metre
const pictures = `${root}public/lineup`, script = `${root}src/app/lineup.js`;

const load = async () => existsSync(script) ? (await import(`${script}?${Date.now()}`)).LINEUP : [];
const has = (spec, {wear, hair, anim}) => [[spec.wear, wear], [spec.hair, hair], [[{id: spec.animation}], anim]].every(([own, all]) => own.every(({id}) => all.some(i => i.id === id)));

/** Who the words give. Somebody drawn before stays the same person as long as their clothes and hair exist. */
async function personOf({text, seed}, before, catalogue) {
  if (before?.text === text && before.seed === seed) {
    const {spec} = await unpackLink(findCode(before.code));
    if (has(spec, catalogue)) return spec;
  }
  const {spec} = understand(text, catalogue, {seed, choices: {}});
  return {...spec, wear: dressed(spec.wear, catalogue.wear, spec.gender)};
}

/** open: () => the page of tools/pictures.mjs; all: also what has not changed; only: ids. */
export async function drawLineup({open, all, only}) {
  const catalogue = Object.fromEntries(['wear', 'hair', 'anim'].map(f => [f, read(`${data}/${f}/index.json`)]));
  const old = new Map((await load()).map(i => [i.id, i])), line = [];
  let drawn = 0;
  mkdirSync(pictures, {recursive: true});
  for (const {id, at, yaw, ...words} of PEOPLE) {
    const before = old.get(id), spec = await personOf(words, all ? null : before, catalogue);
    const shot = {spec, clip: spec.animation, at, yaw, sizes: SIZES, quality: QUALITY, props: catalogue.anim.find(i => i.id === spec.animation).props}, mark = markOf(shot);
    if (before?.mark === mark && !all || only && !only.includes(id)) {
      if (before) line.push(before);
      continue;
    }
    const [large, small] = await (await open()).call('cutout', shot);
    write(`${pictures}/${id}.webp`, Buffer.from(large.picture, 'base64'));
    write(`${pictures}/${id}-small.webp`, Buffer.from(small.picture, 'base64'));
    const {width, height, foot} = large, code = `p-${await packLink({...words, choices: {}, spec})}`;
    line.push({id, ...words, file: `lineup/${id}.webp`, small: `lineup/${id}-small.webp`, width, height, foot, metre: SIZES[0], code, mark});
    drawn++;
  }
  write(script, `// Made by tools/lineup.mjs: the people of the first visit, from left to right. code: opens exactly this person;
// foot: where they stand in the picture; metre: how many of its pixels are one.
export const LINEUP = [
${line.map(i => `  ${JSON.stringify(i)}`).join(',\n')}
];
`);
  const used = new Set(line.flatMap(i => [i.file, i.small]).map(f => f.replace('lineup/', '')));
  for (const file of readdirSync(pictures)) if (!used.has(file)) rmSync(`${pictures}/${file}`);
  console.log(`line-up: ${drawn} of ${PEOPLE.length} people drawn`);
}

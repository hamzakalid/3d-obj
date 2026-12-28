// The people one can be in the town: draws public/city/people/who.webp and writes src/city/ui/who.js.
//   node tools/city-who.mjs FOLDER [id ...]    draws into FOLDER whoever has no picture there (or the named ones again), and the sheet once everybody has one
import {existsSync, mkdirSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {packLink} from '../src/app/character.js';
import {dressed} from '../src/app/wardrobe.js';
import {understand} from '../src/parse/index.js';
import {data, openPictures, read, root, write} from './pictures.mjs';

const PEOPLE = [ // name: what a screen reader says; yaw: where the camera stands, in degrees
  ['mara', 'young woman, long brown wavy hair, white t-shirt, jeans, white sneakers', 3, 'Woman with long brown hair, white T-shirt and jeans', 'امرأة بشعر بني طويل وقميص أبيض وجينز'],
  ['omar', 'middle eastern man, 25, curly black hair, short beard, green t-shirt, jeans, white sneakers', 23, 'Man with black curls and a green T-shirt', 'رجل بشعر أسود مجعد وقميص أخضر'],
  ['layla', 'middle eastern woman, 27, green hijab, long dress, flat shoes', 6, 'Woman with a green hijab and a long dress', 'امرأة بحجاب أخضر وفستان طويل'],
  ['joe', 'black man, 30, short black hair, beard, denim shirt, chinos, brown shoes', 11, 'Man with a beard and a denim shirt', 'رجل بلحية وقميص دنيم'],
  ['amara', 'black woman, 24, long braids, yellow t-shirt, jeans, sneakers', 7, 'Woman with long braids and a yellow T-shirt', 'امرأة بضفائر طويلة وقميص أصفر'],
  ['ken', 'asian man, 28, short black hair with fringe, blue hoodie, black trousers, sneakers', 13, 'Man with black hair and a hoodie', 'رجل بشعر أسود وسترة بقلنسوة'],
  ['ines', 'white woman, 33, blonde hair, floral dress, sandals', 25, 'Woman with blonde hair and a floral dress', 'امرأة بشعر أشقر وفستان مزهر'],
  ['salem', 'middle eastern man, 40, beard, thobe, ghutra, sandals', 7, 'Man with a thobe and a ghutra', 'رجل بثوب وغترة'],
  ['yuki', 'asian woman, 30, black bob hair, red sweater, black skirt, ankle boots', 9, 'Woman with a black bob and a red sweater', 'امرأة بشعر أسود قصير وكنزة حمراء'],
  ['rory', 'white man, 35, red hair, red beard, checked shirt, dark jeans, boots', 6, 'Man with red hair and a checked shirt', 'رجل بشعر أحمر وقميص بمربعات'],
  ['nadia', 'middle eastern woman, 45, black hijab, abaya, flat shoes', 4, 'Woman with a black abaya', 'امرأة بعباءة سوداء'],
  ['walter', 'white man, 68, tanned skin, white beard, white hair, glasses, tweed jacket, brown trousers, brown shoes', 37, 'Old man with a white beard and a tweed jacket', 'رجل مسن بلحية بيضاء وسترة تويد'],
  ['rosa', 'grandma, 70, short grey hair, glasses, red coat, trousers, brown shoes', 6, 'Old woman with grey hair and a red coat', 'امرأة مسنة بشعر رمادي ومعطف أحمر'],
  ['dev', 'heavy south asian man, 38, black hair, moustache, polo shirt, shorts, sneakers', 20, 'Big man with a moustache and a polo shirt', 'رجل ضخم بشارب وقميص بولو'],
  ['zoe', 'black woman, 29, athletic, afro, sport tank top, leggings, running shoes', 12, 'Sporty woman with an afro', 'امرأة رياضية بشعر أفرو'],
  ['sam', 'white man, 45, grey suit, white shirt, side part dark hair, black shoes', 8, 'Man in a grey suit', 'رجل ببدلة رمادية']
];
const SHEET = {across: 8, width: 236, height: 612, foot: [118, 592], metre: 290}, QUALITY = .86;
const SMILE = {gentle: .5, happy: .34};
const [folder, ...again] = process.argv.slice(2), sheet = 'people/who.webp', at = id => `${folder}/${id}.json`;
mkdirSync(folder, {recursive: true});

const catalogue = Object.fromEntries(['wear', 'hair', 'anim'].map(f => [f, read(`${data}/${f}/index.json`)]));
const wanted = PEOPLE.filter(([id]) => again.length ? again.includes(id) : !existsSync(at(id)));
if (wanted.length) {
  const page = await openPictures();
  for (const [id, text, seed] of wanted) {
    const {spec: raw} = understand(text, catalogue, {seed, choices: {}}), spec = {...raw, wear: dressed(raw.wear, catalogue.wear, raw.gender), expression: SMILE};
    const [shot] = await page.call('cutout', {spec, clip: `idle-${spec.gender < .5 ? 'female' : 'male'}`, at: .3, yaw: 6, sizes: [SHEET.metre], quality: .95});
    write(at(id), JSON.stringify({...shot, text, seed, spec}));
    console.log(id, shot.width, shot.height, shot.foot.join(), spec.wear.map(w => w.id).join(' '), spec.hair.map(w => w.id).join(' '));
  }
  await page.close();
}

const missing = PEOPLE.filter(([id]) => !existsSync(at(id)));
if (missing.length) { console.log('still to draw:', missing.map(([id]) => id).join(' ')); process.exit(); }
const all = PEOPLE.map(([id, , , en, ar]) => ({id, en, ar, ...JSON.parse(readFileSync(at(id)))}));
const browser = await createRequire(import.meta.url)('playwright').chromium.launch(), page = await browser.newPage();
const picture = await page.evaluate(async ([list, {across, width, height, foot: [fx, fy]}, quality]) => {
  const canvas = Object.assign(document.createElement('canvas'), {width: across * width, height: Math.ceil(list.length / across) * height}), g = canvas.getContext('2d');
  for (const [i, {picture, foot: [x, y]}] of list.entries()) {
    const image = await createImageBitmap(await (await fetch(`data:image/webp;base64,${picture}`)).blob()), left = i % across * width, top = Math.floor(i / across) * height;
    g.save(); g.beginPath(); g.rect(left, top, width, height); g.clip(); g.drawImage(image, left + fx - x, top + fy - y); g.restore();
  }
  return canvas.toDataURL('image/webp', quality).split(',')[1];
}, [all, SHEET, QUALITY]);
await browser.close();
write(`${root}public/city/${sheet}`, Buffer.from(picture, 'base64'));
const people = await Promise.all(all.map(async ({id, en, ar, text, seed, spec, height, foot}) => ({id, en, ar, high: Math.round(foot[1]), code: `p-${await packLink({text, seed, choices: {}, spec: {...spec, animation: null}})}`})));
write(`${root}src/city/ui/who.js`, `// Made by tools/city-who.mjs: the people one can be at once. high: how many pixels of the sheet they are tall; code: exactly this person.
export const SHEET = ${JSON.stringify({file: sheet, ...SHEET, count: people.length})};
export const WHO = [
${people.map(p => `  ${JSON.stringify(p)}`).join(',\n')}
];
`);
console.log('sheet', Math.round(picture.length * .75 / 1000), 'kB');

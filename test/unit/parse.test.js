import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {describe, test} from 'node:test';
import {STRAND_STYLES} from '../../src/engine/strand-styles.js';
import {understand} from '../../src/parse/index.js';
import {CUTS, TEXTURES} from '../../src/parse/people.js';
import {LONGEST} from '../../src/parse/reader.js';
import * as fixture from '../fixtures/catalogue.js';

const FACES = ('surprise disgust suck squeeze open_wide happy squint grimace blow funnel grin sad pucker wink_left wink_right mouth_left mouth_right '
  + 'lips_in snarl tongue blink talk_a talk_o talk_e angry scared tired').split(' ');
const EYES = ['brown', 'hazel', 'amber', 'green', 'blue', 'grey'];
const HEX = /^#[0-9a-f]{6}$/;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

const byId = list => new Map(list.map(i => [i.id, i]));
const read = (text, seed = 1, choices = {}, catalogues = fixture) => understand(text, catalogues, {seed, choices});
const labels = result => result.chips.map(c => c.label).join('; ');
const worn = (spec, slot) => spec.wear.map(w => ({...byId(fixture.wear).get(w.id), colors: w.colors})).find(w => w.slot === slot);
const slotsOf = spec => spec.wear.map(w => byId(fixture.wear).get(w.id).slot);
const hairOf = (spec, kind = 'hair') => spec.hair.find(h => byId(fixture.hair).get(h.id).kind === kind);
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const light = hex => rgb(hex).reduce((a, b) => a + b) / 3;
const said = (result, words) => result.notes.some(n => n.text.toLowerCase().includes(words));

/** Everything docs/DATA.md asks of a spec, whatever was typed. */
function assertComplete({spec, chips, notes}, catalogues, text) {
  const ok = (value, what) => assert.ok(value, `${what} for "${String(text).slice(0, 200)}"`), within = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  ok(within(spec.gender, 0, 1), 'gender');
  ok(Number.isInteger(spec.age) && within(spec.age, 18, 90), `age ${spec.age}`);
  ok(within(spec.heightCm, 140, 210), 'height');
  ok(within(spec.weight, -2.5, 3) && within(spec.muscle, 0, 1.6), 'build');
  ok(within(spec.features, .4, 2) && within(spec.uneven, 0, 1), 'looks');
  const groups = Object.entries(spec.ancestry);
  ok(groups.length && groups.every(([g, w]) => ['middle_eastern', 'asian', 'white', 'black'].includes(g) && w > 0 && w <= 1), 'ancestry');
  ok(HEX.test(spec.skin.color) && within(spec.skin.freckles, 0, 1) && within(spec.skin.blush, 0, 1), 'skin');
  ok([spec.skin.lips, spec.skin.shadow].every(c => c === null || HEX.test(c)), 'make-up');
  ok(EYES.includes(spec.eyes.color), 'eyes');
  ok(Object.entries(spec.expression).every(([k, v]) => FACES.includes(k) && within(v, 0, 1)), 'expression');

  const hair = byId(catalogues.hair), wear = byId(catalogues.wear), kinds = spec.hair.map(h => hair.get(h.id)?.kind);
  ok(spec.hair.every(h => hair.has(h.id) && HEX.test(h.color)), 'hair');
  ok(new Set(kinds).size === kinds.length && kinds.includes('brows') && kinds.includes('lashes'), 'one of each kind of hair');
  ok(spec.strands === null || (STRAND_STYLES.some(s => s.id === spec.strands.style && spec.strands.length in s.lengths) && HEX.test(spec.strands.color)), 'strands');

  const slots = spec.wear.map(w => wear.get(w.id)?.slot), has = s => slots.includes(s);
  ok(slots.every(Boolean) && new Set(slots).size === slots.length, `one garment a slot, not ${slots}`);
  const legs = has('bottom') || spec.wear.some(w => wear.get(w.id).slot === 'under' && /legging/.test(w.id));
  ok(has('full') + has('suit') + has('dress') + (has('top') && legs) === 1, `one whole outfit, not ${slots}`);
  ok(!(has('full') || has('suit') || has('dress')) || !(has('top') || has('bottom')), `nothing double, not ${slots}`);
  ok(has('shoes') || has('full') || chips.some(c => c.label === 'Shoes: none' || /^(Shoes|Boots|Sneakers|Heels|Sandals).*: none/.test(c.label)), `shoes in ${slots}`);
  for (const {id, colors} of spec.wear) {
    const names = wear.get(id).regions.map(r => r.name);
    ok(Object.entries(colors).every(([k, v]) => names.includes(k) && HEX.test(v)), `colours of ${id}`);
  }
  ok(catalogues.anim.some(a => a.id === spec.animation), `animation ${spec.animation}`);
  const input = String(text ?? ''), ids = chips.map(c => c.id);
  ok(new Set(ids).size === ids.length, 'chip ids');
  for (const c of chips) {
    ok(input.slice(...c.span) === c.text && c.text, `span of ${c.id}`);
    ok(c.options.length && (c.chosen === 'off' || c.options[c.chosen].label === c.label && c.options[c.chosen].kind === c.kind), `options of ${c.id}`);
  }
  ok(notes.every(n => ['info', 'warn'].includes(n.level) && n.text), 'notes');
}

/** [what is typed, the chips it gives, what must hold for every seed] */
function group(name, cases) {
  describe(name, () => {
    for (const [text, expected, holds] of cases) {
      test(JSON.stringify(text), () => {
        for (const seed of SEEDS) {
          const result = read(text, seed);
          assert.equal(labels(result), expected);
          assertComplete(result, fixture, text);
          if (holds) assert.ok(holds(result.spec, result), `seed ${seed}: ${holds}\n${JSON.stringify(result.spec)}`);
        }
      });
    }
  });
}

const isAsian = p => p.ancestry.asian === 1, isBlack = p => p.ancestry.black === 1, isWhite = p => p.ancestry.white === 1;
const isUgly = p => p.features === 1.7 && p.uneven === .9;
const man = p => p.gender === 1, woman = p => p.gender === 0;
const darkHair = p => light(hairOf(p).color) < 30;

group('the first request', [
  ['Asia , black , agli', 'Ancestry: Asian; Hair: black; Looks: ugly', p => isAsian(p) && darkHair(p) && isUgly(p)],
  ['like i type Asia , black , agli', 'Ancestry: Asian; Hair: black; Looks: ugly', p => isAsian(p) && darkHair(p) && isUgly(p)],
  ['Asia, black, ugly', 'Ancestry: Asian; Hair: black; Looks: ugly', (p, r) => isAsian(p) && isUgly(p) && !r.notes.length],
  ['asia black ugly', 'Ancestry: Asian; Hair: black; Looks: ugly', isUgly],
  ['ugly black asian', 'Looks: ugly; Hair: black; Ancestry: Asian', p => isAsian(p) && darkHair(p)],
  ['Asia/black/agli', 'Ancestry: Asian; Hair: black; Looks: ugly', isUgly],
  ['ASIAN BLACK UGLY!!!', 'Ancestry: Asian; Hair: black; Looks: ugly', isUgly],
  ['uglly asain blak hair', 'Looks: ugly; Ancestry: Asian; Hair: black', p => isAsian(p) && darkHair(p)],
  ['ugli', 'Looks: ugly', (p, r) => isUgly(p) && said(r, 'read “ugli” as “ugly”')],
  ['اسيا, اسود, قبيح', 'Ancestry: Asian; Hair: black; Looks: ugly', p => isAsian(p) && darkHair(p) && isUgly(p)]
]);

group('what a colour belongs to', [
  ['black', 'Ancestry: Black', p => isBlack(p) && light(p.skin.color) < 130],
  ['white', 'Ancestry: White', p => isWhite(p) && light(p.skin.color) > 170],
  ['black man', 'Ancestry: Black; Gender: man', p => isBlack(p) && man(p)],
  ['white old man', 'Ancestry: White; Age: old; Gender: man', isWhite],
  ['a tall ugly black man', 'Height: tall; Looks: ugly; Ancestry: Black; Gender: man', isBlack],
  ['she is black', 'Gender: woman; Ancestry: Black', isBlack],
  ['black hair', 'Hair: black', darkHair],
  ['white hair', 'Hair: white', p => light(hairOf(p).color) > 200],
  ['asian man, black jacket and white shirt, blue jeans', 'Ancestry: Asian; Gender: man; Jacket: black; Shirt: white; Jeans: blue',
    p => isAsian(p) && light(worn(p, 'outer').colors[worn(p, 'outer').regions[0].name]) < 40 && light(Object.values(worn(p, 'top').colors)[0]) > 220],
  ['black hair white skin blue eyes red dress', 'Hair: black; Skin: white; Eyes: blue; Dress: red', p => p.eyes.color === 'blue' && light(p.skin.color) > 190],
  ['shirt blue pants black shoes white', 'Shirt: blue; Pants: black; Shoes: white', p => light(Object.values(worn(p, 'bottom').colors)[0]) < 40],
  ['blue shirt black pants white shoes', 'Shirt: blue; Pants: black; Shoes: white', p => light(Object.values(worn(p, 'shoes').colors)[0]) > 220],
  ['hair black eyes green skin brown', 'Hair: black; Eyes: green; Skin: brown', p => p.eyes.color === 'green'],
  ['skin: brown, hair: black, eyes: green', 'Skin: brown; Hair: black; Eyes: green', darkHair],
  ['his hair is red and his eyes are green', 'Gender: man; Hair: red; Eyes: green', p => man(p) && rgb(hairOf(p).color)[0] > 2 * rgb(hairOf(p).color)[2]],
  ['black hair and eyes', 'Hair: black; Eyes: black', p => darkHair(p) && p.eyes.color === 'brown'],
  ['hair and eyes brown', 'Hair: brown; Eyes: brown'],
  ['white guy in black', 'Ancestry: White; Gender: man; Clothes: black', isWhite],
  ['white man with black hair', 'Ancestry: White; Gender: man; Hair: black', p => isWhite(p) && darkHair(p)],
  ['black american', 'Ancestry: Black; Ancestry: American', isBlack],
  ['white south african', 'Ancestry: White; Ancestry: South African', isWhite],
  ['half asian half black', 'Ancestry: half Asian; Ancestry: half Black', p => p.ancestry.asian === .5 && p.ancestry.black === .5],
  ['dressed in green', 'Clothes: green', p => p.wear.some(w => Object.values(w.colors).some(c => rgb(c)[1] > rgb(c)[0]))],
  ['all black outfit', 'Clothes: black', p => p.wear.every(w => Object.values(w.colors).every(c => light(c) < 40))],
  ['black and white striped shirt', 'Shirt: black, white, striped', p => worn(p, 'top').id === 'shirt_striped'],
  ['black/white shirt', 'Shirt: black, white'],
  ['blackhair man', 'Hair: black; Gender: man', darkHair],
  ['black, white shirt', 'Ancestry: Black; Shirt: white', isBlack]
]);

group('the person', [
  ['man', 'Gender: man', man], ['woman', 'Gender: woman', woman], ['lady', 'Gender: woman', woman],
  ['very tall and skinny', 'Height: very tall; Build: very thin', p => p.weight < -1.8], ['super skinny', 'Build: extremely thin', p => p.weight < -2.2],
  ['tall man', 'Height: tall; Gender: man', p => p.heightCm > 180],
  ['short woman with short hair', 'Height: short; Gender: woman; Hair: short', p => p.heightCm < 160],
  ['180cm 80 kg man', 'Height: 180 cm; Weight: 80 kg; Gender: man', p => p.heightCm === 180 && Math.abs(p.weight + .26) < .05],
  ['1.8 m', 'Height: 180 cm', p => p.heightCm === 180], ["5'11", 'Height: 180 cm', p => p.heightCm === 180],
  ['5 ft 11 in, 180 lbs', 'Height: 180 cm; Weight: 82 kg'], ['1m75', 'Height: 175 cm', p => p.heightCm === 175],
  ['she is 60 years old', 'Gender: woman; Age: 60', p => p.age === 60 && woman(p)],
  ['in his 60s', 'Gender: man; Age: 60s', p => p.age >= 60 && p.age < 70 && man(p)],
  ['mid-thirties woman', 'Age: mid 30s; Gender: woman', p => p.age >= 34 && p.age <= 36],
  ['sixty year old man', 'Age: 60; Gender: man', p => p.age === 60],
  ['25', 'Age: 25', p => p.age === 25],
  ['old', 'Age: old', p => p.age >= 66], ['very old', 'Age: very old', p => p.age >= 82], ['slightly old', 'Age: slightly old', p => p.age >= 54 && p.age <= 63],
  ['fat', 'Build: fat', p => p.weight > 1.6], ['a bit fat', 'Build: slightly fat', p => p.weight > .6 && p.weight < 1.1],
  ['muscular', 'Build: muscular', p => p.muscle > 1], ['strong man', 'Build: muscular; Gender: man', p => p.muscle > 1],
  ['a man, not tall, not fat, no beard', 'Gender: man; Height: not tall; Build: not fat; Beard: none', p => p.heightCm < 180 && p.weight < 0 && !hairOf(p, 'beard') && !p.skin.stubble],
  ['120 years old', 'Age: 120', (p, r) => p.age === 90 && said(r, 'oldest')],
  ['300 cm', 'Height: 300 cm', (p, r) => p.heightCm === 210 && said(r, '210')],
  ['androgynous', 'Gender: androgynous', p => p.gender === .5]
]);

const adult = (p, r) => p.age >= 18 && p.age <= 21 && said(r, 'adult');
group('adults only', [
  ['10 year old kid', 'Age: young adult; Age: young adult', adult], ['a little boy', 'Person: young man', adult], ['teenage girl', 'Age: young adult; Person: young woman', adult],
  ['baby', 'Age: young adult', adult], ['16 yo', 'Age: young adult', adult], ['ولد اسيوي شعره اسود', 'Person: young man; Ancestry: Asian; Hair: black', adult]
]);

group('origins', [
  ['from japan', 'Ancestry: Japanese', isAsian],
  ['arab man', 'Ancestry: Arab; Gender: man', p => p.ancestry.middle_eastern === 1],
  ['nigerian woman', 'Ancestry: Nigerian; Gender: woman', isBlack],
  ['scandinavian blonde', 'Ancestry: Northern European; Hair: blonde', isWhite],
  ['south asian', 'Ancestry: South Asian', (p, r) => Object.keys(p.ancestry).length > 1 && said(r, 'approximate')],
  ['latino man', 'Ancestry: Latin American; Gender: man', (p, r) => said(r, 'approximate')],
  ['mixed race', 'Ancestry: mixed', p => Object.keys(p.ancestry).length === 2],
  ['half japanese half german', 'Ancestry: half Japanese; Ancestry: half German', p => p.ancestry.asian === .5 && p.ancestry.white === .5],
  ['african american woman', 'Ancestry: African American; Gender: woman', isBlack],
  ['muslim woman', 'Gender: woman', (p, r) => said(r, 'says nothing about looks') && !slotsOf(p).includes('scarf')]
]);

group('skin, eyes, face', [
  ['dark skin', 'Skin: dark', p => light(p.skin.color) < 110], ['pale skin', 'Skin: pale', p => light(p.skin.color) > 195],
  ['very dark brown skin', 'Skin: very dark brown', p => light(p.skin.color) < 85], ['olive skin', 'Skin: olive'],
  ['asian with dark skin', 'Ancestry: Asian; Skin: dark', p => isAsian(p) && light(p.skin.color) < 140],
  ['green skin', 'Skin: green', p => rgb(p.skin.color)[1] > rgb(p.skin.color)[0]],
  ['freckles', 'Skin: freckles', p => p.skin.freckles > .5], ['no freckles', 'Freckles: none', p => p.skin.freckles === 0],
  ['wrinkled face', 'Skin: wrinkles', p => p.skin.wrinkles > .7],
  ['grey eyes', 'Eyes: grey', p => p.eyes.color === 'grey'], ['red eyes', 'Eyes: red', (p, r) => said(r, 'not red')],
  ['red lipstick', 'Lipstick: red', p => HEX.test(p.skin.lips)], ['no makeup', 'Make-up: none', p => p.skin.lips === null],
  ['not ugly', 'Looks: not ugly', p => p.features < 1.1], ['slightly ugly', 'Looks: slightly ugly', p => p.features > 1.2 && p.features < 1.5],
  ['very ugly old woman', 'Looks: very ugly; Age: old; Gender: woman', p => p.features > 1.9 && p.uneven > .95],
  ['beautiful', 'Looks: beautiful', p => p.features === .7 && p.uneven === .05], ['handsome', 'Looks: handsome', man],
  ['man with a big nose', 'Gender: man', (p, r) => said(r, 'not possible yet: “big nose”')]
]);

group('hair', [
  ['long straight black hair', 'Hair: long, straight, black', p => hairOf(p).id === 'long'],
  ['curly ginger hair', 'Hair: curly, ginger'], ['long blonde ponytail', 'Hair: long, blonde, ponytail', p => hairOf(p).id === 'ponytail'],
  ['bald', 'Hair: bald', p => !hairOf(p) && !p.strands], ['not bald', 'Hair: not bald', p => hairOf(p)], ['bald man with a white beard', 'Hair: bald; Gender: man; Beard: white', p => !hairOf(p) && light(hairOf(p, 'beard').color) > 200],
  ['black afro', 'Hair: black, afro', p => p.strands.style === 'afro' && hairOf(p).id === 'afro' && darkHair(p)],
  ['dreadlocks', 'Hair: dreadlocks', p => p.strands.style === 'locs' && hairOf(p)], ['long box braids', 'Hair: long, box braids', p => p.strands.style === 'braids' && p.strands.length === 'long'],
  ['cornrows', 'Hair: cornrows', p => p.strands.style === 'cornrows'], ['twists', 'Hair: twists', p => p.strands.style === 'twists'],
  ['bob', 'Hair: bob', p => hairOf(p).id.includes('bob')], ['messy bun', 'Hair: messy bun', p => hairOf(p).id === 'bun'],
  ['white beard', 'Beard: white', p => man(p) && hairOf(p, 'beard')], ['brown moustache', 'Moustache: brown', p => hairOf(p, 'moustache')],
  ['stubble', 'Beard: stubble', p => p.skin.stubble.amount > 0 && !hairOf(p, 'beard')], ['clean shaven', 'Beard: none', p => !p.skin.stubble],
  ['thin black eyebrows', 'Eyebrows: thin, black', p => hairOf(p, 'brows').id === 'brows-thin'], ['bushy eyebrows', 'Eyebrows: bushy', p => hairOf(p, 'brows').id === 'brows-thick'],
  ['arched eyebrows', 'Eyebrows: arched'], ['long eyelashes', 'Eyelashes: long', p => hairOf(p, 'lashes').id === 'lashes-long'],
  ['long goatee', 'Goatee: long', p => hairOf(p, 'beard').id.includes('goatee')], ['purple hair', 'Hair: purple']
]);

group('clothes', [
  ['red dress', 'Dress: red', p => worn(p, 'dress') && rgb(Object.values(worn(p, 'dress').colors)[0])[0] > 150],
  ['a man in a red dress', 'Gender: man; Dress: red', p => man(p) && worn(p, 'dress')],
  ['a woman in a suit and tie', 'Gender: woman; Wearing: suit and tie', p => worn(p, 'suit').regions.some(r => r.name === 'tie')],
  ['navy suit with a red tie', 'Suit: navy; Tie: red', p => rgb(worn(p, 'suit').colors.tie)[0] > 150],
  ['biker in a leather jacket', 'Outfit: biker; Wearing: leather jacket', p => Boolean(worn(p, 'outer')) && !worn(p, 'suit')],
  ['man in a suit and a coat', 'Gender: man; Wearing: suit; Wearing: coat', p => Boolean(worn(p, 'suit') && worn(p, 'outer'))],
  ['black suit white shirt', 'Suit: black; Shirt: white', p => light(worn(p, 'suit').colors.shirt) > 220 && light(worn(p, 'suit').colors.suit) < 40],
  ['white t-shirt and grey sweatpants', 'T shirt: white; Sweatpants: grey', p => /tshirt/.test(worn(p, 'top').id) && /trousers_(track|wool)/.test(worn(p, 'bottom').id)],
  ['leggings and pink hoodie', 'Wearing: leggings; Hoodie: pink', p => p.wear.some(w => w.id === 'leggings') && worn(p, 'top').id === 'rb_hoodie'],
  ['brown leather jacket', 'Leather jacket: brown', p => worn(p, 'outer').id === 'rb_jacket_leather'],
  ['black abaya and white hijab', 'Abaya: black; Hijab: white', p => worn(p, 'dress').id === 'abaya' && worn(p, 'scarf')],
  ['white thobe and red ghutra', 'Thobe: white; Ghutra: red', p => ['jalabiya', 'rb_thobe'].includes(worn(p, 'dress').id) && worn(p, 'scarf').id === 'rb_ghutra'],
  ['sunglasses and a black cap', 'Wearing: sunglasses; Cap: black', p => worn(p, 'face').id === 'sunglasses' && worn(p, 'head')],
  ['no beard, without glasses', 'Beard: none; Glasses: none', p => !worn(p, 'face')], ['without hat and glasses', 'Hat: none; Glasses: none'],
  ['no hat and red shoes', 'Hat: none; Shoes: red', p => !worn(p, 'head')], ['barefoot', 'Shoes: none', p => !worn(p, 'shoes')],
  ['naked', '', (p, r) => said(r, 'always wear clothes')], ['shirtless man', 'Gender: man', (p, r) => said(r, 'always wear clothes')],
  ['polka dot dress', 'Dress: dotted', (p, r) => worn(p, 'dress') && said(r, 'not in the wardrobe yet')], ['golden crown', 'Crown: gold', (p, r) => said(r, 'not in the wardrobe yet')],
  ['jacket, coat', 'Wearing: jacket; Wearing: coat'], ['jeens, blue shrit and glases', 'Wearing: jeans; Shirt: blue; Wearing: glasses', p => worn(p, 'face')],
  ['sporty woman', 'Style: sport; Gender: woman', p => p.wear.every(w => byId(fixture.wear).get(w.id).style.includes('sport'))],
  ['formal', 'Style: formal', p => p.wear.every(w => byId(fixture.wear).get(w.id).style.includes('formal'))],
  ['wedding dress', 'Wearing: wedding dress', p => light(Object.values(worn(p, 'dress').colors)[0]) > 220], ['old lady w glasses n hat', 'Age: old; Gender: woman; Wearing: glasses; Wearing: hat', (p, r) => worn(p, 'face') && !r.notes.length],
  ['arab dress', 'Dress: Arab', p => ['jalabiya', 'rb_thobe'].includes(worn(p, 'dress').id)], ['chinese dress', 'Dress: Chinese', (p, r) => said(r, 'not in the wardrobe yet')], ['bikini', 'Wearing: bikini', (p, r) => said(r, 'nearest')],
  ['tall ugly red dress', 'Height: tall; Looks: ugly; Dress: red', isUgly], ['an ugly red dress', 'Dress: red', p => p.features < 1.2],
  ['indian man in traditional clothes', 'Ancestry: Indian; Gender: man; Clothes: traditional', p => p.wear.some(w => w.id === 'rb_shalwar_kameez') && worn(p, 'shoes').id !== 'boots_viking']
]);

const full = id => p => p.wear.some(w => w.id === id);
group('roles', [
  ['police officer', 'Outfit: police officer', full('rb_police')], ['doctor', 'Outfit: doctor', p => full('rb_coat_doctor')(p) || full('rb_scrubs')(p)], ['nurse', 'Outfit: nurse'],
  ['chef cooking', 'Outfit: chef; Action: cooking', p => full('rb_chef')(p) && p.animation.startsWith('work-table')],
  ['businessman', 'Outfit: businessman', p => man(p) && worn(p, 'suit').style.includes('formal')], ['businesswoman', 'Outfit: businesswoman', p => woman(p) && worn(p, 'suit')],
  ['wizard with a long white beard', 'Outfit: wizard; Beard: long, white', full('robe_wizard')], ['princess', 'Outfit: princess', p => woman(p) && full('gown')(p)],
  ['king', 'Outfit: king', man], ['firefighter', 'Outfit: firefighter', p => full('rb_firefighter')(p) && full('rb_helmet_fire')(p)], ['soldier', 'Outfit: soldier', full('rb_army')],
  ['superhero flying', 'Outfit: superhero; Action: flying', p => full('hero_suit')(p) && p.animation === 'fly'], ['police uniform', 'Outfit: police', full('rb_police')],
  ['wizard with a long white beard', 'Outfit: wizard; Beard: long, white', p => !p.wear.some(w => w.id.includes('hood'))], ['zombie', 'Outfit: zombie', p => p.wear.length < 5], ['japanese samurai', 'Ancestry: Japanese; Outfit: samurai', full('kimono')],
  ['samurai in a red kimono', 'Outfit: samurai; Kimono: red', p => p.wear.find(w => w.id === 'kimono').colors.robe === '#b0232c'], ['cowboy', 'Outfit: cowboy', p => worn(p, 'bottom').id.includes('jeans')], ['bride', 'Outfit: bride', p => light(worn(p, 'dress').colors.gown) > 220],
  ['astronaut without helmet', 'Outfit: astronaut; Helmet: none', full('space_suit')], ['viking warrior', 'Outfit: viking; Outfit: warrior', full('tunic_viking')]
]);

group('mood and movement', [
  ['happy', 'Mood: happy', p => p.expression.happy > .8], ['very sad old man', 'Mood: very sad; Age: old; Gender: man', p => p.expression.sad === 1 && p.animation.startsWith('idle')],
  ['angry', 'Mood: angry', p => p.expression.angry > .9], ['surprised', 'Mood: surprised', p => p.expression.surprise > .8], ['scared', 'Mood: scared', p => p.expression.scared > .8],
  ['tired', 'Mood: tired', p => p.expression.tired > .8], ['not happy', 'Mood: not happy', p => !p.expression.happy],
  ['walking', 'Action: walking', p => /walk/.test(p.animation)], ['dancing happily', 'Action: dancing; Mood: happy', p => p.animation.startsWith('dance')],
  ['sitting on a chair', 'Action: sitting on a chair', p => /^sit-(female|male|talk)/.test(p.animation)], ['sitting on the floor', 'Action: sitting on the floor', p => p.animation === 'sit-floor'],
  ['waving', 'Action: waving', p => p.animation.startsWith('wave')], ['running', 'Action: running', p => ['run', 'jog', 'sprint'].includes(p.animation)],
  ['talking on the phone', 'Action: talking on the phone', p => p.animation.startsWith('phone-call')], ['playing guitar', 'Action: playing guitar', p => p.animation === 'guitar'],
  ['standing with arms crossed', 'Action: standing; Action: arms crossed', p => p.animation.startsWith('idle')],
  ['playing piano', 'Action: playing piano', (p, r) => p.animation.startsWith('idle') && said(r, 'movement yet')], ['person', '', p => p.animation.startsWith('idle')]
]);

group('Arabic', [
  ['رجل اسود طويل بشعر مجعد وعيون زرقاء', 'Gender: man; Ancestry: Black; Height: tall; Hair: curly; Eyes: blue', p => man(p) && isBlack(p) && p.eyes.color === 'blue'],
  ['امرأة جميلة طويلة شعرها اسود طويل وعيونها خضراء', 'Gender: woman; Looks: beautiful; Height: tall; Hair: black, long; Eyes: green', p => woman(p) && darkHair(p)],
  ['رجل عجوز قبيح', 'Person: grandfather; Looks: ugly', p => p.age > 65 && isUgly(p)],
  ['رجل ابيض سمين اصلع بلحية بيضاء', 'Gender: man; Ancestry: White; Build: fat; Hair: bald; Beard: white', p => isWhite(p) && p.weight > 1.6 && !hairOf(p)],
  ['حجاب ابيض وعباية سوداء', 'Hijab: white; Abaya: black', p => worn(p, 'scarf').id.startsWith('hijab') && worn(p, 'dress').id === 'abaya'],
  ['شاب نحيف يلبس ثوب ابيض وغترة', 'Age: young; Build: thin; Thobe: white; Wearing: keffiyeh', p => p.age < 30 && worn(p, 'scarf').id === 'rb_ghutra'],
  ['رجل قصير عمره ٤٥ سنة', 'Gender: man; Height: short; Age: 45', p => p.age === 45]
]);

group('whole sentences', [
  ['Tall, slim Japanese man in his late 40s with short grey hair, round glasses and a navy suit, standing with arms crossed.',
    'Height: tall; Build: slim; Ancestry: Japanese; Gender: man; Age: late 40s; Hair: short, grey; Wearing: round glasses; Suit: navy; Action: standing; Action: arms crossed',
    p => isAsian(p) && p.age >= 47 && p.age <= 49 && worn(p, 'face') && worn(p, 'suit')],
  ['I would like to see a very old and very ugly woman with long white hair, a big nose, wrinkles and a black dress please',
    'Age: very old; Looks: very ugly; Gender: woman; Hair: long, white; Skin: wrinkles; Dress: black', (p, r) => p.age >= 82 && said(r, 'big nose') && !said(r, 'not understood')],
  ['can you make me a short fat white guy with a red beard, plaid shirt, jeans and brown boots who is laughing',
    'Height: short; Build: fat; Ancestry: White; Gender: man; Beard: red; Shirt: checked; Wearing: jeans; Boots: brown; Mood: laughing', p => isWhite(p) && p.expression.happy === 1],
  ['half german half nigerian girl with curly hair and green eyes in a yellow summer dress',
    'Ancestry: half German; Ancestry: half Nigerian; Person: young woman; Hair: curly; Eyes: green; Summer dress: yellow', p => p.ancestry.white === .5 && worn(p, 'dress').id === 'dress_floral'],
  ['a young arab woman wearing a black abaya and white hijab, smiling', 'Age: young; Ancestry: Arab; Gender: woman; Abaya: black; Hijab: white; Mood: smiling', p => p.expression.happy > .5],
  ['a tall dark haired man with a big nose wearing an ugly old sweater', 'Height: tall; Hair: dark; Gender: man; Wearing: sweater', p => p.features < 1.2 && p.age < 66],
  ['fat ugly black woman', 'Build: fat; Looks: ugly; Ancestry: Black; Gender: woman', p => isBlack(p) && isUgly(p) && p.weight > 1.6]
]);

group('words that say nothing, words that disagree', [
  ['', ''], ['   ', ''], ['?!.,;///---', ''], ['123456789', ''], ['🙂🙂', ''], ['qwrtz plokm', '', (p, r) => said(r, 'not understood: “qwrtz”, “plokm”')],
  ['stupid idiot', '', (p, r) => said(r, 'not understood')],
  ['old young', 'Age: old; Age: young', (p, r) => p.age < 30 && said(r, 'do not go together')], ['tall short man', 'Height: tall; Height: short; Gender: man', p => p.heightCm < 172],
  ['man woman', 'Gender: man; Gender: woman', (p, r) => man(p) && said(r, 'one person at a time')], ['fat thin', 'Build: fat; Build: thin', p => p.weight < -1],
  ['bald with long hair', 'Hair: bald; Hair: long', p => hairOf(p)], ['ugly beautiful', 'Looks: ugly; Looks: beautiful', p => p.features === .7], ['family of four', '', (p, r) => said(r, 'one person')]
]);

test('missing text and missing catalogues', () => {
  for (const nothing of [undefined, null]) assertComplete(read(nothing), fixture, nothing);
  for (const catalogues of [undefined, {}, {wear: [], hair: [], anim: []}]) {
    const {spec} = understand('old man, black suit, dancing', catalogues, {seed: 3});
    assert.deepEqual([spec.wear, spec.hair, spec.animation], [[], [], 'idle']);
  }
});

test('the same input gives the same person, another seed another one', () => {
  for (const text of ['', 'Asia, black, ugly', 'woman in a red dress']) {
    assert.deepEqual(read(text, 5), read(text, 5));
    assert.equal(new Set(SEEDS.map(seed => JSON.stringify({...read(text, seed).spec, seed: 0}))).size, SEEDS.length);
  }
});

test('ugly changes the face and nothing else', () => {
  const allowed = new Set(['features', 'uneven', 'expression', 'hair']);
  for (const text of ['', 'asian woman', 'tall black man in a suit', 'white, old, thin', 'girl with red hair dancing']) {
    for (const seed of SEEDS) {
      const plain = read(text, seed).spec, ugly = read(`${text}, ugly`, seed).spec;
      for (const key of Object.keys(plain)) if (!allowed.has(key)) assert.deepEqual(ugly[key], plain[key], `${key} for "${text}"`);
      assert.deepEqual(hairOf(ugly), hairOf(plain));
      assert.equal(ugly.features, 1.7);
    }
  }
});

test('beautiful is not lighter, thinner or younger', () => {
  for (const seed of SEEDS) {
    const plain = read('black woman', seed).spec, looks = read('beautiful black woman', seed).spec;
    for (const key of ['skin', 'weight', 'age', 'muscle', 'heightCm', 'ancestry', 'hair', 'wear', 'eyes']) assert.deepEqual(looks[key], plain[key], key);
  }
});

test('ancestry says nothing about clothes, hair or build, clothes nothing about ancestry', () => {
  for (const seed of SEEDS) {
    const [a, b, c] = ['asian man', 'black man', 'arab man'].map(t => read(t, seed).spec);
    for (const key of ['wear', 'hair', 'weight', 'muscle', 'heightCm', 'age', 'animation', 'strands']) {
      assert.deepEqual(a[key], b[key], key);
      assert.deepEqual(a[key], c[key], key);
    }
    const plain = read('woman', seed).spec;
    for (const text of ['woman in a hijab', 'woman in a kimono', 'woman in a suit', 'doctor woman']) assert.deepEqual(read(text, seed).spec.ancestry, plain.ancestry, text);
  }
});

test('skin tones of one ancestry vary and overlap with those of others', () => {
  const tones = text => Array.from({length: 200}, (_, i) => light(read(text, i + 1).spec.skin.color)).sort((a, b) => a - b);
  const [asian, black, white, arab] = ['asian', 'black', 'white', 'arab'].map(tones);
  for (const t of [asian, black, white, arab]) assert.ok(t[190] - t[10] > 20, 'wide range');
  assert.ok(black[195] > asian[4] && asian[195] > white[4] && arab[195] > white[4] && black[195] > arab[4], 'overlap');
});

test('people left open are men and women of every ancestry', () => {
  const specs = Array.from({length: 300}, (_, i) => read('', i + 1).spec);
  const men = specs.filter(man).length;
  assert.ok(men > 100 && men < 200, `${men} men`);
  for (const g of ['middle_eastern', 'asian', 'white', 'black']) assert.ok(specs.filter(p => p.ancestry[g] > .4).length > 40, g);
  assert.ok(new Set(specs.map(p => p.wear.map(w => w.id).join())).size > 120, 'many outfits');
  assert.ok(specs.every(p => p.wear.every(w => !['fantasy', 'swim'].some(s => byId(fixture.wear).get(w.id).style[0] === s))), 'no costumes');
});

test('choices switch the reading of a word or drop it', () => {
  const {chips} = read('Asia, black, ugly'), black = chips[1];
  assert.deepEqual(black.options.map(o => o.label), ['Ancestry: Black', 'Skin: black', 'Hair: black', 'Eyes: black', 'Clothes: black']);
  const pick = option => read('Asia, black, ugly', 1, {[black.id]: option});
  assert.deepEqual(pick(0).spec.ancestry, {asian: .5, black: .5});
  assert.ok(light(pick(1).spec.skin.color) < 100);
  assert.ok(pick(4).spec.wear.some(w => Object.values(w.colors).some(c => light(c) < 40)));
  for (const i of black.options.keys()) assert.equal(pick(i).chips[1].label, black.options[i].label);
  const off = pick('off');
  assert.equal(off.chips[1].chosen, 'off');
  assert.deepEqual(off.spec, read('Asia, ugly').spec);
  assert.deepEqual(read('Asia, black, ugly', 1, {[black.id]: 99, nobody: 1}).spec, read('Asia, black, ugly').spec);
});

test('chip ids survive edits elsewhere in the text', () => {
  const ids = text => read(text).chips.map(c => c.id);
  assert.deepEqual(ids('black, ugly'), ['black:1', 'ugly:1']);
  assert.ok(ids('a very tall woman, black, blue eyes, ugly').includes('black:1'));
  assert.deepEqual(ids('black, asian, black'), ['black:1', 'asian:1', 'black:2']);
});

test('adding a word leaves the rest of the person alone', () => {
  for (const seed of SEEDS) {
    const before = read('asian woman', seed).spec, after = read('asian woman, green eyes, walking', seed).spec;
    assert.deepEqual({...after, eyes: 0, animation: 0}, {...before, eyes: 0, animation: 0});
  }
});

test('known words are never taken for others', () => {
  const words = 'the best nice sofa bright red bread hat hot cat boat goat short shirt skirt shoes shows think thin thick wear year hair fair pair beard board bored';
  for (const word of words.split(' ')) assert.ok(!read(word).notes.some(n => n.text.startsWith('Read ')), word);
  for (const [typed, meant] of [['agly', 'ugly'], ['blak', 'black'], ['jeens', 'jeans'], ['hijap', 'hijab'], ['glases', 'glasses'], ['muscel', 'muscle'], ['beutiful', 'beautiful'],
    ['japenese', 'japanese'], ['yelow', 'yellow'], ['wite', 'white'], ['womman', 'woman'], ['jaket', 'jacket'], ['oragne', 'orange']]) {
    assert.ok(said(read(typed), `“${typed}” as “${meant}`), `${typed}: ${JSON.stringify(read(typed).notes)}`);
  }
});

test('every strand style named by a word exists', () => {
  for (const {strands} of [...CUTS, ...TEXTURES]) if (strands) assert.ok(STRAND_STYLES.some(s => s.id === strands), strands);
});

test('grey hair comes with age', () => {
  const grey = text => Array.from({length: 60}, (_, i) => read(text, i + 1).spec).reduce((sum, p) => sum + Math.min(...rgb(hairOf(p)?.color ?? '#000000')), 0) / 60;
  assert.ok(grey('80 years old woman') > grey('50 years old woman') + 20 && grey('50 years old woman') > grey('22 years old woman') + 5);
});

test('long texts are read quickly', () => {
  const sentence = 'Tall ugly asian man with long black hair, green eyes, a red leather jacket, blue jeans and white shoes, walking and laughing. ';
  // The best of many tries, since other programs may be running too.
  const time = text => Math.min(...Array.from({length: 40}, (_, i) => { const t = performance.now(); read(text, i); return performance.now() - t; }));
  const long = sentence.repeat(Math.ceil(100000 / sentence.length)), result = read(long);
  assertComplete(result, fixture, long);
  assert.ok(said(result, `first ${LONGEST}`));
  for (const text of [sentence, long, 'xqzw '.repeat(3000), Array.from({length: 3000}, (_, i) => `w${i.toString(36)}x`).join(' ')]) {
    const took = time(text);
    assert.ok(took < 20, `${took.toFixed(1)} ms for "${text.slice(0, 20)}"`);
  }
});

/** Random word lists: whatever is typed, somebody complete comes out. */
function babble(seed, vocabulary) {
  let s = seed * 2654435761 >>> 0;
  const next = n => { s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 >>> 0; return ((s ^ s >>> 13) >>> 0) % n; };
  const joints = [' ', ' ', ' ', ', ', ' and ', ' with ', ' no ', ' in ', '/', '. ', ' very ', ' or ', ' without ', ' not ', ' is ', '-', ' half ', ': '];
  return Array.from({length: 1 + next(14)}, () => vocabulary[next(vocabulary.length)] + joints[next(joints.length)]).join('');
}
const VOCABULARY = [
  ...fixture.wear.flatMap(w => w.keywords), ...fixture.hair.flatMap(h => h.keywords), ...fixture.anim.flatMap(a => a.keywords),
  ...('black white brown red blue green grey blonde dark light pale ugly beautiful tall short long fat thin muscular old young man woman boy person asian african european japanese '
    + 'indian brazilian latino mixed hair eyes skin beard moustache eyebrows lips clothes bald curly straight afro braids suit dress shirt shoes boots hat barefoot naked shoes boots happy sad angry '
    + 'walking dancing sitting king doctor police wizard formal casual modest traditional striped floral 180cm 70kg 45 xyzzy #ff8800 one all the a his رجل اسود شعر طويل ثوب يلبس with in wearing has').split(' ')
];

test('random words never break anything', () => {
  for (let i = 1; i <= 1500; i++) {
    const text = babble(i, VOCABULARY);
    assertComplete(read(text, i), fixture, text);
  }
});

test('random choices never break anything', () => {
  for (let i = 1; i <= 300; i++) {
    const text = babble(i, VOCABULARY), {chips} = read(text, i);
    const choices = Object.fromEntries(chips.map((c, k) => [c.id, (i + k) % 3 ? (i * 7 + k) % c.options.length : 'off']));
    assertComplete(read(text, i, choices), fixture, text);
  }
});

const built = ['wear', 'hair', 'anim'].map(kind => new URL(`../../public/data/${kind}/index.json`, import.meta.url));
test('the built catalogues', {skip: !built.every(existsSync)}, () => {
  const [wear, hair, anim] = built.map(url => JSON.parse(readFileSync(url))), real = {wear, hair, anim};
  for (let i = 1; i <= 300; i++) {
    const text = i % 3 ? babble(i, VOCABULARY) : '';
    assertComplete(read(text, i, {}, real), real, text);
  }
});

import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {describe, test} from 'node:test';
import {STRAND_STYLES} from '../../src/engine/strand-styles.js';
import {arabicForms} from '../../src/parse/arabic.js';
import {LEATHER, PALETTES, QUIET, ROBES, SMART, SPORTY, SUITS_HER} from '../../src/parse/colors.js';
import {TRAITS} from '../../src/app/faces.js';
import {understand} from '../../src/parse/index.js';
import {COMMON, SLURS} from '../../src/parse/ordinary.js';
import {AVERAGE_WEIGHT, CUTS, TEXTURES} from '../../src/parse/people.js';
import {LONGEST, Reader} from '../../src/parse/reader.js';
import * as fixture from '../fixtures/catalogue.js';

const FACES = ('surprise disgust suck squeeze open_wide happy squint grimace blow funnel grin sad pucker wink_left wink_right mouth_left mouth_right '
  + 'lips_in snarl tongue blink talk_a talk_o talk_e angry scared tired gentle').split(' ');
const EYES = ['brown', 'hazel', 'amber', 'green', 'blue', 'grey'];
const HEX = /^#[0-9a-f]{6}$/;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

const byId = list => new Map(list.map(i => [i.id, i]));
const built = kind => new URL(`../../public/data/${kind}/index.json`, import.meta.url), KINDS = ['wear', 'hair', 'anim'];
/** The catalogues of the app itself, once they are built. */
const real = KINDS.every(kind => existsSync(built(kind))) && Object.fromEntries(KINDS.map(kind => [kind, JSON.parse(readFileSync(built(kind)))]));
const sets = real ? [['the fixture', fixture, SEEDS.slice(0, 4)], ['the built catalogues', real, SEEDS.slice(4)]] : [['the fixture', fixture, SEEDS]];
const [WEAR, HAIR, ANIM] = KINDS.map(kind => byId([...real?.[kind] ?? [], ...fixture[kind]]));
const read = (text, seed = 1, choices = {}, catalogues = fixture) => understand(text, catalogues, {seed, choices});
const labels = result => result.chips.map(c => c.label).join('; ');
const garments = spec => spec.wear.map(w => ({...WEAR.get(w.id), colors: w.colors}));
const worn = (spec, slot) => garments(spec).find(w => w.slot === slot);
const slotsOf = spec => garments(spec).map(w => w.slot);
/** Whether the catalogue calls it so: "jeans", "jacket|coat". */
const called = (item, words) => Boolean(item) && RegExp(`\\b(${words})\\b`, 'i').test([item.name, ...item.keywords].join(', '));
const wears = (spec, words) => garments(spec).some(w => called(w, words));
const hairOf = (spec, kind = 'hair') => spec.hair.map(h => ({...HAIR.get(h.id), color: h.color})).find(h => h.kind === kind);
const clip = spec => ANIM.get(spec.animation);
/** The first colour a garment was given, else the one it was made in. */
const colorOf = garment => Object.values(garment.colors)[0] ?? garment.regions[0].color;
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
  ok(HEX.test(spec.skin.color) && within(spec.skin.freckles, 0, 1) && within(spec.skin.blemishes, 0, 1) && within(spec.skin.blush, 0, 1), 'skin');
  ok([spec.skin.lips, spec.skin.shadow].every(c => c === null || HEX.test(c)), 'make-up');
  ok(EYES.includes(spec.eyes.color), 'eyes');
  ok(Object.entries(spec.sculpt).every(([k, v]) => TRAITS[k] && within(v, ...TRAITS[k])), 'proportions');
  ok(Object.entries(spec.expression).every(([k, v]) => FACES.includes(k) && within(v, 0, 1)), 'expression');

  const hair = byId(catalogues.hair), wear = byId(catalogues.wear), kinds = spec.hair.map(h => hair.get(h.id)?.kind);
  ok(spec.hair.every(h => hair.has(h.id) && HEX.test(h.color)), 'hair');
  ok(new Set(kinds).size === kinds.length && kinds.includes('brows') && kinds.includes('lashes'), 'one of each kind of hair');
  ok(spec.strands === null || (STRAND_STYLES.some(s => s.id === spec.strands.style && spec.strands.length in s.lengths) && HEX.test(spec.strands.color)), 'strands');

  const slots = spec.wear.map(w => wear.get(w.id)?.slot), has = s => slots.includes(s);
  ok(slots.every(Boolean) && new Set(slots).size === slots.length, `one garment a slot, not ${slots}`);
  const legs = has('bottom') || spec.wear.some(w => wear.get(w.id).slot === 'under' && called(wear.get(w.id), 'leggings|shorts|tights'));
  const top = has('top') || spec.wear.some(w => wear.get(w.id).shirt); // some jackets bring their own
  ok(has('full') + has('suit') + has('dress') + (top && legs) === 1, `one whole outfit, not ${slots}`);
  ok(!(has('full') || has('suit') || has('dress')) || !(has('top') || has('bottom')), `nothing double, not ${slots}`);
  // Barefoot if that was asked for, in nightwear, or for a movement or role like sleeping, swimming and karate.
  ok(has('shoes') || has('full') || chips.some(c => /^(Shoes|Boots|Sneakers|Heels|Sandals).*: none/.test(c.label) || ['action', 'role'].includes(c.kind) || /p[ya]jama|pjs|night|sleepwear|bath ?robe|dressing gown/i.test(c.label)), `shoes in ${slots}`);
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
        for (const [name, catalogues, seeds] of sets) for (const seed of seeds) {
          const result = read(text, seed, {}, catalogues);
          assert.equal(labels(result), expected);
          assertComplete(result, catalogues, text);
          if (holds) assert.ok(holds(result.spec, result), `seed ${seed} with ${name}: ${holds}\n${JSON.stringify(result.spec)}`);
        }
      });
    }
  });
}

const isAsian = p => p.ancestry.asian === 1, isBlack = p => p.ancestry.black === 1, isWhite = p => p.ancestry.white === 1;
const isUgly = p => p.features === 1.7 && p.uneven === .9 && p.skin.blemishes === .7;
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
    p => isAsian(p) && light(colorOf(worn(p, 'outer'))) < 40 && light(colorOf(worn(p, 'top'))) > 220],
  ['black hair white skin blue eyes red dress', 'Hair: black; Skin: white; Eyes: blue; Dress: red', p => p.eyes.color === 'blue' && light(p.skin.color) > 190],
  ['shirt blue pants black shoes white', 'Shirt: blue; Pants: black; Shoes: white', p => light(colorOf(worn(p, 'bottom'))) < 40],
  ['blue shirt black pants white shoes', 'Shirt: blue; Pants: black; Shoes: white', p => light(colorOf(worn(p, 'shoes'))) > 220],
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
  ['black and white striped shirt', 'Shirt: black, white, striped', p => called(worn(p, 'top'), 'striped')],
  ['black/white shirt', 'Shirt: black, white'],
  ['blackhair man', 'Hair: black; Gender: man', darkHair],
  ['black, white shirt', 'Ancestry: Black; Shirt: white', isBlack]
]);

group('the person', [
  ['man', 'Gender: man', man], ['woman', 'Gender: woman', woman], ['lady', 'Gender: woman', woman],
  ['very tall and skinny', 'Height: very tall; Build: very thin', p => p.weight < -1.8], ['super skinny', 'Build: extremely thin', p => p.weight < -2.2],
  ['tall man', 'Height: tall; Gender: man', p => p.heightCm > 180],
  ['short woman with short hair', 'Height: short; Gender: woman; Hair: short', p => p.heightCm < 160],
  ['180cm 80 kg man', 'Height: 180 cm; Weight: 80 kg; Gender: man', p => p.heightCm === 180 && Math.abs(p.weight + .16) < .05],
  ['1.8 m', 'Height: 180 cm', p => p.heightCm === 180], ["5'11", 'Height: 180 cm', p => p.heightCm === 180],
  ['5 ft 11 in, 180 lbs', 'Height: 180 cm; Weight: 82 kg'], ['1m75', 'Height: 175 cm', p => p.heightCm === 175],
  ['she is 60 years old', 'Gender: woman; Age: 60', p => p.age === 60 && woman(p)],
  ['in his 60s', 'Gender: man; Age: 60s', p => p.age >= 60 && p.age < 70 && man(p)],
  ['mid-thirties woman', 'Age: mid 30s; Gender: woman', p => p.age >= 34 && p.age <= 36],
  ['sixty year old man', 'Age: 60; Gender: man', p => p.age === 60],
  ['25', 'Age: 25', p => p.age === 25],
  ['old', 'Age: old', p => p.age >= 66], ['very old', 'Age: very old', p => p.age >= 82], ['slightly old', 'Age: slightly old', p => p.age >= 54 && p.age <= 63],
  ['fat', 'Build: fat', p => p.weight > 1.6], ['a bit fat', 'Build: slightly fat', p => p.weight > .2 && p.weight < 1],
  ['muscular', 'Build: muscular', p => p.muscle > 1], ['strong man', 'Build: muscular; Gender: man', p => p.muscle > 1],
  ['a man, not tall, not fat, no beard', 'Gender: man; Height: not tall; Build: not fat; Beard: none', p => p.heightCm < 180 && p.weight < 0 && !hairOf(p, 'beard') && !p.skin.stubble],
  ['120 years old', 'Age: 120', (p, r) => p.age === 90 && said(r, 'oldest')],
  ['300 cm', 'Height: 300 cm', (p, r) => p.heightCm === 210 && said(r, '210')],
  ['androgynous', 'Gender: androgynous', p => p.gender === .5]
]);

const adult = (p, r) => p.age >= 18 && p.age <= 21 && said(r, 'adult'), young = (p, r) => p.age >= 18 && p.age <= 28 && !said(r, 'adult');
group('adults only', [
  ['10 year old kid', 'Age: young adult; Age: young adult', adult], ['a little boy', 'Person: young man', adult], ['schoolgirl', 'Person: young woman', adult], ['teenage girl', 'Age: young adult; Person: young woman', adult],
  ['baby', 'Age: young adult', adult], ['16 yo', 'Age: young adult', adult], ['طفل', 'Age: young adult', adult],
  // Said of grown-ups all the time.
  ['ولد اسيوي شعره اسود', 'Person: young man; Ancestry: Asian; Hair: black', young], ['boy', 'Person: young man', young], ['pretty girl', 'Looks: beautiful; Person: young woman', young]
]);

group('origins', [
  ['from japan', 'Ancestry: Japanese', isAsian],
  ['arab man', 'Ancestry: Arab; Gender: man', p => p.ancestry.middle_eastern === 1],
  ['nigerian woman', 'Ancestry: Nigerian; Gender: woman', isBlack],
  ['scandinavian blonde', 'Ancestry: Northern European; Hair: blonde', isWhite],
  ['south asian', 'Ancestry: South Asian', p => Object.keys(p.ancestry).length > 1], ['maori', 'Ancestry: Maori', (p, r) => said(r, 'approximate')],
  ['latino man', 'Ancestry: Latin American; Gender: man', (p, r) => Object.keys(p.ancestry).length > 1 && !r.notes.length], ['brazilian', 'Ancestry: Brazilian', (p, r) => said(r, 'many origins')],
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
  ['man with warts and moles', 'Gender: man; Skin: blemishes; Skin: blemishes', p => p.skin.blemishes > .7], ['clear skin', 'Skin: smooth', p => p.skin.blemishes === 0],
  ['ugly man with smooth skin', 'Looks: ugly; Gender: man; Skin: smooth', p => p.features === 1.7 && p.skin.blemishes === 0],
  ['wrinkled face', 'Skin: wrinkles', p => p.skin.wrinkles > .7],
  ['grey eyes', 'Eyes: grey', p => p.eyes.color === 'grey'], ['red eyes', 'Eyes: red', (p, r) => said(r, 'not red')],
  ['red lipstick', 'Lipstick: red', p => HEX.test(p.skin.lips)], ['no makeup', 'Make-up: none', p => p.skin.lips === null],
  ['not ugly', 'Looks: not ugly', p => p.features < 1.1], ['slightly ugly', 'Looks: slightly ugly', p => p.features > 1.2 && p.features < 1.5],
  ['very ugly old woman', 'Looks: very ugly; Age: old; Gender: woman', p => p.features > 1.9 && p.uneven > .95],
  ['beautiful', 'Looks: beautiful', p => p.features === .55 && p.uneven === 0 && p.skin.blemishes === 0], ['handsome', 'Looks: handsome', man],
  ['man with a big nose', 'Gender: man; Nose: big', p => p.sculpt.nose_out >= .7 && p.sculpt.nose_long >= .5 && p.weight < 1],
  ['woman with a very small nose', 'Gender: woman; Nose: very small', p => p.sculpt.nose_long < -.6], ['her nose is long and thin', 'Gender: woman; Nose: long, thin', p => p.sculpt.nose_long === .9 && p.sculpt.nose_wide === -.6],
  ['big brown eyes', 'Eyes: big; Eyes: brown', p => p.sculpt.eye_size >= .7 && p.eyes.color === 'brown'], ['not a big nose', 'Nose: not big', p => p.sculpt.nose_out < 0],
  ['square jaw, thin lips', 'Jaw: square; Lips: thin', p => p.sculpt.jaw_square === .9 && p.sculpt.lip_upper === -.8], ['elf ears', 'Ears: elf', p => p.sculpt.ear_pointed === 1],
  ['رجل بأنف كبير', 'Gender: man; Nose: big', p => p.sculpt.nose_out >= .7], ['بنت عيونها واسعة', 'Person: young woman; Eyes: big', p => p.sculpt.eye_size >= .7],
  ['big red nose', 'Nose: big; Skin: red nose', p => p.sculpt.nose_out >= .7 && p.skin.nose_red > .7 && p.weight < 1], ['man with a red nose', 'Gender: man; Skin: red nose', p => p.skin.nose_red > .7],
  ['dark circles under her eyes', 'Skin: dark circles', p => p.skin.circles > .7], ['هالات سوداء', 'Skin: dark circles', p => p.skin.circles > .7],
  ['oily skin', 'Skin: shiny', p => p.skin.shine > .5], ['dry lips', 'Skin: dry lips', p => p.skin.lip_shine < -.5],
  ['a strong man in round glasses', 'Build: muscular; Gender: man; Wearing: round glasses', p => p.muscle > .5 && worn(p, 'face')]
]);

group('hair', [
  ['long straight black hair', 'Hair: long, straight, black', p => called(hairOf(p), 'straight') && hairOf(p).length === 'long' && darkHair(p)],
  ['curly ginger hair', 'Hair: curly, ginger'], ['long blonde ponytail', 'Hair: long, blonde, ponytail', p => called(hairOf(p), 'ponytail') && hairOf(p).length === 'long'],
  ['bald', 'Hair: bald', p => !hairOf(p) && !p.strands], ['not bald', 'Hair: not bald', p => hairOf(p)], ['bald man with a white beard', 'Hair: bald; Gender: man; Beard: white', p => !hairOf(p) && light(hairOf(p, 'beard').color) > 200],
  ['black afro', 'Hair: black, afro', p => p.strands.style === 'afro' && called(hairOf(p), 'afro') && darkHair(p)],
  ['dreadlocks', 'Hair: dreadlocks', p => called(hairOf(p), 'dreadlocks') && !p.strands], ['long box braids', 'Hair: long, box braids', p => called(hairOf(p), 'box braids') && hairOf(p).length === 'long'],
  ['cornrows', 'Hair: cornrows', p => called(hairOf(p), 'cornrows')], ['twists', 'Hair: twists', p => called(hairOf(p), 'twists')],
  ['japanese girl with braids', 'Ancestry: Japanese; Person: young woman; Hair: braids', p => called(hairOf(p), 'plait')], ['black girl with braids', 'Ancestry: Black; Person: young woman; Hair: braids', p => called(hairOf(p), 'box braids')],
  ['bob', 'Hair: bob', p => called(hairOf(p), 'bob')], ['messy bun', 'Hair: messy bun', p => called(hairOf(p), 'bun')],
  ['white beard', 'Beard: white', p => man(p) && hairOf(p, 'beard')], ['brown moustache', 'Moustache: brown', p => hairOf(p, 'moustache')],
  ['stubble', 'Facial hair: stubble', p => p.skin.stubble.amount > 0 && (!hairOf(p, 'beard') || called(hairOf(p, 'beard'), 'stubble'))], ['clean shaven', 'Beard: none', p => !p.skin.stubble],
  ['thin black eyebrows', 'Eyebrows: thin, black', p => called(hairOf(p, 'brows'), 'thin')], ['bushy eyebrows', 'Eyebrows: bushy', p => called(hairOf(p, 'brows'), 'thick')],
  ['arched eyebrows', 'Eyebrows: arched'], ['long eyelashes', 'Eyelashes: long', p => called(hairOf(p, 'lashes'), 'long')],
  ['long goatee', 'Goatee: long', p => called(hairOf(p, 'beard'), 'goatee')], ['purple hair', 'Hair: purple']
]);

group('clothes', [
  ['red dress', 'Dress: red', p => rgb(colorOf(worn(p, 'dress')))[0] > 150],
  ['a man in a red dress', 'Gender: man; Dress: red', p => man(p) && worn(p, 'dress')],
  ['a woman in a suit and tie', 'Gender: woman; Wearing: suit and tie', p => worn(p, 'suit').regions.some(r => r.name === 'tie')],
  ['navy suit with a red tie', 'Suit: navy; Tie: red', p => rgb(worn(p, 'suit').colors.tie)[0] > 150],
  ['biker in a leather jacket', 'Outfit: biker; Wearing: leather jacket', p => Boolean(worn(p, 'outer')) && !worn(p, 'suit')],
  ['man in a suit and a coat', 'Gender: man; Wearing: suit; Wearing: coat', p => Boolean(worn(p, 'suit') && worn(p, 'outer'))],
  ['black suit white shirt', 'Suit: black; Shirt: white', p => light(['shirt', 'blouse', 'top'].map(r => worn(p, 'suit').colors[r]).find(Boolean)) > 220 && light(worn(p, 'suit').colors.suit) < 40],
  ['white t-shirt and grey sweatpants', 'T shirt: white; Sweatpants: grey', p => called(worn(p, 'top'), 't-shirt') && called(worn(p, 'bottom'), 'sweatpants')],
  ['leggings and pink hoodie', 'Wearing: leggings; Hoodie: pink', p => wears(p, 'leggings') && called(worn(p, 'top'), 'hoodie')],
  ['brown leather jacket', 'Leather jacket: brown', p => called(worn(p, 'outer'), 'leather jacket')],
  ['black abaya and white hijab', 'Abaya: black; Hijab: white', p => called(worn(p, 'dress'), 'abaya') && called(worn(p, 'scarf'), 'hijab')],
  ['white thobe and red ghutra', 'Thobe: white; Ghutra: red', p => called(worn(p, 'dress'), 'thobe') && called(worn(p, 'scarf'), 'ghutra')],
  ['sunglasses and a black cap', 'Wearing: sunglasses; Cap: black', p => called(worn(p, 'face'), 'sunglasses') && called(worn(p, 'head'), 'cap')],
  ['no beard, without glasses', 'Beard: none; Glasses: none', p => !worn(p, 'face')], ['without hat and glasses', 'Hat: none; Glasses: none'],
  ['no hat and red shoes', 'Hat: none; Shoes: red', p => !worn(p, 'head')], ['barefoot', 'Shoes: none', p => !worn(p, 'shoes')],
  ['naked', '', (p, r) => said(r, 'always wear clothes')], ['shirtless man', 'Gender: man', (p, r) => said(r, 'always wear clothes')],
  ['polka dot dress', 'Dress: dotted', (p, r) => worn(p, 'dress') && said(r, 'not in the wardrobe yet')], ['golden crown', 'Crown: gold', (p, r) => worn(p, 'head')?.id === 'crown' || said(r, 'not in the wardrobe yet')], ['gold necklace', 'Necklace: gold', (p, r) => said(r, 'not in the wardrobe yet')],
  ['jacket, coat', 'Wearing: jacket; Wearing: coat'], ['jeens, blue shrit and glases', 'Wearing: jeans; Shirt: blue; Wearing: glasses', p => worn(p, 'face')],
  ['sporty woman', 'Style: sporty; Gender: woman', p => garments(p).every(w => w.style.includes('sport') || called(w, 'gym|track|sports?|training'))],
  ['formal', 'Style: formal', p => !wears(p, 'jeans|t-shirt|shorts|sneakers|trainers|hoodie|cargo')],
  ['wedding dress', 'Wearing: wedding dress', p => light(colorOf(worn(p, 'dress'))) > 220], ['old lady w glasses n hat', 'Age: old; Gender: woman; Wearing: glasses; Wearing: hat', (p, r) => worn(p, 'face') && !r.notes.length],
  ['arab dress', 'Dress: Arab', p => called(worn(p, 'dress'), 'thobe')], ['chinese dress', 'Dress: Chinese', (p, r) => said(r, 'not in the wardrobe yet')], ['bikini', 'Wearing: bikini', (p, r) => said(r, 'nearest')],
  ['tall ugly red dress', 'Height: tall; Looks: ugly; Dress: red', isUgly], ['an ugly red dress', 'Dress: red', p => p.features < 1.2],
  ['indian man in traditional clothes', 'Ancestry: Indian; Gender: man; Clothes: traditional', p => wears(p, 'shalwar kameez') && !called(worn(p, 'shoes'), 'viking')]
]);

const dressed = words => p => wears(p, words);
group('roles', [
  ['police officer', 'Outfit: police officer', dressed('police')], ['doctor', 'Outfit: doctor', dressed('doctor')], ['nurse', 'Outfit: nurse', dressed('nurse')],
  ['chef cooking', 'Outfit: chef; Action: cooking', p => wears(p, 'chef') && called(clip(p), 'cooking')],
  ['businessman', 'Outfit: businessman', p => man(p) && worn(p, 'suit').style.includes('formal')], ['businesswoman', 'Outfit: businesswoman', p => woman(p) && worn(p, 'suit')],
  ['wizard with a long white beard', 'Outfit: wizard; Beard: long, white', dressed('wizard robe')], ['princess', 'Outfit: princess', p => woman(p) && wears(p, 'gown')],
  ['king', 'Outfit: king', man], ['firefighter', 'Outfit: firefighter', p => wears(p, 'fire suit') && wears(p, 'fire helmet')], ['soldier', 'Outfit: soldier', dressed('army')],
  ['superhero flying', 'Outfit: superhero; Action: flying', p => wears(p, 'hero suit') && called(clip(p), 'flying')], ['police uniform', 'Outfit: police', dressed('police')],
  ['wizard with a long white beard', 'Outfit: wizard; Beard: long, white', p => !wears(p, 'hood')], ['zombie', 'Outfit: zombie', p => p.wear.length < 5], ['japanese samurai', 'Ancestry: Japanese; Outfit: samurai', dressed('kimono')],
  ['samurai in a red kimono', 'Outfit: samurai; Kimono: red', p => rgb(colorOf(garments(p).find(w => called(w, 'kimono'))))[0] > 150], ['cowboy', 'Outfit: cowboy', p => called(worn(p, 'bottom'), 'jeans')], ['bride', 'Outfit: bride', p => light(colorOf(worn(p, 'dress'))) > 220],
  ['astronaut without helmet', 'Outfit: astronaut; Helmet: none', dressed('space suit')], ['viking warrior', 'Outfit: viking; Outfit: warrior', dressed('viking tunic')]
]);

group('what was asked for comes before the clothes of a role', [
  ['a bouncer in a black suit', 'Outfit: bouncer; Suit: black', p => worn(p, 'suit')?.style.includes('formal')],
  ['opera singer in a black gown', 'Outfit: opera singer; Gown: black', p => wears(p, 'gown')], ['a cowboy in a tuxedo', 'Outfit: cowboy; Wearing: tuxedo', p => called(worn(p, 'suit'), 'tuxedo')],
  ['a chef in a suit', 'Outfit: chef; Wearing: suit', p => worn(p, 'suit')?.style.includes('formal')], ['an astronaut in a suit', 'Outfit: astronaut', dressed('space suit')],
  ['a nurse in jeans', 'Outfit: nurse; Wearing: jeans', p => wears(p, 'jeans')], ['a soldier with black boots', 'Outfit: soldier; Boots: black', dressed('army')],
  ['a hiker with boots', 'Outfit: hiker; Wearing: boots', p => called(worn(p, 'shoes'), 'boots')], ['a student in a school uniform', 'Outfit: student; Outfit: school uniform', p => called(worn(p, 'top'), 'white shirt|shirt')],
  ['a rapper in a white tracksuit', 'Outfit: rapper; Tracksuit: white', p => called(worn(p, 'bottom'), 'track pants|tracksuit bottoms') && colorOf(worn(p, 'bottom')) === '#f2f0ea'],
  ['a dancer in a golden sari', 'Outfit: dancer; Sari: gold', p => Boolean(worn(p, 'dress') || worn(p, 'suit'))],
  ['فلاح بجلابية زرقاء', 'Outfit: farmer; Galabeya: blue', p => Boolean(worn(p, 'dress'))], ['a woman in a niqab', 'Gender: woman; Wearing: niqab', p => called(worn(p, 'dress'), 'abaya')],
  ['short fat king', 'Height: short; Build: fat; Outfit: king', p => called(worn(p, 'dress'), 'monk robe')], ['grandma in slippers and a robe', 'Person: grandmother; Wearing: slippers; Wearing: robe', p => !wears(p, 'wizard')],
  ['man in pyjamas', 'Gender: man; Wearing: pyjamas', (p, r) => !worn(p, 'shoes') && !said(r, 'wardrobe')], ['a frightened woman in a nightgown', 'Mood: scared; Gender: woman; Wearing: nightgown', p => worn(p, 'dress') && !worn(p, 'shoes')],
  ['a businessman in a leather jacket', 'Outfit: businessman; Wearing: leather jacket', p => !worn(p, 'suit') && called(worn(p, 'outer'), 'leather jacket')], ['a boss in a coat', 'Outfit: boss; Wearing: coat', p => Boolean(worn(p, 'outer'))],
  ['a street sweeper in a high-visibility vest', 'Outfit: street sweeper; Wearing: high-visibility vest', (p, r) => wears(p, 'high-visibility vest') || said(r, 'not in the wardrobe')],
  ['a businesswoman in a grey skirt suit', 'Outfit: businesswoman; Skirt suit: grey', p => colorOf(worn(p, 'suit')) === '#84878c'], ['a violinist in a tuxedo', 'Outfit: violinist; Wearing: tuxedo', p => !worn(p, 'outer') && light(colorOf(worn(p, 'shoes'))) < 70],
  ['a woman in a long orange dress and a headscarf', 'Gender: woman; Dress: long, orange; Wearing: headscarf', p => colorOf(worn(p, 'dress')) === '#d5692a' && called(worn(p, 'dress'), 'maxi dress|long dress') && worn(p, 'scarf')],
  ['a clown at a birthday party', 'Outfit: clown; Outfit: birthday party', (p, r) => !said(r, 'one outfit at a time')],
  ['a woman in a red suit', 'Gender: woman; Suit: red', p => !worn(p, 'suit').style.includes('fantasy')], ['a jazz musician in a black suit', 'Outfit: jazz musician; Suit: black', p => !called(worn(p, 'shoes'), 'sneakers')],
  ['a sailor in a blue sweater', 'Outfit: sailor; Sweater: blue', p => Boolean(worn(p, 'top') ?? worn(p, 'full'))]
]);

group('mood and movement', [
  ['happy', 'Mood: happy', p => p.expression.happy > .8], ['very sad old man', 'Mood: very sad; Age: old; Gender: man', p => p.expression.sad === 1 && called(clip(p), 'idle')],
  ['angry', 'Mood: angry', p => p.expression.angry > .9], ['surprised', 'Mood: surprised', p => p.expression.surprise > .8], ['scared', 'Mood: scared', p => p.expression.scared > .8],
  ['tired', 'Mood: tired', p => p.expression.tired > .8], ['not happy', 'Mood: not happy', p => !p.expression.happy],
  ['walking', 'Action: walking', p => called(clip(p), 'walk|walking')], ['dancing happily', 'Action: dancing; Mood: happy', p => clip(p).category === 'dance'],
  ['sitting on a chair', 'Action: sitting on a chair', p => clip(p).category === 'sit' && clip(p).ground === 'chair'], ['sitting on the floor', 'Action: sitting on the floor', p => clip(p).category === 'sit' && clip(p).ground === 'floor'],
  ['waving', 'Action: waving', p => called(clip(p), 'waving')], ['running', 'Action: running', p => called(clip(p), 'running|run')],
  ['talking on the phone', 'Action: talking on the phone', p => called(clip(p), 'phone call')], ['playing guitar', 'Action: playing guitar', p => called(clip(p), 'guitar')],
  ['standing with arms crossed', 'Action: standing; Action: arms crossed', (p, r) => called(clip(p), 'arms crossed') && !r.notes.length],
  ['playing piano', 'Action: playing piano', (p, r) => clip(p).category === 'idle' && said(r, 'movement yet')], ['person', '', p => clip(p).category === 'idle']
]);

group('people who do what they are known for', [
  ['a flamenco dancer', 'Outfit: flamenco dancer', p => called(clip(p), 'dance')], ['a hip hop dancer', 'Outfit: hip hop dancer', p => called(clip(p), 'street dance')], ['a dancer, sitting', 'Outfit: dancer; Action: sitting', p => !called(clip(p), 'dance')],
  ['heavy metal drummer', 'Outfit: heavy metal; Outfit: drummer', (p, r) => p.weight < .5 && !said(r, 'one outfit')], ['a sad singer', 'Mood: sad; Outfit: singer', p => called(clip(p), 'singing')],
  ['Santa Claus', 'Outfit: santa claus', p => p.weight > 1], ['a man falling asleep', 'Gender: man; Action: falling asleep', p => called(clip(p), 'sleeping')], ['Queen Victoria', 'Outfit: queen; Gender: woman', (p, r) => !said(r, 'read “')],
  ['train conductor', 'Outfit: train conductor', (p, r) => !said(r, 'cannot be seen')], ['a waitress serving coffee', 'Outfit: waitress; Action: serving coffee', (p, r) => !said(r, 'read “')], ['lesbain', '', (p, r) => said(r, 'not understood')],
  ['a judge writing, sitting on a chair', 'Outfit: judge; Action: writing; Action: sitting on a chair', (p, r) => called(clip(p), 'writing') && !said(r, 'one movement')], ['a football coach shouting', 'Outfit: football coach; Mood: shouting', p => !called(clip(p), 'football')],
  ['a boxer in training, punching', 'Outfit: boxer; Action: punching', p => called(clip(p), 'punch|boxing|fighting')], ['a clown juggling', 'Outfit: clown; Action: juggling', (p, r) => said(r, 'movement yet')],
  ['a carpenter in a checked shirt', 'Outfit: carpenter; Shirt: checked', p => p.wear.some(w => w.id === 'rb_shirt_flannel')], ['a girl with pigtails', 'Person: young woman; Hair: pigtails', (p, r) => said(r, 'no “pigtails” hairstyle yet')],
  ['a nurse shaking his head', 'Outfit: nurse; Action: shaking his head', p => p.gender === 1], ['a judge crossing her arms', 'Outfit: judge; Action: crossing her arms', p => p.gender === 0],
  ['a rock singer', 'Outfit: rock singer', p => wears(p, 'leather jacket')],
  ['a drunk man walking', 'Action: drunk; Gender: man; Action: walking', (p, r) => !r.notes.length && clip(p).category === 'walk'],
  ['a butcher chopping meat', 'Outfit: butcher; Action: chopping meat', p => clip(p).id.startsWith('work')],
  ['a man in a sweater vest', 'Gender: man; Wearing: sweater vest', (p, r) => said(r, '“sweater vest” is not in the wardrobe yet') && !worn(p, 'outer')],
  ['a man in a colourful shirt', 'Gender: man; Shirt: colourful', (p, r) => !r.notes.length],
  ['a singer in a red jumpsuit', 'Outfit: singer; Jumpsuit: red', p => !wears(p, 'dungarees')],
  ['a mechanic lying on the ground', 'Outfit: mechanic; Action: lying on the ground', p => worn(p, 'shoes') || worn(p, 'full')],
  ['a basketball player dunking', 'Outfit: basketball player; Action: dunking', p => !/dance/.test(p.animation)],
  ['a referee pointing', 'Outfit: referee; Action: pointing', (p, r) => !r.notes.length],
  ['a Finnish man in a sauna', 'Ancestry: Finnish; Gender: man', (p, r) => !r.notes.length],
  ['a woman in a knee-length black skirt', 'Gender: woman; Skirt: knee length, black', p => !called(worn(p, 'bottom'), 'long skirt')],
  ['a waiter in a black vest', 'Outfit: waiter; Vest: black', p => called(worn(p, 'top') ?? worn(p, 'outer'), 'waistcoat')],
  ['a woman looking at her phone', 'Gender: woman; Action: looking at her phone', p => /text/.test(p.animation)],
  ['chab 3am yerkod b short aswad', 'Age: young; Action: running; Shorts: black', p => called(worn(p, 'bottom'), 'shorts')],
  ['sit 3am tetbokh', 'Gender: woman; Action: cooking', p => !/^(idle|sit)/.test(p.animation)],
  ['a cook stirring a pot', 'Outfit: cook; Action: stirring a pot', p => !p.animation.startsWith('idle')],
  ['a lost tourist looking around', 'Action: looking around; Outfit: tourist; Action: looking around', p => real ? !/^thinking/.test(p.animation) : true],
  ['a bus driver sitting and waiting', 'Outfit: bus driver; Action: sitting; Action: waiting', p => p.animation.startsWith('sit')],
  ['a woman standing and crying', 'Gender: woman; Action: standing; Mood: crying', p => !real || p.animation === 'cry'],
  ['أستاذة تشرح', 'Outfit: teacher; Action: talking', p => p.gender === 0], ['نادلة تبتسم', 'Outfit: waiter; Mood: smiling', p => p.gender === 0],
  ['جدي جالس على الكرسي', 'Person: grandfather; Action: sitting on a chair', p => p.gender === 1 && p.age >= 66],
  ['رجل جدي', 'Gender: man; Mood: serious'], ['أبي يمشي', 'Person: man; Action: walking', p => p.gender === 1 && p.age >= 36],
  ['a man in a red hoodie running from the police', 'Gender: man; Hoodie: red; Action: running', p => !p.wear.some(w => /police/.test(w.id))],
  ['a woman with red curls', 'Gender: woman; Hair: red, curls', p => p.hair[0].id.startsWith('curls')],
  ['a girl with long blonde waves', 'Person: young woman; Hair: long, blonde, wavy'],
  ['a woman in red waves', 'Gender: woman; Clothes: red; Action: waving'],
  ['a man doing bicep curls', 'Gender: man; Action: lifting weights'],
  ['a runner stretching', 'Outfit: runner; Action: stretching', (p, r) => said(r, 'movement yet')],
  ['a retired general saluting', 'Age: old; Outfit: army officer; Action: saluting'],
  ['a Kenyan runner crossing the finish line happily', 'Ancestry: Kenyan; Outfit: runner; Action: crossing the finish line; Mood: happy', p => called(clip(p), 'run|jog')],
  ['a woman crossing the street', 'Gender: woman; Action: crossing the street', p => called(clip(p), 'walk')],
  ['a gardener watering the plants', 'Outfit: gardener; Action: watering the plants'],
  ['a goalkeeper diving for the ball', 'Outfit: goalkeeper; Action: diving for the ball', (p, r) => said(r, 'movement yet')],
  ['a queen waving to the crowd', 'Outfit: queen; Action: waving', (p, r) => !said(r, 'One person')],
  ['a woman boxing in a sports bra', 'Gender: woman; Action: boxing; Wearing: sports bra', (p, r) => wears(p, 'tank top') && said(r, 'nearest')],
  ['a general manager', 'Outfit: manager'],
  ['an old man shaking his fist', 'Age: old; Gender: man; Mood: angry', p => p.animation === 'angry'],
  ['طباخ يقطع الخضار', 'Outfit: chef; Action: cutting vegetables', (p, r) => called(clip(p), 'cook') && !said(r, 'Not understood')],
  ['رجل يقطع الشارع', 'Gender: man; Action: crossing the street', p => called(clip(p), 'walk')], ['امرأة تلعب كرة السلة', 'Gender: woman; Action: playing basketball', p => p.gender === 0], ['رجل أعمال يصافح', 'Outfit: businessman; Action: shaking hands', (p, r) => said(r, 'movement')],
  ['bint 3am te2ra kteb', 'Person: young woman; Action: reading a book', p => called(clip(p), 'read') && !wears(p, 'pilot')], ['ra2is', 'Outfit: manager', p => called(clip(p), 'idle')],
  ['فتاة محجبة تلتقط صورة', 'Person: young woman; Wearing: hijab; Action: taking a photo', (p, r) => !said(r, 'Not understood')],
  ['صورة رجل يضحك', 'Gender: man; Mood: laughing', (p, r) => !said(r, 'Not understood')],
  ['doktora 3am tod7ak', 'Outfit: doctor; Mood: laughing', p => p.gender === 0],
  ['a boxer throwing a punch', 'Outfit: boxer; Action: throwing a punch', p => p.animation.startsWith('punch')],
  ['a grandmother knitting in a chair', 'Person: grandmother; Action: knitting; Action: sitting', (p, r) => /^sit/.test(p.animation) && said(r, 'movement yet')],
  ['a man shaking hands', 'Gender: man; Action: shaking hands', (p, r) => said(r, 'movement yet')],
  ['a karate teacher bowing', 'Outfit: karate teacher; Action: bowing', (p, r) => !said(r, 'one outfit')],
  ['a man in a leather jacket', 'Gender: man; Wearing: leather jacket', p => [undefined, ...LEATHER].includes(worn(p, 'outer').colors?.jacket ?? p.wear.find(w => /leather/.test(w.id))?.colors.jacket)]
]);

group('Arabic', [
  ['رجل اسود طويل بشعر مجعد وعيون زرقاء', 'Gender: man; Ancestry: Black; Height: tall; Hair: curly; Eyes: blue', p => man(p) && isBlack(p) && p.eyes.color === 'blue'],
  ['امرأة جميلة طويلة شعرها اسود طويل وعيونها خضراء', 'Gender: woman; Looks: beautiful; Height: tall; Hair: black, long; Eyes: green', p => woman(p) && darkHair(p)],
  ['رجل عجوز قبيح', 'Person: grandfather; Looks: ugly', p => p.age > 65 && isUgly(p)],
  ['رجل ابيض سمين اصلع بلحية بيضاء', 'Gender: man; Ancestry: White; Build: fat; Hair: bald; Beard: white', p => isWhite(p) && p.weight > 1.6 && !hairOf(p)],
  ['حجاب ابيض وعباية سوداء', 'Hijab: white; Abaya: black', p => called(worn(p, 'scarf'), 'hijab') && called(worn(p, 'dress'), 'abaya')],
  ['شاب نحيف يلبس ثوب ابيض وغترة', 'Age: young; Build: thin; Thobe: white; Wearing: shmagh', p => p.age < 30 && called(worn(p, 'scarf'), 'ghutra')],
  ['رجل قصير عمره ٤٥ سنة', 'Gender: man; Height: short; Age: 45', p => p.age === 45]
]);

group('whole sentences', [
  ['Tall, slim Japanese man in his late 40s with short grey hair, round glasses and a navy suit, standing with arms crossed.',
    'Height: tall; Build: slim; Ancestry: Japanese; Gender: man; Age: late 40s; Hair: short, grey; Wearing: round glasses; Suit: navy; Action: standing; Action: arms crossed',
    p => isAsian(p) && p.age >= 47 && p.age <= 49 && worn(p, 'face') && worn(p, 'suit')],
  ['I would like to see a very old and very ugly woman with long white hair, a big nose, wrinkles and a black dress please',
    'Age: very old; Looks: very ugly; Gender: woman; Hair: long, white; Nose: big; Skin: wrinkles; Dress: black', (p, r) => p.age >= 82 && p.sculpt.nose_out >= .7 && !said(r, 'not understood')],
  ['can you make me a short fat white guy with a red beard, plaid shirt, jeans and brown boots who is laughing',
    'Height: short; Build: fat; Ancestry: White; Gender: man; Beard: red; Shirt: checked; Wearing: jeans; Boots: brown; Mood: laughing', p => isWhite(p) && p.expression.happy === 1],
  ['half german half nigerian girl with curly hair and green eyes in a yellow summer dress',
    'Ancestry: half German; Ancestry: half Nigerian; Person: young woman; Hair: curly; Eyes: green; Summer dress: yellow', p => p.ancestry.white === .5 && called(worn(p, 'dress'), 'summer dress')],
  ['a young arab woman wearing a black abaya and white hijab, smiling', 'Age: young; Ancestry: Arab; Gender: woman; Abaya: black; Hijab: white; Mood: smiling', p => p.expression.happy > .5],
  ['a tall dark haired man with a big nose wearing an ugly old sweater', 'Height: tall; Hair: dark; Gender: man; Nose: big; Wearing: sweater', p => p.features < 1.2 && p.age < 66],
  ['fat ugly black woman', 'Build: fat; Looks: ugly; Ancestry: Black; Gender: woman', p => isBlack(p) && isUgly(p) && p.weight > 1.6]
]);

group('words that say nothing, words that disagree', [
  ['', ''], ['   ', ''], ['?!.,;///---', ''], ['123456789', ''], ['🙂🙂', ''], ['qwrtz plokm', '', (p, r) => said(r, 'not understood: “qwrtz”, “plokm”')],
  ['stupid idiot', '', (p, r) => said(r, 'not understood')],
  ['old young', 'Age: old; Age: young', (p, r) => p.age < 30 && said(r, 'do not go together')], ['tall short man', 'Height: tall; Height: short; Gender: man', p => p.heightCm < 172],
  ['man woman', 'Gender: man; Gender: woman', (p, r) => man(p) && said(r, 'one person at a time')], ['fat thin', 'Build: fat; Build: thin', p => p.weight < -1],
  ['bald with long hair', 'Hair: bald; Hair: long', p => hairOf(p)], ['ugly beautiful', 'Looks: ugly; Looks: beautiful', p => p.features === .55], ['family of four', '', (p, r) => said(r, 'one person')]
]);

/** Lines "what is typed -> its chips | its notes", everything the parser has been read through for. */
const TYPED = readFileSync(new URL('../fixtures/prompts.txt', import.meta.url), 'utf8').split('\n').filter(line => line.includes(' -> '));
const ON_WORDS = /^(Read |Not understood|Not possible yet|Everyone here|People here always|Clothes here have no brand|One person at|A word here)|cannot be seen/;

describe('words as people type them', () => {
  for (const [name, catalogues, [seed]] of sets) test(`${TYPED.length} prompts with ${name}`, () => {
    for (const line of TYPED) {
      const text = line.slice(0, line.indexOf(' -> ')), result = read(text, seed, {}, catalogues);
      const notes = result.notes.map(n => n.text).filter(note => ON_WORDS.test(note)).join(' ');
      assert.equal(`${text} -> ${labels(result)}${notes && ` | ${notes}`}`, line);
      assertComplete(result, catalogues, text);
    }
  });
});

/** The same words for many people. */
const crowd = (text, count = 40) => Array.from({length: count}, (_, i) => read(text, 100 + i, {}, real || fixture).spec);
const share = (list, holds) => list.filter(holds).length / list.length;
const everyone = (texts, ...rules) => {
  for (const text of texts) for (const spec of crowd(text, 16)) for (const holds of rules) assert.ok(holds(spec), `${text}: ${garments(spec).map(w => w.name).join(', ')}\n${holds}`);
};

test('clothes that people chose themselves go together', () => {
  const plain = ['', 'man', 'woman', 'young man', 'old woman', 'man with a purple shirt', 'woman in a skirt', 'man in boots', 'blue jeans', 'red sweater', 'man in shorts'];
  const gym = 'gym shorts|basketball shorts|track pants|leggings', dressy = 'tie|dress shoes|oxfords?|heels|knee boots';
  everyone(plain, p => !(wears(p, gym) && wears(p, dressy)), p => !(wears(p, 'knee boots') && called(worn(p, 'bottom'), 'shorts|jeans|trousers')),
    p => !wears(p, 'costume|kimono|wizard robe|space suit|police|uniform|hero suit|viking'));
  everyone(['suit', 'man in a suit', 'woman in a grey suit', 'businessman', 'groom', 'lawyer', 'man with tie'], p => !wears(p, 'sneakers|trainers|sandals|flip flops|cap|hoodie'));
  everyone(['pyjamas', 'woman in pyjamas', 'man in bathrobe'], p => !worn(p, 'shoes'));
  everyone(['woman in kimono', 'arab man in thobe'], p => !wears(p, 'boots|sneakers|trainers'));
  everyone(['basketball shorts', 'man running', 'woman jogging', 'gym shorts and purple top', 'basketball player', 'gym girl'], p => !wears(p, 'tie|dress shoes|leather shoes|boots|jeans') && called(worn(p, 'shoes'), 'sneakers|trainers|running shoes'));
});

test('one thing on the head', () => {
  everyone(['hoodie and cap', 'hijab and hat', 'cap and beanie', 'wizard with a cap', 'keffiyeh and hat', 'helmet and hijab', 'hooded robe and a hat'], p => garments(p).filter(w =>
    w.slot === 'head' || w.slot === 'scarf' || w.keywords.some(k => /\bhood up\b/.test(k))).length === 1);
});

test('nobody described looks like people in the street', () => {
  for (const text of ['', 'man', 'woman', 'asian man', 'black woman', 'white man with jeans', 'arab woman']) {
    const people = crowd(text, 120), mean = key => people.reduce((sum, p) => sum + p[key], 0) / people.length;
    assert.ok(share(people, p => p.age >= 20 && p.age <= 45) > .8, `${text}: ages`);
    assert.ok(Math.abs(mean('weight') - AVERAGE_WEIGHT) < .2 && share(people, p => Math.abs(p.weight - AVERAGE_WEIGHT) < .8) > .85, `${text}: weight ${mean('weight')}`);
    assert.ok(mean('muscle') < .35 && share(people, p => p.muscle < .5) > .9, `${text}: muscle`);
    for (const [gender, usual] of [[1, 175], [0, 163]]) {
      const some = people.filter(p => p.gender === gender);
      if (some.length > 40) assert.ok(share(some, p => Math.abs(p.heightCm - usual) < 14) > .8, `${text}: height`);
    }
  }
});

test('hair nobody described follows the ancestry, loosely', () => {
  const texture = (text, ...kinds) => share(crowd(text, 100), p => kinds.includes(hairOf(p)?.texture));
  for (const who of ['black man', 'black woman']) {
    assert.ok(texture(who, 'coily', 'curly') > .7, who);
    assert.ok(texture(who, 'straight', 'wavy') > .03, who);
  }
  for (const who of ['white man', 'asian woman', 'arab man', 'indian woman']) assert.ok(texture(who, 'straight', 'wavy') > .6 && texture(who, 'coily') < .12, who);
  assert.ok(texture('white woman', 'curly', 'coily') > .05);
  const fair = text => share(crowd(text, 100), p => light(hairOf(p)?.color ?? '#000000') > 90);
  assert.ok(fair('young white woman') > .15 && fair('young asian woman') < .03 && fair('young black woman') < .03);
});

test('hair that was described wins', () => {
  everyone(['asian man with an afro', 'white woman with afro', 'arab man afro'], p => called(hairOf(p), 'afro'));
  everyone(['black woman with long straight hair', 'black man straight hair'], p => hairOf(p).texture === 'straight');
  everyone(['black man with blonde hair', 'asian woman blonde', 'indian man, hair blond'], p => light(hairOf(p).color) > 110);
  everyone(['white man with cornrows', 'asian man with cornrows'], p => called(hairOf(p), 'cornrows'));
});

/** What the chosen clip must be called. */
const MOVES = {
  walking: 'walk', running: 'run', jogging: 'jog', dancing: 'dance', 'salsa dancing': 'dance', 'hip hop dancing': 'street dance', breakdancing: 'street dance', sitting: 'sit', 'sitting on a chair': 'chair',
  'sitting on the floor': 'floor', waving: 'wave', talking: 'talk', 'on the phone': 'phone', texting: 'texting', clapping: 'clap', cheering: 'cheering', celebrating: 'celebrat(e|ing)|cheer(ing)?', jumping: 'jump', fighting: 'fight',
  punching: 'punch', boxing: 'punch', kicking: 'kick', sleeping: 'sleep', 'lying down': 'lying|sleep', crouching: 'crouch', kneeling: 'kneel', exercising: 'exercise', 'push ups': 'push ups?', yoga: 'yoga|meditate',
  swimming: 'swim(ming)?', climbing: 'climb', throwing: 'throw', golf: 'golf', fishing: 'fishing', 'playing football': 'kick', backflip: 'backflip', 'playing guitar': 'guitar', 'playing drums': 'drums', singing: 'sing',
  drinking: 'drink', eating: 'eat', reading: 'study|homework|reading|writing', typing: 'typing|desk|writing', working: 'work', driving: 'driv(e|ing)', cooking: 'cooking|work', hammering: 'hammer', 'chopping wood': 'chop|wood', digging: 'dig(ging)?',
  'sword fighting': 'sword', bowing: 'bow', archery: 'archery', saluting: 'salute', nodding: 'nod', praying: 'pray', 'arms crossed': 'arms crossed|crossed arms', 'hands on hips': 'hands? on (the )?hips?',
  'looking around': 'look(ing)? around', yawning: 'yawn', sneaking: 'sneak', drunk: 'drunk', 'zombie walk': 'zombie', flying: 'fly(ing)?', pushing: 'push', 'carrying a box': 'carry(ing)?', knocking: 'knock',
  'casting a spell': 'spell', crying: 'cry', angry: 'angry', meditating: 'meditat(e|ing)', catwalk: 'catwalk|runway'
};

test(`${Object.keys(MOVES).length} words for movements find their clip`, () => {
  for (const [text, words] of Object.entries(MOVES)) for (const spec of crowd(text, 6)) assert.ok(called(clip(spec), words), `${text}: ${spec.animation}`);
});

test('dancing is a dance, and not always the same', () => {
  const chosen = ['dancing', 'woman dancing', 'رجل يرقص', 'ballet dancer dancing'].map(text => new Set(crowd(text, 20).map(p => p.animation)));
  for (const clips of chosen) {
    assert.ok([...clips].every(id => called(ANIM.get(id), 'dance') && !called(ANIM.get(id), 'moonwalk')), [...clips].join());
    assert.ok(clips.size > 1);
  }
});

test('garments are found by what the catalogue calls them', () => {
  const plain = {kind: 'mesh', fits: 'fit', gender: 'any', keywords: [], regions: [{name: 'main', color: '#6a4a32'}], hide: 'none', style: ['casual'], origin: '', credit: ''};
  everyone(['man with cowboy hat', 'woman, straw hat'], p => called(worn(p, 'head'), 'fedora|panama|brim|bucket hat|cowboy hat|straw hat'), p => !called(worn(p, 'head'), 'top hat|cap|beanie'));
  everyone(['man with cowboy hat'], p => called(worn(p, 'bottom'), 'jeans') && called(worn(p, 'shoes'), 'boots'));
  const bare = {...fixture, wear: fixture.wear.filter(w => !w.keywords.some(k => /cowboy hat|crown|cape|cloak/.test(k)))};
  const more = {...bare, wear: [...bare.wear,
    {...plain, id: 'x1', name: 'Stetson', slot: 'head', keywords: ['cowboy hat', 'western hat']}, {...plain, id: 'x2', name: 'Crown', slot: 'head', keywords: ['crown', 'king', 'queen', 'royal'], style: ['fantasy']},
    {...plain, id: 'x3', name: 'Cape', slot: 'outer', keywords: ['cape', 'cloak', 'king', 'superhero', 'vampire'], style: ['fantasy']}
  ]};
  const ids = (text, catalogues, seed) => read(text, seed, {}, catalogues).spec.wear.map(w => w.id);
  for (const seed of SEEDS) {
    assert.ok(ids('man with cowboy hat', more, seed).includes('x1'));
    assert.ok(ids('woman with a golden crown', more, seed).includes('x2'));
    assert.ok(ids('king', more, seed).includes('x2'), 'a crown for the king');
    assert.ok(ids('red cape', more, seed).includes('x3'));
    assert.ok(said(read('golden crown', seed, {}, bare), '“crown” is not in the wardrobe yet'));
    assert.ok(!said(read('golden crown', seed, {}, more), 'not in the wardrobe'));
    for (const text of ['man', 'woman in jeans', '']) assert.ok(!ids(text, more, seed).some(id => /^x[23]$/.test(id)), 'crowns and capes wait to be asked for');
  }
});

test('roles without an outfit are put together sensibly and say so', () => {
  const without = {...fixture, wear: fixture.wear.filter(w => !w.keywords.some(k => /pirate|\bking\b|knight|ninja|vampire|zombie|robot/.test(k)))};
  for (const role of ['pirate', 'king', 'knight', 'ninja', 'vampire', 'robot']) for (const seed of SEEDS) {
    const result = read(role, seed, {}, without);
    assert.ok(said(result, `no ${role} outfit in the wardrobe yet`) && said(result, 'put together from other clothes'), role);
    assert.ok(!wears(result.spec, 'rain boots|wellies|rubber boots|sneakers|t-shirt|jeans'), `${role}: ${garments(result.spec).map(w => w.name)}`);
  }
  for (const spec of crowd('pirate')) {
    const [r, g] = rgb(colorOf(worn(spec, 'shoes')));
    assert.ok(r - g < 60, 'no red boots');
  }
  for (const spec of crowd('ninja')) assert.ok(garments(spec).filter(w => ['top', 'bottom', 'full', 'suit', 'dress'].includes(w.slot)).every(w => light(colorOf(w)) < 80), 'ninjas wear black');
});

test('notes are only there when they help', () => {
  for (const text of ['girl', 'boy', 'red hair', 'tall man, blue jeans', 'رجل طويل', 'woman, no hat', 'doctor', 'woman dancing']) assert.deepEqual(read(text).notes, [], text);
  assert.ok(said(read('kid'), 'adult') && said(read('nike shoes'), 'no brand names') && said(read('like messi'), 'made up'));
});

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

const allBut = (spec, keys) => Object.fromEntries(Object.entries(spec).filter(([key]) => !keys.includes(key)));
/** Everything but the face, the eyebrows and lashes, and how clear the skin is. */
const besideLooks = spec => ({...allBut(spec, ['features', 'uneven', 'expression']), skin: allBut(spec.skin, ['blemishes', 'blush']), hair: hairOf(spec)});

test('ugly changes the face and nothing else', () => {
  for (const text of ['', 'asian woman', 'tall black man in a suit', 'white, old, thin', 'girl with red hair dancing']) {
    for (const seed of SEEDS) {
      const plain = read(text, seed).spec, ugly = read(`${text}, ugly`, seed).spec;
      assert.deepEqual(besideLooks(ugly), besideLooks(plain), text);
      assert.equal(ugly.features, 1.7);
    }
  }
});

test('beautiful is not lighter, thinner or younger', () => {
  for (const seed of SEEDS) {
    const plain = read('black woman', seed).spec, looks = read('beautiful black woman', seed).spec;
    assert.deepEqual(allBut(besideLooks(looks), ['sculpt']), allBut(besideLooks(plain), ['sculpt'])); // and its parts are nearer to the middle
  }
});

test('ancestry says nothing about clothes or build, clothes nothing about ancestry', () => {
  for (const seed of SEEDS) {
    const [a, b, c] = ['asian man', 'black man', 'arab man'].map(t => read(t, seed).spec);
    for (const key of ['wear', 'weight', 'muscle', 'heightCm', 'age', 'animation', 'features']) {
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
  assert.ok(specs.every(p => garments(p).every(w => !['fantasy', 'swim', 'sleep', 'traditional'].includes(w.style[0]))), 'no costumes');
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
    const before = read('asian woman', seed).spec, after = read('asian woman, smiling, walking', seed).spec;
    assert.deepEqual({...after, expression: 0, animation: 0}, {...before, expression: 0, animation: 0});
  }
});

test('known words are never taken for others', () => {
  const words = 'the best nice sofa bright red bread hat hot cat boat goat short shirt skirt shoes shows think thin thick wear year hair fair pair beard board bored';
  for (const word of words.split(' ')) assert.ok(!read(word).notes.some(n => n.text.startsWith('Read ')), word);
  for (const [typed, meant] of [['agly', 'ugly'], ['blak', 'black'], ['jeens', 'jeans'], ['hijap', 'hijab'], ['glases', 'glasses'], ['muscel', 'muscle'], ['beutiful', 'beautiful'],
    ['japenese', 'japanese'], ['yelow', 'yellow'], ['wite', 'white'], ['womman', 'woman'], ['jaket', 'jacket'], ['oragne', 'orange'], ['owman', 'woman'], ['hsort', 'short'], ['afican', 'african'], ['teaher', 'teacher'], ['chines', 'chinese'], ['kniting', 'knitting'], ['قيمص', 'قميص']]) {
    assert.ok(said(read(typed), `“${typed}” as “${meant}`), `${typed}: ${JSON.stringify(read(typed).notes)}`);
  }
});

test('words that hurt never lead to a likeness', () => {
  for (const word of [...SLURS.split(',')].map(w => w.trim())) {
    const {spec, chips, notes} = read(word);
    assert.deepEqual([chips, notes.map(n => n.text)], [[], ['A word here can hurt people, so it was left out. Describe the look instead.']], word);
    assert.deepEqual(spec, read('').spec, word);
  }
  // A slip in such a word is not answered with the word itself.
  for (const text of ['niggerr', 'fagot', 'midgett man']) assert.ok(!said(read(text), 'read “'), text);
  for (const text of ['van dyke beard', 'jamaican man', 'spicy red dress', 'spick and span', 'man from niger', 'samba dancer', 'skirt with a slit', 'coin', 'عبد الله']) assert.ok(!said(read(text), 'hurt'), text);
});

test('a part of an Arabic phrase keeps its own meaning elsewhere', () => {
  const hidden = [...Reader.base.words].filter(([word, use]) => use === 1 && /[\u0600-\u06ff]/.test(word) && !Reader.base.meaning(word)).map(([word]) => word);
  assert.ok(hidden.length > 50);
  for (const word of hidden) {
    const form = arabicForms(word).slice(1).find(w => ['part', 'color', 'garment', 'beard'].includes(Reader.base.meaning(w)?.k));
    if (form) assert.equal(labels(read(word)), labels(read(form)), word);
  }
});

test('moods and eyes that go together, and those that do not', () => {
  const both = read('sad and tired man');
  assert.ok(both.spec.expression.sad > .5 && both.spec.expression.tired > .5 && !both.notes.length);
  assert.ok(said(read('happy and sad man'), 'do not go together'));
  assert.ok(said(read('one blue eye one brown eye'), 'same colour'));
  assert.ok(said(read('hello'), 'nothing here says'));
});

test('Arabic in Latin letters is told from English', () => {
  for (const [text, chips] of [['doctor bi nadarat', 'Outfit: doctor; Wearing: glasses'], ['bent btidhak', 'Person: young woman; Mood: laughing'], ['rijjal 3ajooz w tkhin', 'Person: grandfather; Build: fat'],
    ["shab b thob w shma3'", 'Person: young man; Wearing: thobe; Wearing: shmagh']]) assert.equal(labels(read(text)), chips);
  for (const [text, chips] of [['a tuple and a gondola', ''], ['old man bent over', 'Age: old; Gender: man; Action: crouching'], ['mp3 player man', 'Gender: man'], ['girl w hat', 'Person: young woman; Wearing: hat']]) assert.equal(labels(read(text)), chips);
});

test('one slip in a common word is mended', () => {
  let slips = 0, missed = 0;
  for (const word of COMMON.split(/\s+/).filter(w => /^[a-z]{4,}$/.test(w))) for (let i = 1; i < word.length; i++) {
    const typed = word.slice(0, i) + word.slice(i + 1);
    if (Reader.base.words.has(typed)) continue;
    slips++;
    if (labels(read(typed)) !== labels(read(word))) missed++;
  }
  assert.ok(slips > 400 && missed < slips * .05, `${missed} of ${slips}`);
  assert.equal(labels(read('sooo tallll, cuuute, طوييييل')), 'Height: very tall; Looks: beautiful; Height: tall');
});

test('a slip is read by the words beside it', () => {
  for (const [text, want] of [
    ['yellow shrt', 'Shirt: yellow'], ['shrt hair', 'Hair: short'], ['ugy man', 'Looks: ugly; Gender: man'], ['guy drinking bear', 'Gender: man; Action: drinking beer'],
    ['man with bear', 'Gender: man; Facial hair: beard']
  ]) assert.equal(labels(read(text)), want, text);
});

test('each noun gets its own words', () => {
  for (const [text, want] of [
    ['shirt white black pants', 'Shirt: white; Pants: black'], ['hat red long blue dress', 'Hat: red; Dress: long, blue'],
    ['fur hat long blond hair', 'Wearing: fur hat; Hair: long, blonde'], ['dress red and black shoes', 'Wearing: dress; Shoes: red, black'],
    ['woman police sunglasses', 'Gender: woman; Outfit: police; Wearing: sunglasses'], ['girl school uniform glasses', 'Person: young woman; Outfit: school uniform; Wearing: glasses'],
    ['man in red short', 'Gender: man; Shorts: red'], ['hoodie and short', 'Wearing: hoodie; Wearing: shorts'], ['man with short hair', 'Gender: man; Hair: short'],
    ['witch green face', 'Outfit: witch; Skin: green'], ['man beard glasses coffee', 'Gender: man; Facial hair: beard; Wearing: glasses; Action: drinking coffee'],
    ['woman dress coffee', 'Gender: woman; Dress: coffee'], ['girl coffee skin', 'Person: young woman; Skin: coffee'],
    ['school girl uniform', 'Person: young woman; Outfit: school uniform'], ['nurse mask', 'Outfit: nurse; Wearing: surgical mask'],
    ['man with nerd glasses', 'Gender: man; Wearing: nerd glasses'], ['girl in army boots', 'Person: young woman; Boots: army']
  ]) assert.equal(labels(read(text)), want, text);
});

test('words that JavaScript knows are only words', () => {
  for (const word of ['constructor', 'toString', 'valueOf', 'hasOwnProperty']) assert.equal(labels(read(`${word} man`)), 'Gender: man', word);
});

test('every strand style named by a word exists', () => {
  for (const {strands} of [...CUTS, ...TEXTURES]) if (strands) assert.ok(STRAND_STYLES.some(s => s.id === strands), strands);
});

test('grey hair comes with age', () => {
  const grey = text => Array.from({length: 60}, (_, i) => read(text, i + 1).spec).reduce((sum, p) => sum + Math.min(...rgb(hairOf(p)?.color ?? '#000000')), 0) / 60;
  assert.ok(grey('80 years old woman') > grey('50 years old woman') + 20 && grey('50 years old woman') > grey('22 years old woman') + 5);
  // The other way round, unless an age was given.
  everyone(['man with white beard', 'woman, grey hair'], p => p.age >= 46);
  everyone(['white hair girl', 'grey eyes man', 'hair not grey', '25 year old with silver hair'], p => p.age < 55);
});

test('clothes nobody asked for never look like bare skin', () => {
  const hue = ([r, g, b]) => (r - Math.min(g, b) && r >= g && r >= b ? 60 * (g - b) / (r - Math.min(g, b)) : -90);
  for (const color of [...[...PALETTES, ...SMART, ...SPORTY].flatMap(p => [p.top, p.dress]), ...ROBES, ...SUITS_HER, ...QUIET.top, ...QUIET.dress].filter(Boolean)) {
    const c = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)), strength = Math.max(...c) - Math.min(...c);
    assert.ok(strength < 40 || strength > 130 || hue(c) < 4 || hue(c) > 34, `${color}, hue ${hue(c).toFixed()}`);
  }
});

test('light hair and light eyes go with fair skin, though not always', () => {
  const light = {hair: [0, 0], eyes: [0, 0]}, count = [0, 0];
  for (const people of ['Mexican man, 30', 'Lebanese woman, 30', 'mixed race woman, 30']) for (let seed = 1; seed <= 150; seed++) {
    const {spec} = read(people, seed), [r, g, b] = [1, 3, 5].map(i => parseInt(spec.skin.color.slice(i, i + 2), 16)), i = +(.3 * r + .6 * g + .1 * b < 135);
    count[i]++;
    light.hair[i] += parseInt(spec.hair[0].color.slice(1, 3), 16) > 0x65;
    light.eyes[i] += ['green', 'blue', 'grey'].includes(spec.eyes.color);
  }
  assert.ok(count[1] > 40, `${count}`);
  for (const [name, [fair, dark]] of Object.entries(light)) assert.ok(dark / count[1] < .07 && dark / count[1] < fair / count[0] / 2, `${name}: ${dark} of ${count[1]} dark, ${fair} of ${count[0]} fair`);
});

test('women wear their hair shorter with the years', {skip: !real}, () => {
  const long = text => Array.from({length: 120}, (_, seed) => read(text, seed + 1, {}, real).spec.hair).filter(hair => hair.some(h => HAIR.get(h.id).length === 'long')).length;
  assert.ok(long('woman, 25') > 40 && long('woman, 85') < 12, `${long('woman, 25')} and ${long('woman, 85')} of 120`);
  assert.equal(long('woman, 85, long hair'), 120);
});

test('long texts are read quickly', () => {
  const sentence = 'Tall ugly asian man with long black hair, green eyes, a red leather jacket, blue jeans and white shoes, walking and laughing. ';
  // Processor time, and the best of many tries, since other programs may be running too.
  const time = text => Math.min(...Array.from({length: 40}, (_, i) => { const t = process.cpuUsage(); read(text, i); const {user, system} = process.cpuUsage(t); return (user + system) / 1000; }));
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
  for (let i = 1; i <= 800; i++) {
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

test('the built catalogues take any words too', {skip: !real}, () => {
  for (let i = 1; i <= 300; i++) {
    const text = i % 3 ? babble(i, VOCABULARY) : '';
    assertComplete(read(text, i, {}, real), real, text);
  }
});

test('emojis and other signs are no words', () => {
  for (const text of ['\u{1F600}\uFE0F\u{1F3FD}\u200D\u{1F9D4}\uFE0F', '...!', '\u060C\u061F']) {
    const {chips, notes} = read(text);
    assert.equal(chips.length, 0);
    assert.deepEqual(notes.map(n => n.text), ['There are no words in this, so it could be anybody.'], text);
  }
  assert.deepEqual(read('\u{1F3B8}\uFE0F tall man').notes, []);
  assert.deepEqual(read('  ').notes, []);
});

test('clothes that go together', {skip: !real}, () => {
  const wear = (text, seed) => read(text, seed, {}, real).spec, own = spec => spec.wear.some(w => real.wear.find(i => i.id === w.id).shirt);
  for (const seed of SEEDS) {
    for (const text of ['business woman, blazer and pencil skirt', 'doctor in a white coat', 'woman in a winter coat', 'man in a denim jacket']) {
      const spec = wear(text, seed);
      assert.ok(own(spec) && !worn(spec, 'top'), `${text}: a second shirt below the one of the jacket`);
    }
    assert.ok(worn(wear('woman in a blazer over a red t-shirt', seed), 'top'), 'a shirt that was asked for is worn');
    assert.ok(worn(wear('man in a leather jacket', seed), 'top'), 'the leather jacket brings none that covers the chest');
    for (const text of ['pakistani man in shalwar kameez', 'indian woman salwar kameez']) assert.equal(worn(wear(text, seed), 'suit')?.id, 'rb_shalwar_kameez', `${text}: a headscarf nobody asked for`);
    assert.equal(worn(wear('woman in a long tunic and hijab', seed), 'suit')?.id, 'rb_tunic_hijab');
    for (const {name} of garments(wear('a woman in a hijab walking', seed))) assert.ok(!/T-shirt(?! with)|polo|short|rolled-up|fringe/i.test(name) || /long-sleeved/i.test(name), `with a hijab: ${name}`);
    for (const text of ['a woman crying', 'a woman sitting on the floor']) assert.ok(!wear(text, seed).wear.some(w => ['skirt', 'dress'].includes(real.wear.find(i => i.id === w.id).slot) || /skirt/.test(w.id)), `${text}: a skirt in the way of her knees`);
    assert.ok(!wears(wear('an old man with glasses, reading', seed), 'tinted glasses'), 'glasses to read with are clear');
    assert.ok(wears(wear('a woman in an evening dress', seed), 'evening gown'), 'an evening dress is a long one');
    assert.ok(wears(wear('a hippie with glasses', seed), 'tinted glasses'), 'those of a hippie are round and tinted');
    for (const text of ['man with a hat', 'woman in a black suit, hat']) assert.ok(!wears(wear(text, seed), 'cowboy'), `${text}: a cowboy hat`);
    assert.ok(wears(wear('surgeon', seed), 'scrubs') && !wears(wear('woman, office clothes', seed), 'party'));
    assert.ok(!wears(wear('soldier with a helmet', seed), 'motorcycle'));
    for (const text of ['very muscular bald man, vest', 'very muscular man', 'fat woman', 'very skinny man']) {
      assert.ok(!wears(wear(text, seed), 'hoodie|sweatshirt|sweater|cardigan'), `${text}: nobody sees the body`);
    }
    assert.ok(wears(wear('muscular man in a hoodie', seed), 'hoodie'));
    const robe = wear('woman in abaya and denim jacket', seed);
    assert.ok(worn(robe, 'dress') && worn(robe, 'outer') && !robe.wear.some(w => w.id === 'rb_abaya'), 'a jacket over a khimar');
  }
});

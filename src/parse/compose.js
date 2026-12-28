// From understood facts to the person's own part of the spec: sex, age, body, ancestry,
// skin, eyes, face. Whatever was not mentioned is drawn from the seed.
import {fairness, mix, skinColor, TONE_RANGE} from './colors.js';
import {originOf} from './places.js';
import {AVERAGE_WEIGHT} from './people.js';
import {proportions} from './proportions.js';
import {clamp, Draw} from './random.js';
import {ROLE} from './roles.js';

const GROUPS = ['middle_eastern', 'asian', 'white', 'black'];
const EYES = {
  white: [['brown', 30], ['blue', 28], ['hazel', 16], ['green', 13], ['grey', 8], ['amber', 5]],
  middle_eastern: [['brown', 80], ['hazel', 10], ['green', 5], ['amber', 4], ['blue', 1]],
  asian: [['brown', 95], ['hazel', 3], ['amber', 2]], black: [['brown', 95], ['hazel', 3], ['amber', 2]]
};
const LIGHT_EYES = new Set(['green', 'blue', 'grey']);
// Body mass index of GNM bodies at weight -2.5, -2 ... 3, measured from the model.
const BMI = [15.8, 17.5, 19.3, 21.1, 23.2, 25.4, 27.6, 30.2, 32.7, 35.2, 37.8, 40.5];

const round = (x, digits = 2) => Number(x.toFixed(digits));
const lastOf = (list, has) => list.findLast(has);
const quoted = list => [...new Set(list)].map(w => `“${w}”`).join(' and ');

function weightFor(kg, cm) {
  const bmi = kg / (cm / 100) ** 2;
  let i = BMI.findIndex(b => b > bmi);
  if (i < 0) i = BMI.length - 1;
  i = Math.max(1, i);
  return clamp(-2.5 + .5 * (i - 1 + (bmi - BMI[i - 1]) / (BMI[i] - BMI[i - 1])), -2.5, 3);
}

// Who people picture when only these are named.
const USUAL_SEX = {
  dress: 0, skirt: 0, heels: 0, blouse: 0, hijab: 0, abaya: 0, sari: 0, thobe: 1, keffiyeh: 1, bisht: 1, 'party dress': 0, bikini: 0,
  ponytail: 0, pigtails: 0, bob: 0, bun: 0, 'pixie cut': 0, 'man bun': 1, bald: 1
};
const sexOf = f => USUAL_SEX[f.k === 'wear' ? f.word : f.style] ?? USUAL_SEX[f.garment] ?? (f.k === 'makeup' && !f.none || f.k === 'lashes' ? 0 : undefined);

function genderOf(facts, draw, notes) {
  const said = facts.filter(f => f.gender !== undefined && (f.k === 'gender' || f.k === 'role'));
  const strong = said.filter(f => !f.weak), first = strong[0] ?? said[0];
  if (strong.some(f => f.gender !== first.gender)) notes.push({level: 'info', text: `One person at a time: ${quoted(strong.map(f => f.text))} disagree, so “${first.text}” was used.`});
  const lean = facts.find(f => f.lean)?.lean ?? 0;
  const hint = facts.find(f => f.hint !== undefined)?.hint ?? (facts.some(f => f.k === 'beard' && !f.none) ? 1 : undefined) ?? facts.filter(f => !f.not).map(sexOf).find(x => x !== undefined);
  if (first) return clamp(first.gender + (lean > 0 === first.gender > .5 ? 0 : lean), 0, 1);
  if (lean) return lean > 0 ? 1 : 0;
  return hint ?? (draw.unit('gender') < .5 ? 0 : 1);
}

const greyHaired = f => ['hair', 'beard'].includes(f.k) && !f.not && (f.colors ?? [f.color]).some(c => /\b(grey|silver|white)\b/.test(c?.name));

function ageOf(facts, draw, notes) {
  const years = lastOf(facts, f => f.k === 'age' && f.years !== undefined)?.years;
  const minors = facts.filter(f => f.minor), young = years !== undefined ? years < 18 : minors.length > 0;
  if (young) notes.push({level: 'info', text: 'Everyone here is an adult (18 or over), so this is a young adult.'});
  if (years !== undefined) {
    if (years > 90) notes.push({level: 'info', text: 'The oldest age is 90.'});
    return clamp(years, 18, 90);
  }
  const words = facts.filter(f => f.k === 'age' && f.range), between = words.length > 1 && words.every(f => f.not); // "not old, not young"
  const range = between ? [34, 50] : words.at(-1)?.range ?? facts.find(f => f.k === 'gender' && f.age)?.age ?? facts.map(f => ROLE[f.role]?.age).find(Boolean);
  if (!between && words.some(w => w.range[0] > words.at(-1).range[1] || w.range[1] < words.at(-1).range[0])) disagree(words, notes);
  if (range) return Math.round(clamp(draw.between('age', ...range), 18, 90));
  // Somebody young with grey hair is described as such.
  if (facts.some(greyHaired)) return Math.round(draw.normal('age', 61, 7, 46, 80));
  const usual = draw.normal('age', 32, 7.5, 8, 54);
  return Math.round(usual < 20 ? 40 - usual : usual);
}

function disagree(list, notes) {
  notes.push({level: 'info', text: `${quoted(list.map(f => f.text))} do not go together, so the last one was used.`});
}

function bodyOf(facts, gender, draw, notes) {
  const cm = lastOf(facts, f => f.cm !== undefined)?.cm, steps = facts.filter(f => f.k === 'height' && f.step !== undefined);
  if (steps.length > 1 && !steps.some(f => f.not) && steps.some(f => f.step * steps.at(-1).step < 0)) disagree(steps, notes);
  // "Not too tall, not too short" is in between.
  const step = (steps.length > 1 && steps.every(f => f.not) ? 0 : steps.at(-1)?.step) ?? lastOf(facts, f => f.k === 'build' && f.step)?.step;
  const average = 163 + 13 * gender;
  const builds = facts.filter(f => f.k === 'build'), heavy = builds.filter(f => f.weight !== undefined), kg = lastOf(builds, f => f.kg)?.kg;
  let height = cm ?? average + (step === undefined ? draw.normal('height', 0, 5, -11, 12) : step * 11 + draw.normal('height', 0, 2, -3, 3));
  // Somebody of 100 kg is more likely tall, one of 45 kg small.
  if (kg && cm === undefined && step === undefined) height += clamp((Math.sqrt(kg / 23.5) * 100 - height) * .5, -7, 9);
  if (cm !== undefined && (cm < 140 || cm > 210)) notes.push({level: 'info', text: 'Heights go from 140 to 210 cm.'});
  height = clamp(Math.round(height), 140, 210);

  const [least, most] = [BMI[0], BMI.at(-1)].map(bmi => Math.round(bmi * (height / 100) ** 2));
  if (kg < least || kg > most) notes.push({level: 'info', text: `At ${height} cm, weights go from ${least} to ${most} kg.`});

  let weight = heavy.length > 1 && heavy.every(f => f.not) ? AVERAGE_WEIGHT : heavy.at(-1)?.weight ?? facts.map(f => ROLE[f.role]?.weight).find(Boolean);
  if (!heavy.some(f => f.not) && heavy.some(f => f.weight * weight < 0 && Math.abs(f.weight - weight) > 1.4)) disagree(heavy, notes);
  else for (const f of heavy) if (!f.not && Math.abs(f.weight) > Math.abs(weight) && f.weight * weight > 0) weight = f.weight;
  weight = kg !== undefined ? weightFor(kg, height)
    : weight === undefined ? draw.normal('weight', AVERAGE_WEIGHT, .32, -1.4, .3) : weight + draw.between('weight', -.12, .12);
  const strength = builds.filter(f => f.muscle !== undefined).map(f => f.muscle);
  const muscle = strength.length ? Math.max(...strength) : draw.between('muscle', .05, .35);
  return {heightCm: height, weight: round(clamp(weight, -2.5, 3)), muscle: round(clamp(muscle, 0, 1.6))};
}

const PURE = Object.fromEntries(GROUPS.map(g => [g, {mix: {[g]: 1}, tone: TONE_RANGE[g]}]));

function regionOf(region, draw) {
  if (PURE[region]) return PURE[region];
  if (region !== 'mixed') return originOf(region, draw);
  const first = draw.pick('mixed 1', GROUPS.map(g => [g, 1])), second = draw.pick('mixed 2', GROUPS.filter(g => g !== first).map(g => [g, 1]));
  return {mix: {[first]: .5, [second]: .5}};
}

/** How likely each group is for somebody with skin this dark. */
const plausible = tone => GROUPS.map(g => {
  const [mean, sd] = TONE_RANGE[g];
  return [g, tone === undefined ? 1 : .03 + Math.exp(-(((tone - mean) / sd) ** 2) / 2)];
});

function ancestryOf(facts, tone, draw, notes) {
  let given = facts.filter(f => f.k === 'ancestry').flatMap(f => f.places.map(p => ({...p, name: f.name, color: f.color, ...regionOf(p.region, draw)})));
  // "black American", "white European": the colour says it, the country only where.
  if (given.some(p => p.color && p.region !== 'brown')) given = given.filter(p => !p.loose && !p.drawn);
  else if (given.some(p => !p.drawn)) given = given.filter(p => !p.drawn);
  const drawn = given.find(p => p.drawn), rough = given.filter(p => p.approx && p.name && p.region !== 'brown');
  if (drawn) notes.push({level: 'info', text: `“${drawn.name}” people have many origins, so one was picked. Add a word like “Black” or “Asian” to choose.`});
  if (rough.length) notes.push({level: 'info', text: `${quoted(rough.map(p => p.name))} faces are blended from other groups, so this one is approximate.`});

  const unlike = facts.filter(f => f.k === 'notAncestry').flatMap(f => f.places.flatMap(p => Object.entries(regionOf(p.region, draw).mix).filter(([, w]) => w >= .5).map(([g]) => g)));
  const choices = plausible(tone).filter(([g]) => !unlike.includes(g));
  const another = (key, not) => PURE[draw.pick(key, (choices.length ? choices : plausible(tone)).filter(([g]) => g !== not))];
  if (!given.length) {
    given = [another('ancestry')];
    if (draw.unit('mixed') < .12) given.push(another('ancestry 2', Object.keys(given[0].mix)[0]));
  } else if (given.length === 1 && given[0].half) {
    given.push(another('other half', Object.entries(given[0].mix).sort((a, b) => b[1] - a[1])[0][0]));
  }
  const weights = {}, ranges = [];
  for (const {mix: parts, tone: range} of given) {
    for (const [g, w] of Object.entries(parts)) weights[g] = (weights[g] ?? 0) + w / given.length;
    ranges.push(range ?? Object.entries(parts).reduce(([m, s], [g, w]) => [m + TONE_RANGE[g][0] * w, s + TONE_RANGE[g][1] * w], [0, 0]));
  }
  const mean = ranges.reduce((sum, r) => sum + r[0], 0) / ranges.length;
  const spread = ranges.reduce((sum, r) => sum + r[1] + Math.abs(r[0] - mean) * .4, 0) / ranges.length;
  const ancestry = Object.fromEntries(GROUPS.filter(g => weights[g] > 0).map(g => [g, round(weights[g])]));
  return {ancestry, tones: [mean, spread]};
}

const skinFacts = facts => Object.assign({}, ...facts.filter(f => f.k === 'skin'));

function skinOf(facts, [mean, spread], known, draw) {
  const skin = skinFacts(facts), makeup = facts.filter(f => f.k === 'makeup'), paint = Object.assign({}, ...makeup.filter(f => !f.none));
  for (const f of makeup) if (f.none) for (const part of ['lips', 'shadow', 'blush']) if (f.none === part || f.none === 'all') delete paint[part];
  let tone;
  if (skin.tone !== undefined) {
    // "a dark Korean" is dark for a Korean.
    tone = (skin.relative && known ? skin.tone * .65 + mean * .35 : skin.tone) + draw.between('tone', -.3, .3);
  } else {
    tone = draw.normal('tone', mean, spread, Math.max(0, mean - 2.2 * spread), Math.min(8.6, mean + 2.2 * spread));
    if (skin.notTone !== undefined && Math.abs(tone - skin.notTone) < 2) tone = skin.notTone + (skin.notTone > 4.5 ? -2.5 : 2.5);
  }
  const color = skin.hex ?? skinColor(tone, draw.between('undertone', -.5, .65));
  const tinted = skin.tone === undefined && !skin.hex && facts.map(f => ROLE[f.role]?.skin).find(Boolean);
  const look = facts.findLast(f => f.k === 'look')?.by ?? 0, usual = draw.unit('blemishes') < .35 ? draw.between('blemishes 2', .06, .22) : 0;
  const blemishes = skin.blemishes ?? (look > 0 ? .7 * look : usual * (1 + look));
  const freckles = skin.freckles ?? (tone < 2.6 && draw.unit('freckles') < .14 ? round(draw.between('freckles 2', .12, .35)) : 0);
  return {
    color: tinted ? mix(color, tinted.color, tinted.by) : color, freckles, blemishes: round(clamp(blemishes, 0, 1)), blush: round(clamp(skin.blush ?? paint.blush ?? 0, 0, 1)), wrinkles: skin.wrinkles ?? null,
    lips: paint.lips ? mix(paint.lips, color, .25) : null, shadow: paint.shadow ?? null,
    ...Object.fromEntries(['circles', 'nose_red', 'redness', 'shine', 'texture', 'lip_shine'].filter(k => skin[k] !== undefined).map(k => [k, round(clamp(skin[k], -1, 1))]))
  };
}

function eyesOf(facts, ancestry, skin, draw, notes) {
  const said = lastOf(facts, f => f.k === 'eyes'), odds = {};
  if (new Set(facts.filter(f => f.k === 'eyes' && !f.not).map(f => f.color.name)).size > 1) notes.push({level: 'info', text: `Both eyes have the same colour, so “${said.color.name}” was used.`});
  for (const [g, w] of Object.entries(ancestry)) for (const [color, p] of EYES[g]) odds[color] = (odds[color] ?? 0) + w * p * (LIGHT_EYES.has(color) ? .1 + .9 * fairness(skin.color) : 1);
  if (said && !said.not) {
    if (said.color.eyes) return {color: said.color.eyes};
    notes.push({level: 'info', text: `Eyes can be brown, hazel, amber, green, blue or grey, not ${said.color.name}.`});
  } else if (said) {
    const other = Object.entries({brown: 1, hazel: 1, green: 1, blue: 1, ...odds}).filter(([c]) => c !== said.color.eyes);
    return {color: draw.pick('eyes', other)};
  }
  return {color: draw.pick('eyes', Object.entries(odds))};
}

function faceOf(facts, draw, notes) {
  const looks = facts.filter(f => f.k === 'look'), said = looks.filter(f => !f.not), look = said.at(-1) ?? looks.at(-1), by = looks.length > 1 && !said.length ? 0 : look?.by;
  if (said.some(f => f.by * by < 0)) disagree(said, notes);
  const moods = facts.filter(f => f.k === 'mood'), mood = moods.findLast(f => !f.not) ?? moods.at(-1), glad = f => (f.face.happy ?? 0) + (f.face.grin ?? 0) >= .4, low = f => !glad(f) && ['sad', 'angry', 'scared', 'disgust'].some(x => f.face[x] >= .35);
  // "Sad and tired" is one face, "happy and sad" is not.
  const together = moods.every(f => !f.not) && !(moods.some(glad) && moods.some(low));
  if (!together && moods.every(f => !f.not)) disagree(moods, notes);
  let features = draw.between('features', .92, 1.08), uneven = draw.between('uneven', .15, .35);
  if (by > 0) { features = 1 + .7 * by; uneven = .3 + .6 * by; }
  else if (by < 0) { features = 1 + .45 * by; uneven = .25 + .25 * by; }
  let expression = look?.expression ?? {gentle: round(clamp(.7 - .3 * (by ?? 0), .3, 1))};
  if (mood) {
    expression = {};
    for (const f of together ? moods : [mood]) if (!f.not) for (const [name, v] of Object.entries(f.face)) expression[name] = Math.max(expression[name] ?? 0, round(Math.min(1, v * (f.by > 1 ? 1.2 : f.by))));
  }
  return {features: round(clamp(features, .4, 2)), uneven: round(clamp(uneven, 0, 1)), expression};
}

/** Traits of the face that were asked for; of two wishes for one trait the stronger counts. */
function sculptOf(facts) {
  const all = {};
  for (const {set} of facts.filter(f => f.k === 'sculpt')) for (const [trait, v] of Object.entries(set)) if (Math.abs(v) > Math.abs(all[trait] ?? 0)) all[trait] = v;
  return all;
}

/** Everything in the spec except hair, clothes and movement. */
export function person(facts, draw, notes) {
  const gender = genderOf(facts, draw, notes), age = ageOf(facts, draw, notes), body = bodyOf(facts, gender, draw, notes);
  const known = facts.some(f => f.k === 'ancestry');
  const {ancestry, tones} = ancestryOf(facts, skinFacts(facts).tone, draw, notes);
  const skin = skinOf(facts, tones, known, draw), eyes = eyesOf(facts, ancestry, skin, draw, notes), face = faceOf(facts, draw, notes);
  return {gender: round(gender), age, ...body, ancestry, skin, eyes, ...face, sculpt: {...proportions({ancestry, ...face}, draw), ...sculptOf(facts)}};
}

/** Colours and proportions that go with somebody's origin, for a spec that has one already: {skin, eyes, sculpt}. */
export function fitting(spec, seed) {
  const draw = new Draw(seed), {ancestry} = spec, total = Object.values(ancestry).reduce((a, b) => a + b, 0) || 1;
  const [mean, spread] = Object.entries(ancestry).reduce(([m, s], [g, w]) => [m + TONE_RANGE[g][0] * w / total, s + TONE_RANGE[g][1] * w / total], [0, 0]);
  const color = skinColor(draw.normal('tone', mean, spread * .7, Math.max(0, mean - 1.5 * spread), Math.min(8.6, mean + 1.5 * spread)), draw.between('undertone', -.5, .65));
  return {skin: {color}, eyes: eyesOf([], ancestry, {color}, draw, []), sculpt: proportions(spec, draw)};
}

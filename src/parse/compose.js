// From understood facts to the person's own part of the spec: sex, age, body, ancestry,
// skin, eyes, face. Whatever was not mentioned is drawn from the seed.
import {mix, skinColor, TONE_RANGE} from './colors.js';
import {originOf} from './places.js';
import {clamp} from './random.js';

const GROUPS = ['middle_eastern', 'asian', 'white', 'black'];
const EYES = {
  white: [['brown', 30], ['blue', 28], ['hazel', 16], ['green', 13], ['grey', 8], ['amber', 5]],
  middle_eastern: [['brown', 80], ['hazel', 10], ['green', 5], ['amber', 4], ['blue', 1]],
  asian: [['brown', 95], ['hazel', 3], ['amber', 2]], black: [['brown', 95], ['hazel', 3], ['amber', 2]]
};
// Body mass index of GNM bodies at weight -2.5, -2 ... 3, measured from the model.
const BMI = [16.1, 17.9, 19.7, 21.6, 23.7, 25.8, 28, 30.3, 32.7, 35.2, 37.8, 40.5];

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

function genderOf(facts, draw, notes) {
  const said = facts.filter(f => f.gender !== undefined && (f.k === 'gender' || f.k === 'role'));
  const strong = said.filter(f => !f.weak), first = strong[0] ?? said[0];
  if (strong.some(f => f.gender !== first.gender)) notes.push({level: 'info', text: `One person at a time: ${quoted(strong.map(f => f.text))} disagree, so “${first.text}” was used.`});
  const lean = facts.find(f => f.lean)?.lean ?? 0;
  const hint = facts.find(f => f.hint !== undefined)?.hint ?? (facts.some(f => f.k === 'beard' && !f.none) ? 1 : undefined);
  if (first) return clamp(first.gender + (lean > 0 === first.gender > .5 ? 0 : lean), 0, 1);
  if (lean) return lean > 0 ? 1 : 0;
  return hint ?? (draw.unit('gender') < .5 ? 0 : 1);
}

function ageOf(facts, draw, notes) {
  const years = lastOf(facts, f => f.k === 'age' && f.years !== undefined)?.years;
  const minors = facts.filter(f => f.minor), young = years !== undefined ? years < 18 : minors.length > 0;
  if (young) notes.push({level: 'info', text: 'Everyone here is an adult (18 or over), so this is a young adult.'});
  if (years !== undefined) {
    if (years > 90) notes.push({level: 'info', text: 'The oldest age is 90.'});
    return clamp(years, 18, 90);
  }
  const words = facts.filter(f => f.k === 'age' && f.range), range = (words.at(-1) ?? facts.find(f => f.k === 'gender' && f.age))?.range ?? facts.find(f => f.k === 'gender' && f.age)?.age;
  if (words.some(w => w.range[0] > words.at(-1).range[1] || w.range[1] < words.at(-1).range[0])) disagree(words, notes);
  const [lo, hi] = range ?? [21, 54];
  return clamp(Math.round(draw.between('age', lo, hi)), 18, 90);
}

function disagree(list, notes) {
  notes.push({level: 'info', text: `${quoted(list.map(f => f.text))} do not go together, so the last one was used.`});
}

function bodyOf(facts, gender, draw, notes) {
  const cm = lastOf(facts, f => f.cm !== undefined)?.cm, steps = facts.filter(f => f.k === 'height' && f.step !== undefined);
  if (steps.length > 1 && steps.some(f => f.step * steps.at(-1).step < 0)) disagree(steps, notes);
  const step = steps.at(-1)?.step ?? lastOf(facts, f => f.k === 'build' && f.step)?.step;
  const average = 163 + 13 * gender;
  let height = cm ?? average + (step === undefined ? draw.normal('height', 0, 6, -13, 14) : step * 11 + draw.normal('height', 0, 2, -3, 3));
  if (cm !== undefined && (cm < 140 || cm > 210)) notes.push({level: 'info', text: 'Heights go from 140 to 210 cm.'});
  height = clamp(Math.round(height), 140, 210);

  const builds = facts.filter(f => f.k === 'build'), heavy = builds.filter(f => f.weight !== undefined), kg = lastOf(builds, f => f.kg)?.kg;
  let weight = heavy.at(-1)?.weight;
  if (heavy.some(f => f.weight * weight < 0 && Math.abs(f.weight - weight) > 1.4)) disagree(heavy, notes);
  else for (const f of heavy) if (Math.abs(f.weight) > Math.abs(weight) && f.weight * weight > 0) weight = f.weight;
  weight = kg !== undefined ? weightFor(kg, height)
    : weight === undefined ? draw.normal('weight', -.15, .6, -1.3, 1.4) : weight + draw.between('weight', -.12, .12);
  const strength = builds.filter(f => f.muscle !== undefined).map(f => f.muscle);
  const muscle = strength.length ? Math.max(...strength) : draw.between('muscle', 0, .4);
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
  if (drawn) notes.push({level: 'info', text: `People there look many different ways, so one origin was picked for “${drawn.name}”. Name another to change it.`});
  if (rough.length) notes.push({level: 'info', text: `The face model knows four broad groups, so ${quoted(rough.map(p => p.name))} is a blend and only approximate.`});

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
  const color = skin.hex ?? skinColor(tone, draw.between('undertone', -.8, .35));
  const freckles = skin.freckles ?? (tone < 2.6 && draw.unit('freckles') < .14 ? round(draw.between('freckles 2', .12, .35)) : 0);
  return {
    color, freckles, blush: round(clamp(skin.blush ?? paint.blush ?? 0, 0, 1)), wrinkles: skin.wrinkles ?? null,
    lips: paint.lips ? mix(paint.lips, color, .25) : null, shadow: paint.shadow ?? null
  };
}

function eyesOf(facts, ancestry, draw, notes) {
  const said = lastOf(facts, f => f.k === 'eyes'), odds = {};
  for (const [g, w] of Object.entries(ancestry)) for (const [color, p] of EYES[g]) odds[color] = (odds[color] ?? 0) + w * p;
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
  const looks = facts.filter(f => f.k === 'look'), look = looks.at(-1), by = look?.by;
  if (looks.some(f => f.by * by < 0)) disagree(looks, notes);
  const mood = lastOf(facts, f => f.k === 'mood');
  let features = draw.between('features', .92, 1.08), uneven = draw.between('uneven', .15, .35);
  if (by > 0) { features = 1 + .7 * by; uneven = .3 + .6 * by; }
  else if (by < 0) { features = 1 + .3 * by; uneven = by <= -.9 ? .05 : .2 + .15 * by; }
  let expression = by > .5 ? {angry: .15, ...look.expression} : {happy: .12};
  if (mood) expression = mood.not ? {} : Object.fromEntries(Object.entries(mood.face).map(([name, v]) => [name, round(Math.min(1, v * (mood.by > 1 ? 1.2 : mood.by)))]));
  return {features: round(clamp(features, .4, 2)), uneven: round(clamp(uneven, 0, 1)), expression};
}

/** Everything in the spec except hair, clothes and movement. */
export function person(facts, draw, notes) {
  const gender = genderOf(facts, draw, notes), age = ageOf(facts, draw, notes), body = bodyOf(facts, gender, draw, notes);
  const known = facts.some(f => f.k === 'ancestry');
  const {ancestry, tones} = ancestryOf(facts, skinFacts(facts).tone, draw, notes);
  const skin = skinOf(facts, tones, known, draw), eyes = eyesOf(facts, ancestry, draw, notes);
  return {gender: round(gender), age, ...body, ancestry, skin, eyes, ...faceOf(facts, draw, notes)};
}

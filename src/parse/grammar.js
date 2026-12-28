// Decides which describing word belongs to which noun, and what words like "black" mean
// when they stand alone. The result is a list of chips, each with its possible readings.
import {COLORS, customColor, mix, shaded, TONES} from './colors.js';
import {AVERAGE_WEIGHT} from './people.js';
import {ROLE} from './roles.js';

const upper = s => s && s[0].toUpperCase() + s.slice(1);
const joins = item => !item.before.brk && !item.before.in && !item.before.wear && !item.before.with;
const isColor = item => item?.k === 'color';
/** "Blond" and "ginger" are said of hair only. */
const isDye = ({color}) => Boolean(color?.hair && !color.cloth && !color.eyes);
const paints = item => isColor(item) && !isDye(item);
const hasSize = (item, sizes) => item.k === 'body' && item.size && (!sizes || sizes.includes(item.size)) && (item.label !== 'tall' || item.arabic);

const NOUNS = new Set(['part', 'garment', 'beard', 'makeup', 'missing', 'cut']);
const GENERIC = new Set(['uniform', 'costume', 'suit']);
const PEOPLE = new Set(['person', 'role']);
/** "Military pants" are a kind of pants, but "hacker hoodie" is a hacker in a hoodie. */
const ARMED = /^(military|army|navy|police|karate|football|basketball|doctor|chef|nurse|pilot|school)$/;
const MEDICS = new Set(['doctor', 'nurse']);
const BODY_PART = /(nose|face|head|cheeks?|chin|neck|hands?|fingers|arms|legs|feet|lips|mouth|ears|teeth|hips|shoulders|chest)$/;
/** A whole outfit in one word. */
const COMPLETE = /(uniform|outfit)$/;
/** What the uniform of a job does not come with: "a police woman, sunglasses". */
const EYEWEAR = /glasses$/;
/** Words that describe a person, or a garment in "an ugly old sweater". */
const TRAITS = new Set(['body', 'age', 'look', 'mood', 'place']);
/** Skin that is told before the colour of the hair: "tan blond long hair". */
const COMPLEXION = new Set(['tan', 'olive', 'pale', 'fair', 'white', 'black', 'bronze', 'ivory', 'porcelain']);
/** What may stand between a colour and the person it describes. */
const BESIDE_PERSON = new Set([...TRAITS, 'skin', 'texture', 'style', 'color', 'number']);

const hairWord = i => isColor(i) || i.k === 'texture' || i.pattern === 'colourful' || (i.k === 'cut' && !i.bald) || hasSize(i, ['short', 'medium', 'long', 'thick', 'thin', 'big']);
/** "Winter clothes" is complete, "winter" also goes with a scarf. */
const wearWord = i => paints(i) || i.k === 'pattern' || (i.k === 'style' && !/(clothes|outfit|wear|guest)$/.test(i.phrase)) || i.k === 'place' || hasSize(i);
const FITS = {
  hair: hairWord,
  skin: i => paints(i) || (i.k === 'skin' && !i.noun),
  eyes: i => paints(i) || hasSize(i, ['big', 'small', 'thin']),
  lips: i => paints(i) || hasSize(i, ['big', 'small', 'thin', 'thick']),
  brows: i => isColor(i) || i.k === 'brow' || i.texture === 'straight' || hasSize(i, ['thin', 'thick', 'big', 'long']) || i.label === 'messy',
  lashes: i => isColor(i) || hasSize(i),
  clothes: wearWord,
  garment: wearWord,
  beard: i => isColor(i) || i.k === 'texture' || hasSize(i) || i.label === 'messy' || i.label === 'side part',
  cut: hairWord,
  makeup: paints,
  missing: i => paints(i) || hasSize(i) || i.k === 'pattern'
};
const channel = noun => noun.k === 'part' ? noun.part : noun.k;
const fits = (item, noun) => FITS[channel(noun)](item);

/** "dark" + "blue" -> one colour; also "blue dark", the usual order in Arabic. */
function mergeColors(items) {
  const out = [];
  const plain = i => isColor(i) && !i.shade;
  const close = i => i && joins(i) && !i.before.and && !i.before.is && !i.before.or;
  for (let i = 0; i < items.length; i++) {
    let item = items[i];
    if (item.hex) item = {...item, color: customColor(item.hex)};
    const next = items[i + 1], after = items[i + 2];
    const shade = item.shade ? item : next?.shade ? next : null, color = shade === item ? next : item;
    const nounTakesNext = after && close(after) && NOUNS.has(after.k) && !item.arabic;
    if (shade && plain(color) && color.color && close(next) && (shade === item || !nounTakesNext)) {
      const merged = shaded(color.color, shade.shade), step = {dark: 1.2, deep: 1.2, light: -1.2, pale: -1.5}[shade.shade] ?? 0;
      const tone = TONES[merged.name] ?? (color.color.tone === undefined ? undefined : color.color.tone + step);
      item = {...color, color: {...merged, tone}, from: item.from, to: next.to, read: `${item.read} ${next.read}`, before: item.before};
      i++;
    }
    out.push(item);
  }
  return out;
}

/** Whether a job tells the kind of a garment, "army boots", rather than who wears it. */
function namesKind(role, {garment}, late) {
  const {before, phrase} = role, begins = before.in || before.wear || before.with || before.det;
  if (GENERIC.has(garment) || garment === 'lab coat' || COMPLETE.test(phrase) || garment === 'mask' && MEDICS.has(role.role)) return false;
  return Boolean(begins || !EYEWEAR.test(garment) && (late || ARMED.test(phrase)));
}

/** Binds describing words to nouns inside one clause. Returns [{noun, words, shared}]. */
function bindClause(clause) {
  const isNoun = (item, at) => {
    if (!NOUNS.has(item.k) || item.quality || item.bald || (item.k === 'cut' && item.color)) return false;
    // "Clothes: white dress"
    if (item.part === 'clothes') {
      const next = clause.slice(at + 1).findIndex(i => !wearWord(i)), garment = clause[at + 1 + next];
      if (next >= 0 && garment.k === 'garment' && clause[at + 1].before.is && !garment.before.and) return false;
    }
    if (item.k !== 'cut') return true;
    // "braided hair": the style describes the hair that follows.
    let j = at + 1;
    while (j < clause.length && joins(clause[j]) && hairWord(clause[j])) j++;
    const next = clause[j];
    return !(next && ['hair', 'brows', 'beard'].includes(next.part ?? next.k) && joins(next) && !next.before.and && fits(item, next));
  };
  const nounAt = new Set([...clause.keys()].filter(at => isNoun(clause[at], at)));
  if (!nounAt.size) return [];
  const telling = [...clause.keys()].filter(at => nounAt.has(at) || !clause[at].attached && ['color', 'texture', 'pattern'].includes(clause[at].k));
  const nounFirst = telling.some(at => clause[at].arabic && (nounAt.has(at) || isColor(clause[at]))) || (nounAt.has(telling[0]) && !nounAt.has(telling.at(-1)));
  const used = new Set();

  const after = at => {
    const words = [];
    let j = at + 1;
    // "A wedding dress, Asian woman": an origin follows its garment in Arabic only.
    for (; j < clause.length && !nounAt.has(j) && joins(clause[j]) && fits(clause[j], clause[at]) && (clause[j].k !== 'place' || clause[j].arabic) && !(clause[j].before.not && hasSize(clause[j])); j++) words.push(j);
    const {is, not} = clause[words[0]]?.before ?? {};
    // "Fur hat long blond hair": long goes on to the hair.
    let next = j;
    while (next < clause.length && !nounAt.has(next) && joins(clause[next]) && !clause[next].before.and) next++;
    const onward = next > j && nounAt.has(next) && joins(clause[next]) && clause.slice(at + 1, next).every(w => fits(w, clause[next]));
    // "Shirt white black pants": one colour each.
    const colors = [...clause.keys()].filter(k => k > at && k < next && isColor(clause[k]));
    if (!nounFirst && nounAt.has(next) && colors.length > 1 && !clause[colors[1]].before.and && !clause[next].before.and) return words.filter(k => k <= colors[0]);
    if (nounFirst || !nounAt.has(j) && !onward || is || clause[j].before.and) return words;
    return not ? words.slice(0, 1) : []; // "jeans white shirt": white is the shirt's
  };
  const before = at => {
    const noun = clause[at], near = [], beyond = [];
    if (noun.before.and && [...nounAt].some(k => k < at)) return near; // "hoodie red and jeans"
    const describesPerson = PEOPLE.has(clause[at + 1]?.k) && joins(clause[at + 1]); // "a tall dark haired man"
    for (let j = at - 1; j >= 0 && !used.has(j) && !nounAt.has(j) && joins(clause[j + 1]) && !clause[j + 1].before.not; j--) {
      const w = clause[j], touching = j === at - 1;
      if (w.before.is && (used.size || PEOPLE.has(clause[j - 1]?.k))) break; // "hair is black": taken by the noun before it
      if (w.before.not && near.length && nounAt.has(j - 1)) break; // "a shirt not red and blue jeans"
      if (w.quality) continue; // "old dirty jeans"
      if (w.k === 'age' && ['garment', 'part'].includes(noun.k) && clause.slice(j + 1, at).every(i => i.quality) && (noun.part === 'clothes' || at - j > 1)) { near.push(j); continue; }
      if (isColor(w) && COMPLEXION.has(w.color.name) && noun.part === 'hair' && near.some(k => isDye(clause[k])) && !clause[j + 1].before.and) break;
      // "Chubby cheeks", "a fat nose"
      if (touching && BODY_PART.test(noun.phrase) && w.k === 'body' && w.kind === 'build') { near.push(j); continue; }
      const usable = w.k === 'place' ? fits(w, noun) && near.every(k => clause[k].style === 'traditional')
        : w.k === 'role' ? touching && noun.k === 'garment' && namesKind(w, noun, j > 0) : fits(w, noun);
      if (!usable && noun.k !== 'garment' && ['place', 'mood'].includes(w.k)) continue; // "with sad brown eyes"
      if (!usable && clause[j + 1].before.and) break; // "has a belly and moustache"
      if (usable && !beyond.length) near.push(j);
      else if (usable || TRAITS.has(w.k)) beyond.push(j);
      else break;
      const opens = w.before.in || w.before.wear || w.before.with || (w.before.det && noun.k !== 'part');
      if (opens) return describesPerson ? near : [...near, ...beyond];
    }
    return near;
  };

  const groups = [];
  for (const at of nounAt) {
    let words = nounFirst ? [] : before(at);
    if (!words.length) words = after(at);
    // "Curly afro big", "striped skirt red": a size or a colour at the very end.
    else if (at === clause.length - 2 && joins(clause[at + 1]) && !clause[at + 1].before.not && fits(clause[at + 1], clause[at])
      && (hasSize(clause[at + 1], ['short', 'medium', 'long', 'big']) || isColor(clause[at + 1]) && !words.some(k => isColor(clause[k])))) words.push(at + 1);
    for (let k = at + 1; clause[k]?.attached; k++) if (!words.includes(k)) words.push(k);
    for (const k of [at, ...words]) used.add(k);
    groups.push({noun: clause[at], words: words.sort((a, b) => a - b).map(k => clause[k])});
  }
  // "hair and eyes black", "black hair and eyes": one colour for both, but not for a beard and a jacket.
  const bodily = g => g.noun.k === 'part' || g.noun.k === 'beard';
  for (const [i, g] of groups.entries()) {
    const back = groups[i - 1], next = groups[i + 1];
    const from = !bodily(g) ? null : g.noun.before.and && back?.words.length && bodily(back) ? back : nounFirst && next?.noun.before.and && next.words.length && bodily(next) ? next : null;
    if (g.words.length || !from) continue;
    // Green eyes do not make a green beard.
    const eyes = [g, from].some(x => x.noun.part === 'eyes');
    g.shared = from.words.filter(w => isColor(w) && fits(w, g.noun) && (!eyes || w.color.tone !== undefined));
  }
  return groups;
}

const strong = degree => (degree ?? 1);

function hairFact(words, not) {
  const fact = {k: 'hair', find: [], colors: [], not};
  for (const w of words) {
    if (isColor(w)) fact.colors.push(w.color);
    else if (w.k === 'texture') { fact.texture = w.texture; fact.strands ??= w.strands; }
    else if (w.k === 'cut') {
      Object.assign(fact, {length: w.length ?? fact.length, texture: w.texture ?? fact.texture, strands: w.strands ?? fact.strands, bangs: w.bangs ?? fact.bangs, bald: w.bald, style: w.label ?? fact.style, exact: w.exact});
      if (w.find) fact.find.push(w.phrase, ...w.find);
      if (w.color) fact.colors.push(COLORS[w.color]);
    } else if (['short', 'medium', 'long'].includes(w.size)) fact.length = w.size === 'short' && strong(w.before.degree) > 1.2 ? 'buzz' : w.size;
    else if (w.size === 'big') fact.big = true;
    else if (w.size) fact.find.push(w.size, 'voluminous');
  }
  return fact;
}
const wordName = w => (w.color?.name ?? w.size ?? w.texture ?? (w.k === 'cut' || w.k === 'role' ? w.phrase : w.label) ?? w.pattern ?? w.style ?? w.text).replace(/^hair (?=up|down)/, '');
const degreeName = d => !d ? '' : d >= 1.6 ? 'extremely ' : d > 1.2 ? 'very ' : d < .6 ? 'slightly ' : '';
/** "skinny" is "very thin" already, so "super skinny" is "extremely thin". */
const withDegree = (degree, name) => degree > 1.2 && name.startsWith('very ') ? name.replace('very', 'extremely') : degreeName(degree) + name;
const nameAll = words => [...new Set(words.map(w => withDegree(w.before?.degree, wordName(w))))].join(', ');

/** Skin colours that no person has are kept for blue aliens and green orcs. */
function skinFact(words) {
  const fact = {k: 'skin'};
  for (const w of words) {
    if (w.k === 'skin') Object.assign(fact, w.set, w.tone !== undefined && {tone: w.tone});
    else if (!isColor(w)) continue; // "with beautiful skin"
    else if (w.color.tone !== undefined) {
      const push = strong(w.before.degree) - 1;
      fact.tone = w.color.tone + (w.color.tone > 4 ? 1 : -1) * push * 3;
      fact.relative = w.shade !== undefined;
    } else if (w.color.name === 'red') fact.blush = .8;
    else if (w.color.cloth) fact.hex = w.color.custom ? w.color.cloth : mix(w.color.cloth, '#c8906b', .2);
  }
  return fact;
}

/** "dark lipstick" is a darker shade of its usual red. */
const toned = (word, usual) => word?.shade ? mix(usual, {dark: '#14060a', deep: '#14060a'}[word.shade] ?? '#ffe9e4', .5) : word?.color.cloth ?? usual;

const typed = (text, first, last) => text.slice(first.from, last.to).toLowerCase().replace(/[-\s]+/g, ' ');

function wearFact(noun, words, refused) {
  const garment = noun.garment;
  const inOrder = [...words, noun].sort((a, b) => a.from - b.from);
  return {
    k: 'wear', garment, slots: noun.slots, word: noun.phrase,
    raw: inOrder.map(i => i.read ?? '').join(' '),
    colors: refused ? [] : words.filter(isColor).map(w => w.color), avoid: refused ? words.filter(isColor).map(w => w.color) : [],
    from: words.filter(w => w.k === 'place').map(w => w.label),
    extra: words.flatMap(w => w.k === 'pattern' ? [w.pattern] : w.k === 'role' ? [w.phrase] : hasSize(w) && ['short', 'long', 'medium'].includes(w.size) ? [w.size] : []),
    patterns: words.filter(w => w.k === 'pattern').map(w => w.pattern),
    styles: words.flatMap(w => w.k === 'style' ? [w.style] : w.k === 'place' ? ['traditional'] : [])
  };
}

const SOBER = /black|navy|grey|brown|beige|white|dark blue/;

/** refused: "a shirt, not black". */
function groupReading({noun, words, shared}, not, refused) {
  const all = shared?.length ? shared : words, name = nameAll(all.filter(w => w.k !== 'look' && w.k !== 'age' && w.k !== 'mood'));
  const label = (title, plain) => not ? `${title}: not ${name || plain}` : name ? `${title}: ${name}` : plain;
  const colors = all.filter(isColor).map(w => w.color);
  switch (channel(noun)) {
    case 'hair': return !name && not ? {kind: 'hair', label: 'Hair: bald', fact: hairFact([{k: 'cut', length: 'bald', bald: true}])} : name && {kind: 'hair', label: label('Hair', 'hair'), fact: hairFact(all, not)};
    case 'cut': {
      const own = [...words, noun];
      return {kind: 'hair', label: `Hair: ${not ? 'no ' : ''}${nameAll([...words, {label: noun.phrase}])}`, fact: hairFact(own, not)};
    }
    case 'skin': return name && {kind: 'skin', label: label('Skin', 'skin'), fact: not ? {k: 'skin', notTone: skinFact(all).tone} : skinFact(all)};
    case 'eyes': return colors.length > 0 && {kind: 'eyes', label: label('Eyes', 'eyes'), fact: {k: 'eyes', color: colors[0], not}};
    case 'lips': return colors.length > 0 && !not && {kind: 'makeup', label: label('Lips', 'lips'), fact: {k: 'makeup', lips: colors[0].cloth}};
    case 'brows': return (name || noun.find) && !not && {kind: 'brows', label: label('Eyebrows', `Eyebrows: ${noun.phrase}`), fact: {
      k: 'brows', color: colors[0], find: [...noun.find ?? []].concat(all.flatMap(w => isColor(w) ? [] : w.k === 'brow' ? [w.label] : w.texture ? [w.texture] : w.size === 'thin' ? ['thin'] : w.size ? ['thick', 'full', 'bushy'] : ['bushy', 'thick']))
    }};
    case 'lashes': return (noun.find || words.length > 0) && !not && {kind: 'makeup', label: label('Eyelashes', 'eyelashes'), fact: {k: 'lashes', find: noun.find ?? (words.some(w => w.size === 'short') ? ['short'] : ['dramatic', 'long', 'full'])}};
    case 'beard': {
      if (noun.none || not) return {kind: 'beard', label: noun.kind === 'moustache' ? 'Moustache: none' : 'Beard: none', fact: {k: 'beard', none: noun.kind ?? 'all'}};
      const size = all.map(w => w.size).filter(Boolean), title = upper(noun.label);
      const sizes = [...size.map(s => `${s === 'thick' || s === 'big' ? 'full' : s} ${noun.kind}`), ...size.map(s => s === 'long' ? 'full beard' : s)];
      return {kind: 'beard', label: name ? `${title}: ${name}` : `Facial hair: ${noun.label}`, fact: {
        k: 'beard', kind: noun.kind, color: colors[0], find: noun.label === 'beard' ? [...sizes, ...noun.find] : [...noun.find, ...sizes]
      }};
    }
    case 'makeup': {
      if (not) return {kind: 'makeup', label: 'Make-up: none', fact: {k: 'makeup', none: noun.part}};
      const color = toned(all.find(isColor), noun.color), soft = Math.min(1, .5 * strong(noun.before.degree));
      const fact = {k: 'makeup'};
      if (noun.part === 'lips' || noun.part === 'all') fact.lips = color;
      if (noun.part === 'shadow' || noun.part === 'all') fact.shadow = noun.part === 'all' ? '#5b4048' : color;
      if (noun.part === 'blush' || noun.part === 'all') fact.blush = soft;
      return {kind: 'makeup', label: name ? `${upper(noun.label)}: ${name}` : `Make-up: ${noun.part === 'all' ? 'full' : noun.label}`, fact};
    }
    case 'clothes': return name && {kind: 'clothes', label: label('Clothes', 'clothes'), fact: {
      ...wearFact(noun, all), k: 'clothes', not, all: noun.before.all || words[0]?.before.all
    }};
    case 'garment': {
      // "A black costume" is a suit in French and Arabic.
      if (noun.garment === 'costume' && colors.some(c => SOBER.test(c.name))) noun = {...noun, garment: 'suit', slots: undefined, phrase: 'suit'};
      const title = noun.phrase.replace(/^in (a )?/, '');
      if (not) return {kind: 'clothes', label: `${upper(title)}: none`, fact: {...wearFact(noun, words), k: 'without'}};
      return {kind: 'clothes', label: name ? `${upper(title)}: ${refused ? 'not ' : ''}${name}` : `Wearing: ${title}`, fact: wearFact(noun, words, refused)};
    }
  }
  return null;
}

// What a colour word can mean on its own. The order is fixed, so that a saved choice keeps its number.
const ANCESTRY = {black: 'Black', white: 'White', brown: 'Brown'};
const NOT_SKIN = new Set(['pink', 'yellow', 'gold', 'copper', 'honey', 'peach', 'deep']);

function colorReadings({color, before}, not) {
  const {name} = color, readings = [];
  if (ANCESTRY[name]) readings.push({kind: 'ancestry', label: `Ancestry: ${before.mix === 'half' ? 'half ' : ''}${ANCESTRY[name]}`, fact: {k: 'ancestry', color: true, name: ANCESTRY[name], places: [{region: name, half: before.mix === 'half'}]}});
  if (color.tone !== undefined && !NOT_SKIN.has(name)) readings.push({kind: 'skin', label: `Skin: ${degreeName(before.degree)}${name}`, fact: skinFact([{k: 'color', color, before}])});
  if (color.hair) readings.push({kind: 'hair', label: `Hair: ${name}`, fact: {k: 'hair', find: [], colors: [color]}});
  if (color.eyes) readings.push({kind: 'eyes', label: `Eyes: ${name}`, fact: {k: 'eyes', color}});
  if (color.cloth) readings.push({kind: 'clothes', label: `Clothes: ${name}`, fact: {k: 'clothes', colors: [color], extra: [], patterns: [], styles: [], all: before.all}});
  if (!not) return readings;
  return readings.map(({kind, label, fact}) => ({kind, label: label.replace(': ', ': not '), fact: fact.k === 'ancestry' ? {...fact, k: 'notAncestry'}
    : fact.k === 'skin' ? {k: 'skin', notTone: fact.tone} : {...fact, not: true}}));
}

/** Which reading a free colour word gets, best first, skipping what has a colour already. */
function wishes(color, context) {
  const {name} = color;
  if (ANCESTRY[name]) return context.ancestry ? ['hair', 'skin', 'eyes', 'clothes'] : ['ancestry', 'hair', 'skin', 'clothes'];
  if (color.tone !== undefined && !NOT_SKIN.has(name)) return ['skin', 'hair', 'clothes'];
  if (['hazel', 'honey', 'amber'].includes(name)) return ['eyes', 'hair', 'clothes'];
  if (/blond|grey|silver|ginger|auburn|platinum|salt|chestnut|copper/.test(name)) return ['hair', 'clothes', 'eyes'];
  return ['clothes', 'eyes', 'hair'];
}

/** Readings of an item that no noun claimed. */
function aloneReadings(item, not, text) {
  const {before} = item, degree = strong(before.degree), very = degreeName(before.degree), no = not ? 'not ' : '';
  switch (item.k) {
    case 'religion': return [{kind: 'gender', label: `Gender: ${item.hint ? 'man' : 'woman'}`, fact: {k: 'gender', gender: item.hint, weak: true}}];
    case 'several':
    case 'person': {
      if (item.gender === undefined && item.lean === undefined) return [];
      const label = not ? `Gender: not ${item.label}` : item.age ? `Person: ${item.label}` : `Gender: ${item.label}`;
      return [{kind: 'gender', label, fact: {k: 'gender', gender: not ? 1 - (item.gender ?? .5) : item.gender, lean: item.lean, weak: item.weak, age: not ? undefined : item.age, minor: item.minor}}];
    }
    case 'age': {
      const range = not ? item.not : degree > 1.2 ? item.very ?? item.range : degree < .6 ? item.slightly ?? item.range : item.range;
      return [{kind: 'age', label: `Age: ${no}${very}${item.label}`, fact: {k: 'age', range, minor: item.minor, not}}];
    }
    case 'number': {
      const n = Math.round(item.value);
      if (item.kind === 'age') return [{kind: 'age', label: `Age: ${n < 18 ? 'young adult' : n}`, fact: {k: 'age', years: n}}];
      if (item.kind === 'height') return [{kind: 'height', label: `Height: ${n} cm`, fact: {k: 'height', cm: n}}];
      return [{kind: 'build', label: `Weight: ${n} kg`, fact: {k: 'build', kg: n}}];
    }
    case 'body': {
      if (item.kind === 'size') return item.size === 'long' ? [{kind: 'hair', label: `Hair: ${no}long`, fact: hairFact([item], not)}] : [];
      const fact = {k: item.kind === 'height' ? 'height' : 'build'};
      if (item.height !== undefined) fact.step = not ? (item.kind === 'height' ? item.not : 0) : item.height * (degree > 1 ? 1 + (degree - 1) * 1.7 : degree);
      if (item.weight !== undefined) fact.weight = not ? item.not : AVERAGE_WEIGHT + (item.weight - AVERAGE_WEIGHT) * degree;
      fact.not = not;
      if (item.muscle !== undefined) fact.muscle = not ? 0 : item.muscle * degree;
      const readings = [{kind: item.kind, label: `${item.kind === 'height' ? 'Height' : 'Build'}: ${no}${withDegree(degree, item.label)}`, fact}];
      if (item.size === 'short' || (item.size === 'long' && item.arabic)) readings.push({kind: 'hair', label: `Hair: ${very}${item.size}`, fact: hairFact([item])});
      return readings;
    }
    case 'look': {
      const by = not ? (item.by > 0 ? -.1 : .35) : item.by * degree;
      return [{kind: 'looks', label: `Looks: ${no}${withDegree(degree, item.label)}`, fact: {k: 'look', by, not, expression: not ? undefined : item.expression, hint: item.gender ?? item.hint}}];
    }
    case 'place': {
      const name = before.mix === 'half' ? `half ${item.label}` : item.label;
      const places = (item.regions ?? [item.region]).map(region => ({region, half: before.mix === 'half'}));
      return [{kind: 'ancestry', label: `Ancestry: ${no}${name}`, fact: {k: not ? 'notAncestry' : 'ancestry', places, name: item.label, hint: item.gender ?? item.hint}}];
    }
    case 'color': return colorReadings(item, not);
    case 'skin': {
      const set = not ? item.off : Object.fromEntries(Object.entries(item.set ?? {}).map(([key, v]) => [key, Math.min(1, v * degree)]));
      return [{kind: 'skin', label: not ? `${upper(item.label)}: none` : `Skin: ${very}${item.label}`, fact: {k: 'skin', ...set, ...(!not && item.tone !== undefined && {tone: item.tone})}}];
    }
    case 'cut': return not && item.bald ? [{kind: 'hair', label: 'Hair: not bald', fact: {k: 'hair', find: [], colors: [], hairy: true}}]
      : [{kind: 'hair', label: `Hair: ${item.bald ? item.label : no + wordName(item)}`, fact: hairFact([item], not)}];
    case 'texture': return [{kind: 'hair', label: `Hair: ${no}${item.texture}`, fact: hairFact([item], not)}];
    case 'pattern': return not ? [] : [{kind: 'clothes', label: `Clothes: ${item.pattern}`, fact: {k: 'clothes', colors: [], extra: [item.pattern], patterns: [item.pattern], styles: []}}];
    case 'style': return [{kind: 'style', label: `Style: ${no}${item.phrase.replace(/^(in|at|on|for|going to)( an?| the)? | (style|clothes|outfit)$/g, '')}`, fact: {k: 'style', style: item.style, not}}];
    case 'hint': return [{kind: 'clothes', label: `Clothes: ${item.phrase}`, fact: {k: 'clothes', colors: [], extra: [item.phrase], patterns: [], styles: [], hint: true}}];
    case 'role': return not ? [] : [{kind: 'role', label: `Outfit: ${item.phrase.replace(/^(like|at|for|going to|in)( an?)? /, '')}`, fact: {k: 'role', role: item.role, gender: item.gender, word: item.phrase}}];
    case 'mood': return [{kind: 'mood', label: `Mood: ${no}${very}${item.label}`, fact: {k: 'mood', face: item.face, by: degree, act: item.act, not}}];
    case 'action': return not ? [] : [{kind: 'action', label: `Action: ${item.label}`, fact: {k: 'action', action: item.action, want: item.want, category: item.category, ground: item.ground, any: item.any, word: typed(text, item, item), hint: OWN.find(([word]) => word.test(item.read))?.[1]}}];
    case 'barefoot': return [{kind: 'clothes', label: 'Shoes: none', fact: {k: 'without', garment: 'shoes', raw: 'shoes', extra: []}}];
  }
  return [];
}

const OWN = [[/\bhis\b/, 1], [/\bher\b/, 0]]; // "a judge shaking his head"
const ARCHERS = new Set(['elf', 'hunter', 'warrior', 'samurai', 'viking', 'gladiator', 'villager']);
const MOVING = new Set(['walk', 'run', 'dance', 'jump', 'fight', 'kick', 'swim', 'climb', 'soccer', 'basket', 'tennis', 'throw', 'wave', 'cook', 'clean']);

/** "She bows", but "a bow in her hair" and "an elf with a bow". */
function bow(item, previous, next, others) {
  const {before} = item;
  if (others.some(i => i.action === 'archery' || i.k === 'role' && ARCHERS.has(i.role)) && (before.with || before.det)) return {...item.arrows, k: 'action'};
  const ribbon = before.det || before.with || before.wear || (previous && joins(item) && (isColor(previous) || hasSize(previous))) || (next?.part === 'hair' && next.before.in);
  return ribbon ? {k: 'missing', worn: true} : null;
}

/** What a word means between its neighbours: something to change, null to leave it as it is, or false to leave it out. */
function meant(item, at, all) {
  const previous = all[at - 1], next = all[at + 1];
  if (item.arrows) return bow(item, previous, next, all);
  if (item.role && item.phrase === 'medieval' && next?.k === 'role' && joins(next)) return false; // "a medieval knight"
  if (item.phrase === 'mask' && all.some(i => MEDICS.has(i.role))) return {phrase: 'surgical mask'};
  const goesOn = next && joins(next) && !next.before.and && (NOUNS.has(next.k) || PEOPLE.has(next.k) || isColor(next));
  // "Glasses, coffee" is a drink, "dress coffee" a colour.
  if (item.cup && !item.arabic && !goesOn && previous?.k !== 'part' && !(previous?.k === 'garment' && joins(item) && !EYEWEAR.test(previous.garment))) return {...item.cup, color: undefined};
  if (!previous) return null;
  // "A man in short", "in a red short", "t-shirt and short".
  const first = isColor(previous) && joins(item) ? previous : item;
  if (item.size === 'short' && item.k === 'body' && !item.arabic && !goesOn && (first.before.in || first.before.wear || previous.k === 'garment' && item.before.and)) return {k: 'garment', garment: 'shorts', phrase: 'shorts'};
  if (item.garment === 'uniform' && /school/.test(previous.phrase)) return {k: 'role', role: 'pupil', phrase: 'school uniform'}; // "school girl uniform"
  if (item.arabic) {
    // One word for "big" and "old".
    if (item.k === 'age' && item.size && NOUNS.has(previous.k) && joins(item)) return {k: 'body', kind: 'size', label: item.size};
    // Wide trousers are baggy, wide eyes are big.
    if (item.pattern === 'baggy' && all.slice(0, at).findLast(i => !isColor(i))?.k === 'part') return {k: 'body', kind: 'size', size: 'big', label: 'big'};
    if (previous.k === 'garment' && joins(item) && !item.before.and) {
      if (item.garment === 'jeans') return {k: 'pattern', pattern: 'denim', attached: true};
      if (item.part === 'skin') return {k: 'pattern', pattern: 'leather', attached: true};
    }
    // "Sitting" before another verb only says that it goes on.
    if (next?.action && item.action === 'sit' && MOVING.has(next.action) && joins(next) && !next.before.and) return false;
  }
  // "A dress with flowers", "a shirt with red stripes".
  const pattern = item.k === 'pattern' ? item.pattern : /^(flowers?|roses?)$/.test(item.phrase) ? 'floral' : null, tinted = isColor(previous) && previous.before.with;
  const worn = all[at - (tinted ? 2 : 1)];
  if (pattern && (tinted || item.before.with) && (worn?.k === 'garment' || worn?.part === 'clothes')) return {k: 'pattern', pattern, attached: true, before: {}};
  return null;
}

/** The items as they are meant, without those that say nothing. */
function settle(found) {
  const changes = found.map(meant);
  return found.flatMap((item, at) => {
    if (changes[at] === false || changes[at + 1]?.attached && found[at + 1].k !== 'garment' && isColor(item) && item.before.with) return [];
    return [{...item, ...changes[at]}];
  });
}

/** A movement and what tells it better: "talking" on "the phone". */
const TOLD = {talk: ['phone'], fight: ['armed', 'sword', 'archery', 'spear'], work: ['type', 'write', 'hammer', 'repair', 'garden', 'cook'], exercise: ['lift', 'squat', 'yoga', 'stretch', 'fight', 'kick', 'run', 'jump', 'flip', 'climb', 'swim'], drink: ['smoke']};

/**
 * items from reader.js -> {chips, asides}. A chip is {id, text, from, to, readings, reading}, where
 * `reading` is the index of the reading in use, or -1 when the person switched the chip off.
 * features: what features.js took out of the text before.
 * asides: pieces of the text to mention in the notes.
 */
export function interpret(found, text, choices = {}, features = []) {
  const items = mergeColors(settle(found).map(i => ({...i, text: text.slice(i.from, i.to)})));
  const asides = {missing: [], religion: [], unseen: [], several: [], dressed: [], slur: []};
  const clauses = [];
  for (const [i, item] of items.entries()) {
    // "black/white shirt" is one shirt; "Asia/black/ugly" is a list.
    if (item.before.slash && isColor(item) && isColor(items[i - 1])) item.before = {and: true};
    if (item.before.brk || !clauses.length) clauses.push([]);
    clauses.at(-1).push(item);
  }
  const drafts = [];
  let lastNot = false, wide = false, lastKind = null;
  const negated = (item, first) => {
    // "no beard or hat", "without glasses and beard", but "no beard and glasses" has the glasses.
    const both = first.before.and && lastNot && first === item && (wide || !NOUNS.has(item.k) && item.k === lastKind);
    wide = lastNot && wide && both || Boolean(first.before.wide);
    lastNot = Boolean(first.before.not || (first.before.or && lastNot) || both);
    lastKind = item.k;
    return lastNot;
  };

  /** Forgets the last thing of the same kind. */
  const takeBack = ({kind, fact}) => {
    const at = drafts.findLastIndex(d => d.readings[0].kind === kind && d.readings[0].fact.k === fact.k);
    if (at >= 0) drafts.splice(at, 1);
  };
  /** Whether a movement goes on telling the one before it: "drinks" and "coffee", "talking" and "phone". */
  const told = item => {
    const last = drafts.at(-1), {fact} = last?.readings[0] ?? {};
    if (fact?.k !== 'action') return false;
    if (TOLD[fact.action]?.includes(item.action)) last.readings = aloneReadings(item, false, text);
    else if (item.before.brk || fact.action !== item.action) return false;
    last.to = item.to;
    return true;
  };

  for (const clause of clauses) {
    const groups = bindClause(clause), claimed = new Map();
    for (const g of groups) for (const item of [g.noun, ...g.words]) claimed.set(item, g);
    const mixing = clause.some(i => i.before.mix), done = new Set();
    let last = null;
    for (const [at, item] of clause.entries()) {
      const group = claimed.get(item);
      if (group) {
        if (done.has(group)) continue;
        done.add(group);
        const members = [group.noun, ...group.words].sort((a, b) => a.from - b.from);
        const not = negated(group.noun, members[0]) || Boolean(group.noun.before.not);
        const refused = !not && group.words.length > 0 && group.words.every(w => isColor(w) && w.before.not && w.from > group.noun.from);
        const span = {from: members[0].from, to: Math.max(...members.map(m => m.to))};
        if (group.noun.k === 'missing' || (group.noun.part && ['eyes', 'lips'].includes(group.noun.part) && members.length > 1 && !members.some(isColor))) {
          if (!not) asides.missing.push(span);
          continue;
        }
        // "Old clothes", "ugly dirty clothes"
        if (group.noun.part === 'clothes' && members.length > 1 && !not && group.words.every(w => ['age', 'look'].includes(w.k))) asides.missing.push(span);
        const motley = group.noun.part === 'hair' && group.words.filter(w => w.pattern);
        if (motley?.length) {
          asides.missing.push(span);
          group.words = group.words.filter(w => !w.pattern);
        }
        if (not && ['brows', 'lashes'].includes(group.noun.part)) asides.missing.push(span);
        // "Police uniform" is one wish, and an astronaut in a suit wears that of an astronaut; a chef in a suit does not.
        const {garment, phrase, before} = group.noun, job = clause[at - 1]?.k === 'role' && ROLE[clause[at - 1].role];
        const other = garment === 'suit' && (phrase !== 'suit' || !/suit/.test([job.want, job.parts]) && (before.in || before.wear || before.with || before.and || before.det));
        if (job && (GENERIC.has(garment) && !other || group.noun.part === 'clothes') && members.length === 1 && last) { last.to = span.to; continue; }
        const reading = groupReading(group, not || refused && group.noun.k !== 'garment', refused);
        if (reading) {
          if (members[0].before.fix) takeBack(reading);
          drafts.push(last = {...span, readings: [reading], reading: 0});
        }
        continue;
      }
      if (asides[item.k]) {
        asides[item.k].push(item);
        if (item.gender === undefined && item.hint === undefined) continue;
      }
      // "A man, no, a woman" and "a man no a woman" change their mind.
      const other = item.k === 'person' && item.before.no && item.before.det && drafts.some(d => d.readings[0].kind === 'gender');
      const not = negated(item, item) && !other, readings = aloneReadings(item, not, text);
      if (!readings.length) continue;
      if (other || item.before.fix) takeBack(readings[0]);
      if (item.k === 'action' && !not && told(item)) continue;
      const draft = {from: item.from, to: item.to, readings, reading: 0, hint: item.hint};
      if (isColor(item)) {
        draft.reading = null;
        draft.color = item.color;
        const place = settled(clause, at, mixing, drafts.at(-1));
        const index = readings.findIndex(r => r.kind === place);
        if (index >= 0) draft.reading = index;
      }
      drafts.push(last = draft);
    }
  }
  for (const {name, label, set, from, to} of features) {
    const next = drafts.findIndex(d => d.from > from);
    drafts.splice(next < 0 ? drafts.length : next, 0, {from, to, readings: [{kind: 'looks', label: `${name}: ${label}`, fact: {k: 'sculpt', set}}], reading: 0});
  }
  // Each once, and "dirty" not again when "old dirty clothes" is there.
  const outer = list => list.filter(a => !list.some(b => b !== a && b.from <= a.from && b.to >= a.to && b.to - b.from > a.to - a.from)).map(({from, to}) => text.slice(from, to));
  return {chips: number(drafts, text, choices), asides: Object.fromEntries(Object.entries(asides).map(([kind, list]) => [kind, outer(list)]))};
}

/** Where people come in several colours, so that "black" says which. */
const TOLD_BY_COLOR = new Set(['african', 'european', 'american', 'british', 'french', 'brazilian', 'south_african', 'sub_saharan', 'sudanese', 'horn_african', 'caribbean', 'latin']);

/** The reading that the words around a free colour force on it, if any. */
function settled(clause, at, mixing, previous) {
  const item = clause[at], {before, color} = item, ethnic = ANCESTRY[color.name];
  if (before.in || before.wear || before.all) return 'clothes';
  if (before.and && at && isColor(clause[at - 1]) && previous?.color === clause[at - 1].color && previous.reading !== null) return previous.readings[previous.reading].kind;
  if (mixing && ethnic) return 'ancestry';
  let j = at + 1, place = null;
  while (j < clause.length && joins(clause[j]) && BESIDE_PERSON.has(clause[j].k)) { if (clause[j].k === 'place') place ??= clause[j]; j++; }
  const beforePerson = j < clause.length && joins(clause[j]) && PEOPLE.has(clause[j].k);
  const afterPerson = at > 0 && PEOPLE.has(clause[at - 1].k) && joins(item);
  const skin = color.tone !== undefined && !NOT_SKIN.has(color.name), last = clause[at - 1];
  if (last?.k === 'role' && joins(item) && ROLE[last.role].style === 'fantasy') return 'clothes'; // "ninja black"
  if (beforePerson) return ethnic ? 'ancestry' : skin ? 'skin' : null;
  if (ethnic && place && at + 1 === clause.indexOf(place) && TOLD_BY_COLOR.has(place.region)) return 'ancestry';
  if (ethnic && last?.k === 'place' && joins(item) && TOLD_BY_COLOR.has(last.region)) return 'ancestry'; // the Arabic order
  return afterPerson && skin && !ethnic ? 'skin' : null;
}

function number(drafts, text, choices) {
  const count = new Map(), given = {ancestry: false, taken: new Set()};
  const note = chip => {
    if (chip.reading === null || chip.reading < 0) return;
    const {fact} = chip.readings[chip.reading];
    if (fact.k === 'ancestry') given.ancestry = true;
    if (fact.k === 'hair' && (fact.colors.length || fact.bald)) given.taken.add('hair');
    if (fact.k === 'skin' && (fact.tone !== undefined || fact.hex)) given.taken.add('skin');
    if (fact.k === 'eyes') given.taken.add('eyes');
    if ((fact.k === 'clothes' || fact.k === 'wear') && fact.colors.length) given.taken.add('clothes');
  };
  const chips = drafts.map(draft => {
    const word = text.slice(draft.from, draft.to), key = word.toLowerCase().replace(/\s+/g, ' ');
    count.set(key, (count.get(key) ?? 0) + 1);
    const chip = {...draft, id: `${key}:${count.get(key)}`, text: word}, choice = choices[chip.id];
    if (choice === 'off') chip.reading = -1;
    else if (Number.isInteger(choice) && chip.readings[choice]) chip.reading = choice;
    note(chip);
    return chip;
  });
  // Colour words nobody claimed: each takes the likeliest place that is still free.
  for (const chip of chips) {
    if (chip.reading !== null) continue;
    const kinds = wishes(chip.color, given).filter(kind => chip.readings.some(r => r.kind === kind));
    const kind = kinds.find(k => !given.taken.has(k)) ?? kinds[0];
    chip.reading = Math.max(0, chip.readings.findIndex(r => r.kind === kind));
    note(chip);
  }
  // "a man in his forties", "a hijabi in a blue hijab": one of them is enough.
  const sexes = new Set(), plain = f => f.k === 'wear' && !f.colors.length && !f.avoid.length && !f.extra.length && !f.styles.length && !f.from.length;
  return chips.filter((chip, at) => {
    const {readings: [{fact}], reading} = chip;
    if (plain(fact) && chips.some((c, i) => i !== at && c.readings[0].fact.k === 'wear' && c.readings[0].fact.garment === fact.garment && !plain(c.readings[0].fact))) return false;
    if (fact.k !== 'gender' || fact.gender === undefined) return true;
    if (fact.weak && (sexes.has(fact.gender) || chips.some(c => c.reading >= 0 && c.readings[0].fact.k === 'gender' && c.readings[0].fact.gender === fact.gender && !c.readings[0].fact.weak))) return false;
    if (reading >= 0) sexes.add(fact.gender);
    return true;
  });
}

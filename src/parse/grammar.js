// Decides which describing word belongs to which noun, and what words like "black" mean
// when they stand alone. The result is a list of chips, each with its possible readings.
import {COLORS, customColor, mix, shaded, TONES} from './colors.js';
import {AVERAGE_WEIGHT} from './people.js';
import {ROLE} from './roles.js';

const upper = s => s && s[0].toUpperCase() + s.slice(1);
const joins = item => !item.before.brk && !item.before.in && !item.before.wear && !item.before.with;
const isColor = item => item?.k === 'color';
const hasSize = (item, sizes) => item.k === 'body' && item.size && (!sizes || sizes.includes(item.size)) && (item.label !== 'tall' || item.arabic);

const NOUNS = new Set(['part', 'garment', 'beard', 'makeup', 'missing', 'cut']);
const GENERIC = new Set(['uniform', 'costume', 'suit']);
const PEOPLE = new Set(['person', 'role']);
/** "Military pants" are a kind of pants, but "hacker hoodie" is a hacker in a hoodie. */
const ARMED = /^(military|army|navy|police|karate|football|basketball|doctor|chef|nurse|pilot|school)$/;
/** Words that describe a person, or a garment in "an ugly old sweater". */
const TRAITS = new Set(['body', 'age', 'look', 'mood', 'place']);
/** What may stand between a colour and the person it describes. */
const BESIDE_PERSON = new Set([...TRAITS, 'skin', 'texture', 'style', 'color', 'number']);

const hairWord = i => isColor(i) || i.k === 'texture' || (i.k === 'cut' && !i.bald) || hasSize(i, ['short', 'medium', 'long', 'thick', 'thin', 'big']);
const wearWord = i => isColor(i) || i.k === 'pattern' || i.k === 'style' || i.k === 'place' || hasSize(i);
const FITS = {
  hair: hairWord,
  skin: i => isColor(i) || (i.k === 'skin' && !i.noun),
  eyes: i => isColor(i) || hasSize(i, ['big', 'small', 'thin']),
  lips: i => isColor(i) || hasSize(i, ['big', 'small', 'thin', 'thick']),
  brows: i => isColor(i) || i.k === 'brow' || i.texture === 'straight' || hasSize(i, ['thin', 'thick', 'big', 'long']) || i.label === 'messy',
  lashes: i => isColor(i) || hasSize(i),
  clothes: wearWord,
  garment: wearWord,
  beard: i => isColor(i) || i.k === 'texture' || hasSize(i) || i.label === 'messy',
  cut: hairWord,
  makeup: isColor,
  missing: i => isColor(i) || hasSize(i) || i.k === 'pattern'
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

/** Binds describing words to nouns inside one clause. Returns [{noun, words, shared}]. */
function bindClause(clause) {
  const isNoun = (item, at) => {
    if (!NOUNS.has(item.k) || item.bald || (item.k === 'cut' && item.color)) return false;
    if (item.k !== 'cut') return true;
    // "braided hair": the style describes the hair that follows.
    let j = at + 1;
    while (j < clause.length && joins(clause[j]) && hairWord(clause[j])) j++;
    const next = clause[j];
    return !(next && ['hair', 'brows', 'beard'].includes(next.part ?? next.k) && joins(next) && !next.before.and && fits(item, next));
  };
  const nounAt = new Set([...clause.keys()].filter(at => isNoun(clause[at], at)));
  if (!nounAt.size) return [];
  const telling = [...clause.keys()].filter(at => nounAt.has(at) || ['color', 'texture', 'pattern'].includes(clause[at].k));
  const nounFirst = [...nounAt].some(at => clause[at].arabic) || (nounAt.has(telling[0]) && !nounAt.has(telling.at(-1)));
  const used = new Set();

  const after = at => {
    const words = [];
    let j = at + 1;
    for (; j < clause.length && !nounAt.has(j) && joins(clause[j]) && fits(clause[j], clause[at]) && !(clause[j].before.not && hasSize(clause[j])); j++) words.push(j);
    const {is, not} = clause[words[0]]?.before ?? {};
    if (nounFirst || !nounAt.has(j) || is) return words;
    return not ? words.slice(0, 1) : []; // "jeans white shirt": white is the shirt's
  };
  const before = at => {
    const noun = clause[at], near = [], beyond = [];
    const describesPerson = PEOPLE.has(clause[at + 1]?.k) && joins(clause[at + 1]); // "a tall dark haired man"
    for (let j = at - 1; j >= 0 && !used.has(j) && !nounAt.has(j) && joins(clause[j + 1]) && !clause[j + 1].before.not; j--) {
      const w = clause[j], touching = j === at - 1;
      if (w.before.is && (used.size || PEOPLE.has(clause[j - 1]?.k))) break; // "hair is black": taken by the noun before it
      if (w.before.not && near.length && nounAt.has(j - 1)) break; // "a shirt not red and blue jeans"
      const usable = w.k === 'place' ? fits(w, noun) && near.every(k => clause[k].style === 'traditional')
        : w.k === 'role' ? touching && noun.k === 'garment' && (j > 0 || ARMED.test(w.phrase) || w.before.in || w.before.wear || w.before.with || w.before.det) && !GENERIC.has(noun.garment) && noun.garment !== 'lab coat' : fits(w, noun);
      if (!usable && noun.k !== 'garment' && ['place', 'mood'].includes(w.k)) continue; // "with sad brown eyes"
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
    // "Curly afro big": a size at the very end.
    else if (at === clause.length - 2 && joins(clause[at + 1]) && hasSize(clause[at + 1], ['short', 'medium', 'long', 'big']) && !clause[at + 1].before.not && fits(clause[at + 1], clause[at])) words.push(at + 1);
    for (const k of [at, ...words]) used.add(k);
    groups.push({noun: clause[at], words: words.sort((a, b) => a - b).map(k => clause[k])});
  }
  // "hair and eyes black", "black hair and eyes": one colour for both.
  for (const [i, g] of groups.entries()) {
    const back = groups[i - 1], next = groups[i + 1];
    const bodily = g.noun.k === 'part' || g.noun.k === 'beard';
    const from = bodily && g.noun.before.and && back?.words.length ? back : nounFirst && next?.noun.before.and && next.words.length ? next : null;
    if (g.words.length || !from) continue;
    g.shared = from.words.filter(w => isColor(w) && fits(w, g.noun));
  }
  return groups;
}

const named = {hair: 'Hair', skin: 'Skin', eyes: 'Eyes', brows: 'Eyebrows', lips: 'Lips', clothes: 'Clothes'};
const strong = degree => (degree ?? 1);

function hairFact(words, not) {
  const fact = {k: 'hair', find: [], colors: [], not};
  for (const w of words) {
    if (isColor(w)) fact.colors.push(w.color);
    else if (w.k === 'texture') { fact.texture = w.texture; fact.strands ??= w.strands; }
    else if (w.k === 'cut') {
      Object.assign(fact, {length: w.length ?? fact.length, texture: w.texture ?? fact.texture, strands: w.strands ?? fact.strands, bangs: w.bangs ?? fact.bangs, bald: w.bald, style: w.label ?? fact.style});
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
const nameAll = words => words.map(w => withDegree(w.before?.degree, wordName(w))).join(', ');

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
      return {kind: 'makeup', label: name ? `${upper(noun.label)}: ${name}` : `Make-up: ${noun.label}`, fact};
    }
    case 'clothes': return (name || words.length > 0) && {kind: 'clothes', label: label('Clothes', 'clothes'), fact: {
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
      return [{kind: 'looks', label: `Looks: ${no}${withDegree(degree, item.label)}`, fact: {k: 'look', by, not, expression: not ? undefined : item.expression, hint: item.gender}}];
    }
    case 'place': {
      const name = before.mix === 'half' ? `half ${item.label}` : item.label;
      const places = (item.regions ?? [item.region]).map(region => ({region, half: before.mix === 'half'}));
      return [{kind: 'ancestry', label: `Ancestry: ${no}${name}`, fact: {k: not ? 'notAncestry' : 'ancestry', places, name: item.label, hint: item.gender}}];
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
    case 'role': return not ? [] : [{kind: 'role', label: `Outfit: ${item.phrase.replace(/^like an? /, '')}`, fact: {k: 'role', role: item.role, gender: item.gender, word: item.phrase}}];
    case 'mood': return [{kind: 'mood', label: `Mood: ${no}${very}${item.label}`, fact: {k: 'mood', face: item.face, by: degree, act: item.act, not}}];
    case 'action': return not ? [] : [{kind: 'action', label: `Action: ${item.label}`, fact: {k: 'action', action: item.action, want: item.want, category: item.category, ground: item.ground, any: item.any, word: typed(text, item, item)}}];
    case 'barefoot': return [{kind: 'clothes', label: 'Shoes: none', fact: {k: 'without', garment: 'shoes', raw: 'shoes', extra: []}}];
  }
  return [];
}

/** Words that mean something else after certain words. */
function meant(item, previous) {
  // Arabic has one word for "big" and "old".
  if (item.arabic && item.k === 'age' && item.size && NOUNS.has(previous.k) && joins(item)) return {k: 'body', kind: 'size', label: item.size};
}

/**
 * items from reader.js -> {chips, asides}. A chip is {id, text, from, to, readings, reading}, where
 * `reading` is the index of the reading in use, or -1 when the person switched the chip off.
 * asides: things to mention in the notes.
 */
export function interpret(found, text, choices = {}) {
  const items = mergeColors(found.map((i, at) => ({...i, ...at && meant(i, found[at - 1]), text: text.slice(i.from, i.to)})));
  const asides = {missing: [], religion: [], several: [], dressed: []};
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
          if (!not) asides.missing.push(text.slice(span.from, span.to));
          continue;
        }
        if (not && ['brows', 'lashes'].includes(group.noun.part)) asides.missing.push(text.slice(span.from, span.to));
        const role = clause[at - 1]?.k === 'role' && (GENERIC.has(group.noun.garment) || group.noun.part === 'clothes') && members.length === 1 && last;
        if (role) { last.to = span.to; continue; } // "police uniform" is one wish
        const reading = groupReading(group, not || refused && group.noun.k !== 'garment', refused);
        if (reading) drafts.push(last = {...span, readings: [reading], reading: 0});
        continue;
      }
      if (asides[item.k]) { asides[item.k].push(item.text); continue; }
      const not = negated(item, item), readings = aloneReadings(item, not, text);
      if (!readings.length) continue;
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
  return {chips: number(drafts, text, choices), asides};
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
  // "a man in his forties": one of them is enough.
  const sexes = new Set();
  return chips.filter(({readings: [{fact}], reading}) => {
    if (fact.k !== 'gender' || fact.gender === undefined) return true;
    if (fact.weak && sexes.has(fact.gender)) return false;
    if (reading >= 0) sexes.add(fact.gender);
    return true;
  });
}

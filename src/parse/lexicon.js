// The words the reader knows: a tree of phrases, each ending in a sense {k: kind, ...}.
import {ARABIC, ARABIZI, plainArabic} from './arabic.js';
import {GARMENT, PATTERNS, STYLES} from './clothes.js';
import {COLOR_ALIASES, COLORS, TONES} from './colors.js';
import {Features} from './features.js';
import {BRANDS, FAMOUS, MENS_NAMES, ORDINARY, SKIP, SKIP_PHRASES, SLURS, WOMENS_NAMES} from './ordinary.js';
import {
  ACTIONS, AGES, BEARDS, BUILDS, CUTS, DECADES, LOOKS, MAKEUP, MISSING, MISSING_QUALITY, MISSING_WEAR, MOODS, NUMBERS, PERSON, RELIGIONS, SKIN, TEXTURES, UNSEEN
} from './people.js';
import {PLACES} from './places.js';
import {ROLE_WORDS, SELLING, WORKPLACES} from './roles.js';

const list = text => text.split(',').map(s => s.trim()).filter(Boolean);

// Plurals that are words of their own ("shorts" is not "short").
const KEEP = new Set('shorts tights boxers overalls scrubs trunks pumps flats slides shades pjs locs trainers braids aviators joggers yes his hers is as'.split(' '));
const ODD = {__proto__: null, scarves: 'scarf', wives: 'wife', knives: 'knife', feet: 'foot', teeth: 'tooth', children: 'child', elves: 'elf', hooves: 'hoof'};

/** One form for singular and plural. */
export function fold(word) {
  if (ODD[word]) return ODD[word];
  if (word.length > 5 && word.endsWith('men')) return word.slice(0, -2) + 'an';
  if (word.length < 4 || !word.endsWith('s') || /(ss|us|is)$/.test(word) || KEEP.has(word)) return word;
  if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
  return /(ss|x|ch|sh)es$/.test(word) ? word.slice(0, -2) : word.slice(0, -1);
}

const WORDS = new RegExp(String.raw`${ARABIZI}|\d+|[\p{L}\p{M}]+`, 'gu');
export const splitWords = text => /^[a-z ]*$/.test(text) ? text.split(' ').filter(Boolean)
  : text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').normalize('NFC').match(WORDS) ?? [];

export class Lexicon {
  constructor() {
    this.root = new Map();
    /** word -> 2 means something by itself, 1 only inside a phrase, 0 known but of no use here */
    this.words = new Map();
    /** "jean" -> "jeans", for words that are not used in the singular */
    this.shown = new Map();
  }

  add(phrase, sense) {
    const typed = splitWords(phrase), words = typed.map(w => fold(plainArabic(w)));
    if (!words.length) return;
    const idle = sense.k === 'skip' || sense.k === 'ordinary' || sense.name;
    let node = this.root;
    for (const word of words) {
      if (!this.words.has(word)) this.words.set(word, idle ? 0 : 1);
      else if (!idle) this.words.set(word, this.words.get(word) || 1);
      if (!node.has(word)) node.set(word, new Map());
      node = node.get(word);
    }
    if (words.length === 1 && !idle && !node.sense) {
      this.words.set(words[0], 2);
      this.shown.set(words[0], typed[0]);
    }
    node.sense ??= {phrase, ...sense};
  }

  addAll(phrases, sense) { for (const p of list(phrases)) this.add(p, sense); }

  /** The longest phrase starting at tokens[i]. */
  find(tokens, i) {
    let node = this.root, best = null;
    for (let j = i; j < tokens.length && (node = node.get(tokens[j].word)); j++) if (node.sense) best = {sense: node.sense, end: j + 1};
    return best;
  }

  meaning(phrase) {
    let node = this.root;
    for (const word of splitWords(phrase)) node = node?.get(fold(word));
    return node?.sense;
  }
}

const GLUE = {
  'without, lacking, free of, minus, remove, take off, delete, get rid of': {not: true, wide: true},
  no: {not: true, no: true},
  'no wait, wait no, i mean, i meant, sorry, no sorry, oops, actually, or rather, scratch that': {fix: true},
  'not, non, never, isnt, arent, wasnt, doesnt have, dont have, does not have, do not have, has no, have no, with no, lacks, instead of, w o, neither': {not: true},
  'or, nor': {or: true},
  'and, plus, as well as, n': {and: true},
  'with, w, has, have, having, got, whos got': {with: true},
  'in': {in: true},
  'wearing, wear, wears, wore, dressed, dressed in, dressed up, dressed up in, dressed as, dressed like, clothed, clothed in, clad, clad in, dresses in, puts on, sporting, in a, in an': {wear: true},
  'is, are, was, were, looks, looking, seems': {is: true},
  'all, everything, entirely, completely, totally, head to toe, only in, fully': {all: true},
  'a, an, the': {det: true},
  'but, however, except': {brk: true}
};
const DEGREES = {
  'extremely, super, insanely, incredibly, unbelievably, ultra, mega, hugely, very very, so so, really really': 1.7,
  'most, the most, a lot of': 1.7,
  'very, so, really, too, much, more, highly, truly, deeply, damn, totally very, seriously': 1.35,
  'quite, pretty much, rather, fairly': .8,
  'slightly, a bit, a little, a little bit, little bit, bit, somewhat, kind of, kinda, sort of, a tad, mildly, a touch, lightly, less': .45
};

// Colour words that describe skin or hair but not cloth.
const BODY_COLORS = {
  fair: {hair: '#c9a56c', eyes: 'blue'}, porcelain: {}, alabaster: {}, wheat: {hair: '#b8966a'}, rosy: {}
};

/** Colours as the grammar sees them: tone is for skin, the rest as in colors.js. */
function addColors(lexicon) {
  for (const [name, color] of Object.entries(COLORS)) lexicon.add(name, {k: 'color', color: {...color, tone: TONES[name]}});
  for (const [name, looks] of Object.entries(BODY_COLORS)) lexicon.add(name, {k: 'color', color: {name, tone: TONES[name], ...looks}});
  for (const [word, name] of Object.entries(COLOR_ALIASES)) lexicon.add(word, {k: 'color', color: {...COLORS[name], tone: TONES[word] ?? TONES[name]}});
  lexicon.add('dark', {k: 'color', shade: 'dark', color: {name: 'dark', tone: TONES.dark, hair: '#251a14', eyes: 'brown', cloth: '#26272d'}});
  lexicon.add('light', {k: 'color', shade: 'light', color: {name: 'light', tone: TONES.light, hair: '#a98457', eyes: 'green', cloth: '#dcd8cf'}});
  lexicon.add('pale', {k: 'color', shade: 'pale', color: {name: 'pale', tone: TONES.pale, hair: '#d9c49c', eyes: 'grey', cloth: '#dfdbd3'}});
  lexicon.add('deep', {k: 'color', shade: 'deep', color: {name: 'deep', tone: TONES.deep}});
  lexicon.add('bright', {k: 'color', shade: 'bright', color: {name: 'bright', cloth: '#df5a34'}});
  lexicon.add('pastel', {k: 'color', shade: 'pastel', color: {name: 'pastel', cloth: '#c8c2df'}});
  lexicon.add('neon', {k: 'color', shade: 'neon', color: {name: 'neon', cloth: '#b4ec3f'}});
}

/** "hugg" -> hug, "rid" -> ride, "play" -> play: what stands before -ing as a verb of its own. */
const base = stem => /([^aeiouls])\1$/.test(stem) ? stem.slice(0, -1) : /([^aeiou][aeiou][^aeiouwxy]|[aeiou]c|nc|v|^us)$/.test(stem) && !/(er|en)$/.test(stem) ? `${stem}e` : stem;

export function baseLexicon() {
  const l = new Lexicon();
  l.addAll(SLURS, {k: 'slur'});
  for (const [words, glue] of Object.entries(GLUE)) l.addAll(words, {k: 'glue', glue});
  for (const [words, degree] of Object.entries(DEGREES)) l.addAll(words, {k: 'glue', glue: {degree}});
  addColors(l);

  const parts = {
    skin: 'skin, complexion, skinned, skintone, skin tone, skin color, skin colour, face', hair: 'hair, haired, hairs, hairstyle, haircut, hairdo',
    eyes: 'eye, eyes, eyed, iris', brows: 'eyebrow, eyebrows, brow, brows', lashes: 'lashes, eyelashes, eyelash',
    lips: 'lips, lip', clothes: 'clothes, cloth, clothing, outfit, outfits, attire, garments, garment, dressing, wardrobe, clothings'
  };
  for (const [part, words] of Object.entries(parts)) l.addAll(words, {k: 'part', part});

  l.addAll('monobrow, unibrow, joined eyebrows, connected eyebrows', {k: 'part', part: 'brows', find: ['monobrow', 'unibrow', 'joined']});
  l.addAll('false lashes, fake lashes, false eyelashes, fake eyelashes', {k: 'part', part: 'lashes', find: ['dramatic', 'long']});
  for (const word of ['arched', 'angled', 'curved', 'feathered', 'pencil thin']) l.add(word, {k: 'brow', label: word});

  for (const {words, ...sense} of CUTS) l.addAll(words, {k: 'cut', ...sense});
  for (const {words, ...sense} of TEXTURES) l.addAll(words, {k: 'texture', ...sense});
  for (const {words, ...sense} of BEARDS) l.addAll(words, {k: 'beard', ...sense});
  for (const {words, ...sense} of PERSON) l.addAll(words, {k: 'person', ...sense});
  for (const {words, ...sense} of AGES) l.addAll(words, {k: 'age', ...sense});
  for (const {words, kind, ...sense} of BUILDS) l.addAll(words, {k: 'body', kind, ...sense});
  for (const {words, ...sense} of LOOKS) l.addAll(words, {k: 'look', ...sense});
  for (const {words, ...sense} of SKIN) l.addAll(words, {k: 'skin', ...sense});
  for (const {words, ...sense} of MAKEUP) l.addAll(words, {k: 'makeup', ...sense});
  for (const {words, ...sense} of MOODS) l.addAll(words, {k: 'mood', ...sense});

  l.addAll('half, part, partly, quarter', {k: 'glue', glue: {mix: 'half'}});
  l.addAll('mixed, mix, mixture', {k: 'glue', glue: {mix: 'mixed'}});
  l.addAll('mixed race, biracial, multiracial, mixed ethnicity, racially ambiguous, mixed heritage', {k: 'place', label: 'mixed', region: 'mixed'});
  l.addAll('eurasian', {k: 'place', label: 'Eurasian', regions: ['east_asian', 'european']});
  l.addAll('blasian', {k: 'place', label: 'Black and Asian', regions: ['sub_saharan', 'east_asian']});
  l.addAll('latina, chicana', {k: 'place', label: 'Latina', region: 'latin', gender: 0});
  l.addAll('filipina, pinay', {k: 'place', label: 'Filipina', region: 'southeast_asian', gender: 0});
  for (const {label, words, region} of PLACES) for (const word of words) l.add(word, {k: 'place', label, region});

  for (const g of Object.values(GARMENT)) for (const word of [...g.words, ...g.kinds]) l.add(word, {k: 'garment', garment: g.id});
  for (const {word, role, gender} of ROLE_WORDS) l.add(word, {k: 'role', role, gender});
  for (const [style, words] of Object.entries(STYLES)) l.addAll(words, {k: 'style', style});
  for (const [pattern, words] of Object.entries(PATTERNS)) l.addAll(words, {k: 'pattern', pattern});
  l.addAll('barefoot, bare feet, barefooted, shoeless, no shoes', {k: 'barefoot'});
  l.addAll('wearing nothing, nothing on, without clothes, naked, nude, topless, shirtless, undressed, no clothes, no shirt, bare chest, bare chested, underwear, lingerie, bra, panties, boxers, no pants, no trousers', {k: 'dressed'});

  for (const line of ACTIONS.trim().split('\n')) {
    const [id, words, want, category, ground, any] = line.split('|').map(s => s.trim());
    const all = list(words), named = all.find(w => w.endsWith('ing')) ?? all[0];
    for (const word of all) l.add(word, {k: 'action', action: id, label: /ing\b/.test(word) ? word : /ing\b/.test(all[0]) ? all[0] : named, want: list(want), category: category.split(' '), ground: ground || undefined, any: Boolean(any)});
  }
  // "Coffee skin" and "a man, glasses, coffee"; grammar.js tells them apart too.
  l.meaning('coffee').cup = l.meaning('drinking coffee');
  // "She bows", "a bow in her hair" and "a bow" for arrows: grammar.js tells them apart.
  l.add('bow', {...l.meaning('bowing'), arrows: l.meaning('archery')});
  for (const [places, job] of WORKPLACES) for (const place of list(places)) for (const verb of ['works', 'work', 'working']) for (const at of ['in', 'at', 'for']) for (const the of ['', 'a ', 'the ']) {
    l.add(`${verb} ${at} ${the}${place}`, l.meaning(job));
  }
  l.addAll(SELLING, l.meaning('seller'));
  l.addAll(MISSING_QUALITY, {k: 'missing', quality: true});
  for (const line of MISSING) l.addAll(line, {k: 'missing'});
  l.addAll(MISSING_WEAR, {k: 'missing', worn: true});
  l.addAll(RELIGIONS, {k: 'religion'});
  l.addAll(UNSEEN, {k: 'unseen'});
  l.addAll(BRANDS, {k: 'brand'});
  l.addAll(FAMOUS, {k: 'famous'});
  l.addAll('two people, group, crowd, couple, family, friends, twins, men and women', {k: 'several'});
  l.addAll('two men, two guys, two boys, three men', {k: 'several', label: 'man', gender: 1});
  l.addAll('two women, two girls, two ladies, three women', {k: 'several', label: 'woman', gender: 0});

  for (const word of Object.keys(DECADES)) l.add(word, {k: 'skip'});
  for (const word of SKIP.split(/\s+/)) l.add(word, {k: 'skip'});
  l.addAll(SKIP_PHRASES, {k: 'skip'});
  // "Drinks coffee" and "ride a bike" for "drinking coffee" and "riding a bike".
  for (const phrase of [...ACTIONS.trim().split('\n').map(line => line.split('|')[1]), ...MISSING].flatMap(list)) {
    const [, stem, rest] = phrase.match(/^(\w+)ing( .+)$/) ?? [];
    if (rest) l.add(base(stem) + rest, l.meaning(phrase));
  }
  for (const word of ORDINARY.split(/\s+/)) l.add(word, {k: 'ordinary'});
  for (const name of MENS_NAMES.split(/\s+/)) l.add(name, {k: 'person', label: 'man', gender: 1, weak: true, name: true});
  for (const name of WOMENS_NAMES.split(/\s+/)) l.add(name, {k: 'person', label: 'woman', gender: 0, weak: true, name: true});
  for (const {phrase, means, gender} of ARABIC) {
    const sense = l.meaning(means);
    if (!sense) continue;
    l.add(phrase, {...sense, ...sense.k === 'role' && sense.gender !== undefined && gender !== undefined ? {gender} : {}, arabic: true, hint: gender,
      size: /^كبيره?$/.test(phrase) ? 'big' : /^صغيره?$/.test(phrase) ? 'small' : sense.size, decade: DECADES[means]});
  }
  // "استاذ" is a man; the woman of the same trade is an "استاذه".
  for (const {phrase, means, gender} of ARABIC) {
    const sense = gender === 1 && l.meaning(means);
    if (sense?.k === 'role') l.add(phrase.replace(/ |$/, 'ه$&'), {...sense, gender: sense.gender === undefined ? undefined : 0, arabic: true, hint: 0});
  }
  for (const word of Object.keys(NUMBERS)) l.add(word, {k: 'skip'});
  l.features = new Features(word => fold(plainArabic(word)));
  for (const word of l.features.vocabulary) if (!l.words.has(word)) l.words.set(word, 1); // or somebody would correct their spelling
  return l;
}

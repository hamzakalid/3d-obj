// From text to a list of understood items with the small words between them. No meaning is
// decided here: "black" stays a colour word until grammar.js looks at its neighbours.
import {ARABIZI, isArabic} from './arabic.js';
import {baseLexicon, fold} from './lexicon.js';
import {DECADES, NUMBERS} from './people.js';
import {Speller} from './spelling.js';

export const LONGEST = 2000;

const BREAKS = new Set([...',.;/|()[]!?\n•*،؛؟']);
const TOKEN = new RegExp(String.raw`#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|${ARABIZI}|\p{Nd}+(?:[.٫]\p{Nd}+)?|\p{L}[\p{L}\p{M}]*(?:['’][\p{L}]+)*|\n|[^\s\p{Nd}\p{L}\p{M}]`, 'giu');

const unitWords = {
  cm: 'cm cms centimeter centimeters centimetre centimetres سم سنتيمتر', m: 'm meter meters metre metres mt mts متر',
  foot: "ft foot feet ' ’ ′", inch: 'in inch inches " ” ″', kg: 'kg kgs kilo kilos kilogram kilograms كيلو كجم كغ',
  lb: 'lb lbs pound pounds', stone: 'stone stones st', year: 'years year yrs yr yo y سنه سنة سنوات عام سنين'
};
const UNITS = new Map(Object.entries(unitWords).flatMap(([unit, words]) => words.split(' ').map(w => [w, unit])));

/** A number in the digits of any script, as Number() reads it. */
const latin = raw => raw.normalize('NFKC').replace('٫', '.').replace(/[^\d.]/gu, c => {
  let value = 0; // the ten digits of a script follow each other
  while (value < 9 && /\p{Nd}/u.test(String.fromCodePoint(c.codePointAt(0) - value - 1))) value++;
  return value;
});

function tokenize(text) {
  return [...text.matchAll(TOKEN)].map(({0: raw, index}) => {
    const lower = raw.toLowerCase(), token = {raw, lower, from: index, to: index + raw.length};
    if (raw[0] === '#' && raw.length > 1) token.hex = lower;
    else if (/^\p{Nd}+(?:[.٫]\p{Nd}+)?$/u.test(raw)) {
      token.number = Number(latin(raw));
      token.word = raw;
    } else if (!/\p{L}/u.test(raw)) token.sign = raw;
    return token;
  });
}

const isWord = token => token && !token.sign && !token.hex && token.number === undefined;
/** Arabic letters that some people write as a digit with a stroke: "shma3'". */
const STROKED = {3: 'gh', 7: 'kh', 6: 'z', 9: 'd'};
/** "he's", "the man's hair": the ending says nothing we need, except in "he's tall". */
const plainly = word => word.replace(/([3679])['’]/g, (_, digit) => STROKED[digit]).normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/['’]s$/, '').replace(/['’]/g, '');

/** Puts words together that were typed apart: "fire man", and "2asir" in Arabic with Latin letters. */
function rejoin(tokens, speller, arabizi) {
  const out = [];
  for (const token of tokens) {
    const last = out.at(-1), gap = last && token.from - last.to, both = {...last, raw: last?.raw + (gap ? ' ' : '') + token.raw, lower: last?.lower + token.lower, to: token.to};
    if (isWord(token) && arabizi && gap === 0 && /^[25689]$/.test(last.raw) && token.raw.length > 2 && !UNITS.has(token.lower)) {
      out[out.length - 1] = {raw: both.raw, lower: both.lower, from: last.from, to: token.to};
    } else if (isWord(token) && isWord(last) && gap === 1 && both.lower.length > 5 && speller.tells(fold(both.lower)) && !speller.pair(last.lower, token.lower)) out[out.length - 1] = both;
    else out.push(token);
  }
  return out;
}

/** Gives each word token the form the lexicon knows, splitting glued words. */
function spell(typed, speller) {
  const out = [], arabizi = speller.isArabizi(typed.filter(isWord).map(t => t.lower.replace(/['’]/g, ''))), tokens = rejoin(typed, speller, arabizi);
  for (const [i, token] of tokens.entries()) {
    if (!isWord(token)) { out.push(token); continue; }
    const plain = plainly(token.lower), read = byNeighbours(plain, speller, out, tokens[i + 1], arabizi) ?? speller.read(plain, arabizi);
    if (!read) out.push({...token, word: plain, unknown: true});
    // The "and" that Arabic writes in front of a word is no part of it.
    else if (read.words[0] === 'و' && read.words.length > 1 && isArabic(token.raw)) {
      out.push({...token, raw: 'و', word: 'و', to: token.from + 1});
      for (const word of read.words.slice(1)) out.push({...token, raw: token.raw.slice(1), lower: token.lower.slice(1), from: token.from + 1, word, fixed: read.fixed});
    } else for (const word of read.words) out.push({...token, word, fixed: read.fixed, alone: word === 'و' ? undefined : read.alone});
  }
  return out;
}

const NAMING = new Set(['person', 'garment', 'part', 'role', 'beard']), DESCRIBING = new Set(['color', 'pattern', 'body', 'look', 'texture']);

/** What a slip stands for when the words beside it say so, or null. */
function byNeighbours(typed, speller, out, next, arabizi) {
  const last = out.at(-1), kind = word => word && speller.kind(word), before = kind(last?.word);
  // "A man wich has" is which, "an ugly wich" is a witch.
  if (typed === 'wich') return isWord(next) && NAMING.has(before) ? {words: ['which']} : {words: ['witch'], fixed: 'witch'};
  if (typed === 'bear' && /^(drink|drinks|drinking)$/.test(last?.word)) return {words: ['beer'], fixed: 'beer'};
  // "Golden locks" and "long waves" are hair; "a woman in red waves" greets somebody.
  if (/^(waves|locks)$/.test(typed) && (last?.word === 'with' || before === 'color' || /^(long|short|loose|big)$/.test(last?.word)) && !/^(in|wearing)$/.test(out.at(-2)?.word) && !/^(at|to|hello|goodbye|bye)$/.test(next?.lower))
    return {words: typed === 'waves' ? ['wavy', 'hair'] : ['hair']};
  // "A general" is an officer, "in general" and "a general manager" are not.
  if (typed === 'general' && last?.word !== 'in' && (!isWord(next) || /^(in|with|and|who|is|at|on|from)$/.test(next.lower) || /^(action|mood)$/.test(kind(speller.read(plainly(next.lower))?.words[0])))) return {words: ['army', 'officer']};
  // "B short aswad" is in black shorts: Arabic borrowed the word.
  if (typed === 'short' && arabizi && (/^(with|and)$/.test(last?.word) || /^(labes|labsa|labse|lebes|lebse|yelbas)$/.test(last?.lower)) && next?.lower !== 'hair') return {words: ['shorts']};
  // "جدي" is "my grandfather", and "serious" behind a person; "ابي" is "my father" who does something, else "I want".
  if (typed === 'جدي' && (!isWord(last) || /^(و|مع)$/.test(last.word))) return {words: ['جد']};
  if (/^[أا]بي$/.test(typed) && !isWord(last) && /^ي/.test(next?.lower)) return {words: ['اب']};
  const read = speller.read(typed), {other} = read ?? {};
  if (!other) return null;
  // "Shrt hair" is short, "yellow shrt" is a shirt.
  const after = isWord(next) && kind(speller.read(plainly(next.lower))?.words[0]);
  const wanted = NAMING.has(after) ? DESCRIBING : before === 'color' || before === 'pattern' ? NAMING : null;
  return wanted && !wanted.has(kind(read.words[0])) && wanted.has(kind(other)) ? {words: [fold(other)], fixed: other} : null;
}

/** Drops the hyphen of "t-shirt" and "dark-skinned", but not that of "20-30". */
const tied = (token, i, all) => token.sign !== '-' || !all[i - 1]?.word || !all[i + 1]?.word || all[i - 1].to < token.from || all[i + 1].from > token.to
  || all[i - 1].number !== undefined || all[i + 1].number !== undefined;

const COUNTED_STYLES = /^(aerobic|workout|dance|glam|girl|boy|kid|teen|hippie|mullet|afro|jacket|jean|track|star|movie|show|vibe|theme|aesthetic|style|fashion|outfit|clothes|clothing|look|party|hair|music|dress|suit|rapper|singer|rock|disco|movie|vintage|retro|punk|gangster|hip)/;
const AGED = new Set(['age', 'aged', 'عمره', 'عمرها', 'العمر', 'عمر', 'بعمر']);

/** An age, height or weight written with digits or number words at tokens[i]. */
function readNumber(tokens, i) {
  let j = i, value = tokens[i].number;
  const unitAt = k => UNITS.get(tokens[k]?.lower) ?? UNITS.get(tokens[k]?.word);
  const touching = k => tokens[k] && tokens[k - 1].to === tokens[k].from;
  // "متر وثمانين" is 1.80 m.
  if (tokens[i].word === 'متر' && tokens[i + 1]?.word === 'و') {
    const rest = tokens[i + 2]?.number ?? NUMBERS[tokens[i + 2]?.word], more = tokens[i + 3]?.word === 'و' ? NUMBERS[tokens[i + 4]?.word] : 0;
    if (rest < 10 && more >= 30) return {kind: 'height', value: 100 + rest + more, end: i + 5};
    if (rest >= 30 && rest < 100) return {kind: 'height', value: 100 + rest, end: i + 3};
  }
  const wordy = value === undefined;
  if (wordy) {
    value = NUMBERS[tokens[i].word];
    if (value === undefined) return null;
    if (value === 100 || (tokens[i + 1]?.word === 'hundred' && ++j)) value = 100;
    if (value === 100 && tokens[j + 1]?.word === 'and' && NUMBERS[tokens[j + 2]?.word]) j++;
    const more = NUMBERS[tokens[j + 1]?.word];
    if (more < 10 && value >= 20 || value === 100 && more) { value += more; j++; }
    const last = NUMBERS[tokens[j + 1]?.word];
    if (value > 100 && last < 10) { value += last; j++; }
    // Arabic says "five and thirty".
    const tens = tokens[i + 1]?.word === 'و' ? NUMBERS[tokens[i + 2]?.word] : 0;
    if (value < 10 && tens >= 20 && tens < 100) { value += tens; j += 2; }
  } else if (tokens[j + 1]?.sign === ',' && touching(j + 1) && touching(j + 2) && value < 3 && tokens[j + 2].number >= 10 && unitAt(j + 3) === 'm') {
    value += tokens[j + 2].number / 100;
    j += 2;
  }
  j++;
  const range = tokens[j]?.sign === '-' && tokens[j + 1]?.number;
  if (range > value) { value = (value + range) / 2; j += 2; }
  const dash = tokens[j]?.sign === '-' ? 1 : 0, unit = unitAt(j + dash);
  const done = (kind, amount, end) => ({kind, value: amount, end});

  if (unit === 'cm' && value >= 60) return done('height', value, j + dash + 1);
  if (unit === 'm' && value >= 1 && value < 3) {
    const extra = touching(j + 1) && tokens[j + 1].number >= 10 ? tokens[j + 1].number / 100 : 0;
    return done('height', (value + extra) * 100, j + 1 + (extra ? 1 : 0));
  }
  if (unit === 'foot' && value >= 3 && value < 8) {
    // "5.11 ft" is said for 5 ft 11.
    const [feet, part] = String(tokens[i].raw).split('.');
    let inches = Number(part ?? 0), end = j + dash + 1;
    if (tokens[end]?.sign === '-') end++;
    const next = tokens[end]?.number ?? NUMBERS[tokens[end]?.word];
    if (next !== undefined && next < 18 && unitAt(end + 1) !== 'year') { inches = next; end++; if (unitAt(end) === 'inch') end++; if (tokens[end]?.sign === "'") end++; }
    return done('height', ((wordy ? value : Number(feet)) * 12 + (part ? Math.min(inches, 11) : inches)) * 2.54, end);
  }
  if (unit === 'inch' && value >= 50 && value < 90) return done('height', value * 2.54, j + 1);
  if (unit === 'kg' && value >= 25) return done('weight', value, j + dash + 1);
  if (unit === 'lb' && value >= 60) return done('weight', value * .4536, j + dash + 1);
  if (unit === 'stone' && value >= 5 && value < 40) return done('weight', value * 6.35, j + dash + 1);
  if (unit === 'year') {
    let end = j + dash + 1;
    while (/^[-/.]$/.test(tokens[end]?.sign ?? '') && /^(old|o)$/.test(tokens[end + 1]?.lower ?? '')) end++;
    if (/^(old|o)$/.test(tokens[end]?.lower ?? '')) end++;
    return done('age', value, end);
  }
  if (tokens[i - 1]?.lower === 'size') return null;
  const aged = [i - 1, i - 2].some(k => AGED.has(tokens[k]?.lower) || AGED.has(tokens[k]?.word));
  if (wordy) return aged || value >= 18 && value < 100 ? done('age', value, j) : null;
  const plural = tokens[j]?.lower === 's' ? 1 : /^['’]$/.test(tokens[j]?.sign ?? '') && tokens[j + 1]?.lower === 's' ? 2 : 0;
  // "80s hair" and "hair 80s" are no age.
  if (plural && value >= 1900 && value < 2100 && value % 10 === 0) return done('era', value, j + plural);
  if (plural && value >= 20 && value < 100 && value % 10 === 0) return done([tokens[j + plural], tokens[i - 1]].some(t => COUNTED_STYLES.test(t?.lower ?? '')) ? 'era' : 'decade', value, j + plural);
  if (value >= 1.3 && value < 2.3 && value % 1) return done('height', value * 100, j);
  if (value % 1) return null;
  if (tokens[j]?.lower === 'old' || aged) return done('age', value, tokens[j]?.lower === 'old' ? j + 1 : j);
  if (value >= 18 && value < 100) return done('age', value, j);
  if (value >= 130 && value < 220) return done('height', value, j);
  return null;
}

const THIRDS = [[['early', 'اوايل', 'بدايه'], [0, 3]], [['mid', 'middle', 'منتصف', 'نص'], [4, 6]], [['late', 'اواخر', 'نهايه'], [7, 9]]];

/** "early 40s", "in his late sixties": which third of the decade. */
function decade(tokens, i, start) {
  for (let k = i - 1; k >= Math.max(0, i - 2); k--) {
    const at = THIRDS.find(([words]) => words.includes(tokens[k]?.word));
    if (at) return {range: at[1].map(y => start + y), from: k, words: `${at[0][0]} ${start}s`};
  }
  return {range: [start + 1, start + 8], from: i, words: `${start}s`};
}

const GRADED = new Set(['look', 'body', 'age', 'mood', 'skin', 'color']);
/** "Little fat" is a bit fat, "little girl" is a girl. */
const lessens = (word, next) => word === 'little' && next && (next.k === 'mood' || next.k === 'look' && next.by > 0 || next.k === 'body' && next.kind === 'build');

/** What the reader knows for one set of catalogues: the base words and the wardrobe's own. */
export class Reader {
  constructor(extra) {
    this.lexicons = extra ? [Reader.base, extra] : [Reader.base];
    this.speller = new Speller(...this.lexicons);
  }

  static get base() { return this.words ??= baseLexicon(); }

  find(tokens, i) {
    let best = null;
    for (const lexicon of this.lexicons) {
      const hit = lexicon.find(tokens, i);
      // Something the wardrobe has after all.
      if (hit && (!best || hit.end > best.end || hit.end === best.end && best.sense.k === 'missing')) best = hit;
    }
    return best;
  }

  /**
   * items: [{k, ...sense, from, to, read, before: {and, or, in, wear, with, is, all, not, det, mix, degree, brk}}]
   * features: what is said about the parts of the face, see features.js.
   * strange: words nobody could place; fixes: [[typed, read as]]; names: brands and famous people.
   */
  read(text) {
    const {tokens, features, fixes} = Reader.base.features.take(spell(tokenize(text.slice(0, LONGEST)), this.speller).filter(tied), (list, i) => this.find(list, i));
    const items = [], strange = [], names = {brand: [], famous: []};
    let before = {}, start = null;
    // "mixed" with nothing after it says it all by itself.
    const drop = (next, at) => {
      if (before.mix === 'mixed') items.push({k: 'place', region: 'mixed', label: 'mixed', from: start, to: at, before: {}});
      before = before.fix ? {...next, fix: true} : next;
      start = null;
    };
    const put = (sense, from, to) => {
      items.push({...sense, from: start ?? from, to, before});
      before = {};
      start = null;
    };
    for (let i = 0; i < tokens.length;) {
      const token = tokens[i];
      if (token.hex) { put({k: 'color', hex: token.hex}, token.from, token.to); i++; continue; }
      if (token.sign) {
        if (BREAKS.has(token.sign)) drop({brk: true, slash: token.sign === '/' && tokens[i - 1]?.to === token.from && tokens[i + 1]?.from === token.to}, token.from);
        else if (token.sign === '&' || token.sign === '+') before.and = true;
        else if (token.sign === ':' || token.sign === '=') before.is = true;
        else if (/[-–—]/.test(token.sign) && tokens[i - 1]?.to < token.from && token.to < tokens[i + 1]?.from) drop({brk: true}, token.from);
        i++;
        continue;
      }
      const known = this.find(tokens, i)?.sense, tens = DECADES[token.lower] ?? known?.decade;
      if (tens) {
        const d = decade(tokens, i, tens);
        put({k: 'age', label: d.words, range: d.range, hint: known?.hint}, tokens[d.from].from, token.to);
        i++;
        continue;
      }
      const number = known?.k === 'role' ? null : readNumber(tokens, i);
      if (number) {
        const {kind, value, end} = number, to = tokens[end - 1].to;
        if (kind === 'decade') {
          const d = decade(tokens, i, value);
          put({k: 'age', label: d.words, range: d.range}, tokens[d.from].from, to);
        } else put(kind === 'era' ? {k: 'missing'} : {k: 'number', kind, value}, token.from, to);
        i = end;
        continue;
      }
      // "M 40", "33 f": how people say it in a chat.
      if (/^[mf]$/.test(token.lower) && [tokens[i - 1], tokens[i + 1]].some(t => t?.number >= 18 && t.number < 100)) {
        put({k: 'person', label: token.lower === 'm' ? 'man' : 'woman', gender: token.lower === 'm' ? 1 : 0}, token.from, token.to);
        i++;
        continue;
      }
      // "A little boy" is a small boy, "a little fat" somewhat fat.
      if (token.word === 'a' && tokens[i + 1]?.word === 'little' && this.find(tokens, i + 2)?.sense.k === 'person') { before.det = true; i++; continue; }
      // "Dress him in a suit" is no dress.
      if (token.word === 'dress' && /^(him|her|it|them)$/.test(tokens[i + 1]?.lower)) { i++; continue; }
      // "Carrying", or "pregnant" when nothing follows.
      if (token.word === 'حامل' && (!isWord(tokens[i + 1]) || /^((with|in|wearing)$|ت)/.test(tokens[i + 1].word))) { put({k: 'missing'}, token.from, token.to); i++; continue; }
      const hit = token.number === undefined || this.find(tokens, i)?.end > i + 1 ? this.find(tokens, i) : null;
      if (!hit) {
        // "عضلاته" is part of a phrase, and by itself "عضلات" with "his".
        const form = token.alone ?? (isArabic(token.raw) && !token.unknown && this.speller.lookArabic(token.word)?.words.at(-1));
        if (form && form !== token.word && this.speller.kind(form)) { tokens[i] = {...token, word: form, alone: undefined}; continue; }
        if (token.unknown || !token.number) strange.push(token.raw);
        i++;
        continue;
      }
      const {sense, end} = hit, last = tokens[end - 1];
      for (const t of tokens.slice(i, end)) if (t.fixed && !['skip', 'ordinary', 'glue', 'slur'].includes(sense.k)) fixes.push([t.raw, t.fixed]);
      if (lessens(token.word, this.find(tokens, end)?.sense)) {
        start ??= token.from;
        before.degree = .45;
      } else if (names[sense.k]) names[sense.k].push(text.slice(token.from, last.to));
      else if (sense.k === 'glue') {
        if (sense.glue.brk) drop({brk: true}, token.from);
        else if (sense.glue.degree && sense.arabic && GRADED.has(items.at(-1)?.k) && !Object.keys(before).length) {
          // Arabic says "ugly very".
          items.at(-1).before.degree = sense.glue.degree;
          items.at(-1).to = last.to;
        } else {
          // "not very": both words belong to what follows, and so to its chip.
          if (sense.glue.not || sense.glue.degree || sense.glue.mix || sense.glue.all) start ??= token.from;
          before = {...before, ...sense.glue};
        }
      } else if (token.word === 'one' && items.at(-1)?.k === 'color') delete items.at(-1).before.brk; // "a beard, a red one"
      else if (sense.k === 'ordinary') strange.push(token.raw);
      else if (sense.k !== 'skip') {
        const arabic = isArabic(token.raw) || Boolean(sense.arabic);
        put({...sense, arabic, read: arabic ? sense.phrase : tokens.slice(i, end).map(t => t.word).join(' ')}, token.from, last.to);
      }
      i = end;
    }
    drop({}, tokens.at(-1)?.to);
    return {items, features, strange, fixes, names};
  }
}

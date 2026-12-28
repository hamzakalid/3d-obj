// Finds the word somebody meant. A word the lexicon knows is never changed, apart from the
// few in TYPOS that are nearly always a slip.
import {arabicForms, isArabic, plainArabic} from './arabic.js';
import {Arabizi, signs, small} from './arabizi.js';
import {fold} from './lexicon.js';
import {COMMON, TYPOS} from './ordinary.js';

const VOWELS = new Set('aeiouy');
// Consonants that sound alike or that many people mix up when writing English.
const TWINS = new Set(['ck', 'cs', 'sz', 'pb', 'vf', 'vw', 'gj', 'kq', 'dt', 'cq', 'xk'].flatMap(p => [p, p[1] + p[0]]));

const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const NEIGHBOURS = new Set(KEYS.flatMap(line => [...line].slice(1).flatMap((c, i) => [line[i] + c, c + line[i]])));

const replaceCost = (a, b) => a === b ? 0 : TWINS.has(a + b) ? .5 : VOWELS.has(a) && VOWELS.has(b) ? .6 : NEIGHBOURS.has(a + b) ? .85 : 1;
/** Cost of one letter too many or too few at w[i]. */
const extraCost = (w, i) => w[i] === w[i - 1] || w[i] === w[i + 1] ? .3 : VOWELS.has(w[i]) || w[i] === 'h' ? .6 : 1;

const row = [new Float32Array(32), new Float32Array(32), new Float32Array(32)];

/** Weighted edit distance (with swapped neighbours), or Infinity once it must exceed `limit`. */
function distance(a, b, limit = Infinity) {
  let [back, prev, here] = row;
  prev[0] = 0;
  for (let j = 1; j <= b.length; j++) prev[j] = prev[j - 1] + extraCost(b, j - 1);
  for (let i = 1; i <= a.length; i++) {
    const extra = extraCost(a, i - 1);
    let best = here[0] = prev[0] + extra;
    for (let j = 1; j <= b.length; j++) {
      let c = Math.min(prev[j - 1] + replaceCost(a[i - 1], b[j - 1]), prev[j] + extra, here[j - 1] + extraCost(b, j - 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c = Math.min(c, back[j - 2] + .7);
      here[j] = c;
      if (c < best) best = c;
    }
    if (best > limit + .3) return Infinity; // a swap may still win back .3
    [back, prev, here] = [prev, here, back];
  }
  return prev[b.length];
}

/** Roughly how a word sounds, so that "snikers" meets "sneakers". */
const sound = word => word.replace(/ph/g, 'f').replace(/gh/g, 'g').replace(/c(?=[eiy])|z/g, 's').replace(/ck|c|q/g, 'k')
  .replace(/ee|ea|ie|ei|y/g, 'i').replace(/oo|ou/g, 'u').replace(/(.)\1+/g, '$1').replace(/(?<=..)e$/, '');

const allowed = length => length < 4 ? .3 : length === 4 ? .7 : length < 7 ? .95 : length < 9 ? 1.25 : 1.6;

const letters = word => {
  let mask = 0;
  for (let i = 0; i < word.length; i++) mask |= 1 << (word.charCodeAt(i) & 31);
  return mask;
};
const bits = x => {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
};

const ENDINGS = [
  [/ies$/, 'y'], [/ied$/, 'y'], [/ing$/, 'e'], [/ing$/, ''], [/(.)\1ing$/, '$1'], [/ed$/, 'e'], [/ed$/, ''], [/(.)\1ed$/, '$1'],
  [/iest$/, 'y'], [/ier$/, 'y'], [/est$/, 'e'], [/est$/, ''], [/(.)\1est$/, '$1'], [/er$/, 'e'], [/er$/, ''], [/(.)\1er$/, '$1'],
  [/(.)\1ish$/, '$1'], [/ish$/, ''], [/ish$/, 'e'], [/(?<=...)in$/, 'ing'], [/s$/, ''], [/(?<=[osxz]|ch|sh)es$/, ''], [/ily$/, 'y'], [/ly$/, '']
];

const ADJECTIVES = new Set(['color', 'body', 'texture', 'place', 'age', 'look', 'pattern']);
const NOUNS = new Set(['part', 'garment', 'person', 'beard']);
/** Kinds of words that are less often meant than those about the person: "berd" is a beard and no bird. */
const RARE = {place: .1, several: .1, religion: .1, brand: .1, famous: .1, missing: .15, slur: .01};
const single = word => word.replace(/(.)\1+/g, '$1');

/** Kinds that have no form in -ing. */
const THINGS = new Set(['pattern', 'garment', 'part', 'color', 'cut', 'beard', 'texture']);

/** One letter missing, doubled or swapped with the next, and the common word it was: "owman", "jacet", "blaack". Short Arabic words are too close to each other to miss a letter. */
const SLIPS = new Map();
for (const word of COMMON.split(/\s+/)) for (let i = 0; i < word.length; i++) {
  const [start, c, end] = [word.slice(0, i), word[i], word.slice(i + 1)];
  const missing = !isArabic(word) || i && word.length > 4 ? start + end : '';
  for (const slip of [missing, start + c + c + end, end && start + end[0] + c + end.slice(1)]) if (slip.length > 2 && !SLIPS.get(slip)?.includes(word)) SLIPS.set(slip, [...SLIPS.get(slip) ?? [], word]);
}

const mended = typed => {
  const [word, other] = SLIPS.get(typed) ?? [];
  return word ? {words: [fold(word)], fixed: word, other} : null;
};

export class Speller {
  constructor(...lexicons) {
    this.lexicons = lexicons;
    this.cache = new Map();
    this.arabizi = new Arabizi(lexicons[0].words);
    this.byLength = [];
    for (const lexicon of lexicons) for (const [word, use] of lexicon.words) {
      // No typing slip is read as a word about somebody's private life.
      if (word.length < 3 || word.length > 24 || !/^[\p{L}]+$/u.test(word) || lexicon.meaning(word)?.k === 'unseen') continue;
      (this.byLength[word.length] ??= []).push({word, late: (use === 2 ? 0 : .25) + (RARE[lexicon.meaning(word)?.k] ?? 0), use, shown: lexicon.shown.get(word) ?? word, mask: letters(word)});
    }
  }

  knows(word) { return this.lexicons.some(l => l.words.has(word)); }
  /** Whether a word means something by itself, whatever the wardrobe calls its things. */
  tells(word) { return this.lexicons[0].words.get(word) === 2; }
  /** Whether two words mean something together ("lab coat") or each by itself. */
  pair(a, b) { return [a, b].every(w => this.tells(fold(w))) || this.lexicons.some(l => l.find([{word: fold(a)}, {word: fold(b)}], 0)?.end === 2); }
  kind(word) { return this.lexicons.map(l => l.meaning(word)?.k).find(Boolean); }

  /** {words: [...], fixed} for a word as typed, or null when nothing is close. arabizi: the text is Arabic in Latin letters. */
  read(typed, arabizi = false) {
    const key = arabizi ? `~${typed}` : typed;
    if (!this.cache.has(key)) {
      if (this.cache.size > 5000) this.cache.clear();
      this.cache.set(key, arabizi ? this.lookArabizi(typed) : this.look(typed));
    }
    return this.cache.get(key);
  }

  /** Whether a text is Arabic in Latin letters: it has such words, or several that are close to nothing else. */
  isArabizi(words) {
    let sum = 0;
    for (const word of words) if ((sum += signs(word)) > 1) return true;
    const strange = words.filter(w => w.length > 4 && !/[^a-z]/.test(w) && !signs(w) && !this.read(w));
    if (sum + strange.length < 2) return false;
    for (const word of strange) if (this.arabizi.read(word)?.cost <= (sum ? .5 : .3) && ++sum > 1) return true;
    return false;
  }

  lookArabizi(typed) {
    return small(typed) ?? (this.knows(fold(typed)) || isArabic(typed) || TYPOS[typed] ? this.look(typed) : this.arabizi.read(typed) ?? this.look(typed));
  }

  look(typed) {
    const arabic = isArabic(typed), word = arabic ? plainArabic(typed) : fold(typed);
    if (TYPOS[typed]) return {words: TYPOS[typed].split(' ').map(fold), fixed: TYPOS[typed]};
    if (this.knows(word)) return {words: [word]};
    // "طويييل", "sooo tallll"
    const [once, twice] = ['$1', '$1$1'].map(letter => typed.replace(/(\p{L})\1{2,}/gu, letter));
    if (once !== typed) return this.knows(fold(twice)) ? this.look(twice) : this.look(once) ?? this.look(twice);
    if (arabic) return this.lookArabic(word) ?? mended(word) ?? mended(word.replace(/^ب?ال/, '')) ?? this.nearestArabic(word);
    const slip = mended(typed);
    if (slip) return slip;
    if (word.length < 3 || word.length > 24) return null;
    for (const [end, start] of ENDINGS) {
      const stem = word.replace(end, start);
      // "Checking" is no check and "kniting" no knit.
      if (word.endsWith('ing') && THINGS.has(this.kind(stem))) continue;
      if (stem !== word && stem.length > 2 && this.knows(stem)) return {words: word.endsWith('est') ? ['most', stem] : [stem]};
    }
    // "blackhair": a describing word and a noun without the space.
    for (let i = 3; i <= typed.length - 3; i++) {
      const [a, b] = [typed.slice(0, i), typed.slice(i)];
      if (ADJECTIVES.has(this.kind(a)) && NOUNS.has(this.kind(b))) return {words: [fold(a), fold(b)], fixed: `${a} ${b}`};
    }
    const near = this.nearest(typed, word === typed ? null : this.nearest(word, null, .15))?.entry;
    // "Coin" and "regarded" are close to words that hurt, but only "fagot" is one.
    if (near && this.kind(near.word) === 'slur' && (typed.length < 5 || single(typed) !== single(near.word))) return null;
    return near ? {words: [near.word], fixed: near.use ? near.shown : undefined} : null;
  }

  /** The form with a meaning of its own comes before one that is only known as part of a phrase. */
  lookArabic(word) {
    const known = arabicForms(word).filter(f => this.knows(f)), whole = known.find(f => this.kind(f));
    if (whole) return {words: [whole]};
    const rest = word.startsWith('و') && word.length > 2 ? this.lookArabic(word.slice(1)) : null;
    if (rest && (this.kind(rest.words[0]) || !known.length)) return {words: ['و', ...rest.words]};
    return known.length ? {words: [known[0]]} : null;
  }

  /** A long Arabic word with one letter wrong, missing or too many. */
  nearestArabic(word) {
    if (word.length < 5) return null;
    this.arabic ??= this.lexicons.flatMap(l => [...l.words]).filter(([w, use]) => use === 2 && w.length > 3 && isArabic(w)).map(([w]) => w);
    const bare = word.replace(/^ال/, ''), near = this.arabic.filter(w => w[0] === bare[0] && Math.abs(w.length - bare.length) < 2).map(w => [w, distance(bare, w, 1)]).filter(([, cost]) => cost <= 1).sort((a, b) => a[1] - b[1]);
    return near.length ? {words: [near[0][0]], fixed: near[0][0]} : null;
  }

  /** The closest known word, unless `other` is closer still. `handicap`: how much farther to take them all. */
  nearest(word, other = null, handicap = 0) {
    const limit = allowed(word.length), mask = letters(word), heard = sound(word);
    let best = other;
    for (let length = Math.max(3, word.length - 3); length <= word.length + 2; length++) {
      for (const entry of this.byLength[length] ?? []) {
        if (bits(mask ^ entry.mask) > 4) continue;
        let cost = distance(word, entry.word, limit);
        entry.sound ??= sound(entry.word);
        if (entry.sound === heard) cost = Math.min(cost, .35 + Math.min(cost, limit) * .1);
        const [a, b] = [word[0], entry.word[0]];
        if (a !== b) cost += VOWELS.has(a) && VOWELS.has(b) ? 0 : TWINS.has(a + b) ? .2 : .5;
        const ranked = cost + entry.late + handicap;
        if (cost <= limit && ranked < (best?.ranked ?? Infinity)) best = {entry, ranked};
      }
    }
    return best;
  }
}

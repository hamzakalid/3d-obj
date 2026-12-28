// Finds the word somebody meant. Only words the lexicon has never seen come here, so a
// correctly written word is never changed.
import {arabicForms, isArabic, plainArabic} from './arabic.js';
import {fold} from './lexicon.js';
import {TYPOS} from './ordinary.js';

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
  [/(.)\1ish$/, '$1'], [/ish$/, ''], [/ish$/, 'e'], [/(?<=...)in$/, 'ing'], [/e?s$/, ''], [/ily$/, 'y'], [/ly$/, '']
];

const ADJECTIVES = new Set(['color', 'body', 'texture', 'place', 'age', 'look', 'pattern']);
const NOUNS = new Set(['part', 'garment', 'person', 'beard']);

export class Speller {
  constructor(...lexicons) {
    this.lexicons = lexicons;
    this.cache = new Map();
    this.byLength = [];
    for (const lexicon of lexicons) for (const [word, use] of lexicon.words) {
      if (word.length < 3 || word.length > 24 || !/^[\p{L}]+$/u.test(word)) continue;
      (this.byLength[word.length] ??= []).push({word, use, shown: lexicon.shown.get(word) ?? word, mask: letters(word)});
    }
  }

  knows(word) { return this.lexicons.some(l => l.words.has(word)); }
  kind(word) { return this.lexicons.map(l => l.meaning(word)?.k).find(Boolean); }

  /** {words: [...], fixed} for a word as typed, or null when nothing is close. */
  read(typed) {
    if (!this.cache.has(typed)) {
      if (this.cache.size > 5000) this.cache.clear();
      this.cache.set(typed, this.look(typed));
    }
    return this.cache.get(typed);
  }

  look(typed) {
    const word = fold(typed);
    if (this.knows(word)) return {words: [word]};
    if (isArabic(typed)) return this.lookArabic(plainArabic(typed));
    if (TYPOS[typed]) return {words: [fold(TYPOS[typed])], fixed: TYPOS[typed]};
    if (word.length < 3 || word.length > 24) return null;
    for (const [end, start] of ENDINGS) {
      const stem = word.replace(end, start);
      if (stem !== word && stem.length > 2 && this.knows(stem)) return {words: word.endsWith('est') ? ['most', stem] : [stem]};
    }
    // "blackhair": a describing word and a noun without the space.
    for (let i = 3; i <= typed.length - 3; i++) {
      const [a, b] = [typed.slice(0, i), typed.slice(i)];
      if (ADJECTIVES.has(this.kind(a)) && NOUNS.has(this.kind(b))) return {words: [fold(a), fold(b)], fixed: `${a} ${b}`};
    }
    const near = this.nearest(typed, this.nearest(word))?.entry;
    return near ? {words: [near.word], fixed: near.use ? near.shown : undefined} : null;
  }

  lookArabic(word) {
    for (const form of arabicForms(word)) if (this.knows(form)) return {words: [form]};
    if (word.startsWith('و') && word.length > 3) {
      const rest = this.lookArabic(word.slice(1));
      if (rest) return {words: ['و', ...rest.words]};
    }
    return null;
  }

  /** The closest known word, unless `other` is closer still. */
  nearest(word, other = null) {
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
        const ranked = cost + (entry.use === 2 ? 0 : .25);
        if (cost <= limit && ranked < (best?.ranked ?? Infinity)) best = {entry, ranked};
      }
    }
    return best;
  }
}

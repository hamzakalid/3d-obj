// Arabic typed in Latin letters: "te5een" is تخين, "3ajooz" is عجوز. Everybody writes it a
// little differently, so a word is compared with the Arabic ones sound by sound.
import {ARABIC, isArabic} from './arabic.js';

// Which Arabic letters a Latin one may stand for, with the cost of each.
const SOUNDS = {
  b: {ب: 0}, p: {ب: 0}, t: {ت: 0, ط: 0, ث: .2}, θ: {ث: 0, ذ: .2, ض: .3, ظ: .3}, j: {ج: 0}, g: {ج: 0, ق: .1, غ: .2, ك: .5}, 7: {ح: 0}, h: {ه: 0, ح: .1, ع: .6},
  x: {خ: 0}, k: {ك: 0, ق: .2, خ: .5}, d: {د: 0, ض: 0, ذ: .2, ظ: .3}, δ: {ذ: 0, ض: .1, ظ: .1}, r: {ر: 0}, z: {ز: 0, ذ: .1, ظ: .1, ض: .3}, s: {س: 0, ص: 0, ث: .2},
  c: {ش: 0, ك: .5}, 3: {ع: 0}, γ: {غ: 0}, f: {ف: 0}, v: {ف: 0}, q: {ق: 0, ك: .3}, 2: {ء: 0, ق: .1, ا: .25}, 9: {ص: 0, ق: .1}, l: {ل: 0}, m: {م: 0}, n: {ن: 0},
  w: {و: 0}, y: {ي: 0}, A: {ا: 0, ع: .3, ه: 0}, a: {ا: .1, ع: .4, ه: 0}, e: {ا: .12, ي: .1, ه: 0}, i: {ي: 0, ا: .4}, o: {و: 0, ا: .4, ه: .15}, u: {و: 0, ا: .4}
};
const VOWELS = new Set('Aaeiou');
/** Letters people leave out: long vowels, the silent h at the end and the q of Cairo. */
const DROPPED = {ا: .25, و: .35, ي: .35, ع: .5, ق: .5};

const PAIRS = [[/kh|5/g, 'x'], [/gh/g, 'γ'], [/sh|ch|\$/g, 'c'], [/th/g, 'θ'], [/dh/g, 'δ']];
const simple = word => word.replace(/6/g, 't').replace(/8/g, 'q').replace(/ck/g, 'k').replace(/ou|oo/g, 'u').replace(/ee|ii/g, 'i').replace(/aa/g, 'A').replace(/(.)\1+/g, '$1');

/** The letters of an Arabic word as bits, to pass over most words without looking closer. */
const bits = letters => [...letters].reduce((mask, c) => mask | 1 << ALPHABET.indexOf(c), 0);
const ALPHABET = 'ءابتثجحخدذرزسشصضطظعغفقكلمنهوي', STANDS = Object.fromEntries(Object.entries(SOUNDS).map(([c, letters]) => [c, bits(Object.keys(letters))])), EASY = bits(Object.keys(DROPPED)) | bits('ه');

const dropped = (word, j) => word[j] === 'ه' && j === word.length - 1 ? .04 : word[j] === 'ع' && !j ? .2 : DROPPED[word[j]] ?? 1;

/** How far the sounds typed are from an Arabic word, or Infinity once it must exceed `limit`. */
function distance(typed, word, limit) {
  let row = [0];
  for (let j = 1; j <= word.length; j++) row[j] = row[j - 1] + dropped(word, j - 1);
  for (let i = 1; i <= typed.length; i++) {
    const c = typed[i - 1], stands = SOUNDS[c] ?? {}, extra = VOWELS.has(c) ? .08 : c === 'h' && i === typed.length ? .05 : 1, next = [row[0] + extra];
    for (let j = 1; j <= word.length; j++) {
      const w = word[j - 1], ends = w !== 'ه' || j === word.length || c === 'h';
      next[j] = Math.min(row[j] + extra, next[j - 1] + dropped(word, j - 1), row[j - 1] + (ends ? stands[w] ?? 9 : 9));
    }
    if (Math.min(...next) > limit) return Infinity;
    row = next;
  }
  return row[word.length];
}

// "the", "with", "and" in front and "his", "her" behind.
const FRONT = [['', ''], ['wel', 'و'], ['wal', 'و'], ['wil', 'و'], ['wa', 'و'], ['we', 'و'], ['wi', 'و'], ['w', 'و'], ['bel', ''], ['bil', ''], ['bi', ''], ['be', ''], ['b', ''], ['el', ''], ['al', ''], ['il', ''], ['lel', '']];
const BEHIND = /(?:aha|eha|uha|ha|hum|hom|ik|o|u|oh|uh)$/;

/** Short words; most mean something in English too, so they count only when the text is Arabizi. */
const SMALL = {
  w: 'and', wi: 'and', we: 'and', wa: 'and', o: 'and', b: 'with', bi: 'with', be: 'with', bel: 'with', bil: 'with', abu: 'with', abo: 'with', ma3: 'with', fi: 'in', fe: 'in',
  mesh: 'not', mish: 'not', mush: 'not', mo: 'not', mu: 'not', mub: 'not', ma: 'not', bala: 'without', bla: 'without', bdon: 'without', bedon: 'without', bidun: 'without', bidoon: 'without', bedoon: 'without',
  bas: 'but', el: 'of', al: 'of', il: 'of', l: 'of', '3al': 'of', '3ala': 'of', '3la': 'of', '3am': 'of', '3a': 'of', eli: 'of', illi: 'of', elly: 'of', ya: 'of', yalla: 'of', huwa: 'he', howa: 'he', hiya: 'she', heya: 'she',
  sana: 'years', sane: 'years', kol: 'of', da: 'of', di: 'of', sit: 'woman', sett: 'woman', ana: 'of', inta: 'of', hai: 'of', hada: 'of', wahad: 'he', wahed: 'he', wa7ad: 'he', habibi: 'of', '7abibi': 'of', salam: 'of', bent: 'girl', bnt: 'girl', bint: 'girl', mara: 'woman', kora: 'football', koora: 'football'
};

const LATIN = new Set(ARABIC.filter(a => !isArabic(a.phrase)).map(a => a.phrase).concat('shab', 'rajul', 'ragel', 'rajel', 'zalameh', 'helwa', 'hilwa', 'helwe', 'hilwe', 'jamila'));
for (const word of ['bent', 'bnt', 'arabi', 'gamil', 'soda', 'beda', 'asir', 'masri', 'souri']) LATIN.delete(word);

const ALONE = new Set(['bdon', 'bedon', 'bidun', 'bidoon', 'bedoon', 'wahad', 'wahed', 'habibi', 'yalla', 'bnt', 'huwa', 'howa', 'illi', 'elly', 'rejjal', 'rejjel', 'rijjal', 'rejal', 'zalame', 'sabeye', 'sabiye', 'sabiyye']);
const DOUBTFUL = new Set(['b', 'bi', 'bel', 'bil', 'wi', 'el', 'al', 'il', 'fi', 'fe', 'bent', 'mesh', 'mish', 'mush', 'mub', 'abu', 'abo', 'ya', 'bala', 'kora', 'sana', 'khaleeji', 'khaliji']);

/** How sure a token makes us that the text is Arabizi; 2 is enough. */
export const signs = word => ALONE.has(word) || LATIN.has(word) || LATIN.has(word.replace(/a$/, '')) || /^(?!mp|web|ps|k9|3d)(?=.*[a-z]{2})(?:[a-z]*[37][a-z]+|[a-z]{3,}[237]|[a-z]+[2569][a-z]+)$/.test(word) ? 2 : DOUBTFUL.has(word) ? 1 : 0;

export const small = typed => Object.hasOwn(SMALL, typed) ? {words: [SMALL[typed]]} : null;

export class Arabizi {
  /** words: [[word, use]] as in Lexicon.words */
  constructor(words) {
    this.words = [...words].filter(([word]) => word.length > 1 && isArabic(word)).map(([word, use]) => ({word, late: use === 2 ? 0 : .1, mask: bits(word)}));
  }

  /** The Arabic word somebody typed, or null: {words: [...], cost, alone}; alone: the closest one that means something by itself. */
  read(typed) {
    let best = null, own = null;
    for (const [start, stands] of FRONT) {
      if (!typed.startsWith(start) || typed.length - start.length < 3) continue;
      const rest = typed.slice(start.length);
      for (const [word, cost] of [[rest, 0], [rest.replace(BEHIND, ''), .12]]) {
        if (word.length < 3 || cost && word === rest) continue;
        const total = cost + (start ? .15 : 0), {hit, alone} = this.nearest(word, total);
        if (hit && hit.cost < (best?.cost ?? Infinity)) best = {cost: hit.cost, words: stands ? [stands, hit.word] : [hit.word]};
        if (alone && alone.cost < (own?.cost ?? Infinity)) own = alone;
      }
    }
    return best && {...best, alone: own?.word};
  }

  nearest(typed, extra) {
    const paired = simple(PAIRS.reduce((w, [from, to]) => w.replace(from, to), typed)), plain = simple(typed.replace(/5/g, 'x'));
    const heard = paired === plain ? [plain] : [paired, plain], limit = typed.length < 4 ? .3 : typed.length < 6 ? .62 : .85;
    let hit = null, alone = null;
    for (const h of heard) {
      const can = [...h].reduce((mask, c) => mask | STANDS[c], 0), must = [...h.replace(/h$/, '')].filter(c => !VOWELS.has(c)).map(c => STANDS[c]);
      for (const {word, late, mask} of this.words) {
        if (mask & ~EASY & ~can || must.some(m => !(m & mask))) continue;
        const cost = distance(h, word, limit) + extra + late;
        if (cost > limit) continue;
        if (cost < (hit?.cost ?? Infinity)) hit = {word, cost};
        if (!late && cost < (alone?.cost ?? Infinity)) alone = {word, cost};
      }
    }
    return {hit, alone};
  }
}

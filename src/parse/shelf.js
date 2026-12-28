// The catalogues (docs/DATA.md) prepared for searching. Everything known about a garment
// beyond its own fields is read from its keywords, so new garments need no change here.
import {GARMENT} from './clothes.js';
import {fold, Lexicon, splitWords} from './lexicon.js';

export const norm = phrase => splitWords(String(phrase)).map(fold).join(' ');

const WHOLE = new Set(['full', 'suit', 'dress']);
/** Clothes that are worn only by somebody who asked for them. */
const SPECIAL = new Set(['fantasy', 'swim', 'sleep', 'traditional', 'work', 'underwear']);
const BARE = /\b(short|mini|sleeveless|strapless|tank|halter|crop|camisole|cut out|cutout|bodice|keyhole|bikini|swim)\b/;
const SLEEVES = /\b(t shirt|tee|polo shirt)\b/; // short ones, unless they say otherwise
const LONG = /\b(long|maxi|modest|gown|robe)\b/;
const LADIES = /\b(woman|women|lady|ladies|heel|heels|skirt|flats)\b/, GENTS = /\b(businessman|suit and tie|dinner jacket)\b/;

// How dressed up a garment is: 0 for sport, 1 everyday, 2 smart, 3 formal.
const DRESSY = {sport: 0, casual: 1, work: 2, formal: 3};
const RUGGED = /\b(cargo|combat|jean|denim|jorts|flannel|hood|hoodie|field jacket|utility|outdoor|hiking|rolled|laced boot|work boot|desert boot|fur boot|dungarees|overalls|goth|skate|canva|linen)\b/;
const WARM = /\b(wool|sweater|jumper|knit|knitwear|coat|fur|winter|turtleneck|roll neck|cardigan|fleece|puffer|hoodie|sweatshirt|tweed|corduroy|parka|hunting vest)\b/;
const COOL = /\b(short|summer|sleeveless|tank|sandal|strappy|swim|mini|singlet)\b/;
/** Sensible clothes that would surprise on somebody who did not ask for them, with how much. */
const ODD = [[/\b(rubber|wellies|wellington)\b/, 9], [/\b(goth|platform)\b/, 3], [/\bwhite knee boot\b/, 4], [/\bglitter\b/, 2], [/\bsarouel|genie\b/, 2.5],
  [/\b(peasant|boho)\b/, 1], [/\bheadband\b/, 2], [/\bparty suit\b/, 2], [/\bfishing\b/, 1.5], [/\btweed\b/, .5], [/\bcamouflage\b/, 2.5], [/\bbow tie\b/, 1.5], [/\bhood up\b/, 2.5], [/\bhijab with fringe\b/, 2], [/\bcowboy hat\b/, 3], [/\bwizard robe\b/, 4], [/\btinted glass/, 3]];

const PATTERNED = /\b(stripe|striped|floral|paisley|print|printed|graphic|patterned|argyle|checked|plaid|flannel|checks)\b/;
const LEGS = [['shorts', /\bshorts\b/], ['skirt', /\bskirt\b/], ['leggings', /\bleggings|tights\b/], ['track', /\b(jogger|joggers|sweatpant|track pant|track trouser|jogging bottom)\b/], ['jeans', /\bjeans?\b/]];
const FEET = [['tall', /\b(knee|tall|long) boot\b/], ['boots', /\bboot\b/], ['sandals', /\b(sandal|flip flop)\b/], ['flats', /\b(flats|mary jane|ballet flats|heel|heels|pumps)\b/],
  ['trainers', /\b(sneaker|trainer|trainers|running shoe|sport shoe|skate shoe)\b/]];
const first = (table, text, otherwise) => table.find(([, test]) => test.test(text))?.[0] ?? otherwise;

/** How dressed up: [least, most]. */
function dressiness(styles, text, slot) {
  const own = styles.map(s => DRESSY[s]).filter(n => n !== undefined);
  let [lo, hi] = own.length ? [Math.min(...own), Math.max(...own)] : [1, 1];
  if (RUGGED.test(text) && slot !== 'outer' || slot === 'outer' && /\b(hood|denim|field jacket|outdoor|leather)\b/.test(text)) [lo, hi] = [Math.min(lo, 1), 1];
  if (slot === 'shoes' && /\bflats\b/.test(text)) hi = 3;
  // A dress shirt without a tie also goes with jeans.
  if (slot === 'top' && /\bdress shirt\b/.test(text)) lo = 1;
  return [lo, hi];
}

function prepare(item, at) {
  const phrases = [...item.keywords ?? [], ...[item.style ?? []].flat(), item.name ?? '', String(item.id).replace(/_/g, ' ')].map(norm);
  const text = phrases.join(' | ');
  return {item, at, text, keys: new Set(phrases), tokens: new Set(phrases.flatMap(p => p.split(' '))), ladies: LADIES.test(text), gents: GENTS.test(text)};
}

export const has = (entry, phrase) => entry.keys.has(phrase) ? 2 : phrase && phrase.split(' ').every(w => entry.tokens.has(w)) ? 1 : 0;

export function best(list, score) {
  let top = null, most = -Infinity;
  for (const x of list) { const s = score(x); if (s > most) [top, most] = [x, s]; }
  return top && {entry: top, score: most};
}

/** 0 when made for this person's sex or for anybody, more the less usual it is. */
export function misfit({item, ladies, gents}, gender) {
  if (gender > .35 && gender < .65) return 0;
  const cut = item.gender ?? 'any';
  if (cut === 'any') return gender >= .65 && ladies || gender <= .35 && gents ? .5 : 0;
  return cut === (gender >= .5 ? 'male' : 'female') ? 0 : 1;
}

export class Shelf {
  /** known: the lexicon of base words; the words only the catalogues have go to this.words. */
  constructor({wear, hair, anim}, known) {
    this.known = known;
    this.wear = wear.map(prepare);
    this.hair = hair.map(prepare);
    this.anim = anim.map(prepare);
    for (const entry of this.wear) this.describe(entry);
    this.words = new Lexicon();
    this.learn(wear, hair, anim);
  }

  /** Which kind of garment a phrase such as "leather jacket" or a region such as "trousers" stands for. */
  garment(phrase) {
    const words = splitWords(phrase);
    for (let i = 0; i < words.length; i++) for (let n = words.length; n > i; n--) {
      const id = this.known.meaning(words.slice(i, n).join(' '))?.garment;
      if (id) return id;
    }
  }

  slotOf(region) { return GARMENT[this.garment(region)]?.slots[0]; }

  describe(e) {
    const {slot, style, regions = [], keywords = []} = e.item, styles = [style ?? []].flat(), region = norm(regions[0]?.name ?? '');
    // Leggings are made to go under things, but do as trousers.
    const legs = slot === 'under' && !e.keys.has('underwear') && [...e.keys].some(w => GARMENT[this.known.meaning(w)?.garment]?.slots[0] === 'bottom');
    e.slot = legs ? 'bottom' : slot;
    e.styles = styles;
    e.kind = keywords.map(k => this.garment(k)).find(g => GARMENT[g]?.slots.includes(e.slot)) ?? this.garment(e.item.name ?? '');
    e.special = slot === 'full' || (styles.length > 0 && styles.every(s => SPECIAL.has(s) || s === 'modest')) || (styles.includes('traditional') && !styles.includes('casual'));
    e.level = dressiness(styles, e.text, e.slot);
    e.warm = WARM.test(e.text) ? 1 : COOL.test(e.text) ? -1 : 0;
    e.odd = ODD.reduce((sum, [test, by]) => sum + (test.test(e.text) ? by : 0), 0);
    e.bare = !styles.includes('modest') && BARE.test(e.text);
    e.arms = e.bare || SLEEVES.test(e.text) && !/\blong sleeved?\b/.test(e.text);
    // A suit comes with its shirt and tie, a sweater sometimes with a collar under it.
    e.pieces = new Set(WHOLE.has(slot) || regions.length > 1 ? regions.map(r => this.garment(r.name)).filter(g => g && g !== 'suit') : []);
    e.covers = Boolean(e.item.hood) || ['head', 'scarf'].includes(slot) || /\bhood up\b/.test(e.text) || e.pieces.has('hijab') || (WHOLE.has(slot) && /\bkhimar\b/.test(e.text) && /\b(chador|hijab)\b/.test(e.text));
    e.masks = /\b(motorcycle helmet|crash helmet|balaclava|mask)\b/.test(e.text);
    e.patterned = PATTERNED.test(e.text);
    e.collar = slot === 'top' && (/\b(button|(dress|linen|denim|flannel) shirt|blouse|waistcoat|tie|collar)\b/.test(e.text) || /\bpolo\b/i.test(e.item.name));
    if (e.slot === 'bottom') e.legs = first(LEGS, [...e.keys].slice(0, 4).join(' | '), 'trousers');
    else if (slot === 'suit') e.legs = /\bskirt\b/.test(e.text) ? 'skirt' : styles.includes('formal') ? 'suit' : 'trousers';
    else if (slot === 'dress') e.legs = styles.includes('formal') && /\b(gown|thobe)\b/.test(e.text) ? 'gown' : 'dress';
    e.calves = ['skirt', 'dress'].includes(e.legs) && !LONG.test(e.text) || e.slot === 'bottom' && /\brolled up\b/.test(e.text);
    if (slot === 'shoes') e.feet = first(FEET, e.text, 'leather');
    e.denim = /\b(jeans?|denim)\b/.test(region) || (['top', 'bottom', 'outer', 'dress'].includes(e.slot) && /\b(jeans?|denim)\b/.test(e.text));
    e.leather = /\b(leather|suede)\b/.test(e.text) || (slot === 'shoes' && !/\b(sneaker|trainer|canva|flats|sandal)\b/.test(e.text));
    // Uniforms, business suits and glasses look best in the colours they were made in.
    e.keepColors = e.special || !['top', 'bottom', 'outer', 'dress', 'suit', 'shoes'].includes(e.slot) || /\b(tweed|camouflage)\b/.test(e.text);
  }

  /** Words of the catalogues that the base words lack. */
  learn(wear, hair, anim) {
    const {known} = this;
    const familiar = words => {
      const tokens = words.map(word => ({word}));
      for (let i = 0; i < words.length;) {
        const hit = known.find(tokens, i);
        if (!hit || ['skip', 'ordinary', 'missing'].includes(hit.sense.k)) return false;
        i = hit.end;
        if (hit.sense.k === 'action' && i < words.length) return false; // "football shirt"
      }
      return true;
    };
    const learn = (item, sense, single) => {
      for (const phrase of [...item.keywords ?? [], item.name ?? '']) {
        const words = splitWords(String(phrase)).map(fold);
        // A phrase of familiar words ("red dress") is read word by word instead.
        if (!words.length || words.length > 4 || familiar(words)) continue;
        if (words.length > 1 || !known.words.has(words[0]) || single && known.meaning(words[0])?.worn) this.words.add(phrase, sense(String(phrase).toLowerCase()));
        else if (single && known.meaning(words[0])?.k === 'ordinary') this.words.add(phrase, {k: 'hint'});
      }
    };
    const slots = new Map();
    for (const {keywords, slot} of wear) for (const word of keywords ?? []) slots.set(word, (slots.get(word) ?? new Set()).add(slot));
    for (const item of wear) {
      learn(item, word => ({k: 'garment', garment: known.meaning(splitWords(word).at(-1))?.garment ?? word, slots: [...slots.get(word) ?? [item.slot]]}), true);
    }
    for (const item of hair.filter(i => !['brows', 'lashes'].includes(i.kind))) {
      learn(item, word => item.kind === 'hair' ? {k: 'cut', label: word, find: [word]} : {k: 'beard', label: word, find: [word], kind: item.kind});
    }
    for (const item of anim) learn(item, word => ({k: 'action', action: word, label: word, want: [word], category: [item.category]}));
  }
}

// What somebody asked to see on the person, and how well each garment of the wardrobe answers it.
import {GARMENT, LIKE, PATTERNS, USUAL} from './clothes.js';
import {COLORS} from './colors.js';
import {fold} from './lexicon.js';
import {ROLE} from './roles.js';
import {has, norm} from './shelf.js';

export const WHOLE = new Set(['full', 'suit']);
export const BODY_SLOTS = new Set(['full', 'suit', 'dress', 'top', 'bottom', 'shoes']);

const COLOR_WORDS = new Set(Object.keys(COLORS).flatMap(name => name.split(' ')));
const MADE = new Map(Object.entries(PATTERNS).flatMap(([pattern, words]) => words.split(', ').map(w => [norm(w), pattern])));
const listed = pattern => PATTERNS[pattern]?.split(', ') ?? [pattern];
/** What else will do. Stripes are a pattern, but often just navy and white. */
const ALSO = {patterned: ['floral', 'striped', 'checked', 'dotted'], colourful: ['floral']};
/** The words that show a garment has the pattern. */
export const sayings = pattern => [pattern, ...ALSO[pattern] ?? []].flatMap(listed).map(norm);

/** A wish for one garment, ready for scoring. */
export function wish(fact) {
  const kind = GARMENT[fact.garment] ?? {slots: [], words: [], kinds: [], near: []}, typed = norm(fact.word ?? fact.garment), own = typed.split(' ');
  // "black and white striped shirt" asks for a "striped shirt", and so does "shirt striped black".
  const raw = norm(fact.raw ?? '').split(' '), names = new Map();
  for (const name of [...raw.map((_, i) => raw.slice(i).join(' ')), ...raw.filter(w => !own.includes(w)).map(w => `${w} ${typed}`)]) {
    if (name.length > typed.length && name.includes(' ')) names.set(name, name.split(' ').every(w => own.includes(w) || COLOR_WORDS.has(w)) ? 10.6 : 12);
  }
  for (const name of [...names.keys()]) if (LIKE[name]) names.set(LIKE[name], 11);
  // "Leather jacket" is one word for a garment, yet names what it is made of.
  const made = [...fact.patterns ?? [], ...own.flatMap(w => MADE.get(w) ?? [])];
  return {
    from: [], ...fact, made, names, typed,
    colors: fact.colors?.length || !USUAL[typed] ? fact.colors ?? [] : [COLORS[USUAL[typed]]],
    slots: [...kind.slots, ...fact.slots ?? [], ...fact.from?.length && kind.slots.includes('dress') ? ['suit'] : []],
    special: made.length > (fact.patterns?.length ?? 0) || !kind.words.some(w => norm(w) === typed),
    words: kind.words.map(norm), kinds: kind.kinds.map(norm), near: kind.near.map(norm), like: LIKE[typed] ?? LIKE[fold(typed)],
    extras: (fact.extra ?? []).map(sayings)
  };
}

/** How well a garment answers a wish: 7 and up is the thing itself, 2 to 6 something like it. */
export const answers = (entry, w) => (w.scores ??= [])[entry.at] ??= judge(entry, w);

/** "Arab dress": whether the garment is known to be from there. */
export const isFrom = (entry, w) => w.from.length > 0 && w.from.every(place => has(entry, norm(place)));

const ANY_SHOES = new Set(['shoes', 'sneakers', 'heels']);
/** Trainers are shoes and a blouse is a top, but a cap is no hat when there are hats. */
const sameKind = (entry, w) => entry.kind === w.garment || (w.garment === 'shoes' && ANY_SHOES.has(entry.kind)) || (w.garment === 'top' && entry.slot === 'top');

/** Whether a garment can show the colour that was asked for. */
function recolors({item: {regions = []}, pieces, patterned, slot}, w) {
  if (!regions.length) return -1.5;
  const whole = !pieces.size || pieces.has(w.garment) || WHOLE.has(slot);
  return .8 - (whole ? 0 : 2) - (patterned && !w.extras.length ? 1.5 : 0);
}

export function judge(entry, w) {
  const fitting = w.slots.includes(entry.slot), same = sameKind(entry, w), tested = list => list.findIndex(x => entry.keys.has(x));
  let score = Math.max(0, ...[...w.names].map(([name, worth]) => entry.keys.has(name) ? worth : 0));
  if (!score && entry.keys.has(w.typed)) score = same || w.special ? 10 : 7;
  if (!score && !w.special && same) score = 10;
  if (!score && has(entry, w.typed)) score = fitting ? 7 : 5;
  if (!score && w.like && entry.keys.has(w.like)) score = 6.2;
  if (!score && (same || tested(w.words) >= 0)) score = w.special ? 5.5 : 7;
  if (!score && tested(w.kinds) >= 0) score = w.special ? 4.5 : 7;
  if (!score) {
    const i = tested(w.near);
    score = i >= 0 ? (fitting ? 5 : 4) - Math.min(i, 5) * .4 : fitting && BODY_SLOTS.has(entry.slot) ? 2 : 0;
  }
  // "suit" is also said of whole outfits that hold the garment; a scarf is no use as a shirt.
  if (!fitting) score *= WHOLE.has(entry.slot) ? .75 : score >= 8 ? .6 : 0;
  if (!['outer', 'head'].includes(entry.slot) && entry.pieces.has(w.garment)) score = Math.max(score, w.special ? 4 : 7);
  if (!score) return 0;
  for (const x of w.extras) if (x.some(word => has(entry, word))) score += 2.5;
  if (isFrom(entry, w)) score = Math.max(score + 7, 14);
  return score + (w.colors.length ? recolors(entry, w) : 0);
}

/** The role somebody named, with the words to look for in the wardrobe. */
export function prepared(f) {
  const role = ROLE[f.role], own = role.want[0] !== '-';
  return {...role, word: f.word, colors: f.colors ?? [], want: (own ? [f.word, ...role.want] : role.want.slice(1)).map(norm)};
}

export function roleAnswers(entry, role) {
  const most = WHOLE.has(entry.slot) || entry.slot === 'dress' ? 10 : 8, i = role.want.findIndex(x => entry.keys.has(x));
  if (i >= 0) return most - Math.min(i, 6) * .7;
  // "Police cap", but not "race driver" for somebody who drives a taxi.
  const names = BODY_SLOTS.has(entry.slot) ? [] : (entry.item.keywords ?? []).slice(0, 3).map(k => norm(k).split(' '));
  return names.some(name => role.want.slice(0, 2).some(x => x.split(' ').every(w => name.includes(w)))) ? 5 : 0;
}

/** "burgundy+gold monk robe" -> colours and the rest. */
function colored(part) {
  const words = part.split(' ');
  for (let n = Math.min(2, words.length - 1); n > 0; n--) {
    const colors = words.slice(0, n).join(' ').split('+').map(name => COLORS[name]);
    if (colors.every(Boolean)) return {colors, word: words.slice(n).join(' ')};
  }
  return {colors: [], word: part};
}

/** Clothes that suggest a role when the wardrobe has no outfit made for it. */
export function makeshift(shelf, role, gender) {
  return role.parts.filter(p => !p.startsWith(gender >= .5 ? 'f:' : 'm:')).map(part => {
    const exact = part.endsWith('!'), {colors, word} = colored(part.replace(/^[mf]:|!$/g, '')), [first, ...rest] = word.split(' ');
    // "Leather jacket" has a name of its own, "printed t shirt" has not.
    const pattern = PATTERNS[first] && rest.length && !shelf.known.meaning(word)?.garment ? first : null;
    const name = pattern ? rest.join(' ') : word;
    return wish({garment: shelf.garment(name), word: name, raw: word, colors, extra: pattern ? [pattern] : [], soft: true, exact});
  });
}

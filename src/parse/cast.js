// Picks clothes, hair and a clip from the catalogues (docs/DATA.md) for what was asked, and
// fills the rest so that the person is always fully dressed in things that go together.
import {GARMENT, GARMENT_STYLE, PARTS, PATTERNS, ROLE, USUAL} from './clothes.js';
import {COLORS, DENIM, LEATHER, mix, PALETTES} from './colors.js';
import {fold, Lexicon, splitWords} from './lexicon.js';

const norm = phrase => splitWords(String(phrase)).map(fold).join(' ');
const COSTUME = new Set(['fantasy', 'swim', 'sleep', 'traditional', 'work', 'underwear']);
const isCostume = item => { const own = [item.style ?? []].flat(); return item.slot === 'full' || (own.length > 0 && own.every(s => COSTUME.has(s))); };
const COMPOSITE = new Set(['full', 'suit']);
const LIGHT_SHOES = /\b(flats?|heels?|pumps?|court shoes?|sandals?)\b/; // with a dress
const BODY_SLOTS = new Set(['full', 'suit', 'dress', 'top', 'bottom', 'shoes']);
const LENGTHS = ['bald', 'buzz', 'short', 'medium', 'long'], TEXTURES = ['straight', 'wavy', 'curly', 'coily'];
const DETAIL = /sole|lace|button|belt|buckle|trim|zip|lining|metal|strap|eyelet|cuff|logo|skin|lens|badge|detail/;
const BARE = /\b(short|mini|sleeveless|strapless|tank|halter|crop|camisole|cut out|cutout|bodice|keyhole|bikini|swim)\b/;

const LADIES = /\b(woman|women|lady|ladies|heel|heels|skirt|flats)\b/;

/** The catalogues, prepared for searching, and the words in them that the lexicon lacks. */
export class Shelf {
  constructor({wear, hair, anim}, known) {
    const prepare = item => {
      const phrases = [...item.keywords ?? [], ...[item.style ?? []].flat(), item.name ?? '', String(item.id).replace(/_/g, ' ')].map(norm);
      const text = phrases.join(' | ');
      return {item, text, keys: new Set(phrases), tokens: new Set(phrases.flatMap(p => p.split(' '))), ladies: LADIES.test(text)};
    };
    this.known = known;
    this.wear = wear.map(prepare);
    for (const [at, e] of this.wear.entries()) {
      const {slot, style, regions = []} = e.item, words = [...e.keys], first = regions[0]?.name ?? '';
      e.at = at;
      e.styles = [style ?? []].flat();
      e.costume = isCostume(e.item);
      e.bare = !e.styles.includes('modest') && BARE.test(e.text);
      // Leggings are made to go under things, but do as trousers.
      const legs = slot === 'under' && !e.keys.has('underwear') && words.some(w => known.meaning(w)?.slots?.includes('bottom') || GARMENT[known.meaning(w)?.garment]?.slots[0] === 'bottom');
      e.slot = legs ? 'bottom' : slot;
      // A suit comes with its shirt and tie.
      e.pieces = new Set(COMPOSITE.has(slot) || slot === 'dress' ? regions.map(r => this.garment(r.name)).filter(g => g && g !== 'suit') : []);
      e.denim = /\b(jean|denim)\b/.test(norm(first)) || (['top', 'bottom', 'outer', 'dress'].includes(slot) && /\b(jean|denim)\b/.test(e.text));
      // Leather, uniforms, business suits and glasses look best in the colours they were made in.
      e.keepColors = e.costume || e.styles.includes('traditional') || slot === 'suit' && e.styles.includes('formal') || !['top', 'bottom', 'outer', 'dress', 'suit', 'scarf', 'shoes'].includes(slot)
        || /\b(leather|suede|tweed|camouflage)\b/.test(e.text) || (slot === 'shoes' && !/\b(sneaker|trainer|canva|flat)\b/.test(e.text));
    }
    this.hair = hair.map(prepare);
    this.anim = anim.map(prepare);
    this.words = new Lexicon();
    const familiar = words => {
      const tokens = words.map(word => ({word}));
      for (let i = 0; i < words.length;) {
        const hit = known.find(tokens, i);
        if (!hit || hit.sense.k === 'skip' || hit.sense.k === 'ordinary') return false;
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
        if (words.length > 1 || !known.words.has(words[0])) this.words.add(phrase, sense(String(phrase).toLowerCase()));
        else if (single && known.meaning(words[0])?.k === 'ordinary') this.words.add(phrase, {k: 'hint'});
      }
    };
    const kept = new Map();
    for (const {keywords, slot} of wear) for (const word of keywords ?? []) kept.set(word, (kept.get(word) ?? new Set()).add(slot));
    for (const item of wear) {
      learn(item, word => ({k: 'garment', garment: known.meaning(splitWords(word).at(-1))?.garment ?? word, slots: [...kept.get(word) ?? [item.slot]]}), true);
    }
    for (const item of hair.filter(i => !['brows', 'lashes'].includes(i.kind))) {
      learn(item, word => item.kind === 'hair' ? {k: 'cut', label: word, find: [word]}
        : {k: 'beard', label: word, find: [word], kind: item.kind});
    }
    for (const item of anim) learn(item, word => ({k: 'action', action: word, label: word, want: [word], category: [item.category]}));
  }

  /** Which kind of garment a region name such as "trousers" stands for. */
  garment(region) { return splitWords(region).map(w => this.known.meaning(w)?.garment).find(Boolean); }

  slotOf(region) { return GARMENT[this.garment(region)]?.slots[0]; }
}

const has = (entry, phrase) => entry.keys.has(phrase) ? 2 : phrase && phrase.split(' ').every(w => entry.tokens.has(w)) ? 1 : 0;
const best = (list, score) => {
  let top = null, most = -Infinity;
  for (const x of list) { const s = score(x); if (s > most) [top, most] = [x, s]; }
  return top && {entry: top, score: most};
};
/** 0 when made for this person's sex or for anybody, more the less usual it is. */
const misfit = ({item, ladies}, gender) => {
  if (gender > .35 && gender < .65) return 0;
  const cut = item.gender ?? 'any';
  if (cut === 'any') return gender >= .65 && ladies ? .5 : 0;
  return cut === (gender >= .5 ? 'male' : 'female') ? 0 : 1;
};

// ---------- clothes ----------

const MADE = new Map(Object.entries(PATTERNS).flatMap(([pattern, words]) => words.split(', ').map(w => [norm(w), pattern])));

/** A wish for one garment, ready for scoring. */
function wish(fact) {
  const kind = GARMENT[fact.garment] ?? {slots: [], words: [], kinds: [], near: []}, typed = norm(fact.word ?? fact.garment);
  // "black and white striped shirt" also asks for a "striped shirt".
  const raw = norm(fact.raw ?? '').split(' '), tails = raw.map((_, i) => raw.slice(i).join(' ')).filter(t => t.length > typed.length && t.includes(' '));
  // "Leather jacket" is one word for a garment, yet names what it is made of.
  const made = [...fact.patterns ?? [], ...typed.split(' ').flatMap(t => MADE.get(t) ?? [])];
  return {
    from: [], ...fact, made, colors: fact.colors?.length || !USUAL[typed] ? fact.colors ?? [] : [COLORS[USUAL[typed]]], typed, tails, slots: [...kind.slots, ...fact.slots ?? [], ...fact.from?.length && kind.slots.includes('dress') ? ['suit'] : []], special: made.length > (fact.patterns?.length ?? 0) || !kind.words.some(w => norm(w) === typed),
    words: kind.words.map(norm), kinds: kind.kinds.map(norm), near: kind.near.map(norm),
    extras: (fact.extra ?? []).map(x => (PATTERNS[x]?.split(', ') ?? [x]).map(norm))
  };
}

/** How well a garment answers a wish: 7 and up is the thing itself, 2 to 6 something like it. */
const answers = (entry, w) => (w.scores ??= [])[entry.at] ??= judge(entry, w);

/** "Arab dress": whether the garment is known to be from there. */
const isFrom = (entry, w) => w.from.length > 0 && w.from.every(place => has(entry, norm(place)));

function judge(entry, w) {
  const fitting = w.slots.includes(entry.slot), tested = list => list.findIndex(x => entry.keys.has(x));
  let score = 0;
  if (w.tails.some(t => entry.keys.has(t))) score = 12;
  else if (entry.keys.has(w.typed)) score = 10;
  else if (tested(w.words) >= 0) score = w.special ? 5.5 : 8;
  else if (has(entry, w.typed)) score = fitting ? 7 : 5;
  else if (tested(w.kinds) >= 0) score = w.special ? 4.5 : 7;
  else {
    const i = tested(w.near);
    score = i >= 0 ? (fitting ? 5 : 4) - Math.min(i, 5) * .4 : fitting && BODY_SLOTS.has(entry.slot) ? 2 : 0;
  }
  // "suit" is also said of whole outfits that hold the garment; a scarf is no use as a shirt.
  if (!fitting) score *= COMPOSITE.has(entry.slot) ? .75 : score >= 8 ? .6 : 0;
  if (entry.pieces.has(w.garment)) score = Math.max(score, w.special ? 4 : 7);
  if (!score) return 0;
  for (const x of w.extras) if (x.some(word => has(entry, word))) score += 2.5;
  if (isFrom(entry, w)) score = Math.max(score + 7, 14);
  return score + (w.colors.length ? entry.item.regions?.length ? .8 : -1.5 : 0);
}

function roleAnswers(entry, role) {
  const most = COMPOSITE.has(entry.slot) || entry.slot === 'dress' ? 10 : 8;
  const i = role.want.findIndex(x => entry.keys.has(x));
  if (i >= 0) return most - Math.min(i, 6) * .7;
  return has(entry, role.want[0]) || has(entry, role.want[1] ?? '') ? 5 : 0;
}

/** How many of the wishes in `list` a garment meets; each is a list of words for one thing. */
const suits = (e, list) => list.filter(words => words.some(x => has(e, x))).length;

const prepared = f => ({...ROLE[f.role], word: f.word, want: [f.word, ...ROLE[f.role].want].map(norm)});

/** Long lists of clothes are cut to what one person could wear. */
const distinct = wears => [...new Map(wears.map(f => [f.raw, f])).values()].slice(0, 12);

/** Clothes that suggest a role when the wardrobe has no outfit made for it. */
function makeshift(shelf, role) {
  return role.parts.map(part => {
    const [first, ...rest] = part.split(' '), color = rest.length ? COLORS[first] : undefined, word = color || PATTERNS[first] ? rest.join(' ') : part;
    return wish({garment: shelf.known.meaning(word)?.garment, word, colors: color ? [color] : [], extra: PATTERNS[first] ? [first] : [], soft: true});
  });
}

function dress(shelf, facts, who, draw, notes) {
  const entries = shelf.wear, {gender} = who;
  if (!entries.length) return [];
  const general = facts.filter(f => f.k === 'clothes'), roles = facts.filter(f => f.k === 'role').map(prepared), role = roles[0];
  const without = facts.filter(f => f.k === 'without').map(wish);
  const extras = general.flatMap(f => f.not ? [] : f.extra).map(x => (PATTERNS[x]?.split(', ') ?? [x]).map(norm));
  const wishes = distinct(facts.filter(f => f.k === 'wear')).map(wish).flatMap(w => {
    const whole = !PARTS[w.garment] || entries.some(e => answers(e, w) >= 7 && misfit(e, gender) < 1);
    return whole ? [w] : PARTS[w.garment].map(word => ({...wish({...w, scores: undefined, word, garment: shelf.known.meaning(word)?.garment ?? 'trousers'}), soft: true}));
  });
  // A hood would hide the hair or beard that was described.
  const noHood = facts.some(f => f.k === 'hair' || f.k === 'beard' && !f.none) && !extras.flat().some(x => x.includes('hood'));
  if (role) {
    // A whole outfit made for the role needs only what is worn with it, such as the hat.
    const made = new Set(entries.filter(e => roleAnswers(e, role) >= 5 && misfit(e, gender) < 1).map(e => e.slot)), whole = ['full', 'suit', 'dress'].some(slot => made.has(slot));
    const spare = slot => slot === 'shoes' ? made.has('full') : slot === 'outer' || BODY_SLOTS.has(slot);
    wishes.push(...makeshift(shelf, role).filter(w => !(noHood && w.typed.includes('hood')) && (!whole || w.colors.length && w.slots.includes('dress') || !w.slots.some(spare))));
    if (role.color && !general.some(f => f.colors.length)) general.push({colors: [COLORS[role.color]], extra: [], styles: [], all: role.id === 'goth'});
  }

  const styles = new Set([...facts.filter(f => f.k === 'style' && !f.not).map(f => f.style), ...general.flatMap(f => f.styles), ...wishes.flatMap(w => [...w.styles ?? [], ...GARMENT_STYLE[w.garment] ? [GARMENT_STYLE[w.garment]] : []])]);
  // "traditional" asks for clothes from somewhere, so here the place that was named matters.
  const places = styles.has('traditional') ? facts.filter(f => f.k === 'ancestry' && f.name).map(f => norm(f.name)) : [];
  if (places.length && who.ancestry.middle_eastern > .8) places.push('arab');
  const local = places.length ? entries.filter(e => suits(e, [places])) : [], borrowed = !local.some(e => misfit(e, gender) < 1);
  if (places.length && !local.length) {
    styles.delete('traditional');
    notes.push({level: 'info', text: `There are no traditional clothes for “${facts.find(f => f.k === 'ancestry' && f.name).name}” in the wardrobe yet.`});
  }
  const unwanted = new Set(facts.filter(f => f.k === 'style' && f.not).map(f => f.style)), asked = styles.size > 0;
  // Costumes wait to be asked for; everyday clothes come first.
  let mood = new Set(asked ? [...styles, ...role ? [role.style] : []] : [role?.style ?? draw.pick('style', [['casual', 76], ['formal', 14], ['sport', 10]])]);
  const jitters = entries.map(e => draw.unit(`wear ${e.item.id}`) * 1.6), jitter = e => jitters[e.at];
  const styleOf = e => {
    // A role with no outfit of its own does not get somebody else's.
    const shared = e.costume && role && !asked && !roleAnswers(e, role) ? 0 : e.styles.filter(s => mood.has(s)).length;
    if (e.styles.some(s => unwanted.has(s))) return -8;
    const special = e.styles.includes('fantasy') ? 'fantasy' : e.styles.includes('traditional') && !e.styles.includes('casual') ? 'traditional' : null;
    return (shared ? 2 + shared * .5 : asked ? -2 : 0) - (e.costume && !shared ? 9 : 0) - (special && !mood.has(special) && !(asked && e.styles.some(s => s !== 'traditional' && mood.has(s))) ? 5 : 0) - (e.bare && mood.has('modest') ? 6 : 0);
  };
  const refused = e => without.some(w => answers(e, w) >= 7 && (w.slots.includes(e.slot) || !BODY_SLOTS.has(e.slot)));
  // A hijab that was asked for is worn by a man too, but trousers are those made for him.
  const named = e => wishes.some(w => !w.soft && answers(e, w) >= 10);
  const only = wishes.filter(w => !w.soft && !entries.some(e => misfit(e, gender) < 1 && answers(e, w) >= 10));
  const misfits = e => misfit(e, gender) * (only.some(w => answers(e, w) >= 10) || borrowed && local.includes(e) ? 1 : 7);
  const value = e => (named(e) ? Math.max(0, styleOf(e)) : styleOf(e)) + jitter(e) + suits(e, extras) * 3 + (places.length ? suits(e, [places]) * 6 : 0) - misfits(e) - (refused(e) ? 20 : 0) - (without.some(w => e.pieces.has(w.garment)) ? 5 : 0);

  const accessory = e => !BODY_SLOTS.has(e.slot);
  const chosen = [], covered = new Map(), slots = new Set();
  const wear = (entry, w) => { chosen.push({entry, wishes: w ? [w] : []}); slots.add(entry.slot).add(entry.item.slot); };

  // 1. Which wishes are for the main outfit, and which for something worn with it.
  const main = [], extra = [];
  for (const w of wishes) {
    const of = test => best(entries.filter(e => test(e) && answers(e, w) > 0 && !refused(e)), e => answers(e, w) + (role ? roleAnswers(e, role) : 0) - misfits(e) * .3 + styleOf(e) * .3 + jitter(e) * .4)?.entry;
    const outer = of(accessory), body = of(e => !accessory(e));
    if (outer && answers(outer, w) >= (w.soft ? 7 : 3) && !(body && answers(outer, w) < answers(body, w))) extra.push({w, entry: outer});
    else if (!w.soft || w.slots.some(slot => BODY_SLOTS.has(slot))) main.push(w);
  }

  // 2. The main outfit: one whole outfit, a dress with shoes, or top, bottom and shoes.
  const noShoes = without.some(w => w.garment === 'shoes' && !w.special);
  const worth = e => {
    const wished = main.reduce((sum, w) => sum + answers(e, w) * (w.soft ? .6 : 2), 0);
    return wished + (role ? roleAnswers(e, role) : 0) + value(e) - (e.item.slot === 'under' && wished < 10 ? 6 : 0);
  };
  const pick = (slot, bonus = () => 0) => best(entries.filter(e => e.slot === slot), e => worth(e) + bonus(e));
  const parts = Object.fromEntries([...BODY_SLOTS].map(slot => [slot, slot === 'shoes' && noShoes ? null : pick(slot)]));
  const belongs = e => has(e, role.want[0]) > 0 || has(e, norm(role.id)) > 0;
  const coat = role && Math.max(0, ...entries.filter(e => e.slot === 'outer' && belongs(e) && misfit(e, gender) < 1).map(e => roleAnswers(e, role) + 1));
  const plans = [['full'], ['suit', 'shoes'], ['dress', 'shoes'], ['top', 'bottom', 'shoes']].map((names, i) => {
    const got = names.map(n => parts[n]).filter(Boolean), complete = got.length === names.length - (noShoes && i ? 1 : 0);
    let score = [0, -1, gender < .5 ? .3 : -3, .8][i] + draw.unit(`plan ${i}`) * 2.2 - (complete ? 0 : 30) - (i || !noShoes ? 0 : 12);
    score += got.reduce((sum, p) => sum + value(p.entry), 0) / Math.max(1, got.length);
    for (const w of main) {
      const most = Math.max(0, ...got.map(p => answers(p.entry, w)));
      score += (most >= 2 ? most : -10) * (w.soft ? .5 : 1.6);
    }
    // A suit already has its jacket, so another one goes over it only if both were asked for.
    if (extra.some(x => !x.w.soft && x.entry.slot === 'outer') && got.some(p => p.entry.slot === 'suit' && p.entry.styles.includes('formal') && !main.some(w => answers(p.entry, w) >= 8))) score -= 8;
    if (role) score += Math.max(i ? coat : 0, ...got.map(p => roleAnswers(p.entry, role))) || -4;
    return {got, score};
  });
  for (const {entry} of plans.reduce((a, b) => b.score > a.score ? b : a).got) wear(entry);
  // Shoes go with what is worn above them, so they are chosen last.
  if (slots.has('shoes')) {
    const above = new Set(chosen.filter(c => c.entry.slot !== 'shoes').flatMap(({entry: {styles: own}}) => own.length > 1 && !mood.has('fantasy') ? own.filter(s => s !== 'fantasy') : own));
    const gown = gender < .5 && slots.has('dress');
    if (!asked && !role) mood = above;
    chosen.find(c => c.entry.slot === 'shoes').entry = pick('shoes', e => (e.styles.some(s => above.has(s)) ? 1.5 : 0) + (gown && LIGHT_SHOES.test(e.text) ? mood.has('formal') ? 5.5 : 1.2 : 0)).entry;
  }
  for (const w of main) {
    const by = best(chosen, c => answers(c.entry, w));
    if (by.score >= 2) { by.entry.wishes.push(w); covered.set(w, by.entry.entry); }
  }

  // 3. What goes on top of it.
  for (const {w, entry} of extra) {
    if (slots.has(entry.slot)) continue;
    wear(entry, w);
    covered.set(w, entry);
  }
  const add = (slot, score, least) => {
    if (slots.has(slot)) return;
    const top = best(entries.filter(e => e.slot === slot && misfit(e, gender) < 1 && !refused(e)), e => score(e) + jitter(e) * .2);
    if (top?.score >= least) wear(top.entry);
  };
  if (role) for (const slot of chosen[0].entry.slot === 'full' ? ['head', 'scarf'] : ['outer', 'head', 'scarf']) add(slot, e => belongs(e) && !(noHood && has(e, 'hood')) ? roleAnswers(e, role) : 0, 5);
  for (const words of extras) {
    const met = words.includes('hooded') ? [...words, 'hood'] : words;
    if (!chosen.some(c => suits(c.entry, [met]))) for (const slot of ['outer', 'head', 'face', 'neck', 'scarf']) add(slot, e => suits(e, [words]) * 9 + Math.min(0, styleOf(e)), 7);
  }

  // 4. Say what could not be done.
  for (const w of wishes.filter(x => !x.soft)) {
    const entry = covered.get(w), name = [...w.patterns, ...w.from, w.word ?? w.garment].join(' ');
    if (!entry) {
      const known = entries.some(e => answers(e, w) >= 3);
      notes.push({level: 'warn', text: known ? `“${w.text}” was left out: it cannot be worn with the rest.` : `“${name}” is not in the wardrobe yet.`});
    } else if (!isFrom(entry, w) && (w.from.length || judge(entry, {...w, extras: [], colors: []}) < 6.5 || !w.made.every(p => suits(entry, [PATTERNS[p].split(', ').map(norm)])))) {
      notes.push({level: 'info', text: `“${name}” is not in the wardrobe yet, so this is the nearest: ${entry.item.name}.`});
    }
  }
  if (role && role.style !== 'casual' && !chosen.some(c => roleAnswers(c.entry, role) >= 5)) notes.push({level: 'info', text: `There is no outfit for “${role.word}” in the wardrobe yet, so this is made up from other clothes.`});
  if (roles.length > 1 && new Set(roles.map(r => r.id)).size > 1) notes.push({level: 'info', text: `One outfit at a time: this is the one for “${role.word}”.`});
  for (const c of chosen) c.asMade = Boolean(role && roleAnswers(c.entry, role) >= 5);
  return paint(shelf, chosen, general, draw, notes);
}

const clothColor = color => color.cloth ?? color.hair;
const near = (a, b) => [1, 3, 5].reduce((sum, i) => sum + Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)), 0) < 90;

function vivid(color = '#000000') {
  const c = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  return Math.max(...c) - Math.min(...c) > 100;
}

function denim(color) {
  const i = ['blue', 'light blue', 'dark blue', 'navy'].indexOf(color.name);
  return i < 0 ? clothColor(color) : DENIM[Math.min(i, 2)];
}

/** Colours for every garment: what was asked for, else one small palette or the colours as made. */
function paint(shelf, chosen, general, draw, notes) {
  const colors = general.filter(f => !f.not).flatMap(f => f.colors), all = general.some(f => f.all);
  const avoid = general.filter(f => f.not).flatMap(f => f.colors).map(clothColor);
  const palettes = PALETTES.filter(p => !avoid.some(a => Object.values(p).some(c => near(a, c))));
  const palette = draw.pick('palette', (palettes.length ? palettes : PALETTES).map(p => [p, 1])), asMade = !avoid.length && draw.unit('as made') < .35;
  return chosen.map(({entry, wishes, asMade: own}) => {
    const {item, slot} = entry, out = {}, regions = item.regions ?? [], areas = regions.filter(r => !DETAIL.test(r.name));
    const set = (region, color) => { if (region && color) out[region.name] = color; };
    const tint = (region, color) => set(region, entry.denim ? denim(color) : clothColor(color));
    const family = r => (areas.length > 1 ? shelf.slotOf(r.name) : null) ?? slot;

    if (colors.length && (BODY_SLOTS.has(slot) || slot === 'outer' || all)) {
      areas.forEach((r, i) => {
        const part = family(r), n = Math.min(colors.length - 1, {bottom: 1, shoes: 2}[part] ?? i);
        // Somebody dressed in green still has ordinary shoes, a white shirt under the jacket.
        if (part === 'shoes' && !all && colors.length < 3) return;
        if (i && !all && part !== 'bottom' && COMPOSITE.has(slot)) return;
        if (part === 'bottom' && colors.length < 2 && slot === 'bottom') set(r, mix(clothColor(colors[0]), '#101014', .12));
        else tint(r, colors[n]);
      });
    } else if (entry.denim) {
      if (draw.unit('denim') < .5) set(areas[0], draw.pick('denim color', DENIM.map(d => [d, 1])));
    } else if (!asMade && !own && !entry.keepColors) set(areas[0], palette[slot]);
    // Bright blue boots wait to be asked for.
    else if (slot === 'shoes' && !own && !wishes.some(w => w.special) && vivid(regions[0]?.color)) set(areas[0], draw.pick('leather', LEATHER.map(c => [c, 1])));

    // What was asked for goes over what the role suggests.
    for (const w of [...wishes.filter(x => x.soft), ...wishes.filter(x => !x.soft)]) {
      if (!w.colors.length) continue;
      const own = areas.filter(r => w.slots.includes(shelf.slotOf(r.name))), usable = own.length ? own : COMPOSITE.has(slot) && !w.slots.includes(slot) ? [] : [...areas, ...regions.filter(r => !areas.includes(r))];
      if (!usable.length) notes.push({level: 'info', text: `The colour of “${item.name}” cannot be changed.`});
      w.colors.forEach((color, i) => tint(usable[i], color));
    }
    return {id: item.id, colors: out};
  });
}

// ---------- hair ----------

// Hair colour is drawn from everybody's hair, whatever the ancestry; most hair is dark.
const NATURAL = [['#17110e', 36], ['#2a1b14', 28], ['#4b2f1f', 19], ['#6d4a30', 8], ['#8f6a42', 4], ['#c19a5e', 3], ['#7a3a22', 2]];
const GREY = '#b3aea8';

function colorOfHair(wanted, beard, age, draw) {
  const said = wanted.colors.at(-1) ?? beard.find(f => f.color)?.color;
  if (said?.hair ?? said?.cloth) return said.hair ?? said.cloth;
  const own = draw.pick('hair color', NATURAL.filter(([c]) => !wanted.notColors.some(n => near(n, c))));
  const grey = Math.max(0, Math.min(1, (age - 40 + draw.between('grey', -12, 14)) / 32));
  return mix(own, GREY, Math.round(grey * 20) / 20);
}

function wantedHair(facts) {
  const wanted = {find: [], colors: [], notColors: [], notLike: []};
  for (const f of facts.filter(x => x.k === 'hair')) {
    if (f.not) {
      wanted.notColors.push(...f.colors.map(c => c.hair ?? c.cloth));
      wanted.notLike.push(f);
      continue;
    }
    if (f.hairy) { wanted.hairy = true; continue; }
    // "bald" and "long hair" cancel each other; colours stay.
    if (f.bald) Object.assign(wanted, {bald: true, length: 'bald', find: [], strands: undefined});
    else if (f.length || f.texture || f.find.length || f.strands) Object.assign(wanted, {bald: false, length: f.length ?? (wanted.bald ? undefined : wanted.length)});
    wanted.texture = f.texture ?? wanted.texture;
    if (f.strands) wanted.strands = f.strands;
    else if (f.texture && f.texture !== 'coily' || f.find.length) wanted.strands = undefined;
    wanted.bangs ||= f.bangs;
    wanted.big ||= f.big;
    wanted.find.push(...f.find);
    wanted.colors.push(...f.colors);
  }
  return wanted;
}

function groom(shelf, facts, who, draw, notes) {
  const wanted = wantedHair(facts), beard = facts.filter(f => f.k === 'beard'), {gender, age} = who;
  const of = kind => shelf.hair.filter(e => e.item.kind === kind);
  const jitter = (e, by) => draw.unit(`hair ${e.item.id}`) * by, color = colorOfHair(wanted, beard, age, draw);
  const fit = (e, by = 4) => misfit(e, gender) * -by;
  const finds = (e, list) => {
    const i = list.findIndex(x => has(e, norm(x)));
    return i < 0 ? 0 : 9 - Math.min(i, 5) * 1.2 - (has(e, norm(list[i])) === 1 ? 3 : 0);
  };
  const steps = (list, a, b) => Math.abs(list.indexOf(a) - list.indexOf(b));
  let mesh = null;
  const hair = [], add = (e, c = color) => { if (e) hair.push({id: e.item.id, color: c}); };

  const bald = wanted.bald ?? (!wanted.hairy && !wanted.find.length && !wanted.length && !wanted.texture && !wanted.colors.length && !facts.some(f => f.k === 'hair')
    && gender > .5 && age > 42 && draw.unit('bald') < .12);
  if (bald) add(of('hair').find(e => e.item.length === 'bald'));
  else {
    const free = gender >= .5 ? {bald: -20, buzz: .6, short: 1.6, medium: -.8, long: -2} : {bald: -20, buzz: -3, short: .4, medium: 1.2, long: 1.4};
    const top = best(of('hair'), e => {
      const {length, texture, bangs, tied} = e.item;
      let s = fit(e, wanted.length || wanted.find.length ? 1.5 : 4) + jitter(e, wanted.texture ? 1.4 : 2.6) + finds(e, wanted.find) * (wanted.strands ? 1.4 : 1);
      s += wanted.length ? [5, 1.5, -1.5, -3, -4][steps(LENGTHS, length, wanted.length)] ?? 0 : (free[length] ?? 0) * (wanted.find.length ? .4 : 1);
      if (length === 'bald') s -= 20;
      // Braids and locs are drawn as strands; the mesh that stands in for them should look like braids.
      if (wanted.texture) s += ([4.5, 1.5, -.5, -2][steps(TEXTURES, texture, wanted.texture)] ?? 0) * (wanted.strands && finds(e, wanted.find) ? .3 : 1);
      // A fringe hides the eyes, so it waits to be asked for.
      if (bangs) s += wanted.bangs ? 5 : facts.some(f => f.k === 'eyes') ? -5 : -1.5;
      else if (wanted.bangs) s -= 1;
      if (tied && !wanted.find.length) s -= wanted.length || wanted.texture ? 4 : 1;
      for (const n of wanted.notLike) if (n.length === length || n.texture === texture && texture || finds(e, n.find) > 0) s -= 7;
      return s;
    });
    mesh = top?.entry;
    add(mesh);
    if (top && wanted.find.length && !finds(top.entry, wanted.find) && !wanted.strands) {
      const word = facts.findLast(f => f.k === 'hair' && f.find.length).text;
      notes.push({level: 'info', text: `There is no “${word}” hairstyle yet, so this is the nearest: ${top.entry.item.name}.`});
    }
  }

  const brows = facts.findLast(f => f.k === 'brows');
  const browColor = brows?.color?.hair ?? brows?.color?.cloth ?? color;
  const ugly = facts.some(f => f.k === 'look' && f.by > .5);
  add(best(of('brows'), e => fit(e) + jitter(e, 3) + finds(e, brows?.find ?? (ugly ? ['bushy', 'thick'] : [])))?.entry, browColor);
  const lashes = facts.findLast(f => f.k === 'lashes')?.find ?? (facts.some(f => f.k === 'makeup' && f.shadow) ? ['full', 'long'] : gender > .5 ? ['short', 'natural'] : ['natural', 'full']);
  add(best(of('lashes'), e => fit(e) + jitter(e, 3) + finds(e, lashes))?.entry, '#17110f');

  const none = beard.filter(f => f.none).map(f => f.none), asked = beard.filter(f => !f.none && !none.includes('all') && !none.includes(f.kind));
  let stubble = null;
  if (asked.some(f => f.find.includes('stubble'))) {
    const drawn = of('beard').find(e => e.keys.has('stubble'));
    add(drawn);
    stubble = drawn ? .3 : .5;
  } else if (!beard.length && gender > .65 && draw.unit('stubble') < .3) stubble = draw.between('stubble 2', .1, .35);
  for (const kind of ['beard', 'moustache']) {
    const last = asked.findLast(f => f.kind === kind);
    if (!last || last.find.includes('stubble')) continue;
    const top = best(of(kind).length ? of(kind) : of(kind === 'beard' ? 'moustache' : 'beard'), e => jitter(e, 1) + finds(e, last.find));
    if (top) add(top.entry, last.color?.hair ?? last.color?.cloth ?? color);
    else notes.push({level: 'info', text: `There is no ${kind} to wear yet.`});
  }
  // Strand hair (src/engine/strand-styles.js) for what no mesh shows well.
  const style = wanted.strands ?? (TEXTURES.indexOf(wanted.texture) > TEXTURES.indexOf(mesh?.item.texture ?? 'coily') ? {curly: 'curls', coily: 'coily'}[wanted.texture] : undefined);
  const length = wanted.length === 'buzz' ? 'short' : wanted.length ?? (wanted.big ? 'long' : 'medium');
  return {hair, strands: style && !bald ? {style, length, color} : null, stubble: stubble && {amount: Math.round(stubble * 100) / 100, color: mix(color, '#241a15', .35)}};
}

// ---------- movement ----------

const CLOSE = new Set(['dance', 'sit', 'walk', 'talk']);

function move(shelf, facts, who, draw, notes) {
  const actions = facts.filter(f => f.k === 'action'), mood = facts.findLast(f => f.k === 'mood' && !f.not && f.act);
  const jitter = e => draw.unit(`anim ${e.item.id}`);
  const fit = e => misfit(e, who.gender) * -3 + (e.item.loop ? .8 : 0);
  const search = (want, category = [], ground) => best(shelf.anim, e => {
    const i = want.findIndex(x => has(e, norm(x)) === 2), j = i < 0 ? want.findIndex(x => has(e, norm(x))) : -1;
    const word = i >= 0 ? 10 - i * .5 : j >= 0 ? 6 - j * .5 : 0, home = category.indexOf(e.item.category);
    const place = !ground || !e.item.ground ? 0 : e.item.ground === ground ? 2 : -4;
    return word + (home === 0 ? 2 : home > 0 ? 1 : 0) + place + fit(e) + jitter(e);
  });
  const idle = () => best(shelf.anim, e => (e.keys.has('idle') ? 9 : 0) + (e.item.category === 'idle' ? 4 : 0)
    + (e.item.ground && e.item.ground !== 'stand' ? -5 : 0) + fit(e) + jitter(e))?.entry.item.id ?? 'idle';

  const act = actions[0];
  if (actions.length > 1 && new Set(actions.map(a => a.action)).size > 1) notes.push({level: 'info', text: `One movement at a time: this is “${act.text}”.`});
  if (act?.action === 'idle') return idle();
  if (act) {
    const want = [act.word, ...act.want], found = search(want, act.category, act.ground), entry = found?.entry;
    if (entry && want.some(x => has(entry, norm(x)))) return entry.item.id;
    if (entry && CLOSE.has(act.category[0]) && entry.item.category === act.category[0]) return entry.item.id;
    if (shelf.anim.length) notes.push({level: 'info', text: `There is no “${act.text}” movement yet, so the person stands.`});
  } else if (mood) {
    const found = search([mood.act], ['emotion', 'idle'], 'stand');
    if (found && found.entry.item.loop && has(found.entry, norm(mood.act)) === 2) return found.entry.item.id;
  }
  return idle();
}

/** {hair, strands, stubble, wear, animation} for the person `who` (from compose.js). */
export function cast(shelf, facts, who, draw, notes) {
  return {
    ...groom(shelf, facts, who, draw, notes), wear: dress(shelf, facts, who, draw, notes), animation: move(shelf, facts, who, draw, notes)
  };
}

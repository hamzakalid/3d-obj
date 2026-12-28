// Chooses what the person wears: everything that was asked for, then the rest so that it all
// goes together. Whole outfits are compared, not single garments: trainers are right with
// shorts and wrong with a suit.
import {GARMENT_STYLE, LIKE, PARTS} from './clothes.js';
import {COLORS} from './colors.js';
import {ROLE} from './roles.js';
import {best, has, misfit, norm} from './shelf.js';
import {answers, BODY_SLOTS, isFrom, judge, makeshift, prepared, roleAnswers, sayings, WHOLE, wish} from './wishes.js';

/** How dressed up each style is: 0 sport, 1 everyday, 2 smart, 3 formal. */
const LEVEL = {sport: 0, swim: 0, sleep: 0, casual: 1, traditional: 1, work: 1, winter: 1, summer: 1, smart: 2, formal: 3};
const LEVELS = [0, 1, 2, 3], USUALLY = [[0, 9], [1, 69], [2, 18], [3, 4]];
const SPORTS = new Set(['run', 'exercise', 'yoga', 'lift', 'soccer', 'basket', 'tennis', 'flip', 'fight', 'kick', 'climb', 'swim']);
/** Styles whose clothes nobody wears who did not ask for them. */
const MODEST = /\b(modest dress|islamic|muslim|arab|hijab|headscarf|abaya)\b/;
const NOT_ARAB = /iran|kurd|turk|israel|armenian|berber/;
const OWN_WORLD = ['work', 'sleep', 'swim', 'fantasy', 'traditional', 'sport'];
/** Done without shoes, unless some were asked for. */
const BARE_FEET = new Set(['yoga', 'swim', 'lie']);
const PLANS = [['full'], ['suit', 'shoes'], ['dress', 'shoes'], ['top', 'bottom', 'shoes']];
const TRIED = 7;

// How badly shoes go with what is worn on the legs.
const FEET = ['tall', 'boots', 'leather', 'trainers', 'flats', 'sandals'];
const ON_FEET = {
  shorts: [7, 4, 5, 0, 1.5, .5], skirt: [.8, 2, 2.5, 1, 0, 1], dress: [1, 2.5, 3, 1.5, 0, 1], leggings: [2, 1.5, 4, 0, 1, 2], track: [7, 5, 6, 0, 4, 2],
  jeans: [5, .3, 1, 0, 1.5, 2], trousers: [6, .8, 0, .8, 1, 2], suit: [8, 4, 0, 4, 1, 7], gown: [5, 6, 4, 6, 0, 1.5], robe: [7, 6.5, .8, 7.5, 0, 0]
};
const clash = (feet, legs) => ON_FEET[legs]?.[FEET.indexOf(feet)] ?? 0;
const gap = ([least, most], level) => level < least ? least - level : level > most ? level - most : 0;

/** How badly the parts of an outfit go together. */
function discord(parts) {
  const legs = parts.find(p => p.legs), shoes = parts.find(p => p.feet), top = parts.find(p => p.slot === 'top');
  let sum = legs && shoes ? clash(shoes.feet, legs.legs === 'gown' && /\bthobe\b/.test(legs.text) ? 'robe' : legs.special && legs.slot === 'dress' ? 'robe' : legs.legs) : 0;
  if (shoes?.feet === 'sandals' && parts.some(p => p.warm > 0)) sum += 3;
  if (top?.covers && parts.length > 3) sum += 3;
  if (['hoodie', 'sweatshirt'].includes(top?.kind) && ['leather', 'tall', 'flats'].includes(shoes?.feet)) sum += 2.5;
  if (!top || !legs) return sum;
  if (legs.legs === 'shorts') sum += (top.warm > 0 ? 3 : 0) + (top.collar && legs.level[0] === 0 ? 3 : 0) + (top.kind === 'vest' || top.pieces.has('tie') ? 4 : 0);
  if (['track', 'leggings'].includes(legs.legs)) sum += (top.collar ? 4 : 0) + (top.level[0] > 0 ? .8 : 0);
  if (legs.warm > 0 && top.bare) sum += 1;
  if (legs.denim && top.denim) sum += 1.5;
  return sum;
}

/** Long lists of clothes are cut to what one person could wear. */
const distinct = wears => [...new Map(wears.map(f => [f.raw, f])).values()].slice(0, 12);
/** How many of the wishes in `list` a garment meets; each is a list of words for one thing. */
const meets = (e, list) => list.filter(words => words.some(x => has(e, x))).length;

/** Everything said about clothes, sorted out. */
function requests(shelf, facts, who, draw, notes) {
  const entries = shelf.wear, {gender} = who, fits = e => misfit(e, gender) < 1;
  const general = facts.filter(f => f.k === 'clothes'), roles = facts.filter(f => f.k === 'role').map(prepared), role = roles[0];
  const act = facts.find(f => f.k === 'action')?.action;
  const without = facts.filter(f => f.k === 'without').map(wish);
  const extras = general.flatMap(f => f.not ? [] : f.extra).map(sayings);
  const hard = distinct(facts.filter(f => f.k === 'wear')).map(wish).flatMap(w => {
    const whole = !PARTS[w.garment] || entries.some(e => answers(e, w) >= 7 && fits(e));
    return whole ? [w] : PARTS[w.garment].map(word => ({...wish({...w, scores: undefined, word, garment: shelf.garment(word) ?? 'trousers'}), soft: true}));
  });
  const wishes = [...hard];
  if (role) for (const w of hard) {
    w.names.set(norm(`${role.word} ${w.typed}`), 12);
    // The helmet of a viking has horns.
    const own = LIKE[`${role.id} ${w.garment}`];
    if (own) w.names.set(norm(own), 12);
    if (['hat', 'helmet'].includes(w.garment) && !w.special) w.names.set(`${role.id} hood`, 11);
  }
  // Jeans and boots go with a cowboy hat.
  if (!role && hard.some(w => /\bcowboy\b/.test(w.typed))) wishes.push(...makeshift(shelf, ROLE.cowboy, gender).filter(w => !w.slots.includes('head')));
  // A hood would hide the hair or beard that was described.
  const noHood = facts.some(f => f.k === 'hair' || f.k === 'beard' && !f.none) && !extras.flat().some(x => x.includes('hood'));
  if (role) {
    wishes.push(...makeshift(shelf, role, gender).filter(w => !(noHood && w.typed.includes('hood'))));
    if (role.color && !general.some(f => f.colors.length)) general.push({colors: [COLORS[role.color]], extra: [], styles: [], all: true});
  }

  const said = facts.filter(f => f.k === 'style'), styles = new Set([...said.filter(f => !f.not).map(f => f.style), ...general.flatMap(f => f.styles), ...hard.flatMap(w => [...w.styles ?? [], ...GARMENT_STYLE[w.garment] ? [GARMENT_STYLE[w.garment]] : []])]);
  if (act === 'swim' && !role) styles.add('swim');
  // "traditional" asks for clothes from somewhere, so here the place that was named matters.
  const named = [...general, ...hard].flatMap(f => f.from), home = facts.filter(f => f.k === 'ancestry' && f.name).map(f => f.name);
  const places = styles.has('traditional') ? (named.length ? named : home).map(norm) : [];
  if (places.length && (places.includes('arab') || !named.length && who.ancestry.middle_eastern > .8 && !places.some(p => NOT_ARAB.test(p)))) places.push('arab', 'islamic dress');
  const local = places.length ? entries.filter(e => meets(e, [places])) : [];
  if (places.length && !local.length) {
    styles.delete('traditional');
    places.length = 0;
    if (!hard.some(w => w.from.length)) notes.push({level: 'info', text: `There are no traditional ${named[0] ?? home[0]} clothes in the wardrobe yet.`});
  }
  // How dressed up to be: what was said, else what fits the movement, else as the seed has it.
  const levels = [...styles].map(s => LEVEL[s]).filter(n => n !== undefined);
  if (!levels.length && role) levels.push(LEVEL[role.style] ?? 1);
  if (!levels.length && !role && SPORTS.has(act)) levels.push(0);
  const firm = levels.length > 0;
  if (!firm) levels.push(draw.pick('style', USUALLY));
  return {
    entries, gender, draw, notes, hard, wishes, general, role, roles, without, extras, noHood, styles, places, local, levels, firm,
    unwanted: new Set(said.filter(f => f.not).map(f => f.style)),
    // A covered head goes with covered arms and legs.
    covered: hard.some(w => ['hijab', 'abaya'].includes(w.garment)) || styles.has('modest'),
    noShoes: without.some(w => w.garment === 'shoes' && !w.special) || !hard.some(w => w.slots.includes('shoes')) && (role?.barefoot || BARE_FEET.has(act) || styles.has('sleep'))
  };
}

/** How good each garment is for this person before anything else is chosen. */
function appraiser(ask) {
  const {entries, gender, draw, hard, role, styles, places, local, unwanted, without, extras, levels} = ask;
  const jitters = entries.map(e => draw.unit(`wear ${e.item.id}`) * 1.6), jitter = e => jitters[e.at];
  const refused = e => without.some(w => answers(e, w) >= 7 && (w.slots.includes(e.slot) || !BODY_SLOTS.has(e.slot)));
  const named = e => hard.some(w => answers(e, w) >= 10), chosen = e => hard.some(w => answers(e, w) >= (w.special ? 10 : 11.4) || w.like && e.keys.has(w.like)), meant = e => ask.wishes.some(w => answers(e, w) >= 10);
  // A hijab that was asked for is worn by a man too, but trousers are those made for him.
  const only = hard.filter(w => {
    const most = test => Math.max(0, ...entries.filter(test).map(e => answers(e, w)));
    return most(e => misfit(e, gender) >= 1) > most(e => misfit(e, gender) < 1) + 1.9;
  });
  const borrowed = !local.some(e => misfit(e, gender) < 1);
  const misfits = e => misfit(e, gender) * (only.some(w => answers(e, w) >= 7) || borrowed && local.includes(e) ? 1 : 8);
  /** How well everyday clothes would do for a wish. */
  const plainly = w => w.plainly ??= Math.max(0, ...entries.filter(o => !o.special).map(o => answers(o, w)));
  // Of the traditional clothes, those of the place that was named.
  const inStyle = (e, s) => styles.has(s) && e.styles.includes(s) && (s !== 'traditional' || !places.length || local.includes(e)) && (s !== 'modest' || !e.special || MODEST.test(e.text));
  const invited = e => hard.some(w => answers(e, w) >= 10 && answers(e, w) > plainly(w) + .5) || ['modest', ...OWN_WORLD].some(s => inStyle(e, s)) && !(role && !roleAnswers(e, role) && styles.size === 0)
    || Boolean(role && roleAnswers(e, role) >= 5) || ask.wishes.some(w => w.soft && answers(e, w) >= 7 && answers(e, w) > plainly(w) + .5);

  /** What speaks for it. */
  const charm = e => {
    let sum = jitter(e) + meets(e, extras) * 3 + (places.length ? meets(e, [places]) * 6 + (local.includes(e) && e.item.gender !== 'any' ? 2 : 0) : 0);
    if (styles.has('winter')) sum += e.warm * 3;
    if (styles.has('summer') || styles.has('swim')) sum -= e.warm * 3;
    for (const s of ['modest', ...OWN_WORLD]) if (styles.has(s)) sum += inStyle(e, s) ? 3 : -2;
    return sum + (levels.some(l => gap(e.level, l) === 0) ? .5 : 0);
  };
  /** What speaks against it, at one level of dress. */
  const faults = e => {
    const own = named(e);
    return misfits(e) + (refused(e) ? 20 : 0) + (e.special && !invited(e) ? 14 : 0) + (e.styles.some(s => unwanted.has(s)) ? 8 : 0) + (chosen(e) ? 0 : e.odd)
      + (e.item.slot !== 'under' || chosen(e) ? 0 : meant(e) ? 2 : 6) + (role && e.special && e.styles.includes('fantasy') && !own && !e.styles.includes(role.style) ? 8 : 0) + (ask.covered && !own ? (e.bare ? 6 : 0) + (e.legs === 'shorts' ? 6 : 0) : 0) + (without.some(w => e.pieces.has(w.garment)) ? 5 : 0);
  };
  const cache = fn => { const kept = []; return e => kept[e.at] ??= fn(e); };
  return {jitter, refused, misfits, inStyle, charm: cache(charm), faults: cache(faults)};
}

/** Splits the wishes into those for the main outfit and those for something worn with it. */
function sort(ask, is) {
  const {entries, role} = ask, main = [], extra = [];
  for (const w of ask.wishes) {
    const of = test => best(entries.filter(e => test(e) && answers(e, w) > 0 && !is.refused(e)), e => answers(e, w) + (role ? roleAnswers(e, role) * (w.soft ? 1 : answers(e, w) < 7 ? 0 : .4) : 0) - is.faults(e) * .3 + is.jitter(e) * .4)?.entry;
    const outer = of(e => !BODY_SLOTS.has(e.slot)), body = of(e => BODY_SLOTS.has(e.slot));
    if (outer && answers(outer, w) >= (!w.soft ? 3 : w.exact ? 7 : 6) && !(body && answers(outer, w) < answers(body, w))) extra.push({w, entry: outer});
    else if (!w.soft || w.slots.some(slot => BODY_SLOTS.has(slot))) main.push(w);
  }
  return {main, extra};
}

const ALL_IN_ONE = new Set(['full', 'suit', 'dress']);
const made = (entry, role) => ALL_IN_ONE.has(entry.slot) && roleAnswers(entry, role) >= 5;

/** The main outfit: the best of many whole ones, at the level of dress that suits it. */
function assemble(ask, is, {main, extra}) {
  const {entries, gender, draw, role, styles, noShoes, levels, firm} = ask;
  const over = extra.filter(x => !x.w.soft), coversHead = over.some(x => x.entry.covers), jacket = over.find(x => x.entry.slot === 'outer')?.entry;
  const priors = [-1, -1, gender < .5 ? .5 : -3, .8].map((p, i) => p + draw.unit(`plan ${i}`) * 2.2);
  const fault = (e, level) => is.faults(e) + (role && roleAnswers(e, role) >= 5 ? 0 : 3 * gap(e.level, level)) + (coversHead && e.covers && e.slot !== 'head' ? 9 : 0);
  const least = role ? Math.max(0, ...entries.filter(e => e.slot === 'outer' && e.kind && is.faults(e) < 7).map(e => roleAnswers(e, role))) : 0;
  const worth = w => w.soft ? .55 : 1.6;

  let top = null;
  for (const level of LEVELS) {
    const far = Math.min(...levels.map(l => Math.abs(l - level)));
    if (firm && far > 1) continue;
    const start = -far * (firm ? 3 : 1.1) - over.reduce((sum, x) => sum + gap(x.entry.level, level) * 1.6, 0);
    const shortlist = Object.fromEntries([...BODY_SLOTS].map(slot => {
      const scored = entries.filter(e => e.slot === slot).map(e => {
        const flaw = fault(e, level), charm = is.charm(e);
        return {e, flaw, charm, sum: charm - flaw + main.reduce((sum, w) => sum + answers(e, w) * worth(w), 0) + (role ? roleAnswers(e, role) : 0)};
      });
      return [slot, scored.sort((a, b) => b.sum - a.sum).slice(0, TRIED)];
    }));
    PLANS.forEach((slots, plan) => {
      const wanted = noShoes ? slots.filter(s => s !== 'shoes') : slots, lists = wanted.map(s => shortlist[s]);
      const missing = lists.filter(l => !l.length).length;
      let base = start + priors[plan] - missing * 30 - (noShoes && !plan && !role?.barefoot ? 12 : 0);
      // A suit already has its jacket, so another one goes over it only if both were asked for.
      if (plan === 1 && jacket && !main.some(w => w.garment === 'suit')) base -= 8;
      for (const parts of combine(lists.filter(l => l.length))) {
        const got = parts.map(p => p.e);
        let score = base - discord(got) - (jacket?.warm > 0 && got.some(p => p.legs === 'shorts') ? 2 : 0);
        score += parts.reduce((sum, p) => sum + p.charm / parts.length - p.flaw, 0);
        for (const s of OWN_WORLD) if (styles.has(s)) score += got.some(e => is.inStyle(e, s)) ? 3 : -3;
        const uniform = role && got.find(e => made(e, role));
        for (const w of main) {
          // A whole outfit made for the role is as good as all its parts.
          if (w.soft && uniform && (uniform.slot === 'full' || !w.slots.includes('shoes'))) { score += 8 * worth(w); continue; }
          const most = Math.max(0, ...got.map(e => answers(e, w)));
          score += (most >= 2 ? most : -10) * worth(w);
        }
        if (role) score += Math.max(plan ? least : 0, ...got.map(e => roleAnswers(e, role))) || -4;
        if (!top || score > top.score) top = {got, score};
      }
    });
  }
  return top?.got ?? [];
}

function* combine([list, ...rest]) {
  if (!list) { yield []; return; }
  for (const x of list) for (const others of combine(rest)) yield [x, ...others];
}

/** Says what could not be done. */
function explain(ask, chosen, covered) {
  const {entries, notes, role, roles, hard} = ask, say = (level, text) => notes.push({level, text});
  const heads = chosen.filter(c => c.entry.covers).map(c => c.entry);
  for (const w of hard) {
    const entry = covered.get(w), name = [...w.patterns ?? [], ...w.from, w.word ?? w.garment].join(' ');
    if (!entry) {
      const known = entries.some(e => answers(e, w) >= 3), head = heads.length > 0 && w.slots.some(s => s === 'head' || s === 'scarf');
      say('warn', !known ? `“${name}” is not in the wardrobe yet.` : head ? `Only one thing fits on the head, so “${w.text}” was left out.` : `“${w.text}” was left out: it cannot be worn with the rest.`);
    } else if (!isFrom(entry, w) && (w.from.length || judge(entry, {...w, extras: [], colors: []}) < 6.5 || !w.made.every(p => meets(entry, [sayings(p)])))) {
      say('info', `“${name}” is not in the wardrobe yet, so this is the nearest: ${entry.item.name}.`);
    }
  }
  const real = role && chosen.some(({entry: e}) => roleAnswers(e, role) >= 5 && (BODY_SLOTS.has(e.slot) && e.slot !== 'shoes' || e.slot === 'outer'));
  if (role && (role.skin || !['casual', 'smart', 'formal', 'sport', 'swim'].includes(role.style)) && !real) say('info', `There is no ${role.word} outfit in the wardrobe yet, so this one is put together from other clothes.`);
  if (new Set(roles.map(r => r.id)).size > 1) say('info', `One outfit at a time: this is the one for “${role.word}”.`);
}

/** [{entry, wishes, asMade}]: the garments, what each was asked for as, and whether it is a uniform of the role. */
export function dress(shelf, facts, who, draw, notes) {
  if (!shelf.wear.length) return {chosen: [], ask: null};
  const ask = requests(shelf, facts, who, draw, notes), is = appraiser(ask), sorted = sort(ask, is);
  const {entries, gender, role, extras, noHood} = ask;
  const chosen = [], covered = new Map(), slots = new Set();
  const wear = (entry, w) => { chosen.push({entry, wishes: w ? [w] : []}); slots.add(entry.slot).add(entry.item.slot); };
  // Hats, hoods and scarves are never worn together.
  const free = entry => !slots.has(entry.slot) && !(entry.covers && chosen.some(c => c.entry.covers));

  for (const entry of assemble(ask, is, sorted)) wear(entry);
  for (const w of sorted.main) {
    const by = best(chosen, c => answers(c.entry, w));
    if (by?.score >= (w.soft ? 4 : 2)) { by.entry.wishes.push(w); covered.set(w, by.entry.entry); }
  }
  const uniform = role && chosen.some(c => made(c.entry, role));
  for (const {w, entry} of [...sorted.extra.filter(x => !x.w.soft), ...sorted.extra.filter(x => x.w.soft && !(uniform && x.entry.slot === 'outer'))]) {
    if (!free(entry)) {
      const same = chosen.find(c => c.entry === entry);
      if (same) { same.wishes.push(w); covered.set(w, entry); }
      continue;
    }
    wear(entry, w);
    covered.set(w, entry);
  }
  const add = (slot, score, least) => {
    const top = best(entries.filter(e => e.slot === slot && misfit(e, gender) < 1 && !is.refused(e) && free(e)), e => score(e) + is.jitter(e) * .2);
    if (top?.score >= least) wear(top.entry);
  };
  if (role) {
    const belongs = e => has(e, role.want[0]) > 0 || has(e, norm(role.id)) > 0;
    for (const slot of WHOLE.has(chosen[0]?.entry.slot) && chosen[0].entry.slot === 'full' ? ['head', 'scarf', 'neck'] : ['outer', 'head', 'scarf', 'neck']) {
      add(slot, e => belongs(e) && !(noHood && has(e, 'hood')) && !e.masks ? roleAnswers(e, role) : 0, 5);
    }
  }
  for (const words of extras) {
    const met = words.includes('hooded') ? [...words, 'hood'] : words;
    if (!chosen.some(c => meets(c.entry, [met]))) for (const slot of ['outer', 'head', 'face', 'neck', 'scarf']) add(slot, e => meets(e, [words]) * 9 - (e.special ? 5 : 0), 7);
  }
  explain(ask, chosen, covered);
  for (const c of chosen) c.asMade = Boolean(role && roleAnswers(c.entry, role) >= 5);
  return {chosen, ask};
}

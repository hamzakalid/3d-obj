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
const SPORTS = new Set(['run', 'exercise', 'yoga', 'lift', 'stretch', 'warmup', 'squat', 'throw', 'soccer', 'basket', 'tennis', 'flip', 'fight', 'kick', 'climb', 'swim']);
/** Styles whose clothes nobody wears who did not ask for them. */
const MODEST = /\b(modest dress|islamic|muslim|arab|hijab|headscarf|abaya)\b/;
const NOT_ARAB = /iran|kurd|turk|israel|armenian|berber/;
const OWN_WORLD = ['work', 'sleep', 'swim', 'fantasy', 'traditional', 'sport'];
/** Done without shoes, unless some were asked for. */
const BARE_FEET = new Set(['yoga', 'swim', 'lie']);
/** On the ground with the knees up, where a skirt is in the way. */
const KNEES_UP = new Set(['floor', 'crawl', 'repair', 'climb', 'crouch']);
/** Loose or thick clothes, under which nobody can tell a body builder from a beanpole, and those that show it. */
const VEILS = /\b(hood|hoodie|sweatshirt|sweater|jumper|cardigan|fleece|knit|baggy|harem|maxi|robe|gown)\b/;
const SHOWS = /\b(t shirt|tee|polo shirt|fitted|slim|skinny|shift dress|pencil skirt)\b/, ARMS = /\b(tank top|singlet|short sleeve|t shirt|tee|polo shirt)\b/;
/** Roles that a second one tells better. */
const VAGUE = new Set(['partygoer', 'athlete']);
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
  if (shoes && legs && /\btuxedo\b/.test(legs.text) && !/\bblack\b/.test(shoes.text)) sum += 3;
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
  const general = facts.filter(f => f.k === 'clothes'), roles = facts.filter(f => f.k === 'role').map(prepared);
  // "A student in a school uniform" says what to wear with the second word, "a heavy metal drummer" what to do.
  // "A clown at a party" is a clown, "a karate player" does karate.
  const role = roles.find(r => /uniform|outfit/.test(r.word)) ?? roles.find(r => !r.does && !VAGUE.has(r.id)) ?? roles[0];
  const act = facts.find(f => f.k === 'action')?.action;
  const without = facts.filter(f => f.k === 'without').map(wish);
  const extras = general.flatMap(f => f.not ? [] : f.extra).map(sayings);
  const hard = distinct(facts.filter(f => f.k === 'wear')).map(wish).flatMap(w => {
    const whole = !PARTS[w.garment] || entries.some(e => answers(e, w) >= 7 && fits(e));
    const kind = word => [shelf.garment(word)].find(g => g !== w.garment) ?? 'trousers';
    return whole ? [w] : PARTS[w.garment].map(word => ({...wish({...w, scores: undefined, word, garment: kind(word), styles: [...w.styles ?? [], GARMENT_STYLE[w.garment]].filter(Boolean)}), soft: true}));
  });
  // The navy uniform of somebody whose uniform the wardrobe lacks is not that of a nurse.
  const uniform = role && !entries.some(e => fits(e) && made(e, role)) ? hard.findIndex(w => w.typed === 'uniform') : -1;
  if (uniform >= 0) general.push({colors: hard.splice(uniform, 1)[0].colors, extra: [], styles: []});
  // Muscles, a heavy or a thin body that were asked for are to be seen. On somebody strong a vest is the one without sleeves.
  const builds = facts.filter(f => f.k === 'build' && !f.not), strong = builds.some(f => f.muscle >= .7), shape = strong || builds.some(f => Math.abs(f.weight ?? 0) >= .7);
  if (strong && !role && !hard.some(w => w.slots.includes('top') && w.typed !== 'vest')) {
    hard.forEach((w, i) => { if (w.typed === 'vest' && !w.special) hard[i] = wish({...w, scores: undefined, word: 'tank top', garment: 'tank top'}); });
  }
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
  // A niqab goes with a long cloak that hides the arms as well.
  if (hard.some(w => w.typed === 'niqab') && !hard.some(w => BODY_SLOTS.has(w.slots[0]))) wishes.push(wish({garment: 'abaya', word: 'abaya', colors: [COLORS.black], soft: true}));
  // A hood would hide the hair or beard that was described.
  const noHood = facts.some(f => f.k === 'hair' || f.k === 'beard' && !f.none) && !extras.flat().some(x => x.includes('hood'));
  if (role) {
    // A bouncer in a suit needs no shirt of a guard as well, nor a musician in one the usual trainers.
    const taken = new Set(hard.flatMap(w => ['suit', 'dress', 'full'].includes(w.slots[0]) ? ['suit', 'dress', 'full', 'top', 'bottom'] : w.slots.slice(0, 1)));
    if (['casual', 'sport'].includes(role.style) && hard.some(w => w.garment === 'suit' && !w.special)) taken.add('shoes');
    wishes.push(...makeshift(shelf, role, gender).filter(w => !(noHood && w.typed.includes('hood')) && (!taken.has(w.slots[0]) || hard.some(h => h.garment === w.garment))));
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
    entries, gender, draw, notes, hard, wishes, general, role, roles, without, extras, noHood, styles, places, local, levels, firm, strong, shape,
    unwanted: new Set(said.filter(f => f.not).map(f => f.style)),
    // A covered head goes with covered arms and legs.
    covered: hard.some(w => ['hijab', 'abaya'].includes(w.garment)) || styles.has('modest'),
    // Nobody goes jogging in leather shoes, except in a suit or the clothes of a job.
    inTrainers: SPORTS.has(act) && !role && !hard.some(w => ['suit', 'tuxedo'].includes(w.garment) || /gown/.test(w.typed)),
    kneesUp: facts.some(f => f.k === 'action' && KNEES_UP.has(f.action) || f.k === 'mood' && !f.not && f.act === 'cry'),
    noShoes: without.some(w => w.garment === 'shoes' && !w.special) || !hard.some(w => w.slots.includes('shoes')) && (role?.barefoot || BARE_FEET.has(act) || styles.has('sleep') || hard.some(w => w.typed.startsWith('night')))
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
  const misfits = e => misfit(e, gender) * (only.some(w => answers(e, w) >= 7 || w.like && e.keys.has(w.like)) || borrowed && local.includes(e) ? 1 : 8);
  const veiled = e => e.pieces.has('hijab'), ofRole = e => ask.wishes.some(w => w.soft && answers(e, w) >= 7);
  /** How well everyday clothes for this person would do for a wish. Of two of a kind, the one that brings a headscarf along is not the plain one. */
  const plainly = (w, {slot}) => (w.plainly ??= {})[slot] ??= Math.max(0, ...entries.filter(o => !o.special && !(veiled(o) && o.slot === slot) && misfit(o, gender) < 1).map(o => answers(o, w)));
  // Of the traditional clothes, those of the place that was named.
  const inStyle = (e, s) => styles.has(s) && e.styles.includes(s) && (s !== 'traditional' || !places.length || local.includes(e)) && (s !== 'modest' || !e.special || MODEST.test(e.text));
  const invited = e => hard.some(w => answers(e, w) >= 10 && answers(e, w) > plainly(w, e) + .5 || w.like && e.keys.has(w.like)) || ['modest', ...OWN_WORLD].some(s => inStyle(e, s)) && !(role && !roleAnswers(e, role) && styles.size === 0)
    || Boolean(role && roleAnswers(e, role) >= 5) || ask.wishes.some(w => w.soft && answers(e, w) >= 7 && answers(e, w) > plainly(w, e) + .5);

  /** What speaks for it. */
  const charm = e => {
    let sum = jitter(e) + meets(e, extras) * 3 + (places.length ? meets(e, [places]) * 6 + (local.includes(e) && e.item.gender !== 'any' ? 2 : 0) : 0);
    if (styles.has('winter')) sum += e.warm * 3;
    if (styles.has('summer') || styles.has('swim')) sum -= e.warm * 3;
    for (const s of ['modest', ...OWN_WORLD]) if (styles.has(s)) sum += inStyle(e, s) ? 3 : -2;
    if (ask.shape && !styles.has('winter') && (ask.strong ? ARMS : SHOWS).test(e.text)) sum += 2.5;
    return sum + (levels.some(l => gap(e.level, l) === 0) ? .5 : 0);
  };
  /** What speaks against it, at one level of dress. */
  const faults = e => {
    const own = named(e);
    return misfits(e) + (refused(e) ? 20 : 0) + (e.special && !invited(e) ? 14 : 0) + (e.styles.some(s => unwanted.has(s)) ? 8 : 0) + (chosen(e) ? 0 : e.odd)
      + (ask.shape && !styles.has('winter') && !styles.has('modest') && !(role && roleAnswers(e, role) >= 5) && !ofRole(e) && VEILS.test(e.text) ? 5 : 0)
      + (styles.has('smart') && !own && /\b(party|cocktail|evening)\b/.test(e.text) ? 4 : 0) + (veiled(e) && !ask.covered ? 3 : 0)
      + (e.item.slot !== 'under' || chosen(e) ? 0 : meant(e) ? 2 : 6) + (role && e.special && e.styles.includes('fantasy') && !own && !e.styles.includes(role.style) ? 8 : 0) + (ask.covered && !own ? (e.arms ? 6 : 0) + (e.legs === 'shorts' ? 6 : 0) : 0) + (ask.covered && e.calves && !hard.some(w => w.special && answers(e, w) >= 10) ? 6 : 0) + (ask.inTrainers && !own && e.slot === 'shoes' && e.feet !== 'trainers' ? 3 : 0) + (ask.kneesUp && !own && !ofRole(e) && ['skirt', 'dress', 'gown'].includes(e.legs) ? 5 : 0) + (without.some(w => e.pieces.has(w.garment)) ? 5 : 0);
  };
  const plain = w => Math.max(...[...BODY_SLOTS].map(slot => plainly(w, {slot})));
  const cache = fn => { const kept = []; return e => kept[e.at] ??= fn(e); };
  /** How well the wardrobe can answer a wish, for this person. */
  const reach = w => w.reach ??= Math.max(0, ...entries.filter(e => BODY_SLOTS.has(e.slot) && misfits(e) < 1 && !refused(e)).map(e => answers(e, w)));
  return {jitter, refused, misfits, inStyle, reach, plain, charm: cache(charm), faults: cache(faults)};
}

/** Splits the wishes into those for the main outfit and those for something worn with it. */
function sort(ask, is) {
  const {entries, role} = ask, main = [], extra = [];
  // "A tunic and a hijab" is one outfit, if there is one that has both, and is what was asked for as much as any other.
  const both = w => w.garment === 'hijab' && !w.special && ask.hard.some(o => o !== w && entries.some(e => e.pieces.has('hijab') && misfit(e, ask.gender) < 1 && !is.refused(e) && answers(e, o) >= Math.max(7, is.plain(o) - 1)));
  for (const w of ask.wishes) {
    if (both(w)) { main.push(w); continue; }
    const of = test => best(entries.filter(e => test(e) && answers(e, w) > 0 && !is.refused(e)), e => answers(e, w) + (role ? roleAnswers(e, role) * (w.soft ? 1 : answers(e, w) < 7 ? 0 : .4) : 0) - is.faults(e) * .3 - (w.special ? 0 : is.misfits(e) * .4) + is.jitter(e) * .4)?.entry;
    const outer = of(e => !BODY_SLOTS.has(e.slot)), body = of(e => BODY_SLOTS.has(e.slot));
    if (outer && answers(outer, w) >= (!w.soft ? 3 : w.exact ? 7 : 6 + (w.colors.length && .9)) && !(body && answers(outer, w) < answers(body, w))) extra.push({w, entry: outer});
    else if (!w.soft || w.slots.some(slot => BODY_SLOTS.has(slot))) main.push(w);
  }
  return {main, extra};
}

/** Whether a dress comes with a headscarf that lies over the shoulders and arms: no jacket goes over that. */
const wideTop = e => e.covers && e.slot === 'dress';
const isJacket = e => ['blazer', 'jacket'].includes(e.kind);
const ALL_IN_ONE = new Set(['full', 'suit', 'dress']);
const UNIFORM = new Set(['shirt', 'top', 'trousers', 'shoes', 'boots']), inUniform = w => UNIFORM.has(w.garment) && !w.special && !w.made.length;
const made = (entry, role) => ALL_IN_ONE.has(entry.slot) && roleAnswers(entry, role) >= 5;

/** The main outfit: the best of many whole ones, at the level of dress that suits it. */
function assemble(ask, is, {main, extra}) {
  const {entries, gender, draw, role, styles, noShoes, levels, firm} = ask;
  const over = extra.filter(x => !x.w.soft), coversHead = over.some(x => x.entry.covers), jacket = over.find(x => x.entry.slot === 'outer')?.entry;
  const priors = [-1, -1, gender < .5 ? .5 : -3, .8].map((p, i) => p + draw.unit(`plan ${i}`) * 2.2);
  const fault = (e, level) => is.faults(e) + (role && roleAnswers(e, role) >= 5 ? 0 : 3 * gap(e.level, level)) + (coversHead && e.covers && e.slot !== 'head' || jacket && wideTop(e) ? 9 : 0);
  const least = role ? Math.max(0, ...entries.filter(e => e.slot === 'outer' && e.kind && is.faults(e) < 7).map(e => roleAnswers(e, role))) : 0;
  const worth = w => w.soft ? .55 : 1.6, asksSuit = main.some(w => w.garment === 'suit' && !(w.soft && jacket && isJacket(jacket)));
  // What was asked for in so many words comes before the clothes of a role: a bouncer in a suit wears a suit.
  // The plain shirt or boots of a soldier are those of the uniform.
  const asked = role ? ask.hard.filter(w => main.includes(w) && w.slots.some(slot => BODY_SLOTS.has(slot))) : [], short = (w, most, uniform) => most < is.reach(w) - 2.5 && !(uniform && inUniform(w)) ? 16 : 0;

  let top = null;
  for (const level of LEVELS) {
    const far = Math.min(...levels.map(l => Math.abs(l - level)));
    if (firm && far > 1) continue;
    const start = -far * (firm ? 3 : 1.1) - over.reduce((sum, x) => sum + gap(x.entry.level, level) * 1.6, 0);
    const shortlist = Object.fromEntries([...BODY_SLOTS].map(slot => {
      const scored = entries.filter(e => e.slot === slot).map(e => {
        const flaw = fault(e, level), charm = is.charm(e);
        return {e, flaw, charm, sum: charm - flaw + main.reduce((sum, w) => sum + answers(e, w) * worth(w), 0) + (role ? roleAnswers(e, role) : 0) + asked.reduce((sum, w) => sum + 16 - short(w, answers(e, w), made(e, role)), 0)};
      });
      return [slot, scored.sort((a, b) => b.sum - a.sum).slice(0, TRIED)];
    }));
    PLANS.forEach((slots, plan) => {
      const wanted = noShoes ? slots.filter(s => s !== 'shoes') : slots, lists = wanted.map(s => shortlist[s]);
      const missing = lists.filter(l => !l.length).length;
      let base = start + priors[plan] - missing * 30 - (noShoes && !plan && !role?.barefoot ? 12 : 0);
      // A suit already has its jacket, so another one goes over it only if both were asked for.
      if (plan === 1 && jacket && !asksSuit) base -= isJacket(jacket) ? 30 : 8;
      if (plan === 2 && jacket && isJacket(jacket) && !asksSuit && main.some(w => w.garment === 'suit')) base -= 5; // a boss wears a shirt below her blazer
      for (const parts of combine(lists.filter(l => l.length))) {
        const got = parts.map(p => p.e);
        let score = base - discord(got) - (jacket?.warm > 0 && got.some(p => p.legs === 'shorts') ? 2 : 0) - (jacket?.pieces.has('tie') ? got.filter(p => p.denim || p.feet === 'trainers').length * 2.5 : 0);
        score += parts.reduce((sum, p) => sum + p.charm / parts.length - p.flaw, 0);
        for (const s of OWN_WORLD) if (styles.has(s)) score += got.some(e => is.inStyle(e, s)) ? 3 : -3;
        const uniform = role && got.find(e => made(e, role)), whole = got[0]?.slot === 'full' && asked.some(w => answers(got[0], w) >= 10);
        for (const w of main) {
          if (w.soft && whole) continue; // a cleaner in the high-visibility clothes that were asked for
          // A whole outfit made for the role is as good as all its parts.
          if (w.soft && uniform && (uniform.slot === 'full' || !w.slots.includes('shoes'))) { score += 8 * worth(w); continue; }
          const most = Math.max(0, ...got.map(e => answers(e, w)));
          if (w.like && got.some(e => e.keys.has(w.like))) score += 2; // the shape that was chosen to stand for it
          score += (most >= 2 ? most : -10) * worth(w) - (asked.includes(w) ? short(w, most, uniform?.slot === 'full') : 0);
        }
        if (role) score += Math.max(plan ? least : 0, ...got.map(e => roleAnswers(e, role))) || (whole ? 0 : -4);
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
    } else if (!(entry.item.shirt && entry.kind !== w.garment && entry.pieces.has(w.garment)) && !isFrom(entry, w) && (w.from.length || judge(entry, {...w, extras: [], colors: []}) < 6.5 || w.garment === 'helmet' && entry.kind === 'cap' || !w.made.every(p => ['colourful', 'knee length'].includes(p) || meets(entry, [sayings(p)])))) {
      say('info', `“${name}” is not in the wardrobe yet, so this is the nearest: ${entry.item.name}.`);
    }
  }
  const real = role && entries.some(e => misfit(e, ask.gender) < 1 && roleAnswers(e, role) >= 5 && (BODY_SLOTS.has(e.slot) && e.slot !== 'shoes' || e.slot === 'outer'));
  if (role && (role.skin || !['casual', 'smart', 'formal', 'sport', 'swim'].includes(role.style)) && !real) say('info', `There is no ${role.word} outfit in the wardrobe yet, so this one is put together from other clothes.`);
  if (new Set(roles.filter(r => r === role || !r.does && !VAGUE.has(r.id)).map(r => r.id)).size > 1 && !/uniform|outfit/.test(role.word)) say('info', `One outfit at a time: this is the one for “${role.word}”.`);
}

/** A jacket that brings its own shirt needs no other top, unless one was asked for that it does not have. */
function ownShirt(chosen, covered) {
  const jacket = chosen.find(c => c.entry.item.shirt), at = chosen.findIndex(c => c.entry.slot === 'top');
  if (!jacket || at < 0) return;
  const {wishes} = chosen[at];
  if (!wishes.every(w => (w.soft || jacket.entry.pieces.has(w.garment)) && !w.special && !w.made.length && !w.from.length && !w.extras.length)) return;
  chosen.splice(at, 1);
  for (const w of wishes) { jacket.wishes.push(w); covered.set(w, jacket.entry); }
}

/** [{entry, wishes, asMade}]: the garments, what each was asked for as, and whether it is a uniform of the role. */
export function dress(shelf, facts, who, draw, notes) {
  if (!shelf.wear.length) return {chosen: [], ask: null};
  const ask = requests(shelf, facts, who, draw, notes), is = appraiser(ask), sorted = sort(ask, is);
  const {entries, gender, role, extras, noHood} = ask;
  const chosen = [], covered = new Map(), slots = new Set();
  const wear = (entry, w) => { chosen.push({entry, wishes: w ? [w] : []}); slots.add(entry.slot).add(entry.item.slot); };
  // Hats, hoods and scarves are never worn together.
  const second = entry => slots.has('suit') && isJacket(entry); // a suit has its own
  const free = entry => !slots.has(entry.slot) && !(entry.covers && chosen.some(c => c.entry.covers)) && !(entry.slot === 'outer' && chosen.some(c => wideTop(c.entry)));

  for (const entry of assemble(ask, is, sorted)) wear(entry);
  for (const w of sorted.main) {
    const by = best(chosen, c => answers(c.entry, w));
    if (by?.score >= (w.soft ? 4 : 2)) { by.entry.wishes.push(w); covered.set(w, by.entry.entry); }
  }
  const uniform = role && chosen.some(c => made(c.entry, role));
  for (const {w, entry} of [...sorted.extra.filter(x => !x.w.soft), ...sorted.extra.filter(x => x.w.soft && !(uniform && x.entry.slot === 'outer') && !second(x.entry))]) {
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
    for (const slot of chosen.some(c => ['full', 'dress'].includes(c.entry.slot)) ? ['head', 'scarf', 'neck'] : ['outer', 'head', 'scarf', 'neck']) {
      add(slot, e => belongs(e) && !second(e) && !(noHood && has(e, 'hood')) && !e.masks ? roleAnswers(e, role) : 0, 5);
    }
  }
  for (const words of extras) {
    const met = words.includes('hooded') ? [...words, 'hood'] : words;
    if (!chosen.some(c => meets(c.entry, [met]))) for (const slot of ['outer', 'head', 'face', 'neck', 'scarf']) add(slot, e => meets(e, [words]) * 9 - (e.special ? 5 : 0), 7);
  }
  ownShirt(chosen, covered);
  explain(ask, chosen, covered);
  for (const c of chosen) c.asMade = Boolean(role && roleAnswers(c.entry, role) >= 5);
  return {chosen, ask};
}

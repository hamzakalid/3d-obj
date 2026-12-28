// Hair, eyebrows, lashes and beard. What was described always wins; the rest is drawn from
// what is common for the ancestry, softly, so that any hair can turn up on anybody.
import {fairness, mix} from './colors.js';
import {near} from './paint.js';
import {ROLE} from './roles.js';
import {best, has, misfit, norm} from './shelf.js';

const LENGTHS = ['bald', 'buzz', 'short', 'medium', 'long'], TEXTURES = ['straight', 'wavy', 'curly', 'coily'];
const GREY = '#b3aea8', WHITE = '#e6e2dc';

const TEXTURE_ODDS = {
  white: [44, 38, 16, 2], middle_eastern: [30, 42, 24, 4], asian: [78, 17, 4, 1], black: [3, 5, 14, 78]
};
const COLOR_ODDS = {
  white: [['#17110e', 7], ['#2a1b14', 15], ['#4b2f1f', 27], ['#6d4a30', 19], ['#8f6a42', 13], ['#b08c5a', 8], ['#c9a56c', 7], ['#7a3a22', 4]],
  middle_eastern: [['#17110e', 36], ['#241a15', 34], ['#3a281d', 21], ['#5a3c28', 7], ['#8f6a42', 2]],
  asian: [['#14100f', 56], ['#1f1714', 29], ['#33231b', 13], ['#4b2f1f', 2]],
  black: [['#17110e', 60], ['#221712', 27], ['#35231a', 11], ['#5a3c28', 2]]
};

/** Weighs the odds of each group by how much of it somebody has; small shares count for little. */
function blend(ancestry, options) {
  const shares = Object.entries(ancestry).map(([g, w]) => [g, w * w]), total = shares.reduce((sum, [, w]) => sum + w, 0);
  return shares.flatMap(([g, w]) => options(g).map(([value, p]) => [value, w / total * p]));
}

function colorOfHair(wanted, beard, {age, ancestry, skin}, draw) {
  const said = wanted.colors.at(-1) ?? beard.find(f => f.color)?.color;
  if (said?.hair ?? said?.cloth) return said.hair ?? said.cloth;
  const fair = .05 + .95 * fairness(skin.color), light = c => parseInt(c.slice(1, 3), 16) > 0x65;
  const options = blend(ancestry, g => COLOR_ODDS[g]).map(([c, p]) => [c, light(c) ? p * fair : p]);
  const own = options.filter(([c]) => !wanted.notColors.some(n => near(n, c)));
  const grey = Math.max(0, Math.min(1, (age - 45 + draw.between('grey', -9, 9)) / 30));
  return mix(draw.pick('hair color', own.length ? own : options), GREY, Math.round(grey * 20) / 20);
}

/** Hair that takes hours to do, so it is rare on people whose hair nobody described. */
const WOVEN = /\b(box braids?|locs?|dreadlocks?|twists?|cornrows?)\b/;

function wantedHair(facts, {ancestry}) {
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
    // "Braids" are box braids or a plait, depending on whose they are. "Long braids" are many, and are to be seen from the front.
    const plaits = f.find[0] === 'braids' && !f.length && !(ancestry.black > .3);
    if (plaits) Object.assign(wanted, {texture: undefined, strands: undefined});
    wanted.find.push(...plaits ? ['braid', 'plait'] : [], ...f.find);
    wanted.colors.push(...f.colors);
  }
  return wanted;
}

/** Eyebrows go with the hair, but dyed hair leaves them as they grew and light hair has darker ones. */
function colorOfBrows(hair, ancestry, draw) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hair.slice(i, i + 2), 16));
  if (r < g - 6 || g < b - 10) return mix(draw.pick('brow color', blend(ancestry, group => COLOR_ODDS[group])), '#17110e', .35);
  return mix(hair, '#3a2a1f', Math.max(0, Math.min(.5, (r - 70) / 260)));
}

/** {hair, strands, stubble} for the person `who` (from compose.js). */
export function groom(shelf, facts, who, draw, notes) {
  const wanted = wantedHair(facts, who), {gender, age} = who, beard = facts.filter(f => f.k === 'beard');
  // Father Christmas without his beard is just a man in red.
  const grown = facts.map(f => ROLE[f.role]?.beard).find(Boolean);
  if (gender > .5 && !beard.length && grown) {
    beard.push({kind: 'beard', find: ['long beard', 'full beard']});
    if (grown.startsWith('white') && !wanted.colors.length) wanted.colors.push({hair: WHITE});
  }
  const of = kind => shelf.hair.filter(e => e.item.kind === kind);
  const jitter = (e, by) => draw.unit(`hair ${e.item.id}`) * by, color = colorOfHair(wanted, beard, who, draw);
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
    const late = Math.max(0, Math.min(1, (age - 45) / 30)); // women cut it shorter with the years
    const free = gender >= .5 ? {bald: -20, buzz: .6, short: 1.6, medium: -2, long: -4} : {bald: -20, buzz: -3, short: .4 + 1.3 * late, medium: 1.2 + .4 * late, long: 1.4 - 2.2 * late};
    const grown = wanted.texture ?? (wanted.find.length ? null : draw.pick('hair texture', blend(who.ancestry, g => TEXTURE_ODDS[g].map((p, i) => [TEXTURES[i], p]))));
    const top = best(of('hair'), e => {
      const {length, texture, bangs, tied} = e.item;
      let s = fit(e, wanted.length || wanted.find.length ? 1.5 : 4) + jitter(e, wanted.texture ? 1.4 : 2.6) + finds(e, wanted.find) * (wanted.strands ? 1.4 : 1);
      s += wanted.length ? [8, 1.5, -3, -5, -6][steps(LENGTHS, length, wanted.length)] ?? 0 : (free[length] ?? 0) * (wanted.find.length ? .4 : 1);
      if (length === 'bald') s -= 20;
      // Braids and locs are drawn as strands; the mesh that stands in for them should look like braids.
      if (grown) s += (length === 'buzz' ? 3 : [4.5, 1.5, -.5, -2][steps(TEXTURES, texture, grown)] ?? 0) * (wanted.strands && finds(e, wanted.find) ? .3 : 1);
      // A fringe hides the eyes, so it waits to be asked for.
      if (bangs) s += wanted.bangs ? 5 : facts.some(f => f.k === 'eyes') ? -5 : -1.5;
      else if (wanted.bangs) s -= 1;
      if (!wanted.find.length) s -= WOVEN.test(e.text) ? (wanted.texture || !(who.ancestry.black > .3) ? 7 : gender > .5 ? 3.4 : 1.2) : /\b(flat top|big afro)\b/.test(e.text) ? (gender > .5 ? 1.2 : 3) : 0;
      if (/\bbig (afro|hair)\b/.test(e.text)) s += wanted.big ? 3 : -.7;
      if (tied && !wanted.find.length) s -= wanted.length || wanted.texture ? 4 : 1;
      for (const n of wanted.notLike) if (n.length === length || n.texture === texture && texture || finds(e, n.find) > 0) s -= 7;
      return s;
    });
    mesh = top?.entry;
    add(mesh);
    const cut = facts.findLast(f => f.k === 'hair' && !f.not && f.find.length);
    if (top && cut && !wanted.strands && (cut.exact ? !has(top.entry, norm(cut.style)) : wanted.find.length && !finds(top.entry, wanted.find))) {
      const word = cut.style ?? cut.text;
      notes.push({level: 'info', text: `There is no “${word}” hairstyle yet, so this is the nearest: ${top.entry.item.name}.`});
    }
  }

  const brows = facts.findLast(f => f.k === 'brows');
  const browColor = brows?.color?.hair ?? brows?.color?.cloth ?? colorOfBrows(color, who.ancestry, draw);
  const look = facts.findLast(f => f.k === 'look')?.by ?? 0, ugly = look > .5, lovely = look < -.5;
  const wild = ugly && draw.unit('brows') < .3 ? ['joined'] : ['bushy', 'thick'], neat = gender > .5 ? ['thick', 'natural'] : ['arched', 'angled'];
  // Eyebrows that meet wait to be asked for, and so do plucked ones; a man's are fuller.
  const usual = e => (e.keys.has('monobrow') ? -9 : e.keys.has('very thin') ? -4 : gender > .5 && e.keys.has('thin') ? -3 : 0);
  add(best(of('brows'), e => (ugly ? 0 : fit(e) + (brows ? 0 : usual(e))) + jitter(e, 3) + finds(e, brows?.find ?? (ugly ? wild : lovely ? neat : [])))?.entry, browColor);
  const lashes = facts.findLast(f => f.k === 'lashes')?.find ?? (facts.some(f => f.k === 'makeup' && f.shadow) ? ['full', 'long'] : lovely && gender <= .5 ? ['full'] : gender > .5 ? ['short', 'natural'] : ['natural', 'full']);
  add(best(of('lashes'), e => fit(e) + jitter(e, 3) + finds(e, lashes))?.entry, '#17110f');

  const none = beard.filter(f => f.none).map(f => f.none), asked = beard.filter(f => !f.none && !none.includes('all') && !none.includes(f.kind));
  let stubble = null;
  if (asked.findLast(f => f.kind === 'beard')?.find.includes('stubble')) {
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
  if (mesh && WOVEN.test(mesh.text) && finds(mesh, wanted.find)) wanted.strands = undefined;
  const style = wanted.strands ?? (TEXTURES.indexOf(wanted.texture) > TEXTURES.indexOf(mesh?.item.texture ?? 'coily') ? {curly: 'curls', coily: 'coily'}[wanted.texture] : undefined);
  const length = wanted.length === 'buzz' ? 'short' : wanted.length ?? (wanted.big ? 'long' : 'medium');
  return {hair, strands: style && !bald ? {style, length, color} : null, stubble: stubble && {amount: Math.round(stubble * 100) / 100, color: mix(color, '#241a15', .35)}};
}

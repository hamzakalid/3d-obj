// A design: the few choices that make a garment. Plain data, so that it can be kept, sent and read again; tidy() makes any
// such thing a design that can be made. No three.js here.
import {CHEST} from './cuts.js';
import {folds, ramp} from './hang.js';
import {FABRICS} from './weaves.js';

export const KINDS = {
  top: {name: 'Top', slot: 'top', layer: 2.5, words: ['top', 'shirt', 't-shirt', 'own design']},
  dress: {name: 'Dress', slot: 'dress', layer: 3.1, words: ['dress', 'gown', 'robe', 'own design']},
  skirt: {name: 'Skirt', slot: 'bottom', layer: 3.1, words: ['skirt', 'own design']},
  trousers: {name: 'Trousers', slot: 'bottom', layer: 2, words: ['trousers', 'pants', 'shorts', 'own design']}
};
export const NECKS = ['crew', 'v', 'scoop', 'square', 'boat', 'high'];
export const PRINTS = ['none', 'stripes', 'bars', 'checks', 'dots', 'flowers', 'stars'];
export const POCKETS = {top: ['none', 'chest', 'hips', 'pouch'], dress: ['none', 'chest', 'hips'], skirt: ['none', 'hips'], trousers: ['none', 'front', 'back', 'both']};

/** Least, most and usual of each measure, in metres unless it counts something. Heights are above the floor. */
export const LIMITS = {
  deep: [.04, .22, .1], wide: [.05, .11, .08], sleeve: [0, .56, .17], cuff: [0, .08, .012], ease: [.003, .045, .012], flare: [0, .45, 0], folds: [0, 14, 8], pleats: [0, 24, 0],
  waist: [.97, 1.08, 1.03], size: [.012, .12, .04], neckEdge: [0, .04, 0], sleeveEdge: [0, .06, 0], hemEdge: [0, .06, 0], stripe: [0, .04, 0], buttons: [0, 10, 0], flow: [0, 1, .5]
};
export const HEMS = {top: [.6, .98, .82], dress: [.06, .8, .46], skirt: [.06, .85, .5], trousers: [.06, .68, .085]};

const BASE = {
  name: '', neck: 'crew', deep: .1, wide: .08, sleeve: .17, cuff: .012, ease: .012, flare: 0, folds: 8, pleats: 0, waist: 1.03, fabric: 'jersey',
  colors: {cloth: '#3f6fa8', trim: '#f2efe8', print: '#f2efe8'}, print: 'none', size: .04, neckEdge: 0, sleeveEdge: 0, hemEdge: 0, stripe: 0, seams: true, pockets: 'none', buttons: 0,
  belt: false, words: '', wordsAt: 'chest', flow: null, tucked: false
};
export const START = {
  top: {...BASE, kind: 'top', hem: .82},
  dress: {...BASE, kind: 'dress', hem: .46, neck: 'scoop', deep: .075, wide: .085, sleeve: .15, ease: .006, flare: .2, folds: 7, fabric: 'cotton', colors: {...BASE.colors, cloth: '#b85c4a'}},
  skirt: {...BASE, kind: 'skirt', hem: .5, ease: .006, flare: .18, folds: 0, fabric: 'cotton', colors: {...BASE.colors, cloth: '#3b3f52'}},
  trousers: {...BASE, kind: 'trousers', hem: .085, folds: 0, fabric: 'denim', colors: {cloth: '#3d5273', trim: '#c9a25a', print: '#f2efe8'}}
};

const colour = (value, usual) => (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : usual);
const number = (value, [least, most, usual]) => (Number.isFinite(value) ? Math.round(Math.max(least, Math.min(most, value)) * 1000) / 1000 : usual); // to the millimetre, as links carry them

/** Whatever is given, as a design that can be made: unknown choices become the usual ones, measures stay within their limits. */
export function tidy(design = {}) {
  const kind = KINDS[design.kind] ? design.kind : 'top', start = START[kind], out = {kind};
  for (const key of ['deep', 'wide', 'sleeve', 'cuff', 'ease', 'flare', 'waist', 'size', 'neckEdge', 'sleeveEdge', 'hemEdge', 'stripe']) out[key] = number(design[key], [LIMITS[key][0], LIMITS[key][1], start[key]]);
  for (const key of ['folds', 'pleats', 'buttons']) out[key] = Math.round(number(design[key], [LIMITS[key][0], LIMITS[key][1], start[key]]));
  out.hem = number(design.hem, [HEMS[kind][0], HEMS[kind][1], start.hem]);
  out.name = typeof design.name === 'string' ? design.name.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  out.neck = NECKS.includes(design.neck) ? design.neck : start.neck;
  out.fabric = FABRICS[design.fabric] ? design.fabric : start.fabric;
  out.colors = Object.fromEntries(['cloth', 'trim', 'print'].map(k => [k, colour(design.colors?.[k], start.colors[k])]));
  out.print = PRINTS.includes(design.print) ? design.print : 'none';
  out.pockets = POCKETS[kind].includes(design.pockets) ? design.pockets : 'none';
  out.seams = design.seams !== false;
  out.belt = Boolean(design.belt) && kind !== 'top';
  out.tucked = Boolean(design.tucked) && kind === 'top';
  out.words = typeof design.words === 'string' ? design.words.replace(/\s+/g, ' ').trim().slice(0, 16) : '';
  out.wordsAt = design.wordsAt === 'back' ? 'back' : 'chest';
  out.flow = Number.isFinite(design.flow) ? Math.round(Math.max(0, Math.min(1, design.flow)) * 100) / 100 : null;
  if (kind === 'skirt' || kind === 'trousers') Object.assign(out, {buttons: 0, words: '', sleeve: 0, neckEdge: 0, sleeveEdge: 0});
  if (kind === 'trousers') Object.assign(out, {flare: 0, folds: 0, pleats: 0});
  if (kind !== 'skirt') out.pleats = 0;
  if (out.pleats) out.folds = 0;
  return out;
}

/** How freely the cloth of a design moves, 0 to 1: as its maker chose, or as its fabric does. */
export const flowOf = design => design.flow ?? FABRICS[design.fabric].flow;

/** The parts that can be given another colour once it is worn: [{name, color}], the cloth first. */
export function regionsOf(design) {
  const {colors: c} = design, trimmed = design.neckEdge || design.sleeveEdge || design.hemEdge || design.stripe || design.buttons || design.belt || design.kind === 'skirt' || design.kind === 'trousers';
  const printed = design.print !== 'none' || design.words;
  return [{name: 'cloth', color: c.cloth}, ...(trimmed || printed ? [{name: 'trim', color: c.trim}] : []), ...(printed ? [{name: 'print', color: c.print}] : [])];
}

/** What a design is called when its maker gave it no name. */
export function nameOf(design) {
  if (design.name) return design.name;
  const {kind, sleeve, hem} = design, fabric = FABRICS[design.fabric].name;
  const what = kind === 'top' ? (sleeve < .03 ? 'sleeveless top' : sleeve > .4 ? 'long-sleeved top' : 'top') : kind === 'dress' ? (hem < .2 ? 'long dress' : 'dress') : kind === 'skirt' ? (hem < .25 ? 'long skirt' : 'skirt')
    : hem > .45 ? 'shorts' : 'trousers';
  return `${fabric} ${what}`;
}

/** The measures of a design as cuts.js takes them: [which cut, its measures, how it is tied to the body]. */
export function measures(d) {
  const sleeve = d.sleeve < .03 ? null : d.sleeve, wide = d.cuff > .03, ribbed = ['jersey', 'knit'].includes(d.fabric), long = Math.max(.5, Math.min(1.2, (1 - d.hem) / .5));
  if (d.kind === 'skirt') {
    return ['skirt', {waist: d.waist, hem: Math.min(d.hem, d.waist - .12), ease: d.ease, flare: d.flare, fold: d.folds ? [d.folds, (.01 + .12 * d.flare) * long] : null, pleat: d.pleats ? [d.pleats, .028] : null,
      band: d.belt ? .05 : .032}, {skirt: true, swing: 1 - 1.6 * d.flare}];
  }
  if (d.kind === 'trousers') {
    return ['trousers', {waist: d.waist, hem: d.hem, ease: d.ease, taper: d.ease < .008 ? .6 : .09, seat: Math.max(.006, d.ease * .7), gather: d.hemEdge && ribbed ? .02 : 0}, {legs: true}];
  }
  const skirt = d.hem < .74, dress = d.kind === 'dress';
  const depth = dress || skirt ? (.008 + .12 * d.flare) * long : .004;
  const wave = d.folds ? [folds(d.folds, dress ? 3 : 9), ramp([d.hem, depth], [dress ? .98 : 1.15, 0])] : null;
  const belt = d.belt ? [d.waist - .02, d.waist + .02, .004] : null;
  return ['shirt', {
    neck: d.neck, deep: d.deep, wide: d.wide, sleeve, hem: d.hem, ease: d.ease, taper: dress ? (d.ease < .015 ? .75 : .2) : d.ease < .008 ? .8 : .18,
    flare: d.flare ? ramp([0, d.flare], [.9, d.flare], [dress ? 1 : CHEST, 0]) : 0, wave, cuff: d.cuff, cuffWidth: wide ? .4 : .09, straight: wide, droop: wide ? .6 : 0,
    tight: d.sleeveEdge && ribbed ? .01 : 0, belt
  }, {sleeves: true, skirt, swing: 1 - 1.6 * d.flare}];
}

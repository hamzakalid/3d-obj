// Turns words, links and codes into people that the catalogues can dress.
import {STRAND_STYLES} from '../engine/strand-styles.js';
import {fitting} from '../parse/compose.js';
import {entryOf} from '../lib/clothes.js';
import {understand} from '../parse/index.js';
import {checkScene, checkSpec, packLink, taken, unpackLink} from './character.js';
import {dressed, fits} from './wardrobe.js';

export const newSeed = () => Math.floor(Math.random() * 2 ** 31);

/**
 * Skin, eyes and proportions that go together and with somebody's origin, new for every seed. Lips and what else
 * was set about the skin follow the new colour again; freckles, make-up and age stay.
 */
export function fit(spec, seed = newSeed()) {
  const {skin, eyes, sculpt} = fitting(spec, seed), {freckles, blemishes, blush, wrinkles, lips, shadow, stubble, scalp} = spec.skin ?? {};
  Object.assign(spec, {skin: JSON.parse(JSON.stringify({...skin, freckles, blemishes, blush, wrinkles, lips, shadow, stubble, scalp})), eyes, sculpt});
}

/** Six people for the same words: this one, and five more that always come out the same for it. */
export function sixFrom(seed) {
  const six = [{seed}];
  for (let s = seed; six.length < 6; six.push({seed: s})) {
    s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x297a2d39 >>> 0;
    s = (s ^ s >>> 12) >>> 1;
  }
  return six;
}

/** Some movements were recorded with a woman and with a man, under one name. Of each name the one on the stage, or else the one that fits. */
export function movesFor(anim, {gender, animation}) {
  const best = new Map(), rank = i => i.id === animation ? 2 : fits(i, gender) ? 1 : 0;
  for (const i of anim) if (!best.has(i.name) || rank(i) > rank(best.get(i.name))) best.set(i.name, i);
  return anim.filter(i => best.get(i.name) === i);
}

export class PersonReader {
  /** expressions: the names there are; known once the body model is there. */
  constructor(catalogues, lights, own = [], made = []) {
    Object.assign(this, {catalogues, lights, expressions: []});
    // All clothes there are here: the wardrobe's, and after them those that somebody made (src/tailor), which no words ask for either.
    this.clothes = [...catalogues.wear, ...made];
    // All movements there are here: the catalogue's, and after them those that somebody brought, which no words ask for.
    this.moves = [...catalogues.anim, ...own];
  }

  /** Lists a movement that somebody brought, or takes it off the list. */
  bring(about) { this.moves.push(about); }

  drop(id) { this.moves.splice(0, Infinity, ...this.moves.filter(i => i.id !== id)); }

  /** Lists a garment that somebody made, by its entry (lib/clothes.js), and gives back the entry that is listed for it. */
  sew(entry) {
    const at = this.clothes.findIndex(i => i.id === entry.id);
    if (at < 0) this.clothes.push(entry);
    else if (entry.picture) this.clothes[at] = {...this.clothes[at], ...entry};
    return this.clothes.find(i => i.id === entry.id);
  }

  /** Takes it off the list. */
  unpick(id) { this.clothes.splice(0, Infinity, ...this.clothes.filter(i => i.id !== id)); }

  /** A spec whose clothes are all listed: what comes with a design of its own (in a link, say) is listed under the name of that design. */
  listed(raw) {
    if (!Array.isArray(raw?.wear)) return raw;
    return {...raw, wear: raw.wear.slice(0, 64).map(w => {
      if (!w || typeof w.design !== 'object' || !w.design) return w;
      try { return {...w, id: this.sew(entryOf(w.design)).id}; } catch { return w; }
    })};
  }

  check(raw) {
    const wear = this.clothes, spec = checkSpec(this.listed(raw), {...this.catalogues, wear, anim: this.moves, expressions: this.expressions, strandStyles: STRAND_STYLES});
    spec.wear = dressed(spec.wear, wear, spec.gender);
    return spec;
  }

  /** {spec, chips, notes} for these words. */
  read(text, seed, choices) {
    const result = understand(text, this.catalogues, {seed, choices});
    return {...result, spec: this.check(result.spec)};
  }

  /** The contact sheet around somebody: others for the same words, or for whoever was built from a photo the same person in other clothes. */
  six({text, seed, choices, spec}) {
    const all = sixFrom(seed);
    return taken(spec) ? all.map(p => (p.seed === seed ? p : {seed: p.seed, spec: {...spec, seed: p.seed, wear: this.read(text, p.seed, choices).spec.wear}})) : all;
  }

  /** The state for somebody new. */
  fresh(text, seed, scene) { return {text, seed, choices: {}, ...this.read(text, seed, {}), scene: checkScene(scene, this.lights), six: sixFrom(seed)}; }

  /** The packed part of a link or a code. The same person always gets the same one, in whatever order things were set. */
  pack(state) { return packLink({...state, spec: this.check(state.spec)}); }

  /** The state from the packed part of a link or a code. */
  async unpack(packed) {
    const {text, seed, choices, spec: raw, scene} = await unpackLink(packed), {chips, notes} = this.read(text, seed, choices), {hair} = this.catalogues, spec = this.listed(raw);
    const gone = [[spec.wear, this.clothes], [spec.hair, hair]].some(([own, all]) => Array.isArray(own) && own.some(o => !all.some(i => i.id === o?.id)));
    if (gone) notes.unshift({level: 'warn', text: 'Something this person wore is not in the wardrobe any more.'});
    const state = {text, seed, choices, spec: this.check(spec)};
    return {...state, chips, notes, scene: checkScene(scene, this.lights), six: this.six(state)};
  }
}

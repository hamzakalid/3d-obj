// Reads a description of a person and returns a character spec (docs/DATA.md).
import {cast} from './cast.js';
import {person} from './compose.js';
import {interpret} from './grammar.js';
import {Draw} from './random.js';
import {LONGEST, Reader} from './reader.js';
import {Shelf} from './shelf.js';

const NONE = [];
let ready = null;

/** Catalogues are searched on every keystroke, so their preparation is kept. */
function prepare({wear = NONE, hair = NONE, anim = NONE} = {}) {
  if (!ready || ready.wear !== wear || ready.hair !== hair || ready.anim !== anim) {
    const shelf = new Shelf({wear, hair, anim}, Reader.base);
    ready = {wear, hair, anim, shelf, reader: new Reader(shelf.words)};
  }
  return ready;
}

const listed = (words, most = 8) => {
  const all = [...new Set(words)], shown = all.slice(0, most).map(w => `“${w}”`).join(', ');
  return all.length > most ? `${shown} and ${all.length - most} more` : shown;
};

function remarks(text, asides, {strange, fixes, names}, chips) {
  const understood = chips.length > 0, dressed = chips.some(c => c.readings[0].kind === 'clothes');
  const notes = [], say = (level, line) => notes.push({level, text: line});
  if (text.length > LONGEST) say('warn', `Only the first ${LONGEST} characters were read.`);
  if (text.trim() && !/[\p{L}\p{N}]/u.test(text)) say('warn', 'There are no words in this, so it could be anybody.');
  const read = [...new Map(fixes)].filter(([from, to]) => from.toLowerCase() !== to);
  if (read.length) say('info', `Read ${read.slice(0, 6).map(([from, to]) => `“${from}” as “${to}”`).join(', ')}.`);
  if (asides.slur.length) say('info', 'A word here can hurt people, so it was left out. Describe the look instead.');
  if (strange.length) say('warn', `Not understood: ${listed(strange)}.`);
  if (asides.missing.length) say('warn', `Not possible yet: ${listed(asides.missing)}.`);
  if (names.brand.length) say('info', `Clothes here have no brand names, so ${listed(names.brand)} was left out.`);
  if (names.famous.length) say('info', `Everyone here is made up, so ${listed(names.famous)} was left out. Describe the look instead.`);
  if (asides.unseen.length) say('info', `${listed(asides.unseen)}: that cannot be seen, so nothing was changed for it.`);
  if (asides.religion.length && !dressed) say('info', `${listed(asides.religion)} says nothing about looks. Name the clothes instead, for example hijab, turban, thobe or suit.`);
  if (asides.several.length) say('info', 'One person at a time, so this is a single person.');
  if (asides.dressed.length) say('info', 'People here always wear clothes.');
  if (text.trim() && !understood && !notes.length) say('info', 'Nothing here says what the person looks like, so it could be anybody.');
  return notes;
}

/**
 * understand('Asia, black, ugly', {wear, hair, anim}, {seed, choices}) -> {spec, chips, notes}
 * The same input always gives the same result.
 */
export function understand(text, catalogues, {seed = 1, choices = {}} = {}) {
  const input = String(text ?? ''), {shelf, reader} = prepare(catalogues);
  const found = reader.read(input);
  const {chips, asides} = interpret(found.items, input, choices, found.features);
  const notes = remarks(input, asides, found, chips), draw = new Draw(seed);
  const facts = chips.filter(c => c.reading >= 0).map(c => ({hint: c.hint, ...c.readings[c.reading].fact, text: c.text}));
  const who = person(facts, draw, notes), {features, uneven, sculpt, skin, eyes, expression, ...body} = who;
  const {hair, strands, stubble, wear, animation} = cast(shelf, facts, who, draw, notes);
  if (stubble) skin.stubble = stubble;
  return {
    spec: {seed, ...body, features, uneven, sculpt, skin, eyes, hair, strands, wear, expression, animation},
    chips: chips.map(({id, text: word, from, to, readings, reading}) => {
      const used = readings[Math.max(0, reading)];
      return {id, text: word, span: [from, to], kind: used.kind, label: used.label, options: readings.map(({label, kind}) => ({label, kind})), chosen: reading < 0 ? 'off' : reading};
    }),
    notes
  };
}

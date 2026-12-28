// Colours for the chosen clothes: what was asked for, else a small set of colours that sit
// well together, or the colours the garment was made in.
import {DENIM, LEATHER, mix, PALETTES, QUIET, ROBES, SMART, SPORTY, SUITS, SUITS_HER} from './colors.js';
import {has, norm} from './shelf.js';
import {BODY_SLOTS, WHOLE} from './wishes.js';

const DETAIL = /sole|lace|button|belt|buckle|trim|zip|lining|metal|strap|eyelet|cuff|logo|skin|lens|badge|detail/;
const WHITE_SHIRTS = ['#f0eee9', '#dfe6ee', '#e9e4da'];
/** For something colourful that comes without a pattern. */
const VIVID = ['#c8502d', '#b0232c', '#1f6fa8', '#2f7d4f', '#d1912b', '#7a3f8f'];

const channels = color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
const strength = (color = '#000000') => Math.max(...channels(color)) - Math.min(...channels(color));
const light = color => channels(color).reduce((a, b) => a + b) / 3;
export const near = (a, b) => channels(a).reduce((sum, v, i) => sum + Math.abs(v - channels(b)[i]), 0) < 90;
const clothColor = color => color.cloth ?? color.hair;

function denim(color) {
  const i = ['blue', 'light blue', 'dark blue', 'navy'].indexOf(color.name);
  return i < 0 ? clothColor(color) : DENIM[Math.min(i, 2)];
}

/** One palette for the whole outfit, without the colours somebody does not want. */
function choosePalette(chosen, avoid, draw) {
  const body = chosen.filter(c => BODY_SLOTS.has(c.entry.slot) && c.entry.slot !== 'shoes').map(c => c.entry);
  const family = body.some(e => e.level[0] >= 2) ? SMART : body.every(e => e.level[0] === 0) ? SPORTY : PALETTES;
  const wanted = family.filter(p => !avoid.some(a => Object.values(p).some(c => near(a, c))));
  return draw.pick('palette', (wanted.length ? wanted : family).map(p => [p, 1]));
}

/** [{id, colors: {region: '#rrggbb'}}] */
export function paint(shelf, {chosen, ask}, draw, notes) {
  if (!chosen.length) return [];
  const {general, hard, gender} = ask, colors = general.filter(f => !f.not).flatMap(f => f.colors), all = general.some(f => f.all);
  const avoid = [...general.filter(f => f.not).flatMap(f => f.colors), ...hard.flatMap(w => w.avoid)].map(clothColor), palette = choosePalette(chosen, avoid, draw);
  const one = (key, list) => draw.pick(key, list.map(c => [c, 1]));
  const loud = [...colors, ...chosen.flatMap(c => c.wishes.filter(w => !w.soft && BODY_SLOTS.has(c.entry.slot)).flatMap(w => w.colors))].some(c => strength(clothColor(c)) > 70);

  /** What the garment comes in when nobody asked: null leaves it as it was made. */
  const usual = (entry, own) => {
    const {slot, legs, feet, item} = entry, made = item.regions?.[0]?.color;
    if (own) return null;
    if (/\b(kimono|monk robe)\b/.test(entry.text)) return one('robe', ROBES);
    if (entry.denim) return draw.unit('denim') < .4 ? one('denim color', DENIM) : null;
    if (feet && entry.leather) return entry.special || feet === 'sandals' ? null : one('leather', dressy ? LEATHER.slice(0, 2) : LEATHER);
    if (entry.keepColors) return null;
    if (entry.leather) return one('leather', LEATHER);
    if (slot === 'suit') return legs === 'trousers' ? null : strength(made) > 60 || draw.unit('suit color') < .4 ? one('suit', gender < .5 ? SUITS_HER : SUITS) : null;
    if (feet === 'flats') return one('flats', [LEATHER[0], '#c4b199', '#4a2f2a']);
    // Prints and plain colours as made are a change from the palette, as long as they are quiet.
    if (made && !avoid.some(a => near(a, made)) && strength(made) < (loud ? 30 : 60) && (entry.patterned || draw.unit(`as made ${slot}`) < .3)) return null;
    return loud && QUIET[slot] ? one(`quiet ${slot}`, QUIET[slot]) : palette[slot] ?? null;
  };
  const dressy = chosen.some(c => ['suit', 'gown'].includes(c.entry.legs) || c.entry.slot === 'bottom' && c.entry.level[0] >= 2);

  return chosen.map(({entry, wishes, asMade}) => {
    const {item, slot} = entry, out = {}, regions = item.regions ?? [], areas = regions.filter(r => !DETAIL.test(r.name));
    const set = (region, color) => { if (region && color) out[region.name] = color; };
    const tint = (region, color) => set(region, entry.denim ? denim(color) : clothColor(color));
    const family = r => (areas.length > 1 ? shelf.slotOf(r.name) : null) ?? slot;

    if (colors.length && (BODY_SLOTS.has(slot) || slot === 'outer' || all)) {
      areas.forEach((r, i) => {
        const part = family(r), n = Math.min(colors.length - 1, {bottom: 1, shoes: 2}[part] ?? i);
        // Somebody dressed in green still has ordinary shoes, a white shirt under the jacket.
        if (part === 'shoes' && !all && colors.length < 3) return set(i ? null : r, usual(entry, asMade));
        if (i && !all && part !== 'bottom' && WHOLE.has(slot)) return;
        if (part === 'bottom' && colors.length < 2 && slot === 'bottom') set(r, mix(clothColor(colors[0]), '#101014', all ? .12 : .35));
        else tint(r, colors[n]);
      });
    } else set(areas[0], usual(entry, asMade));
    // A coloured shirt under a suit waits to be asked for.
    const shirt = slot === 'suit' && !asMade && !colors.length ? areas.find(r => ['shirt', 'blouse'].includes(norm(r.name))) : null;
    if (shirt && (strength(shirt.color) > 40 || light(shirt.color) < 120)) set(shirt, one('shirt', WHITE_SHIRTS));

    // What was asked for goes over what the role suggests.
    for (const w of [...wishes.filter(x => x.soft), ...wishes.filter(x => !x.soft)]) {
      const dull = w.made.includes('patterned') && !entry.patterned || w.made.includes('colourful') && !has(entry, 'floral');
      if (dull && !w.colors.length && !entry.keepColors) set(areas[0], one(`vivid ${slot}`, VIVID));
      if (!w.colors.length || w.soft && asMade && slot === 'full') continue;
      if (w.soft && colors.length && BODY_SLOTS.has(slot) && slot !== 'shoes') continue; // "a bride in red"
      // The sweater that comes with a vest, not the vest.
      const named = areas.filter(r => shelf.garment(r.name) === w.garment), own = named.length ? named : areas.filter(r => w.slots.includes(shelf.slotOf(r.name)));
      const others = regions.filter(r => !own.includes(r)).sort((a, b) => areas.includes(b) - areas.includes(a));
      const piece = WHOLE.has(slot) && !w.slots.includes(slot), usable = piece ? own : [...own, ...others];
      if (!usable.length && !w.soft) notes.push({level: 'info', text: `The colour of “${piece ? w.word : item.name}” cannot be changed.`});
      w.colors.forEach((color, i) => tint(usable[i], color));
    }
    // Green cuffs belong to a black hoodie, not to a red one.
    const trim = regions.find(r => r.name === 'trim'), main = out[areas[0]?.name];
    if (trim && !out.trim && main && !entry.special && Math.min(strength(main), strength(trim.color)) > 45) out.trim = mix(main, '#101014', .4);
    return {id: item.id, colors: out};
  });
}

// Which clothes go together. Plain data in, plain data out.

export const SLOTS = [
  ['outfit', 'Outfits', ['full', 'suit']],
  ['dress', 'Dresses', ['dress']],
  ['top', 'Tops', ['top']],
  ['bottom', 'Trousers, skirts', ['bottom']],
  ['outer', 'Jackets, coats', ['outer']],
  ['shoes', 'Shoes', ['shoes']],
  ['head', 'Hats', ['head']],
  ['scarf', 'Scarves', ['scarf']],
  ['face', 'Glasses, masks', ['face']],
  ['neck', 'Around the neck', ['neck']],
  ['hands', 'Gloves', ['hands']],
  ['socks', 'Socks, tights', ['socks']],
  ['under', 'Underwear', ['under']]
];

const COLOURED = /^(?:(?:pale|dark|light|bright) )?(?:brown|red|blue|navy|grey|green|black|white|pink|purple|beige|yellow)(?: leather)? /i;
export const colourOf = (w, region) => w.colors?.[region.name] ?? region.color ?? '#888888';
/** What to call a garment as it is worn: a “White dress shirt” in blue is a “Dress shirt”. */
export function nameOf(w, item) {
  const [region, more] = item.regions ?? [];
  return !region || more || colourOf(w, region) === region.color ? item.name : item.name.replace(COLOURED, '').replace(/^./, c => c.toUpperCase());
}

// Putting on the first takes off the rest.
const REPLACES = {
  full: ['full', 'suit', 'dress', 'top', 'bottom', 'outer', 'shoes', 'socks'],
  suit: ['full', 'suit', 'dress', 'top', 'bottom', 'outer'],
  dress: ['full', 'suit', 'dress', 'top', 'bottom'],
  top: ['full', 'suit', 'dress', 'top'],
  bottom: ['full', 'suit', 'dress', 'bottom'],
  shoes: ['full', 'shoes']
};
// Hats, hoods that are up and headscarves: one at a time.
const onHead = item => item?.slot === 'head' || Boolean(item?.hood);
// A dress with a headscarf that lies over the shoulders and arms: no jacket goes over that.
const wideTop = item => item?.slot === 'dress' && Boolean(item.hood);
const clash = (a, b) => (onHead(a) && onHead(b)) || (a.slot === 'outer' && wideTop(b)) || (wideTop(a) && b?.slot === 'outer');
/** Whether something was made for somebody like this. */
export const fits = (item, gender) => !item.gender || item.gender === 'any' || (item.gender === 'male') === (gender >= .5);

/** Which halves of the body an item covers. Thin layers under the clothes tell by their words. */
function covers(item) {
  if (['full', 'suit', 'dress'].includes(item?.slot)) return ['top', 'bottom'];
  if (item?.shirt) return [item.slot, 'top'];
  if (item?.open) return [];
  if (item?.slot !== 'under') return [item?.slot];
  return [/\b(shorts|briefs|leggings|tights|stockings)\b/i.test([item.name, ...(item.keywords ?? [])].join(' ')) ? 'bottom' : 'top'];
}

/** The plainest of `list`: everyday, and made for this body if possible, but most of all in the style of what it takes the place of. */
function plain(list, gender, last) {
  const score = i => (fits(i, gender) ? 4 : 0) + (last?.style ?? []).filter(s => i.style?.includes(s)).length * 4 + (i.style?.includes('casual') ? 2 : 0) + (i.style?.length === 1 ? 1 : 0);
  return [...list].sort((a, b) => score(b) - score(a))[0];
}

/** Nobody goes without: underwear, or else something plain, covers what would be bare. Men may show the chest, but not in a hoodie. */
export function dressed(wear, all, gender) {
  const items = wear.map(w => all.find(i => i.id === w.id)), covered = new Set(items.flatMap(covers)), open = items.some(i => i?.open);
  const extra = ['bottom', 'top'].filter(half => !covered.has(half) && (half === 'bottom' || gender < .6 || open))
    .map(half => plain(all.filter(i => i.slot === 'under' && covers(i)[0] === half), gender) ?? plain(all.filter(i => i.slot === half), gender));
  const add = extra.filter(Boolean).map(i => ({id: i.id}));
  return add.length ? [...add, ...wear] : wear;
}

export function putOn(wear, item, all, gender) {
  const of = w => all.find(i => i.id === w.id), slotOf = w => of(w)?.slot, gone = REPLACES[item.slot] ?? [item.slot];
  const lost = wear.some(w => ['full', 'suit', 'dress'].includes(slotOf(w)));
  // What was only there so that nobody goes without is not needed under something real.
  const stopgap = w => item.slot !== 'under' && slotOf(w) === 'under' && covers(of(w)).some(half => covers(item).includes(half))
    && dressed(wear.filter(i => i !== w), all, gender).some(i => i.id === w.id);
  const next = wear.filter(w => !gone.includes(slotOf(w)) && !stopgap(w)).flatMap(w => {
    if (!clash(item, of(w))) return [w];
    // A hoodie makes room for a hat, but something else has to take its place.
    const instead = slotOf(w) !== 'outer' && covers(of(w)).some(half => half !== 'head' && half !== 'scarf') && plain(all.filter(i => i.slot === slotOf(w) && !i.hood), gender, of(w));
    return instead ? [{id: instead.id}] : [];
  });
  // Swapping a whole outfit for one half of one needs the other half too.
  const other = {top: 'bottom', bottom: 'top'}[item.slot];
  if (lost && other && !next.some(w => slotOf(w) === other)) {
    const match = plain(all.filter(i => i.slot === other), gender);
    if (match) next.push({id: match.id});
  }
  next.push({id: item.id});
  return dressed(next, all, gender);
}

export function takeOff(wear, id, all, gender) {
  return dressed(wear.filter(w => w.id !== id), all, gender);
}

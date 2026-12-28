// Which clothes go together. Plain data in, plain data out.

export const SLOTS = [
  ['outfit', 'Outfits', ['full', 'suit']],
  ['dress', 'Dresses', ['dress']],
  ['top', 'Tops', ['top']],
  ['bottom', 'Trousers and skirts', ['bottom']],
  ['outer', 'Jackets and coats', ['outer']],
  ['shoes', 'Shoes', ['shoes']],
  ['head', 'Hats and headwear', ['head']],
  ['scarf', 'Scarves', ['scarf']],
  ['face', 'Glasses and masks', ['face']],
  ['neck', 'Neck', ['neck']],
  ['hands', 'Gloves', ['hands']],
  ['socks', 'Socks and tights', ['socks']],
  ['under', 'Underwear', ['under']]
];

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
const fits = (item, gender) => !item.gender || item.gender === 'any' || (item.gender === 'male') === (gender >= .5);

/** Which halves of the body an item covers. Thin layers under the clothes tell by their words. */
function covers(item) {
  if (['full', 'suit', 'dress'].includes(item?.slot)) return ['top', 'bottom'];
  if (item?.slot !== 'under') return [item?.slot];
  return [/\b(shorts|briefs|leggings|tights|stockings)\b/i.test([item.name, ...(item.keywords ?? [])].join(' ')) ? 'bottom' : 'top'];
}

/** The plainest of `list`: everyday, and made for this body if possible. */
function plain(list, gender) {
  const score = i => (fits(i, gender) ? 4 : 0) + (i.style?.includes('casual') ? 2 : 0) + (i.style?.length === 1 ? 1 : 0);
  return [...list].sort((a, b) => score(b) - score(a))[0];
}

/** Nobody goes without: underwear, or else something plain, covers what would be bare. Men may show the chest. */
export function dressed(wear, all, gender) {
  const covered = new Set(wear.flatMap(w => covers(all.find(i => i.id === w.id))));
  const extra = ['bottom', 'top'].filter(half => !covered.has(half) && (half === 'bottom' || gender < .6))
    .map(half => plain(all.filter(i => i.slot === 'under' && covers(i)[0] === half), gender) ?? plain(all.filter(i => i.slot === half), gender));
  const add = extra.filter(Boolean).map(i => ({id: i.id}));
  return add.length ? [...add, ...wear] : wear;
}

export function putOn(wear, item, all, gender) {
  const of = w => all.find(i => i.id === w.id), slotOf = w => of(w)?.slot, gone = REPLACES[item.slot] ?? [item.slot];
  const lost = wear.some(w => ['full', 'suit', 'dress'].includes(slotOf(w)));
  const next = wear.filter(w => !gone.includes(slotOf(w))).flatMap(w => {
    if (!onHead(item) || !onHead(of(w))) return [w];
    // A hoodie makes room for a hat, but something else has to take its place.
    const instead = covers(of(w)).some(half => half !== 'head' && half !== 'scarf') && plain(all.filter(i => i.slot === slotOf(w) && !i.hood), gender);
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

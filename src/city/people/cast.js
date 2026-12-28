// The passers-by: who is baked for the crowd. Adults of all ages, builds and origins in the clothes of a warm coastal town of today.
// Plain garments of one colour are baked light and get their colour from `tints`, one of each list per person on the street.
const TOPS = ['#f3efe6', '#b5453a', '#2f4a6d', '#6f8a63', '#d9a441', '#1f2226', '#c98d94', '#5b7f95', '#7b5a86', '#d8cbb5'], EARTH = ['#e9dfcd', '#8a6f52', '#4c5a4a', '#31363d', '#a35b45', '#74808a'];
const LEGS = ['#2b3a52', '#1f2124', '#6b6459', '#b7a88c', '#4a5b45'], DARK = ['#17181a', '#23283a', '#3a2730', '#2c332c', '#4a4038'];
/** t: what the app's own words make of it; s: seed; top, bottom: colours; walk: this person's own way of walking. */
export const CAST = [
  {t: 'young woman, long brown hair, white t-shirt, jeans, white sneakers', s: 3, top: TOPS},
  {t: 'middle eastern woman, hijab, abaya, flat shoes', s: 4, top: DARK, walk: 'stroll'},
  {t: 'middle eastern woman, 30, hijab, long sleeve shirt, long skirt, flat shoes', s: 21, top: EARTH, bottom: DARK},
  {t: 'black woman, 28, curly hair, summer dress, sandals', s: 12, top: TOPS, walk: 'walk-happy'},
  {t: 'asian woman, 35, black bob hair, blouse, black trousers, black shoes', s: 9, bottom: LEGS},
  {t: 'white woman, 68, grey hair, cardigan, long skirt, flat shoes, glasses', s: 14, bottom: DARK, walk: 'stroll'},
  {t: 'plump woman, 45, red hair, sweater, jeans, ankle boots', s: 17, top: EARTH},
  {t: 'black woman, 40, black pantsuit, flat shoes, braids', s: 22},
  {t: 'athletic woman, 26, ponytail, sport tank top, leggings, running shoes', s: 6, sport: true, top: TOPS, bottom: LEGS},
  {t: 'asian woman, 22, long black hair, hoodie, denim skirt, white sneakers', s: 19, top: TOPS},
  {t: 'white woman, 33, blonde hair, floral dress, sandals', s: 25, walk: 'stroll'},
  {t: 'middle eastern woman, 50, short dark hair, blazer, trousers, black shoes', s: 28, bottom: LEGS},
  {t: 'young man, short brown hair, t-shirt, jeans, sneakers', s: 2, top: TOPS},
  {t: 'middle eastern man, 40, beard, thobe, ghutra, sandals', s: 7, walk: 'stroll'},
  {t: 'black man, 30, short black hair, beard, shirt, chinos, brown shoes', s: 11},
  {t: 'man in a grey suit and tie, short black hair', s: 8},
  {t: 'asian man, 28, black hair, hoodie, black trousers, sneakers', s: 13, top: EARTH, bottom: LEGS},
  {t: 'white man, 70, bald, grey beard, checked shirt, brown trousers, brown shoes, glasses', s: 16, walk: 'stroll'},
  {t: 'heavy man, 48, brown hair, polo shirt, shorts, sneakers', s: 20, bottom: LEGS},
  {t: 'middle eastern man, 25, curly black hair, striped shirt, jeans, white sneakers', s: 23},
  {t: 'black man, 24, t-shirt, shorts, running shoes, short hair', s: 26, sport: true, top: TOPS, bottom: LEGS},
  {t: 'south asian man, 35, moustache, shalwar kameez, sandals', s: 29, walk: 'stroll'},
  {t: 'man, 38, construction worker, high visibility vest, helmet, work boots, beard', s: 31},
  {t: 'white man, 45, sweater, chinos, brown shoes, grey hair', s: 33, top: EARTH},
  {t: 'asian man, 60, short grey hair, navy jacket, trousers, black shoes', s: 35, bottom: LEGS},
  {t: 'young woman, medium skin, leather jacket, black t-shirt, black jeans, sneakers, brown wavy hair', s: 37},
  {t: 'man, 32, dark skin, denim shirt, grey jeans, boots, short hair', s: 39},
  {t: 'nurse woman, 36, brown hair', s: 41},
  {t: 'middle eastern woman, 24, hijab, sweater, jeans, white sneakers', s: 43, top: EARTH},
  {t: 'middle eastern man, 58, short grey beard, thobe, sandals', s: 45, walk: 'stroll'},
  {t: 'black woman, 23, afro, t-shirt, jeans, sneakers', s: 47, top: TOPS},
  {t: 'white man, 27, red hair, beard, checked shirt, jeans, boots', s: 49},
  {t: 'white woman, 29, long black hair, t-shirt, shorts, sandals', s: 51, top: TOPS, bottom: LEGS},
  {t: 'south asian man, 31, black hair, short beard, polo shirt, chinos, sneakers', s: 53, top: EARTH}
];
/** What the clothes of each are like, for passers.js: {sex, walk, words}. */
const KINDS = {sport: /leggings|running shoes/, suit: /suit|blazer/, shirt: /blouse|chinos|trousers/, robe: /abaya|thobe|kameez/, hijab: /hijab/, dress: /dress/, skirt: /skirt/, shorts: /shorts/, sandals: /sandals/, hoodie: /hoodie/, coat: /sweater|cardigan|jacket/, work: /worker|nurse/};
export const LOOKS = CAST.map(({t, walk}) => ({sex: /woman/.test(t) ? 'female' : 'male', walk, words: new Set(Object.entries(KINDS).filter(([, about]) => about.test(t)).map(([word]) => word))}));
const SLOTS = {top: 'top', dress: 'top', full: 'top', bottom: 'bottom', shoes: 'shoes'}, PLAIN = '#f4f1ec';

/** The spec of one member of the cast and which part of the clothes each mesh belongs to. wear: the catalogue of clothes. */
export function castSpec(member, spec, wear) {
  const parts = new Map(), of = id => wear.find(w => w.id === id), list = spec.wear.map(w => {
    const item = of(w.id), slot = SLOTS[item.slot], free = slot && member[slot] && item.regions?.length === 1;
    if (free) { parts.set(item.name, slot); return {...w, colors: {[item.regions[0].name]: PLAIN}}; }
    return w;
  });
  // The engine lines legs under a skirt with cloth of its colour: that has to change with it.
  const slots = [...parts.values()], hanging = slots.includes('bottom') ? 'bottom' : slots.includes('top') && !spec.wear.some(w => of(w.id).slot === 'bottom') ? 'top' : null;
  return {spec: {...spec, wear: list, animation: null, strands: null}, tints: {top: [...parts.values()].includes('top') ? member.top : null, bottom: [...parts.values()].includes('bottom') ? member.bottom : null}, partOf: names => (mesh, kind, material) => (kind === 'skin' ? 'skin' : kind === 'hair' ? 'hair' : /lining.*skirt/i.test(material) ? hanging ?? 'other' : names.get(mesh.name) ?? 'other'), parts};
}

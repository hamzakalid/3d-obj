// What houses are made of: surfaces, windows, signs and the styles that put them together. Data only; house.js builds with it.

/**
 * Layers of the two texture arrays, in the order of public/city/surfaces/surfaces.pak (which names author and licence of each).
 * metres: how much of a wall one picture covers. gain: above 1 the surface is neutral and brought to a mean of white, so that it takes exactly the
 * colour it is given; the others have a colour of their own and are only multiplied, best with something near white.
 * loose, snap: how the picture may be shifted to hide that it repeats: freely, in steps of so many metres, or (0, 0) not at all.
 */
export const SURFACES = [
  ['asphalt_fresh', 1.6, 1, 1, 0], ['asphalt_worn', 2.0, 1, 1, 0], ['slabs_concrete', 1.8, 1, 0, 0.6], ['slabs_mixed', 1.8, 1, 0, 0.3],
  ['slabs_stone', 1.8, 1, 0, 0], ['cobbles', 1.4, 1, 0, 0], ['pavers_promenade', 2.0, 1, 0, 0.2], ['granite', 1.0, 1, 1, 0],
  ['concrete_rough', 2.5, 1, 1, 0], ['concrete_formed', 3.6, 1, 0, 0], ['concrete_smooth', 2.4, 2.381, 1, 0], ['brick_red', 1.32, 1, 0, 0],
  ['brick_dark', 1.55, 1, 0, 0], ['brick_yellow', 1.95, 1, 0, 0], ['brick_painted', 2.1, 1.613, 0, 0], ['plaster_fine', 1.5, 1.429, 1, 0],
  ['plaster_lime', 2.8, 1.667, 1, 0], ['plaster_stained', 3.0, 1.724, 1, 0], ['plaster_old', 3.0, 1, 1, 0], ['sandstone_ashlar', 2.0, 1, 0, 0],
  ['limestone_rough', 2.1, 1, 0, 0], ['stone_cladding', 3.0, 2.222, 0, 0], ['marble', 1.6, 1, 1, 0], ['zellige', 0.72, 1, 0, 0.24],
  ['tiles_turquoise', 1.2, 1, 0, 0.1], ['tiles_white', 1.2, 1.429, 0, 0.15], ['boards_warm', 1.45, 1, 0, 0], ['boards_grey', 1.4, 1, 0, 0],
  ['slats_wood', 1.9, 1, 0, 0], ['corrugated', 2.7, 2.0, 0, 0], ['shutter', 2.7, 2.0, 0, 0], ['metal_brushed', 1.0, 1.818, 0, 0],
  ['metal_painted', 1.5, 1.667, 1, 0], ['roof_tiles_barrel', 3.7, 1, 0, 0], ['roof_tiles_flat', 2.6, 1, 0, 0], ['roof_gravel', 1.6, 1, 1, 0],
  ['grass_lawn', 1.6, 1, 1, 0], ['grass_dry', 1.6, 1, 1, 0], ['earth', 2.0, 1, 1, 0], ['gravel_path', 1.6, 1, 1, 0],
  ['sand_dry', 2.2, 1, 1, 0], ['sand_wet', 2.5, 1, 1, 0], ['rock', 3.0, 1, 1, 0], ['bark', 0.9, 1, 0, 0],
  ['bark_palm', 1.2, 1, 0, 0], ['hedge', 0.9, 1, 1, 0], ['canvas', 0.6, 1.613, 0, 0], ['water', 6.0, 1, 1, 0]
];
export const S = Object.fromEntries(SURFACES.map(([name], i) => [name, i]));
/** Shorter names for what is used in many places. */
Object.assign(S, {
  plaster: S.plaster_fine, render: S.plaster_lime, brick: S.brick_red, ashlar: S.stone_cladding, concrete: S.concrete_smooth, metal: S.metal_painted, tiles: S.roof_tiles_barrel, zinc: S.metal_painted, gravel: S.roof_gravel,
  asphalt: S.asphalt_worn, paving: S.slabs_concrete, wood: S.boards_warm, ceramic: S.corrugated, grass: S.grass_lawn, sand: S.sand_dry, rubble: S.limestone_rough
});
export const isBrick = layer => layer >= S.brick_red && layer <= S.brick_painted;
/** Added to a layer: the picture lies a quarter turned (boards that stand). */
export const TURNED = 64;

export const css = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const linear = v => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);

/** Pictures of rooms (tools/rooms.py), the layers of the third texture array. */
export const ROOMS = ['home0', 'home1', 'home2', 'home3', 'home4', 'home5', 'home6', 'hall', 'office0', 'office1', 'shop0', 'shop1', 'shop2', 'shop3', 'shop4', 'shop5'];

/**
 * Windows. Metres: bay and floor say how much wall one window stands in; w, h, sill: the hole; reveal: how far the glass lies back;
 * arch: rise of a curved top; cols, rows: panes; bar: between panes; frame: around them; deep: of the room; wide: bays that share one room;
 * rooms: [first, how many]; lit: how many are lit in the evening; curtain: how much of the window they take; mirror: coated glass.
 */
const WINDOWS = {
  sash: {bay: 2.7, floor: 3.2, w: 1.15, h: 1.75, sill: .85, reveal: .2, cols: 2, rows: 2, frameColor: '#f1ede4'},
  tall: {bay: 2.8, floor: 3.4, w: 1.2, h: 2.35, sill: .45, reveal: .24, cols: 2, rows: 3, frameColor: '#e9e4d8'},
  french: {bay: 3, floor: 3.4, w: 1.3, h: 2.6, sill: .06, reveal: .24, cols: 2, rows: 3, frameColor: '#ece7db'},
  loft: {bay: 3.4, floor: 3.8, w: 2.35, h: 2.6, sill: .7, reveal: .26, arch: .32, cols: 4, rows: 4, bar: .035, frameColor: '#23282b', deep: 6},
  wide: {bay: 3.6, floor: 3.1, w: 2.5, h: 1.6, sill: .85, reveal: .16, cols: 3, rows: 1, frameColor: '#2b2f33'},
  glazed: {bay: 3.9, floor: 3.05, w: 3.1, h: 2.45, sill: .06, reveal: .16, cols: 3, rows: 1, bar: .06, frameColor: '#33383b', deep: 6},
  slit: {bay: 1.9, floor: 3.3, w: 1.0, h: 2.5, sill: .3, reveal: .28, cols: 1, rows: 1, frameColor: '#2c2a29', wide: 2},
  ribbon: {bay: 3.2, floor: 3.5, w: 3.0, h: 1.9, sill: .85, reveal: .22, cols: 2, rows: 1, frameColor: '#4a4d4f', rooms: [8, 2], lit: .5, deep: 8, mirror: .25},
  curtain: {bay: 1.5, floor: 3.8, w: 1.44, h: 3.0, sill: .74, reveal: .03, cols: 1, rows: 1, bar: .03, frame: .03, frameColor: '#6d7578', rooms: [8, 2], wide: 4, deep: 9, lit: .55, mirror: .5, curtain: .12},
  dark: {bay: 1.35, floor: 3.9, w: 1.29, h: 3.2, sill: .6, reveal: .03, cols: 1, rows: 1, bar: .03, frame: .03, frameColor: '#2a2f33', rooms: [8, 2], wide: 4, deep: 9, lit: .5, mirror: .75, curtain: .1},
  pointed: {bay: 2.6, floor: 3.2, w: .85, h: 1.75, sill: .9, reveal: .34, arch: .45, cols: 2, rows: 3, frameColor: '#5b3f27'},
  small: {bay: 2.9, floor: 3, w: .95, h: 1.3, sill: 1, reveal: .3, cols: 2, rows: 2, frameColor: '#4d6f77'},
  lobby: {bay: 3.2, floor: 4.4, w: 2.9, h: 3.5, sill: .12, reveal: .3, cols: 2, rows: 1, bar: .06, frameColor: '#2a2d2f', rooms: [7, 1], wide: 2, deep: 8, lit: 1, curtain: 0},
  dormer: {bay: 1.3, floor: 1.7, w: 1.1, h: 1.45, sill: .1, reveal: .08, cols: 2, rows: 2, frameColor: '#efe9dd'},
  ...Object.fromEntries([0, 1, 2, 3, 4, 5].map(k => [`shop${k}`, {bay: 4.4, floor: 3.5, w: 4.4, h: 3.4, sill: .02, reveal: .2, cols: 2, rows: 1, bar: .045, frame: .05, frameColor: ['#23282b', '#5c3d27', '#2c4a3e', '#dcdcd8', '#33433a', '#1d2226'][k], rooms: [10 + k, 1], deep: 5, lit: 2, curtain: 0}]))
};
const NAMES = Object.keys(WINDOWS);
export const W = Object.fromEntries(NAMES.map((name, i) => [name, i]));
export const windowOf = name => ({arch: 0, bar: .045, frame: .07, deep: 4.6, wide: 1, rooms: [0, 7], lit: .42, curtain: .5, mirror: 0, ...WINDOWS[name]});

/** The table as numbers for the material: ROW_TEXELS x rows, four floats each. */
export const ROW_TEXELS = 6;
export function windowTable() {
  const data = new Float32Array(NAMES.length * ROW_TEXELS * 4);
  NAMES.forEach((name, i) => {
    const o = windowOf(name), x0 = (o.bay - o.w) / 2;
    data.set([
      o.bay, o.floor, o.reveal, o.deep,
      x0, x0 + o.w, o.sill, o.sill + o.h,
      o.cols, o.rows, o.bar, o.arch,
      ...css(o.frameColor).map(linear), o.frame,
      o.rooms[0], o.rooms[1], o.wide, o.lit,
      o.curtain, o.mirror, name.startsWith('shop') ? 1 : 0, 0
    ], i * ROW_TEXELS * 4);
  });
  return {data, rows: NAMES.length};
}

/** Signs above shops; all names are invented. room: what stands in the shop, see ROOMS. */
export const SIGNS = [
  [0, 'Nora & Sons', 'نورا وأولاده', '#1f2a33', '#f2e9d8'], [1, 'Cafe Marsa', 'مقهى المرسى', '#3b2418', '#f0dcb8'], [2, 'Paper Moon Books', 'مكتبة قمر الورق', '#23463c', '#f3ead6'],
  [3, 'Green Basket', 'السلة الخضراء', '#2f6b3a', '#ffffff'], [4, 'Jasmine Flowers', 'زهور الياسمين', '#f3efe6', '#7a2f4d'], [5, 'Barber Sami', 'حلاق سامي', '#14191d', '#d9b46a'],
  [1, 'Blue Door Coffee', 'قهوة الباب الأزرق', '#1d4e6b', '#f6f1e4'], [0, 'Atelier Lina', 'مشغل لينا', '#e9e2d4', '#2a2521'], [3, 'Daily Bread', 'خبز اليوم', '#c98a2e', '#2b1a0e'],
  [2, 'The Reading Room', 'غرفة القراءة', '#6b2a24', '#f1e3c8'], [1, 'Saffron Kitchen', 'مطبخ الزعفران', '#b3541e', '#fff3df'], [0, 'Tide Clothing', 'ملابس المد', '#e6ecec', '#1f3b4a'],
  [3, 'Harbour Market', 'سوق الميناء', '#1f4a63', '#ffffff'], [5, 'Studio Seven', 'ستوديو سبعة', '#2a2a2c', '#efe9dc'], [4, 'Fig & Olive', 'تين وزيتون', '#4d5b34', '#f4efdf'],
  [1, 'Moka Corner', 'ركن الموكا', '#2b1d17', '#e8b56a'], [3, 'Spice House', 'بيت البهارات', '#7b2f1c', '#f7e3b5'], [0, 'Thread & Needle', 'خيط وإبرة', '#3d3550', '#efe8f4'],
  [2, 'Old Map Shop', 'متجر الخرائط', '#d9c9a3', '#3a2a1a'], [5, 'Smart Cut', 'القصة الأنيقة', '#0f3d3e', '#f2ead9'], [1, 'Sea Breeze Tea', 'شاي نسيم البحر', '#dfe9e6', '#1f5b5e'],
  [3, 'Corner Pantry', 'مؤونة الزاوية', '#f0e6cf', '#8a2f22'], [4, 'Garden Room', 'غرفة الحديقة', '#20382a', '#e9f0dc'], [0, 'Sole Story', 'حكاية حذاء', '#8f3a2c', '#fdf1e2'],
  [2, 'Lantern Books', 'كتب الفانوس', '#2b3a55', '#f3dfae'], [1, 'Cardamom Cafe', 'مقهى الهيل', '#46543a', '#f5ecd2'], [3, 'Orchard Stand', 'دكان البستان', '#e8e2d0', '#3d6136'], [0, 'Loom & Linen', 'نول وكتان', '#cfc4ae', '#4a3428'],
  [5, 'The Quiet Mirror', 'المرآة الهادئة', '#5a2f3f', '#f4e4d8'], [4, 'Petal Post', 'بريد الورد', '#dcc3bd', '#5b2c35'], [1, 'Terrace Nine', 'الشرفة التاسعة', '#2f3f44', '#f0c987'], [3, 'Olive Barrel', 'برميل الزيتون', '#6d6a3a', '#fbf4dc']
];

const WHITE = [1, 1, 1], of = (surface, ...hex) => (hex.length ? hex.map(h => [surface, css(h)]) : [[surface, WHITE]]);
/**
 * Styles of houses. wall: [surface, colour] of which one is picked; trim, base: [surface, colour]; window: rows of WINDOWS for upper floors, `every` for
 * special ones; roof: flat, terrace, mansard, hip; balcony: {rail, deep, wide, on(floor, bay, floors, bays)}.
 */
export const STYLES = {
  parisian: {window: 'tall', wall: of(S.stone_cladding, '#e6d9bd', '#dfcfae', '#e9dfc9', '#d8cbb4'), trim: [S.plaster_fine, css('#ece2cc')], base: [S.stone_cladding, css('#cfc0a0')], roof: 'mansard', course: [.18, .12], surround: .16, cornice: 'classic',
    balcony: {rail: 1, deep: .55, wide: 'row', window: 'french', on: (j, i, n) => j === 1 || j === n - 1}},
  loft: {window: 'loft', wall: [...of(S.brick_red, '#ffffff', '#fff3ee'), ...of(S.brick_dark, '#fff4ea')], trim: [S.concrete_smooth, css('#cfc3ac')], base: [S.brick_dark, css('#efe4dc')], roof: 'flat', course: [.22, .08], cornice: 'corbel', pilasters: .55, tank: true},
  stucco: {window: 'sash', wall: [...of(S.plaster_lime, '#e8c39a', '#e6b08c', '#edd9a8'), ...of(S.plaster_stained, '#d9c7b0', '#dba98f', '#e9d6b4')], trim: [S.plaster_fine, css('#f1ebde')], base: [S.concrete_smooth, css('#b9aa94')], roof: 'hip', shutters: ['#4f6b5c', '#3e6270', '#7a4a36'], surround: .12, cornice: 'simple',
    balcony: {rail: 1, deep: .9, wide: 1, window: 'french', on: (j, i, n, m) => (i + j) % 3 === 1 && i > 0 && i < m - 1}},
  slab: {window: 'ribbon', wall: [...of(S.concrete_formed, '#ffffff', '#fffaf2'), ...of(S.concrete_smooth, '#d8d2c4')], trim: [S.concrete_smooth, css('#c4bfb5')], base: [S.granite, css('#cfccc8')], roof: 'flat', cornice: 'none', fins: .28},
  balconies: {window: 'wide', wall: of(S.plaster_fine, '#eeeae1', '#e9e3d6', '#dfe2e0'), trim: [S.metal_painted, css('#4a4f52')], base: [S.stone_cladding, css('#a39d94')], roof: 'flat', cornice: 'thin',
    balcony: {rail: 3, deep: 1.5, wide: 1, window: 'glazed', on: (j, i) => i % 3 !== 2}},
  terracotta: {window: 'slit', wall: of(S.corrugated, '#c0704f', '#b9835f', '#cbb093'), trim: [S.metal_painted, css('#3a3836')], base: [S.granite, css('#a9a4a0')], roof: 'flat', cornice: 'thin', stagger: true},
  deco: {window: 'tall', wall: [...of(S.plaster_stained, '#e4dccb', '#dcd2bd'), ...of(S.stone_cladding, '#e0d6c2')], trim: [S.plaster_fine, css('#c9b48c')], base: [S.granite, css('#a39c96')], roof: 'flat', cornice: 'step', pilasters: .7, spandrel: css('#a8926a')},
  townhouse: {window: 'sash', wall: [...of(S.brick_red), ...of(S.brick_yellow), ...of(S.brick_painted, '#d8cbb6', '#c5cfcb'), ...of(S.brick_dark, '#ffffff')], trim: [S.plaster_fine, css('#e6dfd0')], base: [S.stone_cladding, css('#cfc6b4')], roof: 'flat', surround: .1, cornice: 'classic', stoop: true, course: [.14, .07]},
  render: {window: 'wide', wall: [...of(S.plaster_fine, '#eae4d8', '#d9d3c7', '#e7d6bd'), ...of(S.plaster_stained, '#c9d0cf')], trim: [S.metal_painted, css('#33383b')], base: [S.concrete_formed, WHITE], roof: 'flat', cornice: 'thin',
    balcony: {rail: 2, deep: 1.2, wide: 1, window: 'glazed', on: (j, i, n, m) => i === 1 || i === m - 2}},
  oldtown: {window: 'pointed', wall: [...of(S.limestone_rough, '#ffffff', '#fff6e8'), ...of(S.sandstone_ashlar, '#ffffff', '#fff4e2'), ...of(S.plaster_lime, '#e3cda2', '#d9bf92', '#e8d9b8')], trim: [S.boards_warm, css('#c9b09a')], base: [S.limestone_rough, css('#ece4d8')], roof: 'terrace', cornice: 'crenel', oriel: true, awning: .9},
  fisher: {window: 'small', wall: [...of(S.plaster_lime, '#efeae0', '#e9e2d2', '#e3d2b4'), ...of(S.plaster_stained, '#dfe6e6', '#d9e2de')], trim: [S.plaster_fine, css('#7fa3ad')], base: [S.limestone_rough, css('#f4ede2')], roof: 'terrace', cornice: 'simple', shutters: ['#3f7f92', '#5b8f76', '#3b5f8a']},
  villa: {window: 'wide', wall: [...of(S.plaster_fine, '#ece6da', '#e6dccb', '#dccfc0'), ...of(S.plaster_stained, '#e8dcc4')], trim: [S.boards_warm, css('#e0cbb5')], base: [S.limestone_rough, css('#ded6ca')], roof: 'hip', cornice: 'simple', free: true},
  tower: {window: 'curtain', wall: of(S.metal_painted, '#aab4b8', '#98a4a8', '#b8b4ac'), trim: [S.metal_painted, css('#c4cacc')], base: [S.granite, css('#d8d4d0')], roof: 'flat', cornice: 'none', fins: .22, glass: true},
  darktower: {window: 'dark', wall: of(S.metal_painted, '#4a5257', '#3a4045', '#5b5650'), trim: [S.metal_painted, css('#8d8a84')], base: [S.granite, css('#8f8c8a')], roof: 'flat', cornice: 'none', fins: .14, glass: true}
};

/** Which styles stand in which quarter; the more often, the more common. */
export const QUARTER_STYLES = {
  centre: ['parisian', 'loft', 'stucco', 'deco', 'townhouse', 'terracotta', 'render', 'parisian'],
  flats: ['balconies', 'render', 'terracotta', 'slab', 'deco'],
  seafront: ['balconies', 'render', 'balconies', 'deco'],
  terrace: ['townhouse', 'stucco', 'fisher', 'townhouse', 'loft'],
  offices: ['slab', 'terracotta', 'tower', 'slab'],
  old: ['oldtown', 'fisher', 'oldtown'],
  houses: ['villa', 'stucco', 'villa'],
  towers: ['tower', 'darktower', 'tower', 'slab']
};

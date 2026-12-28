// Colour words and what each one looks like on cloth, hair, eyes and skin.
import {clamp} from './random.js';

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const hex = c => '#' + c.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
const saturate = (color, by) => {
  const c = rgb(color), grey = (c[0] + c[1] + c[2]) / 3;
  return hex(c.map(v => grey + (v - grey) * by));
};

// Natural skin from the lightest to the darkest; a tone is a position along this list. A little more colourful than faces
// were measured to be (Xiao et al. 2017: a* 11 to 12, b* 14 to 18 on cheeks), as the paper around them takes some away; much more looks orange.
const RAMP = ['#f1d4c3', '#e9c3ad', '#e0b49b', '#d1a387', '#bd8d6f', '#a77859', '#8b6144', '#6f4c35', '#543828', '#3d281d'];
const DARKEST = RAMP.length - 1;

/** 0 for dark skin to 1 for fair: light eyes and light hair nearly always come with it. */
export function fairness(color) {
  const [r, g, b] = rgb(color);
  return clamp(((.3 * r + .6 * g + .1 * b) / 255 - .47) / .2, 0, 1);
}

/** The fairest skins have little colour of their own, so an undertone changes them less. */
const tinge = tone => .55 + .15 * Math.min(3, tone);

/** tone 0 (lightest) .. 9 (darkest); undertone -1 (rosy) .. 1 (golden). */
export function skinColor(tone, undertone = 0) {
  const t = clamp(tone, 0, DARKEST), i = Math.min(DARKEST - 1, Math.floor(t));
  const c = rgb(mix(RAMP[i], RAMP[i + 1], t - i)), by = undertone * tinge(t);
  return hex([c[0], c[1] * (1 + by * .025), c[2] * (1 - by * .06)]);
}

/** {tone, undertone} of a skin colour; the way back from skinColor. */
export function toneOf(color) {
  const [r, , b] = rgb(color), i = RAMP.findIndex(c => rgb(c)[0] <= r), at = i < 0 ? DARKEST : Math.max(1, i), [high, low] = [rgb(RAMP[at - 1]), rgb(RAMP[at])];
  const t = clamp((high[0] - r) / (high[0] - low[0]), 0, 1);
  return {tone: at - 1 + t, undertone: (1 - b / (high[2] + (low[2] - high[2]) * t)) / .06 / tinge(at - 1 + t)};
}

export const TONES = {
  porcelain: 0, ivory: .4, alabaster: .1, pale: .4, white: .9, fair: 1, light: 1.7, peach: 1.8, rosy: 1.3, pink: 1.2,
  beige: 2.4, sand: 2.8, yellow: 2.4, wheat: 3.4, golden: 3.6, honey: 4, medium: 4, olive: 3.7, tan: 4.7, bronze: 5.2,
  caramel: 5.2, almond: 4.8, copper: 5.6, brown: 5.9, chestnut: 6.3, coffee: 6.6, mocha: 6.5, chocolate: 7,
  dark: 7.2, 'light brown': 4.7, 'dark brown': 7.1, mahogany: 7.2, deep: 7.8, black: 8, ebony: 8.6, 'jet black': 9
};

// Where skin tones lie in each group: mean and spread. Wide on purpose; the ranges overlap.
export const TONE_RANGE = {
  white: [1.4, .9], middle_eastern: [3.4, 1.2], asian: [2.9, 1.2], black: [6.7, 1.1]
};

// cloth, hair, eyes. A missing hair or eye entry means the word is not used for them.
const TABLE = {
  black: ['#1d1d20', '#17110e', 'brown'],
  'jet black': ['#111113', '#0d0a09'],
  charcoal: ['#3a3c42', '#37342f'],
  grey: ['#84878c', '#96918b', 'grey'],
  silver: ['#b9bdc4', '#c3c0bb', 'grey'],
  'salt and pepper': [null, '#6f6a65'],
  white: ['#f2f0ea', '#e6e2dc'],
  cream: ['#ede3cc'], ivory: ['#efe8d8'], beige: ['#d6c5a5'], sand: ['#cdb893', '#b8966a'], khaki: ['#a99a6c'],
  camel: ['#bd9364'], tan: ['#c09a6e', '#a47a50'],
  brown: ['#6a4830', '#4b2f1f', 'brown'],
  'light brown': ['#9a7350', '#80593a', 'brown'],
  'dark brown': ['#3f2a1d', '#2c1b13', 'brown'],
  chocolate: ['#4a2e20', '#38221a', 'brown'], coffee: ['#54382a', '#3a251b', 'brown'], mocha: ['#6d4c3b', '#4a3226'],
  caramel: ['#a56a38', '#96663a', 'amber'], honey: ['#c98f3c', '#b6874c', 'amber'], hazel: ['#8b6a3e', null, 'hazel'],
  chestnut: ['#6f3f28', '#5a3222', 'brown'], mahogany: ['#5a2a22', '#47211a'], auburn: ['#7b3a25', '#6b2e1c'],
  bronze: ['#8a6237', '#7a5231'], copper: ['#a75a33', '#9b4c25'], rust: ['#9c4a28', '#90431f'],
  blonde: [null, '#c6a064'], 'dirty blonde': [null, '#9a7a50'], 'dark blonde': [null, '#97774c'], 'light blonde': [null, '#dcc08c'],
  platinum: ['#dedad0', '#e6dcc6'], 'strawberry blonde': [null, '#c98a58'], ginger: [null, '#94512c'],
  red: ['#b0232c', '#7f3420'], 'dark red': ['#74151e', '#64231a'], maroon: ['#641f28', '#5a1f1f'],
  burgundy: ['#66202f', '#5a1c26'], wine: ['#611c30', '#571b28'], crimson: ['#a3182c', '#8f1e22'],
  scarlet: ['#c4291f', '#a52a1a'], terracotta: ['#b4603f'], coral: ['#e27a62', '#dd7a5e'], salmon: ['#e59680', '#dd8f78'],
  orange: ['#d5692a', '#c8581e'], peach: ['#edb691', '#e2a57e'], yellow: ['#dfb83c', '#dcc063', 'amber'],
  mustard: ['#bf922e'], gold: ['#c0963c', '#c49a52', 'amber'], amber: ['#c17f2a', '#a96a2c', 'amber'],
  green: ['#2f744a', '#3b7a52', 'green'], 'dark green': ['#1f4a33', '#24503a', 'green'],
  'light green': ['#92bd8c', '#8fb98a', 'green'], olive: ['#666739', null, 'green'], lime: ['#9cc23c', '#94b83e', 'green'],
  mint: ['#a9d7c0', '#9fd0b8', 'green'], emerald: ['#1c7757', '#1f7557', 'green'], sage: ['#93a088', null, 'green'],
  teal: ['#1f6b6d', '#236c70', 'blue'], turquoise: ['#2fa5a4', '#2f9f9f', 'blue'], cyan: ['#3fb4cb', '#40adc4', 'blue'],
  blue: ['#2c5a9d', '#2c4f8a', 'blue'], 'dark blue': ['#1f2f55', '#1f2d52', 'blue'], 'light blue': ['#93b9dc', '#86aed4', 'blue'],
  navy: ['#1f2a44', '#1d2743', 'blue'], 'royal blue': ['#2746a6', '#2844a0', 'blue'], indigo: ['#36397c', '#363878', 'blue'],
  purple: ['#66408f', '#5e3c84'], violet: ['#7650a8', '#6d4a9c'], lavender: ['#b8a8d6', '#b0a0ce'], lilac: ['#c3a9cf', '#bba2c8'],
  plum: ['#5b2d50', '#532a4a'], magenta: ['#b0307c', '#a42d74'], pink: ['#df8daa', '#d9809f'],
  'hot pink': ['#d8407f', '#d03e7a'], rose: ['#c96a7c', '#c06576']
};
export const COLORS = Object.fromEntries(Object.entries(TABLE).map(([name, [cloth, hair, eyes]]) => [name, {name, cloth, hair, eyes}]));

/** "Mustard yellow" is mustard and "emerald green" is emerald. */
const FAMILIES = {
  red: 'burgundy wine maroon crimson scarlet rust coral', pink: 'salmon coral rose peach magenta', green: 'emerald sage olive lime mint teal', blue: 'teal turquoise navy cyan indigo', yellow: 'mustard gold',
  grey: 'charcoal silver', gray: 'charcoal silver', brown: 'chocolate coffee mocha caramel chestnut camel tan mahogany bronze copper honey auburn', orange: 'rust terracotta copper peach', purple: 'plum violet lavender lilac magenta', beige: 'sand camel cream'
};
export const COLOR_ALIASES = {
  ...Object.fromEntries(Object.entries(FAMILIES).flatMap(([family, names]) => names.split(' ').map(name => [`${name} ${family}`, name]))), 'burnt orange': 'rust', 'slate grey': 'charcoal',
  gray: 'grey', greyish: 'grey', blond: 'blonde', golden: 'gold', orangey: 'orange',
  'off white': 'cream', 'navy blue': 'navy', 'sky blue': 'light blue', 'baby blue': 'light blue', 'midnight blue': 'navy',
  'royal': 'royal blue', aqua: 'turquoise', fuchsia: 'magenta', 'olive green': 'olive', 'forest green': 'dark green',
  'army green': 'olive', 'bottle green': 'dark green', 'lime green': 'lime', 'mint green': 'mint', 'blood red': 'dark red',
  'wine red': 'wine', raven: 'jet black', 'pitch black': 'jet black', 'platinum blonde': 'platinum',
  'golden blonde': 'gold', 'golden brown': 'caramel', 'reddish brown': 'auburn', 'blue green': 'turquoise',
  'salt pepper': 'salt and pepper', violette: 'violet', ebony: 'jet black', almond: 'light brown', 'dirty blond': 'dirty blonde',
  'strawberry blond': 'strawberry blonde', 'platinum blond': 'platinum', 'dark blond': 'dark blonde',
  'dark gray': 'charcoal', 'dark grey': 'charcoal', 'bubblegum pink': 'pink', 'neon pink': 'hot pink', burgundi: 'burgundy', bordeaux: 'burgundy',
  'electric blue': 'royal blue', 'cobalt blue': 'royal blue', 'powder blue': 'light blue', 'ice blue': 'light blue', 'baby pink': 'pink', 'dusty pink': 'rose', 'brick red': 'rust', mauve: 'lilac',
  'cream white': 'cream', champagne: 'cream', taupe: 'beige', 'ash blonde': 'dark blonde', 'honey blonde': 'honey', 'sandy blonde': 'dark blonde'
};

const SHADES = {
  dark: c => mix(c, '#0c0a0c', .45), deep: c => mix(c, '#0c0a0c', .3), light: c => mix(c, '#ffffff', .42),
  pale: c => mix(saturate(c, .75), '#ffffff', .5), pastel: c => mix(saturate(c, .9), '#ffffff', .55),
  bright: c => saturate(c, 1.3), neon: c => mix(saturate(c, 2), '#ffffff', .12)
};

/** The colour entry for a name with shade words in front of it. */
export function shaded(color, shade) {
  const known = COLORS[`${shade} ${color.name}`];
  if (known) return known;
  const change = SHADES[shade];
  // Hair takes shades more softly than cloth: dark blond is still blond.
  return {
    name: `${shade} ${color.name}`, eyes: color.eyes,
    cloth: color.cloth && change(color.cloth), hair: color.hair && mix(color.hair, change(color.hair), .7)
  };
}

export const customColor = code => {
  const c = code.length === 4 ? '#' + [...code.slice(1)].map(x => x + x).join('') : code;
  return {name: c, cloth: c, hair: c, custom: true};
};

export const DENIM = ['#3e5a7d', '#55708f', '#2a3a55', '#6d86a1'];
export const LEATHER = ['#1d1a18', '#33251c', '#4f3727', '#6a4a32'];

// Outfits in colours that sit well together; every garment falls back on one of these.
// No top, dress or robe in the browns and pinks of skin: from afar its wearer would look undressed.
export const PALETTES = [
  {top: '#ece7dc', bottom: '#2f3d54', outer: '#6b5138', shoes: '#efece6', dress: '#7c3440'},
  {top: '#8fa3b5', bottom: '#38393f', outer: '#23262d', shoes: '#2b2a2c', dress: '#34506e'},
  {top: '#55624d', bottom: '#c2ab84', outer: '#3f4338', shoes: '#d9d4ca', dress: '#5a6b52'},
  {top: '#97373b', bottom: '#33415a', outer: '#4c3a30', shoes: '#e8e4dc', dress: '#8f3040'},
  {top: '#f1efea', bottom: '#4a4d54', outer: '#7d8288', shoes: '#26262a', dress: '#48505e'},
  {top: '#2f3b52', bottom: '#b8a98c', outer: '#59616d', shoes: '#ebe8e1', dress: '#2f3b52'},
  {top: '#a87f8c', bottom: '#5b4a45', outer: '#8b6d5e', shoes: '#d9cfc2', dress: '#a86f8c'},
  {top: '#7a8f86', bottom: '#2b2e36', outer: '#38424a', shoes: '#efece6', dress: '#3f6663'},
  {top: '#5f5160', bottom: '#3a3c46', outer: '#2c2933', shoes: '#33302f', dress: '#5f4460'},
  {top: '#c29a4b', bottom: '#38506b', outer: '#4d5643', shoes: '#f0ede7', dress: '#b98d3e'},
  {top: '#2b2d33', bottom: '#5c6068', outer: '#3b4048', shoes: '#e4e1da', dress: '#2b2d33'},
  {top: '#a9b4bd', bottom: '#2f3340', outer: '#4a5563', shoes: '#c9c7c2', dress: '#7f93a6'}
];
/** The same for the office, for an evening out and for the gym. */
export const SMART = [
  {top: '#f2f0ea', bottom: '#2a2d35', outer: '#23293a', dress: '#23293a'}, {top: '#cfdbe8', bottom: '#26304a', outer: '#2b2d33', dress: '#5f2530'},
  {top: '#e6e3dd', bottom: '#4a4d54', outer: '#3b4048', dress: '#2c4a3c'}, {top: '#dde2e6', bottom: '#8c8371', outer: '#26304a', dress: '#1f1f23'}
];
export const SPORTY = [
  {top: '#e9e8e4', bottom: '#23252b', outer: '#2b3350', shoes: '#e9e7e2'}, {top: '#26304a', bottom: '#1f2126', outer: '#3b4048', shoes: '#d9d8d4'},
  {top: '#8a9096', bottom: '#232b40', outer: '#23262d', shoes: '#e9e7e2'}, {top: '#8d2f33', bottom: '#23252b', outer: '#23252b', shoes: '#efece6'},
  {top: '#2b5f63', bottom: '#26282e', outer: '#26304a', shoes: '#c9c9c6'}, {top: '#26282d', bottom: '#4a4e55', outer: '#5b6068', shoes: '#2b2a2c'}
];
/** Quiet company for a garment in a strong colour. */
export const QUIET = {top: ['#f1efea', '#2b2d33', '#8b8f94', '#e5dfd2'], bottom: ['#2b2e36', '#33415a', '#4a4d54', '#b8a98c'], outer: ['#2b2d33', '#59616d', '#6b5b4c'], shoes: ['#efece6', '#26262a', '#c9c7c2'], dress: ['#2b2d33', '#48505e']};
export const SUITS = ['#25272d', '#1f2a44', '#5a5e66', '#3a3f4a'];
export const SUITS_HER = [...SUITS, '#5f2530', '#cfc4b0', '#2c4a3c'];
export const ROBES = ['#2f3c5e', '#6b2633', '#5e6f5f', '#3d3e46', '#553a52', '#5a6a7a', '#3f5f5c'];

// What a photo shows, in the words somebody would have typed: they stand in the box, choose the clothes, and name the person.

import {nearestBeard} from '../lib/beard-map.js';

const HAIR = [['black', '#17120f'], ['dark brown', '#2e2018'], ['brown', '#54382a'], ['light brown', '#80603f'], ['blond', '#c4a068'], ['red', '#8f4022'], ['grey', '#8f8a85'], ['white', '#d8d4cf']];
const CLOTH = [['white', '#f0ede6'], ['black', '#201f1f'], ['grey', '#85868a'], ['navy', '#232c46'], ['blue', '#3161a5'], ['light blue', '#9cc0de'], ['red', '#c02c30'], ['maroon', '#662430'], ['pink', '#ea9db2'], ['orange', '#dd7a33'], ['yellow', '#e9c04a'],
  ['beige', '#d3c3a4'], ['brown', '#68482f'], ['green', '#33754a'], ['olive', '#6a6a3c'], ['purple', '#694488'], ['teal', '#2f7f82']];

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const linear = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
/** Oklab. */
function lab(hex) {
  const [r, g, b] = rgb(hex).map(linear), l = Math.cbrt(.4122 * r + .5363 * g + .0514 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b);
  return [.2105 * l + .7936 * m - .0041 * s, 1.978 * l - 2.4286 * m + .4506 * s, .0259 * l + .7828 * m - .8087 * s];
}
const nearest = (names, hex) => { const [L, a, b] = lab(hex); return names.map(([name, h]) => { const [M, c, d] = lab(h); return [name, (L - M) ** 2 + 3 * (a - c) ** 2 + 3 * (b - d) ** 2]; }).sort((x, y) => x[1] - y[1])[0][0]; };
export const hairName = hex => nearest(HAIR, hex);
export const clothName = hex => nearest(CLOTH, hex);

/** got: from PhotoReader.build(); about: {gender, age}; styles: the hair of the catalogue. */
export function photoWords(got, {gender, age}, styles) {
  const {hair, beard, eyes, covered, glasses, top} = got, style = styles.find(s => s.id === hair.ids[0]), words = [`${gender ? 'man' : 'woman'}, ${age}`];
  if (covered?.scarf) words.push(gender ? `${covered.colour && /red|pink|maroon|orange/.test(clothName(covered.colour)) ? 'red' : 'white'} shemagh` : `${covered.colour ? `${clothName(covered.colour)} ` : ''}hijab`);
  else if (covered) words.push(`${covered.colour ? `${clothName(covered.colour)} ` : ''}${covered.thing ? 'cap' : 'beanie'}`);
  else if (!style) words.push('bald');
  else words.push(`${style.length === 'buzz' ? '' : `${style.length} `}${style.texture === 'straight' ? '' : `${style.texture} `}${hair.colour ? `${hairName(hair.colour)} ` : ''}${style.length === 'buzz' ? 'buzz cut' : 'hair'}`);
  if (beard) words.push(styles.find(s => s.id === nearestBeard(beard).like[0])?.name.toLowerCase() ?? 'beard');
  words.push(`${eyes} eyes`);
  if (glasses) words.push(glasses.dark ? 'sunglasses' : 'glasses');
  if (top) words.push(`${clothName(top)} t-shirt`);
  return words.join(', ');
}

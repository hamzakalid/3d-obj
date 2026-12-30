// Where facial hair grows, on the sheet of the head (0 .. 1 to the right and down, the mouth near the middle), and the styles made of it.
// Shared by the people who grow it (engine/beard.js), the skin below it and the photos it is read from. No three.js here.

/** The part of the sheet that a map of somebody's own beard covers: {left, top, wide, high, cols, rows}. */
export const FIELD = {left: .16, top: .24, wide: .68, high: .6, cols: 102, rows: 90};
export const PARTS = ['lip', 'chin', 'jaw', 'cheeks', 'neck'];

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The value at x of a line through points [x, y]. */
const along = (line, x) => {
  let i = 1;
  while (i < line.length - 1 && line[i][0] < x) i++;
  const [[a, p], [b, q]] = [line[i - 1], line[i]], t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return p + (q - p) * t;
};
// By how far from the middle of the face: how high a kept beard reaches, how high hair may grow on the cheeks, where the jaw ends and the neck.
const UPPER = [[0, .488], [.03, .486], [.055, .478], [.085, .492], [.115, .508], [.17, .478], [.205, .43], [.222, .3], [.29, .285]];
const HIGHEST = [[0, .488], [.055, .478], [.075, .47], [.12, .43], [.2, .38], [.222, .3], [.29, .275]];
const LOWER = [[0, .712], [.08, .7], [.15, .672], [.2, .632], [.235, .575], [.27, .49], [.285, .44]];
const LOWEST = [[0, .8], [.12, .79], [.2, .75], [.25, .66], [.285, .5]];
const OUTER = [[.27, .262], [.45, .285], [.52, .275], [.6, .24], [.7, .19], [.8, .16]]; // by height: how far to the side

/** How much hair there may be of each of PARTS at a place of the sheet, 0 .. 1. Writes into `out` and returns it. */
export function partsAt(u, v, out = [0, 0, 0, 0, 0]) {
  const x = Math.abs(u - .5), upper = along(UPPER, x), lower = along(LOWER, x), side = 1 - smooth(-.012, .008, x - along(OUTER, v));
  const mouth = Math.hypot((u - .5) / .061, (v - .5285) / .0215); // the lips
  const free = smooth(.88, 1.1, mouth) * side * smooth(.275, .37, v + (x < .2 ? .2 : 0)), // thinner towards the hair in front of the ears
     kept = smooth(-.014, .02, v - upper) * (1 - smooth(-.014, .018, v - lower)) * free;
  // The moustache reaches down beside the mouth, where the beard meets it.
  const lip = (1 - smooth(.086, .104, x)) * (1 - smooth(.52, .545, v)), chin = (1 - smooth(.066, .1, x)) * smooth(.53, .552, v);
  out[0] = kept * lip;
  out[1] = kept * chin * (1 - lip);
  out[2] = kept * (1 - lip) * (1 - chin);
  out[3] = free * smooth(-.01, .02, v - along(HIGHEST, x)) * (1 - smooth(-.014, .02, v - upper)) * smooth(.06, .09, x);
  out[4] = free * smooth(-.012, .014, v - lower) * (1 - smooth(-.05, .01, v - along(LOWEST, x)));
  return out;
}

/** Everybody's beard, before they say otherwise. Lengths in millimetres, the others 0 .. 1. */
export const BEARD = {lip: 0, chin: 0, jaw: 0, cheeks: 0, neck: 0, length: 6, lip_length: 6, curl: .25, grey: 0, color: '#241c17'};
export const LIMITS = {length: [.4, 90], lip_length: [.4, 40]};

/** Beards to start from. `like`: the ids of the usual meshes that look most like it, for files and for whoever does not want single hairs. */
export const BEARDS = [
  {id: 'stubble', name: 'Stubble', like: ['stubble'], lip: .75, chin: .85, jaw: .7, cheeks: .06, neck: .4, length: 1.1, lip_length: 1.1, curl: .1},
  {id: 'short', name: 'Short', like: ['short-beard'], lip: .95, chin: 1, jaw: .95, cheeks: .05, neck: .3, length: 7, lip_length: 6, curl: .25},
  {id: 'full', name: 'Full', like: ['full-beard'], lip: 1, chin: 1, jaw: 1, cheeks: .12, neck: .5, length: 20, lip_length: 10, curl: .35},
  {id: 'long', name: 'Long', like: ['long-beard'], lip: 1, chin: 1, jaw: 1, cheeks: .15, neck: .5, length: 62, lip_length: 14, curl: .4},
  {id: 'goatee', name: 'Goatee', like: ['goatee'], lip: 0, chin: 1, jaw: 0, cheeks: 0, neck: .1, length: 10, lip_length: 6, curl: .25},
  {id: 'circle', name: 'Goatee and moustache', like: ['circle-beard'], lip: 1, chin: 1, jaw: 0, cheeks: 0, neck: .1, length: 8, lip_length: 7, curl: .25},
  {id: 'moustache', name: 'Moustache', like: ['moustache'], lip: 1, chin: 0, jaw: 0, cheeks: 0, neck: 0, length: 1, lip_length: 9, curl: .15},
  {id: 'long-moustache', name: 'Long moustache', like: ['long-moustache'], lip: 1, chin: 0, jaw: 0, cheeks: 0, neck: 0, length: 1, lip_length: 24, curl: .3}
];
const KEYS = ['lip', 'chin', 'jaw', 'cheeks', 'neck'];

export const grows = beard => Boolean(beard) && KEYS.some(k => beard[k] > .02);

/** The one of BEARDS that is most like `beard`, or null for a shaved face. */
export function nearestBeard(beard) {
  if (!grows(beard)) return null;
  const weights = {lip: 1, chin: 1, jaw: 1, cheeks: .2, neck: .2}, log = v => Math.log(Math.max(.4, v));
  const far = b => KEYS.reduce((s, k) => s + weights[k] * ((b[k] ?? 0) - (beard[k] ?? 0)) ** 2, 0) + (Math.max(b.chin, b.jaw) > .1 ? .05 * (log(b.length) - log(beard.length ?? 6)) ** 2 : 0) + (b.lip > .1 ? .03 * (log(b.lip_length) - log(beard.lip_length ?? 6)) ** 2 : 0);
  return BEARDS.reduce((a, b) => (far(b) < far(a) ? b : a));
}

/** (u, v) => how densely hair grows there, 0 .. 1. own: {map, ...parts}, what a photo showed; what is asked for beyond that is added by PARTS, and what is less is thinned out. */
export function densityOf(beard, own = null) {
  const parts = [0, 0, 0, 0, 0], {left, top, wide, high, cols, rows} = FIELD, asked = KEYS.map(k => beard[k] ?? 0);
  if (!own) return (u, v) => { partsAt(u, v, parts); let sum = 0; for (let k = 0; k < 5; k++) sum += parts[k] * asked[k]; return Math.min(1, sum); };
  const had = KEYS.map(k => own[k] ?? 0), {map} = own;
  return (u, v) => {
    partsAt(u, v, parts);
    const x = Math.min(cols - 1.001, Math.max(0, (u - left) / wide * cols - .5)), y = Math.min(rows - 1.001, Math.max(0, (v - top) / high * rows - .5)), i = x | 0, j = y | 0, a = x - i, b = y - j, o = j * cols + i;
    const seen = ((map[o] * (1 - a) + map[o + 1] * a) * (1 - b) + (map[o + cols] * (1 - a) + map[o + cols + 1] * a) * b) / 255;
    let share = 0, all = 0, more = 0;
    for (let k = 0; k < 5; k++) {
      all += parts[k];
      share += parts[k] * (asked[k] >= had[k] ? 1 : asked[k] / had[k]);
      if (asked[k] > had[k]) more += parts[k] * (asked[k] - had[k]) / (1 - had[k] + 1e-6);
    }
    const kept = all > .01 ? share / all : 1;
    return Math.min(1, seen * kept + (1 - seen) * Math.min(1, more));
  };
}

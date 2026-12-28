// Human skin colour from melanin and blood, after Google's Hueman (https://github.com/google/hueman,
// Copyright 2026 Google LLC, Apache-2.0), itself a fit of Donner & Jensen (2006), "A Spectral BSSRDF
// for Shading Human Skin". This is our own short evaluator of its published coefficients.

// For red, green and blue: nine polynomials in melanin (highest power first), one for each
// product of melanin type and blood below.
const FIT = [
  [
    [.01236721, .02381056, .00705475, -.00593882, -.03846267, -.16678178, -.22033819, .71571920],
    [.00965965, .01757345, .00479849, .00416449, .01701280, -.02059163, -.06054527, -.03023786],
    [-.00169112, -.00357381, -.00048451, .00354215, .00545021, .00759406, .00597466, .00168395],
    [-.00365710, -.00572067, .00123090, .00489060, .00042803, -.00198887, -.00098219, -.00015630],
    [-.00298720, -.00217998, .00472633, -.00198310, -.00856529, .01596912, .03361385, -.04165097],
    [-.00332907, -.00414190, .00464927, .00539608, -.00631771, -.00439521, .00657231, .00472108],
    [.00130095, .00147515, -.00111884, -.00076897, .00083759, -.00073887, -.00158555, -.00053474],
    [-.00076399, -.00108608, -.00037474, -.00169136, -.00037214, .00972886, .01443313, -.02223085],
    [.00099095, .00103603, -.00142070, -.00297294, -.00292498, .00037231, .00413316, .00234182]
  ],
  [
    [-.00814489, -.00757793, .03187397, .06536942, .01016797, -.17417448, -.26469188, .59268646],
    [-.00984090, -.01871724, .00406505, .03634636, .03698980, -.00819811, -.04582823, -.02404551],
    [.00048586, -.00093063, -.00516297, -.00394566, .00350340, .00683187, .00409254, .00096584],
    [.00037518, .00072506, .00020552, -.00064431, -.00112037, -.00095168, -.00037879, -.00004813],
    [.00134805, .00076766, -.00144874, -.01289099, -.03101553, .02571768, .09506824, -.07905034],
    [.00379479, .00367654, -.00309572, -.00332549, -.00969148, -.00846565, .00997758, .00909927],
    [-.00051705, .00000979, .00195142, .00164781, -.00035947, -.00160578, -.00161443, -.00059247],
    [.00204295, .00389572, -.00358653, -.01337606, -.00661139, .01644946, .02620541, -.02554234],
    [.00053729, .00359835, .00300066, -.00540657, -.00791356, .00000810, .00478564, .00221228]
  ],
  [
    [-.02221550, -.04768006, .00118422, .11218108, .12131536, -.13989892, -.33271569, .47950475],
    [-.00122047, -.00530927, -.01514134, -.00533807, .03102029, .02193219, -.01930583, -.01591511],
    [.00826254, .01049977, -.00943882, -.01607751, -.00095768, .00541077, .00240510, .00043199],
    [-.00130396, -.00335476, .00020353, .00486780, .00175265, -.00161295, -.00071426, .00003294],
    [.00273087, .00449770, .01614515, .00483748, -.06653021, -.02215303, .10264200, -.04174539],
    [-.00205366, -.00469822, .00519656, .01541896, -.00273352, -.01554144, -.00053596, .00468482],
    [-.00228885, -.00104542, .00379753, .00119199, -.00171870, .00004439, .00023198, -.00016314],
    [.00211607, .00617710, .00140187, -.01362596, -.01329699, .00905164, .01873841, -.01049869],
    [.00046298, .00120835, .00141263, .00011154, -.00257810, -.00218193, .00076944, .00093166]
  ]
];

const unit = x => Math.min(1, Math.max(0, x));
const horner = (row, u) => row.reduce((sum, c) => sum * u + c, 0);

/** For flat pictures and lit scenes seen on a screen: a little more colour and contrast. Oklab in and out. */
function vivid(rgb, amount) {
  const [r, g, b] = rgb;
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  const L = .2104542553 * l + .793617785 * m - .0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s;
  const B = .0259040371 * l + .7827717662 * m - .808675766 * s;
  const t = unit((L - .45) / .35), light = t * t * (3 - 2 * t);
  const gain = 1 + amount * .45 * light, turn = amount * (-.0698131701 - .1396263402 * light);
  const a = gain * (A * Math.cos(turn) - B * Math.sin(turn)), bb = gain * (A * Math.sin(turn) + B * Math.cos(turn));
  const dark = Math.min(L - .58, 0);
  const lum = Math.max(0, L + amount * (.35 * (L - .58) - 1.6 * dark * dark));
  const l3 = (lum + .3963377922 * a + .2158037581 * bb) ** 3;
  const m3 = (lum - .1055613423 * a - .0638541748 * bb) ** 3;
  const s3 = (lum - .0894841821 * a - 1.2914855379 * bb) ** 3;
  return [
    4.0767416613 * l3 - 3.3077115904 * m3 + .2309699287 * s3,
    -1.2684380041 * l3 + 2.6097574007 * m3 - .3413193963 * s3,
    -.0041960865 * l3 - .7034186145 * m3 + 1.7076147009 * s3
  ];
}

/**
 * Linear sRGB of skin. All 0..1.
 * melanin: .02 very fair, .08-.24 tan and medium brown, .3 and up deep brown.
 * type: 0 reddish-yellow melanin, 1 brown-black melanin. blood: .25-.5 at rest, more when flushed.
 */
export function skinTone(melanin, type, blood, colourful = .5) {
  const sm = Math.sqrt(unit(melanin) * .5), sh = Math.sqrt(.001 + unit(blood) * .099);
  const u = 3.27279221 * sm / (sm + .45) - 1, v = 2 * unit(type) - 1, w = 3.87332546 * sh / (sh + .12) - 1.8078292;
  const terms = [1, v, v * v, v * v * v, w, v * w, v * v * w, w * w, v * w * w];
  const rgb = FIT.map(rows => Math.max(0, rows.reduce((sum, row, i) => sum + terms[i] * horner(row, u), 0)) ** 2);
  return (colourful ? vivid(rgb, colourful) : rgb).map(c => Math.max(1e-4, c));
}

export const toDisplay = c => c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055;

/** The melanin, melanin type and blood whose skin comes closest to a linear colour. */
export function readTone(rgb) {
  const aim = rgb.map(c => toDisplay(Math.max(1e-4, c)));
  let best = {error: Infinity};
  const search = (ms, ts, bs) => {
    for (const m of ms) for (const t of ts) for (const b of bs) {
      const c = skinTone(m, t, b), error = c.reduce((s, x, i) => s + (toDisplay(x) - aim[i]) ** 2, 0) + 4e-4 * (b - .35) ** 2;
      if (error < best.error) best = {m, t, b, error};
    }
  };
  search([.01, .018, .03, .05, .08, .12, .18, .27, .4, .6, .9], [0, .33, .67, 1], [.15, .3, .5, .8]);
  const {m, t, b} = best, near = [-2, -1, 0, 1, 2];
  search(near.map(k => Math.min(1, m * 1.12 ** k)), near.map(k => t + k * .08), near.map(k => b * 1.15 ** k));
  return best;
}

// Skin, eye and mouth materials for one character, painted on canvases from the
// textures in public/data/skin (see pipeline/s10_skin.py). Browser only.
//
// The painted skins are stored as detail relative to the face's average colour, so the
// chosen tone is exact and everything else (lips, palms, knuckles, freckles, old age)
// follows from how melanin and blood change that tone in Google's Hueman model. The parts of a face
// (skin/zones.webp) differ in both, as they do in "A Practical Appearance Model for Dynamic Facial
// Color" (Jimenez et al. 2010); a skin of one colour all over looks like plastic.
import * as THREE from 'three/webgpu';
import {readTone, skinTone, toDisplay} from '../lib/hueman.js';
import {densityOf, grows, PARTS} from '../lib/beard-map.js';
import {fromByte, PART} from '../photo/bake.js';
import {blemishes} from './blemishes.js';
import {linesAt} from './tones.js';

export {SKIN_TONES} from './tones.js';

const DEFAULT_TONE = '#c68d6b';
const FLESH = '#5c2522';

// --- canvases ---------------------------------------------------------------------
function canvas(w, h = w, read = false) {
  const g = new OffscreenCanvas(w, h).getContext('2d', {willReadFrequently: read});
  g.imageSmoothingQuality = 'high';
  return g;
}

function texture(source, color = false) {
  const t = new THREE.CanvasTexture(source);
  t.flipY = false;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** One texture for everybody; human.js leaves `shared` ones alone when a character is cleared. */
function sharedTexture(library, path, color) {
  return library.once(`texture ${path}`, async () => {
    const t = texture(await library.image(path), color);
    t.userData.shared = true;
    return t;
  });
}

const pixels = (g, w = g.canvas.width, h = w) => g.getImageData(0, 0, w, h);

/** Keeps the last few results of an expensive step. */
function recent(library, name, key, make, keep = 3) {
  const store = (library.recent ??= new Map()), list = store.get(name) ?? store.set(name, new Map()).get(name);
  if (!list.has(key)) list.set(key, make().catch(error => { list.delete(key); throw error; }));
  const value = list.get(key);
  list.delete(key);
  list.set(key, value);
  while (list.size > keep) list.delete(list.keys().next().value);
  return value;
}

// --- colour -----------------------------------------------------------------------
const hexLinear = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mix = (a, b, t) => a + (b - a) * t;
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How the colour (as logarithms) changes when melanin and blood are multiplied and the type is set. */
function shift(tone, melanin, blood, type = tone.t) {
  const a = skinTone(tone.m, tone.t, tone.b), b = skinTone(Math.min(1, melanin), type, Math.min(1, blood));
  return b.map((c, i) => Math.log(c / a[i]));
}

/**
 * Detail painted for one tone, as it would look on another: its darkening by melanin and its
 * redness are carried over at the strength they have there. Returns a 3 x 3 matrix on log colours.
 */
function carryOver(from, to) {
  const melanin = t => shift(t, t.m * 1.25, t.b).map(x => x / Math.log(1.25));
  const blood = t => shift(t, t.m, t.b * 1.25).map(x => x / Math.log(1.25));
  const S = [melanin(from), blood(from), [1, 1, 1]], D = [melanin(to), blood(to), [1, 1, 1]];
  // Ridge least squares: (S S' + r I) x = S log colour.
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const M = new THREE.Matrix3().set(...S.flatMap((a, i) => S.map((b, j) => dot(a, b) + (i === j ? .03 : 0)))).invert().elements;
  return [0, 1, 2].map(row => [0, 1, 2].map(col => {
    let sum = row === col ? 1 : 0;
    for (let k = 0; k < 2; k++) {
      let x = 0;
      for (let j = 0; j < 3; j++) x += M[j * 3 + k] * S[j][col];
      sum += (D[k][row] - S[k][row]) * x;
    }
    return sum;
  }));
}

// --- the stored detail ------------------------------------------------------------
async function masks(library) {
  return library.once('skin masks', async () => {
    const [{masks: whole, zones, size}, sheet, faces] = await Promise.all([library.json('skin/index.json'), library.image('skin/masks.webp'), library.image('skin/zones.webp')]);
    const g = canvas(size, size, true), out = {};
    for (const [name, [x, y, s, share = 1]] of [...Object.entries(whole), ...Object.entries(zones)]) {
      g.clearRect(0, 0, size, size);
      g.drawImage(name in zones ? faces : sheet, x, y, s, s, 0, 0, size * share, size * share); // the zones cover the head only
      const {data} = pixels(g), at = [], value = [];
      for (let i = 0, p = 0; p < data.length; i++, p += 4) if (data[p] > 5) { at.push(i); value.push(data[p] / 255); }
      out[name] = {at: Uint32Array.from(at), value: Float32Array.from(value)};
    }
    out.size = size * size;
    return out;
  });
}

/** A canvas of one mask as opacity, for laying a colour over it. `hairs` breaks it up into stubble. */
function stencil(library, name, hairs = 0) {
  return library.once(`skin stencil ${name} ${hairs}`, async () => {
    const [{[name]: {at, value}}, {size}] = await Promise.all([masks(library), library.json('skin/index.json')]);
    const small = canvas(size, size, true), im = small.createImageData(size, size);
    for (let i = 0; i < at.length; i++) im.data[at[i] * 4 + 3] = value[i] * 255;
    small.putImageData(im, 0, 0);
    if (!hairs) return small.canvas;
    const g = canvas(hairs, hairs, true);
    g.drawImage(small.canvas, 0, 0, hairs, hairs);
    const full = pixels(g), {data} = full, {height} = await pores(library, hairs); // hairs grow from the pores
    for (let i = 0, p = 3; p < data.length; i++, p += 4) if (data[p]) data[p] *= Math.min(1, Math.max(.45, 1 + (128 - height[i]) / 70));
    g.putImageData(full, 0, 0);
    return g.canvas;
  });
}

/** Pore height, its slopes, and a canvas that darkens the pores a little. */
function pores(library, size) {
  return library.once(`skin pores ${size}`, async () => {
    const g = canvas(size, size, true);
    g.drawImage(await library.image('skin/pores.webp'), 0, 0, size, size);
    const im = pixels(g), {data} = im, n = size * size;
    const height = new Uint8Array(n), dx = new Int8Array(n), dy = new Int8Array(n);
    for (let i = 0; i < n; i++) height[i] = data[i * 4];
    for (let i = size; i < n - size; i++) {
      dx[i] = (height[i + 1] - height[i - 1]) * .22;
      dy[i] = (height[i + size] - height[i - size]) * .22;
      const v = 255 - Math.max(0, 140 - height[i]) * .28;
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
    }
    g.putImageData(im, 0, 0);
    return {height, dx, dy, shade: g.canvas};
  });
}

/** Which painted skins to mix: age 0 young .. 1 middle .. 2 old, of one sex and one people. */
function choose(spec) {
  const a = spec.ancestry ?? {}, weight = {
    african: a.black ?? 0, asian: a.asian ?? 0, caucasian: (a.white ?? 0) + (a.middle_eastern ?? 0)
  };
  const people = Object.keys(weight).reduce((x, y) => weight[y] > weight[x] ? y : x, 'caucasian');
  const sex = (spec.gender ?? 0) < .5 ? 'female' : 'male';
  const wrinkles = Math.min(1, Math.max(0, spec.skin?.wrinkles ?? linesAt(spec.age ?? 30)));
  const age = wrinkles * 2, i = Math.min(1, Math.floor(age));
  const file = k => `${['young', 'middleage', 'old'][k]}_${people}_${sex}`;
  return {from: file(i), to: file(i + 1), part: Math.round((age - i) * 50) / 50, wrinkles};
}

function detail(library, pick) {
  return recent(library, 'skin detail', `${pick.from} ${pick.part}`, async () => {
    const [{size, tones}, a, b] = await Promise.all([
      library.json('skin/index.json'), library.image(`skin/${pick.from}.webp`), library.image(`skin/${pick.to}.webp`)]);
    const g = canvas(size, size, true);
    g.drawImage(a, 0, 0);
    g.globalAlpha = pick.part;
    if (pick.part) g.drawImage(b, 0, 0);
    const tone = tones[pick.from].map((c, i) => Math.exp(mix(Math.log(c), Math.log(tones[pick.to][i]), pick.part)));
    return {data: pixels(g).data, tone: readTone(tone)};
  });
}

/** Lines of old age: their slopes and a canvas that darkens them. */
function lines(library, size) {
  return library.once(`skin lines ${size}`, async () => {
    const g = canvas(size, size, true);
    g.drawImage(await library.image('skin/lines.webp'), 0, 0, size, size);
    const im = pixels(g), {data} = im, n = size * size, dx = new Int8Array(n), dy = new Int8Array(n);
    const at = i => data[i * 4 + 1];
    for (let i = size; i < n - size; i++) {
      dx[i] = Math.max(-127, Math.min(127, (at(i + 1) - at(i - 1)) * 1.1));
      dy[i] = Math.max(-127, Math.min(127, (at(i + size) - at(i - size)) * 1.1));
    }
    for (let i = 0; i < n; i++) {
      const v = Math.max(0, 150 - at(i)) * 1.6;
      data[i * 4 + 3] = v;
    }
    for (let p = 0; p < data.length; p += 4) { data[p] = 52; data[p + 1] = 16; data[p + 2] = 10; }
    g.putImageData(im, 0, 0);
    return {dx, dy, shade: g.canvas};
  });
}

/** Wrinkles from the painted detail and the age lines, pores on top. */
function reliefCanvas(library, pick, size) {
  return recent(library, 'skin relief', `${pick.from} ${pick.part} ${size}`, async () => {
    const [{data}, {dx, dy}, old] = await Promise.all([detail(library, pick), pores(library, size), lines(library, size)]);
    const n = Math.sqrt(data.length / 4), small = canvas(n, n, true), im = small.createImageData(n, n), out = im.data;
    const strength = .18, deep = pick.wrinkles ** 1.3;
    const light = new Float32Array(n * n);
    for (let i = 0, p = 0; i < light.length; i++, p += 4) light[i] = (data[p] + data[p + 1] + data[p + 2]) * strength;
    for (let i = 0, p = 0; i < light.length; i++, p += 4) {
      out[p] = 128 - (light[i + 1] - light[i - 1]);
      out[p + 1] = 128 + (light[i + n] - light[i - n]);
      out[p + 2] = out[p + 3] = 255;
    }
    small.putImageData(im, 0, 0);
    const g = canvas(size, size, true);
    g.drawImage(small.canvas, 0, 0, size, size);
    const full = pixels(g), d = full.data;
    for (let i = 0, p = 0; p < d.length; i++, p += 4) {
      d[p] -= dx[i] + deep * old.dx[i];
      d[p + 1] += dy[i] + deep * old.dy[i];
    }
    g.putImageData(full, 0, 0);
    return g.canvas;
  });
}

// --- painting ---------------------------------------------------------------------
const LOW = -8, FINE = 360;
const DISPLAY = Uint8Array.from({length: 9 * FINE}, (_, i) => Math.min(255, Math.round(255 * toDisplay(Math.exp(LOW + (i + .5) / FINE)))));

/** Adds to [R, G, B] (as logarithms) what the zones of a face differ by. */
function paintZones([R, G, B], tone, mask, skin, lips, male) {
  const add = (name, amount, [r, g, b]) => {
    if (!amount) return;
    const {at, value} = mask[name];
    for (let k = 0; k < at.length; k++) {
      const i = at[k], v = value[k] * amount;
      R[i] += r * v; G[i] += g * v; B[i] += b * v;
    }
  };
  const dark = step(.06, .55, tone.m), between = (light, deep) => light.map((x, i) => mix(x, deep[i], dark));
  // Every face: more blood in cheeks, nose and ears, a more golden forehead, a paler and on men greyer chin, patches everywhere.
  const lively = 2 * (skin.variety ?? .5), red = skin.redness ?? 0, more = shift(tone, tone.m, tone.b * 2.4), flushed = mix(1, .55, dark);
  add('cheeks', flushed * (.36 * lively + 1.1 * red), more);
  add('flush', flushed * .4 * lively, more);
  add('nose', flushed * (.12 * lively + .9 * red + 1.5 * (skin.nose_red ?? 0)), more);
  add('ears', flushed * .5 * red, more);
  add('forehead', .55 * lively, shift(tone, tone.m * 1.12, tone.b * .8));
  add('forehead', flushed * .4 * red, more);
  add('lower', .45 * lively, shift(tone, tone.m * 1.05, tone.b * .72));
  add('lower', flushed * .45 * red, more);
  add('beard', .35 * lively * male, [-.10, -.07, -.03]);
  add('warm', flushed * (.42 * lively + .8 * red), more);
  add('cool', .5 * lively, shift(tone, tone.m * 1.1, tone.b * .7));
  add('under', .3 * lively + 1.15 * (skin.circles ?? 0), shift(tone, tone.m * 1.3, tone.b * 1.7).map((x, i) => x - [.10, .09, .03][i]));
  add('cheeks', skin.blush ?? 0, between([-.03, -.50, -.34], [.20, -.22, -.06]));
  // Lips are the skin with more blood and less light, redder where they meet; the edge is soft.
  const pale = skin.lip_tone ?? 0, rosy = skin.lip_rosy ?? 0, own = between([-.17, -.41, -.32], [.06, -.12, .10]).map((x, i) => x * (1 + .75 * Math.min(0, rosy)) + [.03, -.24, -.10][i] * Math.max(0, rosy) - [.26, .34, .30][i] * pale);
  add('lips', .5 * lips, own);
  add('lips_soft', .5 * lips, own);
  add('lips_in', .5 * lips, [-.16, -.34, -.24]);
  add('lids', .5, shift(tone, tone.m * 1.2, tone.b * 1.3));
  add('rims', 1, shift(tone, tone.m * .8, tone.b * 2.4));
  add('nostrils', 1, [-1.1, -1.35, -1.4]);
  add('joints', .8, shift(tone, tone.m * mix(1.12, 1.45, dark), tone.b * 1.5));
  add('palms', .9, shift(tone, Math.min(tone.m, .05 + tone.m * .17), tone.b * 1.35));
  add('nails', 1, shift(tone, Math.min(tone.m, .03 + tone.m * .28), tone.b * 1.2).map((x, i) => x + [.10, .05, .08][i]));
  add('freckles', skin.freckles ?? 0, shift(tone, tone.m * mix(4, 2, dark) + .09, tone.b, tone.t * .5));
}

const show = x => DISPLAY[Math.min(DISPLAY.length - 1, Math.max(0, (x - LOW) * FINE | 0))];

/** The skin's colour at the masks' size, before make-up, stubble and pores. */
function paintColour(base, tone, {data, tone: painted}, mask, range, skin, lips, male) {
  const matrix = carryOver(painted, tone), n = data.length / 4;
  const [[rr, rg, rb], [gr, gg, gb], [br, bg, bb]] = tables(matrix, base, v => (v - 127.5) / 127.5 * range);
  const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const r = data[p], g = data[p + 1], b = data[p + 2];
    R[i] = rr[r] + gr[g] + br[b];
    G[i] = rg[r] + gg[g] + bg[b];
    B[i] = rb[r] + gb[g] + bb[b];
  }
  paintZones([R, G, B], tone, mask, skin, lips, male);
  const flesh = hexLinear(FLESH).map(Math.log), {at, value} = mask.flesh;
  for (let k = 0; k < at.length; k++) {
    const i = at[k], v = value[k];
    R[i] = mix(R[i], flesh[0], v); G[i] = mix(G[i], flesh[1], v); B[i] = mix(B[i], flesh[2], v);
  }
  const size = Math.sqrt(n), g = canvas(size, size, true), im = g.createImageData(size, size), out = im.data;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    out[p] = show(R[i]);
    out[p + 1] = show(G[i]);
    out[p + 2] = show(B[i]);
    out[p + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return g.canvas;
}

/** [from][to][byte]: what a byte of stored detail adds to each colour, `base` included. */
const tables = (matrix, base, read) => [0, 1, 2].map(from => [0, 1, 2].map(to => Float32Array.from({length: 256}, (_, v) =>
  matrix[to][from] * read(v) + (from === 0 ? base[to] : 0))));

/** The skin that a photo gave the head (src/photo/bake.js), in the tone asked for and with what the settings change. A canvas for the head's part of the sheet. */
async function photoColour({blob, tone: own}, base, tone, mask, skin, lips, male) {
  const picture = await createImageBitmap(blob), w = picture.width, g = canvas(w, w, true);
  g.drawImage(picture, 0, 0);
  const im = pixels(g), {data} = im, [[rr, rg, rb], [gr, gg, gb], [br, bg, bb]] = tables(carryOver(readTone(own), tone), base, fromByte);
  // The photo shows the zones as they are by nature, so only what the settings change about them is added.
  const n = Math.sqrt(mask.size), fields = () => [0, 1, 2].map(() => new Float32Array(mask.size)), asked = fields(), usual = fields(), solid = new Float32Array(mask.size).fill(1);
  paintZones(asked, tone, mask, skin, lips, male);
  paintZones(usual, tone, mask, {}, lips, male);
  mask.flesh.at.forEach((i, k) => { solid[i] = 1 - mask.flesh.value[k]; });
  const k = n * PART / w;
  for (let y = 0, p = 0; y < w; y++) for (let x = 0; x < w; x++, p += 4) {
    if (!data[p + 3]) continue;
    const i = ((y + .5) * k | 0) * n + ((x + .5) * k | 0), r = data[p], g = data[p + 1], b = data[p + 2];
    data[p] = show(rr[r] + gr[g] + br[b] + asked[0][i] - usual[0][i]);
    data[p + 1] = show(rg[r] + gg[g] + bg[b] + asked[1][i] - usual[1][i]);
    data[p + 2] = show(rb[r] + gb[g] + bb[b] + asked[2][i] - usual[2][i]);
    data[p + 3] *= solid[i];
  }
  g.putImageData(im, 0, 0);
  return g.canvas;
}

/**
 * What lies below a beard of single hairs, as opacity on the head's part of the sheet: the shade among them and hairs too short to stand out.
 * With a photo (own) only what is asked for beyond it. Returns {under, bare}; bare: where a photo has a beard that is to go, or null.
 */
async function belowBeard(library, beard, own) {
  const side = 1024, make = pick => { const g = canvas(side, side, true), im = g.createImageData(side, side); for (let y = 0, p = 3; y < side; y++) for (let x = 0; x < side; x++, p += 4) im.data[p] = 255 * pick((x + .5) / side, (y + .5) / side); g.putImageData(im, 0, 0); return g.canvas; };
  const asked = densityOf(beard, own), dense = u => Math.min(1, u) ** 1.7, {height} = await pores(library, 1024), rough = (u, v) => Math.min(1, Math.max(.3, .9 + (128 - height[(v * side | 0) * 1024 + (u * side | 0)]) / 45));
  if (!own) return {under: make((u, v) => dense(asked(u, v)) * rough(u, v)), bare: null};
  const had = densityOf(own, own), less = PARTS.some(k => (beard[k] ?? 0) < (own[k] ?? 0) - .02);
  return {under: make((u, v) => dense(Math.max(0, asked(u, v) - had(u, v))) * rough(u, v)), bare: less ? make((u, v) => { const h = had(u, v); return h > .03 ? Math.min(1, h * 3) * Math.max(0, 1 - asked(u, v) / h) : 0; }) : null};
}

/** Moles, spots, warts and the like on the skin's colour. */
function paintBlemishes(g, list, colour, tone, size) {
  const dark = step(.06, .55, tone.m);
  // What a canvas set to "multiply" needs to change the tone by so much (as logarithms), on light and on dark skin.
  const by = (light, deep) => {
    const c = light.map((x, i) => toDisplay(colour[i] * Math.exp(mix(x, deep[i], dark))) / toDisplay(colour[i]));
    return alpha => `rgba(${c.map(x => Math.round(Math.min(1, x) * 255)).join()},${alpha})`;
  };
  const red = by([-.12, -1.0, -.95], [-.35, -.95, -.8]), brown = by([-1.5, -2.1, -2.3], [-1.5, -1.6, -1.5]), flat = by([-.04, -.32, -.3], [-.35, -.42, -.4]);
  const vein = by([-.25, -1.3, -1.1], [-.4, -.7, -.5]), pink = by([-.05, -.42, -.4], [-.2, -.35, -.3]), rim = by([-.6, -1.1, -1.1], [-1, -1.1, -1]);
  const dab = (x, y, r, squash, turn, stops) => {
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    g.scale(1, squash);
    const f = g.createRadialGradient(0, 0, 0, 0, 0, r);
    stops.forEach(([at, color]) => f.addColorStop(at, color));
    g.fillStyle = f;
    g.fillRect(-r, -r, 2 * r, 2 * r);
    g.restore();
  };
  g.globalCompositeOperation = 'multiply';
  for (const {kind, u, v, r: wide, strength: k, turn} of list) {
    const x = u * size, y = v * size, r = Math.max(.9, wide * size);
    if (kind === 'blotch') dab(x, y, r, .7, turn, [[0, flat(.75 * k)], [.5, flat(.45 * k)], [1, flat(0)]]);
    else if (kind === 'spot') dab(x, y, r * 2.2, .9, turn, [[0, red(k)], [.4, red(.8 * k)], [1, red(0)]]);
    else if (kind === 'mole') dab(x, y, r * 1.25, .85, turn, [[0, brown(.95 * k)], [.6, brown(.85 * k)], [1, brown(0)]]);
    else if (kind === 'wart') dab(x, y, r * 1.5, .92, turn, [[0, pink(.7)], [.5, flat(.55)], [.72, rim(.8 * k)], [1, rim(0)]]);
    else {
      g.lineCap = 'round';
      const branch = (px, py, way, far, wide) => {
        g.beginPath();
        g.moveTo(px, py);
        for (let i = 0, d = way; i < 5; i++) {
          d += Math.sin(turn * 9 + i * 2.4 + way * 3) * .55;
          px += Math.cos(d) * far / 5;
          py += Math.sin(d) * far / 5;
          g.lineTo(px, py);
          if (i === 2 && wide > .5) branch(px, py, d + (k > .75 ? .8 : -.8), far * .55, wide * .6);
        }
        g.lineWidth = wide * size / 2048;
        g.strokeStyle = vein(.75 * k * (1 - .6 * dark));
        g.stroke();
      };
      branch(x, y, turn, r, 1.3);
    }
  }
  g.globalCompositeOperation = 'source-over';
}

/** The relief with warts, moles and spots standing out of it. */
function bumps(relief, list) {
  const size = relief.width, g = canvas(size, size, true), HEIGHT = {wart: 1, mole: .4, spot: .35};
  g.drawImage(relief, 0, 0);
  for (const {kind, u, v, r: wide, strength} of list) {
    if (!HEIGHT[kind]) continue;
    const r = Math.max(1.5, wide * size * (kind === 'wart' ? 1.25 : 1.4)), x0 = Math.floor(u * size - r), y0 = Math.floor(v * size - r), n = Math.ceil(2 * r) + 1;
    const im = g.getImageData(x0, y0, n, n), {data} = im;
    for (let j = 0, p = 0; j < n; j++) for (let i = 0; i < n; i++, p += 4) {
      const x = (x0 + i + .5 - u * size) / r, y = (y0 + j + .5 - v * size) / r, d = x * x + y * y;
      if (d >= 1) continue;
      const slope = 4 * HEIGHT[kind] * strength * (1 - d); // of a dome (1 - d)² high
      const nx = x * slope, ny = y * slope, l = 127 / Math.hypot(nx, ny, 1);
      data[p] += nx * l;
      data[p + 1] -= ny * l;
    }
    g.putImageData(im, x0, y0);
  }
  return g.canvas;
}

/** The surface, whose green is roughness, with skin from matt (-1) to shiny (1) and lips from dry (-1) to wet (1). */
async function glossy(library, {shine = 0, lip_shine: lips = 0}) {
  const [picture, shape] = await Promise.all([library.image('skin/surface.webp'), stencil(library, 'lips_soft')]), size = picture.width, g = canvas(size);
  const change = (g, by, less, more) => {
    g.globalCompositeOperation = by > 0 ? 'multiply' : 'screen';
    g.fillStyle = by > 0 ? `rgb(255,${Math.round(255 * (1 - less * by))},255)` : `rgb(0,${Math.round(-255 * more * by)},0)`;
    g.fillRect(0, 0, size, size);
  };
  g.drawImage(picture, 0, 0);
  if (lips) { // on top of what the skin has
    const top = canvas(size);
    top.drawImage(picture, 0, 0);
    change(top, lips, .36, .5);
    top.globalCompositeOperation = 'destination-in';
    top.drawImage(shape, 0, 0, size, size);
    if (shine) change(g, shine, .34, .34);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(top.canvas, 0, 0);
  } else change(g, shine, .34, .34);
  return texture(g.canvas);
}

/** {color, scalp} of the hair on the head, `scalp` being how much it darkens the skin; {} when there is none or it is under a headscarf. */
async function hairOnHead(library, spec) {
  const kinds = await Promise.all((spec.hair ?? []).map(async h => {
    const {kind, scalp = .85} = (await library.pak(`hair/${h.id}.pak`)).meta;
    return {kind, scalp, color: h.color};
  }));
  const hidden = await Promise.all((spec.wear ?? []).map(async w => !w.design && (await library.pak(`wear/${w.id}.pak`)).meta.hair === 'hide'));
  return hidden.some(Boolean) ? {} : kinds.find(h => h.kind === 'hair') ?? {};
}

/**
 * Skin, mouth and tongue materials for a character spec (docs/DATA.md).
 * spec.skin: {color, variety, redness, nose_red, circles, lip_tone, lip_rosy, lip_shine, shine, texture, freckles, blemishes, blush, wrinkles,
 *   lips, shadow, stubble: {amount, color}, scalp: {amount, color}}
 * spec.sheet: {blob, tone, marks, beard}, the skin that painter.js found for spec.skin.photo. spec.skin.oneSheet: no picture of its own for the
 *   head, for files, whose materials each have one picture for all of the skin.
 * Returns {material, head: the same with a finer picture for the head alone, whose uvs run over a quarter of the sheet, or nothing, mouth, tongue}.
 */
export async function paintSkin(library, spec, {size = library.skinSize ?? 2048} = {}) {
  const skin = spec.skin ?? {}, pick = choose(spec);
  const [painted, mask, {range, sites}, relief, old, hair, normals, surface, mouth, tongue] = await Promise.all([
    detail(library, pick), masks(library), library.json('skin/index.json'), pores(library, size), lines(library, size), hairOnHead(library, spec),
    reliefCanvas(library, pick, size), sharedTexture(library, 'skin/surface.webp'),
    sharedTexture(library, 'skin/mouth.webp', true), sharedTexture(library, 'skin/tongue.webp', true)]);
  const scalp = skin.scalp ?? {amount: hair.scalp, color: hair.color};

  const colour = hexLinear(skin.color ?? DEFAULT_TONE), tone = readTone(colour);
  // Makes up for pores, shading and the warm light, so the face as a whole shows the colour asked for.
  const dark = step(.3, .8, tone.m), base = colour.map((c, i) => Math.log(Math.max(4e-4, c * mix([1.05, 1.11, 1.18][i], .96, dark))));
  const male = spec.gender ?? 0, lips = mix(1, .6, pick.wrinkles) * mix(1, .64, male);
  const flaws = blemishes(sites, spec.seed ?? 1, skin.blemishes ?? 0), whole = paintColour(base, tone, painted, mask, range, skin, lips, male);
  const photo = spec.sheet && await photoColour(spec.sheet, base, tone, mask, skin, lips, male), beard = grows(spec.beard) || spec.sheet?.beard ? await belowBeard(library, spec.beard ?? {}, spec.sheet?.beard) : null;
  if (beard?.bare) { // shaved: the skin painted for everybody shows again
    const g = photo.getContext('2d');
    g.globalCompositeOperation = 'destination-out';
    g.drawImage(beard.bare, 0, 0, photo.width, photo.width);
  }
  // Make-up is mixed darker, as lips and lids face the light, to look like its swatch.
  const paint = (hex, k) => hex && `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;

  /** Paints the whole sheet, `size` wide, or what fits on the canvas of it. */
  const paintOn = async g => {
    g.drawImage(whole, 0, 0, size, size);
    if (photo) g.drawImage(photo, 0, 0, size * PART, size * PART);
    paintBlemishes(g, flaws, colour, tone, size);

    // spread: how far (pixels) the mask is smeared out to all sides
    const layer = async (name, color, amount, hairs, spread = 0) => {
      if (!color || !amount) return;
      const shape = await stencil(library, name, hairs), top = canvas(shape.width);
      top.fillStyle = color;
      top.fillRect(0, 0, shape.width, shape.width);
      top.globalCompositeOperation = 'destination-in';
      top.drawImage(shape, 0, 0);
      g.globalAlpha = Math.min(1, amount);
      for (let i = 0, n = spread ? 8 : 1; i < n; i++) g.drawImage(top.canvas, spread * Math.cos(i * Math.PI / 4), spread * Math.sin(i * Math.PI / 4), size, size);
      g.globalAlpha = 1;
    };
    await layer('lids', paint(skin.shadow, .75), .66);
    if (skin.shadow) { // smudged around the eye, then a line along the lashes
      for (const [wide, amount, deep] of [[7, .1, .6], [4.5, .1, .4], [2.4, .24, .14]]) await layer('rims', paint(skin.shadow, deep), amount, 0, wide * size / 2048);
    }
    await layer('lips', paint(skin.lips, .62), .8);
    await layer('beard', skin.stubble?.color ?? hair.color ?? '#2b211c', (skin.stubble?.amount ?? 0) * .7, size);
    await layer('scalp', scalp?.color ?? '#2b211c', scalp?.amount, size);
    if (grows(spec.beard)) {
      const {width} = beard.under, top = canvas(width), long = Math.max(spec.beard.length ?? 6, spec.beard.lip_length ?? 6);
      top.fillStyle = paint(spec.beard.color ?? '#241c17', mix(.9, .5, step(1, 8, long)));
      top.fillRect(0, 0, width, width);
      top.globalCompositeOperation = 'destination-in';
      top.drawImage(beard.under, 0, 0);
      g.globalAlpha = mix(.3, .68, step(1, 9, long));
      g.drawImage(top.canvas, 0, 0, size * PART, size * PART);
      g.globalAlpha = 1;
    }
    g.globalCompositeOperation = 'multiply';
    g.drawImage(relief.shade, 0, 0);
    return g.canvas;
  };
  const sheet = await paintOn(canvas(size));
  let head = null;
  if (photo?.width > size * PART && !skin.oneSheet) { // a scan shows more than this sheet has room for: the head gets one of its own
    const g = canvas(photo.width), much = photo.width / (size * PART);
    g.scale(much, much);
    head = texture(await paintOn(g), true);
    head.userData.part = PART; // see parcel.js
    head.repeat.setScalar(1 / PART);
  }

  // The larger and darker of the marks that a scan found stand out a little, as moles do.
  const raised = (spec.sheet?.marks ?? []).filter(([, , r, much]) => r > .0024 && much > .12).map(([u, v, r, much]) => ({kind: 'mole', u: u * PART, v: v * PART, r: r * PART, strength: Math.min(.7, (much - .08) * 2.5)}));
  const gloss = skin.lip_shine || skin.shine ? await glossy(library, skin) : surface, rough = 2.2 ** (skin.texture ?? 0);
  const glow = new THREE.Color(...colour).lerp(new THREE.Color(1, .62, .5), .35);
  const material = new THREE.MeshPhysicalMaterial({
    map: texture(sheet, true), normalMap: texture(flaws.length || raised.length ? bumps(normals, [...flaws, ...raised]) : normals), normalScale: new THREE.Vector2(rough, -rough),
    roughnessMap: gloss, roughness: 1, aoMap: gloss, aoMapIntensity: 1,
    ior: 1.42, sheen: .22, sheenRoughness: .45, sheenColor: glow
  });
  const wide = head && Object.assign(material.clone(), {map: head});
  // Wet, but lips and cheeks leave little for it to mirror.
  const wet = {roughness: .5, specularIntensity: .15};
  return {
    material, ...(wide && {head: wide}),
    mouth: new THREE.MeshPhysicalMaterial({map: mouth, ...wet}),
    tongue: new THREE.MeshPhysicalMaterial({map: tongue, ...wet, roughness: .6})
  };
}

// --- eyes -------------------------------------------------------------------------
const IRIS = ['brown', 'hazel', 'amber', 'green', 'blue', 'grey'];

/** eyes: {color, white}: whites from tired (-1) to bright (1). */
async function paintEyeball(library, {color: colour = 'brown', white = 0}, skin, size = 1024) {
  const known = IRIS.includes(colour) ? colour : colour === 'gray' ? 'grey' : null;
  const [iris, veins] = await Promise.all([library.image(`skin/iris_${known ?? 'grey'}.webp`), library.image('skin/sclera.webp')]);
  const g = canvas(size), c = size / 2, r = size * .142, tired = Math.max(0, -white), bright = Math.max(0, white);
  const disc = (radius, stops) => {
    const f = g.createRadialGradient(c, c, 0, c, c, radius);
    stops.forEach(([at, color]) => f.addColorStop(at, color));
    g.fillStyle = f;
    g.fillRect(0, 0, size, size);
  };
  disc(c, [[0, '#dcd4cc'], [.36, '#d8cec5'], [.55, '#c6b1a4'], [.8, '#a98577'], [1, '#8f6457']]);
  g.globalAlpha = .3 * (1 - .75 * bright) + .5 * tired;
  g.globalCompositeOperation = 'multiply';
  g.drawImage(veins, 0, 0, size, size);
  g.globalAlpha = 1;
  // Lids lend the white their colour and their shade; without them it glows in a dark face.
  const lent = new THREE.Color(skin), {r: red, g: green, b: blue} = lent, light = .3 * red + .6 * green + .1 * blue, shade = step(0, .35, light);
  g.fillStyle = `#${new THREE.Color(1, 1, 1).lerp(lent, .28 - .2 * bright + .16 * tired).multiplyScalar(mix(.74, 1, shade)).getHexString()}`;
  g.fillRect(0, 0, size, size);
  g.globalCompositeOperation = 'source-over';

  g.save();
  g.beginPath();
  g.arc(c, c, r, 0, 7);
  g.clip();
  g.drawImage(iris, c - r, c - r, 2 * r, 2 * r);
  if (!known) {
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = colour;
    g.fillRect(c - r, c - r, 2 * r, 2 * r);
    g.globalCompositeOperation = 'source-over';
  }
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = `#${new THREE.Color().setScalar(mix(.45, 1, shade)).getHexString()}`;
  g.fillRect(c - r, c - r, 2 * r, 2 * r);
  g.restore();
  disc(r * 1.12, [[0, '#000'], [.28, '#000'], [.33, '#0000'], [.68, '#0000'], [.86, '#100b08b0'], [.94, '#100b0890'], [1, '#100b0800']]);
  // The upper lid and its lashes shade the top of the eye.
  const lid = g.createLinearGradient(0, size * .22, 0, size * .56);
  lid.addColorStop(0, '#1a0d08d0');
  lid.addColorStop(.45, '#1a0d0870');
  lid.addColorStop(1, '#1a0d0800');
  g.fillStyle = lid;
  g.fillRect(0, 0, size, size);
  return g.canvas;
}

/** How little of the surroundings an eyeball sees from between the lids, whatever way it is lit. */
function paintSocket(size = 128) {
  const g = canvas(size), c = size / 2, round = g.createRadialGradient(c, size * .56, size * .1, c, size * .56, size * .34);
  round.addColorStop(0, '#c8c8c8');
  round.addColorStop(.5, '#8a8a8a');
  round.addColorStop(1, '#303030');
  g.fillStyle = round;
  g.fillRect(0, 0, size, size);
  return g.canvas;
}

export async function paintEyes(library, spec) {
  const picture = await paintEyeball(library, spec.eyes ?? {}, spec.skin?.color ?? DEFAULT_TONE);
  return {material: new THREE.MeshPhysicalMaterial({
    map: texture(picture, true), aoMap: texture(paintSocket()), roughness: .35, clearcoat: .7, clearcoatRoughness: .02
  })};
}

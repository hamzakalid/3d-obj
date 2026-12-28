// The vehicles as three.js geometry. Every corner brings its own colour, roughness, layer of the picture, paint and lamp,
// so that a whole car is one draw for what is solid and one for glass and lettering.
import * as THREE from 'three/webgpu';
import {openBundle, parsePak} from '../../lib/pak.js';

export const PLAIN = 255; // layer of what has no picture
const WIDE = 'veh_parts'; // twice as wide as high: lies in two layers

/** Strips of square pictures, one after the other, as a texture array. */
async function strips(urls, side) {
  const bitmaps = await Promise.all(urls.map(async url => createImageBitmap(await (await fetch(url)).blob(), {colorSpaceConversion: 'none', premultiplyAlpha: 'none'}))), w = bitmaps[0].width, all = bitmaps.flatMap(b => Array.from({length: b.height / w}, (_, i) => [b, i])), layers = all.length, data = new Uint8Array(side * side * 4 * layers);
  const g = new OffscreenCanvas(side, side).getContext('2d', {willReadFrequently: true});
  g.imageSmoothingQuality = 'high';
  for (const [i, [bitmap, k]] of all.entries()) { g.clearRect(0, 0, side, side); g.drawImage(bitmap, 0, k * w, w, w, 0, 0, side, side); data.set(g.getImageData(0, 0, side, side).data, i * side * side * 4); }
  bitmaps.forEach(b => b.close());
  const t = new THREE.DataArrayTexture(data, side, side, layers);
  Object.assign(t, {colorSpace: THREE.SRGBColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, needsUpdate: true});
  t.onUpdate = () => { t.image.data = null; }; // the graphics card has it now
  return t;
}

/** Fetches everything. files: address of public/city/. Gives {models: id -> {..., levels: {near: {solid, clear}, far, wheel, wheel2, steer}}, looks, layers: names of the pictures}. */
export async function loadModels(files, {side = 512} = {}) {
  const at = name => new URL(`cars/${name}`, files).href;
  const bytes = name => fetch(at(name)).then(r => r.arrayBuffer()), [about, first, second, looks] = await Promise.all([fetch(at('cars.json')).then(r => r.json()), bytes('models.paks'), bytes('morecars.paks'), strips([at('looks.webp'), at('morelooks.webp')], side)]), packs = {...openBundle(first), ...openBundle(second)}, models = new Map();
  for (const car of about.cars) {
    const pak = await parsePak(packs[car.id].slice().buffer), levels = {};
    for (const {name} of pak.meta.levels) levels[name] = cut(pak, name, about, name === 'near');
    for (const seat of car.seats) seat.roof = roofOver(levels.near.solid, seat.at);
    models.set(car.id, {...car, levels});
  }
  return {models, looks, layers: about.layers};
}

/** How high the roof is over the head of whoever has a seat; Infinity without one. */
function roofOver({index: {array: index}, attributes: {position: {array: p}}}, [x, y, z]) {
  let low = Infinity;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3], ax = p[a], az = p[a + 2], bx = p[b] - ax, bz = p[b + 2] - az, cx = p[c] - ax, cz = p[c + 2] - az, area = bx * cz - cx * bz; if (Math.abs(area) < 1e-9) continue;
    for (const [px, pz] of [[x, z + .05], [x, z - .1], [x * 1.25, z - .02]]) {
      const u = ((px - ax) * cz - cx * (pz - az)) / area, v = (bx * (pz - az) - (px - ax) * bz) / area; if (u < 0 || v < 0 || u + v > 1) continue;
      const h = p[a + 1] + u * (p[b + 1] - p[a + 1]) + v * (p[c + 1] - p[a + 1]); if (h > y + .6 && h < low) low = h;
    }
  }
  return low;
}

/** One level of a vehicle. apart: glass and lettering as a second geometry; else lettering is cut out by its picture. */
function cut(pak, name, {slots, layers}, apart) {
  const level = pak.meta.levels.find(l => l.name === name), from = k => pak.arrays[`${name}_${k}`], n = level.vertices, P = from('pos'), N = from('nor'), T = from('uv'), index = from('idx');
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), at = new Float32Array(n * 2), tone = new Uint8Array(from('col')), stuff = new Uint8Array(from('mat')), solid = [], clear = [];
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { pos[3 * i + k] = P[3 * i + k] * level.scale + level.at[k]; nor[4 * i + k] = N[3 * i + k]; } at[2 * i] = T[2 * i] * level.uvScale; at[2 * i + 1] = T[2 * i + 1] * level.uvScale; }
  for (const {slot, start, count} of level.parts) {
    const s = slots[slot], layer = s.tex ? layers.indexOf(s.tex) : PLAIN, corners = index.subarray(start, start + count), done = new Set();
    for (let f = 0; f < count; f += 3) {
      const u = k => T[2 * corners[f + k]] * level.uvScale, half = s.tex === WIDE && u(0) + u(1) + u(2) > 1.5 ? 1 : 0;
      for (let k = 0; k < 3; k++) { const v = corners[f + k]; if (done.has(v)) continue; done.add(v); tone[4 * v + 3] = layer + half; if (s.tex === WIDE) at[2 * v] = at[2 * v] * 2 - half; }
    }
    (apart && s.blend ? clear : solid).push(...corners);
  }
  const corners = [['position', pos, 3, false], ['normal', nor, 4, true], ['uv', at, 2, false], ['tone', tone, 4, true], ['stuff', stuff, 4, true]].map(([key, array, size, normalized]) => [key, new THREE.BufferAttribute(array, size, normalized)]);
  const geometry = list => { const g = new THREE.BufferGeometry(); for (const [key, a] of corners) g.setAttribute(key, a); g.setIndex(new THREE.BufferAttribute(Uint16Array.from(list), 1)); return g; };
  return apart ? {solid: geometry(solid), clear: geometry(clear)} : geometry(solid);
}

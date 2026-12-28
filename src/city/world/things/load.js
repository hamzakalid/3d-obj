// Reads the models and pictures of the things (public/city/things, made by make/pack.py and make/bake.mjs).
import * as THREE from 'three/webgpu';
import {loadPak} from '../../../lib/pak.js';

const SHARP = {magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true};

/** One level of a model as attributes for the graphics card. `spot` is u, v and the layer of the texture. */
function unpack({arrays}, name, level, {scale, uv, solid, glass}) {
  const a = k => arrays[`${name}_${level}_${k}`], P = a('p'), N = a('n'), T = a('t'), n = P.length / 3, pos = new Float32Array(n * 3), spot = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) pos[3 * i + k] = P[3 * i + k] * scale; spot[3 * i] = T[2 * i] * uv; spot[3 * i + 1] = T[2 * i + 1] * uv; spot[3 * i + 2] = N[4 * i + 3]; }
  const attributes = {
    position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(N.slice(), 4, true), spot: new THREE.BufferAttribute(spot, 3),
    tone: new THREE.BufferAttribute(a('c').slice(), 4, true), stuff: new THREE.BufferAttribute(a('m').slice(), 4, true)
  }, I = a('i');
  return {attributes, solid: new THREE.BufferAttribute(I.slice(0, solid), 1), glass: glass ? new THREE.BufferAttribute(I.slice(solid, solid + glass), 1) : null, triangles: solid / 3};
}

async function pixels(url, w, h) {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob(), {colorSpaceConversion: 'none', resizeWidth: w, resizeHeight: h, resizeQuality: 'high'});
  const g = new OffscreenCanvas(w, h).getContext('2d', {willReadFrequently: true});
  g.drawImage(bitmap, 0, 0); bitmap.close();
  return g.getImageData(0, 0, w, h).data;
}

function layered(data, side, srgb) {
  const t = Object.assign(new THREE.DataArrayTexture(data, side, side, data.length / side / side / 4), SHARP, {colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace, anisotropy: 8, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping});
  return passed(t);
}
const flat = (data, w, h, srgb) => passed(Object.assign(new THREE.DataTexture(data, w, h), SHARP, {colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace, anisotropy: 4}));
/** The page forgets a picture as soon as the graphics card has it. */
function passed(t) { t.onUpdate = () => { t.image.data = null; }; return t; }

/** at(name): address of a file. side: pixels of one layer. */
export async function load(at, {side = 1024} = {}) {
  const LAYERS = 8, LEAVES = 6, tw = side * 2, th = side;
  const [pak, skins, cutouts, relief, trees] = await Promise.all([
    loadPak(at('things/things.pak')), pixels(at('things/skins.webp'), side, side * LAYERS), pixels(at('things/cutouts.webp'), side, side * 2), pixels(at('things/relief.webp'), 512, 2048), pixels(at('things/trees.webp'), tw, th * 3).catch(() => null)
  ]);
  for (let i = LEAVES * side * side * 4, j = 0; i < skins.length; i += 4, j += 4) skins[i + 3] = cutouts[j];
  const models = {};
  for (const [name, m] of Object.entries(pak.meta.models)) models[name] = {...m, levels: Object.fromEntries(Object.entries(m.levels).map(([level, about]) => [level, unpack(pak, name, level, about)]))};
  const maps = {skins: layered(new Uint8Array(skins.buffer), side, true), relief: layered(new Uint8Array(relief.buffer), 512, false)};
  if (trees) { // colours, then normals, then how much is covered
    const step = tw * th * 4, color = new Uint8Array(trees.buffer, 0, step), normal = new Uint8Array(trees.buffer, step, step);
    for (let i = 3; i < step; i += 4) color[i] = trees[2 * step + i - 3];
    maps.trees = flat(color, tw, th, true); maps.bumps = flat(normal, tw, th, false);
  }
  return {models, maps};
}

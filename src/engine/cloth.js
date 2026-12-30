// Clothes: fabric materials with recolouring, and keeping layers of cloth apart.
import * as THREE from 'three/webgpu';
import {normalsOf} from './body.js';
import {finishNormals} from './bound.js';
import {hangs} from './skirt.js';

// --- materials -----------------------------------------------------------------

const FABRICS = {
  cotton: {roughness: .88, sheen: .25, sheenRoughness: .8},
  crepe: {roughness: .84, sheen: .12, sheenRoughness: .7},
  canvas: {roughness: .92},
  denim: {roughness: .84, sheen: .2, sheenRoughness: .7},
  wool: {roughness: .92, sheen: .45, sheenRoughness: .75},
  knit: {roughness: .95, sheen: .5, sheenRoughness: .85},
  silk: {roughness: .56, sheen: .15, sheenRoughness: .4},
  spandex: {roughness: .6, sheen: .35, sheenRoughness: .5},
  leather: {roughness: .5, clearcoat: .12, clearcoatRoughness: .5},
  rubber: {roughness: .55},
  plastic: {roughness: .3, clearcoat: .3, clearcoatRoughness: .2},
  metal: {roughness: .38, metalness: .85},
  glass: {roughness: .05, clearcoat: 1, clearcoatRoughness: .02}
};

const CHEST = 1.2; // metres

const linear = Float32Array.from({length: 256}, (_, i) =>
  i <= 10 ? i / 255 / 12.92 : ((i / 255 + .055) / 1.055) ** 2.4);
const encoded = Uint8ClampedArray.from({length: 4097}, (_, i) => {
  const v = i / 4096;
  return Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055));
});
const toByte = v => encoded[Math.max(0, Math.min(4096, Math.round(v * 4096)))];
const lightness = (r, g, b) => (.2126 * linear[r] + .7152 * linear[g] + .0722 * linear[b]) ** (1 / 2.4);

/** RGBA pixels of a bitmap. */
function pixels(bitmap, width = bitmap.width, height = bitmap.height) {
  const canvas = new OffscreenCanvas(width, height), c = canvas.getContext('2d', {willReadFrequently: true});
  c.drawImage(bitmap, 0, 0, width, height);
  return c.getImageData(0, 0, width, height);
}

/** A cut-out image whose clear parts carry the colour of the cloth next to them, so edges get no halo. */
function bled(bitmap) {
  const {width, height} = bitmap, own = pixels(bitmap);
  const canvas = new OffscreenCanvas(width, height), c = canvas.getContext('2d', {willReadFrequently: true});
  c.drawImage(bitmap, 0, 0);
  c.globalCompositeOperation = 'destination-over';
  let small = bitmap;
  for (let s = 2; s <= 256; s *= 2) {
    const next = new OffscreenCanvas(Math.max(1, width / s), Math.max(1, height / s));
    next.getContext('2d').drawImage(small, 0, 0, next.width, next.height);
    small = next;
    for (let i = 0; i < 3; i++) c.drawImage(small, 0, 0, width, height);
  }
  const out = c.getImageData(0, 0, width, height);
  for (let i = 3; i < own.data.length; i += 4) {
    const a = own.data[i];
    if (a > 250) out.data.set(own.data.subarray(i - 3, i), i - 3);
    out.data[i] = a;
  }
  return out;
}

/**
 * Repaints regions of `image` in place. The weave stays: each pixel's lightness relative to its
 * region's mean carries over, toned down when a dark cloth turns light, where the same ratio
 * would look like stains. Where two regions meet, a pixel holds some of both colours: only what the
 * region gave to it is exchanged, or the old colour would stay as a line along every stripe.
 */
export function recolour(image, mask, tints) {
  const {data} = image, m = mask.data, n = data.length;
  tints.forEach((tint, channel) => {
    if (!tint) return;
    let sum = 0, weight = 0;
    const usual = [0, 0, 0];
    for (let i = 0; i < n; i += 4) {
      const w = m[i + channel];
      if (w < 128 || data[i + 3] < 128) continue;
      sum += w * lightness(data[i], data[i + 1], data[i + 2]);
      weight += w;
      for (let k = 0; k < 3; k++) usual[k] += w * data[i + k];
    }
    if (!weight) return;
    const mean = Math.max(.02, sum / weight), color = new THREE.Color(tint), goals = [color.r, color.g, color.b];
    const goal = Math.max(.02, (.2126 * color.r + .7152 * color.g + .0722 * color.b) ** (1 / 2.4));
    const contrast = Math.min(1, (mean / goal) ** .75);
    for (let i = 0; i < n; i += 4) {
      const w = m[i + channel] / 255;
      if (w < .01) continue;
      const own = w * w, ratio = 1 + (lightness(data[i], data[i + 1], data[i + 2]) / mean - 1) * contrast * own;
      const s = Math.max(0, ratio) ** 2.4;
      for (let k = 0; k < 3; k++) {
        const old = usual[k] / weight, was = old + (data[i + k] - old) * own;
        data[i + k] = Math.min(255, Math.max(0, data[i + k] + (toByte(goals[k] * s) - was) * w));
      }
    }
  });
  return image;
}

function finish(texture, color = true) {
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

async function regionsOf(library, {id, pak}) {
  if (pak.meta.regions) return pak.meta.regions;
  return (await library.index('wear')).find(item => item.id === id)?.regions ?? [];
}

const bit = (bits, i) => (bits[i >> 3] >> (i & 7)) & 1;

/** A jacket without the shirt it brings along. */
function withoutShirt({meta, arrays}) {
  const {index, own} = arrays, keep = [];
  const groups = meta.groups.map(g => {
    const start = keep.length;
    for (let i = g.start; i < g.start + g.count; i += 3) if (!bit(own, i / 3)) keep.push(index[i], index[i + 1], index[i + 2]);
    return {...g, start, count: keep.length - start, cut: .5};
  });
  return {meta: {...meta, groups}, arrays: {...arrays, index: index.constructor.from(keep), cover: arrays.open, own: null}};
}

/** Whether a garment lies on the chest, by its shape on the average body. */
export function onChest({arrays: {position: P}}) {
  for (let i = 0; i < P.length; i += 3) if (P[i + 1] > CHEST && Math.abs(P[i]) < .1) return true;
  return false;
}

/** Clothes [{pak}] as they are worn together: a jacket goes without its own shirt (`open`) when something else is worn below it there. */
export const together = clothes => clothes.map(w => (w.pak.arrays.own && clothes.some(({pak}) => pak.meta.layer < w.pak.meta.layer && onChest(pak))
  ? {...w, open: true, pak: w.pak.opened ??= withoutShirt(w.pak)} : w));

/** One material per group of a garment, in the colours the character chose. open: without its own shirt. */
export async function garmentMaterials(library, wear) {
  const pak = wear.open ? withoutShirt(wear.pak) : wear.pak, {meta} = pak, path = `wear/${wear.id}.pak`;
  const wanted = meta.mask === undefined || !wear.colors ? [] :
    (await regionsOf(library, wear)).slice(0, 3).map(r => wear.colors[r.name]);
  const drawn = new Map(), flat = new Map();
  const colorMap = async (i, cut, at = meta.mask) => {
    const [bitmap, mask, own] = await Promise.all([library.packImage(path, i), wanted.some(Boolean) && library.packImage(path, at), wear.open && library.packImage(path, meta.own)]);
    if (!cut && !mask) return finish(new THREE.Texture(bitmap));
    const image = cut ? bled(bitmap) : pixels(bitmap);
    if (mask) recolour(image, pixels(mask, image.width, image.height), wanted);
    if (own) pixels(own, image.width, image.height).data.forEach((v, k) => { if (k % 4 === 0) image.data[k + 3] = Math.min(image.data[k + 3], 255 - v); });
    return finish(new THREE.DataTexture(new Uint8Array(image.data.buffer), image.width, image.height));
  };
  const once = (map, key, make) => map.get(key) ?? map.set(key, make()).get(key);
  return Promise.all((meta.groups ?? [{}]).map(async g => {
    const material = new THREE.MeshPhysicalMaterial({
      ...FABRICS[g.fabric ?? 'cotton'], alphaTest: g.cut ?? 0,
      side: g.sides === 2 || g.cut && g.sides !== 1 || hangs(pak) ? THREE.DoubleSide : THREE.FrontSide, shadowSide: THREE.DoubleSide
    });
    material.name = `${wear.id} ${g.fabric ?? 'cotton'}`;
    if (material.sheen) material.sheenColor.set('#ffffff').multiplyScalar(.35);
    if (g.image !== undefined) material.map = await once(drawn, g.image, () => colorMap(g.image, g.cut, g.mask));
    if (g.normal !== undefined) {
      material.normalMap = await once(flat, g.normal, async () =>
        finish(new THREE.Texture(await library.packImage(path, g.normal)), false));
      if (g.repeat) { // a small piece of weave, laid side by side
        material.normalMap.repeat.setScalar(g.repeat);
        material.normalMap.userData.repeat = g.repeat;
      }
      material.normalScale.set(1, -1); // uvs run down the image
    }
    if (g.opacity !== undefined) Object.assign(material, {transparent: true, opacity: g.opacity, depthWrite: false});
    return material;
  }));
}

/** The mean colour of cloth, for plain cloth that can take its place. Vertices that `keep` refuses do not count, nor what is darker or lighter than the shares `from` and `to` of it. */
export function toneOf({index, groups, attributes: {uv}}, materials, keep, tone = new THREE.Color(), from = 0, to = 1) {
  const found = [];
  materials.forEach(({map}, i) => {
    if (!map) return;
    const {data, width, height} = map.image.data ? map.image : pixels(map.image), {start, count} = groups[i] ?? {start: 0, count: index.count};
    for (let t = start; t < start + count; t += 3) {
      const v = index.getX(t);
      if (!keep(v)) continue;
      const at = (c, size) => Math.floor((c - Math.floor(c)) * size), o = (at(uv.getY(v), height) * width + at(uv.getX(v), width)) * 4;
      if (data[o + 3] >= 128) found.push([data[o], data[o + 1], data[o + 2]]);
    }
  });
  if (from > 0 || to < 1) found.sort((a, b) => lightness(...a) - lightness(...b));
  const some = found.slice(Math.floor(found.length * from), Math.ceil(found.length * to));
  return some.length ? tone.setRGB(...[0, 1, 2].map(k => some.reduce((sum, c) => sum + linear[c[k]], 0) / some.length)) : tone.copy(materials[0].color);
}

// --- layers ----------------------------------------------------------------------

/** Triangles sorted into cubes, for quick questions about what a short line meets. */
class Grid {
  constructor(P, index, out, cell = .03) {
    Object.assign(this, {P, index, out, cell});
    const lo = this.lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const v of index) for (let k = 0; k < 3; k++) {
      const x = P[v * 3 + k];
      if (x < lo[k]) lo[k] = x;
      if (x > hi[k]) hi[k] = x;
    }
    const [nx, ny, nz] = this.size = lo.map((l, k) => index.length ? Math.floor((hi[k] - l) / cell) + 1 : 0);
    const start = this.start = new Uint32Array(nx * ny * nz + 1), box = new Int32Array(6);
    const each = f => {
      for (let t = 0; t < index.length; t += 3) {
        for (let k = 0; k < 3; k++) {
          const a = P[index[t] * 3 + k], b = P[index[t + 1] * 3 + k], c = P[index[t + 2] * 3 + k];
          box[k] = (Math.min(a, b, c) - lo[k]) / cell;
          box[k + 3] = (Math.max(a, b, c) - lo[k]) / cell;
        }
        for (let z = box[2]; z <= box[5]; z++) for (let y = box[1]; y <= box[4]; y++) {
          for (let x = box[0]; x <= box[3]; x++) f(x + nx * (y + ny * z), t);
        }
      }
    };
    each(c => { start[c + 1]++; });
    for (let c = 0; c < nx * ny * nz; c++) start[c + 1] += start[c];
    const items = this.items = new Uint32Array(start[nx * ny * nz]), fill = start.slice();
    each((c, t) => { items[fill[c]++] = t; });
    this.seen = new Int32Array(index.length / 3).fill(-1);
    this.query = 0;
  }

  /**
   * Meets the line p + t d (d of length 1) for t in [from, to]. Only faces that look the same way
   * as d count, by the direction away from the body, so the far side of a limb never does.
   * Returns the smallest t (first) or the largest, or NaN; the face is left in this.hit, this.u, this.v.
   */
  meet(px, py, pz, dx, dy, dz, from, to, first) {
    const {P, index, out, lo, size: [nx, ny, nz], cell, start, items, seen} = this, id = ++this.query;
    const steps = Math.ceil((to - from) / (cell * .5));
    let best = NaN;
    for (let s = 0; s <= steps; s++) {
      const at = from + (to - from) * s / steps;
      const x = Math.floor((px + dx * at - lo[0]) / cell), y = Math.floor((py + dy * at - lo[1]) / cell),
        z = Math.floor((pz + dz * at - lo[2]) / cell);
      if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue;
      const c = x + nx * (y + ny * z);
      for (let i = start[c]; i < start[c + 1]; i++) {
        const t = items[i], n = t / 3;
        if (seen[n] === id) continue;
        seen[n] = id;
        const a = index[t] * 3, b = index[t + 1] * 3, e = index[t + 2] * 3;
        if ((out[a] + out[b] + out[e]) * dx + (out[a + 1] + out[b + 1] + out[e + 1]) * dy
          + (out[a + 2] + out[b + 2] + out[e + 2]) * dz < .9) continue;
        const ax = P[a], ay = P[a + 1], az = P[a + 2];
        const ex = P[b] - ax, ey = P[b + 1] - ay, ez = P[b + 2] - az;
        const fx = P[e] - ax, fy = P[e + 1] - ay, fz = P[e + 2] - az;
        const qx = dy * fz - dz * fy, qy = dz * fx - dx * fz, qz = dx * fy - dy * fx;
        const det = ex * qx + ey * qy + ez * qz;
        if (Math.abs(det) < 1e-12) continue;
        const sx = px - ax, sy = py - ay, sz = pz - az, u = (sx * qx + sy * qy + sz * qz) / det;
        if (u < 0 || u > 1) continue;
        const rx = sy * ez - sz * ey, ry = sz * ex - sx * ez, rz = sx * ey - sy * ex;
        const v = (dx * rx + dy * ry + dz * rz) / det;
        if (v < 0 || u + v > 1) continue;
        const h = (fx * rx + fy * ry + fz * rz) / det;
        if (h < from || h > to || (first ? h >= best : h <= best)) continue;
        best = h;
        this.hit = t; this.u = u; this.v = v;
      }
    }
    return best;
  }
}

/** Direction away from the body at every vertex of a garment. */
function outward(pak, N) {
  const {bindIndex: at, bindWeight: w} = pak.arrays, k = at.shape[1], out = new Float32Array(at.shape[0] * 3);
  for (let i = 0; i < out.length; i += 3) {
    let x = 0, y = 0, z = 0;
    for (let j = i / 3 * k, end = j + k; j < end; j++) {
      const o = at[j] * 3;
      x += w[j] * N[o]; y += w[j] * N[o + 1]; z += w[j] * N[o + 2];
    }
    const l = Math.hypot(x, y, z) || 1;
    out[i] = x / l; out[i + 1] = y / l; out[i + 2] = z / l;
  }
  return out;
}

const GAP = .0035, CLOSE = .025, PRESSED = .006, SCARF = .015, WAIST = 1.04, NECK = 1.44; // metres; how far a stiff shoe presses a sock in, and a scarf what is below it; the waist and the neck of the average body

/** How far inner and outer cloth overlap, per vertex of each. Deeper than `deep` is something else. */
function overlaps(inner, outer, deep) {
  const push = new Float32Array(outer.out.length / 3), pull = new Float32Array(inner.out.length / 3);
  const {lo: a, hi: b} = inner.box, {lo: c, hi: d} = outer.box;
  if (a.some((l, k) => l > d[k] + GAP || c[k] > b[k] + GAP)) return null;
  let any = false;
  const [under, over] = [inner, outer].map(g => g.grid ??= new Grid(g.P, g.index, g.out));
  for (const v of outer.used) {
    const i = v * 3, {P, out} = outer;
    const t = under.meet(P[i], P[i + 1], P[i + 2], out[i], out[i + 1], out[i + 2], -GAP, deep, false);
    if (!(t > -GAP)) continue;
    any = true;
    push[v] = t + GAP;
    for (let k = 0; k < 3; k++) {
      const o = inner.index[under.hit + k];
      pull[o] = Math.max(pull[o], t + GAP);
    }
  }
  for (const v of inner.used) {
    const i = v * 3, {P, out} = inner;
    const t = over.meet(P[i], P[i + 1], P[i + 2], out[i], out[i + 1], out[i + 2], -deep, GAP, true);
    if (!(t < GAP)) continue;
    any = true;
    pull[v] = Math.max(pull[v], GAP - t);
    for (let k = 0; k < 3; k++) {
      const o = outer.index[over.hit + k];
      push[o] = Math.max(push[o], GAP - t);
    }
  }
  return any ? {push, pull} : null;
}

/**
 * Moves a garment along `out` by at least `need` per vertex (times sign), or as far as `room`
 * allows. The movement is spread smoothly over the body, so that neighbouring cloth, linings and
 * seams come along and no single point sticks out.
 */
function shift(g, need, sign, {field, sum, count, triangles}, room) {
  const {bindIndex: at, bindWeight: w} = g.pak.arrays, k = at.shape[1], same = g.pak.weld;
  // Both sides of a uv seam move alike, or the seam would open.
  for (const v of g.used) if (need[v] > need[same[v]]) need[same[v]] = need[v];
  for (const v of g.used) need[v] = need[same[v]];
  field.fill(0);
  for (const v of g.used) {
    if (!need[v]) continue;
    for (let j = v * k; j < v * k + k; j++) if (w[j] > 3000 && field[at[j]] < need[v]) field[at[j]] = need[v];
  }
  for (let round = 0; round < 3; round++) {
    sum.fill(0);
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i], b = triangles[i + 1], c = triangles[i + 2], s = field[a] + field[b] + field[c];
      if (s) { sum[a] += s; sum[b] += s; sum[c] += s; }
    }
    for (let i = 0; i < field.length; i++) if (sum[i]) field[i] = Math.max(field[i], sum[i] / count[i] / 3);
  }
  for (const v of g.used) {
    let s = 0;
    for (let j = v * k; j < v * k + k; j++) s += w[j] / 65535 * field[at[j]];
    s = Math.max(s, need[v]);
    if (room && s > room[v]) s = room[v];
    if (!s) continue;
    for (let c = 0; c < 3; c++) g.P[v * 3 + c] += g.out[v * 3 + c] * s * sign;
  }
  g.moved = true;
  g.grid = null;
}

/** How far each vertex could sink before it meets the skin, or something `deeper`, and no further than `most(height)`. */
function roomBelow({pak, P, out, used}, V, {deeper = 0, most = () => Infinity} = {}) {
  const {bindIndex: at, bindWeight: w} = pak.arrays, k = at.shape[1], room = new Float32Array(out.length / 3);
  for (const v of used) {
    let h = 0;
    for (let c = 0; c < 3; c++) {
      let base = 0;
      for (let j = v * k; j < v * k + k; j++) base += w[j] / 65535 * V[at[j] * 3 + c];
      h += (P[v * 3 + c] - base) * out[v * 3 + c];
    }
    room[v] = Math.min(most(pak.arrays.position[v * 3 + 1]), Math.max(0, h - GAP / 2) + deeper);
  }
  return room;
}

function boxOf(P, used) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const v of used) for (let k = 0; k < 3; k++) {
    lo[k] = Math.min(lo[k], P[v * 3 + k]);
    hi[k] = Math.max(hi[k], P[v * 3 + k]);
  }
  return {lo, hi};
}

/**
 * What lies below a loose top moves along with it where `there(height)` says so. Else a waistband comes
 * through the top when a leg is lifted, and the shoulder of a robe through a jacket when the arms go down.
 */
function follow(inner, outer, there) {
  const over = outer.grid ??= new Grid(outer.P, outer.index, outer.out), {P, out, geometry, pak} = inner, names = ['skinIndex', 'skinWeight'];
  const [from, amount] = names.map(n => outer.geometry.attributes[n].array), [bones, weights] = names.map(n => geometry.attributes[n].clone());
  for (const v of inner.used) {
    const i = v * 3, share = new Map();
    if (!there(pak.arrays.position[i + 1]) || !(over.meet(P[i], P[i + 1], P[i + 2], out[i], out[i + 1], out[i + 2], -CLOSE, CLOSE, true) <= CLOSE)) continue;
    [1 - over.u - over.v, over.u, over.v].forEach((part, c) => {
      for (let k = 0, o = outer.index[over.hit + c] * 4; k < 4; k++, o++) share.set(from[o], (share.get(from[o]) ?? 0) + amount[o] * part);
    });
    const most = [...share].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = most.reduce((s, [, w]) => s + w, 0);
    for (let k = 0; k < 4; k++) {
      bones.array[v * 4 + k] = most[k]?.[0] ?? 0;
      weights.array[v * 4 + k] = Math.round((most[k]?.[1] ?? 0) / sum * 65535);
    }
  }
  geometry.setAttribute('skinIndex', bones);
  geometry.setAttribute('skinWeight', weights);
}

/**
 * Keeps layers apart. Inner cloth is first pressed towards the skin as far as there is room, then
 * outer cloth is pushed off the skin and off what lies below it. Shoes, hats and other rigid
 * things keep their shape and pull in whatever is inside them. Garments must be sorted by layer
 * and already trimmed (parts hidden under others removed), so only what shows is worked on.
 *   garments: [{geometry, pak}], V: the person's vertices
 * Yields between its steps, for whoever wants to pause there; separate() goes through without a stop.
 */
export function* separating(garments, V, model) {
  if (!garments.length) return;
  const {start, count} = model.meta.groups.find(g => g.name === 'skin');
  const triangles = model.triangles.subarray(start, start + count);
  // Smooth directions: creases like the armpit would otherwise send neighbours different ways.
  let N = normalsOf(V, triangles);
  for (let round = 0; round < 3; round++) {
    const M = new Float32Array(N.length);
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i] * 3, b = triangles[i + 1] * 3, c = triangles[i + 2] * 3;
      for (let k = 0; k < 3; k++) {
        const s = N[a + k] + N[b + k] + N[c + k];
        M[a + k] += s; M[b + k] += s; M[c + k] += s;
      }
    }
    for (let i = 0; i < M.length; i += 3) {
      const l = Math.hypot(M[i], M[i + 1], M[i + 2]) || 1;
      M[i] /= l; M[i + 1] /= l; M[i + 2] /= l;
    }
    N = M;
  }
  const size = V.length / 3, spread = {triangles, field: new Float32Array(size), sum: new Float32Array(size), count: new Uint8Array(size)};
  for (const v of triangles) spread.count[v]++;
  const layers = garments.map(({geometry, pak}) => {
    const P = geometry.attributes.position.array, index = geometry.index.array, {meta} = pak;
    const used = [...new Set(index)], layer = meta.layer ?? 0;
    return {geometry, pak, P, index, used, layer, out: outward(pak, N), box: boxOf(P, used), rigid: meta.rigid, moved: false};
  });
  const hidden = new Uint8Array(V.length / 24 + 1), bare = [];
  for (const {pak} of garments) pak.arrays.cover?.forEach((bits, i) => { hidden[i] |= bits; });
  const covered = v => (hidden[v >> 3] >> (v & 7)) & 1;
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i], b = triangles[i + 1], c = triangles[i + 2];
    if (!(covered(a) && covered(b) && covered(c))) bare.push(a, b, c);
  }
  const usedSkin = [...new Set(bare)];
  const skin = {P: V, index: bare, used: usedSkin, out: N, box: boxOf(V, usedSkin), layer: -1};
  yield;

  for (let round = 0; round < 2; round++) {
    for (const [i, outer] of layers.entries()) {
      const hung = outer.layer > 7 && outer.layer < 8; // round the neck, on top of a headscarf however wide it is there
      for (const inner of [skin, ...layers.slice(0, i)]) {
        if (inner.layer === outer.layer || (outer.rigid && (inner.rigid || inner === skin))) continue;
        const found = overlaps(inner, outer, inner === skin ? .02 : hung ? .12 : .045);
        yield;
        if (!found) continue;
        if (outer.rigid) shift(inner, found.pull, -1, spread, roomBelow(inner, V, {deeper: PRESSED}));
        else if (round || inner.rigid || inner === skin || hung) shift(outer, found.push, 1, spread);
        // A scarf lies on a loose tunic and does not press it flat, only a collar that stands up below the chin.
        else shift(inner, found.pull, -1, spread, roomBelow(inner, V, {most: y => (outer.layer === 7 && y < NECK ? SCARF : Infinity)}));
      }
    }
  }
  for (const {geometry, pak, moved} of layers) if (moved) finishNormals(geometry, pak);
  const tops = layers.filter(l => l.layer > 2 && l.layer < 6 && !l.rigid && !hangs(l.pak));
  for (const inner of layers) for (const outer of tops) {
    if (inner.rigid || inner.layer >= outer.layer) continue;
    follow(inner, outer, y => (y <= WAIST ? inner.layer <= 2 : y > CHEST && outer.layer >= 5));
  }
}

export const separate = (...args) => void [...separating(...args)];

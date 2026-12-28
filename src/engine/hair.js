// Hair, brows, lashes and beards: any colour, fitted to the person's own head, and with
// long parts that swing (see swing.js).
import * as THREE from 'three/webgpu';
import {addFaceMorphs, boundGeometry, finishNormals} from './bound.js';
import {lidsOf} from './face.js';
import {packedImage} from '../lib/pak.js';
import {Swing} from './swing.js';

const MIDDLE = 204; // the lightness that shows the hair colour as chosen
const CENTRE = [0, 1.6, .035]; // middle of the skull on the average body
const HEAD_BONE = 5;
const W = 72, H = 40; // cells of a Dome
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Cells of a Dome's row that lie as far apart as neighbours do at its middle: they get narrow towards the crown. */
const apart = row => Math.min(W / 2, Math.ceil(.9 / Math.max(.02, Math.sin(row / (H - 1) * Math.PI))));

/** Loads what a hair item needs: {...item, pak, maps}. */
export async function loadHair(library, item) {
  const path = `hair/${item.id}.pak`, pak = await library.pak(path);
  const relief = new Set(pak.meta.groups.map(g => g.normal));
  const maps = await Promise.all(pak.meta.images.map(async (image, i) => {
    if (relief.has(i)) return reliefMap(await packedImage(pak, image, {colorSpaceConversion: 'none'}));
    const strands = await library.once(`${path} strands ${i}`, async () => readStrands(await packedImage(pak, image)));
    return dye(strands, item.color ?? '#2b1d14');
  }));
  return {...item, pak, maps};
}

/** The bumps of braids and the like, as a normal map. */
function reliefMap(bitmap) {
  return Object.assign(new THREE.Texture(bitmap), {flipY: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8, needsUpdate: true});
}

/** Lightness and alpha of every pixel of a strand picture. */
function readStrands(bitmap) {
  const {width, height} = bitmap, g = new OffscreenCanvas(width, height).getContext('2d', {willReadFrequently: true});
  g.drawImage(bitmap, 0, 0);
  bitmap.close();
  const {data} = g.getImageData(0, 0, width, height), light = new Uint8Array(width * height), alpha = new Uint8Array(width * height);
  // a canvas forgets the colour of clear pixels; the usual lightness keeps edges from going dark
  for (let i = 0; i < light.length; i++) { alpha[i] = data[i * 4 + 3]; light[i] = alpha[i] > 12 ? data[i * 4] : MIDDLE; }
  return {width, height, light, alpha};
}

/** What a hair colour looks like in the shade, as chosen and where it catches the light (linear): {dark, base, pale, spread: how much strands differ}. */
function shadesOf(color) {
  const base = new THREE.Color(color), hsl = base.getHSL({}, THREE.SRGBColorSpace);
  const warm = hsl.h > .04 && hsl.h < .2 && hsl.s > .08, grey = Math.max(0, 1 - hsl.s * 6);
  // In fair hair every strand shows, ash beside gold; in one even yellow it looks like plastic.
  const fair = warm ? clamp((hsl.l - .4) / .25, 0, 1) : 0;
  const dark = new THREE.Color().setHSL(warm ? hsl.h * (.72 + .16 * fair) : hsl.h, Math.min(1, hsl.s * (1.12 - .42 * fair)), hsl.l * (.24 + .3 * hsl.l + .12 * grey * hsl.l), THREE.SRGBColorSpace);
  const pale = new THREE.Color().setHSL(hsl.h, hsl.s * (.86 - .14 * fair), Math.min(1, hsl.l * (1.25 - .2 * hsl.l) + .035), THREE.SRGBColorSpace);
  // The stage's tone mapping takes away a few percent of grey, which would turn dark browns orange.
  for (const c of [dark, base, pale]) {
    const low = Math.min(c.r, c.g, c.b), veil = .7 * (low < .04 ? Math.sqrt(low / 6.25) - low : .04);
    c.r += veil; c.g += veil; c.b += veil;
  }
  return {dark, base, pale, spread: 1 + .6 * fair};
}

/** Paints strands in any hair colour: richer in the shade, paler where they catch the light. */
function dye({width, height, light, alpha}, color) {
  const {dark, base, pale, spread} = shadesOf(color);
  // stored relative to the brightest shade, so dark hair keeps its fine steps
  const top = Math.min(1, Math.max(pale.r, pale.g, pale.b)), table = new Uint8Array(1024), c = new THREE.Color();
  for (let i = 0; i < 256; i++) {
    const t = clamp(MIDDLE + (i - MIDDLE) * spread, 0, 255);
    if (t < MIDDLE) c.copy(dark).lerp(base, t / MIDDLE); else c.copy(base).lerp(pale, (t - MIDDLE) / (255 - MIDDLE));
    c.multiplyScalar(1 / top).convertLinearToSRGB();
    table.set([c.r, c.g, c.b].map(v => 255 * Math.min(1, v)), i * 4);
  }
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < light.length; i++) {
    const t = light[i] * 4, o = i * 4;
    data[o] = table[t]; data[o + 1] = table[t + 1]; data[o + 2] = table[t + 2]; data[o + 3] = alpha[i];
  }
  const map = new THREE.DataTexture(data, width, height);
  Object.assign(map, {colorSpace: THREE.SRGBColorSpace, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true});
  map.userData.top = top;
  return map;
}

/** What growBeard() asks for the colour of a hair: (0 dark .. 1 pale, whether it is a grey one, out). */
export function strandColours(color) {
  const own = shadesOf(color), grey = shadesOf('#a29d96');
  return (t, white, out) => {
    const {dark, base, pale} = white ? grey : own, [a, b, k] = t < .5 ? [dark, base, t * 2] : [base, pale, t * 2 - 1];
    out[0] = a.r + (b.r - a.r) * k; out[1] = a.g + (b.g - a.g) * k; out[2] = a.b + (b.b - a.b) * k;
    return out;
  };
}

/** Distance from the middle of the head to a surface, in every direction. */
class Dome {
  /** farthest: keeps the outermost of several points in one direction, otherwise the innermost. */
  constructor(centre, farthest) {
    this.centre = centre;
    this.none = farthest ? 0 : 9;
    this.pick = farthest ? Math.max : Math.min;
    this.r = new Float32Array(W * H).fill(this.none);
  }

  /** Where a point lies: across (0..W), down (0..H - 1) and its distance. */
  place(x, y, z) {
    const [cx, cy, cz] = this.centre, dx = x - cx, dy = y - cy, dz = z - cz, r = Math.hypot(dx, dy, dz) || 1e-6;
    return [(Math.atan2(dx, dz) / (2 * Math.PI) + .5) * W, Math.acos(clamp(dy / r, -1, 1)) / Math.PI * (H - 1), r];
  }

  add(x, y, z) {
    const [u, v, r] = this.place(x, y, z), i = Math.round(v) * W + Math.floor(u) % W;
    this.r[i] = this.pick(this.r[i], r);
  }

  /** Fills gaps from their neighbours, then evens out steps. `known`: 1 where there were points, 0 far from any. */
  finish() {
    this.known = new Dome(this.centre, true);
    this.r.forEach((r, i) => { if (r !== this.none) this.known.r[i] = 1; });
    this.known.around(Math.max).around(Math.min).soften(2);
    for (let round = 0; round < 5; round++) {
      const from = this.r.slice();
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const own = from[j * W + i];
        if (own !== this.none && round < 4) continue;
        let sum = 0, weight = 0;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
          const r = from[clamp(j + b, 0, H - 1) * W + (i + a * apart(j) + W) % W], w = a || b ? 1 : 4;
          if (r !== this.none) { sum += r * w; weight += w; }
        }
        if (weight) this.r[j * W + i] = own === this.none ? sum / weight : this.pick(own, sum / weight);
      }
    }
    return this;
  }

  soften(rounds) {
    for (; rounds; rounds--) {
      const from = this.r.slice(), at = (i, j) => from[clamp(j, 0, H - 1) * W + (i + W) % W];
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) this.r[j * W + i] = (at(i, j) * 2 + at(i + 1, j) + at(i - 1, j) + at(i, j + 1) + at(i, j - 1)) / 6;
    }
  }

  /** Gives each cell the most or the least of itself and its neighbours. */
  around(pick) {
    const from = this.r.slice();
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) for (let b = -1; b <= 1; b++) for (let a = -apart(j); a <= apart(j); a++) {
      this.r[j * W + i] = pick(this.r[j * W + i], from[clamp(j + b, 0, H - 1) * W + (i + a + W) % W]);
    }
    return this;
  }

  /** Lets the surface open outwards past its rim instead of ending there. */
  flare(slope, reach = 12) {
    for (let round = 0; round < reach; round++) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const across = .1 * 2 * Math.PI / W * Math.max(.2, Math.sin(j / (H - 1) * Math.PI)) * slope, down = .1 * Math.PI / (H - 1) * slope;
      this.r[j * W + i] = Math.min(this.r[j * W + i], this.r[j * W + (i + 1) % W] + across, this.r[j * W + (i + W - 1) % W] + across,
        this.r[Math.max(0, j - 1) * W + i] + down, this.r[Math.min(H - 1, j + 1) * W + i] + down);
    }
    return this;
  }

  at(u, v) {
    const x = u - .5, i = Math.floor(x), j = Math.min(H - 2, Math.floor(v)), a = x - i, b = v - j;
    const r = (p, q) => this.r[q * W + (p + W) % W];
    return (r(i, j) * (1 - a) + r(i + 1, j) * a) * (1 - b) + (r(i, j + 1) * (1 - a) + r(i + 1, j + 1) * a) * b;
  }
}

const isEar = (T, o) => Math.abs(T[o]) > .076 && T[o + 1] > 1.53 && T[o + 1] < 1.615 && T[o + 2] < .07;

/** Domes of a head: the skull alone, and with its ears. */
function headDomes(model, V, centre) {
  const T = model.a.position, skull = new Dome(centre, true), ears = new Dome(centre, true);
  for (const v of model.headSkin) {
    const o = v * 3;
    if (!isEar(T, o)) skull.add(V[o], V[o + 1], V[o + 2]);
    ears.add(V[o], V[o + 1], V[o + 2]);
  }
  return [skull.finish(), ears.finish()];
}

function headSkin(model) {
  const {start, count} = model.meta.groups[0], T = model.a.position, out = new Set();
  for (const v of model.triangles.subarray(start, start + count)) {
    if (T[v * 3 + 1] > (T[v * 3 + 2] > .06 ? 1.47 : 1.53) && Math.abs(T[v * 3]) < .13) out.add(v); // skull and jaw, no neck
  }
  return [...out];
}

/** Inside of the hats someone wears, seen from the middle of the head. */
function hatDome(human, centre) {
  const dome = new Dome(centre, false);
  for (const mesh of human.group.children) {
    if (mesh.userData.wear?.pak.meta.hair !== 'cap') continue;
    const P = mesh.geometry.attributes.position.array, index = mesh.geometry.index.array;
    for (let t = 0; t < index.length; t += 3) for (let a = 0; a <= 4; a++) for (let b = 0; a + b <= 4; b++) {
      const w = [a / 4, b / 4, 1 - (a + b) / 4], p = [0, 1, 2].map(k => w[0] * P[index[t] * 3 + k] + w[1] * P[index[t + 1] * 3 + k] + w[2] * P[index[t + 2] * 3 + k]);
      dome.add(...p);
    }
  }
  dome.around(Math.min); // so that nothing between the points is missed
  if (dome.r[0] < dome.none) return dome.flare(.45);
  // a headband: the row along its middle, all the way round, above which big hair stands up again
  const middle = Array.from({length: W}, (_, i) => {
    const rows = Array.from({length: H}, (_, j) => j).filter(j => dome.r[j * W + i] < dome.none);
    return rows.length ? (rows[0] + rows.at(-1)) / 2 : 0;
  });
  return Object.assign(dome.flare(.8, H / 2), {middle});
}

export class Hair {
  constructor(human, item, V, hidden = 'keep') {
    const {pak} = item, {meta} = pak;
    this.human = human;
    this.item = item;
    const geometry = this.geometry = boundGeometry(pak, human.model, V);
    if (meta.kind === 'hair') this.clearHead(V, hidden === 'cap');
    const {blink, wink_left, wink_right} = lidsOf(human.spec), P = geometry.attributes.position.array;
    if (pak.arrays.blink && blink + wink_left + wink_right) for (let i = 0; i < P.length; i += 3) this.shift(P, pak.arrays.blink, Math.min(1, blink + (pak.arrays.position[i] > 0 ? wink_left : wink_right)), i, i + 3);
    const skeleton = meta.chains ? this.hang(V) : human.skeleton;
    this.mesh = new THREE.SkinnedMesh(geometry, this.paint());
    this.mesh.name = item.id;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = meta.kind === 'hair' || meta.grown && meta.long > 8;
    this.mesh.receiveShadow = true;
    this.mesh.bind(skeleton, new THREE.Matrix4());
  }

  shift(to, by, amount, from = 0, end = to.length) { for (let i = from; i < end; i++) to[i] += by[i] * amount; }

  /** Face movements (blink first), as body displacements. Lashes also turn when the lids close. */
  addLive(live) {
    const {pak} = this.item;
    addFaceMorphs(this.geometry, pak, live);
    if (pak.arrays.blink) this.shift(this.geometry.morphAttributes.position[0].array, pak.arrays.blink, 1);
    this.mesh.updateMorphTargets();
  }

  /** Keeps hair as far out of this person's skin as it is on the average head, and under a hat. */
  clearHead(V, capped) {
    const {human: {model}, item: {pak}, geometry} = this, T = model.a.position;
    const P = geometry.attributes.position.array, P0 = pak.arrays.position, centre = CENTRE.slice(), skin = model.headSkin ??= headSkin(model);
    // the middle moves with the skull, whatever the person's height
    for (const v of skin) for (let k = 0; k < 3; k++) centre[k] += (V[v * 3 + k] - T[v * 3 + k]) / skin.length;
    const usual = model.headDomes ??= headDomes(model, T, CENTRE), own = headDomes(model, V, centre), hat = capped ? hatDome(this.human, centre) : null;
    const drawn = new Set(); // short hair on the skin itself, which it cannot leave
    for (const {start, count, soft} of pak.meta.groups) if (soft) for (const v of geometry.index.array.subarray(start, start + count)) drawn.add(v);
    for (let o = 0; o < P.length; o += 3) {
      const flat = drawn.has(o / 3);
      if (P0[o + 1] < 1.48 || flat && !hat) continue;
      const [u0, v0, r0] = usual[0].place(P0[o], P0[o + 1], P0[o + 2]);
      const high = clamp((P0[o + 1] - 1.48) / .06, 0, 1), [fade, under] = usual.map(d => high * clamp(d.known.at(u0, v0) * 2 - 1, 0, 1)); // the domes say nothing about the neck
      if (!under) continue;
      const [u, v, r] = own[0].place(P[o], P[o + 1], P[o + 2]);
      let to = r;
      for (let d = 0; d < 2 && !flat; d++) {
        const gap = r0 - usual[d].at(u0, v0), out = own[d].at(u, v) + clamp(gap, .002, .008) - r;
        if (out > 0) to = Math.max(to, r + out * clamp(1 + gap / .005, 0, 1)); // hair under or behind the ear stays there
      }
      to = r + Math.min(to - r, .03) * fade;
      if (hat) {
        const skin = own[0].at(u, v), room = Math.max(.0015, hat.at(u, v) - .005 - skin), x = (to - skin) / room;
        const ear = Math.min(to, own[1].at(u, v) + .003, hat.at(u, v) - .005);
        if (x > .5 && !flat) to += (Math.max(ear, skin + room * (1 - .5 * Math.exp(1 - 2 * x))) - to) * under;
        const free = hat.middle ? clamp((r - hat.at(u, v) - .03) / .008, 0, 1) * clamp((hat.middle[Math.floor(u) % W] - v) / 2 + .5, 0, 1) : 0;
        to = Math.min(to, r + (hat.at(u, v) - .0015 - r) * under); // a hat may sit on the very skin
        to += (r - to) * free;
      }
      const s = to / r;
      for (let k = 0; k < 3; k++) P[o + k] = centre[k] + (P[o + k] - centre[k]) * s;
    }
    if (pak.meta.overEars || hat) this.overEars(V, usual, hat, own[1]); // a hat presses hair on the ears that else stands off them
    finishNormals(geometry, pak);
    const N = geometry.attributes.normal.array, n = new THREE.Vector3(), out = new THREE.Vector3(), done = new Set();
    for (const {start, count, round, normal} of pak.meta.groups) if (round || normal !== undefined) { // lit like the ball of hair they stand in
      for (const v of geometry.index.array.subarray(start, start + count)) {
        if (done.has(v)) continue;
        done.add(v);
        out.fromArray(P, v * 3).sub(n.fromArray(centre));
        if (!round) out.y = Math.max(0, out.y); // hanging locks face away from the neck, not down
        out.normalize();
        const facing = n.fromArray(N, v * 3).dot(out);
        // the renderer turns round what is seen from behind, so a lock that faces the head has to go on doing so
        n.multiplyScalar(.45).addScaledVector(out, round ? 1 : clamp(facing * 3, -1, 1)).normalize().toArray(N, v * 3);
      }
    }
  }

  /** Lays hair that hangs beside the head over this person's ears, however far they stick out. */
  overEars(V, [skull, ears], hat, own) {
    const {human: {model}, item: {pak}, geometry} = this, T = model.a.position, P = geometry.attributes.position.array, P0 = pak.arrays.position;
    const on = pak.meta.groups[0], loose = [...new Set(geometry.index.array.subarray(on.start, on.start + on.count))].filter(v => {
      const [x, y, z] = P0.subarray(v * 3, v * 3 + 3);
      if (Math.abs(x) < .05 || Math.abs(y - 1.57) > .08 || Math.abs(z - .03) > .06) return false;
      const [u, down, r] = skull.place(x, y, z);
      return r - skull.at(u, down) > .003 && (pak.meta.overEars || r > ears.at(u, down));
    });
    for (const side of [-1, 1]) {
      const ear = model.headSkin.filter(v => T[v * 3] * side > 0 && isEar(T, v * 3));
      const hair = loose.filter(v => P[v * 3] * side > 0).map(v => {
        const x = P[v * 3] * side, y = P[v * 3 + 1], z = P[v * 3 + 2];
        let least = 0;
        for (const e of ear) {
          const dy = y - V[e * 3 + 1], dz = z - V[e * 3 + 2];
          least = Math.max(least, V[e * 3] * side + .005 - (dy > 0 ? .9 : .6) * Math.max(0, Math.hypot(dy, dz) - .008));
        }
        return {o: v * 3, x, y, z, need: .004 * Math.log1p(Math.exp((least - x) / .004))};
      });
      // the outermost hair says how far, and what lies beneath moves with it, so that no layer comes through another
      const top = hair.filter(a => !hair.some(b => b.x > a.x + .002 && Math.hypot(a.y - b.y, a.z - b.z) < .006));
      for (const a of hair) {
        let sum = 0, weight = 1e-9;
        for (const b of top) {
          const w = Math.exp(-((a.y - b.y) ** 2 + (a.z - b.z) ** 2) / .006 ** 2);
          sum += w * b.need; weight += w;
        }
        let by = sum / weight;
        if (hat) { // no farther than the hat lets it, or the ear beneath its brim
          const [u, down, r] = own.place(side * (a.x + by), a.y, a.z);
          by = clamp(by - r + Math.max(hat.at(u, down) - .002, own.at(u, down) + .005), 0, by);
        }
        P[a.o] += side * by;
      }
    }
  }

  /** Materials, and shading per vertex: darker between locks and at the roots, lighter at the tips. */
  paint() {
    if (this.item.pak.meta.grown) { // single hairs, which have their colours already
      const {r, g, b} = new THREE.Color(this.item.color ?? '#000'), light = Math.min(1, 2 * (.3 * r + .6 * g + .1 * b));
      return [new THREE.MeshPhysicalMaterial({vertexColors: true, side: THREE.DoubleSide, roughness: .52, ior: 1.6, specularIntensity: .5 - .25 * light})];
    }
    const {geometry, item: {pak, maps, color}} = this, {tone} = pak.arrays, {groups} = pak.meta, n = geometry.attributes.position.count;
    // light hair shows less of the sky, which would turn its shaded side grey
    const {r, g, b} = new THREE.Color(color ?? '#000'), light = Math.min(1, 2 * (.3 * r + .6 * g + .1 * b)), sheen = 1 - .55 * light;
    if (tone) { // light passes through fair hair, so its depths are never as dark
      const shade = geometry.attributes.color?.array ?? new Uint8Array(n * 3), depth = 1 - .4 * light;
      for (let i = 0; i < n; i++) {
        const l = ((.3 + .7 * tone[i * 2] / 255) * (.72 + .28 * Math.sqrt(tone[i * 2 + 1] / 255))) ** depth;
        shade[i * 3] = 255 * l ** .92; shade[i * 3 + 1] = 255 * l; shade[i * 3 + 2] = 255 * l ** 1.06;
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(shade, 3, true));
    }
    const make = (g, soft) => {
      const map = maps[g.image], gain = Math.min(1, 1.15 * map.userData.top), gloss = g.gloss ?? 1;
      return new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(gain, gain, gain), map, vertexColors: !!tone, side: g.round ? THREE.FrontSide : THREE.DoubleSide,
        // a high ior with little intensity: bright highlights, but no grey sheen at grazing angles
        roughness: .85 - .4 * gloss, ior: 1.45 + .4 * gloss, specularIntensity: (.3 + .25 * gloss) * sheen, specularColorMap: map,
        ...(g.normal === undefined ? {bumpMap: map, bumpScale: .4} : {normalMap: maps[g.normal], normalScale: new THREE.Vector2(1, 1).multiplyScalar(1 - .75 * light)}),
        // what lies on the skin wins over it, however the face is curved
        ...(g.soft ? {polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4} : {}),
        ...(soft ? {transparent: true, depthWrite: false, alphaTest: g.soft ? .02 : .25, forceSinglePass: true} : {alphaTest: g.cut})
      });
    };
    // The body of the hair is solid; its soft edges are blended over it in a second pass.
    // Hair lying on the skin (brows, stubble) is soft throughout.
    const solid = groups.filter(g => !g.soft), all = [...solid.map(g => [g, false]), ...groups.map(g => [g, true])];
    geometry.clearGroups();
    all.forEach(([g], i) => geometry.addGroup(g.start, g.count, i));
    return all.map(([g, soft]) => make(g, soft));
  }

  /** Bones and solver for the swinging parts; returns the skeleton that includes them. */
  hang(V) {
    const {human, item} = this, {model, rig, joints: J} = human, T = model.a.position;
    const head = this.head = rig.byName.get('head'), headAt = J.subarray(HEAD_BONE * 3, HEAD_BONE * 3 + 3);
    const bones = [], inverses = [], chains = [];
    for (const c of item.pak.meta.chains) {
      const rest = new Float32Array(c.bones.length * 3), a = c.bones[0].anchor * 3;
      c.bones.forEach(({pos}, i) => {
        for (let k = 0; k < 3; k++) rest[i * 3 + k] = pos[k] + V[a + k] - T[a + k] - headAt[k];
        const bone = new THREE.Bone(), o = i * 3;
        bone.name = `${item.id}_${chains.length}_${i}`;
        if (i) bone.position.set(rest[o] - rest[o - 3], rest[o + 1] - rest[o - 2], rest[o + 2] - rest[o - 1]);
        else bone.position.set(rest[0], rest[1], rest[2]);
        (i ? bones.at(-1) : head).add(bone);
        bones.push(bone);
        inverses.push(new THREE.Matrix4().makeTranslation(-rest[o] - headAt[0], -rest[o + 1] - headAt[1], -rest[o + 2] - headAt[2]));
      });
      chains.push({...c, rest, bones: bones.slice(-c.bones.length)});
    }
    this.bones = bones;
    this.swing = new Swing(chains, bodyBalls(human, V, chains, headAt));
    this.matrices = rig.bones.map(b => b.matrixWorld.elements);
    return this.skeleton = rig.skeleton(bones, inverses);
  }

  /** Moves the swinging parts along with a body that changed its shape. The mesh itself is moved in build.js. */
  refit(V) {
    if (!this.swing) return;
    const {human: {model, rig, joints: J}, swing: {chains, rest}, skeleton} = this, T = model.a.position, h = HEAD_BONE * 3;
    let n = rig.bones.length;
    this.item.pak.meta.chains.forEach((c, i) => {
      const {from, bones} = chains[i], a = c.bones[0].anchor * 3;
      c.bones.forEach(({pos}, j) => {
        const at = pos.map((p, k) => p + V[a + k] - T[a + k]), o = (from + j) * 3;
        for (let k = 0; k < 3; k++) rest[o + k] = at[k] - J[h + k];
        skeleton.boneInverses[n++].makeTranslation(-at[0], -at[1], -at[2]);
      });
      bones[0].position.fromArray(rest, from * 3);
    });
  }

  update(dt) {
    if (!this.swing) return;
    const {swing, head, human: {player, rig}} = this;
    // Walks are drawn on the spot: the air moves past instead.
    const [x, z] = player.current?.clip.meta.travel ?? [0, 0], speed = -.3 * rig.restHips.y * player.speed, m = rig.root.parent.matrixWorld.elements;
    swing.update(dt, head.matrixWorld.elements, this.matrices, [(m[0] * x + m[8] * z) * speed, (m[2] * x + m[10] * z) * speed]);
    this.pose();
  }

  pose() {
    const {swing: {x, chains}, head} = this;
    head.matrixWorld.decompose(P0, HEAD, S);
    for (const c of chains) {
      Q0.copy(HEAD);
      for (let k = 0; k < c.count - 1; k++) {
        const o = (c.from + k) * 3, bone = c.bones[k];
        A.copy(c.bones[k + 1].position).normalize().applyQuaternion(Q0);
        B.set(x[o + 3] - x[o], x[o + 4] - x[o + 1], x[o + 5] - x[o + 2]).normalize();
        Q1.setFromUnitVectors(A, B).multiply(Q0);
        bone.quaternion.copy(Q0.invert().multiply(Q1));
        Q0.copy(Q1);
      }
      c.bones[0].updateMatrixWorld(true);
    }
  }

  dispose() {
    for (const c of this.swing?.chains ?? []) c.bones[0].removeFromParent();
    this.skeleton?.dispose();
  }
}

const P0 = new THREE.Vector3(), S = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
const HEAD = new THREE.Quaternion(), Q0 = new THREE.Quaternion(), Q1 = new THREE.Quaternion();

/** Body vertices, evenly spread, that hair may touch: picked once on the average body. */
function samples(model) {
  if (model.hairSamples) return model.hairSamples;
  const {position: T, skinIndex, skinWeight} = model.a, {start, count} = model.meta.groups[0], names = model.meta.bones;
  const kinds = {head: [.07, .05], neck: [.045, .03], other: [.06, .035]}, taken = new Map(), out = [], seen = new Set();
  const cell = (x, y, z) => `${Math.floor(x / .05)},${Math.floor(y / .05)},${Math.floor(z / .05)}`;
  for (let i = start; i < start + count; i += 7) {
    const v = model.triangles[i], x = T[v * 3], y = T[v * 3 + 1], z = T[v * 3 + 2];
    if (seen.has(v) || y < .85) continue;
    seen.add(v);
    let best = v * 4;
    for (let k = best; k < v * 4 + 4; k++) if (skinWeight[k] > skinWeight[best]) best = k;
    const bone = skinIndex[best], name = names[bone];
    if (/elbow|hand|leg|eye/.test(name)) continue;
    // the ears and the face's small forms are too fine for these
    if (name === 'head' && (Math.abs(x) > .078 || (z > .1 && y < 1.6))) continue;
    const [radius, apart] = kinds[name] ?? kinds.other;
    let free = true;
    for (let a = -1; a <= 1 && free; a++) for (let b = -1; b <= 1 && free; b++) for (let c = -1; c <= 1 && free; c++) {
      for (const s of taken.get(cell(x + a * .05, y + b * .05, z + c * .05)) ?? []) {
        if ((s.x - x) ** 2 + (s.y - y) ** 2 + (s.z - z) ** 2 < apart * apart) { free = false; break; }
      }
    }
    if (!free) continue;
    const s = {v, x, y, z, bone, radius, own: name === 'head', tris: []};
    taken.set(cell(x, y, z), [...taken.get(cell(x, y, z)) ?? [], s]);
    out.push(s);
  }
  const at = new Map(out.map(s => [s.v, s])), t = model.triangles;
  for (let i = start; i < start + count; i += 3) for (let k = 0; k < 3; k++) at.get(t[i + k])?.tris.push(t[i], t[i + 1], t[i + 2]);
  return model.hairSamples = out;
}

/** Balls just under this person's skin (or clothes) near the hair, to keep it out of the body. */
function bodyBalls(human, V, chains, headAt) {
  const {model, rig} = human, near = [], found = [];
  for (const c of chains) for (let i = 0; i < c.rest.length; i += 3) near.push([c.rest[i] + headAt[0], c.rest[i + 1] + headAt[1], c.rest[i + 2] + headAt[2]]);
  for (const s of samples(model)) {
    const o = s.v * 3, p = [V[o], V[o + 1], V[o + 2]];
    const reach = s.own ? .17 : .26;
    if (!near.some(q => (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2 < reach ** 2)) continue;
    const n = [0, 0, 0];
    for (let i = 0; i < s.tris.length; i += 3) {
      const a = s.tris[i] * 3, b = s.tris[i + 1] * 3, c = s.tris[i + 2] * 3;
      const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2];
      const vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
      n[0] += uy * vz - uz * vy; n[1] += uz * vx - ux * vz; n[2] += ux * vy - uy * vx;
    }
    const l = Math.hypot(...n) || 1;
    found.push({...s, p, n: n.map(k => k / l), cloth: 0});
  }
  const bottom = Math.min(...found.map(s => s.p[1])) - .03, skinOnly = found.filter(s => !s.own);
  for (const mesh of human.group.children) {
    if (!mesh.userData.wear) continue;
    const P = mesh.geometry.attributes.position.array, hat = mesh.userData.wear.pak.meta.hair === 'cap';
    for (let o = 0; o < P.length; o += 3) {
      if (P[o + 1] < bottom) continue;
      for (const s of skinOnly) {
        const x = P[o] - s.p[0], y = P[o + 1] - s.p[1], z = P[o + 2] - s.p[2];
        const high = x * s.n[0] + y * s.n[1] + z * s.n[2], far = x * x + y * y + z * z;
        if (far < .0016) s.cloth = Math.max(s.cloth, high);
        // a loose shirt spans the hollow of a back; at the sides this would find the sleeves
        else if (!hat && high < .09 && far - high * high < .0009 && Math.abs(s.n[0]) < .5) s.cloth = Math.max(s.cloth, high);
      }
    }
  }
  return found.map(({p, n, cloth, own, bone, radius}) => {
    const j = own ? headAt : rig.rest.subarray(bone * 3, bone * 3 + 3);
    const size = radius + Math.max(0, cloth - .04); // a small ball far out would push hair in from below
    return {bone: own ? HEAD_BONE : bone, own, radius: size, at: p.map((q, k) => q + n[k] * (cloth - size) - j[k])};
  });
}

// The surfaces of the town as two texture arrays that change while they are in use: a small version first, the sharp one as soon as it is here.
import * as THREE from 'three/webgpu';
import {texture} from 'three/tsl';

const LAYERS_A_FRAME = 4;

function arrayOf(data, size, layers, srgb, anisotropy) {
  const t = new THREE.DataArrayTexture(data, size, size, layers);
  return Object.assign(t, {colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy, needsUpdate: true});
}

export class Skins {
  /** small, middle, large: addresses of the packs with 128, 256 and 512 pixels. albedo and relief are texture nodes; their pictures change, the materials that read them stay. */
  constructor(renderer, {small, middle, large}) {
    const grey = srgb => texture(arrayOf(new Uint8Array(4).fill(128), 1, 1, srgb, 1));
    Object.assign(this, {renderer, small, middle, large, size: 0, bumps: 0, turn: 0, albedo: grey(true), relief: grey(false)});
  }

  /** Away from the page, in a worker that goes home afterwards: it has held a hundred megabytes. */
  unpack(buffer, size, bumps) {
    const worker = new Worker(new URL('./unpack-worker.js', import.meta.url), {type: 'module', name: 'surfaces'});
    return new Promise((done, fail) => {
      worker.onmessage = ({data}) => done(data);
      worker.onerror = ({message}) => fail(new Error(`surfaces: ${message}`));
      worker.postMessage({buffer, size, bumps}, [buffer]);
    }).finally(() => worker.terminate());
  }

  /** The first look: coarse, but there at once. */
  begin() { return this.load(this.small, 128, 128); }

  /** The pictures at the sizes (colours, relief) that the level of quality wants; does nothing when they are there already. */
  async sharpen(size, bumps, anisotropy = 4) { if (size !== this.size || bumps !== this.bumps) await this.load(Math.max(size, bumps) > 256 ? this.large : this.middle, size, bumps, anisotropy, true); }

  async load(url, size, bumps, anisotropy = 4, slowly = false) {
    const id = ++this.turn, answer = await fetch(url, {priority: slowly ? 'low' : 'auto'}); // people and cars first
    if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
    const made = await this.unpack(await answer.arrayBuffer(), size, bumps);
    if (id !== this.turn) return; // another size was asked for meanwhile
    const pair = [arrayOf(made.albedo, size, made.layers, true, anisotropy), arrayOf(made.relief, bumps, made.layers, false, anisotropy)];
    // A few layers a frame, so that nobody stumbles while a hundred megabytes go to the graphics card.
    if (slowly) for (let k = 0; k < made.layers; k += LAYERS_A_FRAME) {
      for (const t of pair) { for (let i = k; i < Math.min(made.layers, k + LAYERS_A_FRAME); i++) t.addLayerUpdate(i); t.needsUpdate = true; this.renderer.initTexture(t); }
      await new Promise(requestAnimationFrame);
      if (id !== this.turn) { pair.forEach(t => t.dispose()); return; }
    } else pair.forEach(t => this.renderer.initTexture(t));
    const old = [this.albedo.value, this.relief.value];
    [this.albedo.value, this.relief.value] = pair; Object.assign(this, {size, bumps});
    old.forEach(t => t.dispose());
    pair.forEach(t => { t.image.data = null; }); // the graphics card has them now
  }

  dispose() { this.turn++; this.albedo.value.dispose(); this.relief.value.dispose(); }
}

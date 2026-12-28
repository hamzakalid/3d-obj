// The surfaces of the town as two texture arrays that change while they are in use: a small version first, the sharp one as soon as it is here.
import * as THREE from 'three/webgpu';
import {texture} from 'three/tsl';

const LAYERS_A_FRAME = 4;

function arrayOf(data, size, layers, srgb, anisotropy) {
  const t = new THREE.DataArrayTexture(data, size, size, layers);
  return Object.assign(t, {colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy, needsUpdate: true});
}

export class Skins {
  /** small, large: addresses of the two packs. albedo and relief are texture nodes; their pictures change, the materials that read them stay. */
  constructor(renderer, {small, large}) {
    const grey = srgb => texture(arrayOf(new Uint8Array(4).fill(128), 1, 1, srgb, 1));
    Object.assign(this, {renderer, small, large, size: 0, bumps: 0, turn: 0, albedo: grey(true), relief: grey(false), jobs: new Map()});
    this.worker = new Worker(new URL('./unpack-worker.js', import.meta.url), {type: 'module', name: 'surfaces'});
    this.worker.onmessage = ({data}) => { this.jobs.get(data.id)?.(data); this.jobs.delete(data.id); };
  }

  /** The first look: coarse, but there at once. */
  begin() { return this.load(this.small, 128, 128); }

  /** The pictures at the sizes (colours, relief) that the level of quality wants; does nothing when they are there already. */
  async sharpen(size, bumps, anisotropy = 4) { if (size !== this.size || bumps !== this.bumps) await this.load(this.large, size, bumps, anisotropy, true); }

  async load(url, size, bumps, anisotropy = 4, slowly = false) {
    const id = ++this.turn, answer = await fetch(url);
    if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
    const buffer = await answer.arrayBuffer(), made = await new Promise(done => { this.jobs.set(id, done); this.worker.postMessage({id, buffer, size, bumps}, [buffer]); });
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

  dispose() { this.turn++; this.worker.terminate(); this.albedo.value.dispose(); this.relief.value.dispose(); }
}

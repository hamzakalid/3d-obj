// What there is to do about a photo: Google's models on the device's own processor, with LiteRT.js, and all that is
// worked out from what they say. worker.js runs this off the page's hands; where workers are not to be had, the page does.
import {loadAndCompile, loadLiteRt, Tensor} from '@litertjs/core';
import start from '@litertjs/core/wasm/litert_wasm_compat_internal.js';
import wasm from '@litertjs/core/wasm/litert_wasm_compat_internal.wasm?url';
import {loadPak} from '../lib/pak.js';
import {bake} from './build.js';
import {basisOf, fitHead} from './fit.js';
import {look} from './look.js';

const SHAPES = {faces: [1, 128, 128, 3], points: [1, 448, 448, 3], areas: [1, 256, 256, 3]};
const SIZE = 12.1e6 + 4.4e6 + .2e6; // of the files, about

/** The runtime wants to bring its script in by itself, which neither a module worker nor every page can do: it is here already. */
async function ready() {
  const {importScripts: was} = globalThis;
  globalThis.importScripts = () => {};
  const printErr = text => { if (/^(ERROR|FATAL)/.test(text)) console.error(text); }; // it tells a lot about itself
  globalThis.ModuleFactory = options => start({...options, print() {}, printErr, locateFile: () => new URL(wasm, globalThis.location.href).href});
  try { return await loadLiteRt('litert.js'); } finally {
    if (was) globalThis.importScripts = was;
    else delete globalThis.importScripts;
  }
}

/** The bytes of a file, telling how many have come. */
async function bytesOf(url, more) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
  const reader = response.body.getReader(), parts = [];
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    parts.push(part.value);
    more(part.value.length);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

/** {load, look, fit, bake}: jobs by name, each (item, tell) => what comes out. base: where public/data is. */
export function photoJobs(base) {
  const models = {};
  let runtime = null, basis = null, got = 0, coming = null, tell = () => {};
  const load = () => coming ??= (async () => {
    runtime ??= ready();
    const names = Object.keys(SHAPES), files = Promise.all(names.map(name => bytesOf(`${base}photo/${name}.tflite`, n => { got += n; tell(Math.min(1, got / SIZE)); })));
    const [all, pak] = await Promise.all([files, loadPak(`${base}photo/points.pak`), runtime]);
    basis = basisOf(pak);
    for (const [i, name] of names.entries()) models[name] = await loadAndCompile(all[i], {accelerator: 'wasm'});
  })().catch(error => { coming = null; got = 0; throw error; });

  async function run(name, input) {
    const model = models[name], tensor = new Tensor(input, SHAPES[name]), out = await model.run([tensor]), names = model.getOutputDetails().map(d => d.name), found = {};
    tensor.delete();
    for (const [i, t] of out.entries()) {
      found[names[i]] = Float32Array.from(await t.data());
      t.delete();
    }
    return found;
  }

  return {
    async load(_, heard) { tell = heard; await load(); },
    async look({picture}) { await load(); return look(run, picture); },
    /** base: all vertices of the person to start from. */
    async fit({base: V, seen}) {
      await load();
      const {n, verts} = basis, from = new Float64Array(n * 3);
      for (let i = 0; i < n * 3; i++) from[i] = V[verts[i / 3 | 0] * 3 + i % 3];
      return fitHead(basis, from, seen);
    },
    async bake(item) { await load(); return bake(basis, item); }
  };
}

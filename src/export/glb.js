// GLB files for Blender, Godot and the web.
import {alongLimbs, asInGodot} from './axes.js';
import {Gltf} from './gltf.js';

const AXES = {blender: alongLimbs, godot: asInGodot};

/**
 * small: meshopt compression and WebP pictures. axes: whose axes the bones get, 'blender' or 'godot'; by default all rest unturned.
 * Returns a Uint8Array.
 */
export async function writeGlb(character, {small = false, axes = null, signal = null} = {}) {
  const squeeze = small ? await import('./squeeze.js') : null;
  await squeeze?.ready;
  const gltf = new Gltf(squeeze), pause = async () => { signal?.throwIfAborted(); await new Promise(next => setTimeout(next)); };
  const godot = axes === 'godot';
  // Godot cannot work with a size of nothing, and calls the scene like the character, so what is in it needs another name.
  await gltf.character(AXES[axes]?.(character) ?? character, {pause, ...(godot ? {root: 'Figure', gone: 1e-4} : {})});
  return gltf.file();
}

// The programs and engines people take their character to, and what each of them gets.
//
// The writers are loaded when they are needed. What they promise:
//   packs.js filesFor(target, character, {file, write, signal}) -> [{path, bytes}]: FBX files (fbx.js), pictures and README
//   glb.js   writeGlb(character, {small: false, axes: id}) -> Uint8Array. `small`: meshopt compression and WebP pictures.
//            `axes`: the target whose way of turning bones is wanted: 'blender' or 'godot'.
//   vrm.js   writeVrm(character, {version: 1}) -> Uint8Array. `version`: 1 for VRM 1.0, 0 for VRM 0.x.
//   usdz.js  writeUsdz(character, {}) -> Uint8Array
//   zip.js   zip([{path, bytes: Uint8Array | string}]) -> Blob
// All of them may be async, and get `onStep(text)` and `signal` besides. `character` is what gather.js makes.
import {gather} from './gather.js';
import {safeName} from './names.js';

/**
 * file: what is saved. options: what a person may choose: clips (movements), detail, pose ('rest' | 't').
 * detail: the usual choice. gather: how the character has to be for this program.
 */
export const TARGETS = [
  {id: 'unity', name: 'Unity', file: 'ZIP with FBX and textures', options: ['clips', 'detail'], detail: 'game',
    blurb: 'A humanoid character with its movements, ready for the Animator.',
    steps: ['Unpack the ZIP file.', 'Drag the unpacked folder into the Project window. A small script in it sets up the rig, the movements and the hair; wait until a Materials folder appears.',
      'Drag the FBX file into the scene.', 'The movements are inside the FBX file: drag one onto the character and press Play.', 'README.txt explains how to do the same by hand.'],
    gather: {pose: 't', names: 'unity', twist: 'fold'}},
  {id: 'unreal', name: 'Unreal Engine', file: 'ZIP with FBX files and textures', options: ['clips', 'detail'], detail: 'game',
    blurb: 'A skeletal mesh with the bone names of the Unreal mannequin, and one file per movement.',
    steps: ['Unpack the ZIP file.', 'Drag the file that starts with SK_ into the Content Browser and import it as a skeletal mesh.',
      'Then drag in the files that start with A_ and choose the skeleton you just imported.', 'Open one of the new animations to see it move.', 'Hair comes in solid: README.txt explains how to make its strands show.'],
    gather: {pose: 'rest', names: 'unreal', twist: 'keep', root: 'root'}},
  {id: 'godot', name: 'Godot', file: 'GLB file', options: ['clips', 'detail'], detail: 'game',
    blurb: 'One file with everything inside. Bones are named as in Godot’s humanoid profile.',
    steps: ['Copy the file into your project folder.', 'Drag it from the FileSystem dock into your scene.', 'Right-click it and choose Editable Children to reach the AnimationPlayer.', 'Pick a movement there and press play.'],
    gather: {pose: 't', names: 'godot', twist: 'keep'}},
  {id: 'blender', name: 'Blender', file: 'GLB file', options: ['clips', 'detail'], detail: 'full',
    blurb: 'The whole character in full detail, with bones, face shapes and movements.',
    steps: ['In Blender, choose File, Import, glTF 2.0.', 'Pick the file you saved.', 'Press the space bar to play the movement. To see it again and again, set End in the Timeline to its last frame.', 'The other movements are in the Action Editor.'],
    gather: {pose: 'rest', names: 'plain', twist: 'keep'}},
  {id: 'web', name: 'Web', file: 'small GLB file', options: ['clips', 'detail'], detail: 'game',
    blurb: 'The smallest file, for three.js, Babylon.js and PlayCanvas.',
    steps: ['Put the file next to your web page.', 'Load it with the glTF loader of your library.', 'In three.js, give the GLTFLoader the MeshoptDecoder first; in PlayCanvas, call meshoptInitialize. Babylon.js needs nothing.', 'Play a movement by its name.'],
    gather: {pose: 'rest', names: 'plain', twist: 'keep'}},
  {id: 'vrm', name: 'VRM avatar', file: 'VRM file', options: ['detail'], detail: 'game',
    blurb: 'An avatar with expressions, moving lips and swinging hair, for apps that read VRM 1.0.',
    steps: ['Open an app that accepts VRM 1.0 avatars, such as VRoid Hub or VMagicMirror.', 'Choose to load or upload an avatar.', 'Pick the file you saved.', 'If the app does not know the file, save a VRM 0 avatar instead.'],
    gather: {pose: 't', names: 'unity', twist: 'fold', face: 'neutral'}},
  {id: 'vrm0', name: 'VRM 0 avatar', file: 'VRM file', options: ['detail'], detail: 'game',
    blurb: 'The same avatar in the older format, for VSeeFace and other apps that do not read VRM 1.0.',
    steps: ['Open an app that accepts VRM avatars, such as VSeeFace.', 'Choose to load or add an avatar.', 'Pick the file you saved.'],
    gather: {pose: 't', names: 'unity', twist: 'fold', face: 'neutral'}},
  {id: 'ar', name: 'iPhone and iPad (AR)', file: 'USDZ file', options: [], detail: 'full',
    blurb: 'The person as they stand on the stage right now, to put into your room.',
    steps: ['Send the file to your iPhone or iPad, by AirDrop, mail or Messages.', 'Tap it there.', 'Choose AR and point the camera at the floor.'],
    gather: {pose: 'now'}},
  {id: 'other', name: 'Other 3D programs', file: 'ZIP with FBX and textures', options: ['clips', 'detail', 'pose'], detail: 'full',
    blurb: 'For Maya, 3ds Max, Cinema 4D and everything else that opens FBX.',
    steps: ['Unpack the ZIP file and keep the Textures folder next to the FBX file.', 'Import the FBX file in your program.', 'If the character is grey, point the program to the Textures folder.'],
    gather: {pose: 'rest', names: 'plain', twist: 'keep', root: 'Root'}}
];

export const targetOf = id => TARGETS.find(t => t.id === id) ?? (() => { throw new Error(`Unknown target ${id}`); })();

/** What a file is called, without its ending. The files for two programs never have the same name. */
export const savedName = (id, name) => `${safeName(name)}${['vrm', 'ar'].includes(id) ? '' : `-${id}`}`;

/** The character as `id` needs it. Same options as exportFor(). */
export async function characterFor(id, library, spec, {clips = [spec.animation], detail, pose, name = 'Character', now, onStep, signal} = {}) {
  const target = targetOf(id), can = option => target.options.includes(option);
  const character = await gather(library, spec, {...target.gather, name, onStep, signal, ...(now ? {now} : {}),
    clips: can('clips') ? clips.filter(Boolean) : [], detail: (can('detail') && detail) || target.detail, ...(can('pose') && pose ? {pose} : {})});
  if (id === 'godot') for (const clip of character.clips) if (clip.loop) clip.name += '-loop'; // how Godot knows
  return character;
}

/**
 * Makes the file for one target.
 * clips: ids from anim/index.json, by default the movement of the spec. detail: 'full', 'game' or 'light'. now: {clip, time}
 * for targets that take what is on the stage. onStep(text) is told what is going on; signal: an AbortSignal.
 * Returns {blob, filename, notes: [text]}.
 */
export async function exportFor(id, library, spec, options = {}) {
  const target = targetOf(id), {onStep = () => {}, signal = null} = options, tools = {onStep, signal};
  const character = await characterFor(id, library, spec, options), file = safeName(character.name), notes = [];
  if (spec.strands) notes.push('The strand hair was replaced by the nearest ordinary style.');
  const write = async text => { signal?.throwIfAborted(); onStep(text); await new Promise(next => setTimeout(next)); };
  const done = (bytes, type, extension) => ({blob: bytes instanceof Blob ? bytes : new Blob([bytes], {type}), filename: `${savedName(id, character.name)}.${extension}`, notes});

  await write('Writing the file…');
  if (['godot', 'blender', 'web'].includes(id)) {
    const {writeGlb} = await import('./glb.js');
    return done(await writeGlb(character, {small: id === 'web', axes: id, ...tools}), 'model/gltf-binary', 'glb');
  }
  if (['vrm', 'vrm0'].includes(id)) return done(await (await import('./vrm.js')).writeVrm(character, {version: id === 'vrm' ? 1 : 0, ...tools}), 'model/gltf-binary', 'vrm');
  if (id === 'ar') return done(await (await import('./usdz.js')).writeUsdz(character, tools), 'model/vnd.usdz+zip', 'usdz');

  const [{filesFor}, {zip}] = await Promise.all([import('./packs.js'), import('./zip.js')]);
  const files = await filesFor(target, character, {file, write, signal});
  await write('Packing…');
  return done(await zip(files), 'application/zip', 'zip');
}

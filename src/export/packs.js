// What goes into the ZIP files for Unity, Unreal Engine and other programs that read FBX.
import {writeFbx} from './fbx.js';
import {safeName, unique} from './names.js';
import {readme} from './readme.js';
import {scriptName, unityScript} from './unity-script.js';

const WAYS = {
  unity: {unit: 'm', backs: true, smooth: true},
  unreal: {unit: 'cm', up: 'z', objects: 'bones', down: true, backs: true},
  other: {unit: 'cm', objects: 'bones'}
};

/** target: from targets.js. file: the name of the character, safe for files. write(text): says what is going on. Returns [{path, bytes}]. */
export async function filesFor(target, character, {file, write, signal}) {
  const {id} = target, way = WAYS[id], unreal = id === 'unreal', files = [], {clips, materials} = character, own = unique();
  const cut = materials.filter(m => m.alpha === 'mask'), cutoff = cut.length ? Math.min(...cut.map(m => m.cutoff)) : .3;
  const {file: main, textures, masks} = await writeFbx(character, {...way, ...(unreal ? {clips: []} : {}), signal}), model = `${unreal ? 'SK_' : ''}${file}.fbx`;
  files.push({path: model, bytes: main});
  if (unreal) for (const clip of clips) {
    await write(`Adding the movement ${clip.name}…`);
    files.push({path: `${own(`A_${safeName(clip.name)}`)}.fbx`, bytes: (await writeFbx(character, {...way, meshes: false, clips: [clip], signal})).file});
  }
  files.push(...textures);
  const about = {file, cutoff};
  if (id === 'unity') {
    about.script = scriptName(main);
    files.push({path: `Editor/${about.script}.cs`, bytes: unityScript({name: about.script, model, repeats: clips.filter(c => c.loop).map(c => c.name), cut: cut.map(m => m.name), cutoff, masks})});
  }
  files.push({path: 'README.txt', bytes: readme(target, character, {...about, files: files.map(f => f.path)})});
  return files;
}

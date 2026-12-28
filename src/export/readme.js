// The README.txt of the ZIP files: what to click in the program, in order, with the names that this character has.

const either = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const named = (character, alpha) => either(character.materials.filter(m => m.alpha === alpha && m.map).map(m => m.name));
const speedOf = ({travel}) => Math.hypot(...travel);

/** Breaks a line before it gets longer than 96 letters. `mark` goes in front of the first one, spaces before the others. */
function wrap(text, mark = '') {
  const lines = [mark], gap = ' '.repeat(mark.length);
  for (const word of text.split(' ')) {
    if (lines.at(-1).length + word.length > 95 && lines.at(-1).trim()) lines.push(gap);
    lines[lines.length - 1] += `${lines.at(-1).trim() && lines.at(-1) !== mark ? ' ' : ''}${word}`;
  }
  return lines.join('\n');
}
/** A step is a text, or a list of a text and the points below it. */
const numbered = steps => steps.filter(Boolean).map((step, i) => [step].flat().map((text, k) => (k ? wrap(text, '   - ') : wrap(text, `${i + 1}. `))).join('\n'));
const points = list => list.filter(Boolean).map(text => wrap(text, '- '));
const chapter = (title, lines) => (lines.length ? ['', title, '-'.repeat(title.length), ...lines] : []);

/** One line per movement: how long, whether it repeats, and how fast to move the person with it. */
const movements = ({clips}) => chapter('Movements', [...points(clips.map(c =>
  `${c.name}: ${c.seconds.toFixed(1)} seconds${c.loop ? ', repeats' : ''}${speedOf(c) > .05 ? `, goes ${speedOf(c).toFixed(2)} metres per second` : ''}`)),
...(clips.some(c => speedOf(c) > .05) ? ['', wrap('Walking and running stay on the spot. Move the person at the speed above, and the feet will not slide.')] : [])]);

const facts = character => ({
  hair: named(character, 'mask'), soft: named(character, 'blend'), clips: character.clips.length, repeats: either(character.clips.filter(c => c.loop).map(c => c.name)),
  things: either(character.props.filter(p => p.within < 0).map(p => p.name)), faces: either((character.meshes.find(m => m.kind === 'body')?.morphs ?? []).slice(0, 3).map(m => m.name))
});

function unity(character, {file, script, cutoff}) {
  const {hair, clips, repeats, things, faces} = facts(character);
  return [...numbered([
    `Unpack the ZIP file and drag the whole folder into the Project window of Unity (2019.4 or newer). A small script in it (Editor/${script}.cs) sets everything up the first time: Humanoid rig, repeating movements, materials and hair. It is done when a folder called Materials has appeared. You can delete the Editor folder then.`,
    `Drag ${file}.fbx into the scene.`,
    clips && `Click the small arrow next to ${file}.fbx to see its movements. Drag one onto the person in the scene, then press Play.`,
    faces && `Face: click Body below the person in the scene. In its Skinned Mesh Renderer, open BlendShapes and move the sliders, for example ${faces}.`]),
  ...chapter('Without the script', [wrap('Delete the Editor folder before you drag the rest into Unity. Then click the FBX file and set in the Inspector:'), '', ...numbered([
    'Rig tab: Animation Type Humanoid, Avatar Definition Create From This Model, Apply.',
    clips && ['Animation tab, for each movement:', 'Tick Bake Into Pose at Root Transform Rotation, Position (Y) and Position (XZ), and choose Original at each Based Upon.',
      ...(repeats ? [`Tick Loop Time for the ones that repeat: ${repeats}.`] : []), 'Then Apply.'],
    'Materials tab: Extract Materials, and choose a folder. If Unity asks about normal maps, choose Fix Now.',
    hair && [`Hair (${hair}): click the material, then`, `Built-in pipeline: Rendering Mode Cutout, Alpha Cutoff ${cutoff}.`, `Universal pipeline (URP): Surface Type Opaque, tick Alpha Clipping, Threshold ${cutoff}.`],
    'Optional: turn sRGB off for the pictures that end in _Mask, and put them into both Metallic and Occlusion of their material. Red is metal, green is shade in folds, alpha is smoothness.'])]),
  ...chapter('Good to know', points([
    hair && `The script knows the Built-in and the Universal pipeline. In the High Definition pipeline, tick Alpha Clipping on the hair materials yourself (threshold ${cutoff}).`,
    things && `${things}: objects of their own in the FBX file. Each movement shows the ones it uses and shrinks the others to nothing.`,
    things && 'If they stay away in a movement: Animation tab, Mask, Definition Create From This Model, then tick them under Transform and Apply.',
    'With a Humanoid rig, the person can play other humanoid animations, too.']))];
}

function unreal(character, {file, cutoff}) {
  const {hair, soft, clips, repeats, things} = facts(character);
  return [...numbered([
    'Unpack the ZIP file. Keep the Textures folder next to the FBX files.',
    [`Drag SK_${file}.fbx into the Content Browser and set in the import window:`, 'Skeleton: leave it empty, so that a new one is made.', 'Import Morph Targets: on. These are the face shapes.',
      'Import of materials and textures: on.', 'Scale 1, rotation 0. The file is in centimetres with Z up, as in Unreal.'],
    clips && `Drag in all files that start with A_, and choose the skeleton that came with SK_${file}. Double-click one of the new animations to see it.`,
    hair && [`Hair (${hair}): Unreal brings it in solid. Open the material, then`, `Set Blend Mode to Masked and Opacity Mask Clip Value to ${cutoff}.`, 'Connect the A pin of the colour picture to Opacity Mask. Apply and save.', 'Two Sided is not needed: the back sides are part of the mesh.'],
    soft && `Soft edges (${soft}): the same, but with Blend Mode Translucent, and the A pin connected to Opacity.`,
    'Optional: the pictures that end in _ORM hold three maps. Drag them in, turn sRGB off, and connect R to Ambient Occlusion, G to Roughness and B to Metallic.']),
  ...chapter('With the mannequin (Manny)', [wrap('The bones have the names of the Unreal mannequin, but they point other ways, so the two cannot share a skeleton. Let Unreal translate the movements:'), '', ...numbered([
    'Right-click an animation and choose Retarget Animations.', `Source: the mesh the animation belongs to. Target: the mesh that should play it, for example SK_${file} or SKM_Manny_Simple.`,
    'Leave Auto Generate Retargeter on, pick the animations and export them.'])]),
  ...chapter('Good to know', points([
    repeats && `These movements repeat: ${repeats}. Tick Loop where you play them.`,
    things && `${things}: part of the mesh, each on a bone with that name. Without a movement they all show at once; each movement shows only what it uses. To hide one yourself, use Hide Bone By Name.`,
    'The normal maps have green pointing down, as Unreal wants them. Leave Flip Green Channel off.']))];
}

function other(character, {file, cutoff}) {
  const {hair, clips, things} = facts(character);
  return [...numbered([
    'Unpack the ZIP file. Keep the Textures folder next to the FBX file.',
    `Import ${file}.fbx in your program. It is in centimetres with Y up; most programs turn and scale it by themselves.`,
    'If the person is grey, point the program to the Textures folder.',
    hair && `Hair (${hair}): if you see solid sheets instead of strands, connect the alpha of the colour picture to the opacity of the material and cut it off at ${cutoff}.`]),
  ...chapter('Good to know', points([
    'The normal maps have green pointing up (OpenGL). In 3ds Max, tick Flip Green.',
    'The pictures that end in _ORM hold three maps: R shade in folds, G roughness, B metal.',
    things && `${things}: each has a bone and a mesh of its own. At rest they all show; each movement shows only what it uses.`,
    clips > 1 && 'The movements are separate takes in one file. Some programs only read the first one.']))];
}

const TEXTS = {unity, unreal, other};

/** about: {file: name of the character for files, script: name of Unity's script, cutoff: where hair ends, files: [path]}. */
export const readme = ({id, name}, character, about) => [`${character.name}, for ${id === 'other' ? 'other 3D programs' : name}`, '', ...TEXTS[id](character, about),
  ...movements(character), ...chapter('In this folder', about.files.map(path => `- ${path}`)), ...chapter('Made with', points(character.credits)), ''].join('\n').replaceAll('\n', '\r\n');

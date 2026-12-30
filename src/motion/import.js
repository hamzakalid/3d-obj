// From a file that somebody brings to a movement of this app: read.js opens the file, retarget.js carries what moves in it over to our
// skeleton. What comes out is kept by lib/moves.js, on the device.
import {kindOf, readMotion} from './read.js';
import {bodyOf, poseOf, retarget, told} from './retarget.js';

export const KINDS = /\.(fbx|glb)$/i;
const MOST = 120e6; // bytes of a file

/** A name for people out of what a file is called: `Samba_Dancing (1).fbx` -> `Samba dancing`. */
export function nameOf(file) {
  const words = file.replace(/^.*[\\/]/, '').replace(KINDS, '').replace(/\(\d+\)|@/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).trim();
  return words ? words[0].toUpperCase() + words.slice(1).toLowerCase() : 'My movement';
}

/**
 * A small picture of somebody in the middle of a movement, drawn with a few strokes: an SVG as a data: address.
 * at: where the 64 joints are, as poseOf() gives them; names: of the joints.
 */
export function sketchOf(at, names) {
  const j = name => at[names.indexOf(name)], middle = j('hips')[0], n = v => Math.round(v * 10) / 10;
  const x = p => n(80 + (p[0] - middle) * 91), y = p => n(196 - p[1] * 91), line = (width, ...joints) => `<path d="M${joints.map(name => `${x(j(name))} ${y(j(name))}`).join('L')}" stroke-width="${width}"/>`;
  const limbs = side => [line(9, `${side}_leg`, `${side}_knee`, `${side}_foot`, `${side}_toe_base`), line(7, `${side}_arm`, `${side}_elbow`, `${side}_hand`)];
  // Whatever is further from the eye is drawn first.
  const [far, near] = j('left_hand')[2] + j('left_foot')[2] < j('right_hand')[2] + j('right_foot')[2] ? ['left', 'right'] : ['right', 'left'];
  const head = j('head'), up = [0, 1, 2].map(c => head[c] - j('neck')[c]), tall = Math.hypot(...up) || 1, top = head.map((v, c) => v + up[c] / tall * .09);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 200" fill="none" stroke="#7d7469" stroke-linecap="round" stroke-linejoin="round">`
    + `<g stroke="#a39a8e">${limbs(far).join('')}</g>${line(22, 'hips', 'spine_2', 'spine_3')}${line(13, 'left_leg', 'right_leg')}${line(11, 'left_arm', 'right_arm')}${line(6, 'spine_3', 'neck', 'head')}`
    + `<circle cx="${x(top)}" cy="${y(top)}" r="9.5" fill="#7d7469" stroke="none"/>${limbs(near).join('')}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** A file without a skin tells only how its skeleton stands in the first picture, which is seldom how it rests. */
function carried(body, source) {
  try {
    return retarget(body, source);
  } catch (error) {
    if (source.skinned || !/T-pose/.test(error.message)) throw error;
    throw told('This file does not tell how its skeleton rests. Download it once more with its model: on Mixamo that is “With Skin”.');
  }
}

/**
 * file: a File that somebody chose; model: the BodyModel. Resolves with [{about, meta, arrays}], one for every movement in the file: the
 * entry for the catalogue and the pack, both without an id. Rejects with an Error whose words are for the person.
 */
export async function bringMotion(file, model) {
  if (file.size > MOST) throw told('This file is too large. Movements are small: choose one without the model’s pictures, or a shorter one.');
  const buffer = await file.arrayBuffer();
  if (!kindOf(buffer, file.name)) throw told('This has to be an FBX or a GLB file.');
  const {clips, ...skeleton} = await readMotion(buffer, file.name), body = bodyOf(model), made = [], wrong = [];
  for (const [i, clip] of clips.entries()) {
    try {
      const {meta, arrays} = carried(body, {...skeleton, ...clip}), plain = !clip.title || /mixamo|^take ?\d*$|^(armature\|)?(scene|animation|action)$/i.test(clip.title);
      const name = clips.length === 1 ? nameOf(file.name) : plain ? `${nameOf(file.name).slice(0, 36)} ${i + 1}` : nameOf(clip.title);
      made.push({meta, arrays, about: {
        name, category: 'own', keywords: [], loop: meta.loop, seconds: meta.seconds, gender: 'any', ground: 'stand',
        source: 'Your own file', author: 'a file of your own', license: 'the terms it came with', picture: sketchOf(poseOf(body, {meta, arrays}), body.names)
      }});
    } catch (error) {
      wrong.push(error);
    }
  }
  if (!made.length) throw wrong[0];
  return made;
}

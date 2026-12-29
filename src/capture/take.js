// A take: what the trackers saw, picture after picture, and the movement of ours that is made of it. Somebody can be followed at once,
// while a camera looks (Live), or afterwards, when all of it is known (movementFrom): then nothing is late and the feet stand.
import {CHANNELS, FaceFollowing, faceTrack} from '../motion/face.js';
import {sketchOf} from '../motion/import.js';
import {Following, movementOf, standing} from '../motion/pose.js';
import {bodyOf, poseOf, told} from '../motion/retarget.js';

/** What of somebody is followed. */
export const FOLLOW = [['both', 'Face and body'], ['body', 'Body'], ['face', 'Face']];
/** How the hands are held, which no pose tracker sees. */
export const HANDS = [['loose', 'Loose'], ['fists', 'Fists'], ['open', 'Open']];

const FADE = .3; // seconds in which a face that repeats goes back to how it began

/** The heads of a take, every gap filled with the one before, or the first one after. */
function headsOf(frames) {
  const first = frames.find(f => f.head)?.head ?? null;
  let last = first;
  return frames.map(f => (last = f.head ?? last));
}

/**
 * model: the BodyModel; frames: [{t: seconds, world, image, shapes, head}] as track.js sees them, any of them null.
 * Options: follow ('face', 'body', 'both'), mirror, hands, loop (null: if it comes back to where it began), aspect: width / height, name.
 * Returns {about, meta, arrays} for lib/moves.js: the entry for the catalogue and the pack, both without an id. Throws an Error whose
 * words are for the person.
 */
export function movementFrom(model, frames, {follow = 'both', mirror = false, hands = 'loose', loop = null, aspect = 1, name = 'What the camera saw'} = {}) {
  if (frames.length < 4) throw told('That is too short to be a movement.');
  const body = bodyOf(model), faces = frames.filter(f => f.shapes).length, heads = follow === 'body' ? null : headsOf(frames), rest = standing(body);
  const made = whole => movementOf(body, {aspect, frames: frames.map((f, i) => ({t: f.t, world: whole ? f.world : rest, image: whole ? f.image : null, head: heads?.[i] ?? null}))}, {mirror, loop, hands, calm: !whole});
  let move;
  if (follow === 'face') {
    if (faces < 4 || faces < frames.length * .4) throw told('No face could be seen well enough in it. It has to be large in the picture, and in the light.');
    move = made(false);
  } else {
    try {
      move = made(true);
    } catch (error) {
      if (follow !== 'both' || faces < frames.length * .4) throw error;
      move = made(false); // a face from close by: the body stands
    }
  }
  const track = follow === 'body' ? null : faceTrack(frames, frames[0].t, move.meta.frames, move.meta.fps, {mirror});
  if (track) {
    const many = CHANNELS.length, count = move.meta.frames, fade = Math.min(count >> 1, Math.round(move.meta.fps * FADE));
    // What repeats ends as it began: the face goes over to its first picture in the last moments.
    if (move.meta.loop) for (let f = count - fade; f < count; f++) for (let c = 0, k = (f - (count - fade) + 1) / fade; c < many; c++) track[f * many + c] += (track[c] - track[f * many + c]) * k * k * (3 - 2 * k);
    move.arrays.face = track;
    move.meta.face = CHANNELS;
  }
  const {meta, arrays} = move;
  return {meta, arrays, about: {
    name, category: 'own', keywords: [], loop: meta.loop, seconds: meta.seconds, gender: 'any', ground: 'stand', face: !!track,
    source: 'Seen by a camera', author: 'a film or a camera of your own', license: 'the terms of what was filmed', picture: sketchOf(poseOf(body, {meta, arrays}), body.names)
  }};
}

/** Somebody followed while a camera looks. step() gives what a Human shows at once: {pose: for its player, face: for its face}, either may be null. */
export class Live {
  constructor(model, {follow = 'both', mirror = false, hands = 'loose'} = {}) {
    const body = bodyOf(model), whole = follow !== 'face';
    Object.assign(this, {follow, whole, rest: whole ? null : standing(body), body: new Following(body, {mirror, hands, calm: !whole}), face: follow === 'body' ? null : new FaceFollowing({mirror}), head: null, pose: null});
  }

  /** seen: {world, shapes, head} as track.js sees them; dt: seconds since the last picture. */
  step(seen, dt) {
    if (this.face && seen.head) this.head = seen.head;
    const world = this.whole ? seen.world : this.rest, head = this.face ? this.head : null;
    if (world) this.pose = this.body.step(world, dt, head);
    return {pose: this.pose, face: this.face && seen.shapes ? {names: CHANNELS, values: this.face.step(seen.shapes, dt), amount: 1} : null};
  }

  /** The face as it is now is at rest. */
  calm() { this.face?.calm(); }
}

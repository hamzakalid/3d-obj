// Runs a movement on a person and writes down every bone at every frame: contact with the ground, twist
// helpers and swinging hair included, since other programs do not know our rules for them.
import {shortWay} from './pose.js';

export const FPS = 30;
const WARM_UP = 2.5; // seconds for the hair to settle into its swing

/** Starts `clip` and lets the hair settle. Returns step(time, dt), which poses the person. */
export function begin(human, clip, start = 0) {
  const {player} = human, {loop} = clip.meta, dt = 1 / FPS;
  player.tracks = [];
  player.play(clip, 0);
  const playing = player.current;
  const step = (time, passed = dt) => { playing.time = time - passed; human.update(passed); };
  // A loop runs up to its start; anything else waits in its first pose.
  for (let i = Math.round(WARM_UP * FPS); i > 0; i--) step(loop ? start - i * dt : Math.max(0, start - i * dt));
  return step;
}

/**
 * bones: three.js bones; thingsOf(): [{object, shown()}] what to follow besides; lift: added to all heights;
 * moment: only this time of the clip. Returns {times, hips, turns: [per bone], things: [{positions, turns, sizes}]}.
 */
export function record(human, clip, bones, thingsOf, {lift = 0, moment = null} = {}) {
  const once = moment !== null, step = begin(human, clip, moment ?? 0), things = thingsOf(), {rig: {root}, group} = human;
  const count = once ? 1 : Math.max(2, Math.round(clip.duration * FPS) + 1), each = once ? 0 : clip.duration / (count - 1);
  const track = n => new Float32Array(count * n), hips = track(3), turns = bones.map(() => track(4));
  const seen = things.map(() => ({positions: track(3), turns: track(4), sizes: track(3)}));
  for (let f = 0; f < count; f++) {
    if (clip.meta.loop && f && f === count - 1) { // close the loop exactly
      for (const [a, n] of [[hips, 3], ...turns.map(t => [t, 4]), ...seen.flatMap(s => [[s.positions, 3], [s.turns, 4], [s.sizes, 3]])]) a.copyWithin(f * n, 0, n);
      break;
    }
    step((moment ?? 0) + f * each);
    root.position.toArray(hips, f * 3);
    hips[f * 3 + 1] += lift;
    bones.forEach((bone, i) => bone.quaternion.toArray(turns[i], f * 4));
    things.forEach(({object, shown}, i) => {
      const {positions, turns, sizes} = seen[i];
      object.position.toArray(positions, f * 3);
      if (object.parent === group) positions[f * 3 + 1] += lift;
      object.quaternion.toArray(turns, f * 4);
      if (shown) sizes.fill(shown(), f * 3, f * 3 + 3); else object.scale.toArray(sizes, f * 3);
    });
  }
  for (const t of [...turns, ...seen.map(s => s.turns)]) shortWay(t);
  return {times: Float32Array.from({length: count}, (_, f) => f * each), hips, turns, things: seen};
}

// Gives the bones of a character axes of their own. gather.js leaves all of them unturned, which every program can
// play, but animators expect bones to point along the limb, and movements for Godot's humanoids expect Godot's axes.
import {back, matrix, product, restPlaces, times, turned} from './pose.js';

const ONE = [0, 0, 0, 1], R = Math.SQRT1_2;
/** The way a bone points, where no other bone says so. */
const AHEAD = /Eye$|Toes$/, DOWN = /Leg$|Foot$|Toes$/;
const NEXT = {hips: 'spine', spine: 'chest', chest: 'upperChest', upperChest: 'neck', neck: 'head', Shoulder: 'UpperArm', UpperArm: 'LowerArm', LowerArm: 'Hand', Hand: 'MiddleProximal', UpperLeg: 'LowerLeg', LowerLeg: 'Foot', Foot: 'Toes'};

/** The least turn that points y along `d`; `flip`: starting from y down instead of up, for what mostly hangs. */
function along(d, flip) {
  const l = Math.hypot(...d), [x, y, z] = d.map(v => v / l), q = flip ? [-z, 0, x, 1 - y] : [z, 0, -x, 1 + y], n = Math.hypot(...q);
  return n < 1e-6 ? (flip ? ONE : [1, 0, 0, 0]) : flip ? times(q.map(v => v / n), [1, 0, 0, 0]) : q.map(v => v / n);
}

/** Moves the twist helpers to the start of their limb. They only roll about it, so this changes nothing but how long programs draw the limb. */
const gathered = character => ({...character, bones: character.bones.map(b => (b.kind === 'twist'
  ? {...b, position: [0, 0, 0], inverseBind: product(matrix(ONE, b.position), b.inverseBind)} : b))});

/** Keys on whole frames, as animators expect, and where Godot looks for them. This changes the speed by a percent or two at most. */
const onFrames = character => ({...character, clips: character.clips.map(c => ({...c, times: c.times.map((_, f) => f / c.fps)}))});

/** For Blender: y points to the next joint, as it draws its bones. Left and right are mirror images. */
export function alongLimbs(character) {
  const {bones} = character, places = restPlaces(bones), turns = [];
  bones.forEach(({role, parent, kind}, i) => {
    if (kind === 'twist') return turns.push(turns[parent]);
    const [, side = '', part] = /^(left|right)?(.+)$/.exec(role ?? '') ?? [], after = NEXT[part ?? ''], goes = role
      ? bones.findIndex(b => b.role === (after ? side + after : null)) : -1;
    const next = goes >= 0 ? goes : AHEAD.test(role) || role === 'head' ? -1 : bones.findIndex(b => b.parent === i && b.kind !== 'twist');
    if (next < 0) return turns.push(role === 'head' || parent < 0 ? ONE : AHEAD.test(role) ? along([0, 0, 1], DOWN.test(role)) : turns[parent]);
    const d = places[next].map((v, k) => v - places[i][k]);
    turns.push(along(d, DOWN.test(role) || (kind === 'hair' && d[1] < 0)));
  });
  return withAxes(gathered(onFrames(character)), turns);
}

/** How SkeletonProfileHumanoid turns the bones of the left side; those of the right are mirror images, the rest is unturned. */
const LEFT = {Shoulder: [-.5, -.5, -.5, .5], UpperArm: [.5, .5, -.5, .5], LowerArm: [0, 0, -R, R], Hand: [.5, .5, -.5, .5], Eye: [R, 0, 0, R],
  UpperLeg: [0, 0, 1, 0], LowerLeg: [1, 0, 0, 0], Foot: [0, R, R, 0], Toes: [R, 0, 0, R], Thumb: [0.67388734, 0.67388734, 0.21418650, 0.21418650]};

/**
 * Godot drops keys that differ little from the ones beside them, which shifts feet by centimetres. It keeps them all if
 * every second one is told as -q, which is the same turn.
 */
const kept = character => ({...character, clips: character.clips.map(c => ({...c, turns: Object.fromEntries(Object.entries(c.turns).map(([i, track]) =>
  [i, track.some((v, k) => k > 3 && Math.abs(v - track[k - 4]) > 1e-6) ? track.map((v, k) => (k & 4 ? -v : v)) : track]))}))});

export function asInGodot(character) {
  const turns = [];
  character.bones.forEach(({role, parent, kind}) => {
    const [, side, part] = /^(left|right)?(.+)$/.exec(role ?? '') ?? [];
    if (!side) return turns.push(kind === 'twist' ? turns[parent] : ONE);
    const [x, y, z, w] = LEFT[part] ?? LEFT[part.startsWith('Thumb') ? 'Thumb' : 'Hand'];
    turns.push(side === 'left' ? [x, y, z, w] : [x, -y, -z, w]);
  });
  return kept(withAxes(onFrames(character), turns));
}

/** Tells everything in new axes; turns[i]: how those of bone i lie in the world at rest. Nothing moves by it. `turn` of a bone is then its rest. */
export function withAxes(character, turns) {
  const {bones} = character, above = i => (bones[i].parent < 0 ? ONE : turns[bones[i].parent]);
  const tracked = (track, change) => { const out = new Float32Array(track.length); for (let o = 0; o < out.length; o += 4) out.set(change(track.subarray(o, o + 4)), o); return out; };
  return {...character,
    bones: bones.map((b, i) => ({...b, position: turned(back(above(i)), b.position), turn: times(back(above(i)), turns[i]), inverseBind: product(matrix(back(turns[i])), b.inverseBind)})),
    clips: character.clips.map(clip => ({...clip, turns: Object.fromEntries(Object.entries(clip.turns).map(([i, track]) => [i, tracked(track, q => times(times(back(above(i)), q), turns[i]))])),
      props: clip.props.map(p => {
        const {bone, within} = character.props[p.prop], own = back(turns[bone] ?? ONE);
        if (within >= 0 || bone < 0) return p;
        const positions = new Float32Array(p.positions.length);
        for (let o = 0; o < positions.length; o += 3) positions.set(turned(own, p.positions.subarray(o, o + 3)), o);
        return {...p, positions, turns: tracked(p.turns, q => times(own, q))};
      })})),
    props: character.props.map(p => (p.within >= 0 || p.bone < 0 ? p : {...p, position: turned(back(turns[p.bone]), p.position), turn: times(back(turns[p.bone]), p.turn)}))};
}

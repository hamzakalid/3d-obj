// What the camera has to know about somebody.
import * as THREE from 'three/webgpu';

/** For Stage.subject: points around the person doing `clip` (or as they stand now), and where their eyes and the top of their head are. */
export function subjectOf(human, clip) {
  const {byName} = human.rig, {vertices: V} = human, eye = new THREE.Vector3(), other = new THREE.Vector3();
  let height = 0;
  for (let i = 1; i < V.length; i += 3) if (V[i] > height) height = V[i];
  return {
    height, points: human.reach(clip), crown: () => human.crown(),
    eyes() {
      byName.get('left_eye').getWorldPosition(eye);
      byName.get('right_eye').getWorldPosition(other);
      return eye.lerp(other, .5);
    }
  };
}

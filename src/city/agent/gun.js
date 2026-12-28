// The gun in the hand of the boss while he aims: a small dark thing that goes where his forearm points, and the flash of a shot.
import * as THREE from 'three/webgpu';
import {AT} from '../people/bones.js';
import {TEXELS} from '../people/light.js';

const HAND = AT.left_hand, ELBOW = AT.left_elbow, A = new THREE.Vector3(), B = new THREE.Vector3(), TO = new THREE.Vector3(), FLASH = .07;
/** The place of a joint of somebody in the crowd, in the world. */
export function jointOf({data}, person, bone, out) {
  const o = person.row * TEXELS * 4 + bone * 12, r = bone * 3, {rest} = person.figure, [x, y, z] = [rest[r], rest[r + 1], rest[r + 2]];
  return out.set(data[o] * x + data[o + 1] * y + data[o + 2] * z + data[o + 3], data[o + 4] * x + data[o + 5] * y + data[o + 6] * z + data[o + 7], data[o + 8] * x + data[o + 9] * y + data[o + 10] * z + data[o + 11]);
}

/** A pistol, its barrel along +z, held where 0 is: {group, flash}. Also in the hand of the player: play/fight-show.js. */
export function pistolMesh() {
  const metal = new THREE.MeshStandardMaterial({color: 0x2b2f34, roughness: .38, metalness: .8}), dull = new THREE.MeshStandardMaterial({color: 0x17181a, roughness: .8, metalness: .1}), group = new THREE.Group();
  const part = (w, h, d, y, z, tilt = 0, of = metal, x = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), of); m.position.set(x, y, z); m.rotation.x = tilt; m.castShadow = true; group.add(m); return m; };
  part(.026, .03, .19, .042, .1); part(.022, .018, .16, .02, .105, 0, dull); part(.026, .105, .042, -.025, .02, -.22, dull); part(.006, .005, .05, -.012, .07, 0, dull); part(.006, .026, .005, .002, .094, 0, dull); part(.005, .008, .01, .061, .185, 0, dull); part(.014, .008, .01, .061, .015, 0, dull); part(.027, .018, .05, .046, .03, 0, dull);
  const mouth = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .012, 10), dull); mouth.rotation.x = Math.PI / 2; mouth.position.set(0, .042, .198); group.add(mouth);
  const flash = new THREE.Mesh(new THREE.IcosahedronGeometry(.07, 0), new THREE.MeshBasicMaterial({color: 0xffd27a})); flash.position.set(0, .042, .26); flash.scale.z = 1.7; flash.visible = false; group.add(flash);
  return {group, flash};
}

export class Gun {
  constructor(scene) {
    Object.assign(this, pistolMesh());
    this.group.visible = this.flash.visible = false; this.left = 0; this.scene = scene; scene.add(this.group);
  }
  fire() { this.left = FLASH; }
  /** person: of the crowd, or null; out: whether he holds it. */
  update(dt, crowd, person, out) {
    const {group, flash} = this; group.visible = Boolean(out && person?.seen && person.level >= 0 && !person.hidden && person.here > .5); this.left -= dt; flash.visible = this.left > 0; if (!group.visible) return;
    jointOf(crowd, person, HAND, A); jointOf(crowd, person, ELBOW, B); TO.subVectors(A, B).normalize();
    group.position.copy(A).addScaledVector(TO, .085); group.lookAt(A.x + TO.x * 2, A.y + TO.y * 2, A.z + TO.z * 2); if (flash.visible) flash.rotation.set(Math.random() * 6, Math.random() * 6, 0);
  }
  dispose() { this.scene.remove(this.group); this.group.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); }
}

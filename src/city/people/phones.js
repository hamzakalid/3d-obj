// The phones in the hands of light people: one draw for all of them. A hand that holds nothing before the eyes looks like a mistake.
import * as THREE from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {attribute} from 'three/tsl';
import {AT} from './bones.js';
import {TEXELS} from './light.js';

const SEEN = 2, MOST = 48; // the last level of the crowd at which a phone is shown (28 m); more than so many are never so near
const OUT = [.35, .75]; // how far the hand is on its way when the phone comes out of the pocket, and when all of it is there
/** Where a phone is for each movement, from the wrist or, at the ear, from the joint of the head: measured on the player's own person. Hands of light people do not close: the phone lies two centimetres farther out, on the tips of their fingers. */
const HELD = {
  'phone-text': {bone: AT.right_hand, p: [-.0353, -.0949, .0392], q: [.5284, .18, .4609, .6899]},
  'phone-call': {bone: AT.head, p: [-.0913, .0132, .0301], q: [-.3559, .5921, -.2521, .6776]}
};
const M = new THREE.Matrix4(), T = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3();

/** The movement with a phone that somebody is in, and how much of it: {held, much}, or null. */
export function phoneOf(tracks) {
  for (const {id, weight, mask} of tracks) if (mask && id.startsWith('phone-')) { const much = Math.min(1, Math.max(0, (weight - OUT[0]) / (OUT[1] - OUT[0]))); return much ? {held: HELD[id.replace(/-(fe)?male$/, '')], much} : null; }
  return null;
}

/** 72 by 149 by 8.5 mm with round corners; its screen looks along +z. */
function phone() {
  const card = (w, h, r) => { const s = new THREE.Shape(), x = w / 2, y = h / 2; s.moveTo(x, r - y); s.absarc(x - r, y - r, r, 0, Math.PI / 2); s.absarc(r - x, y - r, r, Math.PI / 2, Math.PI); s.absarc(r - x, r - y, r, Math.PI, Math.PI * 1.5); s.absarc(x - r, r - y, r, -Math.PI / 2, 0); return s; };
  const paint = (g, [r, b, c], lit) => { const plain = g.index ? g.toNonIndexed() : g, n = plain.attributes.position.count; plain.setAttribute('tint', new THREE.BufferAttribute(Float32Array.from({length: n * 4}, (_, i) => [r, b, c, lit][i % 4]), 4)); plain.deleteAttribute('uv'); plain.clearGroups(); return plain; };
  return mergeGeometries([
    paint(new THREE.ExtrudeGeometry(card(.072, .149, .01), {depth: .0085, bevelEnabled: false, curveSegments: 3}).translate(0, 0, -.00425), [.012, .013, .016], 0),
    paint(new THREE.ShapeGeometry(card(.066, .142, .008), 3).translate(0, 0, .0046), [.05, .07, .09], 1)
  ]);
}

export class Phones {
  constructor(crowd) {
    const material = new THREE.MeshStandardNodeMaterial({roughness: .25, metalness: 0}), tint = attribute('tint', 'vec4');
    material.colorNode = tint.xyz; material.emissiveNode = tint.xyz.mul(tint.w).mul(4);
    this.crowd = crowd;
    this.mesh = Object.assign(new THREE.InstancedMesh(phone(), material, MOST), {name: 'phones', count: 0, visible: false, frustumCulled: false, castShadow: false, receiveShadow: true});
    crowd.group.add(this.mesh);
  }

  /** After Crowd.update(): the bones of light people stand in the picture that the crowd draws from. */
  update() {
    const {mesh, crowd: {data, people}} = this; let n = 0;
    for (const p of people) {
      if (n === MOST) break;
      const has = p.seen && p.level <= SEEN && p.here * p.there > .5 && phoneOf(p.mover.tracks); if (!has) continue;
      const {held, much} = has, o = p.row * TEXELS * 4 + held.bone * 12;
      M.set(data[o], data[o + 1], data[o + 2], data[o + 3], data[o + 4], data[o + 5], data[o + 6], data[o + 7], data[o + 8], data[o + 9], data[o + 10], data[o + 11], 0, 0, 0, 1);
      mesh.setMatrixAt(n++, M.multiply(T.compose(P.fromArray(held.p).add(S.fromArray(p.figure.rest, held.bone * 3)), Q.fromArray(held.q), S.setScalar(much))));
    }
    if (n) mesh.instanceMatrix.needsUpdate = true;
    mesh.count = n; mesh.visible = n > 0;
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

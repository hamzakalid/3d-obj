// Where to go next: a soft ring of light on the ground with a little haze over it. The same for all tasks.
import * as THREE from 'three/webgpu';
import {attribute, cameraPosition, mix, normalize, positionWorld, smoothstep, uniform, vec3} from 'three/tsl';

const SIDES = 56, HIGH = 1.15, SEEN = 130; // corners of the ring, metres of haze, metres from which nothing is drawn any more
/** From the middle outwards: share of the radius and how bright it is there. */
const RINGS = [[0, .1], [.66, .13], [.86, .3], [.93, 1], [.99, 1], [1.06, .3], [1.24, 0]];

export class Markers {
  /** ground(x, z): height of what one stands on. night: uniform 0..1. */
  constructor(scene, ground, night) {
    Object.assign(this, {ground, spots: [], time: 0, group: new THREE.Group()});
    this.group.name = 'markers';
    this.night = night ?? uniform(0);
    scene.add(this.group);
  }

  make() {
    const strength = uniform(0), beat = uniform(1), material = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false}), glow = attribute('glow', 'float'), haze = attribute('haze', 'float');
    // Bright enough for the sun, quiet at night: it lights nothing, it only shows the way.
    material.colorNode = mix(vec3(2.1, 1.75, 1.15), vec3(.62, .46, .26), this.night);
    // The haze is thinnest where one looks along it, or it would be a box of glass.
    const away = normalize(cameraPosition.xz.sub(positionWorld.xz)), facing = attribute('side', 'vec2').dot(away).abs();
    material.opacityNode = mix(glow.mul(beat), haze.mul(haze).mul(facing.mul(facing)).mul(.13), smoothstep(0, .01, haze)).mul(strength).mul(.85);
    const at = [], bright = [], air = [], sides = [], index = [], round = i => { const a = i / SIDES * 2 * Math.PI; sides.push(Math.sin(a), Math.cos(a)); };
    RINGS.forEach(([, g], j) => { for (let i = 0; i <= SIDES; i++) { at.push(0, 0, 0); bright.push(g); air.push(0); round(i); if (j && i < SIDES) { const o = (j - 1) * (SIDES + 1) + i, p = o + SIDES + 1; index.push(o, p, o + 1, o + 1, p, p + 1); } } });
    const from = at.length / 3; for (let j = 0; j < 5; j++) for (let i = 0; i <= SIDES; i++) { at.push(0, 0, 0); bright.push(0); air.push(.02 + .98 * (1 - j / 4)); round(i); if (j && i < SIDES) { const o = from + (j - 1) * (SIDES + 1) + i, p = o + SIDES + 1; index.push(o, o + 1, p, o + 1, p + 1, p); } }
    const geometry = new THREE.BufferGeometry(); geometry.setIndex(index);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); geometry.setAttribute('glow', new THREE.Float32BufferAttribute(bright, 1)); geometry.setAttribute('haze', new THREE.Float32BufferAttribute(air, 1)); geometry.setAttribute('side', new THREE.Float32BufferAttribute(sides, 2));
    const mesh = new THREE.Mesh(geometry, material); Object.assign(mesh, {frustumCulled: false, renderOrder: 4, castShadow: false, receiveShadow: false, visible: false});
    this.group.add(mesh);
    return {mesh, strength, beat, key: null, goal: 0, now: 0, spot: null};
  }

  /** Lays the ring on the ground, over kerbs and slopes. */
  lay({mesh: {geometry: {attributes: {position}}, position: place}}, {at: [x, z], r}) {
    const {ground} = this, y = ground(x, z); let k = 0; place.set(x, y, z);
    for (const [share] of RINGS) for (let i = 0; i <= SIDES; i++) { const a = i / SIDES * 2 * Math.PI, dx = Math.sin(a) * r * share, dz = Math.cos(a) * r * share; position.setXYZ(k++, dx, ground(x + dx, z + dz) - y + .035, dz); }
    for (let j = 0; j < 5; j++) for (let i = 0; i <= SIDES; i++) { const a = i / SIDES * 2 * Math.PI, dx = Math.sin(a) * r * .96, dz = Math.cos(a) * r * .96; position.setXYZ(k++, dx, ground(x + dx, z + dz) - y + .035 + HIGH * j / 4, dz); }
    position.needsUpdate = true;
  }

  /** marks: [{at: [x, z], r, strength}], each kept from frame to frame. Rings come and go softly. */
  update(dt, marks, viewer) {
    this.time += dt;
    const near = marks.filter(m => Math.hypot(m.at[0] - viewer.x, m.at[1] - viewer.z) < SEEN);
    for (const s of this.spots) s.goal = near.includes(s.spot) ? s.spot.strength ?? 1 : 0;
    for (const m of near) {
      if (this.spots.some(s => s.spot === m)) continue;
      let s = this.spots.find(s => !s.spot); if (!s) this.spots.push(s = this.make());
      Object.assign(s, {spot: m, goal: m.strength ?? 1, now: 0}); this.lay(s, {r: 1, ...m});
    }
    for (const s of this.spots) {
      s.now += Math.max(-dt * 2.2, Math.min(dt * 2.2, s.goal - s.now));
      if (s.now <= 0 && !s.goal) s.spot = null;
      s.mesh.visible = s.now > .003; s.strength.value = s.now; s.beat.value = .88 + .12 * Math.sin(this.time * 2.1);
    }
  }
  dispose() { for (const {mesh} of this.spots) { mesh.geometry.dispose(); mesh.material.dispose(); } this.group.removeFromParent(); }
}

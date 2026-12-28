// Where things touch the ground the light of the sky does not get in: a small firm dark under every foot, leg of a chair and post, and a wide faint one below
// the body. Shadow maps know the sun only and are too coarse for it. All of them are one draw; at every level, for it is what makes people stand and not float.
import * as THREE from 'three/webgpu';
import {Fn, abs, attribute, cos, float, length, max, mix, positionLocal, sin, smoothstep, uv, varying, vec3, vec4} from 'three/tsl';
import {AT} from '../people/bones.js';
import {TEXELS} from '../people/light.js';

const WORDS = 8, MOST = {low: 220, middle: 420, high: 640}, REACH = {low: 26, middle: 40, high: 55}, SOFT = 6; // metres over which they go at the end
/** Bones that darken the ground below them: [bone, how far up it still counts, half width across, half length along, dark, metres ahead of the bone]. Whoever lies down is dark all along, without a rule for it. */
const LIMBS = [['left_foot', .34, .085, .17, .62, .06], ['right_foot', .34, .085, .17, .62, .06], ['hips', 1.25, .36, .32, .55, 0], ['spine_3', 1, .32, .3, .5, 0], ['head', .8, .22, .22, .5, 0], ['left_knee', .5, .14, .2, .4, 0], ['right_knee', .5, .14, .2, .4, 0]];
/** What stands about: [kind of spot, dark, share of the model's own size]; 'legs': a firm dot under each corner and a wide faint spot, 'body': the whole floor of it, 'post': a round one in the middle. */
const STANDS = {
  cafe_chair: ['legs', .62, .8, .85], cafe_table: ['post', .55, .34, .9], bench: ['legs', .62, .9, .8], menu_board: ['body', .6, 1, 1], bin: ['body', .7, 1.12, 1.12], planter: ['body', .62, 1.02, 1.02], planter_lavender: ['body', .62, 1.02, 1.02],
  kiosk: ['body', .62, 1, 1], stall: ['legs', .5, .92, .92], stall_teal: ['legs', .5, .92, .92], lounger: ['body', .5, .95, .95], bicycle: ['body', .42, .8, .92], bike_rack: ['body', .35, .9, .9],
  lamp_street: ['post', .6, .3], lamp_lantern: ['post', .6, .3], traffic_light: ['post', .6, .26], traffic_light_right: ['post', .6, .26], parasol: ['post', .5, .42], beach_umbrella: ['post', .4, .3], beach_umbrella_red: ['post', .4, .3], rock_0: ['body', .5, .95, .95], rock_1: ['body', .5, .95, .95]
};
const TREES = /^(?!bush|bed|hedge|bougain|planter|grass)/;

function mesh(most) {
  const g = new THREE.InstancedBufferGeometry(), flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), data = new Float32Array(most * WORDS), buffer = new THREE.InstancedInterleavedBuffer(data, WORDS, 1);
  g.setIndex(flat.index); g.setAttribute('position', flat.attributes.position); g.setAttribute('uv', flat.attributes.uv); buffer.setUsage(THREE.StreamDrawUsage);
  g.setAttribute('spot', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); g.setAttribute('shape', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
  const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -10, name: 'contact'}), spot = attribute('spot', 'vec4'), shape = attribute('shape', 'vec4'); // spot: place, dark; shape: half width, half length, heading, how much of it is the soft edge
  m.positionNode = Fn(() => { const p = positionLocal.xz.mul(shape.xy), s = sin(shape.z), c = cos(shape.z); return vec3(p.x.mul(c).add(p.y.mul(s)), 0, p.y.mul(c).sub(p.x.mul(s))).add(spot.xyz); })();
  const dark = varying(spot.w), edge = varying(shape.w), q = abs(uv().mul(2).sub(1));
  // Round when it is all edge, a rounded box when it has a middle.
  const inner = float(1).sub(edge), away = length(max(q.sub(inner), 0)).div(edge);
  m.colorNode = vec4(0, 0, 0, dark.mul(float(1).sub(smoothstep(0, 1, away)).mul(mix(1, .6, away))));
  return Object.assign(new THREE.Mesh(g, m), {name: 'contact', frustumCulled: false, visible: false, renderOrder: 1, data, buffer});
}

export class Contact {
  constructor(city, world) {
    Object.assign(this, {city, world, still: [], stood: new THREE.Vector3(Infinity, 0, 0), count: 0});
    this.mesh = mesh(MOST.high);
    city.scene.add(this.mesh);
  }

  put(x, y, z, dark, wide, long, heading = 0, edge = 1) {
    if (dark < .015 || this.count >= this.limit) return;
    this.mesh.data.set([x, y + .012, z, dark, wide, long, heading, edge], this.count++ * WORDS);
  }

  /** What stands still near the viewer, looked up again after some steps. */
  gather(at, reach) {
    const {herd} = this.world.things ?? {}; this.still.length = 0; this.stood.copy(at);
    if (!herd) return;
    for (const t of herd.items) {
      const far = Math.hypot(t.x - at.x, t.z - at.z); if (far > reach + 4) continue;
      const {size} = herd.models[t.model], tree = herd.kinds[t.model].picture && TREES.test(t.model), way = STANDS[t.model] ?? (tree ? ['tree', .62] : null); if (!way) continue;
      this.still.push({t, way, size, turn: 2 * Math.atan2(t.turn[1], t.turn[3])});
    }
  }

  person(row, m, rest, y, heading, much) {
    for (const [bone, high, wide, long, dark, ahead] of LIMBS) {
      const o = row + AT[bone] * 12, r = AT[bone] * 3, rx = rest[r], ry = rest[r + 1], rz = rest[r + 2];
      this.limb(m[o] * rx + m[o + 1] * ry + m[o + 2] * rz + m[o + 3], m[o + 4] * rx + m[o + 5] * ry + m[o + 6] * rz + m[o + 7], m[o + 8] * rx + m[o + 9] * ry + m[o + 10] * rz + m[o + 11], y, heading, much, high, wide, long, dark, ahead);
    }
  }
  limb(px, py, pz, y, heading, much, high, wide, long, dark, ahead) {
    const up = Math.max(0, py - y - .08) / high; if (up >= 1) return;
    const near = (1 - up) ** 2, grown = 1 + up * .5; // the higher, the fainter and the wider
    this.put(px + Math.sin(heading) * ahead, y, pz + Math.cos(heading) * ahead, dark * near * much, wide * grown * 1.35, long * grown * 1.25, heading);
  }

  /** Once a frame, after people and things have moved. */
  update() {
    const {city, world, mesh: m} = this, {people, camera, level} = city, eye = camera.position, reach = REACH[level.id], share = far => Math.min(1, Math.max(0, (reach - far) / SOFT));
    this.limit = MOST[level.id]; this.count = 0;
    if (Math.hypot(eye.x - this.stood.x, eye.z - this.stood.z) > 3 || this.items !== world.things?.herd?.items.length) { this.items = world.things?.herd?.items.length; this.gather(eye, reach); }
    const fx = -camera.matrixWorld.elements[8], fz = -camera.matrixWorld.elements[10], seen = (x, z) => (x - eye.x) * fx + (z - eye.z) * fz > -2; // not what is behind one's back
    const me = people?.me, rig = me?.human?.rig;
    if (rig && me.holder.visible && me.holder.parent) for (const [bone, high, wide, long, dark, ahead] of LIMBS) {
      const e = rig.byName.get(bone)?.matrixWorld.elements; if (e) this.limb(e[12], e[13], e[14], me.y, me.heading, 1, high, wide, long, dark, ahead);
    }
    if (people?.crowd) for (const p of people.crowd.people) {
      if (!p.seen || p.level > 2) continue;
      const far = Math.hypot(p.x - eye.x, p.z - eye.z), much = share(far) * p.here * p.there; if (much <= 0 || !seen(p.x, p.z)) continue;
      this.person(p.row * TEXELS * 4, people.crowd.data, p.figure.rest, p.y, p.heading, much);
    }
    for (const {t, way: [kind, dark, a, b], size: [w, h, d], turn} of this.still) {
      const far = Math.hypot(t.x - eye.x, t.z - eye.z), much = share(far) * dark; if (much <= 0 || !seen(t.x, t.z)) continue;
      const k = t.size, s = Math.sin(turn), c = Math.cos(turn);
      if (kind === 'legs') {
        const x = w * k * a / 2, z = d * k * b / 2;
        if (far < 12) for (const [i, j] of CORNERS) this.put(t.x + i * x * c + j * z * s, t.y, t.z + j * z * c - i * x * s, much, .085, .085, turn);
        this.put(t.x, t.y, t.z, much * .5, x * 1.35, z * 1.35, turn, .75);
      } else if (kind === 'body') this.put(t.x, t.y, t.z, much, w * k * a / 2 + .09, d * k * b / 2 + .09, turn, Math.min(1, .2 / Math.min(w, d) / k + .12));
      else if (kind === 'post') { this.put(t.x, t.y, t.z, much, a, a); if (b) this.put(t.x, t.y, t.z, much * .3, w * k * b / 2, d * k * b / 2, turn, .8); }
      else { const r = .16 + .045 * h * k; this.put(t.x, t.y, t.z, much, r * 1.9, r * 1.9); this.put(t.x, t.y, t.z, much * .35, r * 5, r * 5); }
    }
    m.geometry.instanceCount = this.count; m.visible = this.count > 0;
    if (this.count) { m.buffer.clearUpdateRanges(); m.buffer.addUpdateRange(0, this.count * WORDS); m.buffer.needsUpdate = true; }
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

// The light of thousands of street lamps and shop windows without a single lamp of three.js: one small picture of the town from above
// holds how much of it arrives where. A light of our own reads it, so that everything with a lit material (houses, people, cars)
// gets it by itself.
import * as THREE from 'three/webgpu';
import {If, cameraViewMatrix, dot, float, length, max, normalWorld, normalize, positionWorld, renderGroup, smoothstep, texture, uniform, vec2, vec3} from 'three/tsl';

const AHEAD = new THREE.Vector4();

export class LampLight extends THREE.Light {
  /** box: [x0, z0, x1, z1] of the town; pixels: along its longer side (about one a metre); real: how many of the nearest lamps, and of the nearest cars, shine from where they are. */
  constructor(box, pixels = 1024, real = [4, 2]) {
    super('#ffffff', 1);
    this.isLampLight = true;
    this.box = box;
    const w = box[2] - box[0], h = box[3] - box[1], k = pixels / Math.max(w, h);
    this.wide = Math.ceil(w * k); this.high = Math.ceil(h * k); this.k = k;
    this.sum = new Float32Array(this.wide * this.high * 3);
    this.map = new THREE.DataTexture(new Uint8Array(this.wide * this.high * 4), this.wide, this.high, THREE.RGBAFormat);
    Object.assign(this.map, {magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true});
    this.lamps = 0;
    this.power = uniform(new THREE.Color(0, 0, 0)); // colour times intensity, for glow()
    const slot = () => uniform(new THREE.Vector4(0, -99, 0, 1)).setGroup(renderGroup);
    this.heads = Array.from({length: real[0]}, () => ({at: slot(), color: uniform(new THREE.Color(0, 0, 0)).setGroup(renderGroup)}));
    this.beams = Array.from({length: real[1]}, () => ({at: slot(), ahead: uniform(new THREE.Vector3(0, 0, 1)).setGroup(renderGroup)}));
    this.hung = []; this.asked = new THREE.Vector3(Infinity, 0, 0);
  }

  /** x, z, reach in metres, colour [r, g, b], power. */
  add(x, z, reach, color, power = 1) {
    if (!this.sum) return; // the picture is done
    const {k, wide, high, sum, box} = this, cx = (x - box[0]) * k, cz = (z - box[1]) * k, r = reach * k; this.lamps++;
    for (let j = Math.max(0, Math.floor(cz - r)); j <= Math.min(high - 1, cz + r); j++) for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(wide - 1, cx + r); i++) {
      const d = Math.hypot(i + .5 - cx, j + .5 - cz) / r; if (d >= 1) continue;
      const v = power * (1 - d * d) ** 2, o = (j * wide + i) * 3; sum[o] += v * color[0]; sum[o + 1] += v * color[1]; sum[o + 2] += v * color[2];
    }
  }

  /** A street lamp: its light on the ground, a bright pool and a wide faint one, and where it hangs. */
  hang(x, y, z, reach, color) { this.add(x, z, reach, color, .9); this.add(x, z, reach * 2.085, color, .42); this.hung.push({x, y, z, reach, color}); }

  /** Once a frame: the lamps nearest to this place, and the nearest cars with their lights on, as Fleet.show() keeps them. */
  near(at, cars = []) {
    if (at.distanceToSquared(this.asked) > 1) {
      this.asked.copy(at);
      for (const h of this.hung) h.far = (h.x - at.x) ** 2 + (h.z - at.z) ** 2;
      const list = this.hung.filter(h => h.far < 3600).sort((a, b) => a.far - b.far);
      this.heads.forEach(({at, color}, i) => { const h = list[i]; if (h) { at.value.set(h.x, h.y, h.z, h.reach); color.value.setRGB(...h.color); } else color.value.setRGB(0, 0, 0); });
    }
    let n = 0;
    for (const car of cars) { if (n === this.beams.length) break; if (car.far > 45 || !(car.lamps?.front > .1)) continue; const {at, ahead} = this.beams[n++], e = car.matrix.elements; ahead.value.set(e[8], e[9] - .04, e[10]).normalize(); at.value.set(e[12], e[13] + .7, e[14], 1.5 * Math.min(1, car.lamps.front)).add(AHEAD.set(ahead.value.x, ahead.value.y, ahead.value.z, 0).multiplyScalar(car.long / 2 - .1)); }
    for (; n < this.beams.length; n++) this.beams[n].at.value.w = 0;
  }

  /** Node: the light of the lamps in the air at a place of the world, for what is no lit surface (rain). */
  glow(place) {
    const {box: [x0, z0], power} = this, m = texture(this.map, place.xz.sub(vec2(x0, z0)).div(vec2(this.wide / this.k, this.high / this.k))).level(0);
    return m.rgb.mul(m.rgb).mul(4).mul(float(1).sub(smoothstep(2.5, 7, place.y.sub(m.a.mul(25.5).sub(4))))).mul(power);
  }

  /** Puts what add() gathered in the picture. ground(x, z): height, so that lamps do not reach the roofs. */
  done(ground = () => 0) {
    const {sum, map, wide, high, k, box} = this, out = map.image.data;
    for (let i = 0, n = wide * high; i < n; i++) { for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.min(255, 128 * Math.sqrt(sum[i * 3 + c])); out[i * 4 + 3] = (ground(box[0] + (i % wide + .5) / k, box[1] + (Math.floor(i / wide) + .5) / k) + 4) * 10; }
    map.needsUpdate = true; map.onUpdate = () => { map.image.data = null; }; this.sum = null; // 16 MB that nobody needs any more
  }
}

class LampLightNode extends THREE.AnalyticLightNode {
  static get type() { return 'LampLightNode'; }
  setup(builder) {
    const {light} = this, [x0, z0] = light.box, span = vec2(light.wide / light.k, light.high / light.k);
    const from = vec3(0, 1, 0).toVar('lampFrom'), direct = vec3(0).toVar('lampDirect'), around = vec3(0).toVar('lampAround');
    If(this.colorNode.g.greaterThan(.001), () => { // by day all this costs one question
      // Walls are lit from a little in front of them.
      const p = positionWorld.xz.add(normalWorld.xz.mul(1.6)), at = p.sub(vec2(x0, z0)).div(span), read = o => texture(light.map, at.add(o)).level(0), here = read(vec2(0)).toVar();
      const step = float(1.6), gx = read(vec2(step.div(span.x), 0)).g.sub(read(vec2(step.div(span.x).negate(), 0)).g), gz = read(vec2(0, step.div(span.y))).g.sub(read(vec2(0, step.div(span.y).negate())).g);
      const height = positionWorld.y.sub(here.a.mul(25.5).sub(4)), fall = float(1).sub(smoothstep(2.2, 8, height)), rest = here.rgb.mul(here.rgb).mul(4).toVar(), sum = vec3(0).toVar(), way = vec3(0).toVar();
      // The nearest lamps are taken out of the picture and shine from where they hang: they give form to faces and walls and leave dark what is behind and above them.
      for (const {at, color} of light.heads) {
        const d = at.xyz.sub(positionWorld).toVar(), q = dot(d.xz, d.xz).div(at.w.mul(at.w)), pool = k => { const t = max(float(1).sub(q.mul(k)), 0); return t.mul(t); }, much = pool(1).mul(.9).add(pool(.23).mul(.42)).toVar();
        rest.assign(max(rest.sub(color.mul(much)), 0));
        much.mulAssign(smoothstep(-.5, .9, d.y).mul(.92).add(.08));
        way.addAssign(normalize(d).mul(much)); sum.addAssign(color.mul(much));
      }
      // The others all at once: from above, leaning to where it is brighter.
      rest.mulAssign(fall); way.addAssign(normalize(vec3(gx.mul(5), .85, gz.mul(5))).mul(rest.g)); sum.addAssign(rest);
      // Head lights on people, walls and other cars; their pools on the road are drawn by traffic/fleet.js.
      for (const {at, ahead} of light.beams) {
        const d = at.xyz.sub(positionWorld).toVar(), far = max(length(d), .3).toVar(), L = d.div(far), near = max(float(1).sub(far.div(26)), 0), much = smoothstep(.8, .985, dot(L, ahead).negate()).mul(near.mul(near)).mul(at.w).mul(float(1).sub(max(normalWorld.y, 0))).toVar();
        way.addAssign(L.mul(much)); sum.addAssign(vec3(1, .93, .78).mul(much));
      }
      // Light from many sides has no direction: that share of it comes from everywhere.
      const one = length(way).div(max(sum.g, 1e-4)).clamp(0, 1), color = sum.mul(this.colorNode);
      from.assign(normalize(way.add(vec3(0, 1e-4, 0)))); direct.assign(color.mul(one).mul(1.7)); around.assign(color.mul(float(.4).add(one.oneMinus().mul(.6))));
    });
    builder.context.irradiance.addAssign(around);
    builder.lightsNode.setupDirectLight(builder, this, {lightDirection: from.transformDirection(cameraViewMatrix), lightColor: direct});
  }
}
LampLight.registerNode?.(LampLightNode);
export {LampLightNode};

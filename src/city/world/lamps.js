// The light of thousands of street lamps and shop windows without a single lamp of three.js: one small picture of the town from above
// holds how much of it arrives where. A light of our own reads it, so that everything with a lit material (houses, people, cars)
// gets it by itself.
import * as THREE from 'three/webgpu';
import {float, max, normalWorld, normalize, positionWorld, smoothstep, texture, uniform, vec2, vec3, cameraViewMatrix} from 'three/tsl';

export class LampLight extends THREE.Light {
  /** box: [x0, z0, x1, z1] of the town; pixels: along its longer side (about one a metre). */
  constructor(box, pixels = 1024) {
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
    // Walls are lit from a little in front of them.
    const p = positionWorld.xz.add(normalWorld.xz.mul(1.6)), at = p.sub(vec2(x0, z0)).div(span), read = o => texture(light.map, at.add(o)).level(0), here = read(vec2(0)).toVar();
    const step = float(1.6), gx = read(vec2(step.div(span.x), 0)).g.sub(read(vec2(step.div(span.x).negate(), 0)).g), gz = read(vec2(0, step.div(span.y))).g.sub(read(vec2(0, step.div(span.y).negate())).g);
    const height = positionWorld.y.sub(here.a.mul(25.5).sub(4)), fall = float(1).sub(smoothstep(2.2, 8, height)), color = here.rgb.mul(here.rgb).mul(4).mul(fall).mul(this.colorNode);
    // From above, leaning to where it is brighter.
    const from = normalize(vec3(gx.mul(5), .85, gz.mul(5)));
    builder.context.irradiance.addAssign(color.mul(.55));
    builder.lightsNode.setupDirectLight(builder, this, {lightDirection: from.transformDirection(cameraViewMatrix), lightColor: color.mul(1.6)});
  }
}
LampLight.registerNode?.(LampLightNode);
export {LampLightNode};

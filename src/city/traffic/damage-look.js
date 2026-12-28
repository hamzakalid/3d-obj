// Shows dents, hanging bumpers, cracked glass and dead lamps on the cars that fleet.js draws. What each hurt car has is one row of a small picture that the shaders read;
// cars without harm have no row and cost nothing but one question a corner.
import * as THREE from 'three/webgpu';
import {abs, atan, attribute, cameraPosition, cross, float, floor, Fn, fract, fwidth, If, int, ivec2, length, Loop, max, min, mix, normalFlat, normalize, normalView, positionGeometry, positionLocal, positionWorld, sin, smoothstep, step, textureLoad, varyingProperty, vec2, vec3} from 'three/tsl';
import {DENTS} from './damage.js';

const ROWS = 24, WIDE = DENTS * 2 + 3; // row 0 stays empty. Two dots for each dent (where, how wide | which way, how deep), then the car's own x and z in the world, then glass and bumpers

export class DamageLook {
  constructor() {
    this.data = new Float32Array(ROWS * WIDE * 4); this.map = new THREE.DataTexture(this.data, WIDE, ROWS, THREE.RGBAFormat, THREE.FloatType); this.map.needsUpdate = true;
    this.rows = Array(ROWS).fill(null); this.used = [];
  }

  /** The row of a car for the instance data of fleet.js; 0: not hurt. Called once for each car that is drawn. */
  row(car) {
    const {harm} = car; if (!harm) return 0;
    let n = this.rows.indexOf(car); if (n < 1) { n = this.rows.findIndex((c, i) => i && (!c || c.far > 60)); if (n < 1) return 0; this.rows[n] = car; harm.shown = 0; }
    const {data} = this, o = n * WIDE * 4, m = car.matrix.elements, q = o + DENTS * 8;
    data.set([m[0], m[1], m[2], harm.glass[0], m[8], m[9], m[10], harm.glass[1], harm.hang[0], harm.hang[1], car.long / 2, car.wide / 2], q);
    if (harm.shown !== harm.news) { harm.shown = harm.news; for (let i = 0; i < DENTS; i++) { const d = harm.dents[i]; data.set(d ? [d.x, d.y, d.z, d.r, d.dx * d.deep, -.12 * d.deep, d.dz * d.deep, Math.min(1, .35 + d.deep * 3)] : [0, -9, 0, .1, 0, 0, 0, 0], o + i * 8); } }
    this.map.needsUpdate = true;
    return n;
  }
  /** The plain shape that throws the shadow of a dented car is smaller, or it would lie before the dents. */
  slim(car, array, at) { if (car.harm) for (const k of [0, 1, 2, 8, 9, 10]) array[at + k] *= .84; }
  forget(car) { const n = this.rows.indexOf(car); if (n > 0) this.rows[n] = null; }

  /** Puts the harm on a material of fleet.js. glass: it is the one for panes. */
  wear(m, glass = false) {
    const {map} = this, hurt = varyingProperty('float', 'vHurt'), panes = varyingProperty('vec2', 'vPanes'), dot = (i, row) => textureLoad(map, ivec2(i, row)), base = m.positionNode ?? positionLocal;
    m.positionNode = Fn(() => {
      const row = int(attribute('dress', 'vec4').w.sub(.5)).toVar(), at = positionGeometry, move = vec3(0).toVar(), most = float(0).toVar(), cracks = vec2(0).toVar();
      If(row.greaterThan(0), () => {
        const x = dot(int(DENTS * 2), row).toVar(), z = dot(int(DENTS * 2 + 1), row).toVar(), more = dot(int(DENTS * 2 + 2), row).toVar();
        Loop(DENTS, ({i}) => {
          const where = dot(int(i).mul(2), row), way = dot(int(i).mul(2).add(1), row), k = smoothstep(1, .12, length(at.sub(where.xyz).mul(vec3(1, .8, 1))).div(where.w)).toVar();
          const crumple = sin(at.x.mul(23).add(at.y.mul(31))).mul(sin(at.z.mul(27).add(at.y.mul(13)))).mul(.3).add(.95); // sheet metal folds, it does not bend like rubber
          move.addAssign(way.xyz.mul(k).mul(crumple)); most.assign(max(most, k.mul(way.w)));
        });
        // A bumper that has come off on one side hangs down there.
        const low = smoothstep(.62, .5, at.y), end = (side, hang) => { const near = smoothstep(more.z.sub(.42), more.z.sub(.3), at.z.mul(side)).mul(low); return near.mul(max(at.x.mul(hang.sign()).div(more.w).mul(.6).add(.4), 0)).mul(abs(hang)); };
        const drop = end(1, more.x).add(end(-1, more.y)); move.y.subAssign(drop.mul(.17)); move.z.addAssign(at.z.sign().mul(drop).mul(.07));
        cracks.assign(vec2(x.w, z.w));
        const up = cross(z.xyz, x.xyz); move.assign(x.xyz.mul(move.x).add(up.mul(move.y)).add(z.xyz.mul(move.z)));
      });
      hurt.assign(most); panes.assign(cracks);
      return base.add(move);
    })();
    if (glass) {
      const broken = panes.x.mul(step(0, positionGeometry.z)).add(panes.y.mul(step(positionGeometry.z, 0))).toVar(), web = cracked(positionGeometry, broken), own = m.opacityNode, tone = m.colorNode;
      m.opacityNode = mix(own, float(.95), web); m.colorNode = mix(tone, vec3(.82, .87, .9), web); m.roughnessNode = mix(m.roughnessNode, float(.7), web);
    } else {
      const torn = smoothstep(.3, .8, hurt.add(sin(positionGeometry.x.mul(61).add(positionGeometry.y.mul(83))).mul(sin(positionGeometry.z.mul(71))).mul(.16))).mul(step(.02, hurt)), tone = m.colorNode;
      m.normalNode = mix(m.normalNode ?? normalView, normalFlat, smoothstep(.08, .4, hurt).mul(.85)).normalize(); // folded metal has edges
      m.colorNode = mix(tone, tone.mul(.35).add(vec3(.05, .052, .055)), torn.mul(.75)); m.roughnessNode = mix(m.roughnessNode, float(.62), torn);
      m.receivedShadowPositionNode = (m.receivedShadowPositionNode ?? positionWorld).add(normalize(cameraPosition.sub(positionWorld)).add(vec3(0, .6, 0)).mul(smoothstep(.02, .3, hurt)).mul(.11)); // folds do not throw stripes on themselves
      if (m.emissiveNode) m.emissiveNode = m.emissiveNode.mul(step(hurt, .42)); // the lamp behind it is dead
    }
    return m;
  }
  dispose() { this.map.dispose(); }
}

/** Lines that run out from where a pane was hit, and rings between them: 0..1 */
function cracked(at, amount) {
  const p = vec2(at.x.add(.22), at.y.sub(1.08).add(at.z.mul(.12))), r = length(p).add(1e-3), a = atan(p.y, p.x).div(6.2832).add(.5), lot = 13, kink = sin(r.mul(17)).mul(.09).add(sin(r.mul(47)).mul(.05)), thin = max(fwidth(at.y).add(fwidth(at.x)).mul(.6), .0016), wide = min(float(.0032).div(thin), 1);
  const turn = a.mul(lot).add(kink), cell = floor(turn.add(.5)), luck = fract(sin(cell.mul(12.99)).mul(437.5)), ray = abs(fract(turn).sub(.5)).mul(r).mul(6.2832 / lot), line = smoothstep(thin.mul(1.4), thin.mul(.3), ray).mul(wide).mul(step(r, luck.mul(.8).add(.35)));
  const ring = abs(fract(r.mul(5.5).add(luck.mul(.7))).sub(.5)).div(5.5), rings = smoothstep(thin.mul(1.3), thin.mul(.3), ring).mul(wide).mul(step(r, .5)).mul(step(.45, luck)), heart = smoothstep(.05, .01, r).mul(.5);
  return min(max(max(line, rings), heart), 1).mul(.85).mul(smoothstep(amount.mul(1.6), amount.mul(1.2), r)).mul(step(.05, amount));
}

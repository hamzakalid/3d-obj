// What the things are made of. Every vertex brings its colour, roughness, metalness, share of the paint and light group, and which layer
// of the pictures it shows, so one material serves all models; every instance brings its place, turn, colour and when it fades in or out.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, cameraPosition, cameraViewMatrix, cross, dFdx, dFdy, dot, float, floor, interleavedGradientNoise, length, log2, max, mix, mod, normalLocal, normalView, normalViewGeometry, normalize, positionGeometry, positionView,
  positionViewDirection, positionWorld, pow, property, screenCoordinate, sin, smoothstep, step, texture, uniform, varying, vec2, vec3, vec4
} from 'three/tsl';

export const FADE = .5; // seconds in which one level gives way to the next
const LEAF = 6; // from this layer of the pictures on there are holes
const BARK = 2; // the layers between have bumps

/** Numbers all materials share. light: cityLight() of the town; toSun: Vector3 that somebody else keeps up to date. */
export const shared = (light, toSun) => ({now: uniform(1), light, toSun: uniform(toSun), wind: uniform(1)});

const at = attribute('at', 'vec4'), turned = attribute('turned', 'vec4'), own = attribute('own', 'vec4'); // place and size, quaternion, [seed, time of fading, state, colour]
const spot = attribute('spot', 'vec3'), tone = attribute('tone', 'vec4'), stuff = attribute('stuff', 'vec4');
const turn = v => v.add(cross(turned.xyz, cross(turned.xyz, v).add(v.mul(turned.w))).mul(2));

/** Puts a vertex of the model where its instance stands. sway: metres that the ends of twigs move; bob: metres that boats go up and down; reach: uniform, metres from
 * the viewer at which small plants have shrunk to nothing. */
const placed = (s, {sway = 0, bob = 0, reach = null} = {}) => Fn(() => {
  const p = positionGeometry.mul(reach ? at.w.mul(smoothstep(reach, reach.mul(.6), length(at.xz.sub(cameraPosition.xz)))) : at.w).toVar(), n = attribute('normal', 'vec3').toVar();
  if (bob) { // rolls and nods about its middle
    const t = s.now, a = sin(t.mul(.93).add(own.x.mul(40))).mul(.035), b = sin(t.mul(.71).add(own.x.mul(90))).mul(.02);
    p.assign(vec3(p.x.sub(p.y.mul(a)), p.y.add(p.x.mul(a)).add(p.z.mul(b)), p.z.sub(p.y.mul(b))));
    p.y.addAssign(sin(t.mul(.8).add(at.x.mul(.21)).add(at.z.mul(.17))).mul(bob));
  }
  normalLocal.assign(turn(n));
  const w = turn(p).add(at.xyz).toVar();
  if (sway) {
    const t = s.now, gust = sin(t.mul(.31).add(at.x.mul(.021)).add(at.z.mul(.017))).mul(.35).add(.65), beat = t.mul(1.25).add(own.x.mul(30));
    const push = vec3(sin(beat.add(w.y.mul(.35))), sin(beat.mul(1.37).add(w.x.mul(1.1)).add(w.z)).mul(.35), sin(beat.mul(.83).add(w.x.mul(.4))));
    w.addAssign(push.mul(tone.a).mul(gust).mul(s.wind).mul(uniform(sway))); // a uniform, so that all plants share their shaders
  }
  return w;
})();

/** While one level gives way to another each shows the pixels that the other one leaves out. */
export const present = s => {
  const since = varying(own.y, 'vSince').setInterpolation(THREE.InterpolationSamplingType.FLAT), share = s.now.sub(since.abs()).div(FADE).clamp(0, 1), noise = interleavedGradientNoise(screenCoordinate);
  return since.greaterThanEqual(0).select(noise.lessThanEqual(share), noise.greaterThan(share));
};

export const paint = varying(Fn(() => { const c = own.w; return pow(vec3(mod(c, 256), mod(floor(c.div(256)), 256), floor(c.div(65536))).div(255), vec3(2.2)); })(), 'vPaint');
const place = varying(spot, 'vSpot'), vTone = varying(tone, 'vTone'), vStuff = varying(stuff, 'vStuff');
const layer = varying(spot.z, 'vLayer').setInterpolation(THREE.InterpolationSamplingType.FLAT);

/** How much of a pixel of a leaf is there. Small copies of the picture lose thin twigs; that is made up for. */
const covered = maps => {
  const a = texture(maps.skins, place.xy).depth(layer.add(.5).toInt()).a, px = vec2(length(dFdx(place.xy)), length(dFdy(place.xy))).mul(maps.skins.image.width), lod = log2(max(max(px.x, px.y), 1));
  return layer.lessThan(LEAF - .5).select(1, a.mul(lod.mul(.32).add(1)));
};

/** The normal with the bumps of bark or stone, without stored tangents. */
const bumpy = (maps, strong = 1) => Fn(() => {
  const N = normalViewGeometry, p1 = dFdx(positionView), p2 = dFdy(positionView), u1 = dFdx(place.xy), u2 = dFdy(place.xy), a = cross(p2, N), b = cross(N, p1);
  const T = a.mul(u1.x).add(b.mul(u2.x)), B = a.mul(u1.y).add(b.mul(u2.y)), scale = float(1).div(max(max(dot(T, T), dot(B, B)), 1e-12).sqrt());
  const has = step(BARK - .5, layer).mul(step(layer, LEAF - .5)), t = texture(maps.relief, place.xy).depth(layer.sub(BARK - .5).clamp(0, 3).toInt()).xyz.mul(2).sub(1);
  return normalize(N.mul(t.z.max(.2)).add(T.mul(scale).mul(t.x).sub(B.mul(scale).mul(t.y)).mul(has.mul(strong))));
})();

const thin = property('float', 'thingThin'), dull = thin.mul(-.8).add(1); // 1 on leaves; a crown does not shine like the one smooth ball that its normals make of it

/** Leaves let light through: a crown against the sun glows instead of turning black. */
export class LeafLight extends THREE.PhysicalLightingModel {
  direct(input, builder) {
    super.direct(input, builder);
    const {lightDirection: L, lightColor, reflectedLight} = input, color = builder.material.leafColor;
    const behind = dot(normalView, L).negate().max(0), against = pow(dot(positionViewDirection, L).negate().max(0), 5);
    reflectedLight.directDiffuse.addAssign(color.mul(lightColor).mul(behind.mul(.42).add(against.mul(.5)).add(.1)).mul(thin).div(Math.PI));
    reflectedLight.directSpecular.mulAssign(dull);
  }
  indirectSpecular(builder) { super.indirectSpecular(builder); builder.context.reflectedLight.indirectSpecular.mulAssign(dull); }
}
const green = property('vec3', 'thingGreen');

function dress(m, maps, s, {leaves = false, relief = false} = {}) {
  m.colorNode = Fn(() => {
    const base = texture(maps.skins, place.xy).depth(layer.add(.5).toInt()).rgb.mul(vTone.rgb).toVar();
    if (leaves) {
      thin.assign(step(LEAF - .5, layer));
      base.assign(mix(mix(base, base.mul(paint), vStuff.z), base.mul(paint), thin));
      green.assign(base.mul(vec3(1.2, 1.25, .4)));
      return base;
    }
    return mix(base, base.mul(paint), vStuff.z);
  })();
  m.roughnessNode = vStuff.x; m.metalnessNode = vStuff.y;
  if (relief) m.normalNode = bumpy(maps); else if (leaves) m.normalNode = normalViewGeometry; // leaves keep the normal of the whole crown on both sides
  return m;
}

/** Everything that is lit and solid. bob: for boats. */
export function solidMaterial(maps, s, {bob = 0, relief = false} = {}) {
  const m = dress(new THREE.MeshStandardNodeMaterial(), maps, s, {relief}), group = floor(vStuff.w.mul(255).add(.5));
  const state = varying(own.z, 'vState').setInterpolation(THREE.InterpolationSamplingType.FLAT), cars = mod(state, 4), walk = floor(state.div(4)), {night, lamp} = s.light;
  m.positionNode = placed(s, {bob}); m.maskNode = present(s);
  // Lamps and lit signs belong to the evening; of a traffic light one lens shines at any hour.
  const is = k => step(k - .5, group).mul(step(group, k + .5)), lens = is(6).mul(step(cars, .5)).add(is(7).mul(step(.5, cars)).mul(step(cars, 1.5))).add(is(8).mul(step(1.5, cars))).add(is(9).mul(step(walk, .5))).add(is(10).mul(step(.5, walk)));
  const signal = step(5.5, group), skin = texture(maps.skins, place.xy).depth(layer.add(.5).toInt()).rgb.mul(vTone.rgb);
  m.emissiveNode = skin.mul(is(5).mul(3.4).add(is(4).mul(1.1)).mul(night).mul(lamp).add(lens.mul(mix(7, 2.6, night))));
  m.colorNode = m.colorNode.mul(mix(1, .16, signal.mul(lens.oneMinus())));
  m.name = 'things';
  return m;
}

/** Trees, bushes, hedges, flowers: leaves with holes, bark, and the pots they stand in. lawn: {reach, ground: texture node, the skins of the town} for small plants. */
export function plantMaterial(maps, s, {sway = .1, relief = false, inside = .7, lawn = null} = {}) {
  const m = dress(new THREE.MeshStandardNodeMaterial({side: THREE.DoubleSide}), maps, s, {leaves: true, relief});
  m.positionNode = placed(s, {sway, reach: lawn?.reach}); m.maskNode = present(s).and(covered(maps).greaterThan(.42));
  m.leafColor = green; m.setupLightingModel = () => new LeafLight();
  if (lawn) { // grass has the light and mostly the colour of the ground it stands on, which its instance names; flowers keep their own
    const k = varying(own.z, 'vState').setInterpolation(THREE.InterpolationSamplingType.FLAT), below = lawn.ground.sample(vec2(.5)).depth(k.max(0).add(.5).toInt()).level(9).rgb, mine = m.colorNode;
    m.colorNode = Fn(() => { const c = mine.toVar(), grey = dot(c, vec3(.25, .65, .1)); c.assign(mix(c, below.mul(grey.div(.16).mul(.7).add(.85).clamp(.95, 2)), k.lessThan(0).select(0, .78))); green.assign(c.mul(.35)); return c; })();
    m.normalNode = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
  }
  // The outermost leaves are not in the shade of their neighbours, only the inside of the crown is.
  m.receivedShadowPositionNode = positionWorld.add(s.toSun.mul(step(LEAF - .5, layer).mul(inside)));
  m.name = 'plants';
  return m;
}

/** Panes of the bus stop and the kiosks. */
export function glassMaterial(s) {
  const m = new THREE.MeshStandardNodeMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: .06, opacity: .2});
  m.colorNode = vec3(.5, .62, .62); m.positionNode = placed(s); m.maskNode = present(s); m.name = 'things: glass';
  return m;
}

/** For the shadow maps only: the same shapes, nothing else. */
export function shadeMaterial(maps, s, {leaves = false, sway = 0, bob = 0} = {}) {
  const m = new THREE.NodeMaterial();
  m.positionNode = placed(s, {sway, bob});
  if (leaves) { m.side = THREE.DoubleSide; m.maskNode = covered(maps).greaterThan(.42); }
  m.name = 'things: shade';
  return m;
}

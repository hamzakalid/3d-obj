// What cars are made of, as far as the eye goes: paint under clear lacquer, glass, chrome, rubber, and the street that is mirrored in all of it.
// Every material reads the same corners (tone, stuff: see models.js) and, for each car, `dress` (paint, how much of it is there), `lamps` and `more` (kind of paint, dirt, dents, blue lights).
import * as THREE from 'three/webgpu';
import {abs, atan, attribute, cameraPosition, cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, exp2, faceDirection, float, floor, fract, fwidth, int, interleavedGradientNoise, length, log2, max, min, mix, normalGeometry, normalView, normalWorld, normalize, output, pmremTexture, positionGeometry, positionView, positionWorld, pow, screenCoordinate, select, sign, sin, smoothstep, step, texture, uv, varying, vec2, vec3, vec4} from 'three/tsl';
import {PLAIN} from './models.js';

const EDGE = 22; // metres over which a car appears at the end of sight
const AWAY = 13; // metres to the houses that a car mirrors
const grain = p => { const a = fract(p.mul(vec3(.1031, .1127, .0973))), q = a.add(dot(a, a.yxz.add(33.33))); return fract(q.xxy.add(q.yxx).mul(q.zyx)); }, hash = p => grain(vec3(p.x, p.y, p.x.add(p.y.mul(1.7))));
const lum = c => dot(c, vec3(.2126, .7152, .0722));

/** The sky as sky.js gives it for lights and mirrors, with a street below it: houses of different heights with windows, dark asphalt, lamps at night. Asked for as three.js asks for any surroundings: a direction and how blurred. */
class Street extends THREE.Node {
  static get type() { return 'StreetAroundCars'; }
  constructor({sky, light, fill, skylight}) { super('vec3'); Object.assign(this, {sky, light, fill, skylight}); }
  setup(builder) {
    const {sky, light, fill, skylight} = this, {context} = builder, d = vec3(context.getUV(this, builder)).toVar(), blur = float(context.getTextureLevel(this)).toVar(), around = pmremTexture(sky, d, blur).rgb.toVar();
    const flat = max(length(d.xz), .05), at = positionWorld.xz.add(d.xz.div(flat).mul(AWAY)), high = positionWorld.y.add(d.y.div(flat).mul(AWAY)), along = at.x.mul(.83).sub(at.y.mul(.71)), house = floor(along.div(7.5)), own = hash(vec2(house, 3.7));
    const up = d.y.div(flat).mul(AWAY), soft = blur.mul(13).add(.22), roof = own.x.mul(6.5).add(3.6), below = smoothstep(roof.add(soft), roof.sub(soft), up).mul(smoothstep(1.5, .7, d.y.abs().add(blur.mul(.3)))).toVar();
    const sharp = smoothstep(.34, .06, blur), window = smoothstep(.3, .36, abs(fract(along.div(2.5)).sub(.5))).oneMinus().mul(smoothstep(.28, .33, abs(fract(high.div(3.1)).sub(.5))).oneMinus());
    const clear = sharp.mul(1.1).add(1), wall = light.street.mul(clear).mul(mix(vec3(.62, .56, .5), vec3(1.3, 1.22, 1.08), own.y)).mul(float(1).sub(window.mul(sharp).mul(.55))).add(vec3(1, .72, .4).mul(window.mul(sharp)).mul(step(.62, hash(vec2(floor(along.div(2.5)), floor(high.div(3.1)))).x)).mul(light.night).mul(.16));
    const road = light.street.mul(clear).mul(.5).mul(mix(1, .75, smoothstep(0, -.6, d.y)));
    const lamps = smoothstep(.05, .012, abs(fract(along.div(11)).sub(.5)).mul(.9)).mul(smoothstep(.09, .03, abs(up.div(AWAY).sub(.42)))).mul(sharp).mul(light.night).mul(2.2);
    const sea = mix(vec3(lum(around)), around, mix(.36, .85, sharp)).mul(fill).mul(mix(skylight, 1.5, sharp)); // a mirror shows the sky as bright as the eye sees it
    return mix(mix(sea, wall, below), road, smoothstep(blur.mul(.35).add(.015), blur.mul(-.35).sub(.015), d.y)).add(vec3(1, .78, .5).mul(lamps));
  }
}

/** The normal, tilted as if the surface stood `high` metres out: also where there are no pictures of normals. */
const raised = (high, n) => { const sx = dFdx(positionView), sy = dFdy(positionView), a = cross(sy, n), b = cross(n, sx), det = dot(sx, a).mul(faceDirection), slope = sign(det).mul(dFdx(high).mul(a).add(dFdy(high).mul(b))); return normalize(abs(det).mul(n).sub(slope)); };

export class Coat {
  /** looks: pictures as layers; about: cars.json; power, edge: uniforms of the fleet; world: of the city, or nothing; rich: with lacquer as a layer of its own. */
  constructor({looks, layers, power, edge, world, rich = true}) {
    Object.assign(this, {looks, power, edge, rich, wet: world?.light?.wet ?? float(0), noise: world?.maps?.noise ?? null});
    this.around = world?.sky?.target ? new Street({sky: world.sky.target.texture, light: world.light, fill: world.sky.fill, skylight: world.sky.skylight}) : null;
    this.gaps = [layers.indexOf('veh_parts') - .5, layers.lastIndexOf('veh_parts') + .9, layers.indexOf('veh_rims')]; // layers in which the dark between the spokes of a wheel is drawn
  }

  surface() {
    const tone = attribute('tone', 'vec4'), stuff = varying(attribute('stuff', 'vec4')), layer = varying(tone.a.mul(255).add(.5)).setInterpolation(THREE.InterpolationSamplingType.FLAT), plain = layer.greaterThan(PLAIN - .5);
    const skin = texture(this.looks, uv()).depth(int(select(plain, float(0), layer))), shade = varying(tone.rgb);
    return {rgb: mix(skin.rgb, vec3(1), step(PLAIN - .5, layer)).mul(shade), skin, plain, stuff, layer, shade};
  }
  /** Patches of dirt, 0..1, that differ from car to car. p: a place on the car. */
  patches(p, seed) { return this.noise ? texture(this.noise, vec2(p.z.add(p.x.mul(.6)).mul(.31).add(seed.mul(7.3)), p.y.mul(.5).add(seed))).g : grain(floor(p.mul(6))).x.mul(.3).add(.35); }

  /** Everything solid of a car. close: with lacquer that mirrors apart from the colour, flakes and grooves. */
  body(close) {
    const lacquer = close && this.rich, m = lacquer ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial(), {rgb, skin, plain, stuff, shade} = this.surface(), {wet} = this;
    const dress = varying(attribute('dress', 'vec4')), lamps = varying(attribute('lamps', 'vec4')), more = varying(attribute('more', 'vec4')), group = stuff.w.mul(255), on = k => step(abs(group.sub(k)), .5), side = varying(step(0, positionGeometry.x));
    const p = varying(positionGeometry), far = positionWorld.distance(cameraPosition), facing = clamp(dot(normalWorld, normalize(cameraPosition.sub(positionWorld))), 0, 1);
    const painted = stuff.z, kind = more.x, metallic = smoothstep(.4, .6, kind).mul(smoothstep(2.6, 2.4, kind)), pearl = smoothstep(1.4, 1.6, kind).mul(smoothstep(2.6, 2.4, kind)), matt = step(2.5, kind);
    const gap = mix(1, smoothstep(.12, .55, skin.r), painted), shiny = painted.mul(matt.oneMinus());
    // Flakes shimmer close by, and what lies in the paint is dark where one looks along it.
    const fine = exp2(floor(log2(max(length(fwidth(p)), .0004).reciprocal()))), flake = close ? grain(floor(p.mul(fine).add(.5))).x.sub(.5).mul(mix(.05, .7, smoothstep(3.5, .8, far))).mul(metallic) : float(0), deep = mix(float(1), mix(.62, 1.12, facing), metallic);
    const pale = mix(dress.rgb, mix(vec3(.62, .7, .95), vec3(1, .9, .82), facing), pearl.mul(mix(.3, .06, facing))), coat = pale.mul(deep).mul(flake.mul(.7).add(1));
    // Dust and splashes: low down, behind the wheels, less where rain washes.
    const spots = this.patches(p, dress.r.add(dress.g.mul(3)).add(more.y)), outside = step(stuff.x, .74), low = smoothstep(.95, .12, p.y.add(spots.sub(.5).mul(.7))), dirt = low.mul(more.y).mul(outside).mul(mix(1, .5, wet)).mul(.62).add(more.y.mul(.05).mul(spots).mul(outside)).toVar();
    const color = mix(rgb, rgb.mul(coat), painted), dry = mix(color, vec3(.21, .17, .125).mul(mix(.75, 1.15, spots)), dirt);
    m.colorNode = dry.mul(mix(1, .8, wet.mul(outside).mul(painted.oneMinus())));
    const rough = mix(stuff.x, mix(mix(float(lacquer ? .5 : .16), float(lacquer ? .36 : .2), metallic), float(.52), matt), painted);
    m.roughnessNode = mix(mix(rough, .85, dirt), .16, wet.mul(outside).mul(.6));
    m.metalnessNode = mix(stuff.y, metallic.mul(lacquer ? .55 : .3).mul(mix(1, .3, pearl)), painted).mul(dirt.oneMinus());
    const lens = on(1).add(on(2)).add(on(3)).add(on(4)).add(on(6)).add(on(7));
    if (lacquer) { // mirrors more than it does in nature where one looks straight at it, because the sky of a picture is never as bright as the real one
      m.clearcoatNode = max(shiny.mul(gap), lens).mul(dirt.mul(.9).oneMinus()).mul(mix(1, 2.6, smoothstep(.12, .5, facing))); m.clearcoatRoughnessNode = mix(.035, .3, dirt); m.clearcoatNormalNode = normalView;
    }
    if (lacquer) m.specularIntensityNode = mix(1, metallic.mul(.6).add(.2), shiny); // below lacquer the colour itself hardly shines
    if (close) m.normalNode = raised(gap.mul(painted).mul(.004), normalView);
    m.aoNode = mix(1, clamp(shade.g.mul(1.15), 0, 1).mul(mix(.35, 1, gap)), painted);
    // Lamps.
    const turn = max(step(abs(lamps.z.sub(side.mul(2).sub(1))), .1), step(1.5, lamps.z)), blue = on(6).mul(step(abs(more.w.sub(1)), .4)).add(on(7).mul(step(abs(more.w.sub(2)), .4)));
    m.emissiveNode = rgb.add(on(2).mul(vec3(.34, .008, .005))).add(on(1).mul(vec3(.16, .155, .14))).mul(on(1).mul(lamps.x).mul(1.6).add(on(2).mul(lamps.y)).add(on(3).mul(turn)).add(on(4).mul(lamps.w)).add(on(5).mul(.35)).add(blue.mul(3))).mul(this.power);
    const letters = plain.or(skin.a.greaterThan(.5));
    m.maskShadowNode = letters; m.maskNode = letters.and(interleavedGradientNoise(screenCoordinate.xy).lessThan(dress.w)).and(far.add(interleavedGradientNoise(screenCoordinate.xy).mul(EDGE)).lessThan(this.edge)); // comes out of the haze grain by grain, not all at once, and goes like that when it is taken away
    return this.under(m, close ? 'car' : 'car far off');
  }

  /** Wheels and the steering wheel: rubber with a tread and rings on its wall, and behind the spokes the disc of the brake. */
  parts() {
    const m = new THREE.MeshStandardNodeMaterial(), {rgb, skin, plain, stuff, layer} = this.surface(), {wet, gaps: [from, to, rims]} = this, p = varying(positionGeometry), n = varying(normalGeometry), r = length(p.yz), turn = atan(p.y, p.z), far = positionWorld.distance(cameraPosition);
    const rubber = step(.88, stuff.x).mul(step(stuff.y, .1)).toVar(), wheel = step(.21, r), inside = step(from, layer).mul(step(layer, to)).add(step(abs(layer.sub(rims).sub(.5)), .6)).mul(select(plain, float(0), float(1)));
    const near = smoothstep(15, 5, far), tread = smoothstep(.62, .3, abs(n.x)), rows = abs(fract(p.x.mul(26)).sub(.5)), cuts = abs(fract(turn.mul(11.14).add(abs(p.x).mul(9))).sub(.5)); // four grooves round it, 70 cuts across
    const groove = max(smoothstep(.36, .46, rows), smoothstep(.36, .44, cuts).mul(.8)).mul(tread), marks = step(.52, fract(turn.mul(1.2732))).mul(step(.35, fract(turn.mul(14)))), wall = tread.oneMinus(), rings = sin(r.mul(520)).mul(.5).add(.5);
    const tyre = rubber.mul(wheel).mul(inside.oneMinus()), high = tyre.mul(near).mul(groove.mul(-.002).add(wall.mul(rings.mul(.0007).add(marks.mul(smoothstep(.012, .006, abs(r.sub(.262)))).mul(.0012)))));
    const disc = rubber.mul(inside).mul(smoothstep(.055, .065, r)).mul(smoothstep(.168, .16, r)).mul(smoothstep(.09, .03, lum(skin.rgb))), brushed = sin(r.mul(1500)).mul(.12).add(.5);
    const spots = this.patches(p.mul(2.3), float(.31)), dust = tyre.mul(mix(.03, .2, spots)).add(step(.5, stuff.y).mul(spots).mul(.1));
    m.colorNode = mix(mix(mix(rgb, vec3(.042).add(wall.mul(near).mul(rings.mul(.016).add(marks.mul(smoothstep(.012, .006, abs(r.sub(.262)))).mul(.05)))).mul(groove.mul(.8).oneMinus()), tyre.mul(step(PLAIN - .5, layer))), vec3(brushed.mul(.7)), disc).mul(mix(1, 1.7, step(.5, stuff.y))).mul(mix(1, .55, tyre.mul(select(plain, float(0), float(1))))), vec3(.13, .115, .095), dust).mul(mix(1, .7, wet.mul(rubber)));
    m.roughnessNode = mix(mix(mix(stuff.x, .78, tyre), .34, disc), .3, wet.mul(rubber).mul(.7)); m.metalnessNode = mix(stuff.y, .8, disc).mul(dust.oneMinus());
    m.normalNode = raised(high, normalView);
    return this.under(m, 'car parts');
  }

  /** Glass: dark towards the inside, a mirror the flatter one looks at it. Its shine is not thinned by how clear it is, so light glints on it. And the lettering on doors. */
  glass() {
    const m = new THREE.MeshStandardNodeMaterial({transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor}), {rgb, skin, plain, stuff} = this.surface();
    const facing = clamp(dot(normalWorld, normalize(cameraPosition.sub(positionWorld))), 0, 1), mirrors = pow(facing.oneMinus(), 5).mul(.92).add(.06);
    Object.assign(m, {colorNode: rgb.mul(select(plain, float(.16), float(1))), roughnessNode: select(plain, float(.03), stuff.x), metalnessNode: float(0), opacityNode: select(plain, float(1).sub(mirrors.oneMinus().mul(.62)), skin.a), name: 'car glass'});
    m.outputNode = vec4(output.rgb.mul(select(plain, float(1), skin.a)), output.a);
    return this.under(m, 'car glass');
  }

  under(m, name) { if (this.around) m.envNode = this.around; m.name = name; return m; }
}

// Water in basins of stone, so clear and shallow that one sees through it: the ground with its tiles, moved by the bending of light; the net of
// light on it; sky and houses mirrored as strongly as the angle wants; rings that run out from where water falls in, come back from the walls and
// cross each other (they are really worked out, on a grid of a few centimetres); foam.
import * as THREE from 'three/webgpu';
import {Fn, If, abs, atan, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, dot, exp, float, floor, fract, fwidth, dFdx, dFdy, length, max, min, mix, normalView, normalize, output, pmremTexture, positionWorld, pow, property, reflect, refract, reflector, round, screenUV, sin, smoothstep, sqrt, step, texture, uniform, uniformArray, varying, vec2, vec3, vec4} from 'three/tsl';
import {COURT} from '../water.js';
import {foamAt, netAt, rainOn, ripples, roughFor} from '../waves.js';
import {FALLS, POOL} from './fountain.js';

const SIDE = 11.52, TILES = 384; // metres across the picture of the ground, stones across it: 3 cm each
const {R, WATER, FLOOR, STEM, NOZZLES, LAMPS} = POOL, DEEP = WATER - FLOOR, SEVENTH = Math.PI / 4;
const THIRST = [.72, .1, .07]; // how much of red, green and blue is lost in a metre of water: what is left is a fresh aqua

const random = a => () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));

/** The colours of the small stones on the ground of the pool, one pixel each: a star of eight points round the stem, a running wave and a dark edge. */
export function mosaic(n = TILES) {
  const out = new Uint8Array(n * n * 4), rng = random(3), aqua = ['#b9e8e6', '#a3dddd', '#d0f1ec', '#93d2d8', '#aee3e4', '#c3ecf0'].map(hex), blue = ['#1f5fa0', '#2a70b0', '#17508c', '#2f7fb8'].map(hex), teal = ['#55b4c4', '#66c2cd', '#4aa6ba', '#7accd4'].map(hex), white = ['#f2f6ee', '#e6efe8'].map(hex), gold = ['#e3bd62', '#d3a84c'].map(hex);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + .5) / n * SIDE - SIDE / 2, z = (j + .5) / n * SIDE - SIDE / 2, r = Math.hypot(x, z), a = Math.atan2(x, z), eighth = Math.abs(((a / (Math.PI / 4)) % 1 + 1.5) % 1 - .5), point = r / (3.05 + 1.35 * (1 - 2 * eighth) ** 1.2), wave = r - 5.02 - .13 * Math.sin(a * 28), lines = [Math.abs(point - 1) * 3.6 < .055, Math.abs(point - .86) * 3.6 < .03];
    let of = aqua;
    if (r > 5.42) of = blue; else if (r > 5.36) of = white; else if (Math.abs(wave) < .035) of = blue; else if (r > 4.7 && wave > .035 && wave < .1) of = teal; else if (r > 4.68 && r < 4.74) of = teal;
    else if (lines[0]) of = blue; else if (lines[1]) of = white; else if (point < .86) of = rng() < .5 ? teal : aqua; else if (rng() < .012) of = gold;
    if (r < 1.5) of = blue;
    const c = of[Math.floor(rng() * of.length)], k = .9 + .16 * rng(), o = (j * n + i) * 4; for (let q = 0; q < 3; q++) out[o + q] = Math.min(255, c[q] * k); out[o + 3] = 255;
  }
  return out;
}

function groundOf() {
  const t = new THREE.DataTexture(mosaic(), TILES, TILES); Object.assign(t, {colorSpace: THREE.SRGBColorSpace, magFilter: THREE.NearestFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true, onUpdate: () => { t.image.data = null; }});
  return t;
}

/** Distance to the nearest of eight points at radius r (level places [x, z] seen from the middle), the first at `turn` eighths, and which one it is. */
const nearest = (p, r, turn) => { const k = round(atan(p.x, p.y).div(SEVENTH).sub(turn)).add(turn), a = k.mul(SEVENTH); return {k, at: vec2(sin(a), cos(a)).mul(r)}; };

/** The rings of the pool: height and speed of the water on a grid, two pictures that take turns. */
export class Rings {
  constructor(renderer, waves, clock, size) {
    const make = () => { const t = new THREE.RenderTarget(size, size, {type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false}); return t; };
    Object.assign(this, {renderer, size, pair: [make(), make()], now: 0, late: 0, dt: uniform(1 / 60), pokes: uniformArray(Array.from({length: 6}, () => new THREE.Vector4(0, 0, .05, 0)), 'vec4'), still: true});
    this.before = texture(this.pair[0].texture); this.shown = texture(this.pair[0].texture);
    const {dt, pokes} = this, m = new THREE.NodeMaterial(), cell = SIDE / size, C = .56, k = C * C / (cell * cell), at = screenUV, p = at.sub(.5).mul(SIDE).toVar(), inside = q => { const n = nearest(q, 1, 0); return length(q).lessThan(R).and(dot(q, n.at).greaterThan(STEM)); };
    m.fragmentNode = Fn(() => {
      const me = this.before.sample(at).toVar(), side = (x, y) => { const s = this.before.sample(at.add(vec2(x, y).div(size))), q = p.add(vec2(x, y).mul(cell)); return inside(q).select(s, me); }; // walls throw the waves back
      const e = side(1, 0).toVar(), w = side(-1, 0).toVar(), s = side(0, 1).toVar(), n = side(0, -1).toVar(), sum = e.xy.add(w.xy).add(s.xy).add(n.xy).sub(me.xy.mul(4)).toVar();
      const hit = nearest(p, FALLS.jets, .5), far = length(p.sub(hit.at)), r = length(p), t = float(clock);
      const beat = sin(t.mul(16.3).add(hit.k.mul(2.4))).add(sin(t.mul(21.7).add(hit.k.mul(5.1))).mul(.7)).add(sin(t.mul(11.9).add(hit.k.mul(3.3)))).mul(exp(far.div(.085).pow(2).negate())).mul(3.5);
      const rough = waves.waves.sample(vec2(atan(p.x, p.y).mul(3 / Math.PI), t.mul(1.35).add(r.mul(.2)))).level(0).a.sub(.5).mul(exp(r.sub(FALLS.curtain).div(.09).pow(2).negate())).mul(10.5);
      const push = beat.add(rough).toVar();
      for (let i = 0; i < 6; i++) { const q = pokes.element(i); push.addAssign(q.w.mul(exp(length(p.sub(q.xy)).div(q.z).pow(2).negate()))); }
      push.subAssign(me.x.mul(30)); // water sinks back: no slow swell of the whole pool
      const speed = me.y.add(sum.x.mul(k).add(push).mul(dt)).add(sum.y.mul(.0025)).mul(exp(dt.mul(-.12))).toVar(), high = me.x.add(speed.mul(dt)).mul(exp(dt.mul(-.05)));
      return inside(p).select(vec4(clamp(high, -.2, .2), clamp(speed, -4, 4), e.x.sub(w.x).div(2 * cell), s.x.sub(n.x).div(2 * cell)), vec4(0));
    })();
    this.quad = new THREE.QuadMesh(m); this.quad.name = 'rings';
  }
  /** A splash at x, z (from the middle). */
  poke(x, z, r, power) { const q = this.pokes.array[this.next = ((this.next ?? 0) + 1) % 6]; q.set(x, z, r, power); }
  /** One step of dt seconds. */
  step(dt) {
    const {renderer, pair, quad} = this, to = pair[1 - this.now], old = renderer.getRenderTarget(), clear = renderer.autoClear;
    this.dt.value = dt; this.before.value = pair[this.now].texture;
    renderer.autoClear = false; renderer.setRenderTarget(to); quad.render(renderer); renderer.setRenderTarget(old); renderer.autoClear = clear;
    this.now = 1 - this.now; this.shown.value = to.texture;
    for (const q of this.pokes.array) q.w = 0;
  }
  dispose() { this.pair.forEach(t => t.dispose()); this.quad.material.dispose(); }
}

/** What of sky and houses comes from a direction, without looking: the sky, and below the roofs the fronts round the square. */
export function around({maps, light, sky: {toSun}, sunny}, dir, rough) {
  const up = dir.y.div(max(length(dir.xz), .05)), turn = atan(dir.x, dir.z).div(2 * Math.PI), tone = texture(maps.noise, vec2(turn.mul(2.3), .37)).level(2), roof = tone.r.mul(.3).add(.2), sky = pmremTexture(maps.sky, normalize(vec3(dir.x, max(dir.y, .03), dir.z)), rough).rgb;
  const faces = max(dot(normalize(dir.xz.add(1e-4)), toSun.xz).negate(), 0), wall = light.street.mul(.8).add(sunny.mul(faces.mul(.17))).mul(mix(vec3(.85, .52, .4), vec3(1.2, 1.08, .92), smoothstep(.3, .7, tone.g))).mul(mix(.4, 1.35, smoothstep(.38, .62, texture(maps.noise, vec2(turn.mul(9), up.mul(1.7))).level(rough.mul(14)).b))).add(vec3(1, .7, .42).mul(light.night).mul(.05));
  return mix(wall, sky, smoothstep(-.05, .06, up.sub(roof)));
}

/** Light of the whole sky on something level, as the town gets it (Sky.draw). */
export const fromAbove = ({maps, sky}) => { const c = pmremTexture(maps.sky, vec3(0, 1, 0), float(1)).rgb; return varying(mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, .36).mul(sky.fill).mul(sky.skylight), 'vFromAbove'); }; // the same everywhere: asked at the corners only
const left = way => exp(vec3(...THIRST).mul(way).negate());
const fresnel = c => float(.02).add(float(.98).mul(pow(float(1).sub(c), 5)));

/**
 * The pool of the fountain. of: {maps, light, sky, waves, clock, rings, at: [x, y, z] of the middle}; mirror: a second view of the town may be drawn.
 * userData.mirror, userData.target as for water() in water.js.
 */
export function poolWater(of, {mirror = true, layers = 4, scale = .5} = {}) {
  const {maps, light, sky, waves, clock, rings, at: [cx, cy, cz]} = of, m = new THREE.MeshStandardNodeMaterial(), mesh = new THREE.Mesh(new THREE.CircleGeometry(R + .012, 96).rotateX(-Math.PI / 2), m), tiles = texture(groundOf()), top = cy + WATER;
  Object.assign(mesh, {name: 'pool', receiveShadow: true}); mesh.position.set(cx, top, cz);
  const normal = property('vec3', 'poolNormal'), rough = property('float', 'poolRough'), glow = property('vec3', 'poolGlow'), ground = property('vec3', 'poolGround');
  let view = null;
  if (mirror) {
    view = reflector({resolutionScale: scale, bounces: false, generateMipmaps: true}); const {reflector: drawn} = view, share = uniform(0), draw = drawn.updateBefore.bind(drawn), eye = drawn.getVirtualCamera.bind(drawn);
    view.target.rotation.x = -Math.PI / 2; view.target.position.set(cx, top, cz);
    drawn.getVirtualCamera = camera => { const c = eye(camera); c.layers.set(COURT); return c; };
    drawn.updateBefore = frame => (share.value > .01 ? draw(frame) : false);
    Object.assign(mesh.userData, {target: view.target, reflector: drawn, mirror: share});
  }
  m.colorNode = Fn(() => {
    const p = positionWorld.xz.sub(vec2(cx, cz)).toVar(), way = positionWorld.sub(cameraPosition).toVar(), far = length(way), I = way.div(far).toVar(), r = length(p).toVar(), foot = length(fwidth(p)).toVar();
    // The water: rings of the grid, and finer ripples that the wind and the drops make, livelier where water falls in.
    const wide = smoothstep(.24, .07, foot).toVar(), ring = rings.shown.sample(p.div(SIDE).add(.5)).toVar(), wild = exp(r.sub(FALLS.curtain).max(0).mul(-.55)).mul(.7).add(.3);
    const fine = ripples(waves, p, [[.62, .5, .05], [1.05, 2.7, .05], [1.7, 4.4, .045], [.41, 5.6, .035]].slice(0, layers), {clock}), slope = ring.zw.mul(wide).add(fine.slope.mul(wild)).toVar(); If(of.rain.greaterThan(.01), () => { slope.addAssign(rainOn(p, clock).mul(of.rain).mul(smoothstep(.09, .02, foot))); });
    const loose = fine.spread.mul(wild.mul(wild)).add(dot(ring.zw, ring.zw).mul(float(1).sub(wide)).mul(.5)).toVar(), N = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar(), c = max(dot(I, N).negate(), .02).toVar(), f = fresnel(c).mul(mix(1, .8, smoothstep(0, .03, loose))).toVar();
    normal.assign(N); rough.assign(roughFor(loose, .1));

    // Into the water: the ray goes on, bent, to the ground, the wall or the stem.
    const T = refract(I, N, float(1 / 1.333)).toVar(), run = T.xz.toVar(), down = max(T.y.negate(), .2), low = float(DEEP).div(down).toVar(), a = max(dot(run, run), 1e-4), b = dot(p, run), wall = b.negate().add(sqrt(max(b.mul(b).sub(a.mul(r.mul(r).sub(R * R))), 0))).div(a).max(.001).toVar();
    const n = nearest(p, 1, 0), into = dot(run, n.at).negate(), gap = dot(p, n.at).sub(STEM).max(0), stem = into.greaterThan(.01).select(gap.div(max(into, .01)), 99).toVar(), spot = p.add(run.mul(stem)), beside = abs(spot.x.mul(n.at.y).sub(spot.y.mul(n.at.x))).lessThan(STEM * .4142);
    stem.assign(beside.select(stem, 99));
    const flat = p.add(run.mul(low)).toVar(), t = min(low, min(wall, stem)).toVar(), end = p.add(run.mul(t)).toVar(), dx = dFdx(flat).toVar(), dy = dFdy(flat).toVar(), px = max(length(dx), length(dy)).toVar();
    const isWall = step(wall, min(low, stem)), isStem = step(stem, min(low, wall)), dark = t.mul(down); // how far below the surface
    // Small stones with light joints; far away only their mean colour.
    const joints = q => { const e = abs(fract(q.div(SIDE / TILES)).sub(.5)).mul(SIDE / TILES), d = float(SIDE / TILES / 2).sub(max(e.x, e.y)); return mix(clamp(float(.0016).sub(d).div(max(px, .0006)).add(.5), 0, 1), .17, smoothstep(.006, .022, px)); };
    const stones = mix(tiles.sample(flat.div(SIDE).add(.5)).grad(dx.div(SIDE), dy.div(SIDE)).rgb, vec3(.62, .74, .72), joints(flat).mul(.7)).toVar();
    // Coins that people have thrown in.
    const cell = floor(flat.div(.23)), h = fract(sin(vec3(dot(cell, vec2(12.99, 78.23)), dot(cell, vec2(39.35, 11.14)), dot(cell, vec2(73.16, 52.24)))).mul(4375.5)).toVar(), coin = length(fract(flat.div(.23)).sub(h.xy.mul(.7).add(.15))).mul(.23), money = clamp(float(.0125).sub(coin).div(max(px, .001)).add(.5), 0, 1).mul(step(.74, h.z)).mul(smoothstep(.03, .012, px));
    stones.assign(mix(stones, mix(vec3(.75, .5, .2), vec3(.62, .6, .55), step(.87, h.z)).mul(mix(.6, 1.25, smoothstep(.0125, .004, abs(coin.sub(.004))))), money));
    // Four drains, the pipes and the lamps.
    const drain = nearest(flat, 4.35, .25), hole = length(flat.sub(drain.at)), grille = clamp(float(.11).sub(hole).div(max(px, .001)).add(.5), 0, 1).mul(step(.5, fract(drain.k.sub(.25).mul(.5).add(.25)))), bars = smoothstep(.3, .5, abs(fract(hole.mul(34)).sub(.5)));
    stones.assign(mix(stones, mix(vec3(.02, .05, .06), vec3(.4, .38, .33), bars), grille));
    const edge = vec2(atan(end.x, end.y).mul(R), dark), tile = vec3(.03, .2, .34).mul(mix(.75, 1.2, fract(sin(dot(floor(edge.div(.03)), vec2(12.99, 78.23))).mul(437.5)))), rim = mix(tile, vec3(.62, .74, .72), joints(edge).mul(.6));
    stones.assign(mix(stones, rim, isWall)); stones.assign(mix(stones, vec3(.55, .48, .36), isStem));
    const near = (k, r2) => { const s = clamp(dot(k.sub(p), run).div(a), 0, t); return {d: length(p.add(run.mul(s)).sub(k)), s, cover: clamp(float(r2).sub(length(p.add(run.mul(s)).sub(k))).div(max(foot, .001)).add(.5), 0, 1)}; };
    const pipe = near(nearest(p, NOZZLES, .5).at, .036), lampAt = p.add(run.mul(float(WATER - .12).div(down))), lamp = nearest(lampAt, LAMPS, 0), glass = length(lampAt.sub(lamp.at)), lens = clamp(float(.1).sub(glass).div(max(foot, .001)).add(.5), 0, 1), housing = clamp(float(.135).sub(glass).div(max(foot, .001)).add(.5), 0, 1);
    const turn = p.add(run.mul(pipe.s)).sub(nearest(p, NOZZLES, .5).at).div(.036), round_ = clamp(dot(turn, vec2(.3, -.9)).mul(.6).add(.5), 0, 1);
    stones.assign(mix(stones, vec3(.32, .2, .1).mul(mix(.35, 1.5, round_)), pipe.cover)); stones.assign(mix(stones, mix(vec3(.24, .16, .09), vec3(.72, .8, .78), lens), housing));

    // Foam: thick where water falls in; it drifts outwards and thins out. Two pictures of it take turns, so that it is never pulled long.
    const fall = nearest(p, FALLS.jets, .5), off = length(p.sub(fall.at)).toVar(), outer = r.sub(FALLS.curtain).toVar(), white = float(0).toVar(), bubbles = float(0).toVar();
    const strands = smoothstep(.36, .64, waves.waves.sample(vec2(atan(p.x, p.y).mul(8 / Math.PI), float(clock).mul(.31))).level(1).a).toVar(); // the sheet falls in strands: here more, there nothing
    const share = exp(outer.div(.1).pow(2).negate()).mul(strands.mul(.44).add(.05)).add(exp(off.div(.14).pow(2).negate()).mul(.62)).add(exp(max(outer, 0).mul(-1.9)).mul(step(0, outer)).mul(.3)).add(smoothstep(.1, -.3, outer).mul(strands.mul(.14).add(.08))).add(exp(off.mul(-2.6)).mul(.3)).add(smoothstep(R - .09, R, r).mul(.12)).clamp(0, 1).toVar();
    const away = normalize(p.add(1e-4)).mul(.65).add(p.sub(fall.at).div(off.add(.25)).mul(.6)).mul(.34);
    for (const k of [0, .5]) { const phase = fract(float(clock).div(2.6).add(k)), q = foamAt(waves, p.sub(away.mul(phase.sub(.5)).mul(2.6)).add(k * 7.7), share.mul(mix(1.1, .85, phase)), .95), w = float(1).sub(abs(phase.sub(.5)).mul(2)); white.addAssign(q.white.mul(w)); bubbles.addAssign(q.light.mul(w)); }
    white.mulAssign(.92);

    // What comes up out of water is thinned, for the rays spread as they leave it: hence the .86 for the sun and the .62 for the sky.
    // Light down there: the net from the ripples, bent by the rings, and rings of light from the rings themselves.
    const L = sky.toSun, sunk = left(t.add(float(DEEP).mul(1.15))), sharp = smoothstep(.06, .014, px), wave = rings.shown.sample(end.div(SIDE).add(.5)).x, lens2 = clamp(float(1).div(max(float(1).sub(wave.mul(46)), .3)), .55, 2.6), net = mix(1, netAt(waves, end.add(ring.zw.mul(.16)), 1.1, clock), sharp).mul(mix(1, lens2, sharp)).mul(float(1).sub(share.mul(.55))).toVar();
    const veil = clamp(share.mul(.55), 0, .6); // the smallest bubbles hang in the water below the foam
    net.assign(mix(net, 1, light.night.mul(.45)));
    const lit = mix(stones, vec3(.72, .93, .92), veil).toVar();
    ground.assign(vec3(end.x.add(cx), float(top).sub(dark), end.y.add(cz)));
    const straight = clamp(L.y.div(max(dot(N, L), .15)), .3, 1.6), sunk2 = lit.mul(sunk).mul(net).mul(straight).mul(float(1).sub(f)).mul(.86);

    // The mirror: what the second view of the town shows in that direction, else a stand-in.
    const M = reflect(I, N).toVar(); M.y.assign(max(M.y, .015)); M.assign(normalize(M));
    const seen = around(of, M, float(.04).add(sqrt(loose).mul(.9))).toVar();
    if (view) {
      const to = positionWorld.add(M.mul(14)), clip = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(to.x, float(2 * top).sub(to.y), to.z, 1)), s = clip.xy.div(max(clip.w, .01)), uv = vec2(float(.5).sub(s.x.mul(.5)), float(.5).sub(s.y.mul(.5))), inView = smoothstep(0, .04, min(min(uv.x, float(1).sub(uv.x)), min(uv.y, float(1).sub(uv.y))));
      const soft = sqrt(loose).mul(.16).add(.006), got = [-1, 0, 1].map(k => view.sample(uv.add(vec2(0, soft.mul(k))).clamp(.002, .998))).reduce((a, b) => a.add(b)).div(3).toVar(); // ripples too small to be seen draw it out upwards
      seen.assign(mix(seen, got.rgb, got.a.mul(inView).mul(mesh.userData.mirror)));
    }
    // Lamps under water: their glass, a warm pool of light on the stones round each, and a little of it in all the water.
    const warm = vec3(1, .72, .4).mul(light.night).mul(light.lamp), by = length(end.sub(nearest(end, LAMPS, 0).at)), lampLight = float(.9).div(by.mul(by).mul(7).add(.35)).mul(mix(1, net, .6)).add(.18), haze = exp(glass.mul(-5)).mul(.5);
    const over = fromAbove(of).mul(mix(.62, 1, sky.clear)), froth = vec3(.86, .92, .93).mul(bubbles);
    glow.assign(mix(lit.mul(sunk).mul(over.mul(.62).add(warm.mul(lampLight))).add(warm.mul(vec3(.55, .85, .7)).mul(haze.add(lens.mul(2.5))).add(over.mul(vec3(.02, .055, .055)).mul(float(1).sub(exp(t.mul(-1.4)))))).mul(float(1).sub(f)).add(seen.mul(f)), froth.mul(over.add(warm.mul(.35))), white));
    // A dark line where the water climbs up the stone.
    glow.mulAssign(mix(.45, 1, smoothstep(0, .02, float(R).sub(r)))); rough.assign(mix(rough, .8, white));
    return vec4(mix(sunk2, froth.mul(.95), white), 1);
  })();
  m.normalNode = normalize(normal.transformDirection(cameraViewMatrix)); m.roughnessNode = rough; m.metalnessNode = float(0); m.aoNode = float(0); m.setupEnvironment = () => null; m.emissiveNode = glow; m.receivedShadowPositionNode = ground; m.name = 'pool of the fountain'; // the light of the sky is in `glow` already
  return mesh;
}

/** Small basins: the bowls of the fountain and the pool of the mosque. uv: metres from the middle, where a little water falls in; tint: colour of the ground, alpha how stirred it is. */
export function basinMaterial(of, deep = .11) {
  const {sky, waves, clock} = of, m = new THREE.MeshStandardNodeMaterial(), at = varying(attribute('uv', 'vec2'), 'vUv'), tint = varying(attribute('tint', 'vec4'), 'vTint'), normal = property('vec3', 'basinNormal'), rough = property('float', 'basinRough'), glow = property('vec3', 'basinGlow');
  m.colorNode = Fn(() => {
    const I = normalize(positionWorld.sub(cameraPosition)).toVar(), r = length(at).add(.01).toVar(), t = float(clock), fine = ripples(waves, positionWorld.xz, [[.62, .5, .06], [1.05, 2.7, .06], [.41, 4.6, .05]], {clock}), foot = length(fwidth(at)).toVar();
    const phase = r.mul(38).sub(t.mul(17)).add(sin(atan(at.x, at.y).mul(3).add(t)).mul(.7)), ring = at.div(r).mul(cos(phase).mul(.8).add(cos(phase.mul(.57).add(1)).mul(.6)).mul(exp(r.mul(-1.7))).mul(.16)).mul(smoothstep(.06, .015, foot));
    const stir = tint.a.mul(tint.a).mul(1.07).add(.08).toVar(), slope = fine.slope.add(ring).mul(stir).toVar(), N = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar(), f = fresnel(max(dot(I, N).negate(), .02)).toVar(), T = refract(I, N, float(1 / 1.333)), way = float(deep).div(max(T.y.negate(), .2)), end = positionWorld.xz.add(T.xz.mul(way)).toVar();
    const px = length(fwidth(end)).toVar(), cell = end.div(.03), e = abs(fract(cell).sub(.5)), joint = mix(clamp(max(e.x, e.y).sub(.45).div(max(px.div(.03), .02)).add(.5), 0, 1), .17, smoothstep(.006, .022, px)), id = floor(cell), pick = mix(fract(sin(dot(id, vec2(12.99, 78.23))).mul(437.5)), .5, smoothstep(.008, .025, px));
    const stones = mix(pow(tint.rgb, vec3(2.2)).mul(mix(.7, 1.35, pick)), vec3(.62, .74, .72), joint.mul(.6)), sunk = left(way.add(deep)), net = mix(1, netAt(waves, end.add(ring.mul(.1)), .8, clock), smoothstep(.05, .012, px).mul(.8)), L = sky.toSun, M = reflect(I, N).toVar(); M.y.assign(max(M.y, .015));
    normal.assign(N); rough.assign(roughFor(fine.spread.mul(stir).mul(stir), .1));
    glow.assign(stones.mul(sunk).mul(fromAbove(of)).mul(.62).mul(float(1).sub(f)).add(around(of, normalize(M), mix(.4, .06, tint.a)).mul(f))); // still water is seen in courts, not between house fronts: what it mirrors is soft
    return vec4(stones.mul(sunk).mul(net).mul(clamp(L.y.div(max(dot(N, L), .15)), .3, 1.6)).mul(float(1).sub(f)), 1);
  })();
  m.normalNode = normalize(normal.transformDirection(cameraViewMatrix)); m.roughnessNode = rough; m.metalnessNode = float(0); m.aoNode = float(0); m.setupEnvironment = () => null; m.emissiveNode = glow; m.name = 'basin water';
  return m;
}

/** A skin of water on stone: what lies below it is darker, and it shines. uv.y: how wet; it runs down in streaks. */
export function wetSkin(of) {
  const {maps, clock} = of, m = new THREE.MeshStandardNodeMaterial({transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetUnits: -12}), at = varying(attribute('uv', 'vec2'), 'vUv'), p = positionWorld, run = texture(maps.noise, vec2(at.x.mul(.9), p.y.mul(.35))).r, film = texture(maps.noise, vec2(at.x.mul(2.3), p.y.mul(1.6).add(float(clock).mul(.55)))).g, much = at.y.mul(smoothstep(.1, .5, run.add(at.y.mul(.5)))).mul(.5).max(.002);
  m.colorNode = vec4(0, 0, 0, 1); m.opacityNode = much; m.roughnessNode = mix(.5, .24, film); m.metalnessNode = float(0); m.aoNode = float(.35); m.normalNode = normalize(normalView.add(vec3(film.sub(.5).mul(.35), run.sub(.5).mul(.2), 0)));
  m.outputNode = vec4(output.rgb.div(much).mul(smoothstep(0, .3, at.y)), much); m.name = 'wet stone'; // the shine is not thinned by how little it darkens
  return m;
}

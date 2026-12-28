// The sea and the lake: waves of many sizes, each at its own speed; the ground seen through them, bent by their slopes, green where it is shallow, blue where it is deep;
// sky and town mirrored in them; surf that runs up the beach and draws back; foam where the water meets something.
// Near the water, at the levels middle and high, it reads what was drawn before it (a copy of the picture and of the depth): so posts, hulls, stones and legs go on below the
// surface. Elsewhere it lies over the ground half clear, and paints the sand itself where that is deeper than a hand.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraFar, cameraNear, cameraPosition, cameraViewMatrix, cos, dot, exp, float, floor, fract, length, max, min, mix, normalize, output, perspectiveDepthToViewZ, pmremTexture, positionGeometry, positionLocal, positionView, positionWorld, pow, property, reflector, screenSize, screenUV, sin,
  smoothstep, sqrt, step, texture, time, uniform, varying, vec2, vec3, vec4
} from 'three/tsl';
import {S, SURFACES} from './looks.js';
import {BED} from './shores.js';
import {openSea} from './sky.js';
import {foamAt, netAt, ripples, roughFor, speedOf, waveMaps} from './waves.js';

export const MIRRORED = 3, COURT = 8; // layers of objects that show in sea and lake, and in the pool of the fountain, which sees only what stands around its square

const WIND = -1.35; // where the waves of the sea run to: onto the beach
/** Long waves that lift the surface: [metres, heading, height above the mean]. */
export const SWELL = [[23, WIND - .1, .1], [14.5, WIND - .55, .06], [9.3, WIND + .4, .042]];
const SEA = [[1.7, WIND - .5, .042], [3.9, WIND + .6, .052], [8.7, WIND - .3, .08], [19.5, WIND + .35, .08], [43, WIND - .1, .055]], LAKE = [[.9, .6, .02], [2.1, 1.5, .026], [5.2, .2, .022], [12.5, .9, .012]];
export const SURF = 7.6; // seconds from one wave on the beach to the next
const G = 9.81, RUN = 2 / Math.sqrt(G) / BED.slope; // a wave over a beach needs RUN * sqrt(depth) seconds to the edge

/** A level net, fine in its middle: squares of `cell` metres, further out twice as large, and again. Where two sizes meet the finer one leaves out every second corner, so that nothing gapes. */
export function rings({cell = 1, half = 24, levels = 8} = {}) {
  const at = [], index = [], wide = 2 * half + 1;
  for (let l = 0; l < levels; l++) {
    const c = cell * 2 ** l, from = at.length / 3, inner = l ? half / 2 : 0, last = l === levels - 1, even = (v, other) => (!last && Math.abs(other) === half && v % 2 ? v - Math.sign(v) : v);
    for (let j = -half; j <= half; j++) for (let i = -half; i <= half; i++) at.push(even(i, j) * c, 0, even(j, i) * c);
    for (let j = -half; j < half; j++) for (let i = -half; i < half; i++) {
      if (l && i >= -inner && i < inner && j >= -inner && j < inner) continue;
      const a = from + (j + half) * wide + i + half, b = a + 1, d = a + wide, e = d + 1; index.push(...(i < 0 === j < 0 ? [a, d, e, a, e, b] : [a, d, b, b, d, e])); // the diagonal runs outwards, or the corners gape
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(at.map((_, i) => +(i % 3 === 1)), 3)); g.setIndex(index);
  return g;
}

/** Ground below the water at p: height, metres to what stands in it, how much of a beach it is. */
const bedAt = (maps, p) => { const m = maps.bed.sample(p.sub(maps.bedBox.xy).div(maps.bedBox.z)).level(0); return {ground: m.r.mul(65280).add(m.g.mul(255)).div(65535).mul(BED.high - BED.low).add(BED.low).toVar(), solid: m.b.mul(BED.reach).toVar(), beach: m.a.toVar()}; };

/** Long waves at p: height and slope. Their crests are bent, and come in groups: straight ones would show as a grid from a tower. */
function swell(noise, p) {
  const bend = texture(noise, p.mul(.0031)).level(3).toVar(), group = texture(noise, p.mul(.0083).add(.4)).level(3).b.mul(1.5).add(.25);
  let high = float(0), slope = vec2(0);
  for (const [long, heading, tall] of SWELL) { const k = 2 * Math.PI / long, d = [Math.cos(heading), Math.sin(heading)], a = p.x.mul(d[0] * k).add(p.y.mul(d[1] * k)).add(bend.r.mul(bend.b).mul(80 / long + 4)).sub(time.mul(speedOf(long) * k)); high = high.add(cos(a).mul(tall)); slope = slope.sub(vec2(...d).mul(sin(a).mul(tall * k))); }
  return {high: high.mul(group), slope: slope.mul(group)};
}

/** Waves that break over a beach where the water is `deep` metres when it is still (less than 0: on the sand). Every wave has its own strength, here more and there less. When it comes varies along the beach, hardly towards the sea and only softly: else crests close into loops and patches of foam lie alone on the sand. */
function surf(noise, p, deep) {
  const read = at => texture(noise, at).level(0), slow = texture(noise, p.mul(vec2(.0045, .0007))).level(3), still = time.div(SURF).add(slow.b.mul(1.7)).add(slow.r.mul(.4)).toVar();
  const power = k => smoothstep(.22, .78, texture(noise, vec2(p.x.mul(.0052).add(k.mul(.377)), k.mul(.173).add(.1))).level(2).r).mul(.7).add(.3).toVar();
  // Out in the water: the wave k comes past when `phase` is k; before it a steep front, behind it a long back.
  const phase = still.add(sqrt(max(deep, 0)).mul(RUN / SURF)), k = floor(phase), f = fract(phase).toVar(), next = power(k.add(1)), last = power(k), front = smoothstep(.92, 1, f), back = exp(f.mul(-8));
  const tall = smoothstep(3, .9, deep).mul(smoothstep(-.05, .45, deep)).mul(.42).toVar(), breaks = smoothstep(1.9, 1.1, deep).mul(smoothstep(-.02, .12, deep)).toVar();
  const steep = f.sub(.92).div(.08).clamp(0, 1), turn = steep.mul(steep.oneMinus()).mul(75).mul(next).sub(back.mul(8).mul(last)), per = float(RUN / SURF * .5 * BED.slope).div(sqrt(max(deep, .12)));
  // On the sand: up quickly, down slowly, in a thin sheet.
  const k0 = floor(still), f0 = fract(still).toVar(), RISE = .7, reach = k => power(k).mul(.25).add(.025), up = reach(k0).toVar(), before = reach(k0.sub(1)).toVar(), u = pow(f0, RISE), sheet = up.mul(4).mul(u).mul(u.oneMinus()).sub(.02);
  const shore = smoothstep(.34, .03, deep).toVar(), high = mix(max(front.mul(next), back.mul(last)).mul(tall), sheet, shore).toVar(), over = deep.negate().max(0).toVar(); // over: height of the sand here above the still water
  /** How wet the sand still shines after the water has left it; `ago`: waves since then. */
  const shine = (reach, ago) => { const t = over.add(.02).div(reach).clamp(0, 1), left = pow(sqrt(t.oneMinus()).mul(.5).add(.5), 1 / RISE), gone = f0.add(ago).sub(left); return smoothstep(reach.sub(.02), reach.sub(.07), over).mul(step(0, gone)).mul(exp(gone.max(0).mul(-SURF / 6))); };
  const film = max(shine(up, 0), shine(before, 1)).toVar();
  const wet = deep.add(high), edge = smoothstep(.075, .01, wet).mul(smoothstep(.62, .3, f0)), lace = shore.mul(exp(f0.mul(-2.4))).mul(up.mul(2.6));
  const roller = smoothstep(.945, .985, f).mul(smoothstep(.38, .62, next)), trail = exp(f.mul(-4)).mul(smoothstep(.38, .62, last)).mul(.85);
  const loose = read(p.mul(.13)).g.mul(.9).add(read(p.mul(.031)).r.mul(.5)).toVar(); // foam lies in flakes and gaps, not as one sheet
  return {high, slope: vec2(0, tall.mul(turn).mul(per).mul(shore.oneMinus())), foam: max(max(roller.mul(.95), trail.mul(loose)).mul(breaks), max(edge.mul(loose.mul(.5).add(.5)), lace.mul(loose))).toVar(), film, pull: sheet.mul(shore).div(BED.slope)};
}

/** A drop or a fish now and then: rings that run out over the lake. */
function drops(p) {
  const wide = 8, cell = floor(p.div(wide)), h = fract(sin(vec3(dot(cell, vec2(12.99, 78.23)), dot(cell, vec2(39.35, 11.14)), dot(cell, vec2(73.16, 52.24)))).mul(4375.85)).toVar(), age = fract(time.div(23).add(h.z)).mul(23), from = p.sub(cell.mul(wide)).sub(h.xy.mul(3).add(2.5)), far = max(length(from), .01);
  const front = far.sub(age.mul(.42)), ring = sin(front.mul(26)).mul(exp(front.mul(front).mul(-22))).mul(exp(age.mul(-.55))).mul(smoothstep(0, .25, age)).mul(step(.4, h.x));
  return from.div(far).mul(ring).mul(.09).mul(smoothstep(60, 20, length(p.sub(cameraPosition.xz))));
}

/**
 * shape: 'sea', which follows the camera (userData.follow), or the outline [[x, z], ...] of a lake; level: height of the still water; maps: of the town; mirror: may show houses; clear: may read what was drawn before it.
 * The mesh has userData.mirror (a uniform, 0..1: how much of the houses shows; at 0 the second view is not drawn), userData.clear (the same for the copies) and userData.target, which has to be in the scene.
 */
export function water(shape, level, {maps, light, mirror = true, fine = true, scale = .4} = {}) {
  const sea = shape === 'sea', waves = waveMaps(), geometry = sea ? rings(fine ? {} : {half: 16, levels: 9}) : new THREE.ShapeGeometry(new THREE.Shape(shape.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2);
  const m = new THREE.MeshStandardNodeMaterial({transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor}), mesh = new THREE.Mesh(geometry, m), clear = uniform(0), day = light.night.oneMinus();
  Object.assign(mesh, {name: sea ? 'sea' : 'lake', renderOrder: 1, receiveShadow: true, frustumCulled: !sea}); mesh.position.y = level; mesh.userData.clear = clear;
  if (sea) {
    m.polygonOffset = true; m.polygonOffsetUnits = -4;
    m.positionNode = Fn(() => {
      const p = positionLocal.xz.add(mesh.userData.middle), {ground, beach} = bedAt(maps, p), deep = float(level).sub(ground), far = length(p.sub(cameraPosition.xz)), long = swell(maps.noise, p), breaking = surf(maps.noise, p, deep);
      const high = long.high.mul(smoothstep(.3, 3, deep)).mul(smoothstep(190, 70, far)).add(breaking.high.mul(beach)), raised = beach.greaterThan(.5).and(deep.greaterThan(-.42));
      return vec3(p.x, raised.select(max(high, deep.negate().add(far.mul(.0008)).add(.02)), high), p.y);
    })();
    mesh.userData.middle = uniform(new THREE.Vector2());
    mesh.userData.follow = ({x, z}) => mesh.userData.middle.value.set(Math.round(x / 8) * 8, Math.round(z / 8) * 8);
  }

  let view = null, share = null, picture = null, depth = null;
  if (mirror) {
    view = reflector({resolutionScale: scale, bounces: false, generateMipmaps: true}); share = uniform(1);
    const {reflector: drawn} = view, draw = drawn.updateBefore.bind(drawn), eye = drawn.getVirtualCamera.bind(drawn);
    view.target.rotation.x = -Math.PI / 2; view.target.position.y = level;
    drawn.getVirtualCamera = camera => { const c = eye(camera); c.layers.set(MIRRORED); return c; };
    drawn.updateBefore = frame => (share.value > .01 ? draw(frame) : false);
    Object.assign(mesh.userData, {target: view.target, reflector: drawn, mirror: share});
  }
  if (fine) {
    const size = new THREE.Vector2(); [picture, depth] = maps.below ??= [new THREE.FramebufferTexture(1, 1), new THREE.DepthTexture(1, 1)]; // one pair for all waters: 12 bytes a pixel
    // The copies are taken when everything solid is there and the water comes next.
    mesh.onBeforeRender = renderer => {
      if (clear.value < .01) return;
      const target = renderer.getRenderTarget(); if (target) size.set(target.width, target.height); else renderer.getDrawingBufferSize(size);
      for (const t of [picture, depth]) { if (t.image.width !== size.x || t.image.height !== size.y) { t.image.width = size.x; t.image.height = size.y; t.needsUpdate = true; } renderer.copyFramebufferToTexture(t); }
    };
  }

  // The light of the whole sky on something level, the same everywhere: worked out at the corners.
  const over = pmremTexture(maps.sky, vec3(0, 1, 0), float(1)).rgb, all = varying(mix(vec3(dot(over, vec3(.2126, .7152, .0722))), over, .36).mul(maps.fill).mul(maps.skylight), 'vSkylight');
  const long = sea ? varying(Fn(() => { const {high, slope} = swell(maps.noise, positionWorld.xz); return vec3(high, slope); })(), 'vSwell') : null; // the long waves, too, are worked out at the corners
  const normal = property('vec3', 'waterNormal'), rougher = property('float', 'waterRough'), glow = property('vec3', 'waterGlow'), alpha = property('float', 'waterAlpha');
  m.colorNode = Fn(() => {
    const p = positionWorld.xz, way = positionWorld.sub(cameraPosition), far = length(way).toVar(), I = way.div(far).toVar(), {ground, solid, beach} = bedAt(maps, p), deep = float(level).sub(ground).toVar();
    // The waves. Wind does not blow the same everywhere: rough and smooth patches, some hundred metres wide. The harbour lies sheltered.
    const broad = texture(maps.noise, p.mul(.0023)).b, gust = fine ? broad.mul(.6).add(texture(maps.noise, p.mul(.0067).add(vec2(.002, .003).mul(time))).r.mul(.4)) : broad, open = sea ? mix(.55, 1, smoothstep(.1, 2.2, deep)).mul(mix(.6, 1, smoothstep(9, 60, abs(p.x.add(478)).sub(20)).max(smoothstep(170, 260, abs(p.y.sub(50)))))) : float(1);
    const wind = mix(sea ? .55 : .25, sea ? 1.35 : 1.7, sea ? mix(.5, smoothstep(.3, .7, gust), smoothstep(500, 90, far).mul(.65).add(.35)) : smoothstep(.3, .7, gust)).mul(open).toVar(), {slope: small, spread} = ripples(waves, p, sea ? (fine ? SEA : SEA.filter((_, i) => i % 2 === 0)) : fine ? LAKE : LAKE.slice(1)), rough = spread.mul(wind).mul(wind).toVar();
    const slope = small.mul(wind).toVar(), high = float(0).toVar(), froth = float(0).toVar(), film = float(0).toVar(), pull = float(0).toVar();
    if (sea) {
      const some = smoothstep(.3, 3, deep); slope.addAssign(long.yz.mul(some).mul(smoothstep(330, 50, far).mul(.88).add(.12))); high.addAssign(long.x.mul(some));
      If(beach.greaterThan(.01).and(deep.lessThan(3.1)), () => { const w = surf(maps.noise, p, deep); slope.addAssign(w.slope.mul(beach)); high.addAssign(w.high.mul(beach)); froth.assign(w.foam.mul(beach)); film.assign(w.film.mul(beach)); pull.assign(w.pull.mul(beach)); });
    } else slope.addAssign(drops(p));
    const thick = deep.add(high).toVar(), N = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar(), here = smoothstep(0, sea ? .018 : .05, thick).toVar(); film.mulAssign(here.oneMinus());

    // What it mirrors. Of waves too small to be seen those show that lean towards us: they mirror the sky higher up, and look less grazing.
    const down = max(I.y.negate(), .002).toVar(), lean = rough.mul(3.4).div(down.add(sqrt(rough)).add(.02)).toVar(), blur = roughFor(rough, .05).toVar(), R0 = I.sub(N.mul(dot(I, N).mul(2))), R = normalize(vec3(R0.x, R0.y.abs().add(lean), R0.z)).toVar();
    const F = pow(max(float(1).sub(max(dot(I.negate(), N), 0)).sub(lean.mul(.5)).sub(sea ? beach.mul(smoothstep(4, 1.2, deep)).mul(.07) : 0), 0), 5).mul(.98).add(.02).toVar(), ahead = normalize(I.xz).toVar(), along = dot(slope, ahead).toVar(), aside = dot(slope, vec2(ahead.y.negate(), ahead.x)).toVar(), seen = pmremTexture(maps.sky, R, sea ? blur.max(.3) : blur).rgb.toVar();
    if (mirror) {
      // A slope of one turns what is mirrored by two; sideways only as much as one looks down. Waves too small to be seen draw everything out into streaks.
      const at = view.uvNode.add(vec2(aside.mul(down).mul(1.1), along.mul(.9).add(lean.mul(.2))).clamp(-.3, .3)), tall = sqrt(rough).mul(.62).add(.002);
      const town = [-.9, -.35, .3, 1].map(k => view.sample(at.add(vec2(0, tall.mul(k)))).rgb).reduce((a, b) => a.add(b)).div(4).toVar();
      // By day no cloud is brighter in the waves than the sky around it, or its edge would lie on the sea like a rug; at night one looks at the lights in the water.
      seen.assign(mix(seen, mix(sea ? min(town, seen.mul(1.25).add(.04)) : town, town.mul(1.8), light.night), share));
    } else if (!sea) { // no second view on weak computers: the trees around the lake as one dark band
      const turn = texture(maps.noise, normalize(R.xz).mul(.31).add(p.mul(.002))).rgb; seen.assign(mix(seen, all.mul(vec3(.035, .055, .022)).mul(turn.g.add(.6)), smoothstep(.05, -.02, R.y.sub(turn.r.mul(.24)).sub(.05))));
    }

    // What is below. Light is bent on its way in, so no way through the water is longer than one and a half times its depth.
    const straight = sqrt(float(1).sub(float(1).sub(down.mul(down)).mul(.565))).toVar(), dim = sea ? mix(vec3(.95, .36, .33), vec3(.62, .17, .145), beach) : vec3(1.5, 1.05, 1.35), own = (sea ? vec3(.012, .072, .108) : vec3(.022, .042, .026)).mul(day.mul(.45).add(.55));
    const under = p.add(I.xz.div(straight).mul(.75).mul(thick.max(0))).sub(slope.mul(thick.clamp(0, 2)).mul(.5)).toVar(); // where the ground is that one sees here
    const net = float(1).toVar(), floorOf = (sea ? vec3(.3, .29, .24).mul(beach.mul(.4).add(.6)) : vec3(.1, .1, .06)).toVar(), layer = sea ? S.sand_dry : S.gravel_path, water = d => exp(dim.mul(d.max(0)).mul(float(1).div(straight).add(.8)).negate());
    const stones = sand => mix(maps.albedo.sample(under.div(SURFACES[S.rock][1] * 1.4)).depth(S.rock).rgb.mul(vec3(.5, .56, .42)), sand.mul(vec3(.92, .95, .9)), beach.mul(.8).add(texture(maps.noise, under.mul(.05)).g.sub(.45).mul(1.5)).clamp(0, 1)).mul(beach.mul(.4).add(.6));
    // Below six metres nobody sees sand from stones.
    If(thick.lessThan(6), () => {
      net.assign(mix(1, netAt(waves, under, sea ? 2.3 : 1.7), smoothstep(.02, .3, thick).mul(exp(thick.mul(-.42))).mul(smoothstep(6, 4, thick)).mul(day)));
      const sand = maps.albedo.sample(under.div(SURFACES[layer][1])).depth(layer).rgb; floorOf.assign(mix(floorOf, sea ? stones(sand) : sand.mul(vec3(.5, .52, .36)), smoothstep(6, 4, thick)));
    });
    // From afar: the ground shows through where it is a hand deep, further down the water paints it itself. lit: colour that sun and lamps still have to light; body: light that comes from below by itself.
    const through = water(thick).toVar(), painted = smoothstep(.3, .75, thick), rest = own.mul(through.oneMinus()), lit = rest.add(floorOf.mul(net).mul(through).mul(painted)).toVar(), body = all.mul(rest.add(floorOf.mul(through).mul(painted))).toVar(), hidden = through.g.mul(painted.oneMinus()).oneMinus().toVar(), touch = float(0).toVar();
    if (fine) { // From near: what was drawn before, bent by the slope.
      const bend = vec2(aside, along.mul(down.add(.15))).mul(thick.clamp(0, 1.2)).mul(.55).div(max(far, 1)).mul(vec2(screenSize.y.div(screenSize.x), 1)), eye = positionView.z.negate().toVar(), behind = uv => far.mul(perspectiveDepthToViewZ(texture(depth, uv).level(0).r, cameraNear, cameraFar).negate()).div(eye); // metres along the ray to what stands there
      const bent = screenUV.add(bend).clamp(.001, .999).toVar(), at = behind(bent).greaterThan(far).select(bent, screenUV).toVar(), reach = behind(at).toVar(), low = positionWorld.y.add(I.y.mul(reach.sub(far))).toVar(); // its height
      // The sand that is built ends some way out: before that the water's own takes over, so that its end is no line.
      const real = smoothstep(-.35, -.12, low.sub(ground)).mul(step(reach, 900)).mul(sea ? max(smoothstep(.25, .6, low.sub(ground)), smoothstep(1.15, .45, thick)) : 1).toVar(), sunk = min(positionWorld.y.sub(low).max(0), thick.max(0)).toVar(), pass = mix(through, water(sunk), real).toVar(), rest = own.mul(pass.oneMinus());
      // The net of light lies on what is really there, too; what lies in the shade is not known here, so only a part of it.
      const there = texture(picture, at).level(0).rgb.mul(mix(float(1), net, .5)).mul(mix(vec3(1), vec3(1.42, 1.6, 1.64), smoothstep(0, .3, sunk).mul(sea ? beach : 0))), bare = floorOf.mul(real.oneMinus()).mul(pass);
      body.assign(mix(body, all.mul(rest.add(bare)).add(there.mul(pass).mul(real)), clear)); lit.assign(mix(lit, rest.add(bare.mul(net)), clear)); hidden.assign(mix(hidden, 1, clear));
      touch.assign(smoothstep(.3, .02, behind(screenUV).sub(far)).mul(smoothstep(2.5, 1.2, solid)).mul(clear)); // right before a post or a hull, not along the shore: a thin white line
    }

    // Foam: of breaking waves, where the water beats against something, and in the sheet that runs up the sand.
    if (sea) {
      const beat = sin(time.mul(1.1).add(p.x.mul(.31)).add(p.y.mul(.23))).mul(.5).add(.5).toVar(), posts = smoothstep(beat.mul(.3).add(.45), .02, solid).mul(beat.mul(.25).add(.25)), rocks = smoothstep(.75, .05, thick.add(texture(maps.noise, p.mul(.09)).r.sub(.5))).mul(beach.oneMinus()).mul(beat.mul(.35).add(.4)).mul(smoothstep(.3, .62, texture(maps.noise, p.mul(.21).add(vec2(0, time.mul(.006)))).g).mul(.8).add(.2));
      froth.assign(max(froth, posts.max(touch.mul(beat.mul(.3).add(.45))).add(rocks)));
    } else froth.assign(smoothstep(.06, 0, thick).mul(.12));
    const much = froth.mul(here).clamp(0, 1).toVar(), white = float(0).toVar(), pale = vec3(0).toVar();
    If(much.greaterThan(.002), () => { // pulled out of shape, or one would see from above how its picture repeats
      const foam = foamAt(waves, p.add(slope.mul(.4)).add(texture(maps.noise, p.mul(.037)).level(3).rg.mul(4)).add(sea ? vec2(sin(time.mul(.7)).mul(.1), pull.mul(.7)) : vec2(0)), much, sea ? 1.5 : 1.1); white.assign(foam.white); pale.assign(foam.light.mul(.35).add(.58).mul(vec3(.93, .99, 1.03))); });

    const clean = F.oneMinus().mul(white.oneMinus()).mul(here).toVar();
    normal.assign(N); rougher.assign(mix(max(blur, .065), .95, max(white, here.oneMinus().mul(film.oneMinus()))));
    glow.assign(seen.mul(F).mul(white.oneMinus()).mul(here).add(body.mul(clean).mul(day.mul(.35).add(.65))).add(all.mul(pale).mul(day.mul(.35).add(.65)).mul(white)));
    if (sea) If(film.greaterThan(.004), () => { glow.addAssign(pmremTexture(maps.sky, normalize(vec3(I.x, I.y.negate(), I.z)), float(.22)).rgb.mul(pow(down.oneMinus(), 5).mul(.7).add(.03)).mul(film)); });
    alpha.assign(mix(film.mul(.42).max(white), max(hidden.mul(F.oneMinus()).add(F), white), here));
    return vec4(lit.mul(clean).mul(day.mul(.8).add(.2)).add(pale.mul(white)), 1); // a lamp above dark water lights hardly anything but its own glints
  })();
  m.normalNode = normalize(normal.transformDirection(cameraViewMatrix));
  m.roughnessNode = rougher;
  m.emissiveNode = glow;
  m.aoNode = float(0); m.setupEnvironment = () => null; // the light of the sky is in there already, where it is known what mirrors and what does not
  m.outputNode = vec4(output.rgb, alpha);
  // Far out the sea turns into the open one that the sky paints below the horizon: no edge, whatever the height of the eye.
  if (sea) {
    m.fog = false;
    m.outputNode = Fn(() => { const way = positionWorld.sub(cameraPosition), far = length(way).toVar(), c = vec4(output.rgb, alpha).toVar(); If(far.greaterThan(300), () => { c.assign(mix(c, vec4(openSea(maps.sky, way.div(far), far), 1), smoothstep(300, 1300, far))); }); return c; })();
  }
  return mesh;
}

/**
 * The street lamps once more, as streaks of light that only the water sees: the second view of the town has no lamps, and waves lean to and fro, so a lamp is mirrored
 * wherever one of them leans the right way: as a long broken line towards whoever looks.
 * lamps: [[x, y, z, 0 white .. 1 warm], ...]; light: cityLight().
 */
export function lampsInWater(lamps, light) {
  const g = new THREE.InstancedBufferGeometry(), m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false}), mesh = new THREE.Mesh(g, m);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('lamp', new THREE.InstancedBufferAttribute(new Float32Array(lamps.flat()), 4)); g.instanceCount = lamps.length;
  const corner = positionGeometry.xy, lamp = attribute('lamp', 'vec4'), to = lamp.xyz.sub(cameraPosition), far = length(to), wide = max(far.mul(.007), .3); // never smaller than a pixel of that view
  m.positionNode = lamp.xyz.add(normalize(vec3(to.z.negate(), 0, to.x)).mul(corner.x).mul(wide)).add(vec3(0, corner.y.mul(max(far.mul(.13), 1.6)), 0));
  const spot = varying(corner, 'vSpot'), glow = exp(spot.x.mul(spot.x).mul(-5).sub(spot.y.abs().mul(2.8))).mul(spot.y.abs().oneMinus());
  m.colorNode = mix(vec3(1, .93, .82), vec3(1, .74, .42), varying(lamp.w, 'vWarm')).mul(glow).mul(light.night).mul(6);
  Object.assign(mesh, {name: 'lamps in the water', frustumCulled: false, renderOrder: 3}); mesh.layers.set(MIRRORED);
  return mesh;
}

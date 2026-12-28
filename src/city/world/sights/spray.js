// Water in the air above the fountain: jets that leave as a glassy rod, grow lumpy, tear into strings and fall as drops; thin sheets over the lips
// of the bowls that tear into strands; splashes and a breath of mist where it all falls in. Nothing is stored from picture to picture: a place on
// a jet belongs to water that left the nozzle t seconds ago, and what that water looks like depends on when it left. So it flows as fast as it falls.
import * as THREE from 'three/webgpu';
import {Fn, abs, attribute, cameraPosition, cameraProjectionMatrix, cos, cross, dot, exp, float, floor, fract, length, max, mix, normalize, positionWorld, pow, reflect, screenSize, sin, smoothstep, sqrt, uv, varyingProperty, vec2, vec3, vec4} from 'three/tsl';
import {COURT} from '../water.js';
import {around, fromAbove} from './basin.js';
import {CURTAINS, FALLS, JETS, POOL} from './fountain.js';

const G = 9.81, TAU = 2 * Math.PI, SHUTTER = .011, WIDEST = 1.8; // seconds for which a picture sees a drop: it is drawn out by as much; how much thicker a jet gets as it slows
const random = a => () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

/** Unrest of the water that left at `born`, -1..1 and a little beyond; `lane`: which thread of it. Read in corners. */
const unrest = (waves, born, lane) => waves.waves.sample(vec2(born, lane)).level(0).a.sub(.5).mul(5);
/** Which way a whole jet swings, metres for each second in the air. */
const swing = (waves, born, lane) => vec3(unrest(waves, born.mul(.83), lane), unrest(waves, born.mul(.71), lane.add(.37)).mul(.6), unrest(waves, born.mul(.77), lane.add(.71))).mul(.075);

/** Metres that a pixel covers `far` metres away (a node; for corners, too). */
const pixelAt = far => far.mul(2).div(cameraProjectionMatrix.element(1).element(1).abs()).div(screenSize.y);

/** Light on small water: from everywhere, from the lamps in the pool at night, and from the sun, most of all when one looks against it. */
function lights(of, I, high) {
  const {light, sky, sunny} = of;
  const over = fromAbove(of).mul(.62).add(light.street.mul(.5)), against = max(dot(I, sky.toSun), 0);
  const lamps = vec3(1, .86, .68).mul(light.night.pow(1.3)).mul(light.lamp).mul(exp(high.max(0).mul(-.5))).mul(1.35);
  return {all: over.add(lamps), lamps, sun: sunny.mul(float(.16).add(pow(against, 3).mul(.35)).add(pow(against, 24).mul(1.6)))};
}

/** The upper parts of the jets as tubes. */
export function rods(of, {rows = 44, sides = 9} = {}) {
  const {waves, clock, at} = of, from = [], v = [], how = [], ring = [], index = [];
  JETS.forEach((j, k) => { const o = ring.length / 3; for (let y = 0; y <= rows; y++) for (let x = 0; x <= sides; x++) { from.push(...j.from); v.push(...j.v); how.push(j.thick, j.breaks, k * .137 + .05); ring.push(x / sides * TAU, (y / rows) ** 1.1 * j.end, y / rows); if (y < rows && x < sides) { const a = o + y * (sides + 1) + x; index.push(a, a + sides + 1, a + 1, a + 1, a + sides + 1, a + sides + 2); } } });
  const g = new THREE.BufferGeometry(); for (const [name, data] of [['position', from], ['v', v], ['how', how], ['ring', ring]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, 3)); g.setIndex(index);
  const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true}), N = varyingProperty('vec3', 'vRodN'), info = varyingProperty('vec4', 'vRodInfo'), thin = varyingProperty('vec3', 'vRodThin'); // thin: share of its drawn width that is water; 0 when only a pixel or two wide, 1 when one sees it round; 1 when its skin can be seen, too
  m.positionNode = Fn(() => {
    const a = attribute('position', 'vec3'), b = attribute('v', 'vec3'), {x: thick, y: breaks, z: lane} = attribute('how', 'vec3'), {x: turn, y: t} = attribute('ring', 'vec3'), born = float(clock).sub(t).toVar(), now = b.sub(vec3(0, t.mul(G), 0)).toVar(), pace = length(now).toVar();
    const along = now.add(vec3(0, .02, 0)).normalize(), X = normalize(cross(along, vec3(.31, .05, .95))), Y = cross(X, along), torn = smoothstep(breaks.mul(.25), breaks.mul(1.9), t).toVar();
    // It slows down as it climbs, so it must grow thicker (not without end: the middle jet stands still at its top); then every unevenness it left the nozzle with grows.
    const lump = unrest(waves, born.mul(1.9), lane).mul(.55).add(unrest(waves, born.mul(4.3), lane.add(.21)).mul(.45)).add(unrest(waves, born.mul(1.3), turn.div(TAU).add(lane)).mul(.35)).toVar(), wide = thick.mul(sqrt(length(b).div(pace).min(WIDEST ** 2))).mul(float(1).add(lump.mul(torn.mul(.8).add(.09))).add(torn.mul(.12))).max(.0015).toVar(), pixel = pixelAt(length(cameraPosition.sub(vec3(...at)).sub(a).sub(b.mul(t)))), drawn = max(wide, pixel.mul(1.1)).toVar();
    const out = X.mul(cos(turn)).add(Y.mul(sin(turn))).toVar();
    varyingProperty('float', 'vRodWay').assign(attribute('ring', 'vec3').z); N.assign(out); info.assign(vec4(t, torn, lump, turn)); thin.assign(vec3(wide.div(drawn), smoothstep(1.2, 4, wide.div(pixel)), smoothstep(5, 24, wide.div(pixel))));
    return a.add(b.mul(t)).sub(vec3(0, t.mul(t).mul(G / 2), 0)).add(swing(waves, born, lane).mul(t).mul(smoothstep(.05, .7, t))).add(out.mul(drawn));
  })();
  m.colorNode = Fn(() => {
    // Its skin is drawn out along the flow, in threads: rings across it would look like a string of beads.
    const t = info.x, torn = info.y.toVar(), fine = thin.z.mul(.8).add(.2), blur = mix(.5, .1, thin.z), ring = varyingProperty('float', 'vRodWay'), I = normalize(positionWorld.sub(cameraPosition)).toVar(), born = float(clock).sub(t), skin = waves.waves.sample(vec2(info.w.div(TAU).mul(2).add(born.mul(.23)), born.mul(1.9))).yxzw.toVar(), thread = waves.waves.sample(vec2(info.w.div(TAU), born.mul(.35))).x.sub(.5).mul(8).toVar(), calm = smoothstep(-.9, .8, info.z), rough = skin.xy.sub(.5).mul(8).mul(torn.mul(.42).add(calm.mul(.09))).mul(fine).add(vec2(0, thread.mul(thin.z).mul(.2)));
    const n = normalize(N.add(vec3(rough.y, rough.x.mul(1.2), rough.x.sub(rough.y).mul(.7)))).toVar(); n.assign(n.mul(dot(n, I).greaterThan(0).select(-1, 1))); n.assign(normalize(mix(I.negate().add(vec3(0, .45, 0)), n, thin.y.mul(.85).add(.15)))); const c = dot(n, I).negate().max(0).toVar(), f = float(.03).add(float(.97).mul(pow(float(1).sub(c), 4)));
    const {all, sun, lamps} = lights(of, I, positionWorld.y.sub(at[1])), shine = to => { const d = max(dot(n, normalize(to.sub(I))), 0); return pow(d, mix(12, 90, thin.z)).mul(mix(.55, 2.4, thin.z)).add(pow(d, 14).mul(.16)); }, glint = shine(of.sky.toSun).mul(thin.y.mul(.94).add(.06)); // the sun stands in a line of it, never thinner than a pixel, not in its whole width
    const below = normalize(vec3(at[0], at[1] - .6, at[2]).sub(positionWorld)), flash = lamps.mul(shine(below).add(shine(vec3(below.x.negate(), below.y, below.z.negate())).mul(.6))).mul(thin.y.mul(.8).add(.2)); // so do the lamps in the pool at night
    // A rod of water is a strong lens: through its middle one sees what lies behind upside down, at its edges what lies beside.
    const through = around(of, normalize(vec3(I.x.sub(n.x.mul(1.1)), I.y.negate().sub(n.y.mul(1.1)), I.z.sub(n.z.mul(1.1)))), blur), back = around(of, reflect(I, n), blur);
    const slight = float(1).sub(thin.y).toVar(), foamy = max(smoothstep(.0, .8, torn).mul(.66), slight.mul(.36)).toVar(), body = mix(1, smoothstep(-1.1, 1.3, thread).mul(1.1).add(.5), thin.z.mul(torn.mul(-.6).add(1))).mul(mix(mix(through.mul(1.25).add(all.sub(lamps.mul(.75)).mul(.22)).mul(vec3(.92, 1, 1)).mul(mix(1.25, .55, smoothstep(.75, .25, c))), back, f).add(lamps.mul(mix(.35, smoothstep(-.4, 1.7, thread), thin.z.mul(.6).add(.4))).mul(.7)), all.add(sun), foamy)).add(of.sunny.mul(glint)).add(flash);
    const holes = smoothstep(-.35, .3, info.z.add(skin.w.sub(.5).mul(5)).sub(torn.mul(2.35).sub(1.35)).sub(smoothstep(.35, .95, ring).mul(1.3))), solid = mix(mix(.2, .85, smoothstep(.92, .35, c)), .6, torn).add(f.mul(.3)).add(glint).add(slight.mul(info.z.mul(.3).add(.2))).clamp(0, 1);
    return vec4(body, mix(solid, holes.mul(solid), smoothstep(.25, .6, torn)).mul(mix(1, smoothstep(.02, .25, c.add(.12)), thin.y)).mul(thin.x));
  })();
  m.name = 'jets'; return mirrored(mesh(g, m, of, 'jets', 3));
}

/** The sheets over the lips of the bowls. */
export function curtains(of, {rows = 14, sides = 120} = {}) {
  const {waves, clock, at} = of, place = [], how = [], index = [], LIP = -.13;
  CURTAINS.forEach((c, k) => { const n = k ? sides * .6 | 0 : sides, o = place.length / 3; for (let y = 0; y <= rows; y++) for (let x = 0; x <= n; x++) { const t = y < 3 ? LIP * (1 - y / 3) : (y - 3) / (rows - 3) * c.end; place.push(x / n, t, 0); how.push(c.r, c.v, c.out, k); if (y < rows && x < n) { const a = o + y * (n + 1) + x; index.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(place, 3)); g.setAttribute('how', new THREE.Float32BufferAttribute(how, 4)); g.setIndex(index);
  const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true}), flow = varyingProperty('vec4', 'vFlow');
  m.positionNode = Fn(() => {
    const p = attribute('position', 'vec3'), h = attribute('how', 'vec4'), turn = p.x, t = p.y.max(0).toVar(), a = turn.mul(TAU), born = float(clock).sub(t), lap = h.w.lessThan(.5).select(8, 5), wave = unrest(waves, born.mul(.9), turn.mul(lap)), scallop = abs(sin(a.mul(8))).mul(.018);
    const r = h.x.mul(scallop.add(1)).add(.012).add(p.y.mul(h.z).max(-.05)).add(wave.mul(t).mul(.075)); flow.assign(vec4(turn, p.y, h.w, h.x));
    return vec3(sin(a).mul(r), h.y.add(mix(.032, .024, smoothstep(-.1, 0, p.y))).sub(t.mul(t).mul(G / 2)), cos(a).mul(r));
  })();
  m.colorNode = Fn(() => {
    const turn = flow.x, t = flow.y.max(0).toVar(), low = flow.z.lessThan(.5), a = turn.mul(TAU), born = float(clock).sub(flow.y).toVar(), I = normalize(positionWorld.sub(cameraPosition)).toVar(), out = vec3(sin(a), 0, cos(a)), side = vec3(cos(a), 0, sin(a).negate());
    // Across the fall the pictures repeat a whole number of times round the bowl, each time a little later: no repeat is seen.
    const wide = waves.waves.sample(vec2(turn.mul(low.select(7, 4)), born.mul(.55).add(turn.mul(3)))).toVar(), fine = waves.waves.sample(vec2(turn.mul(low.select(21, 11)).add(.3), born.mul(1.15).add(turn.mul(8)))).toVar(), drops = waves.waves.sample(vec2(turn.mul(low.select(38, 19)), born.mul(4.6).add(turn.mul(13)))).toVar();
    const threads = smoothstep(-.35, 1.5, waves.waves.sample(vec2(turn.mul(low.select(54, 27)), born.mul(.9).add(turn.mul(5)))).a.sub(.5).mul(6)).toVar(); // the strands themselves are made of threads, which shine one by one
    const strand = wide.a.sub(.5).mul(6.5).add(fine.a.sub(.5).mul(6)).toVar(), tear = mix(-2.6, .62, smoothstep(.02, .34, t)).add(drops.a.sub(.5).mul(8).mul(smoothstep(.16, .5, t))).toVar(), here = smoothstep(-.32, .42, strand.sub(tear)).toVar(), rim = here.mul(float(1).sub(here)).mul(4).mul(smoothstep(.03, .2, t));
    const nx = fine.x.sub(.5).mul(8).mul(.34).add(threads.sub(.4).mul(.5)).add(wide.x.sub(.5).mul(8).mul(.24)), ny = fine.y.sub(.5).mul(8).mul(.2), n = normalize(out.add(side.mul(nx)).add(vec3(0, ny.add(.12), 0))).toVar(); n.assign(n.mul(dot(n, I).greaterThan(0).select(-1, 1)));
    const c = dot(n, I).negate().max(0), f = float(.03).add(float(.97).mul(pow(float(1).sub(c), 3.5))).toVar(), {all, sun} = lights(of, I, positionWorld.y.sub(at[1])), H = normalize(of.sky.toSun.sub(I)), glint = pow(max(dot(n, H), 0), 70).mul(1.8);
    const back = around(of, reflect(I, n), float(.3)), froth = rim.mul(.3).add(smoothstep(.1, .45, t).mul(threads.mul(.85).add(.05))).add(smoothstep(.2, 1.7, strand).mul(threads.mul(.55).add(.05))).toVar(), body = mix(back, all.add(sun), froth.div(froth.add(f).add(.08))).add(of.sunny.mul(glint));
    return vec4(body, here.mul(float(.07).add(f.mul(.62)).add(froth.mul(.75)).add(glint.mul(.4))).mul(smoothstep(-.13, -.05, flow.y)).mul(smoothstep(0, .03, low.select(...CURTAINS.map(q => q.end)).sub(t))).clamp(0, .93)); // it ends in foam, not in a cut
  })();
  m.name = 'curtains'; return mirrored(mesh(g, m, of, 'curtains', 3));
}

/** Where drops start: [from x, y, z, when in their round], [velocity, seconds in the air], [seconds at which one sees them first, how far they stray, size, thread of the jet]. */
export function rainOf(count) {
  const rng = random(9), a = new Float32Array(count * 4), b = new Float32Array(count * 4), c = new Float32Array(count * 4), bell = () => (rng() + rng() + rng()) / 1.5 - 1;
  for (let i = 0; i < count; i++) {
    const w = i % 100, put = (from, v, end, first, stray, size, lane) => { a.set([...from, rng()], i * 4); b.set([...v, end], i * 4); c.set([first, stray, size, lane], i * 4); };
    if (w < 58) { const k = w < 51 ? i % 8 : 8, j = JETS[k], tear = 1 + bell() * .035; put(j.from, j.v.map(q => q * tear), j.end * (.98 + .04 * rng()), j.breaks * (.85 + 1.15 * rng() ** 1.4), .24, .0036 + .0095 * rng() ** 2.8, k * .137 + .05); }
    else if (w < 82) { const k = w < 74 ? 0 : 1, {r, v, out, end} = CURTAINS[k], t = rng() * TAU, go = out * (.8 + .5 * rng()), q = r * (1 + .018 * Math.abs(Math.sin(t * 8))) + .02; put([Math.sin(t) * q, v + .02, Math.cos(t) * q], [Math.sin(t) * go, 0, Math.cos(t) * go], end, .14 + .16 * rng(), .1, .0032 + .0065 * rng() ** 2, 0); }
    else { // splashes: from the rings where water falls in, up and mostly outwards
      const jet = w < 93, k = i % 8, t = jet ? (k + .5) / 8 * TAU + bell() * .06 : rng() * TAU, q = (jet ? FALLS.jets : FALLS.curtain) + bell() * .07, up = .7 + 1.7 * rng() ** 1.7, go = bell() * .45 + .22, across = bell() * .5;
      put([Math.sin(t) * q, POOL.WATER, Math.cos(t) * q], [Math.sin(t) * go + Math.cos(t) * across, up, Math.cos(t) * go - Math.sin(t) * across], 2 * up / G, 0, .12, .003 + .006 * rng() ** 2, 0);
    }
  }
  return {a, b, c};
}

/** All the drops, each a small streak along its way. */
export function drops(of, count) {
  const {waves, clock, at} = of, {a: from, b: fly, c: how} = rainOf(count), g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(2, 2); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv); g.instanceCount = count;
  for (const [name, data] of [['from', from], ['fly', fly], ['how', how]]) g.setAttribute(name, new THREE.InstancedBufferAttribute(data, 4));
  const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true}), look = varyingProperty('vec4', 'vDrop'), spot = varyingProperty('vec2', 'vSpot');
  m.positionNode = Fn(() => {
    const a = attribute('from', 'vec4'), b = attribute('fly', 'vec4'), c = attribute('how', 'vec4'), stay = b.w.sub(c.x), round = float(clock).div(stay).add(a.w).toVar(), turn = floor(round), t = fract(round).mul(stay).add(c.x).toVar(), born = float(clock).sub(t);
    const h = fract(sin(vec3(turn.mul(12.9898).add(a.w.mul(78.2)), turn.mul(39.35).add(a.w.mul(311.7)), turn.mul(73.16).add(a.w.mul(183.3)))).mul(4375.85)).toVar(), stray = h.sub(.5).mul(c.y).mul(vec3(1, 1.3, 1)).mul(t.sub(c.x.mul(.75))).toVar(); // every round it goes another way
    const p = vec3(at[0], at[1], at[2]).add(a.xyz).add(b.xyz.mul(t)).sub(vec3(0, t.mul(t).mul(G / 2), 0)).add(stray).add(c.w.greaterThan(.01).select(swing(waves, born, c.w).mul(t).mul(smoothstep(.05, .7, t)), vec3(0))).toVar();
    const v = b.xyz.sub(vec3(0, t.mul(G), 0)).add(h.sub(.5).mul(c.y)).toVar(), pace = length(v).max(.05).toVar(), along = v.div(pace).toVar(), eye = p.sub(cameraPosition).toVar(), far = length(eye).toVar(), side = normalize(cross(along, eye).add(vec3(1e-4, 0, 0))).toVar();
    const young = c.w.greaterThan(.01).select(exp(t.sub(c.x).mul(-7)), 0).toVar(), big = c.z.mul(h.y.mul(.6).add(.7)).mul(young.mul(1.1).add(1)).toVar(), pixel = pixelAt(far).toVar(), wide = max(big, pixel.mul(1.15)).toVar(), long = max(big, pixel).add(pace.mul(SHUTTER)).add(young.mul(.035)).toVar();
    const thinned = pow(big.div(big.add(pace.mul(SHUTTER))), .42), flash = h.z.mul(h.z).mul(h.z).mul(1.15).add(.34); // what is drawn out covers less; now and then one turns so that it flashes
    look.assign(vec4(big.div(wide).mul(big.add(pace.mul(SHUTTER)).add(young.mul(.035)).div(long)).mul(smoothstep(0, .03, t.sub(c.x))).mul(max(thinned.mul(1.9).mul(flash), young.mul(.8))), dot(side, of.sky.toSun), dot(along, of.sky.toSun), big.div(pixel))); spot.assign(uv().mul(2).sub(1));
    return p.add(side.mul(attribute('position', 'vec3').x.mul(wide).mul(.5))).add(along.mul(attribute('position', 'vec3').y.mul(long).mul(.5)));
  })();
  m.colorNode = Fn(() => {
    const e = spot.x.mul(spot.x).add(spot.y.mul(spot.y)), I = normalize(positionWorld.sub(cameraPosition)), {all, sun} = lights(of, I, positionWorld.y.sub(at[1]));
    // One side looks at the sun; inside it is darker, for there one sees through; the edge mirrors the sky.
    const lit = smoothstep(.75, .1, length(spot.sub(vec2(look.y, look.z).mul(.45)))), inside = smoothstep(.62, .1, e).mul(smoothstep(1.5, 4, look.w));
    return vec4(all.mul(mix(1, .55, inside)).add(sun).add(of.sunny.mul(lit).mul(.42)), smoothstep(1, .3, e).mul(look.x).mul(mix(.85, .5, inside)).add(0).clamp(0, 1));
  })();
  m.name = 'drops'; const made = new THREE.Mesh(g, m); Object.assign(made, {name: 'drops', renderOrder: 4, frustumCulled: false}); return made;
}

/** Mist over the places where water falls in: a few large soft puffs. */
export function mist(of, count) {
  const {clock, at, waves} = of, rng = random(4), place = new Float32Array(count * 4), g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(2, 2); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv); g.instanceCount = count;
  for (let i = 0; i < count; i++) place.set([rng() * TAU, FALLS.curtain + .1 + .35 * rng(), rng(), rng()], i * 4);
  g.setAttribute('puff', new THREE.InstancedBufferAttribute(place, 4));
  const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false}), look = varyingProperty('vec4', 'vPuff');
  m.positionNode = Fn(() => {
    const q = attribute('puff', 'vec4'), k = fract(float(clock).div(q.w.add(1.6)).add(q.z)).toVar(), r = q.y.add(k.mul(.35)), size = k.mul(.34).add(.2), p = vec3(at[0], at[1], at[2]).add(vec3(sin(q.x).mul(r), k.mul(.5).add(POOL.WATER + .1), cos(q.x).mul(r))).toVar(), eye = normalize(p.sub(cameraPosition)), side = normalize(cross(eye, vec3(0, 1, 0))), up = cross(side, eye), c = attribute('position', 'vec3');
    look.assign(vec4(smoothstep(0, .2, k).mul(smoothstep(1, .3, k)), q.z.mul(7), q.w.mul(5), k)); return p.add(side.mul(c.x).add(up.mul(c.y)).mul(size));
  })();
  m.colorNode = Fn(() => { const d = length(uv().mul(2).sub(1)), {all, sun} = lights(of, normalize(positionWorld.sub(cameraPosition)), positionWorld.y.sub(at[1])), cloud = waves.light.sample(uv().mul(.21).add(look.yz)).a; return vec4(all.add(sun), smoothstep(1, .1, d).mul(smoothstep(.3, .75, cloud)).mul(look.x).mul(.13)); })();
  m.name = 'mist'; const made = new THREE.Mesh(g, m); Object.assign(made, {name: 'mist', renderOrder: 5, frustumCulled: false}); return made;
}

const mirrored = o => { o.layers.enable(COURT); return o; }; // jets and sheets stand in the pool as bright streaks
function mesh(g, m, {at: [x, y, z]}, name, order) { const made = new THREE.Mesh(g, m); made.position.set(x, y, z); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, 0), 7); return Object.assign(made, {name, renderOrder: order}); }

// The one material of everything that is built: walls, windows with rooms behind them, signs, streets. And a second one for
// what is painted on or see-through: railings, lines on the road, soft darkness at the feet of walls.
//
// Traps this file steers around: textures inside If() are only read with a given level or
// gradient; small numbers per corner travel as normalised bytes; tables are textures, not uniform arrays.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraPosition, cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, exp, float, floor, fract, fwidth, int, interleavedGradientNoise, ivec2, length, log2, max, min, mix, mod, normalize, pmremTexture, positionWorld, pow, property, reflect, screenCoordinate,
  sin, smoothstep, sqrt, step, texture, textureLoad, uniform, varying, vec2, vec3, vec4
} from 'three/tsl';
import {KIND} from './shape.js';
import {ROW_TEXELS, SURFACES, windowTable} from './looks.js';

const ROOM_DEEP = 4.6 / 3.2; // depth of the rooms in the pictures, in room widths; tools/rooms.py

/** What the hour of the day changes in windows and signs; sky.js sets it. */
export function cityLight() {
  return {
    night: uniform(0), // 0 by day, 1 when lamps are lit
    evening: uniform(0), // how many windows are lit, times `lit` of the table
    room: uniform(new THREE.Color(.1, .1, .1)), // daylight inside rooms
    lamp: uniform(5), // power of lit rooms, signs and lamps
    street: uniform(new THREE.Color(.3, .28, .26)), // colour of the houses opposite, in reflections
    wet: uniform(0)
  };
}

/** Rows of windows, then one row for each surface: metres, strength of the relief. */
function tableTexture() {
  const {data, rows} = windowTable(), all = new Float32Array((rows + SURFACES.length) * ROW_TEXELS * 4);
  all.set(data);
  SURFACES.forEach(([name, metres], i) => all.set([metres, 1, name === 'metal' || name === 'zinc' ? .55 : 0, 0], (rows + i) * ROW_TEXELS * 4));
  const t = new THREE.DataTexture(all, ROW_TEXELS, rows + SURFACES.length, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return {texture: t, rows};
}

const hash = Fn(([p]) => { const q = fract(vec3(p.xyx).mul(vec3(.1031, .103, .0973))).toVar(); q.addAssign(dot(q, q.yzx.add(33.33))); return fract(q.xxy.add(q.yzz).mul(q.zyx)); }, {p: 'vec2', return: 'vec3'});
const linear = c => pow(c, vec3(2.2));
/** Half-covered edges instead of steps: how much of a pixel of size `px` lies above `edge`. */
const over = (x, edge, px) => clamp(x.sub(edge).div(px).add(.5), 0, 1);

/** maps: {albedo, relief, rooms: DataArrayTexture; signs, noise: Texture; sky: PMREM texture}; light: cityLight(). */
export function surfaceMaterial(maps, light, {fading = false} = {}) {
  const m = new THREE.MeshStandardNodeMaterial(), table = tableTexture(), row = (r, i) => textureLoad(table.texture, ivec2(int(i), r));
  const corner = attribute('look', 'vec4').mul(255).add(.5), flat = varying(corner, 'vLook').setInterpolation(THREE.InterpolationSamplingType.FLAT);
  const uv = varying(attribute('uv', 'vec2'), 'vUv'), tint = varying(attribute('tint', 'vec4'), 'vTint'), upright = varying(attribute('normal', 'vec3'), 'vNormalW');
  const relief = property('vec3', 'cityNormal'), rough = property('float', 'cityRough'), metal = property('float', 'cityMetal'), glow = property('vec3', 'cityGlow'), sky = property('float', 'citySky');

  m.colorNode = Fn(() => {
    const layer = floor(flat.x), kind = floor(flat.y), line = int(flat.z), seed = floor(flat.w);
    const isWall = abs(kind.sub(KIND.facade)).lessThan(.5), isPane = abs(kind.sub(KIND.pane)).lessThan(.5), isWindow = isWall.or(isPane);
    const a0 = row(line, 0), about = row(int(table.rows).add(int(layer)), 0);
    const place = uv.mul(isWindow.select(a0.xy, vec2(1))).toVar(); // metres, also on facades
    const N = normalize(upright).toVar(), level = abs(N.y).greaterThan(.9), T = level.select(vec3(1, 0, 0), normalize(vec3(N.z, 0, N.x.negate()).add(1e-5))).toVar(), B = level.select(vec3(0, 0, 1), cross(N, T)).toVar();
    const color = property('vec3', 'cityColor');

    // The surface itself.
    const at = place.div(about.x), skin = texture(maps.albedo, at).depth(int(layer)).rgb, bumps = texture(maps.relief, at).depth(int(layer)).rgb;
    const wide = texture(maps.noise, place.mul(vec2(.043, .031))).rgb, streak = texture(maps.noise, place.mul(vec2(.61, .043)).add(seed.mul(.137))).g;
    const weather = level.select(mix(.92, 1.06, wide.r), mix(.8, 1.14, wide.r)).mul(level.select(mix(.92, 1.05, wide.b), mix(.8, 1.08, streak)));
    color.assign(skin.mul(linear(tint.rgb)).mul(weather));
    const tilt = bumps.xy.mul(2).sub(1);
    relief.assign(normalize(N.add(T.mul(tilt.x)).add(B.mul(level.select(tilt.y.negate(), tilt.y)))));
    rough.assign(bumps.z); metal.assign(about.z); sky.assign(tint.a); glow.assign(vec3(0));
    If(level.and(light.wet.greaterThan(0)), () => { const pool = smoothstep(.45, .6, wide.g).mul(light.wet); color.mulAssign(mix(1, .55, light.wet)); rough.assign(mix(rough, .07, pool.mul(.85).add(light.wet.mul(.15)))); relief.assign(normalize(mix(relief, N, pool))); });

    If(isWindow, () => {
      const a1 = row(line, 1), a2 = row(line, 2), a3 = row(line, 3), a4 = row(line, 4), a5 = row(line, 5), bay = a0.xy;
      const cell = floor(uv).toVar(), p = uv.sub(cell).mul(bay).toVar(), px = max(fwidth(place), vec2(1e-4)).toVar();
      const I = normalize(positionWorld.sub(cameraPosition)), into = max(dot(I, N).negate(), .02), d = vec3(dot(I, T), dot(I, B), into).toVar();
      const size = a1.yw.sub(a1.xz).toVar(), open = q => { // how much of the hole of the window covers a point of the wall; its top may be an arch
        const t = q.x.sub(a1.x).div(size.x).mul(2).sub(1), top = a1.w.sub(a2.w.mul(t.mul(t)));
        return over(q.x, a1.x, px.x).mul(over(a1.y, q.x, px.x)).mul(over(q.y, a1.z, px.y)).mul(over(top, q.y, px.y));
      };
      // On plain walls the glass lies back behind the edge of the hole, as if it were built.
      const back = isWall.select(a0.z, 0), g = p.add(d.xy.div(d.z).mul(back)).toVar(), hole = isWall.select(open(p), 1).toVar(), glass = isWall.select(open(g), 1).toVar();
      const w = g.sub(vec2(a1.x, a1.z)).toVar(), t = w.x.div(size.x).mul(2).sub(1), topAt = size.y.sub(a2.w.mul(t.mul(t)));
      const near = min(min(w.x, size.x.sub(w.x)).sub(a3.w).div(px.x), min(w.y, topAt.sub(w.y)).sub(a3.w).div(px.y)).add(.5).toVar();
      const bars = abs(fract(w.div(size).mul(a2.xy).add(.5)).sub(.5)).mul(size).div(a2.xy).sub(a2.z.mul(.5)).div(px).add(.5);
      const pane = clamp(min(near, min(bars.x, bars.y)), 0, 1).toVar();
      // Far away single bars are thinner than a pixel; then their share of the area is what counts.

      // The room: a box with a picture of a furnished room on its inside.
      const wideRoom = a4.z, roomCell = vec2(floor(cell.x.div(wideRoom)), cell.y), h = hash(roomCell.add(seed.mul(7.31))).toVar(), h2 = hash(cell.add(seed.mul(3.17)).add(41)).toVar();
      const box = vec2(bay.x.mul(wideRoom), bay.y), from = vec2(cell.x.sub(roomCell.x.mul(wideRoom)).mul(bay.x).add(g.x), g.y);
      // Seen along the street one would look at nothing but bare side walls: rooms turn a little towards the viewer, shops more.
      const e = vec3(d.xy.mul(mix(.72, .42, a5.z)), d.z).toVar();
      const reach = min(min(e.x.greaterThan(0).select(box.x.sub(from.x), from.x).div(max(abs(e.x), 1e-4)), e.y.greaterThan(0).select(box.y.sub(from.y), from.y).div(max(abs(e.y), 1e-4))), a0.w.div(e.z)).toVar();
      const deep = reach.mul(e.z).div(a0.w).toVar(), spot = from.add(e.xy.mul(reach)).div(box).sub(.5).div(deep.mul(ROOM_DEEP).add(1)).add(.5).toVar();
      const flip = h.z.greaterThan(.5).and(a5.z.lessThan(.5)), layerOf = a4.x.add(floor(h.x.mul(a4.y).min(a4.y.sub(1))));
      const grain = log2(max(max(px.x.div(box.x), px.y.div(box.y)).mul(512).mul(.4), 1));
      const inside = texture(maps.rooms, vec2(flip.select(float(1).sub(spot.x), spot.x), float(1).sub(spot.y))).depth(int(layerOf)).level(grain).rgb;
      const lit = step(h.y, a4.w.mul(max(light.evening, a5.z))), warm = mix(vec3(1, .74, .46), vec3(1, .93, .82), h.z);
      const room = inside.mul(light.room.mul(exp(deep.mul(-1.6))).add(warm.mul(lit).mul(light.lamp).mul(mix(.25, .95, sqrt(max(deep, 0)))))).toVar(); // the lamps hang inside, not at the window
      // Curtains, blinds: just behind the glass.
      const half = a5.x.mul(h2.x).mul(step(.25, h2.y)), folds = sin(w.x.mul(75).add(sin(w.y.mul(2)).mul(1.3))).mul(clamp(float(.03).div(px.x), 0, 1)).mul(.16).add(.84);
      const cloth = clamp(max(half.sub(w.x.div(size.x)), w.x.div(size.x).sub(float(1).sub(half))).mul(size.x).div(px.x).add(.5), 0, 1);
      room.assign(mix(room, mix(vec3(.75, .7, .62), vec3(.62, .66, .68), h2.z).mul(folds).mul(light.room.mul(1.5).add(warm.mul(lit).mul(light.lamp).mul(.16))), cloth));

      // What the glass mirrors: the sky, or below their roofs the houses opposite.
      const bend = hash(cell.mul(3.7).add(floor(w.div(size).mul(a2.xy)))).xy.sub(.5).mul(.02).add(wide.rg.sub(.5).mul(.012)), G = normalize(N.add(T.mul(bend.x)).add(B.mul(bend.y))), R = reflect(I, G);
      const away = max(dot(R, N), .02), high = positionWorld.y.add(R.y.div(away).mul(20)), alongWall = dot(positionWorld, T).add(dot(R, T).div(away).mul(20)), unit = floor(alongWall.div(13)), roofs = hash(vec2(unit, seed)).x.mul(9).add(11);
      const free = smoothstep(-.6, .6, high.sub(roofs)), f0 = mix(.05, .5, a5.y), fresnel = f0.add(float(1).sub(f0).mul(pow(float(1).sub(d.z), 5)));
      const opposite = light.street.mul(hash(vec2(unit, 5)).x.mul(.5).add(.7)).mul(step(.4, fract(alongWall.div(3))).mul(step(.45, fract(high.div(3.3)))).mul(-.45).add(1));
      const mirrored = mix(opposite, pmremTexture(maps.sky, R, float(.04)).rgb, free).mul(mix(vec3(1), vec3(.86, .95, 1), a5.y));

      const frame = a3.rgb.mul(mix(.75, 1, clamp(w.y.div(size.y).add(.4), 0, 1)));
      const seen = hole.mul(glass).toVar(), clear = seen.mul(pane).toVar();
      // The sides of the hole on plain walls, darker towards the glass.
      color.assign(mix(color, color.mul(.5), hole.mul(float(1).sub(glass))));
      color.assign(mix(color, frame, seen.mul(float(1).sub(pane))));
      color.assign(color.mul(float(1).sub(clear)));
      rough.assign(mix(mix(rough, .45, seen), .05, clear)); metal.assign(mix(metal, 0, seen));
      relief.assign(normalize(mix(mix(relief, N, seen), G, clear)));
      sky.mulAssign(float(1).sub(clear)); // its mirror image is added here, not by the lights
      glow.assign(room.mul(float(1).sub(fresnel)).add(mirrored.mul(fresnel)).mul(clear));
    });

    const isSign = abs(kind.sub(KIND.sign)).lessThan(.5);
    If(isSign, () => { const s = texture(maps.signs, vec2(uv.x, uv.y)).level(log2(max(length(fwidth(positionWorld)).mul(1024 / 4.4).mul(.6), 1))).rgb; color.assign(s); rough.assign(.5); metal.assign(0); relief.assign(N); glow.assign(s.mul(light.night).mul(light.lamp).mul(.22)); });
    If(abs(kind.sub(KIND.glow)).lessThan(.5), () => { glow.assign(linear(tint.rgb).mul(light.night.mul(light.lamp).mul(3).add(.12))); });
    return vec4(color, 1);
  })();
  m.roughnessNode = rough;
  m.metalnessNode = metal;
  m.normalNode = normalize(relief.transformDirection(cameraViewMatrix));
  m.aoNode = sky;
  m.emissiveNode = glow;
  if (fading) { // while one mesh of a cell gives way to another: userData.fade 0..1 shows that share of the pixels, -fade the other ones
    const share = uniform(1).onObjectUpdate(({object}) => object.userData.fade ?? 1), noise = interleavedGradientNoise(screenCoordinate);
    m.maskNode = share.greaterThanEqual(0).select(noise.lessThan(share), noise.greaterThanEqual(share.negate()));
    m.maskShadowNode = share.abs().greaterThan(.5).equal(share.greaterThanEqual(0));
  }
  m.name = 'city surfaces';
  return m;
}

/** Railings, painted lines, soft dark strips: blended, drawn after everything solid. */
export function cutMaterial(maps) {
  const m = new THREE.MeshStandardNodeMaterial({transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});
  const flat = varying(attribute('look', 'vec4').mul(255).add(.5), 'vLook').setInterpolation(THREE.InterpolationSamplingType.FLAT), uv = varying(attribute('uv', 'vec2'), 'vUv'), tint = varying(attribute('tint', 'vec4'), 'vTint');
  const rough = property('float', 'cutRough'), metal = property('float', 'cutMetal');
  m.colorNode = Fn(() => {
    const layer = floor(flat.x), px = max(fwidth(uv), vec2(1e-4)).toVar(), alpha = float(1).toVar(), color = linear(tint.rgb).toVar();
    const bar = (x, step, wide, p) => clamp(wide.mul(.5).sub(abs(fract(x.div(step).add(.5)).sub(.5)).mul(step)).div(p).add(.5), 0, 1).mul(min(wide.div(p), 1).max(wide.div(step)));
    rough.assign(.5); metal.assign(0);
    const wear = texture(maps.noise, uv.mul(.37)).b, fine = texture(maps.noise, uv.mul(3.1)).r;
    If(layer.lessThan(1.5), () => { // wrought iron: rods, a ring in every second gap, two rails
      const v = fract(uv.y.sub(.0001).div(20)).mul(20), q = vec2(fract(uv.x.div(.24)).sub(.5).mul(.24), fract(uv.y.div(.33)).sub(.5).mul(.33)), ring = clamp(float(.011).sub(abs(length(q).sub(.075))).div(px.x).add(.5), 0, 1).mul(min(float(.022).div(px.x), 1));
      alpha.assign(max(max(bar(uv.x, float(.12), float(.018), px.x), ring), bar(uv.y, float(.9), float(.03), px.y)));
    }).ElseIf(layer.lessThan(2.5), () => { alpha.assign(max(bar(uv.y, float(.13), float(.022), px.y), bar(uv.x, float(1.3), float(.05), px.x))); }).ElseIf(layer.lessThan(3.5), () => {
      alpha.assign(mix(.3, .9, bar(uv.x, float(1.45), float(.03), px.x))); rough.assign(.08);
    }).ElseIf(layer.lessThan(4.5), () => { alpha.assign(smoothstep(.2, .42, wear.add(fine.mul(.25))).mul(.88)); rough.assign(.75); }).Else(() => { alpha.assign(pow(uv.y, 2).mul(.42)); rough.assign(1); });
    return vec4(color, alpha);
  })();
  m.roughnessNode = rough;
  m.metalnessNode = metal;
  m.name = 'city railings and paint';
  return m;
}

/** A mesh out of the arrays of Shape.done(). */
export function meshOf(arrays, material) {
  const g = new THREE.BufferGeometry(), put = (name, array, size, normalized) => g.setAttribute(name, new THREE.BufferAttribute(array, size, normalized));
  put('position', arrays.positions, 3); put('normal', arrays.normals, 4, true); put('uv', arrays.uvs, 2); put('tint', arrays.tints, 4, true); put('look', arrays.looks, 4, true);
  g.setIndex(new THREE.BufferAttribute(arrays.indices, 1));
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, material);
  mesh.matrixAutoUpdate = false;
  return mesh;
}

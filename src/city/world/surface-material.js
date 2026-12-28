// The one material of everything that is built: walls, windows with rooms behind them, signs, streets. And a second one for
// what is painted on or see-through: railings, lines on the road, soft darkness at the feet of walls.
//
// Traps this file steers around: textures inside If() are only read with a given level or
// gradient; small numbers per corner travel as normalised bytes; tables are textures, not uniform arrays.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraPosition, cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, exp, float, floor, fract, fwidth, int, interleavedGradientNoise, ivec2, length, log2, max, min, mix, normalWorld, normalize, pmremTexture, positionLocal, positionWorld, pow, property, reflect, screenCoordinate,
  sin, smoothstep, sqrt, step, texture, textureLoad, uniform, varying, vec2, vec3, vec4
} from 'three/tsl';
import {KIND} from './shape.js';
import {ROW_TEXELS, S, SURFACES, TURNED, windowTable} from './looks.js';
import {SHOWS} from './ground.js';
import {MAP} from './shores.js';

const ROOM_DEEP = 4.6 / 3.2; // depth of the rooms in the pictures, in room widths; tools/rooms.py

/** What the hour of the day changes in windows and signs; sky.js sets it. */
export function cityLight() {
  return {
    night: uniform(0), // 0 by day, 1 when lamps are lit
    evening: uniform(0), // how many windows are lit, times `lit` of the table
    room: uniform(new THREE.Color(.1, .1, .1)), // daylight inside rooms
    lamp: uniform(5), // power of lit rooms, signs and lamps
    street: uniform(new THREE.Color(.3, .28, .26)), // colour of the houses opposite, in reflections
    wet: uniform(0), // rain on the streets, see World.weather()
    fine: uniform(1) // 0 on the lowest level: the ground is read once instead of four times and its pictures repeat
  };
}

/** Rows of windows, then one row for each surface: metres, gain, loose, snap; see SURFACES. */
function tableTexture() {
  const {data, rows} = windowTable(), all = new Float32Array((rows + SURFACES.length) * ROW_TEXELS * 4);
  all.set(data);
  SURFACES.forEach((s, i) => all.set(s.slice(1), (rows + i) * ROW_TEXELS * 4));
  const t = new THREE.DataTexture(all, ROW_TEXELS, rows + SURFACES.length, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return {texture: t, rows};
}

const hash = Fn(([p]) => { const q = fract(vec3(p.xyx).mul(vec3(.1031, .103, .0973))).toVar(); q.addAssign(dot(q, q.yzx.add(33.33))); return fract(q.xxy.add(q.yzz).mul(q.zyx)); }, {p: 'vec2', return: 'vec3'});
const linear = c => pow(c, vec3(2.2));
/** Half-covered edges instead of steps: how much of a pixel of size `px` lies above `edge`. */
const over = (x, edge, px) => clamp(x.sub(edge).div(px).add(.5), 0, 1);

/** The map of the land (shores.js) at a place: r metres into a path, g height of the ground under water, b nearness of a kerb. */
export const landAt = (maps, at) => { const m = maps.land.sample(at.sub(maps.box.xy).div(maps.box.zw)).level(0), {edge, low, high} = MAP; return {path: m.r.mul(255).sub(128).div(edge), under: m.g.mul(high - low).add(low), kerb: m.b}; };

/**
 * How the light of the whole sky arrives among houses: less of it at the foot of a wall and in a narrow street, more of it the higher one is, and more from above than from
 * the side, where walls stand in its way. Around every lit thing in the town, so that people and cars have form in the shade, too.
 */
export const amongHouses = (around, maps) => {
  const place = positionWorld.xz.add(normalWorld.xz.mul(3)), open = maps.land.sample(place.sub(maps.box.xy).div(maps.box.zw)).level(0).a, down = mix(.6, 1, open);
  return around.mul(mix(down, 1, smoothstep(1, 17, positionWorld.y))).mul(mix(.72, 1.12, normalWorld.y.mul(.5).add(.5)));
};

/** maps: {albedo, relief: texture nodes of arrays; land: texture node; box: uniform, corner and size of the land's map; rooms: DataArrayTexture; signs, noise: Texture; sky: PMREM texture}; light: cityLight(). */
export function surfaceMaterial(maps, light, {fading = false} = {}) {
  const m = new THREE.MeshStandardNodeMaterial(), table = tableTexture(), row = (r, i) => textureLoad(table.texture, ivec2(int(i), r));
  const corner = attribute('look', 'vec4').mul(255).add(.5), flat = varying(corner, 'vLook').setInterpolation(THREE.InterpolationSamplingType.FLAT);
  const uv = varying(attribute('uv', 'vec2'), 'vUv'), tint = varying(attribute('tint', 'vec4'), 'vTint'), upright = varying(attribute('normal', 'vec3'), 'vNormalW');
  const relief = property('vec3', 'cityNormal'), rough = property('float', 'cityRough'), metal = property('float', 'cityMetal'), glow = property('vec3', 'cityGlow'), sky = property('float', 'citySky'), own = property('float', 'cityOwnShade');

  m.colorNode = Fn(() => {
    const given = floor(flat.x), turned = given.greaterThan(TURNED - .5), layer = given.sub(turned.select(TURNED, 0)).toVar(), kind = floor(flat.y), line = int(flat.z), seed = floor(flat.w);
    const isWall = abs(kind.sub(KIND.facade)).lessThan(.5), isPane = abs(kind.sub(KIND.pane)).lessThan(.5), isWindow = isWall.or(isPane);
    const a0 = row(line, 0), kindOf = k => row(int(table.rows).add(int(k)), 0), about = kindOf(layer).toVar();
    const place = uv.mul(isWindow.select(a0.xy, vec2(1))).toVar(); // metres, also on facades
    const N = normalize(upright).toVar(), level = abs(N.y).greaterThan(.9), T = level.select(vec3(1, 0, 0), normalize(vec3(N.z, 0, N.x.negate()).add(1e-5))).toVar(), B = level.select(vec3(0, 0, -1), cross(N, T)).toVar();
    const color = property('vec3', 'cityColor');

    // The surface itself.
    // The pictures have their first row at the top: v runs down a wall, and southwards on the ground.
    const down = vec2(place.x, level.select(place.y, place.y.negate())).toVar(), at = turned.select(down.yx, down).div(about.x).toVar(), skin = maps.albedo.sample(at).depth(int(layer)).toVar(), bumps = maps.relief.sample(at).depth(int(layer)).rgb.toVar();
    const wide = texture(maps.noise, place.mul(vec2(.043, .031))).rgb, streak = texture(maps.noise, place.mul(vec2(.61, .043)).add(seed.mul(.137))).g;
    const weather = level.select(mix(.92, 1.06, wide.r), mix(.8, 1.14, wide.r)).mul(level.select(mix(.92, 1.05, wide.b), mix(.8, 1.08, streak)));
    sky.assign(tint.a); own.assign(1); glow.assign(vec3(0)); metal.assign(layer.equal(S.metal_brushed).select(.8, 0));
    const pool = float(0).toVar(), holds = float(0).toVar(), dx = dFdx(at), dy = dFdy(at), kerb = float(0).toVar();
    If(abs(kind.sub(KIND.ground)).lessThan(.5), () => {
      const here = positionWorld.xz, shows = seed, second = float(line).toVar(), land = landAt(maps, here), base = about.x;
      /** Hides that a picture repeats: patches of it are shifted, by whole stones where it has stones. */
      const hidden = (k, about, c, r) => If(light.fine.greaterThan(0).and(about.z.add(about.w).greaterThan(0)), () => {
        const n = wide.r.mul(7).add(wide.b.mul(2)).toVar(), i = floor(n), s = fract(sin(vec2(3.1, 7.7).mul(i).add(vec2(.7, 2.9))).mul(43.7)).mul(about.x), step = max(about.w, .001), shift = about.w.greaterThan(0).select(floor(s.div(step)).mul(step), s).div(about.x);
        const uv = at.mul(base).div(about.x).add(shift), g = [dx.mul(base).div(about.x), dy.mul(base).div(about.x)], c2 = maps.albedo.sample(uv).grad(...g).depth(int(k)), r2 = maps.relief.sample(uv).grad(...g).depth(int(k)).rgb;
        const t = smoothstep(.62, .3, abs(fract(n).mul(2).sub(1))).toVar(); c.assign(mix(c, c2, t)); r.assign(mix(r, r2, t));
      });
      hidden(layer, about, skin, bumps);
      kerb.assign(land.kerb); holds.assign(1); own.assign(level.select(0, 1));
      // No lawn is of one green.
      If(layer.equal(S.grass_lawn).or(layer.equal(S.grass_dry)), () => { holds.assign(.15); skin.rgb.mulAssign(mix(vec3(.84, .9, .8), vec3(1.14, 1.08, .94), smoothstep(.15, .85, wide.g.mul(.5).add(wide.b.mul(.5))))); });
      If(shows.greaterThan(.5), () => {
        const about2 = kindOf(second).toVar(), k = base.div(about2.x), uv = at.mul(k), c2 = maps.albedo.sample(uv).grad(dx.mul(k), dy.mul(k)).depth(int(second)).toVar(), r2 = maps.relief.sample(uv).grad(dx.mul(k), dy.mul(k)).depth(int(second)).rgb.toVar();
        hidden(second, about2, c2, r2);
        const is = n => abs(shows.sub(n)).lessThan(.5), rag = wide.g.sub(.5), grain = texture(maps.noise, here.mul(.19)).r.sub(.5);
        const much = float(0).toVar();
        If(is(SHOWS.patches), () => { much.assign(smoothstep(.5, .72, wide.g.add(grain.mul(.25)))); })
          .ElseIf(is(SHOWS.path), () => { // and at the lake, where nothing grows any more
            const rim = float(maps.lake).add(.2).sub(positionWorld.y).add(rag.mul(.35)).add(grain.mul(.2));
            much.assign(max(smoothstep(-.22, .16, land.path.add(grain.mul(.45))), smoothstep(-.02, .1, rim))); pool.assign(smoothstep(.16, .24, rim).mul(.4));
          })
          .ElseIf(is(SHOWS.hard), () => { much.assign(clamp(land.path.div(.03).add(.5), 0, 1)); })
          .ElseIf(is(SHOWS.tide), () => { const y = positionWorld.y.sub(maps.sea).add(rag.mul(.16)); much.assign(smoothstep(.46, .14, y).mul(smoothstep(-.8, -.05, y).mul(.75).add(.25))); pool.assign(smoothstep(.17, .05, y).mul(smoothstep(-.08, .02, y)).mul(.4)); }) // under water it is pale again and shines no more: water.js does that
          .Else(() => { much.assign(smoothstep(.25, .8, wide.b.add(rag.mul(.5))).mul(.55)); });
        const mixed = clamp(much.add(c2.a.sub(skin.a).mul(much.mul(much.oneMinus()).mul(1.8))), 0, 1);
        skin.assign(mix(skin, c2, mixed)); bumps.assign(mix(bumps, r2, mixed));
      });
      // Dust and dirt gather along the kerb; tyres have polished the rest.
      If(abs(shows.sub(SHOWS.road)).lessThan(.5), () => { skin.rgb.mulAssign(mix(1, .74, smoothstep(.8, 1, kerb.add(wide.g.sub(.5).mul(.1))))); });
    });
    color.assign(skin.rgb.mul(about.y).mul(linear(tint.rgb)).mul(weather));
    const tilt = bumps.xy.mul(255 / 127.5).sub(128 / 127.5).toVar();
    tilt.assign(turned.select(vec2(tilt.y.negate(), tilt.x.negate()), tilt));
    relief.assign(normalize(N.mul(sqrt(max(float(1).sub(dot(tilt, tilt)), .06))).add(T.mul(tilt.x)).add(B.mul(tilt.y))));
    rough.assign(max(bumps.z, .06));
    // Rain: everything level is darker and smoother, and the streets stand under water where they lie low and along the kerbs.
    If(light.wet.greaterThan(.001).and(N.y.greaterThan(.5)), () => {
      const low = wide.g.mul(.75).add(wide.b.mul(.2)).add(smoothstep(.72, 1, kerb).mul(.35)).add(skin.a.mul(-.12)).add(texture(maps.noise, place.mul(.37)).b.sub(.5).mul(.16));
      pool.assign(max(pool, smoothstep(0, .13, low.sub(float(1).sub(light.wet.mul(.5)))).mul(light.wet).mul(holds)));
      // Far off a puddle mirrors what stands around the street and not the bright sky above it.
      const up = positionWorld.sub(cameraPosition).normalize().y.negate();
      sky.mulAssign(mix(1, smoothstep(.02, .5, up).mul(.72).add(.28), pool.mul(light.wet)));
      color.mulAssign(mix(1, .6, light.wet)); rough.mulAssign(mix(1, .55, light.wet));
    });
    color.mulAssign(mix(1, .8, pool)); rough.assign(mix(rough, .05, pool)); relief.assign(normalize(mix(relief, N, pool)));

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
      const e = vec3(d.xy.mul(mix(.72, .62, a5.z)), d.z).toVar();
      const reach = min(min(e.x.greaterThan(0).select(box.x.sub(from.x), from.x).div(max(abs(e.x), 1e-4)), e.y.greaterThan(0).select(box.y.sub(from.y), from.y).div(max(abs(e.y), 1e-4))), a0.w.div(e.z)).toVar();
      const deep = reach.mul(e.z).div(a0.w).toVar(), spot = from.add(e.xy.mul(reach)).div(box).sub(.5).div(deep.mul(ROOM_DEEP).add(1)).add(.5).toVar();
      const flip = h.z.greaterThan(.5).and(a5.z.lessThan(.5)), layerOf = a4.x.add(floor(h.x.mul(a4.y).min(a4.y.sub(1))));
      const grain = log2(max(max(px.x.div(box.x), px.y.div(box.y)).mul(512).mul(.4), 1));
      const inside = texture(maps.rooms, vec2(flip.select(float(1).sub(spot.x), spot.x), float(1).sub(spot.y))).depth(int(layerOf)).level(grain).rgb;
      const lit = step(h.y, a4.w.mul(max(light.evening, a5.z))), warm = mix(vec3(1, .74, .46), vec3(1, .93, .82), h.z);
      const room = inside.mul(light.room.mul(exp(deep.mul(-1.6))).add(warm.mul(lit).mul(light.lamp).mul(mix(.22, .8, sqrt(max(deep, 0)))))).toVar(); // the lamps hang inside, not at the window
      // Curtains, blinds: just behind the glass.
      const half = a5.x.mul(h2.x).mul(step(.25, h2.y)), folds = sin(w.x.mul(75).add(sin(w.y.mul(2)).mul(1.3))).mul(clamp(float(.03).div(px.x), 0, 1)).mul(.16).add(.84);
      const cloth = clamp(max(half.sub(w.x.div(size.x)), w.x.div(size.x).sub(float(1).sub(half))).mul(size.x).div(px.x).add(.5), 0, 1);
      room.assign(mix(room, mix(vec3(.75, .7, .62), vec3(.62, .66, .68), h2.z).mul(folds).mul(light.room.mul(1.5).add(warm.mul(lit).mul(light.lamp).mul(.16))), cloth));

      // What the glass mirrors: the sky, or below their roofs the houses opposite.
      const bend = hash(cell.mul(3.7).add(floor(w.div(size).mul(a2.xy)))).xy.sub(.5).mul(.02).add(wide.rg.sub(.5).mul(.012)), G = normalize(N.add(T.mul(bend.x)).add(B.mul(bend.y))), R = reflect(I, G);
      const away = max(dot(R, N), .14), high = positionWorld.y.add(R.y.div(away).mul(20)), alongWall = dot(positionWorld, T).add(dot(R, T).div(away).mul(20)), unit = floor(alongWall.div(13)), roofs = hash(vec2(unit, seed)).x.mul(9).add(11);
      const free = smoothstep(-1.2, 1.2, high.sub(roofs)), f0 = mix(.05, .5, a5.y), fresnel = f0.add(float(1).sub(f0).mul(pow(float(1).sub(d.z), 5)));
      const between = (v, wide) => { const t = abs(fract(v).sub(.5)); return smoothstep(wide.add(.05), wide.sub(.05), t); }; // rows of windows, too blurred to count
      const opposite = light.street.mul(hash(vec2(unit, 5)).x.mul(.5).add(.75)).mul(mix(.7, 1, clamp(high.div(6), 0, 1))).mul(between(alongWall.div(3), float(.2)).mul(between(high.div(3.3), float(.26))).mul(-.34).add(1));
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
  // Streets throw no shadow, so nothing on them has to be kept from shading itself and shadows begin right at the feet: for the picture of the shadows the ground lies far below.
  m.ownShade = own;
  m.castShadowPositionNode = Fn(() => { const p = positionLocal.toVar(); p.y.subAssign(attribute('normal', 'vec3').y.greaterThan(.9).and(abs(floor(corner.y).sub(KIND.ground)).lessThan(.5)).select(90, 0)); return p; })();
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
  const m = new THREE.MeshStandardNodeMaterial({transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetUnits: -12});
  const flat = varying(attribute('look', 'vec4').mul(255).add(.5), 'vLook').setInterpolation(THREE.InterpolationSamplingType.FLAT), uv = varying(attribute('uv', 'vec2'), 'vUv'), tint = varying(attribute('tint', 'vec4'), 'vTint');
  const rough = property('float', 'cutRough'), metal = property('float', 'cutMetal');
  m.colorNode = Fn(() => {
    const layer = floor(flat.x), px = max(fwidth(uv), vec2(1e-4)).toVar(), alpha = float(1).toVar(), color = linear(tint.rgb).toVar(), thing = texture(maps.things, uv);
    const bar = (x, step, wide, p) => clamp(wide.mul(.5).sub(abs(fract(x.div(step).add(.5)).sub(.5)).mul(step)).div(p).add(.5), 0, 1).mul(min(wide.div(p), 1).max(wide.div(step)));
    rough.assign(.5); metal.assign(0);
    const wear = texture(maps.noise, uv.mul(.37)).b, fine = texture(maps.noise, uv.mul(3.1)).r;
    If(layer.lessThan(1.5), () => { // wrought iron: rods, a ring in every second gap, two rails
      const v = fract(uv.y.sub(.0001).div(20)).mul(20), q = vec2(fract(uv.x.div(.24)).sub(.5).mul(.24), fract(uv.y.div(.33)).sub(.5).mul(.33)), ring = clamp(float(.011).sub(abs(length(q).sub(.075))).div(px.x).add(.5), 0, 1).mul(min(float(.022).div(px.x), 1));
      alpha.assign(max(max(bar(uv.x, float(.12), float(.018), px.x), ring), bar(uv.y, float(.9), float(.03), px.y)));
    }).ElseIf(layer.lessThan(2.5), () => { alpha.assign(max(bar(uv.y, float(.13), float(.022), px.y), bar(uv.x, float(1.3), float(.05), px.x))); }).ElseIf(layer.lessThan(3.5), () => {
      alpha.assign(mix(.3, .9, bar(uv.x, float(1.45), float(.03), px.x))); rough.assign(.08);
    }).ElseIf(layer.lessThan(4.5), () => { alpha.assign(smoothstep(.2, .42, wear.add(fine.mul(.25))).mul(.88)); rough.assign(.75); })
      .ElseIf(layer.lessThan(5.5), () => { alpha.assign(uv.y.mul(uv.y).mul(uv.y.mul(.36).add(.24))); rough.assign(1); })
      .Else(() => { color.assign(thing.rgb); alpha.assign(thing.a.mul(tint.a)); rough.assign(.7); });
    return vec4(color, alpha);
  })();
  m.roughnessNode = rough;
  m.metalnessNode = metal;
  m.ownShade = varying(attribute('normal', 'vec3')).y.lessThan(.9).select(1, 0);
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

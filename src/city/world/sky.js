// The hour of the day: sun or moon, sky with clouds and stars, light from the whole sky, haze, and how bright the picture is taken.
import * as THREE from 'three/webgpu';
import {Fn, cameraPosition, dot, exp, float, floor, fog, fract, length, max, min, mix, modelViewProjection, normalize, pmremTexture, positionWorld, pow, smoothstep, step, time, uniform, vec3, vec4} from 'three/tsl';
import {sky as skyOf} from 'three/addons/objects/SkyMesh.js';

const SEA = -1.7; // height of the plan's sea

/** The colour of the sea so far off that no wave shows any more, in this direction and at this distance; sky: the picture of the sky. Rough water shows us the sky well above the horizon, and itself. */
export function openSea(sky, direction, far) {
  const flat = normalize(vec3(direction.x, 0, direction.z)), high = pmremTexture(sky, normalize(vec3(flat.x, .62, flat.z)), float(.3)).rgb, rim = pmremTexture(sky, normalize(vec3(flat.x, .035, flat.z)), float(.12)).rgb;
  const sea = mix(high.mul(vec3(.05, .17, .26)), high, .3);
  return mix(sea, rim, float(1).sub(exp(far.mul(-.00016))).mul(.85));
}

const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** A value between the entries of a table [[elevation of the sun in degrees, value], ...]. */
const table = (rows, x) => { const i = rows.findIndex(r => r[0] >= x); if (i < 0) return rows.at(-1)[1]; if (!i) return rows[0][1]; const [a, u] = rows[i - 1], [b, v] = rows[i], t = (x - a) / (b - a); return Array.isArray(u) ? u.map((c, k) => c + (v[k] - c) * t) : u + (v - u) * t; };

const SUN = [[-6, [.9, .25, .06]], [-1, [1, .34, .1]], [3, [1, .5, .22]], [10, [1, .72, .46]], [17, [1, .81, .6]], [25, [1, .9, .74]], [60, [1, .96, .88]]];
const EXPOSURE = [[-14, 1.75], [-7, 1.75], [-2, 1.7], [2, 1.3], [6, .95], [12, .7], [25, .5], [60, .38]];
const GROUND = [[-10, .012], [-3, .02], [4, .1], [20, .24], [60, .34]]; // what comes back up from the streets
const FILL = [[-10, 5], [-4, 3.2], [1, 1.7], [8, 1.3], [25, 1.1], [60, .95]]; // how much of the light of the sky reaches the streets: at night the town lights itself
const TWILIGHT = [[-15, 0], [-10, .1], [-6, .42], [-3, .8], [0, .75], [4, .3], [9, 0]]; // the blue hour
const LOW = -.7 * Math.PI / 180; // the sky is computed for a sun no lower than this; from there on it only fades

export class Sky {
  /** light: cityLight() of surface-material.js; size: of the picture of the sky that lights everything (64 on phones, 128 else). */
  constructor(renderer, scene, light, {size = 128, clouds = .42} = {}) {
    Object.assign(this, {renderer, scene, light, size});
    this.toSun = uniform(new THREE.Vector3(0, 1, 0));
    this.dark = uniform(0);
    this.dusk = uniform(0);
    this.fade = uniform(1);
    this.fill = uniform(new THREE.Color(1.05, 1, .93));
    this.clear = uniform(1); // stars and moon are to be seen
    this.moonAt = uniform(new THREE.Vector3(-.4, .55, .4).normalize());
    this.floor = uniform(new THREE.Color());
    this.haze = uniform(.00055);
    this.disc = uniform(1);
    this.skylight = uniform(.5);
    const direction = normalize(positionWorld.sub(cameraPosition)), above = vec3(direction.x, max(direction.y, .001), direction.z);
    const day = this.day = skyOf(normalize(above));
    this.fair = clouds; day.cloudElevation.value = .5; day.showSunDisc = this.disc;
    const night = Fn(() => {
      const up = max(direction.y, 0), base = mix(vec3(.03, .029, .034), vec3(.0035, .008, .024), pow(up, .4)); // the glow of the town above the roofs
      const p = direction.mul(190), id = floor(p), h = fract(dot(fract(id.mul(vec3(.1031, .1030, .0973))), vec3(31.3, 47.7, 19.1)).mul(43.37)), star = smoothstep(.45, .05, length(fract(p).sub(.5))).mul(step(.986, h)).mul(smoothstep(.04, .3, direction.y));
      const c = dot(direction, this.moonAt), moon = smoothstep(.99985, .99992, c).mul(2.4).add(pow(max(c, 0), 900).mul(.05));
      return base.add(vec3(.8, .88, 1).mul(star.mul(h.sub(.986).mul(26))).add(vec3(1, .95, .84).mul(moon)).mul(this.clear)).mul(this.dark);
    })();
    // After sunset: warm along the horizon where the sun went down, rose opposite, deep blue above.
    const twilight = Fn(() => {
      const up = max(direction.y, 0), toward = dot(normalize(vec3(direction.x, .001, direction.z)), normalize(vec3(this.toSun.x, 0, this.toSun.z))).mul(.5).add(.5);
      const low = mix(vec3(.085, .09, .14), vec3(.95, .36, .09), pow(toward, 4)).mul(exp(up.mul(-9))), over = mix(vec3(.075, .075, .14), vec3(.32, .14, .15), toward.mul(toward)).mul(exp(up.mul(-3.2)));
      return low.add(over).add(vec3(.014, .056, .15)).mul(this.dusk);
    })();
    // The light comes from the same sky with clouds that stand still: with drifting ones the street at one and the same hour was up to three times as bright a minute later.
    const still = skyOf(normalize(above)); for (const name of ['sunPosition', 'rayleigh', 'mieCoefficient', 'cloudCoverage', 'cloudDensity', 'cloudElevation', 'showSunDisc', '_noiseTexture']) still[name] = day[name];
    still.cloudSpeed = float(.0012).div(max(time, .001)); // it is multiplied by the time
    const [all, steady] = [day, still].map(s => min(s.rgb.mul(this.fade).add(twilight).add(night), vec3(60)));

    const dome = new THREE.NodeMaterial();
    Object.assign(dome, {side: THREE.BackSide, depthWrite: false, fog: false, name: 'sky'});
    dome.vertexNode = Fn(({renderer: r}) => { const p = modelViewProjection.toVar(); p.z.assign(r.reversedDepthBuffer ? 0 : p.w); return p; })();
    dome.colorNode = vec4(all, 1); // draw() puts the open sea below it
    this.above = all; this.inner = direction;
    this.dome = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), dome);
    Object.assign(this.dome, {frustumCulled: false, renderOrder: -10, name: 'sky'});
    this.dome.onBeforeRender = (r, s, camera) => { this.dome.position.copy(camera.position); this.dome.updateMatrixWorld(); };
    scene.add(this.dome);

    // The same sky above a plain ground, as the picture that lights the town.
    this.around = new THREE.Scene();
    const inner = new THREE.NodeMaterial();
    Object.assign(inner, {side: THREE.BackSide, depthWrite: false, fog: false, name: 'sky as light'});
    inner.colorNode = vec4(mix(this.floor, min(steady, vec3(9)), smoothstep(-.03, .02, direction.y)), 1);
    this.around.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), inner));

    this.sun = new THREE.DirectionalLight('#ffffff', 4);
    this.sun.castShadow = true;
    scene.add(this.sun, this.sun.target);
    this.elevation = 45;
    this.cloud = 0; // 0: the usual fair weather, 1: covered
  }

  /** Puts the hour in place: 0..24. Draws the picture of the sky again only when the sun has moved enough to see. */
  set(hour, force = false) {
    const turn = (hour - 12.4) / 24 * 2 * Math.PI, high = Math.asin(Math.min(1, .16 + .78 * Math.cos(turn)) * .92), e = high * 180 / Math.PI, side = Math.sin(turn);
    const flat = Math.cos(high), sun = this.toSun.value.set(-side * flat, Math.sin(high), Math.sqrt(Math.max(0, 1 - side * side)) * flat * (Math.cos(turn) > -.2 ? 1 : .4)).normalize(), {light, day} = this;
    this.hour = hour; this.elevation = e;
    const held = Math.max(high, LOW), level = Math.hypot(sun.x, sun.z) || 1; day.sunPosition.value.set(sun.x / level * Math.cos(held), Math.sin(held), sun.z / level * Math.cos(held));
    this.fade.value = ease(-9, -.5, e); this.dusk.value = table(TWILIGHT, e) * (1 - .7 * this.cloud);
    day.cloudCoverage.value = this.fair + (1 - this.fair) * Math.min(1, this.cloud * 1.2); day.cloudDensity.value = .45 + .35 * this.cloud;
    this.clear.value = 1 - this.cloud;
    this.haze.value = .00055 * (1 + 1.2 * this.cloud);
    day.rayleigh.value = 1 + 1.4 * (1 - ease(0, 22, e));
    day.mieCoefficient.value = .004 + .004 * (1 - ease(0, 20, e));
    this.dark.value = 1 - ease(-10, 0, e);
    this.disc.value = 1;
    const night = 1 - ease(-3, 7, e), shine = ease(-1.5, 6, e), moon = 1 - ease(-9, -5, e);
    light.night.value = night;
    const late = hour < 12 ? hour + 24 : hour; light.evening.value = night * (1 - .6 * ease(22.3, 25.5, late) + .35 * ease(28.8, 30.2, late)) + .04 + .3 * this.cloud; // people go to bed one after the other
    const day2 = ease(-4, 30, e); light.room.value.setRGB(.3, .32, .36).multiplyScalar(.02 + .62 * day2);
    light.lamp.value = .3 + .5 * night;
    light.street.value.setRGB(.5, .45, .4).multiplyScalar(.012 + .55 * day2);
    // One light throws shadows: by day the sun, at night the moon.
    this.skylight.value = table(FILL, e) * (1 + .4 * this.cloud);
    this.fill.value.setRGB(1.08 - .23 * night, 1 - .05 * night, .9 + .24 * night); // by day houses throw warm light at each other, at night it is blue between the lamps
    const source = moon > 0 ? this.moonAt.value : sun;
    this.sun.color.setRGB(...(moon > 0 ? [.62, .74, 1] : table(SUN, e)));
    this.sun.intensity = (moon > 0 ? .55 * moon : 7.5 * shine) * (1 - .88 * this.cloud);
    this.direction = source.clone();
    this.sun.position.copy(source).multiplyScalar(400);
    this.renderer.toneMappingExposure = this.exposure = table(EXPOSURE, e);
    const g = table(GROUND, e); this.floor.value.setRGB(g, g * .92, g * .82);
    if (force || !this.drawnFor || this.drawnFor.angleTo(sun) > .012) { this.draw(); (this.drawnFor ??= new THREE.Vector3()).copy(sun); }
  }

  /** The picture of the sky for lights and mirrors. */
  draw() {
    const {renderer, size} = this, disc = this.disc.value;
    this.disc.value = 0;
    this.generator ??= new THREE.PMREMGenerator(renderer);
    this.target = this.generator.fromScene(this.around, 0, .1, 100, {size, renderTarget: this.target ?? null});
    this.disc.value = disc;
    if (this.scene.environmentNode) return;
    // Less blue than one sees above: streets are narrow.
    const around = pmremTexture(this.target.texture).rgb;
    this.scene.environmentNode = mix(vec3(dot(around, vec3(.2126, .7152, .0722))), around, .36).mul(this.fill).mul(this.skylight);
    // Below the horizon lies the open sea, as far as the eye reaches from a tower: water() ends in the same colours.
    const {inner: d} = this, down = max(d.y.negate(), 1e-4);
    this.dome.material.colorNode = vec4(mix(this.above, openSea(this.target.texture, d, max(cameraPosition.y.sub(SEA), 1).div(down)), smoothstep(0, .0012, d.y.negate())), 1); this.dome.material.needsUpdate = true;
    // Haze takes the colour of the sky behind it, at any hour, without a table of colours.
    const way = positionWorld.sub(cameraPosition), far = length(way), dir = way.div(max(far, .01)), tone = pmremTexture(this.target.texture, normalize(vec3(dir.x, .16, dir.z)), float(.45));
    const thick = far.mul(this.haze).mul(exp(max(positionWorld.y, 0).mul(-.012)));
    this.scene.fogNode = fog(tone.rgb, float(1).sub(exp(thick.mul(thick).negate().sub(thick.mul(.2)))));
  }
}

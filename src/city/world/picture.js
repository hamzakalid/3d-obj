// From the scene to the finished picture: soft contact darkness at half size, glow of lamps, tone mapping, smooth edges.
import * as THREE from 'three/webgpu';
import {Fn, convertToTexture, float, mix, pass, pow, renderOutput, uniform, vec3, vec4} from 'three/tsl';
import {ao} from 'three/addons/tsl/display/GTAONode.js';
import {bloom} from 'three/addons/tsl/display/BloomNode.js';
import {boxBlur} from 'three/addons/tsl/display/boxBlur.js';
import {fxaa} from 'three/addons/tsl/display/FXAANode.js';
import {smaa} from 'three/addons/tsl/display/SMAANode.js';

/** scale: of the picture's size; contact: soft darkness where things meet, 0 or how often it looks around for it; edges: 'msaa' (phones: cheap there), 'fxaa', 'smaa'. See LEVELS in core/level.js. */
export class Picture {
  constructor(renderer, scene, camera, {contact = 9, glow = true, edges = 'fxaa', scale = 1} = {}) {
    this.pipeline = new THREE.RenderPipeline(renderer);
    this.pipeline.outputColorTransform = false; // done below, before the edges are smoothed
    this.scene = pass(scene, camera, {samples: edges === 'msaa' ? 4 : 0});
    if (scale !== 1) this.scene.setResolutionScale(scale);
    let out = this.scene.getTextureNode();
    this.contact = uniform(1);
    if (contact) {
      const depth = this.scene.getTextureNode('depth'), dark = this.ao = ao(depth, null, camera);
      dark.resolutionScale = .5; dark.samples.value = contact; dark.radius.value = .9; dark.thickness.value = 1.2; dark.distanceExponent.value = 1.4;
      const soft = boxBlur(dark.getTextureNode(), {size: 1, separation: 1});
      out = vec4(out.rgb.mul(mix(float(1), soft.r, this.contact.mul(.85))), 1);
    }
    if (glow) { this.bloom = bloom(this.scene.getTextureNode(), .05, .5, 1.4); out = out.add(this.bloom); }
    // Half film (AgX with its contrast given back: the bright sky and white shirts keep their drawing), half the plain curve of the character app: skin and clothes keep the colour that was chosen.
    const toned = (curve, much) => renderOutput(vec4(out.rgb.mul(much), 1), curve, THREE.SRGBColorSpace).rgb, film = toned(THREE.AgXToneMapping, 1.25), plain = toned(THREE.NeutralToneMapping, .85);
    const graded = Fn(() => { const c = film.toVar(), grey = c.dot(vec3(.2126, .7152, .0722)); c.assign(pow(mix(vec3(grey), c, 1.4).clamp(0, 1), vec3(1.3))); return vec4(mix(c, plain.clamp(0, 1), .5), 1); })();
    this.flat = edges === 'msaa' ? null : convertToTexture(graded);
    this.pipeline.outputNode = edges === 'fxaa' ? fxaa(this.flat) : edges === 'smaa' ? this.smooth = smaa(this.flat) : graded;
  }
  /** night 0..1: lamps glow in the dark, the bright sky of the day does not. */
  setNight(night) { if (this.bloom) { this.bloom.strength.value = .004 + .24 * night; this.bloom.threshold.value = 9 - 8.1 * night; } }
  render() { this.pipeline.render(); }
  dispose() { for (const part of [this.pipeline, this.scene, this.bloom, this.ao, this.smooth, this.flat]) part?.dispose(); }
}

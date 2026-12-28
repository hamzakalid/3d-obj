// From the scene to the finished picture: soft contact darkness at half size, glow of lamps, tone mapping, smooth edges.
import * as THREE from 'three/webgpu';
import {Fn, convertToTexture, float, mix, pass, renderOutput, smoothstep, uniform, vec3, vec4} from 'three/tsl';
import {ao} from 'three/addons/tsl/display/GTAONode.js';
import {bloom} from 'three/addons/tsl/display/BloomNode.js';
import {boxBlur} from 'three/addons/tsl/display/boxBlur.js';
import {fxaa} from 'three/addons/tsl/display/FXAANode.js';
import {smaa} from 'three/addons/tsl/display/SMAANode.js';

/** Steps of quality. scale: of the picture's size; edges: 'msaa' (phones: cheap there), 'fxaa', 'smaa'. */
export const QUALITY = {
  low: {scale: .75, contact: false, glow: false, edges: 'msaa'},
  middle: {scale: 1, contact: false, glow: true, edges: 'fxaa'},
  high: {scale: 1, contact: true, glow: true, edges: 'smaa'}
};

export class Picture {
  constructor(renderer, scene, camera, {contact = true, glow = true, edges = 'fxaa', scale = 1} = {}) {
    this.pipeline = new THREE.RenderPipeline(renderer);
    this.pipeline.outputColorTransform = false; // done below, before the edges are smoothed
    this.scene = pass(scene, camera, {samples: edges === 'msaa' ? 4 : 0});
    if (scale !== 1) this.scene.setResolutionScale(scale);
    let out = this.scene.getTextureNode();
    this.contact = uniform(1);
    if (contact) {
      const depth = this.scene.getTextureNode('depth'), dark = this.ao = ao(depth, null, camera);
      dark.resolutionScale = .5; dark.samples.value = 9; dark.radius.value = .9; dark.thickness.value = 1.2; dark.distanceExponent.value = 1.4;
      const soft = boxBlur(dark.getTextureNode(), {size: 1, separation: 1});
      out = vec4(out.rgb.mul(mix(float(1), soft.r, this.contact.mul(.85))), 1);
    }
    if (glow) { this.bloom = bloom(this.scene.getTextureNode(), .05, .5, 1.4); out = out.add(this.bloom); }
    const toned = renderOutput(out, THREE.AgXToneMapping, THREE.SRGBColorSpace);
    // A little more contrast and colour than AgX gives by itself.
    const graded = Fn(() => { const c = toned.rgb.toVar(), grey = c.dot(vec3(.2126, .7152, .0722)); c.assign(mix(vec3(grey), c, 1.16)); c.assign(mix(c, smoothstep(0, 1, c), .32)); return vec4(c.clamp(0, 1), 1); })();
    this.pipeline.outputNode = edges === 'fxaa' ? fxaa(convertToTexture(graded)) : edges === 'smaa' ? smaa(convertToTexture(graded)) : graded;
  }
  /** night 0..1: lamps glow in the dark, the bright sky of the day does not. */
  setNight(night) { if (this.bloom) { this.bloom.strength.value = .03 + .24 * night; this.bloom.threshold.value = 2.2 - 1.3 * night; } }
  /** Compiles what the scene needs before it is seen; without this the first picture of a new material stands still for a moment. */
  async ready(renderer, scene, camera) { await renderer.compileAsync(scene, camera); }
  render() { this.pipeline.render(); }
  dispose() { this.pipeline.dispose(); }
}

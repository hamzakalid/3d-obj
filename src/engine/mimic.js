// A face that is played like a movement: what a face tracker saw of somebody (src/capture), by the 51 names that such trackers share
// (ARKit's), moves the muscles of Google's GNM that do the same. The skin is moved on the CPU, only where a face moves and only while
// one is played, so nobody pays for it who does not use it; brows, lashes and beards go along. Eyes turn on their joints.
import {Quaternion, Vector3} from 'three/webgpu';
import {CHANNELS} from '../motion/face.js';
import {add} from './face.js';

const sided = (channel, muscle) => [[`${channel}Left`, [`${muscle}_l`]], [`${channel}Right`, [`${muscle}_r`]]];
/** The muscles of GNM that each of them pulls. Lids that shut are left to the blink of body.pak, which really meet. */
const MUSCLES = Object.fromEntries([
  ...sided('browDown', 'brow_lowerer'), ['browInnerUp', ['inner_brow_raiser_l', 'inner_brow_raiser_r']], ...sided('browOuterUp', 'outer_brow_raiser'),
  ['cheekPuff', ['cheek_puff_l', 'cheek_puff_r']], ...sided('cheekSquint', 'cheek_raiser'), ...sided('eyeSquint', 'lid_tightener'), ...sided('eyeWide', 'upper_lid_raiser'),
  ...sided('eyeLookDown', 'eyes_look_down'), ...sided('eyeLookUp', 'eyes_look_up'),
  ['eyeLookInLeft', ['eyes_look_right_l']], ['eyeLookOutLeft', ['eyes_look_left_l']], ['eyeLookInRight', ['eyes_look_left_r']], ['eyeLookOutRight', ['eyes_look_right_r']],
  ['jawForward', ['jaw_thrust']], ['jawLeft', ['jaw_sideways_left']], ['jawRight', ['jaw_sideways_right']], ['jawOpen', ['jaw_drop']], ['mouthClose', ['lips_toward']],
  ...sided('mouthDimple', 'dimpler'), ...sided('mouthFrown', 'lip_corner_depressor'), ['mouthFunnel', ['lip_funneler_lb', 'lip_funneler_lt', 'lip_funneler_rb', 'lip_funneler_rt']],
  ['mouthLeft', ['mouth_left']], ['mouthRight', ['mouth_right']], ...sided('mouthLowerDown', 'lower_lip_depressor'), ...sided('mouthPress', 'lip_pressor'),
  ['mouthPucker', ['lip_pucker_l', 'lip_pucker_r']], ['mouthRollLower', ['lip_suck_lb', 'lip_suck_rb']], ['mouthRollUpper', ['lip_suck_lt', 'lip_suck_rt']],
  ['mouthShrugLower', ['chin_raiser_b']], ['mouthShrugUpper', ['chin_raiser_t']], ...sided('mouthSmile', 'lip_corner_puller'), ...sided('mouthStretch', 'lip_stretcher'),
  ...sided('mouthUpperUp', 'upper_lip_raiser'), ...sided('noseSneer', 'nose_wrinkler')]);
const WINKS = ['wink_left', 'wink_right'], TINY = 2e-5; // metres that nobody sees
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), ASIDE = 26, UP = 22, DOWN = 21; // degrees an eye turns at 1, as in face.js
const at = Object.fromEntries(CHANNELS.map((name, i) => [name, i]));

/** What every face shares: for each channel, and for a wink of either eye, the vertices of GNM that move and by how much. */
function shapesOf(model) {
  if (model.mimic) return model.mimic;
  const n = model.count * 3, slot = new Int32Array(model.count).fill(-1), dense = [], verts = [];
  for (const name of CHANNELS) dense.push(MUSCLES[name] ? add(model, 'muscles', Object.fromEntries(MUSCLES[name].map(m => [m, 1])), new Float32Array(n)) : null);
  for (const name of WINKS) dense.push(model.addExpression(new Float32Array(n), {[name]: 1}));
  for (const D of dense) if (D) for (let v = 0; v < model.count; v++) {
    if (slot[v] < 0 && Math.abs(D[v * 3]) + Math.abs(D[v * 3 + 1]) + Math.abs(D[v * 3 + 2]) > TINY) { slot[v] = verts.length; verts.push(v); }
  }
  const shapes = dense.map(D => {
    const where = [], by = [];
    if (D) for (const v of verts) if (Math.abs(D[v * 3]) + Math.abs(D[v * 3 + 1]) + Math.abs(D[v * 3 + 2]) > TINY) { where.push(slot[v]); by.push(D[v * 3], D[v * 3 + 1], D[v * 3 + 2]); }
    return {where: Uint32Array.from(where), by: Float32Array.from(by)};
  });
  return model.mimic = {slot, count: verts.length, shapes};
}

/** The face of one built person, moved by what a tracker saw. figure: a Build whose model knows GNM's muscles (library.face('sculpt')). */
export class Mimic {
  constructor(figure) {
    const {model, body} = figure, {slot, count} = shapesOf(model), {vmap} = model.a, position = body.geometry.attributes.position, own = [], from = [];
    for (let i = 0; i < vmap.length; i++) if (slot[vmap[i]] >= 0) { own.push(i); from.push(slot[vmap[i]]); }
    this.figure = figure;
    this.total = new Float32Array(count * 3);
    this.parts = [{position, own: Uint32Array.from(own), from: Uint32Array.from(from), share: null, rest: null}];
    // What sits on the face goes with the skin it is bound to.
    for (const hair of figure.hair) {
      const {pak} = hair.item, {bindIndex, bindWeight} = pak.arrays;
      if (!pak.meta.followFace || !bindIndex) continue;
      const k = bindIndex.shape[1], own = [], from = [], share = [];
      for (let i = 0; i < bindIndex.length / k; i++) {
        let any = false;
        for (let j = i * k; j < i * k + k; j++) any ||= bindWeight[j] > 0 && slot[bindIndex[j]] >= 0;
        if (!any) continue;
        own.push(i);
        for (let j = i * k; j < i * k + k; j++) { const s = slot[bindIndex[j]]; from.push(Math.max(0, s)); share.push(s < 0 ? 0 : bindWeight[j] / 65535); }
      }
      this.parts.push({position: hair.mesh.geometry.attributes.position, own: Uint32Array.from(own), from: Uint32Array.from(from), share: Float32Array.from(share), k, rest: null});
    }
    this.moved = false;
  }

  /** names: channels; values: 0 .. 1 for each; amount: how much of it shows. Returns what the eyes and the lids do besides: {blink, look}. */
  apply(names, values, amount = 1) {
    const {total} = this, {shapes} = shapesOf(this.figure.model), value = name => { const i = names.indexOf(name); return i < 0 ? 0 : values[i] * amount; };
    total.fill(0);
    const pull = ({where, by}, w) => { for (let i = 0; i < where.length; i++) { const o = where[i] * 3; total[o] += w * by[i * 3]; total[o + 1] += w * by[i * 3 + 1]; total[o + 2] += w * by[i * 3 + 2]; } };
    names.forEach((name, i) => { const w = values[i] * amount; if (w > .004 && at[name] !== undefined) pull(shapes[at[name]], w); });
    const [left, right] = [value('eyeBlinkLeft'), value('eyeBlinkRight')], blink = Math.min(left, right);
    [left - blink, right - blink].forEach((w, i) => { if (w > .004) pull(shapes[CHANNELS.length + i], w * this.figure.lids); });
    for (const part of this.parts) {
      const {position, own, from, share, k} = part, P = position.array;
      part.rest ??= own.reduce((rest, v, i) => { rest.set(P.subarray(v * 3, v * 3 + 3), i * 3); return rest; }, new Float32Array(own.length * 3));
      for (let i = 0; i < own.length; i++) {
        let x = 0, y = 0, z = 0;
        if (share) for (let j = i * k; j < i * k + k; j++) { const s = share[j], o = from[j] * 3; x += s * total[o]; y += s * total[o + 1]; z += s * total[o + 2]; }
        else { const o = from[i] * 3; x = total[o]; y = total[o + 1]; z = total[o + 2]; }
        const o = own[i] * 3;
        P[o] = part.rest[i * 3] + x; P[o + 1] = part.rest[i * 3 + 1] + y; P[o + 2] = part.rest[i * 3 + 2] + z;
      }
      position.needsUpdate = true;
    }
    this.moved = true;
    // Where each eye looks, theirs on the left first: to their left, and up.
    const gaze = [[value('eyeLookOutLeft') - value('eyeLookInLeft'), value('eyeLookUpLeft') - value('eyeLookDownLeft')], [value('eyeLookInRight') - value('eyeLookOutRight'), value('eyeLookUpRight') - value('eyeLookDownRight')]];
    const look = gaze.map(([x, y], i) => [`${['left', 'right'][i]}_eye`, new Quaternion().setFromAxisAngle(Y, x * ASIDE * Math.PI / 180).multiply(new Quaternion().setFromAxisAngle(X, -y * (y > 0 ? UP : DOWN) * Math.PI / 180))]);
    return {blink, look};
  }

  /** The face as it was built. */
  rest() {
    if (!this.moved) return;
    for (const {position, own, rest} of this.parts) {
      if (!rest) continue;
      own.forEach((v, i) => position.array.set(rest.subarray(i * 3, i * 3 + 3), v * 3));
      position.needsUpdate = true;
    }
    this.moved = false;
  }

  /** After the body under it was shaped anew: what is at rest has to be learnt again. */
  forget() {
    for (const part of this.parts) part.rest = null;
    this.moved = false;
  }
}

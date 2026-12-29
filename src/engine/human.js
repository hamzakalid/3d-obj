// Turns a character spec (docs/DATA.md) into a posed, dressed three.js group.
import * as THREE from 'three/webgpu';
import {grows} from '../lib/beard-map.js';
import {photoOf} from '../lib/photos.js';
import {Build, LIVE} from './build.js';
import {together} from './cloth.js';
import {lidsOf} from './face.js';
import {Mimic} from './mimic.js';
import {Life, roomFor} from './life.js';
import {Player} from './motion.js';
import {breather} from './pace.js';
import {Painter} from './painter.js';
import {Props} from './props.js';
import {Rig} from './rig.js';
import {stageOf} from './stage.js';

const ids = list => (list ?? []).map(i => i.id);

/** Frees the materials and textures that one part was painted with. */
function release(made) {
  for (const m of Object.values(made)) {
    if (m?.isMaterial) for (const v of Object.values(m)) if (v?.isTexture && !v.userData.shared) v.dispose();
    m?.dispose?.();
  }
}

export class Human {
  constructor(library) {
    this.library = library;
    this.group = new THREE.Group();
    this.group.name = 'character';
    this.job = 0;
    this.figure = null; // the Build on show
    this.strands = null;
    this.props = new Props(this);
    this.paints = new Map(); // what it was made from -> promise of materials, or of the textures of hair
    this.life = new Life();
    this.unhurried = false; // true: even the first build lets the page draw between its steps
    this.lively = true; // false: exactly the movement and the expression, for still pictures and files
    this.talks = null; // true or false as chosen; null: whenever the movement is one of talking
  }

  get talking() { return this.talks ?? (this.lively && roomFor(this.player?.tracks ?? []).talks); }
  set talking(on) { this.talks = on; }
  get spec() { return this.figure?.spec; }
  get rig() { return this.figure?.rig; }
  get skeleton() { return this.figure?.skeleton; }
  get body() { return this.figure?.body; }
  get hair() { return this.figure?.hair; }
  get vertices() { return this.figure?.vertices; }
  get joints() { return this.figure?.joints; }

  /** Points around the whole person doing `clip`, in metres above the floor: [x, y, z, ...]. */
  reach(clip) {
    this.props.prepare();
    const points = this.figure.outline.during(this, clip);
    for (let i = 1; i < points.length; i += 3) points[i] += this.group.position.y;
    this.again();
    return points;
  }

  /** Points around the head and what is on it, as it is held right now. */
  crown() {
    const {crown} = this.figure.outline, {matrixWorld} = this.rig.byName.get('head'), at = new THREE.Vector3(), out = [];
    for (let i = 0; i < crown.length; i += 3) out.push(...at.fromArray(crown, i).applyMatrix4(matrixWorld));
    return out;
  }

  /**
   * Starts loading and painting everything `spec` needs; nothing on show changes. `clothes` resolves first,
   * [{id, colors, pak}]; `all` once the paint is dry; `paints` is what this.paints becomes then.
   */
  load(spec, strandy) {
    const {library} = this, painter = library.painter ??= new Painter(library);
    // Pictures take longest to make, so whatever did not change keeps its own.
    const paints = new Map(), paint = (kind, item, facts = [item]) => {
      const key = JSON.stringify([kind, ...facts]);
      if (!this.paints.has(key)) {
        const made = painter.paint(kind, item);
        this.paints.set(key, made);
        made.catch(() => this.paints.delete(key));
      }
      paints.set(key, this.paints.get(key));
      return paints.get(key);
    };
    const clothes = Promise.all((spec.wear ?? []).map(async ({id, colors, design}) => ({id, colors, design, pak: await library.garment({id, design})}))).then(together);
    const all = Promise.all([
      clothes.then(list => Promise.all(list.map(async w => ({...w, materials: await paint('wear', {id: w.id, colors: w.colors, open: w.open, ...(w.design && {design: w.design})})})))),
      this.hairOf(spec).then(list => Promise.all(list.map(async ({id, color, grow, own}) => (grow ? {id, color, grow, own} : {id, color, maps: await paint('hair', {id, color}), pak: await library.pak(`hair/${id}.pak`)})))),
      clothes.then(list => paint('skin', spec, [spec.skin, spec.beard, spec.skin?.blemishes && spec.seed, spec.ancestry, spec.gender, spec.age, spec.hair, list.some(w => w.pak.meta.hair === 'hide')])),
      paint('eyes', spec, [spec.eyes, spec.skin?.color]),
      strandy ? import('./strands.js').then(async m => ({...m, scalp: await m.StrandHair.load(library)})) : null
    ]).then(([wear, hair, skin, eyes, strands]) => ({wear, hair, skin, eyes, strands}));
    all.catch(() => {}); // whoever waits for it hears of it too
    return {clothes, all, paints};
  }

  /** The hair to put on. A skin from a photo has the eyebrows on it already, and a beard of single hairs leaves no room for another one. */
  async hairOf(spec) {
    const {beard, hair = []} = spec, photo = await photoOf(spec), own = grows(beard);
    if (!own && !photo) return hair;
    const kinds = new Map((await this.library.index('hair')).map(h => [h.id, h.kind]));
    const list = hair.filter(h => !(photo && kinds.get(h.id) === 'brows') && !(own && ['beard', 'moustache'].includes(kinds.get(h.id))));
    return own ? [...list, {id: 'beard', color: beard.color, grow: beard, own: photo?.beard ?? null}] : list;
  }

  /** Gets a head start on build(spec), even before there is a body. */
  prepare(spec) {
    this.load(spec, false); // build() asks again and reports what went wrong
  }

  /**
   * Builds everything for `spec`. Resolves false if a newer build overtook this one.
   * quick: for a slider on its way; the same clothes and hair only take on the new shape, roughly.
   */
  async build(spec, {quick = false} = {}) {
    const job = ++this.job, late = () => job !== this.job, {library, figure} = this;
    const model = this.model = await library.body(spec);
    if (late()) return false;
    const stage = stageOf(this.group), strandy = Boolean(spec.strands && stage?.webgpu);
    const later = job => { if (stage && figure) stage.later(job); else job(); };
    const worn = JSON.stringify([ids(spec.wear), ids(spec.hair), spec.beard, !spec.skin?.painted && spec.skin?.photo]);
    const form = JSON.stringify({...spec, skin: null, eyes: null, animation: null, props: null, wear: null, hair: null, beard: null});
    if (quick && figure && worn === this.worn && form !== this.form) {
      figure.reshape(spec);
      this.form = form;
      this.rough = true;
      this.update(0);
      return true;
    }

    // All loading happens before anything on screen is touched, so nobody is ever seen half dressed.
    const {clothes, all, paints} = this.load(spec, strandy);
    const settle = () => {
      const stale = [...this.paints].filter(([key]) => !paints.has(key)).map(([, made]) => made);
      this.paints = paints;
      Object.assign(this, {worn, form, rough: false});
      return () => stale.forEach(made => made.then(release, () => {}));
    };

    // New colours alone leave the shape, the clothes and the swing of the hair as they are.
    if (worn === this.worn && form === this.form && !this.rough && !strandy && !this.strands) {
      const {wear, hair, skin, eyes} = await all;
      if (late()) return false;
      const old = figure.recolour(wear, hair, skin, eyes), objects = figure.spec.props !== spec.props, clear = settle();
      figure.spec = spec;
      if (objects) this.update(0);
      later(() => { old.forEach(m => m.dispose()); clear(); });
      return true;
    }

    // Strand hair is tied to the bones it grew on, so it stays with them.
    const rig = strandy && this.strands ? this.rig : new Rig(model), aside = stage && (figure || this.unhurried) && !strandy;
    this.player ??= new Player(rig);
    const next = new Build(model, spec, rig, this.player), pause = aside ? breather() : null;
    // The clothes are cut while the workers still paint.
    if (!await next.cut(await clothes, pause, late)) return false;
    const {strands, ...parts} = await all;
    await pause?.();
    if (late()) return false;
    if (!await next.dress({...parts, strandy}, pause, late)) return next.dispose(), false;
    if (aside) {
      await pause();
      await stage.prepare(next.group);
      if (late()) return next.dispose(), false;
    }

    const before = [...this.group.children];
    this.group.remove(...before);
    this.group.add(...next.group.children);
    next.group = this.group;
    this.figure = next;
    this.player.rig = rig;
    this.player.contact = next.contact;
    this.group.position.y = -next.sole; // stand on the soles, not in them
    this.update(0);
    if (strandy && next.hidden !== 'hide') {
      this.strands = strands.StrandHair.wear(this.strands, this, strands.scalp, stage);
    } else {
      this.strands?.dispose();
      this.strands = null;
    }
    const clear = settle();
    // Shaders are shared: they stay ready if the last person leaves only when the new one has been drawn.
    later(() => {
      figure?.dispose();
      for (const mesh of before) if (mesh.userData.strands) { mesh.geometry.dispose(); mesh.material.dispose(); }
      clear();
    });
    return true;
  }

  addSkinned(...args) { return this.figure.addSkinned(...args); }

  async play(id, fade) {
    const clip = await this.library.clip(id);
    this.player.play(clip, fade);
    return clip;
  }

  update(dt) {
    if (!this.figure) return;
    const {life, player, lively} = this, shut = Math.max(...Object.values(lidsOf(this.spec))) > .4, room = roomFor(player.tracks);
    life.update(dt, {...room, talking: this.talking, still: !lively || shut, asleep: room.asleep && !shut});
    player.life = lively ? life : null;
    // A face that was seen on somebody is shown as it was: now by a camera, or in the movement that plays. Lids and lips of their own rest.
    const seen = this.plain ? null : this.seen ?? player.face, mimic = seen && this.mimicOf(this.figure), shown = mimic?.apply(seen.names, seen.values, seen.amount ?? 1);
    if (!shown) this.figure.mimic?.rest();
    player.look = shown ? [...(this.figure.look ?? []).filter(([joint]) => !joint.endsWith('_eye')), ...shown.look] : this.figure.look;
    this.props.prepare();
    player.update(dt);
    this.props.update();
    const {face} = life, own = 1 - (shown ? seen.amount ?? 1 : 0);
    for (const mesh of this.figure.morphed) LIVE.forEach((name, i) => { mesh.morphTargetInfluences[i] = i ? face[name] * own : (face[name] * own + (shown?.blink ?? 0)) * this.figure.blink; });
    this.group.updateMatrixWorld(true);
    for (const s of this.figure.skirts) s.update(this.props.seat(), dt);
    if (!this.plain) for (const s of this.figure.sways) s.update(dt);
    for (const h of this.hair) h.update(dt);
    this.strands?.update(dt);
  }

  /** What moves the face of `figure` as a tracker saw one, once GNM's muscles are known; they are fetched when first asked for. */
  mimicOf(figure) {
    if (figure.mimic) return figure.mimic;
    if (!figure.model.sets?.has('muscles')) return this.library.face('sculpt').catch(() => {}), null;
    return figure.mimic = new Mimic(figure);
  }

  /** Goes back to the pose of the last update(), after others were tried on the body. */
  again() {
    this.player.again();
    this.props.update();
    this.group.updateMatrixWorld(true);
  }

  dispose() {
    this.job++;
    this.props.clear();
    this.figure?.dispose();
    for (const made of this.paints.values()) made.then(release, () => {});
    this.paints.clear();
    this.strands?.dispose();
    this.strands = null;
    this.group.removeFromParent();
  }
}

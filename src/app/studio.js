// The studio: the engine, the catalogues, and the app object everything on the page works with.
// It is loaded behind the first picture, so nothing here may be needed to show that.
import {Library} from '../engine/library.js';
import {Pick} from '../engine/pick.js';
import {Portraits} from '../engine/portraits.js';
import {LIGHTS} from '../engine/set.js';
import {graphicsSupport} from '../engine/stage.js';
import {entryOf, forgetClothes, keepClothes, ownClothes} from '../lib/clothes.js';
import {forgetMove, keepMove, ownMoves} from '../lib/moves.js';
import {load, parsePak} from '../lib/pak.js';
import {carryOver, findCode, isAmendment, taken} from './character.js';
import {still} from './dom.js';
import {frame} from './frame.js';
import {Likeness} from './likeness.js';
import {Picture} from './picture.js';
import {newSeed, PersonReader} from './reader.js';
import {codeWindow, remember} from './share.js';
import {Store} from './store.js';
import {thumbs} from './thumbs.js';
import {Viewer} from './viewer.js';
import {putOn} from './wardrobe.js';

const loadBody = (library, tell) => load(`${library.base}body.pak`, async response => {
  const total = Number(response.headers.get('content-length')) || 6.8e6, reader = response.body.getReader(), parts = [];
  let got = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    tell(Math.min(1, got / total) * .9);
  }
  return parsePak(await new Blob(parts).arrayBuffer());
});

/**
 * Loads everything and resolves with the app. tell(share): how far it is, 0 .. 1.
 * first: a promise for whom to show first, {packed} or {text}, so that their things can be loaded meanwhile.
 * lost(spared): called when the graphics card stops answering, which happens on small devices while things are still coming in, too.
 * spared: a fine picture was being drawn, and will not be after the next start.
 * page: what the page has already: {say, theme, kept, people, credits, photo, home}.
 */
export async function studio({canvas, first, lost, tell, page}) {
  const support = await graphicsSupport();
  if (!support) throw new Error('no 3D');
  const library = new Library(), viewer = new Viewer(canvas, library), store = new Store();
  const picture = new Picture(support, {held: new URLSearchParams(location.search).get('gl') === 'webgl'});
  const body = library.once('body.pak', () => loadBody(library, tell));
  const engine = viewer.init({forceWebGL: picture.plain, fine: picture.fine})
    .then(() => { picture.stage = viewer.stage; viewer.stage.renderer.onDeviceLost = () => lost(picture.spare()); });
  const lists = Promise.all([...['wear', 'hair', 'anim'].map(name => library.index(name)), ownMoves(), ownClothes()])
    .then(([wear, hair, anim, own, made]) => new PersonReader({wear, hair, anim}, LIGHTS.map(l => l.id), own, made));
  first.then(async who => {
    const reader = await lists, {spec} = who.packed ? await reader.unpack(who.packed) : reader.read(who.text, who.seed, {});
    viewer.human.prepare(spec);
    await library.movement(spec.animation);
  }).catch(() => {}); // whoever shows them hears of it
  const [reader, thumb] = await Promise.all([lists, thumbs(library), engine, body]);
  tell(.95);
  reader.expressions = (await library.body()).meta.expressions;
  for (const about of reader.moves) if (about.picture) thumb.add('anim', about.id, about.picture);
  for (const item of reader.clothes) if (item.picture) thumb.add('wear', item.id, item.picture);
  return new App({library, viewer, store, reader, thumb, picture, ...page});
}

class App {
  constructor(parts) {
    Object.assign(this, parts);
    this.catalogues = {...this.reader.catalogues, wear: this.reader.clothes, anim: this.reader.moves}; // for choosing; words are read with the reader's own
    this.stage = this.viewer.stage;
    this.pick = new Pick(this.stage, this.viewer.human, this.library);
    this.portraits = new Portraits(this.stage, this.library);
    this.likeness = new Likeness(this);
    this.code = ''; // of the person on the stage, kept ready because copying has to happen within the click
    this.named = null; // {seed, text, name}: the last person on the stage who hangs in My people
    this.packing = 0;
    this.wardrobe = new EventTarget(); // 'change': clothes that somebody made were kept or taken away
    for (const item of this.reader.clothes) if (item.own) item.kept = true; // those that were on this device when the studio opened
  }

  /**
   * Takes the movements out of a file that somebody brings (FBX or GLB), keeps them on this device and has the person on the stage do
   * the first. Resolves with their entries in the catalogue; rejects with an Error whose words are for the person.
   */
  async bringMove(file) {
    const [{bringMotion}, model] = await Promise.all([import('../motion/import.js'), this.library.body()]), all = [];
    for (const move of await bringMotion(file, model)) {
      const {about} = await keepMove(move);
      this.reader.bring(about);
      this.thumb.add('anim', about.id, about.picture);
      all.push(about);
    }
    this.store.edit(spec => { spec.animation = all[0].id; });
    return all;
  }

  /** Keeps a movement that was made of what a camera saw (src/capture), and lets the person do it. Resolves with its entry in the catalogue. */
  async keepCapture(move) {
    const {about} = await keepMove(move);
    this.reader.bring(about);
    this.thumb.add('anim', about.id, about.picture);
    this.store.edit(spec => { spec.animation = about.id; });
    return about;
  }

  /** Takes a movement that somebody brought off this device. Whoever did it stands again. */
  async dropMove(id) {
    await forgetMove(id);
    this.reader.drop(id);
    if (this.store.state.spec.animation === id) this.store.edit(spec => { spec.animation = this.reader.moves[0].id; });
    this.library.forget(id);
  }

  /**
   * Puts a garment on the person that is made from a design (src/tailor/design.js), in place of `instead` (the id of an
   * earlier try). Nothing is kept. Returns its entry in the wardrobe; `this.drawing` resolves once the person wears it.
   */
  tryOn(design, instead = null) {
    const item = this.reader.sew(entryOf(design)), {wear: all} = this.catalogues;
    this.store.edit(spec => { spec.wear = putOn(spec.wear.filter(w => w.id !== instead || w.id === item.id), item, all, spec.gender).map(w => (w.id === item.id ? {id: item.id, design: item.design} : w)); }, {live: true}); // one step to undo, once it is settled
    if (instead && instead !== item.id && !this.keeps(instead)) this.reader.unpick(instead);
    return item;
  }

  /** Whether a garment that somebody made is kept on this device. */
  keeps(id) { return Boolean(this.catalogues.wear.find(i => i.id === id)?.kept); }

  /** Keeps a design on this device, with a small picture of it, so that it hangs under Yours. Resolves with its entry. */
  async keepClothes(design, picture = null) {
    const item = this.reader.sew({...await keepClothes(design, picture), kept: true});
    Object.assign(item, {kept: true, ...(picture && {picture})});
    if (picture) this.thumb.add('wear', item.id, picture);
    this.dispatchWardrobe();
    return item;
  }

  /** Takes a design off this device. Whoever wears it keeps it on until they change. */
  async dropClothes(id) {
    await forgetClothes(id);
    const item = this.catalogues.wear.find(i => i.id === id);
    if (item) item.kept = false;
    if (!this.store.state.spec.wear.some(w => w.id === id)) this.reader.unpick(id);
    this.dispatchWardrobe();
  }

  /** Tells whoever lists the wardrobe that it has changed. */
  dispatchWardrobe() { this.wardrobe.dispatchEvent(new Event('change')); }

  /** Puts somebody on the stage: {packed}, or {text, seed}. */
  async show({packed, text, seed = newSeed()}) {
    const {store, reader} = this, state = packed ? await reader.unpack(packed) : reader.fresh(text, seed, store.state?.scene);
    if (store.state) store.set(state);
    else {
      store.state = state;
      this.opening = this.start();
    }
    await this.opening; // somebody else may be asked for while the first one is still being dressed
  }

  /** The first person comes onto the stage, and the studio opens around them. */
  async start() {
    const {store} = this, {scene, spec} = store.state;
    this.dress(scene, 0);
    this.theme.addEventListener('change', () => this.stage.setDark(this.theme.dark));
    this.frame = frame(this);
    this.frame.open('words');
    await this.viewer.apply(spec);
    store.addEventListener('change', ({detail: {live}}) => this.changed(live));
    store.tell(false);
    // So that the export opens at once later on.
    setTimeout(() => { if (navigator.onLine) Promise.all([import('./export-desk.js'), import('../export/targets.js')]).catch(() => {}); }, 6000);
  }

  /** Words from the box: the same ones make somebody else, more of them change this person. */
  create(text) {
    text = text.trim();
    const {store, reader} = this, last = store.state;
    if (text === last.text) return this.more();
    if (!isAmendment(last.text, text)) return this.show({text});
    // What was set by hand stays.
    const {seed, choices} = last, {spec, chips, notes} = reader.read(text, seed, choices);
    const next = {...last, text, chips, notes, spec: carryOver(reader.read(last.text, seed, choices).spec, spec, last.spec, this.catalogues.hair)};
    store.set({...next, six: reader.six(next)});
  }

  /** Six more people for the same words, or six more outfits for somebody from a photo. */
  more() {
    const {store, reader} = this, {text, choices, spec} = store.state, seed = newSeed(), read = reader.read(text, seed, choices);
    const next = {...store.state, seed, ...read, ...(taken(spec) && {spec: {...spec, seed, wear: read.spec.wear}})};
    store.set({...next, six: reader.six(next)});
  }

  /** One of the six comes onto the stage. What was changed on the others by hand is kept. */
  take(i) {
    const {store, reader} = this, {text, choices, seed: old, spec, six} = store.state, {seed, spec: own} = six[i];
    if (seed === old) return;
    const {notes, spec: read} = reader.read(text, seed, choices); // a note may name the nearest thing there is, and each gets another one
    store.set({...store.state, seed, notes, spec: own ?? read, six: six.map(p => p.seed === old ? {seed: old, spec} : p)});
  }

  /** Another reading of a word: its number, 'off', or null for the usual one. */
  choose(id, option) {
    const {store, reader} = this, {text, seed, choices: old, spec} = store.state, choices = {...old};
    if (option === null) delete choices[id];
    else choices[id] = option;
    const next = reader.read(text, seed, choices);
    const state = {...store.state, choices, chips: next.chips, notes: next.notes, spec: carryOver(reader.read(text, seed, old).spec, next.spec, spec, this.catalogues.hair)};
    const all = reader.six(state);
    store.set({...state, six: store.state.six.map(({seed: s}) => all.find(p => p.seed === s) ?? {seed: s})});
  }

  /** Hangs the paper and sets the light. */
  dress({paper, light}, seconds = still.matches ? 0 : .6) {
    this.theme.setPaper(paper);
    this.stage.setPaper(paper, {seconds});
    this.stage.setLight(light);
    this.stage.setDark(this.theme.dark);
  }

  changed(live) {
    const {spec, scene} = this.store.state;
    this.dress(scene, live ? 0 : undefined);
    this.frame.sync(live);
    if (!live) this.relink(); // only the link is missing then
    this.drawing = this.draw(spec, live);
  }

  draw(spec, quick) {
    const {dataset} = document.documentElement;
    dataset.state = 'working';
    return this.viewer.apply(spec, {quick}).then(() => { dataset.state = 'ready'; }).catch(error => {
      console.error(error);
      dataset.state = 'failed';
      this.say('Part of this person could not be loaded, so the last one is still shown.', {bad: true, retry: () => this.draw(this.store.state.spec)});
    });
  }

  /** Writes the link anew, for what is on the stage now: also after changes that are still under way. */
  relink() { this.linking = this.writeLink().catch(console.error); }

  async writeLink() {
    const job = ++this.packing, packed = await this.reader.pack(this.store.state);
    if (job !== this.packing) return;
    this.code = `p-${packed}`;
    remember(this.code);
    this.frame.drawKept();
  }

  /** What to call the person on the stage: as in My people, also when they were changed since, or else by their words. */
  get called() {
    const {seed, text} = this.store.state;
    return this.named?.seed === seed && this.named.text === text ? this.named.name : text.trim();
  }

  /** A picture of whoever `code` stands for, as a data URL for My people. */
  async portrait(code) {
    const size = {width: 360, height: 450, view: 'body', type: 'image/webp'};
    let picture;
    if (code !== this.code || this.viewer.work) { // not on the stage, or not yet
      const {spec, scene} = await this.reader.unpack(findCode(code));
      picture = await this.portraits.of(spec, {...size, ...scene, priority: -1}); // the contact sheet goes first
    } else for await (picture of this.portraits.frames(this.viewer.human, {...size, count: 1, ...this.store.state.scene}));
    const reader = new FileReader();
    return new Promise((done, fail) => { reader.onload = () => done(reader.result); reader.onerror = fail; reader.readAsDataURL(picture); });
  }

  open(id, detail) { this.frame.open(id, detail); }

  /** Opens 'people', 'credits', 'code' or 'desk', the export. */
  async room(name) {
    if (name === 'people') this.people.open();
    else if (name === 'credits') this.credits();
    else if (name === 'code') (this.codes ??= codeWindow({code: () => this.code, bring: packed => this.show({packed}).then(() => true, () => false)}))();
    else {
      try {
        this.desk ??= import('./export-desk.js').then(m => m.exportDesk(this), error => { this.desk = null; throw error; });
        await (await this.desk).open();
      } catch (error) {
        console.error(error);
        this.say('The export did not load. Check the connection.', {bad: true, retry: () => this.room(name)});
      }
    }
  }
}

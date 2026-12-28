// The export desk: a person says what they want to use their character for, and gets the file that works there at once.
import './css/desk.css';
import {controls, searchItems} from './controls.js';
import {room} from './dialogs.js';
import {h, icon, iconButton, narrow, still} from './dom.js';
import {movesFor} from './reader.js';
import {characterSheet, SHEET} from './sheet.js';
import {picky, saveFile} from './share.js';
import {recall, retain} from './storage.js';

const PICTURE = {
  id: 'picture', name: 'Picture', file: 'PNG file', blurb: 'To post, print or send. With the paper behind the person, or see-through.',
  steps: ['Turn and zoom the person on the stage first, if you want another view.', 'Choose a shape and a size.', 'Save. The picture is in your downloads.']
};
const SHAPES = {portrait: ['Portrait', 1200, 1600], square: ['Square', 1600, 1600], tall: ['Tall', 1080, 1920], wide: ['Wide', 1920, 1080], sheet: ['Character sheet', SHEET.width, SHEET.height]};
const VERSIONS = {vrm: 'VRM 1.0', vrm0: 'VRM 0, for VSeeFace'}; // two targets, one card
const DETAILS = {full: ['Everything', 'All the detail there is. The biggest file.'], game: ['For games', 'A lighter file for games and apps.'], light: ['For crowds', 'The lightest file, for many people at once.']};
const POSES = [['rest', 'Relaxed'], ['t', 'Straight out']];
const MANY = 12, KEY = 'export'; // movements from which on a file gets big; where the last target is remembered

const SMALL = new Set(['a', 'an', 'the', 'and', 'with', 'in', 'on', 'of', 'who', 'is', 'has', 'wearing']); // words that say nothing in the name of a file

const wordsOf = text => (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter(w => !SMALL.has(w)).slice(0, 5).map(w => [...w].slice(0, 20).join('')); // names of files may only be so long
const fileName = text => wordsOf(text).join('-') || 'person';
/** For files whose names have to be in Latin letters: of words in Arabic, what they were read as. */
const inLatin = (text, chips) => (/[a-z]/i.test(text) ? text : chips.filter(c => c.chosen !== 'off').map(c => c.label.split(': ').at(-1)).join(' '));
const megabytes = size => (size < 95e4 ? `${Math.max(1, Math.round(size / 1000))} kB` : `${(size / 1e6).toFixed(1)} MB`);
const count = (n, one, more) => `${n} ${n === 1 ? one : more}`;

/** Which kind of trouble it was, and what helps. */
function trouble(error) {
  if (error instanceof RangeError || /memory|allocat/i.test(error.message)) return 'This device ran out of memory. Close other tabs, or choose less detail or fewer movements.';
  if (navigator.onLine === false || /fetch|load|network/i.test(error.message)) return 'A part of the person could not be loaded. Check the connection.';
  return 'The file could not be made. A second try often works; if not, choose another kind of file.';
}

export function exportDesk(app) {
  const {store, catalogues, library, viewer, thumb, say} = app, ui = controls(store), {anim} = catalogues;
  const own = {target: recall(KEY) ?? null, version: 'vrm', shape: 'portrait', print: false, clear: false, pose: 'rest', detail: new Map(), clips: []};
  let picked = Boolean(own.target); // whether somebody chose a card: before that a phone shows them all, one under the other
  let targets = [], followed = null, job = null, made = null; // followed: the movement that was chosen because it was on the stage

  const shot = h('div.shot'), caption = h('figcaption.big', {dir: 'auto'}), parts = h('ul'), cards = h('div.cards', {role: 'radiogroup'});
  const docket = h('section.docket', {'aria-live': 'off'});
  const desk = h('div.desk', h('aside.parcel', h('figure.proof', h('div.sheet', shot, caption)), h('div.pack', h('h2', 'What goes in'), parts)), cards, docket);
  const {node, body, heading, open: show, close} = room('Where do you want to use this person?', 'export');
  cards.setAttribute('aria-labelledby', heading.id);
  node.addEventListener('close', closed);
  body.append(desk);

  const isPicture = () => own.target === 'picture';
  /** What the export knows the chosen card by. */
  const target = () => (own.target === 'vrm' ? targets.find(t => t.id === own.version) : targets.find(t => t.id === own.target)) ?? PICTURE;
  const can = option => target().options?.includes(option);

  // The picture

  const isSheet = () => isPicture() && own.shape === 'sheet';
  /** What the stage shows, as a canvas; or the person from all sides, as they stand there. */
  const shoot = (width, height, clear = false) => (isSheet()
    ? characterSheet(viewer.stage, {name: app.called, words: store.state.text.trim(), heightCm: store.state.spec.heightCm, paper: store.state.scene.paper, scale: width / SHEET.width})
    : viewer.stage.snapshot({width, height, paper: clear ? null : store.state.scene.paper}));
  function showPrint() {
    const [, w, high] = isPicture() ? SHAPES[own.shape] : [0, 1200, 1500], scale = 560 / Math.max(w, high);
    const see = isPicture() && own.clear && !isSheet();
    shot.style.aspectRatio = `${w} / ${high}`;
    shot.classList.toggle('clear', see);
    shot.replaceChildren(shoot(Math.round(w * scale), Math.round(high * scale), see));
  }

  // The docket: options, the button and how to open the file

  const field = (...children) => h('div.option', children);
  const detail = () => own.detail.get(own.target) ?? target().detail, meaning = h('p.soft.small'), explain = () => { meaning.textContent = DETAILS[detail()][1]; };
  const views = {
    shape: ui.choice({label: 'Shape', options: Object.entries(SHAPES).map(([id, [name]]) => [id, name]), get: () => own.shape, choose: v => {
      const turned = (v === 'sheet') !== (own.shape === 'sheet');
      own.shape = v;
      if (turned) fill(); // a sheet has its own views and always its paper
      showPrint();
      tell();
    }}),
    view: ui.choice({label: 'View', options: [['body', 'Whole person'], ['face', 'Face']], get: () => viewer.stage.frameName, choose: v => { viewer.stage.frame(v, {seconds: 0}); showPrint(); }}),
    print: ui.choice({label: 'Size', options: [['screen', 'For screens'], ['print', 'For print']], get: () => (own.print ? 'print' : 'screen'), choose: v => { own.print = v === 'print'; tell(); }}),
    clear: ui.toggle({label: 'See-through background', get: () => own.clear, set: on => { own.clear = on; showPrint(); tell(); }}),
    version: ui.choice({label: 'Version', options: Object.entries(VERSIONS), get: () => own.version, choose: v => { own.version = v; forget(); fill(); }}),
    detail: ui.choice({label: 'Detail', options: Object.entries(DETAILS).map(([id, [name]]) => [id, name]), get: detail, choose: v => { own.detail.set(own.target, v); explain(); }}),
    pose: ui.choice({label: 'Arms at rest', options: POSES, get: () => own.pose, choose: v => { own.pose = v; }})
  };
  const movements = clipPicker({anim, all: () => movesFor(anim, store.state.spec), thumb, ui, get: () => own.clips, set: clips => { own.clips = clips; tell(); }});
  const title = h('h2'), blurb = h('p.soft'), options = h('fieldset.choices', {'aria-label': 'Options'}), go = h('button.button.solid.go', {type: 'button', onclick: () => run()});
  const packed = h('p.soft.small'), outcome = h('div.outcome', {role: 'status'}), steps = h('ol.steps');
  const bar = h('i'), doing = h('p', {role: 'status'}), cancel = h('button.button', {type: 'button', onclick: () => job?.stop.abort()}, 'Cancel'), progress = h('div.progress', {hidden: true},
    h('div.track', {role: 'progressbar', 'aria-label': 'Making the file', 'aria-valuemin': 0, 'aria-valuemax': 100}, bar),
    h('div.row.between', doing, cancel));
  docket.append(title, blurb, options, go, progress, packed, outcome, h('h3', 'How to use it'), steps);

  /** What is inside, and the size of a picture. */
  function tell() {
    const {spec} = store.state, name = id => anim.find(a => a.id === id)?.name ?? id;
    const [, w, high] = SHAPES[own.shape], k = own.print ? 2 : 1;
    parts.replaceChildren(...(isSheet() ? [`${w * k} × ${high * k} pixels`, 'Front, three-quarter, side and back', 'The face, twice', 'Name and height']
      : isPicture() ? [`${w * k} × ${high * k} pixels`, own.clear ? 'No background' : 'The paper and the light']
      : ['Body, face and hair', count(spec.wear.length, 'piece of clothing', 'pieces of clothing'),
        ...(can('clips') ? own.clips.length > 4 ? [`${own.clips.length} movements`] : own.clips.length ? own.clips.map(name) : ['No movement'] : own.target === 'ar' ? ['The pose on the stage, with its objects'] : ['Moving lips and swinging hair'])
      ]).map(text => h('li', text)));
  }

  /** Fills the docket for the chosen card. */
  function fill() {
    const now = target(), held = document.activeElement;
    title.textContent = now.name;
    blurb.textContent = now.blurb;
    options.replaceChildren(...(isSheet() ? ['shape', 'print'] : isPicture() ? ['view', 'shape', 'print', 'clear'] : [own.target === 'vrm' && 'version', can('detail') && 'detail', can('pose') && 'pose'].filter(Boolean)).map(name => field(views[name].node, name === 'detail' && meaning)));
    if (can('clips')) options.prepend(field(movements.node));
    options.hidden = !options.childElementCount;
    if (options.contains(held)) held.focus({preventScroll: true}); // it was out of the page for a moment
    for (const v of Object.values(views)) v.sync(store.state.spec);
    if (can('detail')) explain();
    movements.sync();
    const zipped = !isPicture() && picky() && !/ZIP/.test(now.file);
    packed.hidden = !zipped;
    packed.textContent = zipped ? `This page can only hand out ZIP files, so the ${now.file} comes inside one.` : '';
    steps.replaceChildren(...[zipped && 'Unpack the ZIP file.', ...now.steps].filter(Boolean).map(s => h('li', h('span', s))));
    label();
    tell();
  }
  function label() {
    const here = [go, cancel].includes(document.activeElement); // one takes the other's place, and the keyboard goes along
    go.hidden = Boolean(job);
    go.replaceChildren(icon('save'), isPicture() ? 'Save picture' : `Save for ${{ar: 'iPhone and iPad', web: 'the web', vrm: 'avatar apps', other: 'other programs'}[own.target] ?? target().name}`);
    progress.hidden = !job;
    options.disabled = Boolean(job);
    for (const c of cards.querySelectorAll('.card')) c.inert = Boolean(job); // not all of cards: on a phone the docket with Cancel lies in between
    if (here) (job ? cancel : go).focus({preventScroll: true});
  }

  /** On a phone the docket lies right under its card, once there is one, elsewhere beside them. */
  function place() {
    const chosen = cards.querySelector(`.card > input[value="${own.target}"]`), alone = narrow.matches && !picked;
    if (!chosen) return;
    chosen.checked = !alone;
    desk.classList.toggle('open', !alone);
    if (alone) docket.remove();
    else if (narrow.matches) chosen.parentNode.after(docket);
    else desk.append(docket);
  }
  narrow.addEventListener('change', place);

  function choose(id) {
    own.target = id;
    picked = true;
    retain(KEY, id);
    forget();
    fill();
    place();
    showPrint();
    if (narrow.matches) cards.querySelector('.card input:checked').parentNode.scrollIntoView({block: 'start', behavior: still.matches ? 'auto' : 'smooth'});
  }
  function deal() {
    cards.replaceChildren(...targets.filter(t => t.id !== 'vrm0').map(t => h('label.card', h('input', {type: 'radio', name: 'export-target', value: t.id, onchange: () => choose(t.id)}),
      h('span.mark', h('span.to', h('b', t.name), h('span', t.blurb)), h('span.stub', t.file)))));
  }

  // Making and saving the file

  /** The last file, and what was said about it. */
  function forget() {
    if (made?.url) URL.revokeObjectURL(made.url);
    made = null;
    outcome.replaceChildren();
  }
  const report = (text, ...more) => outcome.replaceChildren(h('p', text), ...more.filter(Boolean));
  const savedAs = (filename, size) => ['Saved as ', h('bdi', filename), `, ${size}.`]; // names in Arabic run the other way
  const again = (name, act) => h('button.button', {type: 'button', onclick: act}, name);

  async function run() {
    if (job) return;
    const {spec} = store.state, {called} = app, now = target(), wanted = {clips: [...own.clips], detail: own.detail.get(own.target), pose: own.pose};
    forget();
    if (isPicture()) return savePicture(`${fileName(called)}.png`);
    const mine = job = {stop: new AbortController()}, {signal} = mine.stop, expected = 5 + (can('clips') ? wanted.clips.length * (now.id === 'unreal' ? 2 : 1) : 0);
    let done = 0;
    const onStep = words => {
      const share = Math.round(Math.min(.97, done++ / expected) * 100);
      bar.style.width = `${share}%`;
      bar.parentNode.setAttribute('aria-valuenow', share);
      doing.textContent = words;
    };
    label();
    onStep('Getting ready…');
    try {
      const {exportFor} = await import('../export/targets.js');
      const {blob, filename, notes} = await exportFor(now.id, library, spec, {...wanted, name: wordsOf(inLatin(called, store.state.chips)).join(' ') || 'Person', signal, onStep,
        now: {clip: spec.animation, time: viewer.moment?.time ?? 1}});
      const [, base, type] = /^(.*)\.(\w+)$/.exec(filename), file = {target: now.name, data: blob, filename, notes};
      // Pages that save files in this one's stead let few kinds through; a ZIP file is one of them.
      if (picky() && type !== 'zip') {
        const {zip} = await import('../export/zip.js');
        Object.assign(file, {data: await zip([{path: filename, bytes: new Uint8Array(await blob.arrayBuffer())}]), filename: `${base}-${type}.zip`, inside: type.toUpperCase()});
      }
      signal.throwIfAborted();
      made = file;
      await save();
    } catch (error) {
      if (signal.aborted) report('Stopped. Nothing was saved.');
      else {
        console.error(error);
        report(trouble(error), again('Try again', run));
        if (!node.open) say('The file could not be made.', {bad: true, retry: () => { open(); run(); }});
      }
    } finally {
      if (job === mine) job = null;
      label();
    }
  }

  /** Hands over what was made. Also when somebody asks for it once more, which needs no second export. */
  async function save() {
    const file = made, {data, filename, notes, inside, target: name} = file, size = megabytes(data.size), {saved, why} = await saveFile(data, filename);
    if (!node.open) say(saved ? `Saved for ${name}, ${size}.` : why ?? 'The file is ready.');
    if (made !== file) return; // another card was chosen meanwhile
    const more = [inside && `Unpack it to get the ${inside} file.`, ...notes].filter(Boolean).map(n => h('p.soft', n));
    if (saved) report(savedAs(filename, size), ...more, quickLook(file));
    else report(why ?? `The file is ready (${size}). If it did not arrive, the page around this one does not allow saving: open Anybody in its own tab.`, ...more);
    outcome.append(again('Save it once more', save));
  }

  /** iPhones and iPads can put the person into the room straight from here. */
  function quickLook(file) {
    if (!file.filename.endsWith('.usdz') || !h('a').relList.supports('ar')) return null;
    const small = shot.firstChild.toDataURL('image/jpeg', .8); // the system asks for a picture inside the link
    file.url ??= URL.createObjectURL(file.data);
    return h('a.button', {rel: 'ar', href: file.url, download: file.filename}, h('img', {src: small, alt: 'See them in your room'}));
  }

  async function savePicture(filename) {
    go.disabled = true;
    try {
      const [, w, high] = SHAPES[own.shape], k = own.print ? 2 : 1;
      const blob = await new Promise((done, fail) => shoot(w * k, high * k, own.clear && !isSheet()).toBlob(b => (b ? done(b) : fail(new Error('Out of memory'))), 'image/png'));
      const {saved, why} = await saveFile(blob, filename);
      if (saved) report(savedAs(filename, megabytes(blob.size)));
      else report(why ?? 'If no file arrived, the page around this one does not allow saving. Press and hold the picture, or right-click it, to save it yourself.',
        h('img', {src: URL.createObjectURL(blob), alt: 'The finished picture', onload: e => URL.revokeObjectURL(e.target.src)}));
    } catch (error) {
      console.error(error);
      report('The picture could not be made. Close other tabs that use a lot of memory.', again('Try again', () => savePicture(filename)));
    }
    go.disabled = false;
  }

  // Opening and closing

  async function open() {
    if (!targets.length) targets = [PICTURE, ...(await import('../export/targets.js')).TARGETS];
    if (node.open) return;
    const {spec} = store.state;
    show();
    caption.textContent = app.called;
    // The movement on the stage is chosen, unless somebody has made a choice of their own.
    if (!own.clips.length || (own.clips.length === 1 && own.clips[0] === followed)) own.clips = [followed = spec.animation].filter(Boolean);
    if (!targets.some(t => t.id === own.target)) { own.target = 'picture'; picked = false; }
    deal();
    fill();
    place();
    go.disabled = true;
    await viewer.work?.catch(() => {}); // whoever is still being dressed; the studio tells when that fails
    go.disabled = false;
    if (!node.open) return;
    viewer.rest(true); // the stage is out of sight
    showPrint();
  }
  function closed() {
    viewer.rest(false);
    movements.close();
    if (!job) forget();
  }
  return {node, open, close};
}

/** The movements for the file: the chosen ones, and all others behind a button, with a search. */
function clipPicker({anim, all, thumb, ui, get, set}) {
  const byId = {has: id => anim.some(a => a.id === id), get: id => anim.find(a => a.id === id)}, chosen = h('ul.chosen'), list = h('ul.clips'), hint = h('p.soft.small', {hidden: true});
  const row = a => [h('span.thing', {style: thumb('anim', a.id) ?? ''}), h('span', a.name)];
  const fill = text => {
    const found = searchItems(all(), text), on = new Set(get());
    list.replaceChildren(...found.map(a => h('li', h('label.pickable', h('input', {type: 'checkbox', value: a.id, checked: on.has(a.id), onchange: e => turn(a.id, e.target.checked)}), row(a)))));
    if (!found.length) list.append(h('li.soft', 'No movement matches. Try “wave” or “run”.'));
  };
  const find = ui.search({label: 'Find a movement', hint: 'wave, run, sit', onsearch: fill});
  const more = h('div.more', {hidden: true}, find.node, list), add = h('button.link', {type: 'button', 'aria-expanded': 'false', onclick: () => show(more.hidden)});
  function show(on) {
    more.hidden = !on;
    add.setAttribute('aria-expanded', String(on));
    add.textContent = on ? 'Close the list' : 'Add movements';
    if (!on) return;
    find.input.value = '';
    fill('');
    find.input.focus();
  }
  function turn(id, on) {
    set(on ? [...get(), id] : get().filter(c => c !== id));
    sync();
  }
  function sync() {
    chosen.replaceChildren(...get().filter(id => byId.has(id)).map(id => h('li', row(byId.get(id)), iconButton(`Leave out ${byId.get(id).name}`, 'close', () => {
      turn(id, false);
      for (const box of list.querySelectorAll('input:checked')) if (!get().includes(box.value)) box.checked = false;
      add.focus();
    }))));
    hint.hidden = get().length > 0 && get().length < MANY;
    hint.textContent = get().length ? `${get().length} movements make a big file and take a few minutes.` : 'No movement: the person stands still.';
  }
  show(false);
  return {node: h('section.movements', h('div.row.between', h('h3', 'Movements'), add), chosen, hint, more), sync, close: () => show(false)};
}

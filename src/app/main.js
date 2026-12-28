import '@fontsource-variable/anybody/wdth.css';
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import './style.css';
import {graphicsSupport} from '../engine/stage.js';
import {Library} from '../engine/library.js';
import {STRAND_STYLES} from '../engine/strand-styles.js';
import {parsePak} from '../lib/pak.js';
import {understand} from '../parse/index.js';
import {carryOver, checkSpec, findCode, isAmendment, packLink, unpackLink} from './character.js';
import {creditsWindow} from './credits.js';
import {messages} from './dialogs.js';
import {h, icon, still} from './dom.js';
import {editor} from './editor.js';
import {FIRST} from './first.js';
import {Paper, PAPERS} from './paper.js';
import {saveWindow} from './save.js';
import {codeWindow, copyText, framed, lastSeen, remember} from './share.js';
import {Store} from './store.js';
import {Viewer} from './viewer.js';
import {thumbs} from './thumbs.js';
import {dressed} from './wardrobe.js';
import {wordsView} from './words.js';

const root = document.documentElement, canvas = document.querySelector('#person');
const paper = new Paper(), say = messages(), library = new Library(), store = new Store();
const DAMAGED = 'That link is damaged or incomplete, so here is somebody else.';
const newSeed = () => Math.floor(Math.random() * 2 ** 31);

/** The first load: the name of the app widens as the body model comes in. */
function loader() {
  const word = h('div.loader-word', {'aria-hidden': 'true'}, 'Anybody'), text = h('p', {role: 'status'}, 'Loading the body model…');
  const bar = h('div.loader', {role: 'progressbar', 'aria-label': 'Loading', 'aria-valuemin': 0, 'aria-valuemax': 100}, word, text);
  document.body.append(bar);
  const show = (part, words) => {
    word.style.setProperty('--wdth', 50 + part * 100);
    bar.setAttribute('aria-valuenow', Math.round(part * 100));
    text.textContent = words;
  };
  show(0, 'Loading the body model…');
  return {show, done: () => bar.remove()};
}

async function loadBody(progress) {
  const response = await fetch(`${library.base}body.pak`);
  if (!response.ok) throw new Error(`Could not load body.pak (${response.status})`);
  const total = Number(response.headers.get('content-length')) || 8.4e6, reader = response.body.getReader(), parts = [];
  let got = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    progress.show(Math.min(1, got / total) * .9, `Loading the body model: ${(got / 1e6).toFixed(1)} of ${(total / 1e6).toFixed(1)} MB`);
  }
  return parsePak(await new Blob(parts).arrayBuffer());
}

function blocked(...lines) {
  document.body.append(h('div.blocked', {role: 'alert'}, lines));
}
const reload = () => h('button.button.primary', {type: 'button', onclick: () => location.reload()}, 'Load again');

async function start() {
  const support = await graphicsSupport();
  if (!support) {
    blocked(h('h1', 'This browser cannot draw in 3D'),
      h('p', 'Anybody needs WebGPU or WebGL 2, and neither is available here. Update the browser, turn on hardware acceleration in its settings, or open this page in a current Chrome, Edge, Firefox or Safari.'));
    return;
  }
  const progress = loader();
  try {
    // Everything that does not need the body model happens while it is on its way.
    const viewer = new Viewer(canvas, library), body = library.once('body.pak', () => loadBody(progress));
    const studio = viewer.init({forceWebGL: support === 'webgl' || new URLSearchParams(location.search).get('gl') === 'webgl'});
    const lists = Promise.all([library.index('wear'), library.index('hair'), library.index('anim')]).then(async ([wear, hair, anim]) => {
      const reader = readerOf({wear, hair, anim}), first = await arrival(reader);
      viewer.human.prepare(first.spec);
      library.pak(`anim/${first.spec.animation}.pak`).catch(() => {});
      return {reader, first};
    });
    const [{reader, first}, pictures] = await Promise.all([lists, thumbs(library), studio, body]);
    progress.show(.95, 'Dressing the first person…');
    const model = await library.body();
    reader.expressions = model.meta.expressions;
    await run({viewer, reader, first, thumb: pictures, progress});
  } catch (error) {
    console.error(error);
    progress.done();
    blocked(h('h1', 'The studio did not load'), h('p', 'The connection may have dropped on the way. Nothing is lost; loading again usually helps.'),
      reload());
  }
}

/** Turns words into people that the catalogues can dress. */
function readerOf(catalogues) {
  const {wear, hair, anim} = catalogues;
  return {
    catalogues, expressions: [], // known once the body model is there
    check(raw) {
      const spec = checkSpec(raw, {wear, hair, anim, expressions: this.expressions, strandStyles: STRAND_STYLES});
      spec.wear = dressed(spec.wear, wear, spec.gender);
      return spec;
    },
    read(text, seed, choices) {
      const result = understand(text, catalogues, {seed, choices});
      return {...result, spec: this.check(result.spec)};
    },
    /** What the store holds, from the packed part of a link or code. */
    async unpack(packed) {
      const {text, seed, choices, spec} = await unpackLink(packed), {chips, notes} = this.read(text, seed, choices);
      return {text, seed, choices, chips, notes, spec: this.check(spec)};
    }
  };
}

/** Whom to show first: the one in the link, the one from the last visit, or an example. */
async function arrival(reader) {
  const linked = findCode(location.hash), last = lastSeen();
  for (const packed of [linked, last].filter(Boolean)) {
    try {
      return {...await reader.unpack(packed), packed};
    } catch (error) {
      console.warn(error);
      if (packed === linked) say(DAMAGED, {bad: true});
    }
  }
  const [text, seed] = FIRST[Math.floor(Math.random() * FIRST.length)];
  return {text, seed, choices: {}, ...reader.read(text, seed, {}), example: true};
}

async function run({viewer, reader, first, thumb, progress}) {
  const {catalogues} = reader, {hair, anim} = catalogues, {stage} = viewer;
  const read = (...args) => reader.read(...args);

  function create(text) {
    text = text.trim();
    const last = store.state;
    if (text === last.text) return vary();
    const amend = isAmendment(last.text, text), seed = amend ? last.seed : newSeed(), choices = amend ? last.choices : {};
    const {spec, chips, notes} = read(text, seed, choices);
    // More words for the same person: what was set by hand stays.
    store.set({text, seed, choices, chips, notes, spec: amend ? carryOver(read(last.text, seed, choices).spec, spec, last.spec, hair) : spec});
    if (matchMedia('(pointer: coarse)').matches) words.input.blur();
  }
  function vary() {
    const {text, choices} = store.state, seed = newSeed();
    store.set({text, seed, choices, ...read(text, seed, choices)});
  }
  function choose(id, option) {
    const {text, seed, choices: old, spec} = store.state, choices = {...old};
    if (option === null) delete choices[id];
    else choices[id] = option;
    const next = read(text, seed, choices);
    store.set({text, seed, choices, chips: next.chips, notes: next.notes, spec: carryOver(read(text, seed, old).spec, next.spec, spec, hair)});
  }

  stage.renderer.onDeviceLost = () => blocked(h('h1', 'The 3D view has stopped'),
    h('p', 'The graphics card stopped answering. Loading again brings back the same person.'), reload());

  const bring = async packed => {
    try {
      store.set(await reader.unpack(packed));
      return true;
    } catch (error) {
      console.warn(error);
      return false;
    }
  };
  const words = wordsView({create, vary, choose, bring: async packed => { if (!await bring(packed)) say('That character code is damaged or incomplete.', {bad: true}); }});
  const edit = editor({store, viewer, words, catalogues, thumb});
  viewer.look = view => stage.frame(view, {seconds: still.matches ? 0 : .7});

  // Header
  const tool = (label, shape, onclick, key) => h('button.icon-button', {type: 'button', title: key ? `${label} (${key})` : label, 'aria-label': label, onclick}, icon(shape));
  const undo = tool('Undo', 'undo', () => store.undo(), 'Ctrl+Z'), redo = tool('Redo', 'redo', () => store.redo(), 'Ctrl+Shift+Z');
  const save = saveWindow({store, viewer, library, paper, anim});
  let code = ''; // of the person on the stage, kept ready because copying has to happen within the click
  const copy = framed ? tool('Copy or paste a character code', 'link', codeWindow({code: () => code, bring}))
    : tool('Copy link to this person', 'link', async () => {
      const link = new URL(`#${code}`, location.href).href;
      if (await copyText(link)) say('Link copied. It brings back exactly this person.');
      else say('The browser did not allow copying. The link is in the address bar: copy it there.', {bad: true});
    });
  const header = h('header', h('h1.wordmark', 'Anybody'), h('div.tools', undo, redo, copy,
    h('button.button', {type: 'button', onclick: () => save.open()}, icon('save'), 'Save')));

  // Stage tools
  const views = ['body', 'face'].map(view => tool(view === 'body' ? 'Show the whole body' : 'Show the face', view, () => viewer.look(view)));
  const pause = h('button.icon-button', {type: 'button', onclick: () => viewer.setPlaying(!viewer.playing)});
  const drawPause = () => {
    const label = viewer.playing ? 'Pause' : 'Play';
    pause.replaceChildren(icon(viewer.playing ? 'pause' : 'play'));
    pause.title = label;
    pause.setAttribute('aria-label', label);
  };
  viewer.addEventListener('play', drawPause);
  drawPause();
  const own = h('input', {type: 'color', 'aria-label': 'Mix a backdrop colour', oninput: () => paper.choose(own.value)});
  const roll = (name, color) => h('label.swatch', {title: name}, h('input', {type: 'radio', name: 'paper', value: color ?? '', onchange: () => paper.choose(color)}),
    h('span.sr', name), h('i', {style: color ? `--c:${color}` : ''}, !color && 'Auto'));
  const rolls = h('div.popover', {popover: 'auto', id: 'papers'}, h('fieldset.field', h('legend', 'Backdrop'), h('div.swatches',
    roll('Automatic: follows light or dark mode', null), ...PAPERS.map(p => roll(p.name, p.color)), h('span.swatch.mixer', {title: 'Mix a colour'}, own))));
  const papers = h('button.icon-button', {type: 'button', title: 'Change the backdrop', 'aria-label': 'Change the backdrop', popoverTargetElement: rolls}, icon('paper'));
  const drawPaper = () => {
    for (const r of rolls.querySelectorAll('[type=radio]')) r.checked = r.value === (paper.chosen ?? '');
    own.value = paper.color;
  };
  paper.addEventListener('change', drawPaper);
  drawPaper();
  const bench = h('div.bench', {role: 'group', 'aria-label': 'View'}, views,
    tool('Zoom in', 'plus', () => stage.nudge({zoom: .85})), tool('Zoom out', 'minus', () => stage.nudge({zoom: 1 / .85})), pause, papers);
  const busy = h('div.busy', {hidden: true});

  words.node.append(h('p.foot', h('button.link', {type: 'button', onclick: creditsWindow(library, catalogues)}, 'Show credits and licences')));
  document.body.append(header, edit.aside, bench, rolls, edit.node, busy);

  canvas.addEventListener('keydown', e => {
    const step = {ArrowLeft: {turn: -.15}, ArrowRight: {turn: .15}, ArrowUp: {tilt: -.1}, ArrowDown: {tilt: .1}, '+': {zoom: .88}, '=': {zoom: .88}, '-': {zoom: 1.14}}[e.key];
    if (!step) return;
    e.preventDefault();
    stage.nudge(step);
  });
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.target.matches?.('textarea, [type=search]')) return;
    e.preventDefault();
    if (e.shiftKey) store.redo();
    else store.undo();
  });

  const layout = () => {
    const {left, right, bottom} = edit.insets();
    // The canvas ends where the panel begins; the words lie on top of it.
    for (const [side, size] of Object.entries({left, right, bottom})) root.style.setProperty(`--${side}`, `${size}px`);
    root.style.setProperty('--middle', `${(innerWidth + left - right) / 2}px`);
    // The view tools lie along the bottom, or down the side on a phone.
    const box = bench.getBoundingClientRect(), along = box.width > box.height;
    stage.setInsets({top: header.getBoundingClientRect().bottom, left, right: along ? 0 : box.width + 10, bottom: along ? box.height + 18 : 0});
    stage.resize();
    stage.refit();
  };
  viewer.addEventListener('layout', layout);
  new ResizeObserver(layout).observe(edit.node);
  addEventListener('resize', layout);

  // Everything that follows a change of the character
  let packing = 0;
  const writeLink = async state => {
    const job = ++packing, {text, seed, choices, spec} = state, packed = await packLink({text, seed, choices, spec});
    if (job !== packing) return;
    code = `p-${packed}`;
    remember(code);
  };
  const draw = (spec, quick) => viewer.apply(spec, {quick}).then(() => { root.dataset.state = 'ready'; }).catch(error => {
    console.error(error);
    root.dataset.state = 'failed';
    say('Part of this person could not be loaded, so the last one is still shown.', {bad: true, retry: () => draw(store.state.spec)});
  });
  store.addEventListener('change', ({detail: {live}}) => {
    const {state} = store, {spec} = state;
    root.dataset.state = 'working';
    if (!live) words.sync(state);
    edit.sync();
    undo.disabled = !store.past.length;
    redo.disabled = !store.future.length;
    // The lettering takes on the build of the person it describes.
    root.style.setProperty('--wdth', Math.round(100 + (spec.weight ?? 0) * (spec.weight > 0 ? 16 : 14)));
    root.style.setProperty('--wght', Math.round(520 + (spec.muscle ?? 0) * 210));
    canvas.setAttribute('aria-label', describe(spec, catalogues));
    if (!live) writeLink(state).catch(console.error); // only the link is missing then
    draw(spec, live);
  });
  viewer.addEventListener('busy', ({detail}) => { busy.hidden = !detail; });

  addEventListener('hashchange', async () => {
    const packed = findCode(location.hash);
    if (packed && `p-${packed}` !== code && !await bring(packed)) say(DAMAGED, {bad: true});
  });

  // Read again, now that every expression has a name.
  const {packed, example, ...early} = first;
  store.state = packed ? await reader.unpack(packed) : {...early, ...read(early.text, early.seed, early.choices)};
  await viewer.apply(store.state.spec);
  edit.start();
  store.tell(false);
  if (example) words.welcome();
  layout();
  stage.frame('body', {seconds: 0, azimuth: .32});
  progress.done();
  root.dataset.app = 'open';
}

/** The person in a sentence, for people who cannot see the picture. */
function describe(spec, {wear, hair, anim}) {
  const name = (list, id) => list.find(i => i.id === id)?.name.toLowerCase();
  const who = spec.gender < .4 ? 'woman' : spec.gender > .6 ? 'man' : 'person';
  const build = spec.weight < -.6 ? 'thin' : spec.weight > 1.6 ? 'very heavy' : spec.weight > .6 ? 'heavy' : spec.muscle > .6 ? 'muscular' : 'average';
  const top = spec.hair?.map(i => hair.find(e => e.id === i.id)).find(i => i?.kind === 'hair');
  const clothes = (spec.wear ?? []).map(w => name(wear, w.id)).filter(Boolean);
  const move = name(anim, spec.animation);
  return [`3D person: a ${who} of about ${Math.round(spec.age ?? 30)}, ${build} build`, top && `hair: ${top.name.toLowerCase()}`,
    clothes.length && `wearing ${clothes.join(', ')}`, move && `movement: ${move}`].filter(Boolean).join('; ') + '. Arrow keys turn, plus and minus zoom.';
}

start();

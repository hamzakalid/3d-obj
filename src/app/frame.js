// Everything around the person: top bar, rail, panels, view tools, Keep and the film strip.
import './css/panels.css';
import {coarse, h, icon, iconButton, isArabic, phone, still} from './dom.js';
import {filmStrip} from './film.js';
import {guide} from './guide.js';
import {copyOf} from './likeness.js';
import {panel as backdrop} from './panels/backdrop.js';
import {panel as body} from './panels/body.js';
import {panel as clothes} from './panels/clothes.js';
import {panel as face} from './panels/face.js';
import {panel as hair} from './panels/hair.js';
import {panel as moves} from './panels/moves.js';
import {panel as words} from './panels/words.js';
import {fly, share} from './people.js';
import {framed} from './share.js';
import {touchable} from './touch.js';
import {nameOf} from './wardrobe.js';

const PANELS = [words, clothes, hair, face, body, moves, backdrop];
const root = document.documentElement;
/** Heavier people get wider letters. */
const widthOf = ({weight = 0}) => Math.round(100 + weight * (weight > 0 ? 16 : 14));

/** What the picture shows, for people who cannot see it. */
function describe(spec, {wear, hair, anim}) {
  const name = (list, id) => list.find(i => i.id === id)?.name.toLowerCase();
  const who = spec.gender < .4 ? 'woman' : spec.gender > .6 ? 'man' : 'person';
  const build = spec.weight < -.6 ? 'thin' : spec.weight > 1.6 ? 'very heavy' : spec.weight > .6 ? 'heavy' : spec.muscle > .6 ? 'muscular' : 'average';
  const top = spec.hair?.map(i => hair.find(e => e.id === i.id)).find(i => i?.kind === 'hair');
  const clothes = (spec.wear ?? []).map(w => name(wear, w.id)).filter(Boolean), move = name(anim, spec.animation);
  return [`3D person: a ${who} of about ${Math.round(spec.age ?? 30)}, ${build} build`, top && `hair: ${top.name.toLowerCase()}`,
    clothes.length && `wearing ${clothes.join(', ')}`, move && `movement: ${move}`].filter(Boolean).join('; ') + '. Arrow keys turn, plus and minus zoom.';
}

export function frame(app) {
  const {store, viewer, stage, likeness, kept, say, catalogues} = app, {canvas} = viewer, made = new Map();
  let opened = null;

  // The top bar
  const undo = iconButton('Undo', 'undo', () => store.undo(), {keys: 'Ctrl+Z'}), redo = iconButton('Redo', 'redo', () => store.redo(), {keys: 'Ctrl+Shift+Z'});
  const link = iconButton(framed ? 'Copy or paste a code' : 'Copy link', 'link', () => framed ? app.room('code') : share(app.code, say));
  const count = h('span.count'), people = h('button.button', {type: 'button', onclick: () => app.room('people')}, icon('people'), h('span.lab', 'My people'), count);
  const logo = h('button', {type: 'button', title: 'Look for somebody else', onclick: () => app.home()}, 'Anybody'), head = h('header.head', h('h1.logo', logo),
    h('div.tools', undo, redo, link), people, h('button.button.solid', {type: 'button', onclick: () => app.room('desk')}, icon('save'), h('span.lab', 'Export')));

  // The rail
  const pics = new Map(PANELS.map(({id}) => [id, h(`span.pic.${id}`)]));
  pics.get('backdrop').classList.add('on-paper');
  const tabs = new Map(PANELS.map(({id, tab, name}) => [id, h('button.tab', {
    type: 'button', 'aria-expanded': 'false', 'aria-controls': `panel-${id}`, onclick: e => { if (e.detail < 2) (opened === id ? close() : open(id)); } // a double click does not close it again
  }, h('span.mark', {'aria-hidden': 'true'}, pics.get(id)), h('span', tab ?? name))]));
  // Step by step, for whoever is new to this
  const begin = h('button.link.steps', {type: 'button', onclick: () => steps.start(opened)}, 'Step by step');
  const steps = guide({open: id => { open(id); seat(); }, names: Object.fromEntries(PANELS.map(({id, tab, name}) => [id, tab ?? name])), say, changed: on => { begin.hidden = on; root.toggleAttribute('data-guide', on); }});
  const rail = h('nav.rail', {'aria-label': 'Change this person'}, [...tabs.values()], begin, h('button.link.credits', {type: 'button', onclick: () => app.room('credits')}, 'Credits'));

  // The stage with its tools
  const board = h('div.board'), stageBox = canvas.parentElement, overlay = app.overlay = h('div.overlay');
  stageBox.append(overlay);
  stageBox.inert = false;
  const views = {body: iconButton('Show the whole person', 'body', () => viewer.look('body')), face: iconButton('Show the face', 'face', () => viewer.look('face'))};
  const nudge = step => stage.nudge(step);
  const tools = h('section.views', {'aria-label': 'View'}, views.body, views.face, h('hr'),
    iconButton('Closer', 'plus', () => nudge({zoom: .8})), iconButton('Further away', 'minus', () => nudge({zoom: 1.25})));
  const keep = h('button.button.keep', {type: 'button', onclick: e => { if (e.detail < 2) keepThem(); }}, icon('keep'), h('span', 'Keep'));
  const film = filmStrip(app);
  const node = h('div.studio', {inert: true}, stageBox, head, rail, board, tools, keep, film.node);
  document.body.append(node);
  touchable({viewer, pick: app.pick, overlay, open, called: ({id}) => {
    const w = store.state?.spec.wear.find(w => w.id === id);
    return w && nameOf(w, catalogues.wear.find(i => i.id === id));
  }});

  function make(panel) {
    const own = panel.create(app), box = h(`section.panel.${panel.id}`, {id: `panel-${panel.id}`, 'aria-labelledby': `title-${panel.id}`, hidden: true},
      h('div.panel-head', h('h2', {id: `title-${panel.id}`, tabIndex: -1}, panel.name), iconButton('Close', 'close', close)), own.node);
    box.classList.toggle('bare', Boolean(panel.bare));
    if (panel.film) box.classList.add('film', 'on-film');
    board.append(box);
    const entry = {node: box, own, stale: true};
    made.set(panel.id, entry);
    return entry;
  }

  const mark = (id, on) => {
    tabs.get(id)?.setAttribute('aria-expanded', on);
    tabs.get(id)?.querySelector('.mark').classList.toggle('on', on);
  };
  function show(id) {
    if (opened === id) return;
    store.commit(); // a drag that this cuts short
    const last = made.get(opened);
    if (last) { last.node.hidden = true; last.own.hidden?.(); }
    mark(opened, false);
    opened = id;
    root.dataset.panel = id ?? '';
    if (id) {
      const entry = made.get(id) ?? make(PANELS.find(p => p.id === id));
      entry.node.hidden = false;
      if (entry.stale) entry.own.sync(store.state, {live: false});
      entry.stale = false;
      entry.own.shown?.();
      mark(id, true);
    }
    seat();
    layout(still.matches ? 0 : .35);
  }
  /** The guide lies in the panel that is open, above what is in it. */
  function seat() {
    const entry = made.get(opened);
    if (!entry || !steps.follow(opened)) steps.node.remove();
    else if (steps.node.nextSibling !== entry.own.node) entry.node.insertBefore(steps.node, entry.own.node);
  }
  /** Opens a panel; detail: what to show in it, such as {part: 'wear', id}. */
  function open(id, detail) {
    if (!tabs.has(id)) return;
    show(id);
    if (detail !== undefined) made.get(id).own.focus?.(detail);
  }
  function close() {
    const tab = tabs.get(opened);
    show(null);
    tab?.focus({preventScroll: true});
  }

  async function keepThem() {
    await app.linking;
    const {code} = app, there = kept.find(code), {called} = app;
    if (there) return say(`${there.name} was taken off your wall.`, {undo: kept.remove(code)});
    kept.add({code, name: called || 'Somebody', wide: widthOf(store.state.spec), picture: null});
    say(kept.lasting ? 'Kept. They hang in My people.' : `Kept until you close this page, because it may not store anything. Copy their ${framed ? 'code' : 'link'} to keep them for longer.`);
    const picture = await app.portrait(code).catch(error => { console.warn(error); });
    if (!picture) return;
    kept.change(code, {picture});
    if (!still.matches && kept.find(code)) fly(picture, stageBox, people);
  }

  function drawKept() {
    const {length} = kept.list, there = kept.find(app.code), on = Boolean(there), {seed, text} = store.state;
    if (there) app.named = {seed, text, name: there.name};
    count.textContent = length;
    count.hidden = !length;
    if (keep.getAttribute('aria-pressed') === String(on)) return;
    keep.setAttribute('aria-pressed', on);
    keep.replaceChildren(icon(on ? 'check' : 'keep'), h('span', on ? 'Kept' : 'Keep'));
  }
  kept.addEventListener('change', drawKept);

  /** The small pictures on the rail: this very person. */
  function drawPics() {
    const {bust, body, frames} = likeness.pictures;
    const put = (id, canvas) => { if (canvas) pics.get(id).replaceChildren(copyOf(canvas)); };
    for (const id of ['hair', 'face']) put(id, bust);
    for (const id of ['clothes', 'body']) put(id, body);
    put('moves', frames.at(2) ?? body);
    const abc = pics.get('words'), arabic = isArabic(store.state.text);
    abc.classList.add('abc');
    abc.textContent = arabic ? 'أب' : 'Abc';
  }
  likeness.addEventListener('change', () => { drawPics(); film.draw(); });

  const lookAt = () => {
    for (const [name, button] of Object.entries(views)) {
      const on = stage.frameName === name && !stage.zoomed;
      if (button.classList.contains('on') === on) continue;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', on);
    }
  };
  viewer.each(lookAt);
  // Wall and floor behind the canvas meet where the 3D set says.
  let horizon = 0;
  viewer.each(() => {
    const at = Math.round(stage.horizon);
    if (at !== horizon) root.style.setProperty('--horizon', `${horizon = at}px`);
  });
  viewer.addEventListener('busy', ({detail}) => { root.toggleAttribute('data-busy', detail); });

  // The keyboard
  canvas.addEventListener('keydown', e => {
    const step = {ArrowLeft: {turn: -.15}, ArrowRight: {turn: .15}, ArrowUp: {tilt: -.1}, ArrowDown: {tilt: .1}, '+': {zoom: .88}, '=': {zoom: .88}, '-': {zoom: 1.14}, 0: 'body'}[e.key];
    if (!step || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (step === 'body') viewer.look('body');
    else nudge(step);
  });
  document.addEventListener('keydown', e => {
    if (root.dataset.app !== 'studio' || document.querySelector('dialog[open]') || e.isComposing) return;
    const typing = e.target.matches?.('textarea, input:not([type=radio], [type=checkbox], [type=range])');
    const letter = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : e.code === 'KeyZ' && 'z'; // Arabic and other keyboards have another letter there
    if ((e.ctrlKey || e.metaKey) && letter === 'z' && !typing) {
      e.preventDefault();
      if (e.shiftKey) store.redo();
      else store.undo();
    } else if (e.key === ' ' && !typing && !e.target.closest?.('button, input, summary, a, [tabindex="0"]:not(canvas)')) {
      e.preventDefault();
      viewer.setPlaying(!viewer.playing);
    } else if (e.key === 'Escape' && opened && !(e.target.type === 'search' && e.target.value) && !document.querySelector(':popover-open:not(.toasts)')) close();
  });

  const layout = (seconds = 0) => {
    stage.setInsets({top: phone.matches ? head.offsetHeight + 4 : head.offsetHeight, right: 0, bottom: 0, left: 0});
    stage.resize();
    stage.refit(seconds);
  };
  new ResizeObserver(() => layout()).observe(stageBox);

  return {
    node, open,
    /** The keyboard follows from the first visit: to the words for whoever was typing, else to where the panel begins. */
    arrive(typed) {
      const box = typed && opened === 'words' && !coarse.matches && made.get('words').node.querySelector('textarea');
      const title = made.get(opened)?.node.querySelector('h2');
      (box || (title?.checkVisibility() ? title : logo)).focus({preventScroll: true}); // on a phone the words have no title
    },
    drawKept,
    sync(live) {
      const {spec, text} = store.state;
      root.style.setProperty('--wdth', widthOf(spec));
      undo.disabled = !store.past.length && !store.before;
      redo.disabled = !store.future.length;
      for (const [id, entry] of made) {
        if (id === opened) entry.own.sync(store.state, {live});
        else entry.stale = true;
      }
      if (live) return;
      canvas.setAttribute('aria-label', describe(spec, catalogues));
      document.title = text ? `${text} - Anybody` : 'Anybody';
      film.sync(store.state);
      drawPics();
    }
  };
}

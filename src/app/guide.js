// Step by step: a way through the studio for somebody who has never built a person. One panel after the other, each with a sentence
// on what to do there. The panels stay as they are; whoever leaves the path is followed.
// That beginners are led from one part to the next comes from Humanoit (credits); the steps and words are this studio's own.
import {h, icon} from './dom.js';

/** In the order somebody is built: who, body, face, hair, clothes, movement, scene. */
export const STEPS = [
  {panel: 'words', title: 'Say who they are', text: 'Write a few words about them, or use a photo of a face. What you leave out is drawn by chance.'},
  {panel: 'body', title: 'Give them a body', text: 'Set woman or man, age, height, weight and muscle. The person changes while you drag.'},
  {panel: 'face', title: 'Shape the face', text: 'Move the main sliders or pick ready-made parts. “Make it all fit” brings skin, lips and eyes in tune.'},
  {panel: 'hair', title: 'Choose the hair', text: 'Pick a style and give it a colour. Eyebrows, moustache and beard come further down.'},
  {panel: 'clothes', title: 'Dress them', text: 'Choose pieces by kind and give each a colour. A tap on the person opens what they wear. Under Yours you cut clothes of your own: shape, cloth, pockets, buttons, words.'},
  {panel: 'moves', title: 'Let them move', text: 'Choose a movement and watch it on the film. Under “Yours” you can bring one from a file, or make one with a camera.'},
  {panel: 'backdrop', title: 'Set the scene', text: 'Hang a paper and choose the light; under “Picture” the same panel draws them finer. Then “Keep” them, or “Export” a picture, a character sheet or a 3D file.'}
];
/** Where `panel` is on the way, or -1. */
export const stepOf = panel => STEPS.findIndex(s => s.panel === panel);

/**
 * open(panel): shows a panel; names: {panel: what its tab says}; say: a short message; changed(on): the guide began or ended.
 * Returns {node, on, start(panel), stop(), follow(panel)}: follow tells which panel is open now, or null, and gives back whether the
 * node belongs into it.
 */
export function guide({open, names, say, changed}) {
  let on = false, at = 0;
  const title = h('h3', {tabIndex: -1}), text = h('p');
  const back = h('button.button.back', {type: 'button', onclick: () => go(at - 1)}, 'Back');
  const next = h('button.button.solid', {type: 'button', onclick: () => (at === STEPS.length - 1 ? done() : go(at + 1))});
  const node = h('aside.guide', {'aria-label': 'Step by step'}, title, text,
    h('div.row', back, next, h('button.link', {type: 'button', onclick: () => stop()}, 'Stop', h('span.long', ' the guide'))));

  function draw() {
    const step = STEPS[at], last = at === STEPS.length - 1;
    title.textContent = `Step ${at + 1} of ${STEPS.length}: ${step.title}`;
    text.textContent = step.text;
    back.disabled = !at;
    next.replaceChildren(...(last ? [icon('check'), 'Done'] : [`Next: ${names[STEPS[at + 1].panel]}`]));
  }
  function go(to) {
    at = Math.max(0, Math.min(STEPS.length - 1, to));
    draw();
    open(STEPS[at].panel);
    title.focus({preventScroll: true}); // the button that was pressed may have changed or gone
  }
  function stop() {
    if (!on) return;
    on = false;
    node.remove();
    changed(false);
  }
  function done() {
    stop();
    say('That is a whole person. “Keep” hangs them in My people, and “Export” makes pictures and 3D files of them.');
  }

  return {
    node,
    get on() { return on; },
    /** Begins where somebody is, or at the first step. */
    start(panel) {
      on = true;
      changed(true);
      go(Math.max(0, stepOf(panel)));
    },
    stop,
    follow(panel) {
      if (!on || !panel) return false;
      const there = stepOf(panel);
      if (there >= 0 && there !== at) { at = there; draw(); }
      return there >= 0;
    }
  };
}

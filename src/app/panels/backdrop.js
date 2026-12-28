// Backdrop and light: the roll of paper, the six lights, and whether the room behind them is light or dark.
import {LIGHTS, PAPERS} from '../../engine/set.js';
import {controls} from '../controls.js';
import {h, newId} from '../dom.js';
import {canvasOf} from '../likeness.js';

export const panel = {
  id: 'backdrop', name: 'Backdrop and light', tab: 'Backdrop',
  create({store, viewer, theme, portraits, likeness}) {
    const ui = controls(store), names = [newId('paper'), newId('light')];
    const radio = (name, value, onchange, props) => h('input', {type: 'radio', name, value, onchange, ...props});

    // Paper
    const paper = (color, options) => store.edit({scene: {paper: color}}, options), called = h('span.soft');
    const rolls = PAPERS.map(({name, color}) => h('label.roll', {title: name}, radio(names[0], color, () => paper(color), {'aria-label': name}), h('span.mark', {style: `--c: ${color}`})));
    const own = h('input', {type: 'color', 'aria-label': 'Paper: mix a colour', oninput: () => paper(own.value, {live: true}), onchange: () => store.commit()});
    const mixer = h('label.roll', {title: 'Mix a colour'}, own, h('span.mark.mix'));
    const half = Math.ceil((PAPERS.length + 1) / 2), all = [...rolls, mixer];
    const papers = h('fieldset.field', h('legend', 'Paper', called), h('div.rack', all.slice(0, half)), h('div.rack', all.slice(half)));

    // Light. Each shows the person as they are, once somebody looks at this panel.
    const views = new Map(LIGHTS.map(({id}) => [id, h('span.shot.on-paper')]));
    const lights = LIGHTS.map(({id, name}) => h('label.light', radio(names[1], id, () => store.edit({scene: {light: id}})), h('span.mark', views.get(id)), h('span', name)));
    let open = false, job = null, taken = '';
    async function draw() {
      const {spec, scene} = store.state, key = JSON.stringify([spec, scene.paper]);
      if (!open || key === taken) return;
      job?.abort();
      const {signal} = job = new AbortController(), k = Math.min(2, devicePixelRatio || 1);
      try {
        for (const {id} of LIGHTS) {
          for await (const bitmap of portraits.frames(viewer.human, {count: 1, width: 112 * k, height: 112 * k, view: 'bust', paper: scene.paper, light: id, signal})) views.get(id).replaceChildren(canvasOf(bitmap));
        }
        taken = key;
      } catch (error) {
        if (!signal.aborted) console.warn(error); // the names of the lights are enough to choose by
      }
    }
    likeness.addEventListener('change', draw); // it waits until nobody is changing things

    const dark = ui.choice({label: 'Room', options: [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Like my device']], get: () => theme.choice, choose: v => theme.choose(v)});
    return {
      node: h('div.scroll', h('div.stack', papers, h('fieldset.field', h('legend', 'Light'), h('div.lights', lights)), dark.node)),
      sync({scene}) {
        for (const {firstChild: input} of rolls) input.checked = input.value === scene.paper;
        const known = PAPERS.find(p => p.color === scene.paper);
        called.textContent = known?.name ?? 'Your own colour';
        mixer.classList.toggle('own', !known);
        mixer.style.setProperty('--c', scene.paper);
        own.value = scene.paper;
        for (const {firstChild: input} of lights) input.checked = input.value === scene.light;
        dark.sync();
      },
      shown() {
        open = true;
        draw();
      },
      hidden() {
        open = false;
        job?.abort();
      }
    };
  }
};

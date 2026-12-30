// Backdrop and light: the roll of paper, the six lights, whether the room behind them is light or dark, and how fine the picture is drawn.
import {LIGHTS, PAPERS} from '../../engine/set.js';
import {controls, radio} from '../controls.js';
import {h, newId} from '../dom.js';
import {canvasOf} from '../likeness.js';

const NAMES = {webgpu: 'WebGPU', webgl: 'WebGL'};
const NO_WEBGPU = 'WebGL is drawing: this browser does not offer WebGPU here. Chrome, Edge and Safari have it in their recent versions, Chrome on Android from Android 12 on. If this page is open inside another app, open it in the browser itself.';

export const panel = {
  id: 'backdrop', name: 'Backdrop and light', tab: 'Backdrop',
  create({store, viewer, theme, portraits, likeness, picture}) {
    const ui = controls(store), names = [newId('paper'), newId('light')];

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
    let open = false, job = null, taken = ''; // taken: what the pictures show
    const stop = () => {
      job?.abort();
      job = null;
    };
    async function draw() {
      const {spec, scene} = store.state, key = JSON.stringify([spec, scene.paper]);
      if (!open || job || key === taken || !likeness.complete) return;
      const mine = job = new AbortController(), {signal} = mine, k = Math.min(2, devicePixelRatio || 1);
      try {
        for (const {id} of LIGHTS) {
          for await (const bitmap of portraits.frames(viewer.human, {count: 1, width: 112 * k, height: 112 * k, view: 'bust', paper: scene.paper, light: id, signal})) views.get(id).replaceChildren(canvasOf(bitmap));
        }
        taken = key;
      } catch (error) {
        if (!signal.aborted) console.warn(error); // the names of the lights are enough to choose by
      }
      if (job === mine) job = null;
    }
    likeness.addEventListener('complete', draw);

    const dark = ui.choice({label: 'Room', options: [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Like my device']], get: () => theme.choice, choose: v => theme.choose(v)});

    // The picture: how many pixels, and what draws them. Both belong to this device, as the room does.
    const sharp = ui.choice({label: 'Picture', options: [['usual', 'Usual'], ['fine', 'Fine']], get: () => (picture.fine ? 'fine' : 'usual'), choose: v => picture.refine(v === 'fine')});
    const by = ui.choice({label: 'Drawn by', options: [['webgpu', 'WebGPU'], ['webgl', 'WebGL']], get: () => picture.wanted, choose: v => picture.draw(v)});
    const size = h('p.soft.note'), engine = h('p.soft.note'), again = h('button.button', {type: 'button', hidden: true, onclick: () => location.reload()}, 'Load again');
    const newer = by.node.querySelector('input[value=webgpu]');
    newer.disabled = picture.offered !== 'webgpu' || picture.held;
    newer.parentNode.classList.toggle('off', newer.disabled);
    const tell = () => {
      const {width, height, more} = viewer.stage.pixels, now = picture.drawing, next = picture.wanted;
      sharp.sync();
      by.sync();
      size.textContent = `${width} × ${height} pixels once it stands still. `
        + (picture.fine ? (more ? 'That asks more of the device and its battery.' : 'On this screen that is as many as usual.')
          : more ? 'Fine draws more of them, for sharper edges, hair and cloth.' : 'Fine has no more to add on this screen.');
      engine.textContent = next !== now ? `${NAMES[next]} draws once the page has loaded again.`
        : now === 'webgpu' ? 'WebGPU is drawing, the newer way. Hair can grow strand by strand with it.'
          : picture.held ? 'WebGL is drawing, because the address of this page asks for it.'
            : picture.offered === 'webgpu' ? 'WebGL is drawing, as you chose.' : NO_WEBGPU;
      again.hidden = next === now;
    };
    picture.addEventListener('change', tell);
    addEventListener('resize', () => { if (open) tell(); });
    const drawn = h('div.stack.drawn', sharp.node, size, by.node, engine, again);
    return {
      node: h('div.scroll', h('div.stack', papers, h('fieldset.field', h('legend', 'Light'), h('div.lights', lights)), dark.node, drawn)),
      sync({scene}) {
        stop(); // half of the pictures would be of the last person
        for (const {firstChild: input} of rolls) input.checked = input.value === scene.paper;
        const known = PAPERS.find(p => p.color === scene.paper);
        called.textContent = known?.name ?? 'Your own colour';
        mixer.classList.toggle('own', !known);
        mixer.style.setProperty('--c', scene.paper);
        own.value = scene.paper;
        for (const {firstChild: input} of lights) input.checked = input.value === scene.light;
        dark.sync();
        tell();
      },
      shown() {
        open = true;
        tell();
        draw();
      },
      hidden() {
        open = false;
        stop();
      }
    };
  }
};

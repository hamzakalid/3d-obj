// Body: height, weight, muscle, age. The height can also be dragged, on the chart that shows on the paper.
import {controls, inWords} from '../controls.js';
import {h} from '../dom.js';

const LOW = 140, HIGH = 210; // centimetres
const feet = cm => { const inches = Math.round(cm / 2.54); return `${Math.floor(inches / 12)}′ ${inches % 12}″`; };
export const sayHeight = cm => `${Math.round(cm)} cm, ${feet(cm)}`;
const clamp = cm => Math.min(HIGH, Math.max(LOW, Math.round(cm)));

/** The handle on the red line, and the numbers beside the others. The lines themselves are printed on the paper. */
function heightChart({store, viewer, stage, overlay}, heightOf) {
  const set = (cm, options) => store.edit(s => { s.heightCm = clamp(cm); }, options);
  const text = h('span'), marks = Array.from({length: 11}, (_, i) => h('i', {'aria-hidden': 'true'}, String(100 + i * 10)));
  const handle = h('button.height', {
    type: 'button', role: 'slider', 'aria-label': 'Height', 'aria-orientation': 'vertical', 'aria-valuemin': LOW, 'aria-valuemax': HIGH,
    onpointerdown: e => {
      handle.setPointerCapture(e.pointerId);
      stage.hold = true;
      grip = e.clientY - top() - stage.heightOf(height / 100);
    },
    onpointermove: e => { if (handle.hasPointerCapture(e.pointerId)) set(stage.metresAt(e.clientY - top() - grip) * 100, {live: true}); },
    onlostpointercapture: () => {
      store.commit();
      stage.hold = false;
    },
    onkeydown: e => {
      const step = {ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10, Home: -HIGH, End: HIGH}[e.key];
      if (!step) return;
      e.preventDefault();
      set(height + step);
    }
  }, text), node = h('div.chart', marks, handle);
  const top = () => viewer.canvas.getBoundingClientRect().top;
  let height = 175, grip = 0, last = '', leave = null;

  /** Follows the camera. */
  const place = () => {
    const {left, right, top: roll} = stage.paper, rows = marks.map((_, i) => stage.heightOf(1 + i / 10)), y = stage.heightOf(height / 100), key = [left, right, y, rows[0], rows[10]].map(Math.round).join();
    const flat = stage.frameName === 'body', tight = rows[0] - rows[1] < 22;
    if (key + flat === last) return;
    last = key + flat;
    node.hidden = !flat;
    node.style.setProperty('--from', `${Math.max(0, left)}px`);
    node.style.setProperty('--to', `${Math.min(viewer.canvas.clientWidth, right)}px`);
    handle.style.setProperty('--y', `${y}px`);
    marks.forEach((m, i) => {
      m.style.setProperty('--y', `${rows[i]}px`);
      m.hidden = rows[i] < roll + 26 || Math.abs(rows[i] - y) < 14 || (tight && i % 2 > 0);
    });
  };
  return {
    sync(spec) {
      height = heightOf(spec);
      text.textContent = sayHeight(height);
      handle.setAttribute('aria-valuenow', Math.round(height));
      handle.setAttribute('aria-valuetext', sayHeight(height));
      if (!leave) return;
      stage.chart = {height: height / 100};
      place();
    },
    show() {
      overlay.append(node);
      leave = viewer.each(place);
      stage.chart = {height: height / 100};
      last = '';
      place();
    },
    hide() {
      leave?.();
      leave = null;
      node.remove();
      stage.chart = null;
      stage.hold = false;
    }
  };
}

export const panel = {
  id: 'body', name: 'Body',
  create(app) {
    const {store, viewer, stage} = app, ui = controls(store);
    const heightOf = s => s.heightCm ?? Math.round(stage.subject.height * 100);
    const parts = [
      ui.slider({label: 'Height', min: LOW, max: HIGH, step: 1, get: heightOf, set: (s, v) => { s.heightCm = v; }, say: sayHeight}),
      ui.slider({
        label: 'Weight', min: -2.5, max: 3, step: .05, ends: ['Thin', 'Heavy'], get: s => s.weight ?? 0, set: (s, v) => { s.weight = v; },
        say: v => inWords([[-1.8, 'Very thin'], [-1, 'Thin'], [-.4, 'Slim'], [.6, 'Average'], [1.6, 'Heavy'], [9, 'Very heavy']], v), wide: v => 100 + v * (v > 0 ? 16 : 14)
      }),
      ui.slider({
        label: 'Muscle', min: 0, max: 1.6, step: .05, ends: ['Soft', 'Strong'], get: s => s.muscle ?? 0, set: (s, v) => { s.muscle = v; },
        say: v => inWords([[.2, 'Natural'], [.6, 'Toned'], [1.1, 'Strong'], [9, 'Very strong']], v)
      }),
      ui.slider({label: 'Age', min: 18, max: 90, step: 1, get: s => s.age ?? 30, set: (s, v) => { s.age = v; }, say: v => `${Math.round(v)} years`}),
      ui.slider({
        label: 'Woman or man', min: 0, max: 1, step: .01, ends: ['Woman', 'Man'], get: s => s.gender, set: (s, v) => { s.gender = v; },
        say: v => inWords([[.04, 'Woman'], [.45, 'More woman'], [.56, 'In between'], [.97, 'More man'], [9, 'Man']], v)
      })
    ];
    const chart = heightChart(app, heightOf);
    return {
      node: h('div.scroll', h('div.stack', parts.map(p => p.node), h('p.soft.small', 'You can also drag the red line on the paper to change the height.'))),
      sync({spec}) {
        for (const p of parts) p.sync(spec);
        chart.sync(spec);
      },
      shown() {
        if (!stage.zoomed) viewer.look('body');
        chart.show();
      },
      hidden: chart.hide
    };
  }
};

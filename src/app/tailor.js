// Where clothes are made: a top, a dress, a skirt or trousers from a few choices, its shape, its cloth and what is on it.
// The person on the stage wears each change at once; what is kept hangs under Yours in Clothes (src/tailor, src/lib/clothes.js).
import {FABRICS} from '../tailor/weaves.js';
import {HEMS, KINDS, LIMITS, NECKS, POCKETS, PRINTS, START, flowOf, nameOf, tidy} from '../tailor/design.js';
import {controls, inWords} from './controls.js';
import {h, icon} from './dom.js';
import {CLOTH} from './palette.js';

const title = word => word[0].toUpperCase() + word.slice(1);
const cm = metres => `${Math.round(metres * 100)} cm`;
const SLEEVES = [[.03, 'None'], [.12, 'Caps'], [.26, 'Short'], [.38, 'To the elbow'], [.5, 'Three quarters'], [9, 'Long']];
const FITS = [[.006, 'Tight'], [.01, 'Close'], [.018, 'Regular'], [.03, 'Loose'], [9, 'Very loose']];
const LENGTHS = {
  top: [[.72, 'Over the hips'], [.86, 'To the hips'], [.94, 'To the waist'], [9, 'Cropped']],
  dress: [[.14, 'To the floor'], [.3, 'To the ankle'], [.44, 'Below the knee'], [.56, 'To the knee'], [9, 'Short']],
  skirt: [[.14, 'To the floor'], [.3, 'To the ankle'], [.44, 'Below the knee'], [.56, 'To the knee'], [9, 'Short']],
  trousers: [[.14, 'Long'], [.3, 'To the ankle'], [.44, 'Below the knee'], [.56, 'To the knee'], [9, 'Shorts']]
};

/** A small picture of whoever is on the stage, for the wardrobe. */
async function pictureOf(app) {
  try {
    for await (const bitmap of app.portraits.frames(app.viewer.human, {count: 1, width: 240, height: 300, view: 'body', paper: null})) {
      const canvas = h('canvas', {width: bitmap.width, height: bitmap.height});
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      return canvas.toDataURL('image/webp', .82);
    }
  } catch { /* it hangs there without a picture */ }
  return null;
}

/** app: the App; back(): leaves the room. Returns {node, open(design or nothing), close()}. */
export function tailorRoom(app, {back}) {
  let design = tidy(START.top), worn = null, timer = 0, job = 0, kept = null;
  // The controls are made for the person on the stage; here they change the design, and the person puts it on.
  const draft = {
    edit(change, {live = false} = {}) { const next = structuredClone(design); change(next); design = tidy(next); draw(); wear(live ? 500 : 80); },
    commit() { wear(80); }
  };
  const ui = controls(draft), set = (key, value) => draft.edit(d => { d[key] = value; }), parts = [];
  const add = (control, shows = () => true) => { parts.push({...control, shows}); return control.node; };
  const range = (key, label, {ends, say, step = .005, limits = LIMITS[key], shows} = {}) => add(ui.slider({label, min: limits[0], max: limits[1], step, ends, get: d => d[key], set: (d, v) => { d[key] = v; }, say: say ?? (v => cm(v))}), shows);
  const pick = (key, label, options, shows) => add(ui.choice({label, options, get: d => d[key], choose: value => set(key, value)}), shows);
  const colour = (key, label, shows) => add(ui.swatches({label, colors: CLOTH, get: d => d.colors[key], set: (d, v) => { if (v) d.colors[key] = v; }}), shows);
  const flag = (key, label, hint, shows) => add(ui.toggle({label, hint, get: d => d[key], set: on => set(key, on)}), shows);
  const upper = d => d.kind === 'top' || d.kind === 'dress', hangs = d => d.kind !== 'trousers', edged = d => d.neckEdge || d.sleeveEdge || d.hemEdge || d.stripe || d.buttons || d.belt || d.fabric === 'denim';

  const kinds = add(ui.choice({label: 'What to make', hideLabel: true, options: Object.entries(KINDS).map(([id, k]) => [id, k.name]), get: d => d.kind, choose: kind => {
    const {fabric, colors, print, size} = design;
    design = tidy({...START[kind], ...(kind === design.kind ? design : {fabric: kind === 'trousers' ? START.trousers.fabric : fabric, colors: {...START[kind].colors, cloth: colors.cloth}, print, size})});
    draw();
    wear(80);
  }}));
  // The length of a garment is where its hem is above the floor: the slider runs the other way, from short to long.
  const length = add(ui.slider({
    label: 'Length', min: 0, max: 1, step: .01, ends: ['Short', 'Long'], get: d => (HEMS[d.kind][1] - d.hem) / (HEMS[d.kind][1] - HEMS[d.kind][0]),
    set: (d, v) => { d.hem = HEMS[d.kind][1] - v * (HEMS[d.kind][1] - HEMS[d.kind][0]); }, say: (v, d) => inWords(LENGTHS[d.kind], d.hem)
  }));
  const shape = ui.fold('Shape', [
    length,
    range('ease', 'Fit', {ends: ['Tight', 'Loose'], step: .001, say: v => inWords(FITS, v)}),
    pick('neck', 'Neck', NECKS.map(n => [n, n === 'v' ? 'V' : title(n)]), upper),
    range('deep', 'How deep', {shows: d => upper(d) && ['v', 'scoop', 'square'].includes(d.neck)}),
    range('wide', 'How wide', {shows: d => upper(d) && ['v', 'scoop', 'square'].includes(d.neck)}),
    range('sleeve', 'Sleeves', {ends: ['None', 'Long'], step: .01, say: v => inWords(SLEEVES, v), shows: upper}),
    range('cuff', 'Sleeve ends', {ends: ['Close', 'Wide'], say: v => (v < .015 ? 'Close' : v < .04 ? 'Open' : 'Wide'), shows: d => upper(d) && d.sleeve >= .03}),
    range('flare', 'Flare', {ends: ['Straight', 'Wide'], step: .01, say: v => (v < .03 ? 'Straight' : v < .15 ? 'A little' : v < .3 ? 'Flared' : 'Wide'), shows: hangs}),
    range('folds', 'Folds', {step: 1, say: v => (v ? String(v) : 'None'), shows: d => hangs(d) && !d.pleats}),
    range('pleats', 'Pleats', {step: 2, say: v => (v ? String(v) : 'None'), shows: d => d.kind === 'skirt'}),
    range('waist', 'Waist', {ends: ['Low', 'High'], say: v => (v < 1.01 ? 'Low' : v < 1.05 ? 'At the waist' : 'High'), shows: d => !upper(d) || d.belt}),
    flag('tucked', 'Tucked in', 'Worn under trousers and skirts', d => d.kind === 'top')
  ], true);
  const cloth = ui.fold('Cloth', [
    pick('fabric', 'Made of', Object.entries(FABRICS).map(([id, f]) => [id, f.name])),
    colour('cloth', 'Colour'),
    add(ui.slider({label: 'How it moves', min: 0, max: 1, step: .05, ends: ['Stiff', 'Flowing'], get: d => flowOf(d), set: (d, v) => { d.flow = v; }, say: v => (v < .25 ? 'Stiff' : v < .5 ? 'Firm' : v < .75 ? 'Soft' : 'Flowing')}))
  ]);
  const words = h('input', {type: 'text', maxLength: 24, placeholder: 'A word or two', 'aria-label': 'Words on it', autocomplete: 'off', spellcheck: false, oninput: () => draft.edit(d => { d.words = words.value; }, {live: true})});
  const wordsRow = h('label.field.words', h('span', 'Words on it'), words);
  parts.push({node: wordsRow, sync: d => { if (document.activeElement !== words) words.value = d.words; }, shows: upper});
  const details = ui.fold('Details', [
    pick('print', 'Print', PRINTS.map(p => [p, title(p)])),
    range('size', 'Size of the print', {step: .002, shows: d => d.print !== 'none'}),
    colour('print', 'Colour of the print', d => d.print !== 'none' || d.words),
    wordsRow,
    pick('wordsAt', 'Where', [['chest', 'On the chest'], ['back', 'On the back']], d => upper(d) && d.words),
    range('neckEdge', 'Edge at the neck', {say: v => (v ? cm(v) : 'None'), step: .002, shows: upper}),
    range('sleeveEdge', 'Cuffs', {say: v => (v ? cm(v) : 'None'), step: .002, shows: d => upper(d) && d.sleeve >= .03}),
    range('hemEdge', 'Edge at the hem', {say: v => (v ? cm(v) : 'None'), step: .002}),
    range('stripe', 'Stripe down the side', {say: v => (v ? cm(v) : 'None'), step: .002, shows: d => d.kind === 'trousers' || (upper(d) && d.sleeve >= .03)}),
    range('buttons', 'Buttons', {step: 1, say: v => (v ? String(v) : 'None'), shows: upper}),
    flag('belt', 'A belt', null, d => d.kind !== 'top'),
    flag('seams', 'Stitches show', null),
    colour('trim', 'Colour of edges, buttons and belt', edged)
  ]);
  // Pockets differ from kind to kind: one row of choices for each.
  const pocketRows = Object.fromEntries(Object.entries(POCKETS).map(([kind, list]) => [kind, pick('pockets', 'Pockets', list.map(p => [p, title(p)]), d => d.kind === kind)]));
  details.querySelector('.stack').append(...Object.values(pocketRows));

  const name = h('input', {type: 'text', maxLength: 40, 'aria-label': 'Its name', autocomplete: 'off', oninput: () => { design = tidy({...design, name: name.value}); wear(900); }});
  const told = h('p.small', {role: 'status'}), tell = (text, wrong = false) => { told.textContent = text; told.classList.toggle('wrong', wrong); };
  const keep = h('button.button.solid', {type: 'button', onclick: () => keepIt()}, icon('check'), h('span', 'Keep it'));
  const remove = h('button.link', {type: 'button', hidden: true, onclick: async () => {
    const {name: called} = kept;
    await app.dropClothes(kept.id);
    kept = null;
    draw();
    tell(`“${called}” is off this device. They still wear it until they change.`);
  }}, 'Remove it from Yours');
  const top = h('div.top', h('div.row.back', h('button.link', {type: 'button', onclick: () => back()}, '‹ All clothes'), h('h3', 'Make clothes')),
    h('p.soft.small.lead', 'Choose what to make, then its shape, its cloth and what is on it. They put on every change. Loose cloth swings and folds when they move.'), kinds);
  const scroll = h('div.scroll', shape, cloth, details), foot = h('div.foot', h('label.field.words', h('span', 'Name'), name), h('div.row.wrap.acts', keep, remove), told);
  const node = h('div.tailor', top, scroll, foot);

  function draw() {
    for (const part of parts) { part.node.hidden = !part.shows(design); part.sync(design); }
    name.placeholder = nameOf({...design, name: ''});
    if (document.activeElement !== name) name.value = design.name;
    const same = kept && JSON.stringify(kept.design) === JSON.stringify(design);
    keep.querySelector('span').textContent = same ? 'Kept' : kept ? 'Keep as new' : 'Keep it';
    keep.disabled = Boolean(same);
    remove.hidden = !same;
  }

  /** They put it on, a moment after the last change. */
  function wear(wait) {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const mine = ++job;
      tell('Cutting the cloth…');
      try {
        const item = app.tryOn(design, worn);
        worn = item.id;
        kept = app.keeps(item.id) ? item : null;
        draw();
        await app.drawing;
        if (mine !== job) return;
        app.relink(); // a link that is copied now has this garment in it
        tell('');
      } catch (error) {
        console.error(error);
        if (mine === job) tell('This could not be made. Change something and it is tried again.', true);
      }
    }, wait);
  }

  async function keepIt() {
    keep.disabled = true;
    clearTimeout(timer);
    try {
      worn = app.tryOn(design, worn).id; // what is kept is what is seen
      job++;
      await app.drawing;
      app.store.commit();
      kept = await app.keepClothes(design, await pictureOf(app));
      tell(`“${kept.name}” hangs under Yours in Clothes, on this device.`);
    } catch (error) {
      console.error(error);
      tell('It could not be kept.', true);
    }
    draw();
  }

  return {
    node,
    /** from: the entry of a garment to go on from (lib/clothes.js), or nothing for a new one. */
    open(from = null) {
      const on = from ?? app.catalogues.wear.find(i => i.own && app.store.state.spec.wear.some(w => w.id === i.id));
      design = tidy(on?.design ?? START.top);
      worn = on && app.store.state.spec.wear.some(w => w.id === on.id) ? on.id : null;
      kept = on && app.keeps(on.id) ? on : null;
      tell('');
      draw();
      wear(0);
    },
    close() {
      clearTimeout(timer);
      job++;
      app.store.commit();
    }
  };
}

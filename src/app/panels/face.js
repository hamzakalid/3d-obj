// Face: mood, skin, eyes and make-up, and the shape. Skin, hair and ancestry are set apart from each other.
import {SKIN_TONES} from '../../engine/tones.js';
import {ANCESTRIES} from '../character.js';
import {controls, inWords} from '../controls.js';
import {h} from '../dom.js';
import {EXPRESSIONS, EYES, LIPS, SHADOW} from '../palette.js';
import {newSeed} from '../reader.js';
import {grooming} from './hair.js';

const ANCESTRY = {middle_eastern: 'Middle Eastern', asian: 'Asian', white: 'White', black: 'Black'};
const percent = v => `${Math.round(v * 100)}%`;

export const panel = {
  id: 'face', name: 'Face',
  create({store, viewer, stage, catalogues: {hair}}) {
    const ui = controls(store), {worn, wear} = grooming(hair), {expressions} = viewer.human.model;
    const skin = (name, label, steps) => ui.slider({
      label, min: 0, max: 1, step: .05, get: s => s.skin?.[name] ?? 0, set: (s, v) => { s.skin = {...s.skin, [name]: v}; }, say: v => inWords(steps, v)
    });
    const paint = (name, options) => ui.swatches({get: s => s.skin?.[name], set: (s, v) => { s.skin = {...s.skin, [name]: v}; }, ...options});

    const strongest = s => Object.entries(s.expression ?? {}).sort((a, b) => b[1] - a[1])[0];
    const mood = ui.choice({
      label: 'Mood', options: EXPRESSIONS.filter(([id]) => !id || expressions.has(id)).map(([id, name]) => [id ?? '', name]), get: s => strongest(s)?.[0] ?? '',
      choose: id => store.edit(s => { s.expression = id ? {[id]: strongest(s)?.[1] ?? .7} : {}; })
    });
    const strength = ui.slider({
      label: 'How strongly', min: .1, max: 1.2, step: .05, get: s => strongest(s)?.[1] ?? .7, say: v => inWords([[.35, 'A hint'], [.65, 'A little'], [.95, 'Clearly'], [9, 'Very']], v),
      set: (s, v) => { const top = strongest(s); if (top) s.expression = {[top[0]]: v}; }
    });
    const another = ui.button('Try another face', () => store.edit(s => { s.seed = newSeed(); }), 'face');

    const lashes = hair.filter(i => i.kind === 'lashes');
    const looks = {
      skin: [
        paint('color', {label: 'Skin colour', colors: SKIN_TONES}),
        skin('freckles', 'Freckles', [[.05, 'None'], [.4, 'A few'], [.75, 'Many'], [9, 'Covered']]),
        skin('blemishes', 'Spots', [[.05, 'None'], [.35, 'A few'], [.7, 'Some'], [9, 'Many']]),
        skin('blush', 'Red cheeks', [[.05, 'None'], [.4, 'A little'], [.75, 'Clear'], [9, 'Strong']])
      ],
      eyes: [
        ui.swatches({label: 'Eye colour', colors: EYES, mix: false, get: s => s.eyes?.color, set: (s, v) => { s.eyes = {...s.eyes, color: v}; }}),
        ui.choice({
          label: 'Eyelashes', options: [['', 'None'], ...lashes.map(i => [i.id, i.name.replace(/ lashes$/i, '')])],
          get: s => worn(s, 'lashes')?.id, choose: id => store.edit(s => wear(s, 'lashes', id))
        }),
        paint('lips', {label: 'Lipstick', nothing: 'No lipstick', colors: LIPS}),
        paint('shadow', {label: 'Eye shadow', nothing: 'No eye shadow', colors: SHADOW})
      ],
      shape: [
        ui.slider({
          label: 'Features', min: 0, max: 2.2, step: .05, ends: ['Plain', 'Striking'], get: s => s.features ?? 1, set: (s, v) => { s.features = v; },
          say: v => inWords([[.4, 'Very plain'], [.8, 'Plain'], [1.25, 'Natural'], [1.7, 'Strong'], [9, 'Very strong']], v)
        }),
        ui.slider({
          label: 'Evenness', min: 0, max: 1, step: .02, ends: ['Even', 'Crooked'], get: s => s.uneven ?? .3, set: (s, v) => { s.uneven = v; },
          say: v => inWords([[.1, 'Even'], [.45, 'Natural'], [.75, 'Uneven'], [9, 'Crooked']], v)
        })
      ],
      ancestry: ANCESTRIES.map(name => ui.slider({
        label: ANCESTRY[name], min: 0, max: 1, step: .01, get: s => share(s, name), say: percent,
        // The others keep their proportions and share what is left.
        set: (s, v) => {
          const others = ANCESTRIES.filter(a => a !== name), rest = others.reduce((sum, a) => sum + share(s, a), 0);
          const next = Object.fromEntries(others.map(a => [a, rest ? share(s, a) / rest * (1 - v) : (1 - v) / 3]));
          s.ancestry = Object.fromEntries(Object.entries({...next, [name]: v}).filter(([, w]) => w > .004));
        }
      }))
    };
    const share = (s, name) => {
      const total = ANCESTRIES.reduce((sum, a) => sum + (s.ancestry?.[a] ?? 0), 0);
      return total ? (s.ancestry[name] ?? 0) / total : .25;
    };
    const nodes = list => list.map(p => p.node), folds = {
      skin: ui.fold('Skin', nodes(looks.skin), true), eyes: ui.fold('Eyes and make-up', nodes(looks.eyes)), shape: ui.fold('Shape of the face', nodes(looks.shape)),
      ancestry: ui.fold('Origin', [h('p.soft.small', 'Shapes the bones of the face, and nothing else. Skin and hair have their own colours.'), ...nodes(looks.ancestry)])
    };
    const all = [mood, strength, ...Object.values(looks).flat()];
    return {
      node: h('div.scroll', h('div.stack', mood.node, strength.node, another), h('div.folds', Object.values(folds))),
      sync({spec}) {
        for (const p of all) p.sync(spec);
        strength.node.hidden = !strongest(spec);
      },
      shown() { if (!stage.zoomed) viewer.look('face'); },
      /** {part}: 'eyes' or 'face'. */
      focus({part}) {
        const fold = folds[part === 'eyes' ? 'eyes' : 'skin'];
        fold.open = true;
        if (part === 'eyes') fold.scrollIntoView({block: 'start'});
      }
    };
  }
};

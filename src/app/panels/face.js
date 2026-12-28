// Face: its shape part by part, what it feels, skin and make-up, and all directions of Google's model.
// Skin, hair and ancestry are set apart from each other. The names and the library are in ../faces.js.
import {linesAt, SKIN_TONES} from '../../engine/tones.js';
import {ANCESTRIES, taken} from '../character.js';
import {controls, inWords} from '../controls.js';
import {h} from '../dom.js';
import {skinColor, toneOf} from '../../parse/colors.js';
import {amountOf, feelingIn, FEELINGS, GOOGLE, GOOGLE_MOST, LOOK, MAIN, MOODS, MUSCLES, put, putAmount, putFeeling, putShape, REGIONS, shapeIn, SHAPES, shuffle, smooth, TRAITS} from '../faces.js';
import {EYES, LIPS, SHADOW} from '../palette.js';
import {fit, newSeed} from '../reader.js';
import {grooming} from './hair.js';

const ANCESTRY = {middle_eastern: 'Middle Eastern', asian: 'Asian', white: 'White', black: 'Black'};
const FILES = {head: 'google_head', mouth: 'google_mouth', right_eye: 'google_eyes', left_eye: 'google_eyes', teeth: 'google_inside', tongue: 'google_inside', eyeballs: 'google_inside'};
const HINTS = {ears: 'Long hair and hats hide the ears.', mouth: 'The teeth show when the mouth is open: choose a feeling such as Laughing.'};
const PAGE = 10; // of Google's directions at once
const UNDERTONE = 2.5; // the undertone at the ends of its slider, in skinColor's measure
const percent = v => `${Math.round(v * 100)}%`;
const some = weights => Object.values(weights ?? {}).some(Boolean);

/** A value on a line with a word at each end: “Wide 40”. */
const towards = ([less, more]) => v => (Math.abs(v) < .005 ? 'Natural' : `${v < 0 ? less : more} ${Math.round(Math.abs(v) * 100)}`);

export const panel = {
  id: 'face', name: 'Face',
  create({store, viewer, stage, library, thumb, catalogues: {hair}}) {
    const ui = controls(store), {worn, wear} = grooming(hair), {expressions} = viewer.human.model;
    let tab = 'shape', region = 'main', group = GOOGLE[0], page = 0, apart = false;
    const nodes = list => list.map(p => p.node);
    /** A slider for one number of a part of the person, such as sculpt. */
    const weight = (part, name, label, {ends, min = 0, max = 1, step = .05, say}) => ui.slider({
      label, min, max, step, ends, get: s => s[part]?.[name] ?? 0, set: (s, v) => put(s, part, name, v), say: say ?? (ends ? towards(ends) : v => (v ? percent(v) : 'Off'))
    });

    // Shape: a library and sliders for each part of the face
    const share = (s, name) => {
      const total = ANCESTRIES.reduce((sum, a) => sum + (s.ancestry?.[a] ?? 0), 0);
      return total ? (s.ancestry[name] ?? 0) / total : .25;
    };
    const whole = [
      ui.slider({
        label: 'Features', min: 0, max: 2.2, step: .05, ends: ['Plain', 'Striking'], get: s => s.features ?? 1, set: (s, v) => { s.features = v; },
        say: v => inWords([[.4, 'Very plain'], [.8, 'Plain'], [1.25, 'Natural'], [1.7, 'Strong'], [9, 'Very strong']], v)
      }),
      ui.slider({
        label: 'Evenness', min: 0, max: 1, step: .02, ends: ['Even', 'Crooked'], get: s => s.uneven ?? .3, set: (s, v) => { s.uneven = v; },
        say: v => inWords([[.1, 'Even'], [.45, 'Natural'], [.75, 'Uneven'], [9, 'Crooked']], v)
      })
    ];
    const origin = ANCESTRIES.map(name => ui.slider({
      label: ANCESTRY[name], min: 0, max: 1, step: .01, get: s => share(s, name), say: percent,
      // The others keep their proportions and share what is left.
      set: (s, v) => {
        const others = ANCESTRIES.filter(a => a !== name), rest = others.reduce((sum, a) => sum + share(s, a), 0);
        const next = Object.fromEntries(others.map(a => [a, rest ? share(s, a) / rest * (1 - v) : (1 - v) / 3]));
        s.ancestry = Object.fromEntries(Object.entries({...next, [name]: v}).filter(([, w]) => w > .004));
      }
    }));
    const lashes = hair.filter(i => i.kind === 'lashes');
    const eyes = [
      ui.swatches({label: 'Eye colour', colors: EYES, mix: false, get: s => s.eyes?.color, set: (s, v) => { s.eyes = {...s.eyes, color: v}; }}),
      weight('eyes', 'white', 'Whites of the eyes', {ends: ['Tired', 'Bright'], min: -1}),
      ui.choice({
        label: 'Eyelashes', options: [['', 'None'], ...lashes.map(i => [i.id, i.name.replace(/ lashes$/i, '')])],
        get: s => worn(s, 'lashes')?.id, choose: id => store.edit(s => wear(s, 'lashes', id))
      })
    ];
    const views = Object.fromEntries(REGIONS.map(({id, name, traits}) => {
      const library = ui.gallery({label: `${name}: shapes`, nothing: {name: 'Natural', thumb: thumb('shape', `${id}-natural`)}, get: s => shapeIn(s, id), choose: shape => store.edit(s => putShape(s, id, shape))});
      library.fill(SHAPES[id].map(([shape, name]) => ({id: shape, name, thumb: thumb('shape', `${id}-${shape}`)})));
      const sliders = traits.map(([trait, label, less, more]) => weight('sculpt', trait, label, {ends: [less || 'None', more], min: TRAITS[trait][0]}));
      const back = ui.button('Back to natural', () => store.edit(s => smooth(s, id))), own = id === 'eyes' ? eyes : id === 'face' ? [...whole, ...origin] : [];
      const node = h('div.stack', library.node, id === 'eyes' && nodes(eyes), h('div.row.between.wrap', h('h3', 'Fine-tune'), h('div.row', ui.button('Shuffle', () => store.edit(s => shuffle(s, id))), back)),
        HINTS[id] && h('p.soft.small', HINTS[id]), nodes(sliders),
        id === 'face' && h('div.folds', ui.fold('The whole face', nodes(whole)), ui.fold('Origin', [h('p.soft.small', 'Shapes the bones of the face, and nothing else. “Make it all fit” under Main gives colours and a nose that go with it.'), nodes(origin)])));
      return [id, {node, sync(spec) {
        for (const p of [library, ...sliders, ...own]) p.sync(spec);
        back.disabled = !traits.some(([trait]) => spec.sculpt?.[trait]);
      }}];
    }));
    // The sliders that do most, for the whole face on one page
    const mains = MAIN.map(({name, sliders}) => [name, sliders.map(([label, less, more, mix]) => ui.slider({
      label, min: -1, max: 1, step: .05, ends: [less, more], get: s => amountOf(s, mix), set: (s, v) => putAmount(s, mix, v), say: towards([less, more])
    }))]);
    const intro = h('p.soft.small'), others = [ui.button('Make it all fit', () => store.edit(s => fit(s)), 'face'), ui.button('Try another face', () => store.edit(s => { s.seed = newSeed(); }))];
    views.main = {
      node: h('div.stack', intro, h('div.row.wrap', others, ui.button('Shuffle every part', () => store.edit(s => shuffle(s, null)))),
        mains.map(([name, sliders]) => [h('h3', name), nodes(sliders)])),
      sync(spec) {
        const own = taken(spec);
        intro.textContent = own ? 'This face comes from a photo. The sliders change it from there.' : '“Make it all fit” finds skin, lips, eyes and a nose that go together and with the origin. Every press finds others.';
        for (const button of others) button.hidden = own; // they would put somebody else's in its place
        for (const p of mains.flatMap(([, sliders]) => sliders)) p.sync(spec);
      }
    };
    const regions = ui.choice({label: 'Part of the face', hideLabel: true, options: [['main', 'Main'], ...REGIONS.map(r => [r.id, r.name])], get: () => region, choose: id => showRegion(id)});

    // Feeling: a library, and below it the eyes, the head, every muscle and every mood by itself
    const feelings = ui.gallery({
      label: 'Feeling', nothing: {name: 'Neutral', thumb: thumb('mood', 'neutral')}, get: s => { const now = feelingIn(s); return now && now.id; },
      choose: id => store.edit(s => putFeeling(s, id)) // at full strength, as its picture shows it
    });
    feelings.fill(FEELINGS.map(({id, name}) => ({id, name, thumb: thumb('mood', id)})));
    const strength = ui.slider({
      label: 'How strongly', min: .1, max: 1.2, step: .05, get: s => feelingIn(s)?.by ?? 1, say: v => inWords([[.35, 'A hint'], [.65, 'A little'], [.95, 'Clearly'], [9, 'Very']], v),
      set: (s, v) => { const {id} = feelingIn(s) ?? {}; if (id) putFeeling(s, id, v); }
    });
    const look = LOOK.map(([name, label, ...ends]) => weight('look', name, label, {ends, min: -1, say: v => (Math.abs(v) < .005 ? 'Straight' : towards(ends)(v))}));
    const mix = MOODS.filter(([name]) => expressions.has(name)).map(([name, label]) => weight('expression', name, label, {max: 1.2}));
    /** One slider for the muscles of some sides of the face: they all pull alike. */
    const muscle = (label, ends, sides) => {
      const up = sides.flatMap(s => s.up), down = sides.flatMap(s => s.down ?? []), mean = (s, names) => names.reduce((sum, n) => sum + (s.muscles?.[n] ?? 0), 0) / (names.length || 1);
      return ui.slider({
        label, ends, min: down.length ? -1 : 0, max: 1, step: .05, get: s => mean(s, up) - mean(s, down), say: v => (Math.abs(v) < .005 ? 'Relaxed' : ends ? towards(ends)(v) : percent(v)),
        set: (s, v) => { for (const n of up) put(s, 'muscles', n, Math.max(0, v)); for (const n of down) put(s, 'muscles', n, Math.max(0, -v)); }
      });
    };
    const muscles = {always: [], once: [], twice: []}; // once: for both sides together; twice: for each on its own
    const muscleFolds = MUSCLES.map(({name, items}) => ui.fold(name, items.flatMap(({label, ends, all, left, right, apart: only}) => {
      const add = (kind, ...sliders) => { muscles[kind].push(...sliders); return nodes(sliders); };
      if (all) return add('always', muscle(label, ends, [all]));
      return [...only ? [] : add('once', muscle(label, ends, [left, right])), ...add('twice', muscle(`${label}, on the left`, ends, [right]), muscle(`${label}, on the right`, ends, [left]))];
    })));
    const halves = ui.toggle({label: 'Left and right on their own', hint: 'Left and right as you see them from the front', get: () => apart, set: on => { apart = on; sync(store.state); }});
    const relax = ui.button('Relax the face', () => store.edit(s => putFeeling(s, null)));
    const feeling = {
      node: h('div.stack', feelings.node, strength.node, relax, h('div.folds', ui.fold('Eyes and head', nodes(look), true),
        ui.fold('Muscles of the face', [h('p.soft.small', 'The 68 muscles that Google’s model can pull. They go on top of any feeling.'), halves.node, h('div.folds.inner', muscleFolds)]),
        ui.fold('Mix feelings', nodes(mix)))),
      sync(spec) {
        const now = feelingIn(spec);
        for (const p of [feelings, strength, halves, ...look, ...mix, ...Object.values(muscles).flat()]) p.sync(spec);
        for (const p of muscles.once) p.node.hidden = apart;
        for (const p of muscles.twice) p.node.hidden = !apart;
        strength.node.hidden = !now?.id;
        relax.disabled = now?.id === null;
      }
    };

    // Skin and make-up
    const skin = (name, label, steps, usual = 0) => ui.slider({
      label, min: 0, max: 1, step: .05, get: s => s.skin?.[name] ?? usual, set: (s, v) => { s.skin = {...s.skin, [name]: v}; }, say: v => inWords(steps, v)
    });
    const either = (name, label, ...ends) => ui.slider({
      label, min: -1, max: 1, step: .05, ends, get: s => s.skin?.[name] ?? 0, set: (s, v) => { s.skin = {...s.skin, [name]: v}; }, say: towards(ends)
    });
    /** Lightness and undertone: each moves the skin's colour among natural ones and leaves the other. */
    const tone = (label, ends, min, max, get, change, say) => ui.slider({
      label, min, max, step: .05, ends, say, get: s => get(toneOf(s.skin?.color ?? SKIN_TONES[4].color)),
      set: (s, v) => { const now = {...toneOf(s.skin?.color ?? SKIN_TONES[4].color), ...change(v)}; s.skin = {...s.skin, color: skinColor(now.tone, now.undertone)}; }
    });
    const photo = ui.toggle({
      label: 'Skin from the photo', hint: 'With its marks, lips and eyebrows. It stays on this device; elsewhere the skin is painted.', get: s => !s.skin?.painted,
      set: on => store.edit(s => { if (on) delete s.skin.painted; else s.skin.painted = true; })
    });
    const AMOUNT = [[.05, 'None'], [.4, 'A little'], [.75, 'Clear'], [9, 'Strong']];
    const paint = (name, options) => ui.swatches({get: s => s.skin?.[name], set: (s, v) => { s.skin = {...s.skin, [name]: v}; }, ...options});
    const colours = [
      ['Colour', paint('color', {label: 'Skin colour', colors: SKIN_TONES}),
        tone('Lightness', ['Dark', 'Light'], 0, 9, t => 9 - t.tone, v => ({tone: 9 - v}), v => inWords([[1.5, 'Very dark'], [3.2, 'Dark'], [5, 'Brown'], [6.5, 'Medium'], [8, 'Light'], [10, 'Very light']], v)),
        tone('Undertone', ['Rosy', 'Golden'], -1, 1, t => Math.max(-1, Math.min(1, t.undertone / UNDERTONE)), v => ({undertone: v * UNDERTONE}), v => inWords([[-.6, 'Very rosy'], [-.2, 'Rosy'], [.2, 'Neutral'], [.6, 'Golden'], [9, 'Very golden']], v)),
        skin('redness', 'Redness', AMOUNT), skin('variety', 'Play of colours', [[.15, 'Even'], [.4, 'Quiet'], [.65, 'Natural'], [9, 'Lively']], .5)],
      ['Lips', paint('lips', {label: 'Lipstick', nothing: 'No lipstick', colors: LIPS}), either('lip_tone', 'Lip colour', 'Pale', 'Dark'), either('lip_rosy', 'Lip redness', 'Like the skin', 'Red'), either('lip_shine', 'Lip shine', 'Dry', 'Wet')],
      ['Eyes and nose', skin('circles', 'Dark circles', AMOUNT), paint('shadow', {label: 'Eye shadow', nothing: 'No eye shadow', colors: SHADOW}), skin('nose_red', 'Red nose', AMOUNT), skin('blush', 'Red cheeks', AMOUNT)],
      ['Surface', either('shine', 'Shine', 'Matt', 'Shiny'), either('texture', 'Pores', 'Smooth', 'Coarse'),
        ui.slider({
          label: 'Wrinkles', min: 0, max: 1, step: .05, get: s => s.skin?.wrinkles ?? linesAt(s.age ?? 30), set: (s, v) => { s.skin = {...s.skin, wrinkles: v}; },
          say: (v, s) => (s && s.skin?.wrinkles == null ? 'As the age has it' : inWords([[.05, 'None'], [.35, 'A few'], [.7, 'Clear'], [9, 'Deep']], v))
        }),
        skin('freckles', 'Freckles', [[.05, 'None'], [.4, 'A few'], [.75, 'Many'], [9, 'Covered']]), skin('blemishes', 'Spots', [[.05, 'None'], [.35, 'A few'], [.7, 'Some'], [9, 'Many']])]
    ];

    // Google: every direction of the model as it is, some at a time
    const groups = ui.choice({label: 'Kind of direction', hideLabel: true, options: GOOGLE.map(g => [g.id, g.name]), get: () => group.id, choose: id => { group = GOOGLE.find(g => g.id === id); page = 0; showPage(); }});
    const about = h('p.soft.small'), rows = h('div.stack'), where = h('span.soft.small', {'aria-live': 'polite'}), inUse = h('p.soft.small');
    const turn = by => { page += by; showPage(); }, before = ui.button('Before', () => turn(-1)), after = ui.button('Next', () => turn(1));
    const zero = ui.button('Reset', () => store.edit(s => { for (const name of group.names) put(s, 'google', name, 0); }));
    const roll = ui.button('Shuffle', () => store.edit(s => { // as heads differ in Google's own numbers: each about 1 from the middle, here a little less
      for (const name of group.names) put(s, 'google', name, Math.round((Math.random() + Math.random() + Math.random() - 1.5) * 1.4 * 100) / 100);
    }));
    let shown = [];
    function showPage() {
      const {names} = group, now = names.slice(page * PAGE, (page + 1) * PAGE), signed = v => (Math.abs(v) < .005 ? '0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`);
      shown = now.map((name, i) => weight('google', name, `${group.name} ${page * PAGE + i + 1}`, {min: -GOOGLE_MOST, max: GOOGLE_MOST, step: .1, say: signed}));
      rows.replaceChildren(...nodes(shown));
      about.textContent = group.about;
      where.textContent = `${page * PAGE + 1} to ${page * PAGE + now.length} of ${names.length}`;
      before.disabled = !page;
      after.disabled = (page + 1) * PAGE >= names.length;
      ready(FILES[group.id]);
      sync(store.state);
    }
    const google = {
      node: h('div.stack', h('p.soft.small', 'Every direction of Google’s GNM model, exactly as it comes. They have numbers instead of names: move them and see what they do.'), about,
        h('div.row.between.wrap', h('div.row', roll, zero), inUse), rows, h('div.row.between', before, where, after)),
      sync(spec) {
        const used = names => names.filter(name => spec.google?.[name]).length;
        for (const p of [groups, ...shown]) p.sync(spec);
        zero.disabled = !used(group.names);
        inUse.textContent = some(spec.google) ? `${used(Object.keys(spec.google))} in use` : '';
      }
    };

    /** Loads a pack ahead of the first slider that needs it. If that fails, the stage tells once somebody uses it. */
    const ready = file => library.face(file).catch(() => {});
    const tabs = {
      shape: {node: h('div', Object.values(views).map(v => v.node)), head: regions.node, sync(spec) { regions.sync(spec); views[region].sync(spec); }},
      feeling, skin: {node: h('div.stack', photo.node, colours.map(([name, ...parts]) => [h('h3', name), nodes(parts)])), sync(spec) {
        for (const p of [photo, ...colours.flatMap(([, ...parts]) => parts)]) p.sync(spec);
        photo.node.hidden = !taken(spec);
      }}, google: {...google, head: groups.node}
    };
    const top = ui.choice({label: 'What to change', hideLabel: true, options: [['shape', 'Shape'], ['feeling', 'Feeling'], ['skin', 'Skin'], ['google', 'Google']], get: () => tab, choose: show});
    const scroll = h('div.scroll', Object.values(tabs).map(t => t.node));
    const sync = ({spec}) => { top.sync(spec); tabs[tab].sync(spec); };
    function showRegion(id) {
      const aside = (id === 'ears') !== (region === 'ears');
      region = id;
      for (const [name, {node}] of Object.entries(views)) node.hidden = name !== id;
      if (aside && !stage.zoomed) stage.frame('face', {azimuth: id === 'ears' ? .95 : .25, seconds: .7});
      scroll.scrollTop = 0;
      sync(store.state);
    }
    function show(id) {
      tab = id;
      for (const [name, {node, head}] of Object.entries(tabs)) for (const n of [node, head]) if (n) n.hidden = name !== id;
      scroll.scrollTop = 0;
      if (id === 'google') showPage();
      else sync(store.state);
    }
    for (const [name, {node}] of Object.entries(views)) node.hidden = name !== region;
    show(tab);
    return {
      node: h('div.features', h('div.top', top.node, regions.node, groups.node), scroll), sync,
      shown() {
        if (!stage.zoomed) viewer.look('face');
        ready('sculpt');
      },
      /** {part}: 'eyes' or 'face'. */
      focus({part}) {
        show('shape');
        showRegion(part === 'eyes' ? 'eyes' : 'main');
      }
    };
  }
};

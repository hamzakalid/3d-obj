// The edit panel: Body, Face, Skin and eyes, Hair, Clothes, Mood and motion.
import {SKIN_TONES} from '../engine/tones.js';
import {nearestHair, STRAND_STYLES, supported} from '../engine/strand-styles.js';
import {ANCESTRIES} from './character.js';
import {searchItems} from './controls.js';
import {h, icon} from './dom.js';
import {CLOTH, EXPRESSIONS, EYES, HAIR, LIPS, SHADOW} from './palette.js';
import {putOn, SLOTS, takeOff} from './wardrobe.js';

const words = (steps, value) => steps.find(([below]) => value < below)?.[1] ?? steps.at(-1)[1];
const percent = v => `${Math.round(v * 100)}%`;
const feet = cm => { const inches = Math.round(cm / 2.54); return `${Math.floor(inches / 12)}′ ${inches % 12}″`; };
const all = parts => ({nodes: parts.map(p => p.node ?? p), sync: spec => parts.forEach(p => p.sync?.(spec))});

function bodyPanel({ui, viewer}) {
  return all([
    ui.slider({
      label: 'Gender', min: 0, max: 1, step: .01, ends: ['Female', 'Male'], get: s => s.gender, set: (s, v) => { s.gender = v; },
      say: v => v < .04 ? 'Female' : v > .96 ? 'Male' : v < .45 ? `${percent(1 - v)} female` : v > .55 ? `${percent(v)} male` : 'In between'
    }),
    ui.slider({label: 'Age', min: 18, max: 90, step: 1, get: s => s.age ?? 30, set: (s, v) => { s.age = v; }, say: v => `${Math.round(v)} years`}),
    ui.slider({
      label: 'Height', min: 140, max: 210, step: 1, get: s => s.heightCm ?? Math.round(viewer.stage.subject.height * 100),
      set: (s, v) => { s.heightCm = v; }, say: v => `${Math.round(v)} cm, ${feet(v)}`
    }),
    ui.slider({
      label: 'Weight', min: -2.5, max: 3, step: .05, ends: ['Thin', 'Heavy'], get: s => s.weight ?? 0, set: (s, v) => { s.weight = v; },
      say: v => words([[-1.8, 'Very thin'], [-1, 'Thin'], [-.4, 'Slim'], [.6, 'Average'], [1.6, 'Heavy'], [9, 'Very heavy']], v)
    }),
    ui.slider({
      label: 'Muscle', min: 0, max: 1.6, step: .05, ends: ['Soft', 'Strong'], get: s => s.muscle ?? 0, set: (s, v) => { s.muscle = v; },
      say: v => words([[.2, 'Natural'], [.6, 'Toned'], [1.1, 'Muscular'], [9, 'Very muscular']], v)
    })
  ]);
}

const ANCESTRY_NAMES = {middle_eastern: 'Middle Eastern', asian: 'Asian', white: 'White', black: 'Black'};

function facePanel({ui, store}) {
  const share = (s, name) => {
    const total = ANCESTRIES.reduce((sum, a) => sum + (s.ancestry?.[a] ?? 0), 0);
    return total ? (s.ancestry[name] ?? 0) / total : .25;
  };
  return all([
    h('p.hint', 'Shapes the bones and features of the face. Skin and hair colour are set on their own.'),
    ...ANCESTRIES.map(name => ui.slider({
      label: ANCESTRY_NAMES[name], min: 0, max: 1, step: .01, get: s => share(s, name),
      // The others keep their proportions and share what is left.
      set: (s, v) => {
        const others = ANCESTRIES.filter(a => a !== name), rest = others.reduce((sum, a) => sum + share(s, a), 0);
        const next = Object.fromEntries(others.map(a => [a, rest ? share(s, a) / rest * (1 - v) : (1 - v) / 3]));
        s.ancestry = Object.fromEntries(Object.entries({...next, [name]: v}).filter(([, w]) => w > .004));
      },
      say: percent
    })),
    ui.slider({
      label: 'Features', min: 0, max: 2.2, step: .05, ends: ['Plain', 'Striking'], get: s => s.features ?? 1, set: (s, v) => { s.features = v; },
      say: v => words([[.4, 'Very plain'], [.8, 'Plain'], [1.25, 'Natural'], [1.7, 'Strong'], [9, 'Very strong']], v)
    }),
    ui.slider({
      label: 'Unevenness', min: 0, max: 1, step: .02, ends: ['Even', 'Crooked'], get: s => s.uneven ?? .3, set: (s, v) => { s.uneven = v; },
      say: v => words([[.1, 'Even'], [.45, 'Natural'], [.75, 'Uneven'], [9, 'Crooked']], v)
    }),
    ui.button('Draw a new face', () => store.edit(s => { s.seed = Math.floor(Math.random() * 2 ** 31); }), 'dice')
  ]);
}

/** Reads and changes the parts of spec.hair by kind: hair, brows, lashes, beard, moustache. */
function grooming(hair) {
  const kindOf = item => hair.find(i => i.id === item.id)?.kind;
  const worn = (s, kind) => s.hair?.find(i => kindOf(i) === kind);
  const mainColor = s => worn(s, 'hair')?.color ?? s.strands?.color ?? worn(s, 'brows')?.color;
  const wear = (s, kind, id) => {
    const color = worn(s, kind)?.color ?? (kind === 'lashes' ? '#17110f' : mainColor(s));
    s.hair = (s.hair ?? []).filter(i => kindOf(i) !== kind);
    if (id) s.hair.push(color ? {id, color} : {id});
  };
  return {kindOf, worn, mainColor, wear};
}

function skinPanel({ui, store, catalogues}) {
  const {worn, wear} = grooming(catalogues.hair), lashes = catalogues.hair.filter(i => i.kind === 'lashes');
  const amount = v => words([[.05, 'None'], [.4, 'A few'], [.75, 'Many'], [9, 'Covered']], v);
  return all([
    ui.swatches({label: 'Skin tone', colors: SKIN_TONES, get: s => s.skin?.color, set: (s, v) => { (s.skin ??= {}).color = v; }}),
    ui.slider({label: 'Freckles', min: 0, max: 1, step: .05, get: s => s.skin?.freckles ?? 0, set: (s, v) => { (s.skin ??= {}).freckles = v; }, say: amount}),
    ui.slider({
      label: 'Blemishes', min: 0, max: 1, step: .05, get: s => s.skin?.blemishes ?? 0, set: (s, v) => { (s.skin ??= {}).blemishes = v; },
      say: v => words([[.03, 'None'], [.3, 'A few'], [.65, 'Some'], [9, 'Many']], v)
    }),
    ui.slider({
      label: 'Red cheeks', min: 0, max: 1, step: .05, get: s => s.skin?.blush ?? 0, set: (s, v) => { (s.skin ??= {}).blush = v; },
      say: v => words([[.05, 'None'], [.4, 'A little'], [.75, 'Clear'], [9, 'Strong']], v)
    }),
    ui.swatches({label: 'Eye colour', colors: EYES, mix: false, get: s => s.eyes?.color, set: (s, v) => { s.eyes = {...s.eyes, color: v}; }}),
    ...(lashes.length ? [ui.choice({
      label: 'Eyelashes', options: [['', 'None'], ...lashes.map(i => [i.id, i.name.replace(/ lashes$/i, '')])],
      get: s => worn(s, 'lashes')?.id ?? '', choose: id => store.edit(s => wear(s, 'lashes', id))
    })] : []),
    ui.swatches({label: 'Lipstick', none: 'No lipstick', colors: LIPS, get: s => s.skin?.lips, set: (s, v) => { (s.skin ??= {}).lips = v; }}),
    ui.swatches({label: 'Eye shadow', none: 'No eye shadow', colors: SHADOW, get: s => s.skin?.shadow, set: (s, v) => { (s.skin ??= {}).shadow = v; }})
  ]);
}

function hairPanel({ui, store, catalogues, thumb, viewer}) {
  const {hair} = catalogues, {kindOf, worn, mainColor, wear} = grooming(hair);
  const pick = (kind, label, none, wide) => {
    const g = ui.gallery({
      label, none, wide, get: s => (kind === 'hair' && s.strands ? undefined : worn(s, kind)?.id ?? null),
      choose: id => store.edit(s => { wear(s, kind, id); if (kind === 'hair') s.strands = null; })
    });
    g.fill(hair.filter(i => i.kind === kind).map(i => ({id: i.id, name: i.name, thumb: thumb('hair', i.id)})));
    return g;
  };
  const styles = hair.filter(i => i.kind === 'hair'), main = pick('hair', 'Style', 'No hair');
  let length = 'any', text = '', shown = null;
  const refill = () => {
    main.fill(searchItems(styles.filter(i => length === 'any' || i.length === length || (length === 'short' && i.length === 'buzz')), text)
      .map(i => ({id: i.id, name: i.name, thumb: thumb('hair', i.id)})), 'No style matches. Try another word or length.');
    if (shown) main.sync(shown);
  };
  const lengths = ui.choice({
    label: 'Length', options: [['any', 'Any'], ['short', 'Short'], ['medium', 'Medium'], ['long', 'Long']],
    get: () => length, choose: value => { length = value; refill(); }
  });
  const find = ui.search({label: 'Find a style', hint: 'curly, bun, bangs', onsearch: value => { text = value; refill(); }});

  const {ok, why} = supported(viewer.stage), title = {short: 'Short', medium: 'Medium', long: 'Long'};
  const set = change => store.edit(s => {
    const next = s.strands = {length: 'medium', color: mainColor(s) ?? '#15110f', ...s.strands, ...change};
    // The nearest ordinary style goes along, for browsers that cannot draw strands.
    wear(s, 'hair', nearestHair(next.style, next.length, hair)?.id);
  });
  const strand = ui.choice({
    label: 'Strand by strand', options: [['', 'Off'], ...STRAND_STYLES.map(s => [s.id, s.name])], get: s => s.strands?.style ?? '',
    choose: id => id ? set({style: id}) : store.edit(s => { s.strands = null; })
  });
  const size = ui.choice({
    label: 'Strand length', options: Object.entries(title), get: s => s.strands?.length ?? 'medium', choose: value => set({length: value})
  });
  strand.node.disabled = !ok;
  const strandParts = [
    strand, h('p.hint', ok ? 'Every strand moves on its own. A saved 3D file gets the nearest ordinary style instead.' : `${why} The styles above work everywhere.`),
    {node: size.node, sync: s => { size.sync(s); size.node.hidden = !ok || !s.strands; }}
  ];
  return all([
    ui.swatches({
      label: 'Hair colour', colors: HAIR, get: mainColor,
      // Beard and brows follow, unless they were given another colour.
      set: (s, v) => {
        const old = mainColor(s);
        for (const i of s.hair ?? []) if (kindOf(i) !== 'lashes' && (kindOf(i) === 'hair' || !i.color || i.color === old)) i.color = v;
        if (s.strands) s.strands.color = v;
      }
    }),
    lengths, find, {node: main.node, sync: s => { shown = s; main.sync(s); }}, ...strandParts,
    pick('brows', 'Eyebrows', 'No eyebrows', true),
    ui.swatches({
      label: 'Eyebrow colour', colors: HAIR.slice(0, 11), get: s => worn(s, 'brows')?.color,
      set: (s, v) => { const i = worn(s, 'brows'); if (i) i.color = v; }
    }),
    ...(hair.some(i => i.kind === 'beard') ? [pick('beard', 'Beard', 'No beard', true)] : []),
    ...(hair.some(i => i.kind === 'moustache') ? [pick('moustache', 'Moustache', 'No moustache', true)] : [])
  ]);
}

function clothesPanel({ui, store, catalogues, thumb}) {
  const {wear} = catalogues, byId = new Map(wear.map(i => [i.id, i]));
  const slots = SLOTS.filter(([, , names]) => wear.some(i => names.includes(i.slot)));
  const list = h('ul.wearing'), palette = h('datalist', {id: 'cloth-colours'}, CLOTH.map(c => h('option', {value: c.color}, c.name)));
  const drawWorn = s => {
    const focus = document.activeElement?.dataset?.keep;
    list.replaceChildren(...(s.wear ?? []).filter(w => byId.has(w.id)).map(w => {
      const item = byId.get(w.id), regions = item.regions ?? [], picture = thumb('wear', w.id);
      return h('li',
        h('span.picture', {style: picture}),
        h('div.worn', h('span', item.name), regions.length > 0 && h('div.regions', regions.map(r => {
          const id = `${w.id}/${r.name}`;
          const input = h('input', {
            type: 'color', value: w.colors?.[r.name] ?? r.color ?? '#888888', 'data-keep': id, list: 'cloth-colours',
            'aria-label': `Colour of ${item.name}: ${r.name}`,
            oninput: () => store.edit(next => {
              const own = next.wear.find(i => i.id === w.id);
              if (own) own.colors = {...own.colors, [r.name]: input.value};
            }, {live: true}),
            onchange: () => store.commit()
          });
          return h('label.region', input, h('span', r.name));
        }))),
        h('button.icon-button', {
          type: 'button', title: `Take off ${item.name}`, 'aria-label': `Take off ${item.name}`,
          onclick: () => store.edit(next => { next.wear = takeOff(next.wear, w.id, wear, next.gender); })
        }, icon('close')));
    }));
    if (focus) list.querySelector(`[data-keep="${CSS.escape(focus)}"]`)?.focus();
  };

  let slot = slots[0]?.[0], text = '', shown = null, wornKey = '';
  const inSlot = item => slots.find(([id]) => id === slot)?.[2].includes(item.slot);
  const grid = ui.gallery({
    label: 'Choose', none: 'None', get: s => s.wear?.find(w => byId.has(w.id) && inSlot(byId.get(w.id)))?.id ?? null,
    choose: id => store.edit(s => {
      if (id) s.wear = putOn(s.wear ?? [], byId.get(id), wear, s.gender);
      else for (const w of s.wear.filter(i => byId.has(i.id) && inSlot(byId.get(i.id)))) s.wear = takeOff(s.wear, w.id, wear, s.gender);
    })
  });
  const refill = () => {
    grid.node.querySelector('legend').textContent = text ? 'Found' : slots.find(([id]) => id === slot)?.[1] ?? 'Clothes';
    grid.fill(searchItems(text ? wear : wear.filter(inSlot), text).map(i => ({id: i.id, name: i.name, thumb: thumb('wear', i.id)})),
      'Nothing matches. Try another word.');
    if (shown) grid.sync(shown);
  };
  const kinds = ui.choice({label: 'Kind', options: slots.map(([id, name]) => [id, name]), get: () => slot, choose: id => { slot = id; text = find.input.value = ''; refill(); }});
  const find = ui.search({label: 'Find clothes', hint: 'coat, uniform, hijab', onsearch: value => { text = value; refill(); }});
  refill();
  return {
    nodes: [h('div.field', h('h3', 'Wearing now'), list, palette), find.node, kinds.node, grid.node],
    sync(s) {
      shown = s;
      const key = s.wear?.map(w => w.id).join();
      // While a colour is being dragged its input must stay in place.
      if (key !== wornKey || !document.activeElement?.dataset?.keep) drawWorn(s);
      wornKey = key;
      kinds.sync(s);
      grid.sync(s);
    }
  };
}

const CATEGORIES = [['all', 'All'], ['idle', 'Standing'], ['walk', 'Walking'], ['talk', 'Talking'], ['gesture', 'Gestures'], ['emotion', 'Feelings'], ['sit', 'Sitting'],
  ['dance', 'Dancing'], ['sport', 'Sport'], ['action', 'Action'], ['work', 'Work']];

function motionPanel({ui, store, viewer, catalogues, thumb}) {
  const {anim} = catalogues;
  const known = EXPRESSIONS.filter(([name]) => !name || viewer.human.model.expressions.has(name));
  const strongest = s => Object.entries(s.expression ?? {}).sort((a, b) => b[1] - a[1])[0];
  const mood = ui.choice({
    label: 'Expression', options: known.map(([id, name]) => [id ?? '', name]), get: s => strongest(s)?.[0] ?? '',
    choose: id => store.edit(s => { s.expression = id ? {[id]: strongest(s)?.[1] ?? .7} : {}; })
  });
  const strength = ui.slider({
    label: 'How strongly', min: .1, max: 1.2, step: .05, get: s => strongest(s)?.[1] ?? .7, say: percent,
    set: (s, v) => { const top = strongest(s); if (top) s.expression = {[top[0]]: v}; }
  });
  const talk = ui.toggle({label: 'Talk', hint: 'Moves the mouth, without sound', get: () => viewer.human.talking, set: on => { viewer.human.talking = on; }});
  const objects = ui.toggle({label: 'Show objects', hint: 'The chair, phone or tool a movement needs', get: s => s.props !== false,
    set: on => store.edit(s => { if (on) delete s.props; else s.props = false; })});
  const play = h('button.button', {type: 'button', onclick: () => viewer.setPlaying(!viewer.playing)});
  const drawPlay = () => play.replaceChildren(icon(viewer.playing ? 'pause' : 'play'), viewer.playing ? 'Pause' : 'Play');
  viewer.addEventListener('play', drawPlay);
  drawPlay();
  const speed = {value: 1}, speedSlider = ui.slider({
    label: 'Speed', min: .25, max: 2, step: .05, get: () => speed.value, set: () => {}, say: v => `${Number(v.toFixed(2))}×`
  });
  const range = speedSlider.node.querySelector('input');
  range.oninput = () => { speed.value = viewer.human.player.speed = Number(range.value); speedSlider.sync(); };
  range.onchange = null;

  let category = 'all', text = '', shown = null;
  const clips = ui.gallery({label: 'Movement', wide: true, get: s => s.animation, choose: id => store.edit(s => { s.animation = id; })});
  const refill = () => {
    clips.fill(searchItems(anim.filter(i => category === 'all' || i.category === category), text)
      .map(i => ({id: i.id, name: i.name, thumb: thumb('anim', i.id)})), 'No movement matches. Try another word.');
    if (shown) clips.sync(shown);
  };
  const used = CATEGORIES.filter(([id]) => id === 'all' || anim.some(i => i.category === id));
  const kinds = ui.select({label: 'Kind', options: used, onchange: value => { category = value; refill(); }});
  const find = ui.search({label: 'Find a movement', hint: 'wave, run, sit', onsearch: value => { text = value; refill(); }});
  refill();
  return all([
    mood, {node: strength.node, sync: s => { strength.node.hidden = !strongest(s); strength.sync(s); }}, talk,
    h('div.row', play), speedSlider, objects,
    h('div.pair', find.node, kinds.node),
    {node: clips.node, sync: s => { shown = s; clips.sync(s); }}
  ]);
}

/** id, short name for the tab, full title, and the view that suits it. */
export const PANELS = [
  ['body', 'Body', 'Body', 'body', bodyPanel],
  ['face', 'Face', 'Face', 'face', facePanel],
  ['skin', 'Skin', 'Skin and eyes', 'face', skinPanel],
  ['hair', 'Hair', 'Hair', 'face', hairPanel],
  ['clothes', 'Clothes', 'Clothes', 'body', clothesPanel],
  ['motion', 'Motion', 'Mood and motion', 'body', motionPanel]
];

// What each small picture shows: who is in it, what they wear, and how the camera looks at them.
// tools/thumbs.mjs draws them. A picture is drawn anew when what stands here for it changes.
import {FEELINGS, putFeeling, putShape, SHAPES} from '../src/app/faces.js';

const person = (gender, age, heightCm, weight, muscle, ancestry, skin, hair, color, wear, active) => ({
  wear, active: active ?? wear,
  spec: {
    seed: age * 7 + heightCm, gender, age, heightCm, weight, muscle, ancestry, features: .7, uneven: .1, skin: {color: skin}, eyes: {color: 'brown'},
    hair: [...hair.map(id => ({id, color})), {id: gender ? 'lashes-short' : 'lashes-natural', color: '#17110f'}], wear: []
  }
});
const w = (id, colors) => colors ? {id, colors} : {id};

/** The people who show the movements. Nothing about them follows from anything else about them. */
const WOMEN = [
  person(0, 31, 168, -.3, .3, {black: 1}, '#674a35', ['twists-short', 'brows-soft'], '#1d1512',
    [w('rb_blouse_blue'), w('rb_jeans_light'), w('sneakers_white')], [w('tshirt', {shirt: '#e0b43a'}), w('leggings'), w('shorts_gym'), w('rb_running_shoes')]),
  person(0, 62, 161, .8, .1, {white: 1}, '#e4bda7', ['bob', 'brows-soft'], '#a5a29d',
    [w('shirt_striped'), w('trousers_wool', {trousers: '#2b3a55'}), w('shoes_flat')], [w('sweatshirt', {sweatshirt: '#7a5c8a', ribbing: '#6d517c'}), w('joggers'), w('sneakers_trail')]),
  person(0, 27, 164, 0, .2, {middle_eastern: 1}, '#ca9d82', ['brows-arched'], '#2e1f17',
    [w('hijab', {hijab: '#c9a27a'}), w('rb_blouse_blue', {blouse: '#3f6f6a'}), w('skirt_maxi'), w('shoes_flat')],
    [w('hijab_short', {hijab: '#31415c'}), w('long_sleeve_shirt', {shirt: '#8fa7b8', trim: '#31415c'}), w('joggers'), w('sneakers_white')]),
  person(0, 38, 173, -.5, .3, {asian: 1}, '#d8ac94', ['ponytail', 'brows-natural'], '#17110f',
    [w('sweater', {sweater: '#b3423a'}), w('rb_jeans_indigo'), w('boots_ankle')], [w('rb_tank_sport'), w('cycling_shorts'), w('rb_running_shoes')]),
  person(0, 44, 170, 2.1, .3, {white: .5, middle_eastern: .5}, '#d8ac94', ['waves', 'brows-natural'], '#4f3524',
    [w('dress_plain', {dress: '#2f7a5e'}), w('shoes_flat')], [w('tshirt', {shirt: '#2f7a5e'}), w('leggings'), w('shorts_gym'), w('sneakers_white')]),
  person(0, 73, 156, .2, 0, {black: .6, asian: .4}, '#8a6347', ['coily-short', 'brows-thin'], '#d9d6d0',
    [w('rb_cardigan_wrap', {cardigan: '#c65b3a'}), w('rb_jeans_grey'), w('sneakers_white')], [w('rb_track_jacket'), w('rb_track_trousers'), w('sneakers_trail')]),
  person(0, 24, 176, .3, 1.1, {white: .7, black: .3}, '#bb8e72', ['cropped', 'brows-straight'], '#6d3a22',
    [w('rb_shirt_flannel'), w('trousers_cargo'), w('rb_boots_laced')], [w('tshirt_fitted', {shirt: '#f0efec'}), w('trousers_track'), w('rb_running_shoes')]),
  person(0, 21, 158, .6, .2, {asian: .5, white: .5}, '#e4bda7', ['curled-bob-bangs', 'brows-soft'], '#b4552a',
    [w('dungarees'), w('rb_sneakers_high')], [w('tshirt_ringer'), w('shorts_gym'), w('knee_socks'), w('rb_sneakers_canvas')])
];
const MEN = [
  person(1, 45, 177, .6, .3, {asian: 1}, '#ca9d82', ['short-side-part', 'brows-natural'], '#2b2726',
    [w('rb_sweater_vneck', {sweater: '#2f4a6d'}), w('rb_chinos'), w('rb_shoes_brown')], [w('tshirt', {shirt: '#d5712e'}), w('shorts_gym'), w('socks'), w('rb_running_shoes')]),
  person(1, 25, 187, -.4, .6, {middle_eastern: 1}, '#bb8e72', ['curls-short', 'short-beard', 'brows-bushy'], '#1d1512',
    [w('rb_tshirt_blue'), w('rb_jeans_dark'), w('sneakers_white')], [w('rb_tank_sport', {top: '#a32a35'}), w('rb_shorts_sport'), w('socks'), w('rb_running_shoes')]),
  person(1, 68, 174, 0, .2, {black: 1}, '#583f2c', ['buzz', 'short-beard', 'brows-natural'], '#cfccc6',
    [w('rb_polo_striped'), w('trousers_wool'), w('rb_shoes_slip_on')], [w('sweatshirt'), w('rb_track_trousers'), w('rb_sneakers_grey')]),
  person(1, 35, 171, 2.1, .5, {white: 1}, '#eeceb7', ['short-swept', 'full-beard', 'brows-thick'], '#a5562c',
    [w('shirt_denim'), w('rb_trousers_brown'), w('rb_shoes_dark_brown')], [w('tshirt', {shirt: '#3f7a48'}), w('joggers'), w('sneakers_trail')]),
  person(1, 29, 183, -.2, .9, {black: .8, white: .2}, '#79573f', ['locs-short', 'goatee', 'brows-natural'], '#1d1512',
    [w('rb_cardigan_argyle'), w('rb_chinos'), w('rb_sneakers_canvas')], [w('tshirt', {shirt: '#f0efec'}), w('trousers_track'), w('rb_running_shoes')]),
  person(1, 53, 169, .5, .2, {middle_eastern: .6, asian: .4}, '#9a7154', ['short-fringe', 'moustache', 'brows-bushy'], '#3a3532',
    [w('rb_shirt_short_sleeves'), w('rb_trousers_cord'), w('rb_shoes_suede')], [w('rb_polo'), w('shorts'), w('socks'), w('rb_sneakers_blue')]),
  person(1, 19, 176, -.9, .2, {white: 1}, '#e4bda7', ['layered', 'brows-soft'], '#c39a5f',
    [w('rb_hoodie', {hoodie: '#c4a13a'}), w('jeans_grey'), w('rb_shoes_skate')], [w('rb_hoodie', {hoodie: '#c4a13a'}), w('shorts_gym'), w('socks'), w('rb_shoes_skate')]),
  person(1, 40, 166, -.3, .4, {asian: .6, black: .4}, '#a88162', ['bun', 'circle-beard', 'brows-natural'], '#1d1512',
    [w('shirt_striped'), w('shorts'), w('sneakers_trail')], [w('long_sleeve_shirt'), w('joggers'), w('sneakers_trail')])
];

const FEMALE = /(^|-)female$/, MALE = /(^|-)male$/;
const sexOf = ({id, gender}) => gender === 'female' || FEMALE.test(id) ? 0 : gender === 'male' || MALE.test(id) ? 1 : null;
/** Who shows which movement: within each category everybody has their turn before anybody comes back. */
function casting(anim) {
  const who = new Map(), turns = new Map();
  for (const item of anim) {
    const n = turns.size * 3, turn = turns.get(item.category) ?? turns.set(item.category, {last: turns.size % 2, next: [n, n + 4]}).get(item.category);
    const sex = turn.last = sexOf(item) ?? 1 - turn.last;
    who.set(item.id, [WOMEN, MEN][sex][turn.next[sex]++ % 8]);
  }
  return who;
}

const GLAD = {happy: .9}, DROWSY = {tired: .7};
const MOVE = { // where the usual moment and side do not tell enough: {at: share of the movement, mood, yaw, tilt, aloft}
  // Their mood belongs to it
  clap: {at: .5, yaw: 0, mood: GLAD}, cheer: {mood: GLAD}, 'cheer-fist': {mood: GLAD}, 'fist-pump': {at: .2, mood: GLAD}, 'victory-jump': {mood: GLAD}, 'walk-happy': {mood: GLAD},
  angry: {mood: {angry: 1}}, cry: {at: .6, yaw: 10, mood: {sad: 1}}, shiver: {mood: {scared: .5}}, 'walk-scared': {mood: {scared: .8}}, hurt: {mood: {grimace: .7}},
  dizzy: {mood: DROWSY}, exhausted: {mood: DROWSY}, 'walk-drunk': {mood: DROWSY}, 'zombie-stand': {mood: DROWSY}, 'zombie-walk': {mood: DROWSY},
  'yawn-female': {mood: {open_wide: .6}}, 'yawn-male': {mood: {open_wide: .6}}, sing: {mood: {open_wide: .3, happy: .4}}, sleep: {yaw: 68, tilt: 32, mood: {blink: 1}},
  // Seen from where the thing in their hands is not in the way
  'open-door': {at: .5, yaw: 110}, 'knock-female': {at: .45, yaw: 120}, 'knock-male': {at: .45, yaw: 120}, 'press-button': {at: .45, yaw: 70}, point: {at: .2, yaw: 50}, push: {yaw: 10},
  shield: {at: .7, yaw: -30}, 'climb-ladder': {yaw: 110}, 'sword-swing': {at: .45, yaw: 10}, 'thumbs-up': {yaw: 0}, eat: {at: .4, yaw: -35},
  // The moment that tells it
  'look-around-male': {at: .8}, 'sit-down-female': {at: .28, yaw: 12}, kneel: {at: .8}, hammer: {at: .15}, 'chop-wood': {at: .5}, dig: {at: .7}, 'plant-seeds': {at: .45},
  harvest: {at: .45}, roll: {at: .15}, throw: {at: .22}, golf: {at: .6}, fishing: {at: .6}, fly: {aloft: true, tilt: 14}
};
const MOODS = {walk: {happy: .35}, idle: {happy: .4}, talk: {happy: .4}, gesture: {happy: .55}, emotion: {}, sit: {happy: .4}, dance: {happy: .8}, sport: {happy: .25}, action: {angry: .25}, work: {happy: .3}};
const ACTIVE = ['sport', 'action', 'dance'], RUNS = ['jog', 'run', 'sprint', 'superhero'];

const SIZE = {width: 320, height: 400};
const HEADS = [ // the two who show hair, beards, moods and light
  {...WOMEN[4].spec, age: 29, weight: -.2, heightCm: 169, seed: 12, features: .6, ancestry: {white: .3, middle_eastern: .3, asian: .2, black: .2}, skin: {color: '#c39479'}},
  {...MEN[1].spec, age: 31, weight: -.1, heightCm: 178, seed: 21, features: .6, ancestry: {white: .3, middle_eastern: .3, asian: .2, black: .2}, skin: {color: '#c39479'}}
];
const DYED = '#3b271c';
const head = (gender, more) => {
  const own = (more.hair ?? []).map(h => ({color: DYED, ...h}));
  return {...HEADS[gender], wear: [w('tshirt', {shirt: '#e9ebea'})], expression: {happy: .3}, ...more, hair: own};
};

function wear(item) {
  const spec = {
    seed: 3, variety: 0, gender: item.gender === 'male' ? 1 : item.gender === 'female' ? 0 : .8, age: 25, weight: -.3, features: 0, uneven: 0, ancestry: {}, skin: {color: '#b0a69c'},
    eyes: {color: 'brown'}, expression: {}, hair: [], wear: [{id: item.id}]
  };
  const view = {
    shoes: {yaw: 52, tilt: 24, fill: .84}, head: {yaw: 26, tilt: 6}, face: {yaw: 24, tilt: 4}, scarf: {yaw: 20, tilt: 5}, socks: {yaw: 60, tilt: 10}, hands: {yaw: 60, tilt: 0}, neck: {yaw: 10}
  }[item.slot] ?? {yaw: 14, tilt: 4};
  return {spec, alone: true, ground: item.slot === 'shoes', together: ['shoes', 'socks'].includes(item.slot), settle: 0, frame: ['clothes', view]};
}

function hair(item, {hair}) {
  const {id, kind} = item, other = name => hair.some(i => i.id === name) ? [{id: name}] : [];
  if (kind === 'hair') {
    const gender = item.gender === 'male' || item.gender === 'any' && ['buzz', 'short'].includes(item.length) ? 1 : 0;
    const spec = head(gender, {hair: [{id}, ...other(gender ? 'brows-natural' : 'brows-soft'), ...other(gender ? 'lashes-short' : 'lashes-natural')]});
    return {spec, clip: 'relaxed-stand', frame: ['head', {hair: id, yaw: 28, up: .06}]};
  }
  const gender = item.gender === 'female' || kind === 'lashes' && item.gender !== 'male' ? 0 : 1;
  const rest = [...kind === 'brows' ? [] : other(gender ? 'brows-natural' : 'brows-soft'), ...kind === 'lashes' ? [] : other(gender ? 'lashes-short' : 'lashes-natural'), ...other(!gender ? 'bun' : kind === 'brows' ? 'buzz' : 'short-side-part')];
  const frame = {
    brows: {bone: 'left_eye', aside: -.034, up: .004, span: .172, yaw: 10, tilt: 0}, lashes: {bone: 'left_eye', aside: .002, up: .002, span: .068, yaw: 30, tilt: 2}
  }[kind] ?? {yaw: 24, up: -.005, span: .35};
  return {spec: head(gender, {hair: [{id}, ...rest]}), clip: 'relaxed-stand', frame: ['head', frame]};
}

let cast;
function anim(item, {anim}) {
  const {spec, wear, active} = (cast ??= casting(anim)).get(item.id), {at = item.loop ? .3 : .5, mood = MOODS[item.category] ?? {}, ...view} = MOVE[item.id] ?? {};
  const skirt = wear.some(i => /dress|skirt/.test(i.id)), low = !['stand', 'chair'].includes(item.ground);
  const dress = ACTIVE.includes(item.category) || RUNS.includes(item.id) || skirt && low ? active : wear;
  return {spec: {...spec, wear: dress, expression: mood}, clip: item.id, at, ground: !view.aloft, frame: ['person', view], props: item.props};
}

const face = {frame: ['head', {yaw: 14, up: .055, span: .36}], clip: 'relaxed-stand'};
const groom = [[{id: 'waves'}, {id: 'brows-soft'}, {id: 'lashes-natural'}], [{id: 'curls-short'}, {id: 'short-beard'}, {id: 'brows-natural'}, {id: 'lashes-short'}]];
const plainly = gender => head(gender, {hair: groom[gender].filter(h => h.id !== 'short-beard'), expression: {}}); // a beard would hide the mouth
const mood = ({id}, _, i) => {
  const spec = plainly(i % 2);
  putFeeling(spec, id, 1.1);
  return {...face, frame: ['head', {yaw: 10, up: .045, span: .32}], spec};
};
/** Parts of the face, near enough to see what makes them different; mostly measured from between the eyes. */
const between = {bone: 'left_eye', aside: -.032};
const NEAR = {
  face: {yaw: 0, up: .045, span: .3}, eyes: {...between, yaw: 5, up: .004, span: .165}, brows: {...between, yaw: 5, up: .012, span: .175}, nose: {...between, yaw: 38, up: -.034, span: .14}, mouth: {...between, yaw: 12, up: -.07, span: .12},
  cheeks: {...between, yaw: 26, up: -.026, span: .22}, jaw: {...between, yaw: 24, up: -.06, span: .22}, ears: {yaw: 62, up: .055, span: .2}
};
const shape = ({region, shape}) => {
  const gender = ['brows', 'nose', 'jaw', 'ears'].includes(region) ? 1 : 0, spec = plainly(gender); // one person for each part, to compare
  if (['face', 'cheeks', 'jaw', 'ears'].includes(region)) spec.hair[0].id = gender ? 'buzz' : 'bun'; // hair would hide it
  putShape(spec, region, shape);
  return {...face, frame: ['head', NEAR[region]], spec};
};
const light = ({id}) => ({...face, spec: head(1, {hair: groom[1]}), light: id, paper: '#6fb3c4'});

/** Pictures of one group share their sheets, so that a list in the app only loads what it shows. */
const GROUPS = {
  wear: ({slot}) => ({full: 'outfit', suit: 'outfit', dress: 'dress', top: 'top', bottom: 'bottom', outer: 'outer', shoes: 'shoes', head: 'head'}[slot] ?? 'small'),
  hair: ({kind}) => ({hair: 'hair', beard: 'beard', moustache: 'beard'}[kind] ?? 'face'),
  anim: item => item.category, mood: () => 'face', shape: ({region}) => region, light: () => 'face'
};
export const FOLDERS = Object.keys(GROUPS);
const DRAWN = {wear, hair, anim, mood, shape, light};

/** What the short lists hold that no catalogue has. */
export const lists = lights => ({
  mood: [{id: 'neutral'}, ...FEELINGS], light: lights,
  shape: Object.entries(SHAPES).flatMap(([region, all]) => [['natural'], ...all].map(([shape]) => ({id: `${region}-${shape}`, region, shape})))
});

/** Everything there should be a picture of: [{folder, id, group, shot}], in the order of the catalogues. */
export function shots(folder, catalogue) {
  return catalogue[folder].map((item, i) => ({folder, id: item.id, group: GROUPS[folder](item), shot: {size: SIZE, ...DRAWN[folder](item, catalogue, i)}}));
}

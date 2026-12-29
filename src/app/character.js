// The character spec on its way through the app: checking, comparing, packing into a link.
// No DOM and no three.js here.
import {BEARD, BEARDS, grows, LIMITS as BEARD_LIMITS, PARTS as BEARD_PARTS} from '../lib/beard-map.js';
import {isPhotoId} from '../lib/photos.js';
import {FACE_RULES, put} from './faces.js';

const LIMITS = {
  gender: [0, 1], age: [18, 90], heightCm: [140, 210], weight: [-2.5, 3], muscle: [0, 1.6],
  features: [0, 2.2], uneven: [0, 1], variety: [0, 1.5]
};
export const ANCESTRIES = ['middle_eastern', 'asian', 'white', 'black'];

const isColor = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const between = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
const isObject = v => v && typeof v === 'object' && !Array.isArray(v);

const EYE_COLORS = ['brown', 'hazel', 'amber', 'green', 'blue', 'grey'];
const HALF = [0, 1], BOTH = [-1, 1];
/** Numbers of the skin and how far they go; what is not set is as it is by nature. */
const SKIN_AMOUNTS = {
  freckles: [0, 1.5], blemishes: HALF, blush: [0, 1.5], wrinkles: HALF, variety: HALF, redness: HALF, nose_red: HALF, circles: HALF,
  shine: BOTH, texture: BOTH, lip_tone: BOTH, lip_rosy: BOTH, lip_shine: BOTH
};

/** The entries of `raw` that name something in `all`, each thing once and never more than a person can wear. */
function known(raw, all) {
  const out = new Map(), at = new Map(all.map(a => [a.id, a]));
  for (const i of (Array.isArray(raw) ? raw : []).slice(0, 64)) if (isObject(i) && at.has(i.id) && !out.has(i.id)) out.set(i.id, [i, at.get(i.id)]);
  return [...out.values()].slice(0, 16);
}

function checkSkin(raw) {
  const skin = {}, painted = v => isObject(v) && Number.isFinite(v.amount) && {amount: between(v.amount, [0, 1]), ...(isColor(v.color) && {color: v.color})};
  if (!isObject(raw)) return skin;
  if (isColor(raw.color)) skin.color = raw.color;
  for (const [key, range] of Object.entries(SKIN_AMOUNTS)) if (Number.isFinite(raw[key])) skin[key] = between(raw[key], range);
  if (raw.wrinkles === null) skin.wrinkles = null; // as the age has it
  for (const key of ['lips', 'shadow']) if (raw[key] === null || isColor(raw[key])) skin[key] = raw[key];
  if (isPhotoId(raw.photo)) Object.assign(skin, {photo: raw.photo}, raw.painted === true && {painted: true}); // painted: switched off for now
  for (const key of ['stubble', 'scalp']) if (painted(raw[key])) skin[key] = painted(raw[key]);
  return skin;
}

/** A beard of single hairs: how much of it grows where, how long and what like; null for none. */
function checkBeard(raw) {
  if (!isObject(raw)) return null;
  const beard = {};
  for (const key of [...BEARD_PARTS, 'curl', 'grey']) if (Number.isFinite(raw[key])) beard[key] = between(raw[key], [0, 1]);
  for (const [key, range] of Object.entries(BEARD_LIMITS)) if (Number.isFinite(raw[key])) beard[key] = between(raw[key], range);
  if (isColor(raw.color)) beard.color = raw.color;
  return grows(beard) ? beard : null;
}

/** Weights by name, each within its own range; null where nothing is set. */
function checkWeights(raw, rules) {
  const good = Object.entries(isObject(raw) ? raw : {}).filter(([k, v]) => Object.hasOwn(rules, k) && Number.isFinite(v)).map(([k, v]) => [k, between(v, rules[k])]).filter(([, v]) => v);
  return good.length ? Object.fromEntries(good) : null;
}

/**
 * Keeps what is known and in range. Links come from strangers, so nothing is taken as given:
 * every field of the spec has its own rule here, and one without a rule does not get through.
 */
export function checkSpec(raw, {wear, hair, anim, expressions, strandStyles = []}) {
  if (!isObject(raw)) throw new Error('Not a character');
  const spec = {seed: Number.isFinite(raw.seed) ? raw.seed >>> 0 : 1};
  for (const [key, range] of Object.entries(LIMITS)) if (Number.isFinite(raw[key])) spec[key] = between(raw[key], range);
  spec.gender ??= 0;
  const weights = (from, names, range) => Object.fromEntries(names.filter(k => isObject(from) && Object.hasOwn(from, k) && Number.isFinite(from[k]))
    .map(k => [k, between(from[k], range)]));
  spec.ancestry = weights(raw.ancestry, ANCESTRIES, [0, 1]);
  spec.expression = weights(raw.expression, expressions, [0, 1.2]);
  for (const [part, rules] of Object.entries(FACE_RULES)) {
    const all = checkWeights(raw[part], rules);
    if (all) spec[part] = all;
  }
  spec.skin = checkSkin(raw.skin);
  const {color: eyes, white} = isObject(raw.eyes) ? raw.eyes : {};
  spec.eyes = {...((isColor(eyes) || EYE_COLORS.includes(eyes)) && {color: eyes}), ...(Number.isFinite(white) && {white: between(white, BOTH)})};
  const kinds = new Set();
  spec.hair = known(raw.hair, hair).filter(([, {kind}]) => !kinds.has(kind) && kinds.add(kind))
    .map(([{id, color}]) => isColor(color) ? {id, color} : {id});
  spec.wear = known(raw.wear, wear).map(([{id, colors}, item]) => {
    const good = (item.regions ?? []).map(r => r.name).filter(name => isObject(colors) && Object.hasOwn(colors, name) && isColor(colors[name]));
    // something that was made in the studio brings its design along; the wardrobe's entry has it as it was checked
    return {id, ...(item.design && {design: item.design}), ...(good.length && {colors: Object.fromEntries(good.map(name => [name, colors[name]]))})};
  });
  spec.beard = checkBeard(raw.beard);
  const s = raw.strands, style = isObject(s) && strandStyles.find(i => i.id === s.style);
  const lengths = Object.keys(style ? style.lengths : {});
  spec.strands = style ? {style: style.id, length: lengths.find(l => l === s.length) ?? lengths[0], ...(isColor(s.color) && {color: s.color})} : null;
  if (raw.props === false) spec.props = false; // the movement without its chair, phone or tool
  spec.animation = anim.some(a => a.id === raw.animation) ? raw.animation : anim[0]?.id ?? null;
  return spec;
}

export const SCENE = {paper: '#6fb3c4', light: 'soft'};

/** The paper behind the person and the light on them. lights: the ids there are. */
export function checkScene(raw, lights) {
  const {paper, light} = isObject(raw) ? raw : {};
  return {paper: isColor(paper) ? paper.toLowerCase() : SCENE.paper, light: lights.includes(light) ? light : SCENE.light};
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** A beard of single hairs with its beard or its moustache changed to look like one of the usual ones ({id, color}), or taken off. */
export function beardLike(beard, kind, item) {
  const like = item && BEARDS.find(b => b.like.includes(item.id)), next = {...BEARD, ...beard, ...(item?.color && {color: item.color})};
  if (kind === 'moustache') Object.assign(next, {lip: like ? 1 : 0}, like && {lip_length: like.lip_length});
  else {
    for (const key of ['chin', 'jaw', 'cheeks', 'neck']) next[key] = like?.[key] ?? 0;
    if (like) Object.assign(next, {length: like.length, curl: like.curl}, like.lip > 0 && {lip: like.lip, lip_length: like.lip_length});
  }
  return grows(next) ? next : null;
}
const byKind = (list, hair) => Object.fromEntries((list ?? []).map(i => [hair.find(h => h.id === i.id)?.kind ?? 'hair', i]));

/**
 * What the words say changed from `before` to `after`. Carries exactly those changes over to
 * `current`, so everything set by hand stays as it is.
 */
export function carryOver(before, after, current, hair) {
  const out = structuredClone(current);
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (key === 'hair') {
      const a = byKind(before.hair, hair), b = byKind(after.hair, hair), c = byKind(out.hair, hair);
      for (const kind of new Set([...Object.keys(a), ...Object.keys(b)])) if (!same(a[kind], b[kind])) c[kind] = b[kind];
      out.hair = Object.values(c).filter(Boolean);
      // Whoever has a beard of single hairs gets what the words say about it as one, too.
      if (grows(out.beard)) for (const kind of ['beard', 'moustache']) if (!same(a[kind], b[kind])) out.beard = beardLike(out.beard, kind, b[kind]);
    } else if ((key === 'skin' || key === 'eyes') && isObject(after[key])) {
      for (const k of new Set([...Object.keys(before[key] ?? {}), ...Object.keys(after[key])])) {
        if (!same(before[key]?.[k], after[key][k])) (out[key] ??= {})[k] = after[key][k];
      }
    } else if (Object.hasOwn(FACE_RULES, key)) {
      for (const k of new Set([...Object.keys(before[key] ?? {}), ...Object.keys(after[key] ?? {})])) if (before[key]?.[k] !== after[key]?.[k]) put(out, key, k, after[key]?.[k]);
    } else if (!same(before[key], after[key])) out[key] = structuredClone(after[key]);
  }
  return out;
}

/** Whether somebody was built from a photo. */
export const taken = spec => Boolean(spec.skin?.photo);

/** True when `next` still holds at least half the words of `last`: a change, not a new person. */
export function isAmendment(last, next) {
  const words = t => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const old = words(last), now = new Set(words(next));
  return old.length > 0 && old.filter(w => now.has(w)).length * 2 >= old.length;
}

const VERSION = 1;
const round = (key, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v;
const TEXT = 400, PACKED = 20000, UNPACKED = 100000; // characters and bytes a link may have

/** Sends bytes through a stream and stops when more than UNPACKED come out: a short link can hold a flood. */
async function pipe(bytes, stream) {
  const out = new Uint8Array(UNPACKED), reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  let size = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    if (size + part.value.length > UNPACKED) {
      reader.cancel().catch(() => {});
      throw new Error('Link too long');
    }
    out.set(part.value, size);
    size += part.value.length;
  }
  return out.slice(0, size);
}

/** What was picked for words with several readings: {[chip]: number or 'off'}. */
const checkChoices = raw => Object.fromEntries(Object.entries(isObject(raw) ? raw : {}).slice(0, TEXT)
  .filter(([id, v]) => id.length <= TEXT && (v === 'off' || (Number.isInteger(v) && v >= 0 && v < 100))));

/**
 * {text, seed, choices, spec, scene} -> a code for links and for passing on by hand. Letters, digits and
 * hyphens only: other signs get lost where pages are shown inside other pages. Older codes have no scene.
 */
export async function packLink({text, seed, choices, spec, scene}) {
  const json = JSON.stringify([VERSION, text, seed, choices, spec, ...(scene ? [scene] : [])], round);
  const bytes = await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw'));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-0').replaceAll('/', '-1').replace(/=+$/, '');
}

export async function unpackLink(packed) {
  if (packed.length > PACKED) throw new Error('Link too long');
  const bytes = Uint8Array.from(atob(packed.replaceAll('-0', '+').replaceAll('-1', '/')), c => c.charCodeAt(0));
  const [version, text, seed, choices, spec, scene] = JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw'))));
  if (version !== VERSION) throw new Error('Link from another version');
  if (!isObject(spec)) throw new Error('Not a character');
  return {text: typeof text === 'string' ? text.slice(0, TEXT) : '', seed: seed >>> 0, choices: checkChoices(choices), spec, ...(scene && {scene})};
}

/**
 * The packed part of a code or of a whole link, as somebody pasted it, or null when there is none.
 * Chats and mails add a full stop or a bracket. The very first links began with `p=` and wrote - and _ for + and /.
 */
export function findCode(text) {
  const [, sign, packed] = text.replace(/\s+/g, '').match(/(?:^|#)p([-=])([\w-]{40,})[^\w-]*$/) ?? [];
  if (sign === '=') return packed.replaceAll('-', '-0').replaceAll('_', '-1');
  return packed && !packed.includes('_') ? packed : null;
}

/** Whether an address was meant to lead to somebody, even if half of it got lost on the way. */
export const asksForSomebody = hash => /^#p[-=]/.test(hash);

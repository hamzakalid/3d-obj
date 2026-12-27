// The character spec on its way through the app: checking, comparing, packing into a link.
// No DOM and no three.js here.

export const LIMITS = {
  gender: [0, 1], age: [18, 90], heightCm: [140, 210], weight: [-2.5, 3], muscle: [0, 1.6],
  features: [0, 2.2], uneven: [0, 1]
};
export const ANCESTRIES = ['middle_eastern', 'asian', 'white', 'black'];

const isColor = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const between = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
const isObject = v => v && typeof v === 'object' && !Array.isArray(v);

/** Numbers, colours and single words, also one level down (stubble: {amount, color}). */
function plainValues(from, depth = 0) {
  const out = {};
  for (const [k, v] of Object.entries(isObject(from) ? from : {}).slice(0, 24)) {
    if (v === null || typeof v === 'boolean' || isColor(v)) out[k] = v;
    else if (Number.isFinite(v)) out[k] = between(v, [0, 1.5]);
    else if (typeof v === 'string' && /^[a-z_ -]{1,24}$/i.test(v)) out[k] = v;
    else if (isObject(v) && !depth) out[k] = plainValues(v, 1);
  }
  return out;
}

/** Keeps what is known and in range. Links come from strangers, so nothing is taken as given. */
export function checkSpec(raw, {wear, hair, anim, expressions, strandStyles = []}) {
  if (!isObject(raw)) throw new Error('Not a character');
  const spec = {seed: Number.isFinite(raw.seed) ? raw.seed >>> 0 : 1};
  for (const [key, range] of Object.entries(LIMITS)) if (Number.isFinite(raw[key])) spec[key] = between(raw[key], range);
  spec.gender ??= 0;
  if (Number.isFinite(raw.variety)) spec.variety = between(raw.variety, [0, 1.5]);
  const weights = (from, names, range) => Object.fromEntries(Object.entries(isObject(from) ? from : {})
    .filter(([k, v]) => names.includes(k) && Number.isFinite(v)).map(([k, v]) => [k, between(v, range)]));
  spec.ancestry = weights(raw.ancestry, ANCESTRIES, [0, 1]);
  spec.expression = weights(raw.expression, expressions, [0, 1.2]);
  for (const part of ['skin', 'eyes']) spec[part] = plainValues(raw[part]);
  const known = (list, all) => (Array.isArray(list) ? list : []).filter(i => isObject(i) && all.some(a => a.id === i.id)).slice(0, 16);
  spec.hair = known(raw.hair, hair).map(({id, color}) => isColor(color) ? {id, color} : {id});
  spec.wear = known(raw.wear, wear).map(({id, colors}) => {
    const good = Object.entries(isObject(colors) ? colors : {}).filter(([k, v]) => isColor(v) && k.length < 40);
    return good.length ? {id, colors: Object.fromEntries(good)} : {id};
  });
  const s = raw.strands, style = isObject(s) && strandStyles.find(i => i.id === s.style);
  spec.strands = style ? {
    style: style.id, length: Object.hasOwn(style.lengths, s.length) ? s.length : Object.keys(style.lengths)[0], ...(isColor(s.color) && {color: s.color})
  } : null;
  spec.animation = anim.some(a => a.id === raw.animation) ? raw.animation : anim[0]?.id ?? null;
  return spec;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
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
    } else if ((key === 'skin' || key === 'eyes') && isObject(after[key])) {
      for (const k of new Set([...Object.keys(before[key] ?? {}), ...Object.keys(after[key])])) {
        if (!same(before[key]?.[k], after[key][k])) (out[key] ??= {})[k] = after[key][k];
      }
    } else if (!same(before[key], after[key])) out[key] = structuredClone(after[key]);
  }
  return out;
}

/** True when `next` still holds at least half the words of `last`: a change, not a new person. */
export function isAmendment(last, next) {
  const words = t => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const old = words(last), now = new Set(words(next));
  return old.length > 0 && old.filter(w => now.has(w)).length * 2 >= old.length;
}

const VERSION = 1;
const round = (key, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v;
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

/** {text, seed, choices, spec} -> a short text that is safe in a web address. */
export async function packLink({text, seed, choices, spec}) {
  const json = JSON.stringify([VERSION, text, seed, choices, spec], round);
  const bytes = await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw'));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function unpackLink(packed) {
  const bytes = Uint8Array.from(atob(packed.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
  if (bytes.length > 20000) throw new Error('Link too long');
  const [version, text, seed, choices, spec] = JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw'))));
  if (version !== VERSION) throw new Error('Link from another version');
  return {text: String(text).slice(0, 400), seed: seed >>> 0, choices: isObject(choices) ? choices : {}, spec};
}

# Data contract

Everything the browser loads lives in `public/data`. All meshes are stored lying on
the **average GNM body in its rest pose** (metres, y up, facing +z, feet at y = 0,
arms about 45 degrees down) and tied to that body's vertices, so one file fits every
person. "GNM vertex" always means the original numbering, 0..37104.

`.pak` = gzip(`CHR1`, uint32 header size, JSON, arrays); see `pipeline/pak.py` and
`src/lib/pak.js`. UVs run **down** the image (glTF style), textures use `flipY = false`.

## body.pak
Built by `pipeline/s02_pack_body.py`, read by `src/engine/body.js`. Material groups:
`skin`, `eyes` (left and right eyeball, both filling the unit square, iris centred on
0.5, 0.5), `mouth` (teeth and gums), `tongue`. 92 bones: 64 GNM joints whose rest
rotation is identity, and 28 helpers that only carry twist (`rig.js` drives them).

## Bound meshes: wear/<id>.pak and hair/<id>.pak
Arrays: `position` f32 n x 3, `uv` f32 n x 2, `index`, `bindIndex` u16 n x 8 (GNM
vertices), `bindWeight` u16 n x 8, `skinIndex` u8 n x 4 (the 92 bones), `skinWeight`
u16 n x 4, images as bytes. Make them with `pipeline/bind.py`: `attach`, `cover`, `save_bound`.

meta, common: `id`, `images` (written by save_bound), `groups`:
`[{start, count, image, cut, ...}]` (`image` = index into images, `cut` = alpha threshold, 0 = opaque).

meta, wear only:
- `layer`: 0 underwear/tights, 1 shirts and dresses, 2 trousers and skirts, 3 shoes,
  4 knitwear, 5 jackets and coats, 6 robes, 7 scarves and headwear, 8 hats, glasses.
- `hair`: `keep` (default), `cap` (hair is cut where the hat sits), `hide` (no hair, as under a hijab).
- `mask`: index of an image whose R, G, B channels mark up to three recolourable regions,
  named in order by the catalogue's `regions`.
- array `cover`: one bit per GNM vertex (little-endian bits), set where the garment fully
  hides the body. The engine drops skin there, and inner garments under outer ones.

meta, hair only:
- `kind`: `hair`, `brows`, `lashes`, `beard`, `moustache`.
- `followFace: true` for anything that must move with expressions.
- `chains`: swinging parts, `[{bones: [{pos: [x,y,z]}, ...], parent: "head", stiffness, drag, gravity, radius}]`.
  Their bones are numbered from 92 upwards in file order; vertices refer to them in `skinIndex`.
  Bone positions are given on the average body, with `anchor` (GNM vertex) to follow the head shape.

## Catalogues
`wear/index.json`, `hair/index.json`, `anim/index.json` are arrays. Each part of the
pipeline writes its own `_<source>.json` in the folder; `pipeline/s90_index.py` merges them.

wear entry: `{id, name, slot, layer, keywords[], gender: "any"|"female"|"male", regions: [{name, color}],
style: ["casual"|"formal"|"sport"|"work"|"modest"|"traditional"|"fantasy"|"swim"|"sleep"|...], source, author, license, url}`
- `slot`: `full` (whole outfit incl. shoes), `suit` (whole outfit, no shoes), `dress`, `top`, `bottom`, `outer`,
  `shoes`, `socks`, `under`, `head`, `scarf`, `face` (glasses, masks), `neck`, `hands`.
- `keywords`: lower-case words and short phrases people would type, including other names for it.
- `regions[].color`: its colour as drawn. A character may override it: `colors: {shirt: "#b3202a"}`.

hair entry: `{id, name, kind, length: "bald"|"buzz"|"short"|"medium"|"long", texture: "straight"|"wavy"|"curly"|"coily",
style keywords[], gender, bangs, tied, source, author, license, url}`

anim entry: `{id, name, category: "idle"|"walk"|"talk"|"gesture"|"sit"|"dance"|"sport"|"action"|"work"|"emotion",
keywords[], loop, seconds, gender, ground: "stand"|"chair"|"floor"|"air", source, author, license, url}`

## anim/<id>.pak
meta `{id, fps, frames, loop, joints: [GNM joint names], travel: [x, z]}`; arrays `rot` i16
frames x joints x 4 (quaternion x,y,z,w times 32767; the joint's rotation relative to GNM's
rest pose, in the parent's frame), `root` f32 frames x 3 (hip offset from rest, in units of
rest hip height, with steady travel removed; `travel` is that travel per second).

## skin/
See `pipeline/s10_skin.py` and `src/engine/skin.js`.

## The character spec
What the text parser produces, the panel edits and `Human.build` draws:

```js
{
  seed: 1,                       // same seed + same words = same person
  gender: 0,                     // 0 female .. 1 male
  age: 30,                       // 18 and over
  heightCm: 172,                 // optional
  weight: 0,                     // about -2.5 very thin .. 0 average .. 3 very heavy
  muscle: 0,                     // 0 .. 1.6
  ancestry: {asian: 1},          // weights: middle_eastern, asian, white, black
  features: 1,                   // strength of the face's own features
  uneven: 0.3,                   // left-right asymmetry, 0 .. 1
  skin: {color: '#c68d6b', freckles: 0, blush: 0, wrinkles: null, lips: null, shadow: null},
  eyes: {color: 'brown'},        // brown hazel amber green blue grey
  hair: [{id, color}],           // hair, brows, lashes, beard, each from hair/index.json
  strands: null,                 // {style: 'locs', length, color}: WebGPU strand hair instead of a hair mesh
  wear: [{id, colors: {region: '#hex'}}],
  expression: {happy: 0.6},      // names in body.pak meta.expressions
  animation: 'idle'              // id in anim/index.json
}
```

## From words to a spec
`src/parse/index.js` exports one function, with no DOM or three.js in it:

```js
const {spec, chips, notes} = understand(text, {wear, hair, anim}, {seed, choices});
```
- `spec`: a complete character spec as above. Anything not mentioned is chosen from the seed.
- `chips`: what was understood, in text order:
  `[{id, text, span: [from, to], kind, label, options: [{label, kind}], chosen}]`. `label` is
  what to show ("Hair: black"). When a word could mean several things ("black"), `options` lists
  the readings and `chosen` is the index used; one option otherwise.
- `notes`: `[{level: 'info'|'warn', text}]`, for example words that were not understood.
- `choices`: `{[chipId]: optionIndex | 'off'}`, the person's corrections. Chip ids depend only on
  the word and its position among equal words, so they survive edits elsewhere in the text.
- `seed`: everything not mentioned is drawn from it; the same input always gives the same spec.

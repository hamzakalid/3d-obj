# Data contract

Everything the browser loads lives in `public/data`. All meshes are stored lying on
the **average GNM body in its rest pose** (metres, y up, facing +z, feet at y = 0,
arms about 45 degrees down) and tied to that body's vertices, so one file fits every
person. "GNM vertex" always means the original numbering, 0..37104.

`.pak` = gzip(`CHR1`, uint32 header size, JSON, arrays); see `pipeline/pak.py` and
`src/lib/pak.js`. An array with a `step` is stored as differences, which gzip packs tighter; both files
undo that without a trace. UVs run **down** the image (glTF style), textures use `flipY = false`.

## body.pak
Built by `pipeline/s02_pack_body.py`, read by `src/engine/body.js`. Material groups:
`skin`, `eyes` (left and right eyeball, both filling the unit square, iris centred on
0.5, 0.5), `mouth` (teeth and gums), `tongue`. 92 bones: 64 GNM joints whose rest
rotation is identity, and 28 helpers that only carry twist (`rig.js` drives them).

Face shapes in it, both made in `pipeline/looks.py` from GNM's own directions:
- `meta.expressions` (`exprVerts`, `expr`): GNM's 20 movements, and ours: `gentle` (the calm, friendly face
  everybody has unless told otherwise), `angry`, `sad`, `surprise`, `scared`, `tired` with brows that say so, `talk_*`,
  and `blink`, which shuts the average eye at 1. `blinkFor` in `figure.js` gives the amount that shuts a particular one.
- `meta.strong` (`strongVerts`, `strong`): strong features such as `nose_long`, `ears_out`, `chin_big`, `mouth_tilted`, and
  `eyes_open`, which lifts the upper lids off the pupils. `strongFeatures` in `figure.js` opens everybody's eyes, softens
  women's jaws and brows and picks a set of the strong ones from the seed; `seatMouth` keeps the teeth inside.
- The teeth are packed closed, as in a smile: the upper row a little over the lower one, the tongue behind and between them.
- `meta.lids`: per eye the vertices along the edge of the `upper` and `lower` lid, inner to outer corner.
- `meta.lips`: `[upper, lower]`, pairs of vertices where the lips touch; `closeLips` in `figure.js` brings them together again on every face.

Body shapes of our own among `meta.controls`: `belly_in` and `waist_in` flatten GNM's belly and draw in its waist
(`bodyControls` gives less of them with weight and age), `head_slim` narrows its one head for women.

## face/
What a face can do beyond body.pak, built by `pipeline/s03_face.py` from Google's GNM alone and read by `src/engine/face.js`.
A pack is loaded with the first person who needs it. `meta.sets` is `{set: {names, wide}}`; the first `wide` names of a set have
their movements in 16 bits (`<set>_wide`), the others in 8 (`<set>_fine`), each with a `_scale` per name; `<set>_verts` are the vertices.
- `sculpt.pak`: the sets `sculpt`, 66 traits such as `nose_wide` that `pipeline/sculpt.py` shapes (at -1 a trait is taken off instead
  of put on), with `sculpt_joints` for the eyes that go along, and `muscles`, the 68 named muscles of GNM's head.
- `google_head.pak`, `google_eyes.pak`, `google_mouth.pak`, `google_inside.pak`: all 636 directions of GNM as they are, by their own names.

Labels, limits, ready-made parts, feelings and the main sliders, which move several traits at once, are in `src/app/faces.js`;
`test/unit/faces.test.js` checks that they fit the packs.

## photo/
What reads photos, loaded when somebody brings one; `pipeline/s04_photo.py` makes all but the last. `src/photo` works with it, in this order:
1. `look.js` finds the largest face (`faces.tflite`, MediaPipe), marks 729 points of the head with an error for each (`points.tflite`,
   Google's landmark model for GNM) and tells hair, skin, clothes and things apart (`areas.tflite`, MediaPipe). `follow()` does only the
   points, from where the head was in the picture before: that is fast enough to follow a head in a film.
2. `views.js` names the six views of a scan (front, half and far to each side, chin up) and says which one a picture shows.
   `poseOf()` in `fit.js` tells which way a head is turned from its points alone, in degrees, against the average head.
3. `fit.js` finds one head for all views: the camera of each, the directions of GNM's head and, for each view, those of the face it makes,
   that put the points where the photos have them. `points.pak` holds how each point moves with every direction, and `zones`, what each
   spot of the skin's sheet belongs to. What belongs to the face a view makes is left out of the person.
4. `bake.js` lays every view on the skin of the fitted head (`unwrap`), takes its light out (`unlight`) and joins them (`merge`): the slow
   changes of colour come from all views that show a spot, the fine ones from the one view that looks at it most squarely, so that
   nothing is blurred by adding up.
   What no view shows is filled from the other side of the face. `findMarks` finds the small dark marks that are in more than one view or
   clear in one, so that they are kept as they are and raised a little. What is kept is the difference to the average colour, as `skin.js`
   does with the painted skins. With more than one view the head's sheet is twice as fine (2048 pixels).
5. `groom.js` compares the outline of the hair with `hair.json`, all hairstyles from the front as a grid of digits (0 none .. 9 all),
   which `node tools/hair-shapes.mjs` draws, and names the eyes. `readBeard` reads facial hair from the joined skin: where beards grow
   (`src/lib/beard-map.js`), how much darker than the plain skin beside it and how uneven each spot is. That gives a map of how densely hair
   grows, how much of lip, chin, jaw, cheeks and neck it covers, how thick it is and its colour. `beardReach` measures how far a beard hangs
   below the chin, and `beardOf` makes the `beard` of the spec from both. `words.js` says it all in words, which choose the clothes.

`jobs.js` does the work, in `worker.js` or, where workers are not to be had, on the page: `load`, `stand` (takes the average head, for
`poseOf`), `look`, `track` (one picture of a film), `fit`, `bake`. `src/app/photo-desk.js` is the room around it: it keeps the best picture
of each view, by how near it is to the view and how crisp. Photos and films are not kept. The skin is, as
`{blob, tone, marks: [[u, v, radius, strength]], beard: {map, lip, chin, jaw, cheeks, neck} | null}` in the database `anybody` of this browser
(`src/lib/photos.js`), at most 40 of them. `map` is one byte for each cell of `FIELD` in `beard-map.js`.

## Beards of single hairs
`spec.beard` grows a beard on the skin instead of putting a mesh on it. `src/lib/beard-map.js` says where on the head's sheet the parts are
(`partsAt`), has the beards to start from (`BEARDS`, each with `like`: the usual mesh that looks most like it) and `densityOf(beard, own)`:
how densely hair grows at a spot, from the sliders and, for somebody from a scan, from their own map. `src/engine/beard.js` (`growBeard`)
scatters roots over the triangles of the fitted head by that density and makes each hair a narrow strip of a few segments that leaves the
skin along its slope, bends down, curls, and has its own shade; it is bound to the head like any hair mesh and follows the face.
`belowBeard` in `skin.js` darkens the skin below, which is all that very short stubble is. Files cannot hold it, see `withoutGrown` in
`src/export/gather.js`.

## Bound meshes: wear/<id>.pak and hair/<id>.pak
Arrays: `position` f32 n x 3, `uv` f32 n x 2, `index`, `bindIndex` u16 n x k (GNM
vertices; k is 8, more for loose cloth, so read it from the array's shape), `bindWeight` u16 n x k, `skinIndex` u8 n x 4 (the 92 bones), `skinWeight`
u16 n x 4, images as bytes. Make them with `pipeline/bind.py`: `attach`, `cover`, `save_bound`.

meta, common: `id`, `images` (written by save_bound), `groups`:
`[{start, count, image, cut, ...}]` (`image` = index into images, `cut` = alpha threshold, 0 = opaque).

meta, wear only:
- `layer`: 0 underwear and tights, .25 socks, .5 vests, 1 tops worn tucked in, 1.3 skin-tight suits (into
  the shoes), 1.5 low shoes (under trousers), 2 trousers, 2.5 tops worn loose, 3 boots (trousers go
  inside), 3.1 skirts, dresses and robes, 3.5 gloves, 4 knitwear, 4.5 whole outfits with a thick jacket
  (tuxedo, firefighter), 5 jackets and suits, 6 capes, 6.5 glasses, 7 scarves and hoods, 7.5 what hangs over
  them (a stethoscope), 8 hats. `separate` in `cloth.js` keeps cloth of a higher layer outside cloth of a
  lower one. It leaves garments of the same layer as they are, so two that can be worn together need two layers.
- `rigid: true` for things that keep their shape and push softer cloth inwards (shoes, hats).
- more in `groups`: `fabric` (cotton, crepe, canvas, denim, wool, knit, silk, spandex, leather,
  rubber, plastic, metal, glass), `normal` (image index), `sides` (2: seen from inside too; 1 with `cut`: from
  outside only, for thin straps), `opacity`.
- `hair`: `keep` (default), `cap` (hair is cut where the hat sits), `hide` (no hair, as under a hijab).
- `mask`: index of an image whose R, G, B channels mark up to three recolourable regions,
  named in order by `regions` (`[{name, color}]`, also in the catalogue). A group may have a `mask` of its own.
- array `cover`: one bit per GNM vertex (little-endian bits), set where the garment fully
  hides the body. The engine drops skin there, and inner garments under outer ones.
- jackets that bring a shirt of their own along: array `own`, one bit per triangle of that shirt; array `open`, the
  `cover` of the jacket without it; `own` in the header, an image that is white where the texture shows the shirt.
  `together` in `cloth.js` takes that shirt away when something else is worn on the chest below the jacket.

Skirts, dresses and robes need nothing special in their file. `hangs` in `skirt.js` knows them by their cloth, which runs
around both legs down to the hem. The engine ties what is below the hips to strings of extra bones (`Skirt`), and `drape.js`
lets the strings fall over legs, seat and floor. A pose alone always gives the same folds; in a movement the cloth swings after
the legs. Skin under a skirt, down to 6 cm above the hem, is drawn as a lining in the colour of the skirt, and a shirt ends just
inside the waistband. For a chair or a stool to carry a skirt, its shape in `prop-shapes.js` says where the seat is (`seated`).

### Clothes that are made in the studio
A garment of one's own has no file. It is a **design**: a few choices and measures (`src/tailor/design.js`), from which the same
cloth is cut again wherever it is worn. `makeGarment` (`src/tailor/make.js`) gives it the shape of a wear pak, in a worker
(`tailor` in `src/engine/paint-jobs.js`) or on the page itself:

```js
{
  kind: 'dress',                 // top, dress, skirt, trousers
  name: 'Garden dress',          // up to 40 letters; a name is made from the design where there is none
  neck: 'scoop', deep: .1, wide: .07,   // crew, v, scoop, square, boat, high; metres below and beside the pit of the neck
  sleeve: .17, cuff: .012,       // metres down the arm (0: none), and how far the sleeve's end stands off the arm
  ease: .012,                    // metres of air between cloth and body
  hem: .46,                      // metres above the floor on the average body
  flare: .2, folds: 7, pleats: 0, waist: 1.03,   // of what hangs: how much wider at the hem, soft folds, pressed pleats, where the waist is
  fabric: 'silk',                // jersey, cotton, linen, denim, silk, wool, knit, leather (src/tailor/weaves.js)
  flow: null,                    // 0 stiff .. 1 flowing; as the fabric is where left out
  colors: {cloth: '#3567b0', trim: '#f1ede4', print: '#f1ede4'},
  print: 'flowers', size: .04,   // none, stripes, bars, checks, dots, flowers, stars; metres from one to the next
  neckEdge: 0, sleeveEdge: 0, hemEdge: 0, stripe: 0,   // metres of edging, and of a stripe down sleeves or legs
  seams: true, pockets: 'none', buttons: 0, belt: true,
  words: 'Hello', wordsAt: 'chest',     // up to 24 letters, on the chest or the back, as large as fits there
  tucked: false                  // a top worn inside trousers and skirts (layer 1 in place of 2.5)
}
```
`tidy` puts every design right: each measure within `LIMITS`, to the millimetre, anything unknown as usual. A design's id is
`own-` and 14 letters and digits from its tidied text (`idOf` in `src/lib/clothes.js`), so the same design has the same id everywhere.

What `makeGarment` adds to a wear pak:
- images with `mime: 'raw'` and `width`, `height`: plain RGBA bytes, the picture (`image0`), the `mask` of its three regions
  `cloth`, `trim` and `print` (`image1`), and one tile of the weave as a normal map (`image2`).
- `groups[].repeat`: how often that tile lies across the picture, 5 cm of cloth each. Files for other programs get the weave laid out once.
- `bindIndex` and `bindWeight` with k = 12.
- array `loose` u8 n: how freely each point moves, 0 where it is sewn or lies on the body, 255 at a loose hem;
  array `room` u8 n: millimetres of air between the point and the skin, up to 120.
- meta `sway`: `{flow, reach, stiff}`, `reach` being the metres a loose point may be away from where the bones alone carry it;
  `made`: the tidied design; `sheet`: `{metres, pieces}`, the side of the square its pattern pieces are laid out on, and their names.

The pieces (front, back, sleeves, legs) are cut along the seams and laid flat at one scale, so a print runs evenly and a
stitch is as long on a sleeve as on the hem. `Sway` (`src/engine/sway.js`) moves the loose points: each lags behind the body,
keeps its distance to its neighbours, stays within `reach` and out of the body and the legs, and comes back to the shape it was
cut in. Skirts and dresses also hang on the strings of `Skirt` like any other. In files the cloth is as it was cut.

Designs that are kept lie in the browser's IndexedDB, store `clothes` of database `anybody`: `{design, at, picture}` under the id,
80 at most. The wardrobe lists them with `own: true` beside the catalogue; no words ask for them.

meta, hair only:
- `kind`: `hair`, `brows`, `lashes`, `beard`, `moustache`.
- `followFace: true` for anything that must move with expressions.
- `chains`: swinging parts, `[{bones: [{pos: [x,y,z]}, ...], parent: "head", stiffness, drag, gravity, radius}]`.
  Their bones are numbered from 92 upwards in file order; vertices refer to them in `skinIndex`.
  Bone positions are given on the average body, with `anchor` (GNM vertex) to follow the head shape.
  `beside` is the index of the chain next to it, which it stays close to.
- `groups[].gloss` (0..1, default 1) is how shiny a part is; `groups[].soft: true` means it lies on the skin
  and is only blended (brows, lashes, stubble, the short hairs along a hairline). `groups[].normal` is the
  index of a normal map (braids, locs, twists, curls), as in clothes.
- `groups[].round: true`: a ball of coils, lit as one round body.
- `overEars: true`: hangs down over the ears, so hair.js pushes it out where this person's ears stick out further. Under a hat it does so for all hair that lies outside the ears of the average head.
- `scalp` (0..1, default .85): how much the skin under the hair is painted in its colour. Low where partings show.

arrays, hair only: `tone` u8 V x 2 (how open to the light, root to tip), `blink` f32 V x 3 (lashes: extra
movement when the eyes close). Pictures hold lightness and alpha; `src/engine/hair.js` dyes them.

## Catalogues
`wear/index.json`, `hair/index.json`, `anim/index.json` are arrays. Each part of the
pipeline writes its own `_<source>.json` in the folder; `pipeline/s90_index.py` merges them.

wear entry: `{id, name, slot, layer, keywords[], gender: "any"|"female"|"male", regions: [{name, color}],
style: ["casual"|"formal"|"sport"|"work"|"modest"|"traditional"|"fantasy"|"swim"|"sleep"|...], source, author, license, url}`
- `slot`: `full` (whole outfit incl. shoes), `suit` (whole outfit, no shoes), `dress`, `top`, `bottom`, `outer`,
  `shoes`, `socks`, `under`, `head`, `scarf`, `face` (glasses, masks), `neck`, `hands`.
- `keywords`: lower-case words and short phrases people would type, including other names for it.
- `hood: true`: it covers the head although it is not a hat (a hood that is up, a headscarf). Only one such thing or hat
  is worn at a time.
- `shirt: true`: a jacket that brings its own shirt, so nothing has to be worn below it.
- `open: true`: a top that leaves the chest bare; a vest goes below it.
- `regions[].color`: its colour as drawn. A character may override it: `colors: {shirt: "#b3202a"}`.

hair entry: `{id, name, kind, length: "bald"|"buzz"|"short"|"medium"|"long", texture: "straight"|"wavy"|"curly"|"coily",
style keywords[], gender, bangs, tied, source, author, license, url}`

anim entry: `{id, name, category: "idle"|"walk"|"talk"|"gesture"|"sit"|"dance"|"sport"|"action"|"work"|"emotion",
keywords[], loop, seconds, gender, ground: "stand"|"chair"|"floor"|"air", props, source, author, license, url}`

`talks: true` where the lips should move by themselves. `src/engine/life.js` also adds breath, blinks, glances
and shifts of weight to every movement; `human.lively = false` leaves all of that out, for still pictures and files.

`props`, where a movement needs things: `[{type, at: "hand_r"|"hand_l"|"both"|"floor", ...}]`. `type` is a
shape in `src/engine/prop-shapes.js`; `src/engine/props.js` fits it to the person by looking through the
movement once. The table is `PROPS` in `pipeline/s40_motion.py`; `python pipeline/s40_motion.py --props` and
`s90_index.py` write it without converting any movement. More fields, times being shares of the clip:
- `from`, `to`: when it is there, if not all the time. `fit: [from, to]`: the poses to fit it to.
- `touch: "mouth"|"ear"`: the hand brings it there.
- `turn: [x, y, z]`: a correction in its own frame, in degrees.
- `flies: true`: let go at `to`, it flies on. `waits`: until when it stands on the floor.
- `far: "hand_l"`: for a pole in both hands, the hand nearer its working end (right if left out).
- `turns: [from, to]`: while the free hand turns a page of the book. `taps: 3`: how often it taps on the phone.
- `draw: [from, to]`: when a bow is drawn. `tip`: how far a watering can is tipped. `over: true`: a table above the knees.
- `hand: "hand_l"|"hand_r"`: the hand that touches something on the floor. `opens: [from, to]`: while it holds the knob of a door.

## anim/<id>.pak
meta `{id, fps, frames, loop, joints: [GNM joint names], travel: [x, z]}`; arrays `rot` i16
frames x joints x 4 (quaternion x,y,z,w times 32767; the joint's rotation relative to GNM's
rest pose, in the parent's frame), `root` f32 frames x 3 (hip offset from rest, in units of
rest hip height, with steady travel removed; `travel` is that travel per second), `low` f32
frames (height of the body's lowest point above the floor, in hip heights: 0 while anything
touches the ground), `feet` f32 frames x 2 (the same for the left and the right foot alone) and,
only where somebody leans on them, `hands` f32 frames x 2. A movement that a camera saw on somebody may carry their face: `face` u8
frames x channels (0 .. 255 for how far each one goes) with `meta.face`, the names of the channels: the 51 of ARKit that MediaPipe
tells, as `src/motion/face.js` lists them. `src/engine/mimic.js` plays them with GNM's muscles on whatever face the person has.
Clips made for each sex are `<name>-female` and `<name>-male`.

The clips are made on the average body, where `pipeline/motion.py` also mends what the sources
do badly: wrists and elbows bent too far, feet and hands that slide or float, fists where a hand
should hang. `src/engine/contact.js` fits each pose to the person at hand: it moves the hips so that
the lowest point of this body and these shoes is at `low`, bends the legs until feet near the
ground are as high as `feet` says, brings hands that carry weight to the ground (the back bends if
the arms are too short), and pushes arms and hands out of a wider body and its clothes.

## Movements that somebody brings
`src/motion` makes the same pack in the browser from an FBX or GLB file, in three steps:

1. `read.js` opens the file with three.js, with a loader that fetches nothing the file names. It finds the joints by the names that Mixamo,
   Unity, Unreal Engine, VRM and this app's own files give them (`namesFor`), takes how the skeleton rests (for FBX what its skin was bound
   to, otherwise how the nodes stand before anything moves) and writes down where every joint is and how it is turned, 30 times a second, for
   every movement in the file.
2. `retarget.js` carries one movement over to GNM's joints the way `pipeline/motion.py` does for the movements that come with the app. The
   skeleton is turned to look our way. Each of our joints gets the turn that the source's joint made since it rested, after the rest poses
   were lined up: limbs by their direction and the hinge of elbow and knee, hands by the palm, fingers by the line of the knuckles, feet by
   where they point; the trunk as it is. So a T-pose and an A-pose both do, and bones may lie any way about themselves. The hips follow the
   source's, scaled by the length of the legs, and the legs are bent again so that the ankles are where the source has them. A forearm does
   not roll at the elbow: the wrist takes it. If the last picture is all but the first, the difference is spread over the whole and the
   movement repeats (`loop`); steady travel is taken out, and a walk on the spot gets its `travel` from how fast the standing foot slides.
   `feet` come from the points under our own soles, `low` also from the joints that may touch the ground. Hands that carry weight and seats
   (`hands`, `seat`) are not worked out.
3. `import.js` gives each a name from its file and a small picture drawn with a few strokes, and `src/lib/moves.js` keeps
   `{about, meta, arrays}` in IndexedDB under an id `own-<time>`: `about` is the entry for the catalogue (`category: 'own'`, no keywords).

## Movements from a camera
`src/capture` makes the same pack of what a camera or a film shows. The trackers are Google's: `capture/pose_landmarker_full.task` and
`capture/face_landmarker.task` (MediaPipe, Apache 2.0, unchanged), run by `@mediapipe/tasks-vision` in the page. They are fetched when
somebody first asks for them.

1. `track.js` gives for each picture `{world, image, shapes, head}`: 33 points of the body in metres about the middle of the hips, each
   with how sure it is; the same points in the picture; what 51 muscles of the face do, 0 .. 1; how the head is turned.
2. `src/motion/pose.js` makes a pose of the points. Chest and hips come from the lines of shoulders and hips, the head from the face or
   from ears, eyes and mouth; upper arm, forearm, thigh and shin point where the points say, and turn about themselves so that elbow and
   knee bend on their hinges; hands follow the knuckles; fingers are held as chosen (`HANDS`), because no tracker of bodies sees them.
   What is not seen well enough stays calm: arms hang, legs stand. For a whole take (`movementOf`) the points are first steadied forwards
   and backwards in time; then feet near the ground are levelled, a foot that stands is pinned to where it stands and carries the hips, a
   jump is read from how high the lowest foot is in the picture, and `retarget.js` bends the legs and writes the pack (`settle`, `finish`).
   `Following` does the same at once for one picture after the other, a little steadied and a little late.
3. `src/motion/face.js` counts every muscle from this face's own rest (what it does half of the time, or what it did when the camera was
   opened), since trackers call a calm face many things; `faceTrack` writes the `face` array of a take, `FaceFollowing` follows at once.
4. `take.js` joins them: `movementFrom(model, frames, {follow, mirror, hands})` for a movement that is kept like one from a file
   (`source: 'Seen by a camera'`, `face: true` if it carries one), `Live` for what the person on the stage does meanwhile, through
   `Player.live` and `Human.seen`. With `follow: 'face'` the body stands and the head turns.

`PersonReader.moves` lists them after the catalogue's, for choosing and for `checkSpec`; words are read with the catalogue alone, so the
same words give the same person everywhere. `Library.movement` takes such a pack from the device. Elsewhere the id is unknown and the
person stands.

## skin/
See `pipeline/s10_skin.py` and `src/engine/skin.js`. `sites` in its `index.json` are the places where moles and
other blemishes may be: `[[u, v, image widths per metre, zone]]` (`src/engine/blemishes.js`).

`masks` (masks.webp) and `zones` (zones.webp) say where on those sheets the shape of each region lies: `[x, y, size]`, and for zones the
share of the skin's image that it covers. Zones are parts of the face that differ in blood and melanin, or that a slider colours by
itself: `nose`, `ears`, `under` the eyes, `forehead`, `lower` face, `lips_in`, `lips_soft`, and the patches `warm` and `cool`.
`python pipeline/s10_skin.py zones` draws them again and needs nothing but GNM.

## thumbs/
The small pictures the app shows for clothes, hair, movements, moods, parts of the face and lights. They are see-through and lie on
sheets, `<wear|hair|anim|mood|shape|light>-<sheet>.webp`: 20 to each (4 x 5, 320 x 400 pixels every 336 x 416; the numbers
are in `src/app/thumbs.js`), with things of one sort together (`wear-top-0`, `anim-dance-1`), so that a list only
loads what it shows. `index.json` is `{folder: {id: [sheet, place, mark]}}`; the mark is a hash of the packs and of the
description the picture was made from.

`node tools/thumbs.mjs [folder ...] [--only id,id] [--seconds 600] [--all]` draws what is new or changed and puts it on
its sheet; several runs may work at the same time. After a change of the engine (cloth, hair, light) only `--all` draws
everything again. What the pictures show stands in `tools/shots.mjs`: garments alone, hair on a head, movements with the
people of a small cast. `dev/pictures.js` draws them in the page.

## public/lineup
The people of the first visit, cut out with the shadow at their feet: `<id>.webp` and `<id>-small.webp` for phones.
Their words and seeds stand in `tools/lineup.mjs`, which `tools/thumbs.mjs` runs too; it writes `src/app/lineup.js`,
where `code` opens exactly the person in the picture.

## public/credits
`credits.json` `{works: [{name, author, url, use, license}], licences: [{id, name, file}]}` is what
the credits window shows besides the catalogues; `license` is the `id` of a licence text.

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
  features: 1,                   // 0 the average face .. 1 as sampled .. 2.2; from 1.1 up strong features are added,
                                 // others for every seed: large or hooked nose, ears, chin, brow (ugly is 1.7);
                                 // below .9 clearer bones, wider eyes and, on women, fuller lips (beautiful is .55)
  uneven: 0.3,                   // left-right asymmetry, 0 .. 1; from .35 up nose, mouth and eyes go crooked
  skin: {color: '#c68d6b', freckles: 0, blemishes: 0, blush: 0, wrinkles: null, lips: null, shadow: null},
                                 // blemishes 0 .. 1: moles, spots, uneven colour, from .4 up also warts and broken veins;
                                 // and, if any, stubble: {amount: 0 .. 1, color} and
                                 // scalp: {amount, color}, by default shaded in the hair's colour. All of these are optional:
                                 // 0 .. 1: variety (of colours over the face, .5), redness, nose_red, circles (under the eyes);
                                 // -1 .. 1: shine, texture (pores), lip_tone (pale, dark), lip_rosy, lip_shine (dry, wet)
                                 // photo: id of a skin from a photo on this device, painted instead where it is missing or `painted: true`
  eyes: {color: 'brown'},        // brown hazel amber green blue grey, or a '#hex' tint; white: -1 tired .. 1 bright
  hair: [{id, color}],           // hair, brows, lashes, beard, each from hair/index.json
  beard: null,                   // or a beard of single hairs: {lip, chin, jaw, cheeks, neck: 0 .. 1 (how much of each part),
                                 // length, lip_length: millimetres, curl, grey: 0 .. 1, color}; then `hair` has no beard
  strands: null,                 // {style, length: 'short'|'medium'|'long', color}: WebGPU strand hair instead of a
                                 // hair mesh, styles in src/engine/strand-styles.js. `hair` is worn without WebGPU
  wear: [{id, colors: {region: '#hex'}}],   // what was made in the studio also has `design` (see "Clothes that are made in the studio"),
                                 // so that a link carries it; its id is then worked out from the design
  expression: {happy: 0.6},      // names in body.pak meta.expressions
  sculpt: {nose_wide: -.3},      // traits of face/sculpt.pak, -1 .. 1; limits in TRAITS of src/app/faces.js
  muscles: {jaw_drop: .4},       // optional: GNM's muscles, 0 .. 1; _l and _r are the person's own left and right
  look: {eyes_up: .5},           // optional: eyes_side, eyes_up, head_turn, head_nod, head_tilt, -1 .. 1, on top of any movement;
                                 // positive is right (as seen from the front) or up
  google: {head_012: 1.5},       // optional: any of GNM's 636 directions, -3 .. 3
  animation: 'idle',             // id in anim/index.json, or of a movement that somebody brought (own-...), which only their device has
  props: false                   // only to hide the things a movement needs (chair, phone, tool); shown otherwise
}
```
Specs also arrive in links from strangers. `checkSpec` (src/app/character.js) has one rule per field and
drops everything else, so a new field needs a rule there.

A link is the address of the page and `#p-<code>`; the same `p-<code>` alone can be copied and pasted where links do not
work (inside another page), and lies in `localStorage` under `person` for the next visit. The code is
`[version, text, seed, choices, spec, scene]` as JSON, deflated, in base64 with `-0` for `+` and `-1` for `/`, so it holds nothing
but letters, digits and hyphens. `scene` is `{paper: '#hex', light}`, with `light` an id from `LIGHTS` in
`src/engine/set.js`; codes from before there were papers have none, and `checkScene` gives them the usual one.

`localStorage` also holds `people`, everybody in My people as `[{code, name, wide, picture}]` (src/app/kept.js), `theme`
(`light`, `dark` or `auto`) and `export`, the last target. The page works without any storage; it says so where that matters.

## How a person gets onto the stage
`Human.build(spec)` in `src/engine/human.js`:
1. loads the packs and has skin, eyes, cloth and hair painted by two workers (`painter.js`, `paint-worker.js`; what they
   can paint is listed in `paint-jobs.js`). Paint that did not change is kept.
2. fits the clothes while the workers still paint (`Build.cut` in `build.js`), then puts body, clothes and hair together
   (`Build.dress`) where nobody sees them yet, and has the shaders compiled.
3. swaps it for the person on the stage in one go, and frees that one after the next picture is drawn, so that shaders both use stay ready.

New colours alone only change materials. `build(spec, {quick: true})` is for a slider on its way: the same clothes and hair
take on the new shape within a frame or two, and a normal build follows when the slider is let go.
The camera (`framing.js`) looks at points around the whole movement, including hats, shoes and things in the hand (`outline.js`).

## From words to a spec
`src/parse/index.js` exports one function, with no DOM or three.js in it:

```js
const {spec, chips, notes} = understand(text, {wear, hair, anim}, {seed, choices});
```
- `spec`: a complete character spec as above. Anything not mentioned is chosen from the seed.
- `chips`: what was understood, in text order:
  `[{id, text, span: [from, to], kind, label, options: [{label, kind}], chosen}]`. `label` is
  what to show ("Hair: black"). When a word could mean several things ("black"), `options` lists
  the readings and `chosen` is the index used; one option otherwise. `chosen` is `'off'` for a
  chip the person switched off.
- `notes`: `[{level: 'info'|'warn', text}]`, for example words that were not understood.
- `choices`: `{[chipId]: optionIndex | 'off'}`, the person's corrections. Chip ids depend only on
  the word and its position among equal words, so they survive edits elsewhere in the text.
- `seed`: everything not mentioned is drawn from it; the same input always gives the same spec.

What is said about parts of a face (`big nose`, `square jaw`, `عيون واسعة`) is read first, by `src/parse/features.js`, which holds the table of
words and traits. `src/parse/proportions.js` draws the other traits for somebody of that origin, so that noses differ as much as measured ones do.

The parser knows the catalogues by `name`, `keywords`, `slot`, `style`, `gender` and `regions`, never by id: a new
garment, hairstyle or clip is used as soon as its keywords say what it is (`crown, king, royal`). Put the
plainest word first. `test/fixtures/prompts.txt` lists what people type with the chips it must give.

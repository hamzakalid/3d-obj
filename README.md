# Anybody

Type a few words and get a person in 3D: with a face, a body, hair, clothes and a movement.
They stand in a small photo studio, where everything about them can be changed by hand. Then take them with you:
as a picture, or as a file for Unity, Unreal Engine, Godot, Blender, the web, avatar apps or an iPhone.

![The studio, with a person made from words in front of a roll of paper, and the first visit on a phone](docs/preview.jpg)

It is one web page. Nothing is installed, no words and no photos are sent anywhere, and there is no server
behind it: a small reader turns your words into numbers, and your own computer draws the person.

## What you can do

- **Find somebody.** The first visit shows a line-up of people. Pick one, or write whom you are looking for.
- **Build somebody from a scan of their head.** *Use a photo* opens the camera, which follows the head and says what to do: look straight,
  turn the head slowly to one side, then to the other, then lift the chin. The sharpest picture of each of six views is kept. Photos from
  several sides or a short film of the head turning work the same way, and one photo from the front is enough. Google's models read the face
  on your own device, a 3D head is fitted to all views at once, and they are joined into one skin, with the small marks of the skin (moles,
  freckles, spots) where they are. Lips, eyebrows, eyes, hair, glasses and the colour of the clothes are taken over. You say what photos
  cannot tell (woman or man, age, height, build). Everything can be changed afterwards.
- **Grow a beard hair by hair.** A moustache and a beard that a scan shows grow where it shows them, as single hairs on the skin, in their
  own colour and length. Anybody else can have one too: *Hair*, *Beard, moustache*, *Every hair on its own* has eight beards to start from and
  sliders for moustache, chin, jaw, cheeks and neck, for the lengths, the curl and the grey.
- **See how your words were read.** Every word that counted is listed. A word with several meanings can be switched with one
  press: `black` may be the ancestry, the skin, the hair, the eyes or the clothes. A word can also be left out.
- **Choose between six.** The same words give six different people on a contact sheet, and *Six more* gives six others.
- **Be led through it.** *Step by step* goes from one part to the next in seven steps: who they are, body, face, hair, clothes, movement
  and scene, each with a sentence on what to do there. Nothing needs to be known about 3D programs.
- **Change them.** Words, clothes, hair, face, body, moves and backdrop each have a panel. Or touch the person: a click on
  the hair opens the hair, a click on the shoes opens the shoes. On the paper behind them a red line shows their height; drag it.
- **Shape the face.** Main sliders for the size and width of face, nose, eyes, mouth and ears; 76 ready-made parts with pictures; 66 fine
  sliders below them; 39 feelings, all 68 muscles, and the 636 directions of Google's GNM model as they are. *Make it all fit* finds
  skin, lips, eyes and a nose that go together. Skin has lightness, undertone, redness, shine, pores and more, and lips and nose their own colours.
- **Let them move.** The film along the bottom shows the movement in six frames. Drag through it, change the speed, or
  choose from all the others.
- **Bring a movement of your own.** Under *Moves*, *Yours* takes an FBX or GLB file with a skeleton that moves, for example one from Mixamo.
  It is read on your device and fitted to the person on the stage: every limb points where it points in the file, the legs are bent again
  for this body so that the feet stand where they stood, what all but repeats is made to repeat, and a walk on the spot learns how fast
  the ground would pass. A file with several movements brings them all. They stay on your device and can be saved in files like any other.
- **Move them yourself, with a camera.** Under *Moves*, *Yours*, *From a camera* opens the camera: move your face, your body or both,
  and the person on the stage does the same at once. *Record* keeps what you did as a movement. Or choose a film, from the phone's own
  camera or from anywhere, cut it to the part that counts, and they do what is done in it: a punch, a dance, a look. Google's MediaPipe
  finds 33 points of the body and what 51 muscles of the face do; our own code turns that into a movement of this skeleton, feet on the
  ground, jumps in the air, and plays the face on every person, whatever their face is like. Pictures never leave the device.
- **Make clothes of your own.** Under *Clothes*, *Yours*, *Make clothes* cuts a top, a dress, a skirt or trousers to your measures:
  length, fit, neck, sleeves, flare, folds and pleats. Choose the cloth (jersey, cotton, linen, denim, silk, wool, knit, leather), its
  colours and how it moves, and what is on it: a print, edges, a stripe down the side, seams with stitches, pockets, buttons, a belt,
  a word or two. The person on the stage wears every change at once. Loose cloth is real cloth here: hems, wide sleeves and roomy legs
  lag behind, swing and fold as they move, and silk does so more than denim. What you keep hangs under *Yours* on your device, fits
  every body, goes along in links and is saved in files like anything else in the wardrobe.
- **Set the scene.** Fifteen papers and any colour of your own, and six kinds of light.
- **Choose how fine the picture is.** Under *Backdrop*, *Picture*, *Fine* draws every pixel the screen has, up to four for each point,
  and twice as many as a plain screen shows, so that edges, hair and cloth come out sharper. *Drawn by* says whether WebGPU or WebGL draws,
  and lets you choose; WebGPU is used wherever the browser offers it. Both choices are kept on the device.
- **Keep them.** *Keep* hangs a print in *My people*, in your browser. *Copy link* puts everything about a person into a link;
  whoever opens it sees exactly the same person.
- **Hand them on as a character sheet.** *Export*, *A picture*, *Character sheet* draws the person from the front, three-quarter, side and
  back and the face twice, with name and height, on one picture.
- **Export them.** See below.

It works on phones, in light and dark, and with the keyboard alone: arrow keys turn the person, `+` and `-` zoom, the space
bar plays and pauses, `Ctrl+Z` undoes and `Esc` closes a panel. If you write in Arabic, the words panel answers in Arabic.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm run dev
```

Open the address it prints. `npm run build` puts the finished page into `dist/`, and
`npm run preview` shows that copy. `dist/` is plain files with relative paths, so any web server
can hold it, in any folder.

## Put it online with GitHub Pages

1. Push this repository to GitHub.
2. Open **Settings > Pages** and choose **GitHub Actions** as the source.
3. Push to `main`, or start the workflow **Pages** by hand under **Actions**.

The workflow in `.github/workflows/pages.yml` runs the tests, builds the page and publishes it.

## What the words can do

Write in any order, with or without commas. English and Arabic work, also mixed, and small
spelling mistakes are repaired.

| You want | For example |
| --- | --- |
| Who it is | `woman`, `old man`, `grandmother`, `35 years old`, `nurse`, `chef`, `pirate` |
| Where from | `Asia`, `Egyptian`, `from Brazil`, `half Japanese` |
| Body | `tall`, `160 cm`, `very thin`, `heavy`, `muscular` |
| Face | `big nose`, `square jaw`, `full lips`, `almond eyes`, `round face`, `ugly`, `beautiful` |
| Skin and make-up | `freckles`, `wrinkles`, `dark skin`, `dark circles`, `oily skin`, `blue eyes`, `red lipstick` |
| Hair | `long curly red hair`, `bald`, `box braids`, `white beard` |
| Clothes | `green coat`, `ripped jeans`, `black suit`, `hijab`, `barefoot` |
| Mood | `angry`, `laughing`, `sad`, `sleepy` |
| Movement | `dancing`, `waving`, `sitting on a chair`, `playing guitar` |

- **What you do not say is drawn by chance.** Looks, clothes and body are never derived from where somebody is from.
- **More words change the same person.** What you set by hand stays. Entirely new words bring somebody new.

## Limits

- All people are adults, 18 or older, and they always wear something.
- Words only ask for what is in the wardrobe that came with the app. If something is missing, the nearest thing is taken and the page says so; or make it yourself.
- The face model knows four broad groups of ancestry. Many peoples are blends of these, and for some that is a rough guess.
- Names of famous people are recognised and left out: nobody is looked up. Whoever is on a photo has to be an adult who agreed to it.
- From photos comes a likeness, not a measurement. One photo from the front does not show the profile, so the nose and the chin seen from
  the side are a guess; views from the sides settle them. Hair and clothes are the nearest in the wardrobe. A calm face in even light works
  best, and glasses, hair in the face and hard shadows end up in the skin.
- A beard is read from how dark and how uneven the skin is where beards grow. Stubble, short and full beards and moustaches come out well;
  a beard that is as light as the skin below it, or grey among dark hair, is read too thin or too dark, and the sliders put that right.
- A beard of single hairs is for the studio and its pictures. Files get the usual beard that looks most like it, and the skin of the head as
  sharp as one photo gives it.
- Inside another app the camera may not be allowed to run in the page. Then the phone's own camera takes the photos or the film.
- The skin taken from a photo stays in the browser it was made in. A link brings back the same person with a painted skin; files hold the real one.
- A movement of your own needs a skeleton whose joints are named as Mixamo, Unity, Unreal Engine, VRM or this app name them, and that
  rests standing with straight arms and legs (a T-pose or an A-pose). A file without its model may not say how the skeleton rests; then
  download it once more with the model (on Mixamo: *With Skin*). Hands that hold or lean on something, sitting and lying are not fitted to
  the body as they are for the movements that come with the app. It stays in the browser it was brought to: a link shows the same person
  standing. Whether you may use a file in what you make is for its own terms to say; nothing of it is sent anywhere.
- A camera sees a body from one side only. What moves across the picture comes out well; how far a hand or a foot reaches towards the
  camera is a guess, so a punch straight at the lens is weaker than it was. Film from where the movement is seen from the side, with
  all of the person in the picture, one person only, and a camera that stands still: cuts and a moving camera in a film of a fight give a
  movement that jumps. Fingers are not followed: choose loose hands, fists or open hands. Cheeks that are blown up are not seen.
  A face that was followed plays in the studio and in its pictures; files for other programs get the body's movement without it.
- The trackers are large: about 25 MB are fetched the first time a body is followed, 20 MB for a face alone. In a browser without a
  graphics card they are slow, and what is followed at once runs behind; a film is read picture by picture and loses nothing.
- Clothes of your own are tops, dresses, skirts and trousers. Collars, lapels, hoods, zips that open, shoes, hats and layers sewn onto
  each other are not cut here; buttons, pockets and seams are painted onto the cloth and do not stand out from it. Cloth swings within
  a few centimetres of where the body carries it, more for what hangs and flows; it does not fall off a shoulder, tangle or tear, and it
  does not push against other clothes. In files for other programs it hangs as it was cut. Words on cloth are drawn with the letters of
  the device, so they can look a little different on another one.
- Tattoos, jewellery and pets do not exist here.
- Hair that is simulated strand by strand needs WebGPU. Elsewhere, hair made of flat strips is used.
- Whether there is WebGPU is up to the browser: recent versions of Chrome, Edge and Safari have it, Chrome on Android from Android 12 on
  and with most graphics chips. A page inside another app may not get it; the same page in the browser itself usually does. A fine picture
  is limited to 4096 pixels along its longer side and 9 million in all, and while something moves a slow device still draws fewer.
- The first visit loads about 14 MB, each new person about 1 to 2 MB more, and the first photo 20 to 30 MB once. All data together is about 100 MB.

## Export

*Export* asks where you want to use the person, saves the file made for that and lists the steps to open it.

| For | You get |
| --- | --- |
| A picture | PNG in four shapes and two sizes, with the paper behind the person or see-through; or a character sheet from all sides |
| Unity | ZIP with FBX and textures: a humanoid character with its movements |
| Unreal Engine | ZIP with FBX files and textures: the bone names of the Unreal mannequin, one file per movement |
| Godot | GLB, bones named as in Godot's humanoid profile |
| Blender | GLB in full detail, with face shapes and movements |
| The web | A small GLB for three.js, Babylon.js and PlayCanvas |
| Avatar apps | VRM 1.0, or VRM 0 for VSeeFace |
| iPhone and iPad | USDZ, to put the person into your room |
| Other 3D programs | ZIP with FBX and textures, for Maya, 3ds Max, Cinema 4D and others |

You choose the movements and the detail. [docs/exports.md](docs/exports.md) says which files were opened in which
programs, and what could not be tried here (Unity, Unreal Engine and iPhones among them).

Some pages that show this one inside a frame allow saving only after asking you, and only as a ZIP file. Where links cannot
work, the page gives you a code to copy and paste instead.

## Anytown and its boss

`city.html` is a city by the sea to walk and drive in together (`npm run city` while working on it, `npm run city:build` and `npm run city:serve` to play).

**Saqr** (صقر) lives there on his own. He is the big boss of the city: he has a body, sees only what is in front of him, remembers, and does what he likes.
He walks, talks, robs, steals cars and drives them, fights, shoots, sits down and dances. It is the violence of an action game against characters of the
game: without blood, and other players can be punched but never killed.

**The admin's page** is a window in the game (key `B`, or the crown) and a page of its own at `#boss`. It shows his thoughts, goal, actions, crimes, memory,
deals and where he is. Call him there: *“If you kill 10 I will give you a wife”* becomes a deal that the game counts and pays. Give him coins, a gun, a car or a wife.

**His mind** is a language model on [OpenRouter](https://openrouter.ai). The key stays on the server and is never sent to a page. Put this into a file `.env`
beside `package.json`, which git ignores, or into the environment of the server:

```bash
OPENROUTER_API_KEY=...             # from https://openrouter.ai/settings/keys
OPENROUTER_MODEL=openrouter/auto   # any model of OpenRouter by its id
BOSS_PASSWORD=...                  # asked for on the admin's page; without it only the computer of the server may wake him
BOSS_THOUGHTS_PER_HOUR=120         # no more than so many, whoever asks
```

Then press *Wake his mind* on his page. Each press is good for 40 thoughts, and each thought costs whoever owns the key. With every thought go his memory, the last
calls, what he sees and what was said near him, with the names that players have given themselves. Asleep, or without a key, he lives on simple habits that cost
nothing and still understands offers. As a page of claude.ai the game cannot reach OpenRouter; there Claude thinks for him, on the account of whoever wakes him.

His life is kept in the browser in which the game runs. He lives while the city is open in a window that can be seen; the admin's page shows him live from another window
of the same browser, and keeps calls for him while he is away. Other players do not see him: everybody has their own.

## How it is built

```
words -> src/parse -> a character spec (plain JSON) -> src/engine -> the stage, pictures
                              ^                     -> src/export -> files for other programs
                           src/app (the panels change the same spec)
```

| Folder | What is in it |
| --- | --- |
| `src/parse` | Reads the words. No machine learning: word lists, grammar rules and spelling repair. |
| `src/engine` | Body, face, skin, hair, cloth, movement, the paper and the light, camera, small portraits. Uses three.js on WebGPU, or WebGL where that is missing. Skin and cloth are painted in background workers. |
| `src/photo` | Reads a photo: finds the face, fits the head, takes over skin, hair and colours. Runs Google's models with LiteRT.js in a worker. |
| `src/motion` | Reads a movement out of an FBX or GLB file that somebody brings and carries it over to this app's skeleton, feet on the ground. |
| `src/capture` | A movement from what a camera sees. `track.js` runs Google's MediaPipe trackers for body and face on the device; `take.js` makes a movement of what they saw, with `src/motion/pose.js` for the body and `src/motion/face.js` for the face. |
| `src/tailor` | Makes clothes from a design, in plain JavaScript: `cuts.js` cuts the cloth around the body, `pattern.js` lays its pieces flat, `bind.js` ties it to skin and bones, `paint.js` and `weaves.js` paint cloth and details, `make.js` puts it together. `src/engine/sway.js` moves the loose cloth. |
| `src/export` | Writes the files for other programs. |
| `src/app` | The page. `main.js` starts it and shows the first visit; `studio.js` is loaded behind that and brings the engine; `frame.js` is everything around the person, `panels/` what opens from the rail, `guide.js` the way through them step by step, `sheet.js` the character sheet. |
| `pipeline` | Python and Node scripts that made `public/data` from open sources. Only needed to change the data. |
| `tools` | Pictures for the galleries and the first visit (`thumbs.mjs`), test pictures (`shoot.mjs`), the picture above (`preview.mjs`). |
| `test` | `npm test` runs the unit tests; `node test/e2e/app.mjs` uses the page in a real browser (needs [Playwright](https://playwright.dev)). |

`docs/DATA.md` describes the data files and the character spec.

### The data, in the order it is made

| Step | Makes | From |
| --- | --- | --- |
| `s00`, `s01` | A map between Google's body mesh and MakeHuman's | GNM Body and Head, MakeHuman |
| `s02_pack_body` | The body: face shapes, expressions, age, weight, muscle, skeleton | GNM Body, MakeHuman |
| `s03_face` | The traits, muscles and directions of a face | GNM Head |
| `s04_photo` | What reads a photo | GNM landmark model, MediaPipe, GNM Head |
| `s10_skin` | Skin detail, pores, zones of the face, eyes, mouth | MakeHuman skins, Digital Human textures, GNM |
| `s20_wear_makehuman` | Clothes | MakeHuman community, HumanForge |
| `s25_wear_rocketbox` | Clothes | Microsoft Rocketbox |
| `s27_wear_made` | Basics, robes, dresses, hats | Cut from the body by our own scripts |
| `s30_hair`, `s31_brows_lashes`, `s45_scalp` | Hair, beards, brows, lashes, hairline | MakeHuman community, our own scripts |
| `s40_motion` | Movements | Mesh2Motion, Microsoft Rocketbox |
| `s90_index` | The lists the page reads | All of the above |

The sources are not in this repository. Download them into one folder, set `CHAR_SRC` to it, and run the
steps in this order. `pipeline/common.py` and the head of each script say what they expect. Then
`node tools/thumbs.mjs` draws the gallery pictures of everything that changed, and the line-up of the first visit.

## Credits and licences

Our own code is under the MIT licence. The rest belongs to the people below. The page shows the same list with
the full licence texts, which are in `public/credits`.

| Work | By | Licence |
| --- | --- | --- |
| [GNM Body and Head](https://github.com/google/GNM) | Google | Apache 2.0 |
| [Hueman](https://github.com/google/hueman) | Google | Apache 2.0 |
| [GNM landmark model](https://huggingface.co/google/glr-v4) | Google | Apache 2.0 |
| [MediaPipe models](https://ai.google.dev/edge/mediapipe/solutions/guide) | Google | Apache 2.0 |
| [LiteRT.js](https://github.com/google-ai-edge/LiteRT) | Google | Apache 2.0 |
| [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) with its Pose Landmarker and Face Landmarker models | Google | Apache 2.0 |
| [Microsoft Rocketbox avatars](https://github.com/microsoft/Microsoft-Rocketbox) | Microsoft | MIT |
| [MakeHuman and MPFB](https://github.com/makehumancommunity/mpfb2) | the MakeHuman community | CC0 1.0 |
| [HumanForge assets](https://github.com/abdulrehman043/humanforge) | Abdul Rehman and the MakeHuman community | CC0 1.0 |
| [VRM Avatar Maker assets](https://github.com/ffunch/vrm-avatar-maker) | Flemming Funch and the MakeHuman community | CC0 1.0 |
| [Digital Human textures](https://github.com/RoboPoets/digital_human) | Robo Poets | CC0 1.0 |
| [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app) | Scott Petrovic, Quaternius and others | CC0 1.0 |
| [Humanoit](https://github.com/azakhary/humanoit) | Avetis Zakharyan and Humanoit contributors | MIT |
| [three.js](https://threejs.org) | the three.js authors | MIT |
| [Tuft](https://github.com/britonbaker/tuft-three) | Briton Baker | MIT |
| [SCOWL word lists](http://wordlist.aspell.net) | Kevin Atkinson | SCOWL licence (free use with notice) |
| [Anybody](https://github.com/Etcetera-Type-Co/Anybody) | Tyler Finck, Etcetera Type Company | SIL Open Font License 1.1 |
| [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) | Braille Institute of America | SIL Open Font License 1.1 |
| [Alexandria](https://github.com/Gue3bara/Alexandria) | The Alexandria Project Authors | SIL Open Font License 1.1 |

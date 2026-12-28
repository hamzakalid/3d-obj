# Anybody

Type a few words and get a person in 3D: with a face, a body, hair, clothes and a movement.
Everything can then be changed by hand, and saved as a picture or as a 3D file (GLB).

![Six people made from words, with the words below them](docs/preview.jpg)

It is one web page. Nothing is installed, no words are sent anywhere, and there is no server
behind it: a small reader turns your words into numbers, and your own computer draws the person.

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
| Face and skin | `freckles`, `wrinkles`, `dark skin`, `blue eyes`, `red lipstick`, `ugly`, `beautiful` |
| Hair | `long curly red hair`, `bald`, `box braids`, `white beard` |
| Clothes | `green coat`, `ripped jeans`, `black suit`, `hijab`, `barefoot` |
| Mood | `angry`, `laughing`, `sad`, `sleepy` |
| Movement | `dancing`, `waving`, `sitting on a chair`, `playing guitar` |

- **You see how it was read.** Every word that counted is listed below the box. A word with two
  meanings can be switched: `black` may be the skin, the hair or the clothes. A word can also be ignored.
- **What you do not say is drawn by chance.** Looks, clothes and body are never derived from where
  somebody is from. **Make a variation** draws again with the same words.
- **The same person comes back.** *Copy link* puts everything about the person into the link. Inside
  another page, where a link would not work, it is a code to copy and paste. The page also remembers the last person.
- The panel on the right changes one thing at a time: shape, face, skin, hair, clothes, colours and movement.

## Limits

- All people are adults, 18 or older, and they always wear something.
- Only what is in the wardrobe can be worn. If something is missing, the nearest thing is taken and the page says so.
- The face model knows four broad groups of ancestry. Many peoples are blends of these, and for some that is a rough guess.
- It does not make portraits of real people. A famous name is recognised and left out.
- Tattoos, jewellery and pets do not exist here.
- Hair that is simulated strand by strand needs WebGPU. Elsewhere, hair made of flat strips is used.
- The first visit loads about 12 MB, each new person about 1 to 2 MB more. All data together is about 75 MB.

## Saving

- **Picture:** PNG, four shapes, with or without background.
- **3D file:** GLB with body, clothes, hair, textures, skeleton, face shapes and the movements you choose.
  Blender opens it as it is.

Some pages that show this one inside a frame allow saving only after asking you, and only as a zip file.

## How it is built

```
words -> src/parse -> a character spec (plain JSON) -> src/engine -> picture or GLB
                              ^
                           src/app (the panels change the same spec)
```

| Folder | What is in it |
| --- | --- |
| `src/parse` | Reads the words. No machine learning: word lists, grammar rules and spelling repair. |
| `src/engine` | Body, face, skin, hair, cloth, movement, camera, GLB export. Uses three.js on WebGPU, or WebGL where that is missing. Skin and cloth are painted in background workers. |
| `src/app` | The page around it. |
| `pipeline` | Python and Node scripts that made `public/data` from open sources. Only needed to change the data. |
| `tools` | Pictures for the galleries (`thumbs.mjs`), test pictures (`shoot.mjs`), the picture above (`preview.mjs`). |
| `test` | `npm test` runs the unit tests; `node test/e2e/app.mjs` uses the page in a real browser (needs [Playwright](https://playwright.dev)). |

`docs/DATA.md` describes the data files and the character spec.

### The data, in the order it is made

| Step | Makes | From |
| --- | --- | --- |
| `s00`, `s01` | A map between Google's body mesh and MakeHuman's | GNM Body and Head, MakeHuman |
| `s02_pack_body` | The body: face shapes, expressions, age, weight, muscle, skeleton | GNM Body, MakeHuman |
| `s10_skin` | Skin detail, pores, eyes, mouth | MakeHuman skins, Digital Human textures |
| `s20_wear_makehuman` | Clothes | MakeHuman community, HumanForge |
| `s25_wear_rocketbox` | Clothes | Microsoft Rocketbox |
| `s27_wear_made` | Basics, robes, dresses, hats | Cut from the body by our own scripts |
| `s30_hair`, `s31_brows_lashes`, `s45_scalp` | Hair, beards, brows, lashes, hairline | MakeHuman community, our own scripts |
| `s40_motion` | Movements | Mesh2Motion, Microsoft Rocketbox |
| `s90_index` | The lists the page reads | All of the above |

The sources are not in this repository. Download them into one folder, set `CHAR_SRC` to it, and run the
steps in this order. `pipeline/common.py` and the head of each script say what they expect. Then
`node tools/thumbs.mjs` draws the gallery pictures of everything that changed.

## Credits and licences

Our own code is under the MIT licence. The rest belongs to the people below. The page shows the same list with
the full licence texts, which are in `public/credits`.

| Work | By | Licence |
| --- | --- | --- |
| [GNM Body](https://github.com/google/GNM) | Google | Apache 2.0 |
| [Hueman](https://github.com/google/hueman) | Google | Apache 2.0 |
| [Microsoft Rocketbox avatars](https://github.com/microsoft/Microsoft-Rocketbox) | Microsoft | MIT |
| [MakeHuman and MPFB](https://github.com/makehumancommunity/mpfb2) | the MakeHuman community | CC0 1.0 |
| [HumanForge assets](https://github.com/abdulrehman043/humanforge) | Abdul Rehman and the MakeHuman community | CC0 1.0 |
| [VRM Avatar Maker assets](https://github.com/ffunch/vrm-avatar-maker) | Flemming Funch and the MakeHuman community | CC0 1.0 |
| [Digital Human textures](https://github.com/RoboPoets/digital_human) | Robo Poets | CC0 1.0 |
| [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app) | Scott Petrovic, Quaternius and others | CC0 1.0 |
| [three.js](https://threejs.org) | the three.js authors | MIT |
| [Tuft](https://github.com/britonbaker/tuft-three) | Briton Baker | MIT |
| [SCOWL word lists](http://wordlist.aspell.net) | Kevin Atkinson | SCOWL licence (free use with notice) |
| [Anybody](https://github.com/Etcetera-Type-Co/Anybody) | Tyler Finck, Etcetera Type Company | SIL Open Font License 1.1 |
| [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) | Braille Institute of America | SIL Open Font License 1.1 |

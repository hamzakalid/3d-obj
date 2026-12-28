# Anybody

Type a few words and get a person in 3D: with a face, a body, hair, clothes and a movement.
They stand in a small photo studio, where everything about them can be changed by hand. Then take them with you:
as a picture, or as a file for Unity, Unreal Engine, Godot, Blender, the web, avatar apps or an iPhone.

![The studio, with a person made from words in front of a roll of paper, and the first visit on a phone](docs/preview.jpg)

It is one web page. Nothing is installed, no words are sent anywhere, and there is no server
behind it: a small reader turns your words into numbers, and your own computer draws the person.

## What you can do

- **Find somebody.** The first visit shows a line-up of people. Pick one, or write whom you are looking for.
- **See how your words were read.** Every word that counted is listed. A word with several meanings can be switched with one
  press: `black` may be the ancestry, the skin, the hair, the eyes or the clothes. A word can also be left out.
- **Choose between six.** The same words give six different people on a contact sheet, and *Six more* gives six others.
- **Change them.** Words, clothes, hair, face, body, moves and backdrop each have a panel. Or touch the person: a click on
  the hair opens the hair, a click on the shoes opens the shoes. On the paper behind them a red line shows their height; drag it.
- **Let them move.** The film along the bottom shows the movement in six frames. Drag through it, change the speed, or
  choose from all the others.
- **Set the scene.** Fifteen papers and any colour of your own, and six kinds of light.
- **Keep them.** *Keep* hangs a print in *My people*, in your browser. *Copy link* puts everything about a person into a link;
  whoever opens it sees exactly the same person.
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
| Face and skin | `freckles`, `wrinkles`, `dark skin`, `blue eyes`, `red lipstick`, `ugly`, `beautiful` |
| Hair | `long curly red hair`, `bald`, `box braids`, `white beard` |
| Clothes | `green coat`, `ripped jeans`, `black suit`, `hijab`, `barefoot` |
| Mood | `angry`, `laughing`, `sad`, `sleepy` |
| Movement | `dancing`, `waving`, `sitting on a chair`, `playing guitar` |

- **What you do not say is drawn by chance.** Looks, clothes and body are never derived from where somebody is from.
- **More words change the same person.** What you set by hand stays. Entirely new words bring somebody new.

## Limits

- All people are adults, 18 or older, and they always wear something.
- Only what is in the wardrobe can be worn. If something is missing, the nearest thing is taken and the page says so.
- The face model knows four broad groups of ancestry. Many peoples are blends of these, and for some that is a rough guess.
- It does not make portraits of real people. A famous name is recognised and left out.
- Tattoos, jewellery and pets do not exist here.
- Hair that is simulated strand by strand needs WebGPU. Elsewhere, hair made of flat strips is used.
- The first visit loads about 12 MB, each new person about 1 to 2 MB more. All data together is about 75 MB.

## Export

*Export* asks where you want to use the person, saves the file made for that and lists the steps to open it.

| For | You get |
| --- | --- |
| A picture | PNG in four shapes and two sizes, with the paper behind the person or see-through |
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

## Anytown as an app for Android

`android/` puts the finished game into an APK: all files as they are, no permission, no internet needed. It takes the Android SDK (platform 36, build tools 36.1.0; `ANDROID_HOME` says where) and Gradle 8.14 or newer.

```bash
npm run app:build
```

```bash
gradle -p android testReleaseUnitTest assembleRelease
```

The APK is then in `android/app/build/outputs/apk/release/`. It is signed with the key in `ANYTOWN_KEY` (a keystore with the alias `anytown`, its password in `ANYTOWN_KEY_PASSWORD`), or with the debug key of the computer when there is none. Keep that key, and keep it out of the repository: phones take an update only with the same one.

In the app the picture has every pixel of the screen (up to 4.5 million), photos go to the gallery, and the phone's Back button closes what is open. There are no other players in it: that needs a server. Android 8 or newer, with an up-to-date Android System WebView.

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
| `src/export` | Writes the files for other programs. |
| `src/app` | The page. `main.js` starts it and shows the first visit; `studio.js` is loaded behind that and brings the engine; `frame.js` is everything around the person, `panels/` what opens from the rail. |
| `pipeline` | Python and Node scripts that made `public/data` from open sources. Only needed to change the data. |
| `tools` | Pictures for the galleries and the first visit (`thumbs.mjs`), test pictures (`shoot.mjs`), the picture above (`preview.mjs`). |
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
`node tools/thumbs.mjs` draws the gallery pictures of everything that changed, and the line-up of the first visit.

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
| [Alexandria](https://github.com/Gue3bara/Alexandria) | The Alexandria Project Authors | SIL Open Font License 1.1 |

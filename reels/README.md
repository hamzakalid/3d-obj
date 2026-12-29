# Reels

Seven short films (1080 × 1920, 30 pictures a second, about 18 seconds each), one for every day of a week.
Each shows one thing Anybody can do. The people in them are not drawn for the films: they are filmed in the
app's own engine, from words read by the app's own reader, so a film cannot promise what the app does not do.

| Day | Film | What it shows |
| --- | --- | --- |
| 1 | `ep1` | This person was typed: a sentence, a word at a time |
| 2 | `ep2` | Same words, six people, and six more |
| 3 | `ep3` | Shape the face: sliders and feelings |
| 4 | `ep4` | Make them move: 133 movements, at any speed |
| 5 | `ep5` | Set the scene: 15 papers, 6 lights |
| 6 | `ep6` | Take them anywhere: the files a person can leave as |
| 7 | `ep7` | Write it in Arabic, in two languages at once, or spelt wrong |

`captions.json` has, for each film, the day and hour it goes out, a title short enough for TikTok's 150 letters,
and a longer description. Each names the address of the code, as does the last card of every film (`REPO` in
`comp/kit.js`): a link in a TikTok caption cannot be pressed, so people have to be able to read it.

## Making them

```bash
npm install
```

```bash
node reels/capture/shoot.mjs ep1
```

films the people of day 1 into `reels/assets/ep1/` (a few minutes; a shot that was filmed before is left alone).

```bash
node reels/render.mjs ep1
```

draws the film picture by picture, makes its sound, and writes `reels/out/ep1.mp4`.
`node reels/render.mjs ep1 --sheet 18 --scale .4` lays eighteen pictures of it side by side to look at first, and
`npm run dev` with `/reels/comp/index.html?ep=ep1` plays it in the browser (space pauses, arrows step).

It needs Node, `ffmpeg`, and Playwright with its Chromium, which this project does not install by itself.

## How it is put together

- `episodes/<day>/shots.mjs` says who is filmed: the words, the seed, the movement, the camera.
- `capture/` opens `dev/bench.html` in a browser without a window and steps the engine by hand, one picture at a
  time, so every run gives the same pictures.
- `comp/` is one web page per film. `rt.js` is a timeline in which everything is a function of time, `kit.js` has
  the parts every film is made of (paper that rolls down, big words, the red pencil, the words box, the contact
  sheet, the last card), and `comp/episodes/` has the seven films.
- `render.mjs` asks that page for each picture in turn and hands them to `ffmpeg`.
- `audio.mjs` makes the sound from the film's own list of events: a bed at 120 beats a minute and a small sound
  for each thing that happens. Nothing is recorded or taken from anywhere.

The look is the app's: paper, black film, one red pencil. Everything lands on a beat (half a second), and the
words stay inside the part of the picture that TikTok's own buttons leave free.

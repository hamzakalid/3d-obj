// Opens one reel: /reels/comp/index.html?ep=ep1. Alone it plays in the window; reels/render.mjs adds &still and asks for frames.
import '@fontsource-variable/anybody/wdth.css';
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import './style.css';
import {H, Reel, W} from './rt.js';

const query = new URLSearchParams(location.search), id = query.get('ep') ?? 'ep1', root = document.querySelector('#reel');
const episodes = import.meta.glob('./episodes/*.js');
const {default: episode} = await episodes[`./episodes/${id}.js`]();
await Promise.all(['800 90px "Anybody Variable"', '600 90px "Anybody Variable"', '500 30px "Atkinson Hyperlegible Next Variable"', '700 30px "Atkinson Hyperlegible Next Variable"', '700 60px Alexandria']
  .map(font => document.fonts.load(font, 'Anybody أي شخص')));
await document.fonts.ready;
const dir = `/reels/assets/${id}`;
const metas = Object.fromEntries(await Promise.all((episode.shots ?? []).map(async shot => [shot, await (await fetch(`${dir}/${shot}/meta.json`)).json()])));
const reel = new Reel(root);
reel.duration = await episode.build(reel, {metas, dir});
await reel.seek(0);
Object.assign(window, {reel, episode: {id, title: episode.title, duration: reel.duration, cues: reel.cues}});
document.title = 'ready';

if (!query.has('still')) { // look at it: space pauses, arrows step a beat
  const fit = () => { const k = Math.min(innerWidth / W, innerHeight / H); root.style.transform = `translate(${(innerWidth - W * k) / 2}px, ${(innerHeight - H * k) / 2}px) scale(${k})`; };
  addEventListener('resize', fit);
  fit();
  let t = Number(query.get('t') ?? 0), playing = !query.has('t'), before = performance.now(), busy = false;
  addEventListener('keydown', e => {
    if (e.key === ' ') playing = !playing;
    if (e.key === 'ArrowRight') t = Math.min(reel.duration, t + .5);
    if (e.key === 'ArrowLeft') t = Math.max(0, t - .5);
  });
  const tick = async now => {
    if (playing) t = (t + (now - before) / 1000) % reel.duration;
    before = now;
    if (!busy) { busy = true; await reel.seek(t); busy = false; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
